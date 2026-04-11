import React, { useState, useCallback } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, Platform,
  Image, ScrollView, ActivityIndicator, Modal, FlatList,
  Linking,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useColors } from "@/hooks/useColors";
import { apiRequest, getToken, getServerUrl } from "@/lib/api";
import { generateDocumentId } from "@/lib/scanUtils";
import { getOfficeName } from "@/lib/officeStore";

interface PageItem {
  id: string;
  uri: string;
}

interface Case {
  id: string;
  title: string;
  case_number?: string;
  status: string;
}

type AppStep = "pick" | "processing" | "ready" | "generating" | "done";

export default function ScannerScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ case_id?: string; case_title?: string }>();

  const [pages, setPages] = useState<PageItem[]>([]);
  const [step, setStep] = useState<AppStep>("pick");
  const [processingProgress, setProcessingProgress] = useState({ current: 0, total: 0 });
  const [pdfUri, setPdfUri] = useState<string | null>(null);
  const [ocrText, setOcrText] = useState("");
  const [ocrLoading, setOcrLoading] = useState(false);
  const [showCasePicker, setShowCasePicker] = useState(false);
  const [selectedCase, setSelectedCase] = useState<{ id: string; title: string } | null>(
    params.case_id ? { id: params.case_id, title: params.case_title || "" } : null
  );

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;

  const { data: casesData } = useQuery({
    queryKey: ["/api/mobile/cases"],
    queryFn: () => apiRequest<{ cases: Case[] }>("/api/mobile/cases"),
    select: (d) => d.cases,
  });

  const processOnServer = useCallback(async (uris: string[]): Promise<string[]> => {
    const [token, serverUrl] = await Promise.all([getToken(), getServerUrl()]);
    if (!serverUrl) throw new Error("لم يتم إعداد الخادم");

    const formData = new FormData();
    uris.forEach((uri, i) => {
      formData.append("images", { uri, type: "image/jpeg", name: `page_${i}.jpg` } as any);
    });

    const headers: Record<string, string> = {};
    if (token) headers["Authorization"] = `Bearer ${token}`;

    const res = await fetch(`${serverUrl}/api/mobile/process-scan`, {
      method: "POST",
      body: formData,
      headers,
    });

    if (!res.ok) throw new Error("خطأ في المعالجة");
    const data = await res.json() as { images: string[] };
    return data.images;
  }, []);

  const pickImages = useCallback(async () => {
    const { granted } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!granted) {
      Linking.openSettings();
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      quality: 0.95,
      orderedSelection: true,
    });
    if (result.canceled || result.assets.length === 0) return;

    setStep("processing");
    setProcessingProgress({ current: 0, total: result.assets.length });
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      const rawUris = result.assets.map(a => a.uri);

      let processedUris: string[];
      try {
        setProcessingProgress({ current: 1, total: result.assets.length });
        processedUris = await processOnServer(rawUris);
      } catch {
        processedUris = [];
        for (let i = 0; i < rawUris.length; i++) {
          setProcessingProgress({ current: i + 1, total: rawUris.length });
          const r = await ImageManipulator.manipulateAsync(
            rawUris[i],
            [{ resize: { width: 2000 } }],
            { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG }
          );
          processedUris.push(r.uri);
        }
      }

      const newPages: PageItem[] = processedUris.map(uri => ({
        id: Math.random().toString(36).slice(2),
        uri,
      }));

      setPages(prev => [...prev, ...newPages]);
      setPdfUri(null);
      setOcrText("");
      setStep("ready");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      setStep(pages.length > 0 ? "ready" : "pick");
    }
  }, [pages, processOnServer]);

  const removePage = useCallback((id: string) => {
    setPages(prev => {
      const updated = prev.filter(p => p.id !== id);
      if (updated.length === 0) {
        setStep("pick");
        setPdfUri(null);
        setOcrText("");
      }
      return updated;
    });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  const movePage = useCallback((from: number, dir: number) => {
    setPages(prev => {
      const to = from + dir;
      if (to < 0 || to >= prev.length) return prev;
      const arr = [...prev];
      [arr[from], arr[to]] = [arr[to], arr[from]];
      return arr;
    });
  }, []);

  const generatePdf = useCallback(async () => {
    if (pages.length === 0) return;
    setStep("generating");

    try {
      const officeName = await getOfficeName() || "مكتب المحاماة";
      const docId = generateDocumentId();
      const date = new Date().toLocaleDateString("ar-MA", {
        year: "numeric", month: "long", day: "numeric",
      });

      const pagesHtml = pages.map((p, i) => `
        <div style="page-break-after: always; display:flex; flex-direction:column; min-height:100vh; background:#fff;">
          <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 14px; background:#f5f5f5; border-bottom:1px solid #ddd; direction:rtl;">
            <span style="font-size:10px; color:#666;">الصفحة ${i + 1} من ${pages.length}</span>
            <span style="font-size:10px; color:#333; font-weight:bold;">${officeName}</span>
          </div>
          <img src="${p.uri}" style="width:100%; flex:1; object-fit:contain; display:block;" />
          <div style="display:flex; align-items:center; gap:10px; padding:8px 14px; background:#fafafa; border-top:2px solid #222; direction:rtl;">
            <div style="flex:1; text-align:right;">
              <div style="font-size:12px; font-weight:900; color:#111;">${officeName}</div>
              <div style="font-size:9px; color:#555; margin-top:2px;">📅 ${date}</div>
              <div style="font-size:8px; color:#999; margin-top:2px; font-family:monospace; direction:ltr; text-align:left;">${docId}</div>
            </div>
            <div style="width:40px; height:40px; border:2px solid #222; border-radius:50%; display:flex; align-items:center; justify-content:center;">
              <span style="font-size:7px; font-weight:900; color:#222; text-align:center; line-height:1.1;">وثيقة<br/>رسمية</span>
            </div>
          </div>
        </div>
      `).join("");

      const html = `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"/><style>*{margin:0;padding:0;box-sizing:border-box;}body{background:#fff;font-family:Arial,sans-serif;}</style></head><body>${pagesHtml}</body></html>`;

      const { uri } = await Print.printToFileAsync({ html, base64: false });
      setPdfUri(uri);
      setStep("done");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      setStep("ready");
    }
  }, [pages]);

  const sharePdf = useCallback(async () => {
    if (!pdfUri) return;
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(pdfUri, { mimeType: "application/pdf", dialogTitle: "مشاركة PDF" });
    }
  }, [pdfUri]);

  const runOcr = useCallback(async () => {
    if (pages.length === 0) return;
    setOcrLoading(true);
    try {
      const [token, serverUrl] = await Promise.all([getToken(), getServerUrl()]);
      if (!serverUrl) throw new Error("لم يتم إعداد الخادم");

      let allText = "";
      for (let i = 0; i < pages.length; i++) {
        const formData = new FormData();
        formData.append("image", { uri: pages[i].uri, type: "image/jpeg", name: `page_${i}.jpg` } as any);
        const headers: Record<string, string> = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;
        const res = await fetch(`${serverUrl}/api/mobile/ocr`, { method: "POST", body: formData, headers });
        if (res.ok) {
          const data = await res.json();
          if (data?.text) {
            allText += `--- الصفحة ${i + 1} ---\n${data.text}\n\n`;
          }
        }
      }
      setOcrText(allText.trim() || "لم يتم العثور على نصوص في الصور");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      setOcrText("خطأ في استخراج النصوص — تحقق من الاتصال");
    } finally {
      setOcrLoading(false);
    }
  }, [pages]);

  const shareText = useCallback(async () => {
    if (!ocrText) return;
    try {
      const fileUri = FileSystem.cacheDirectory + "extracted_text.txt";
      await FileSystem.writeAsStringAsync(fileUri, ocrText, { encoding: FileSystem.EncodingType.UTF8 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, { mimeType: "text/plain", dialogTitle: "تصدير النص" });
      }
    } catch {}
  }, [ocrText]);

  const uploadToServer = useCallback(async () => {
    if (!pdfUri) return;
    if (!selectedCase) {
      setShowCasePicker(true);
      return;
    }
    setStep("generating");
    try {
      const [token, serverUrl] = await Promise.all([getToken(), getServerUrl()]);
      if (!serverUrl) throw new Error("لم يتم إعداد الخادم");
      const formData = new FormData();
      formData.append("file", { uri: pdfUri, type: "application/pdf", name: "scan.pdf" } as any);
      formData.append("case_id", selectedCase.id);
      formData.append("title", `مسح ضوئي — ${new Date().toLocaleDateString("ar-MA")}`);
      if (ocrText) formData.append("extracted_text", ocrText);
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`${serverUrl}/api/mobile/upload-document`, { method: "POST", body: formData, headers });
      if (!res.ok) throw new Error("خطأ في الرفع");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setStep("done");
    } catch {
      setStep("done");
    }
  }, [pdfUri, selectedCase, ocrText]);

  const resetAll = useCallback(() => {
    setPages([]);
    setPdfUri(null);
    setOcrText("");
    setStep("pick");
  }, []);

  if (step === "pick" && pages.length === 0) {
    return (
      <View style={[styles.container, { backgroundColor: c.background }]}>
        <View style={[styles.emptyHeader, { paddingTop: topPad + 12 }]}>
          <Text style={[styles.emptyTitle, { color: c.textPrimary }]}>الماسح الضوئي</Text>
          <Text style={[styles.emptySubtitle, { color: c.textMuted }]}>حوّل صورك إلى مستندات PDF احترافية</Text>
        </View>

        <View style={styles.emptyCenter}>
          <View style={[styles.bigIconWrap, { borderColor: c.border }]}>
            <Ionicons name="images-outline" size={48} color={c.textMuted} />
          </View>

          <TouchableOpacity
            style={[styles.mainPickBtn, { backgroundColor: c.white }]}
            onPress={pickImages}
            activeOpacity={0.85}
          >
            <Ionicons name="add-circle" size={22} color={c.black} />
            <Text style={[styles.mainPickBtnText, { color: c.black }]}>اختر الصور من المعرض</Text>
          </TouchableOpacity>

          <View style={styles.featureList}>
            {[
              { icon: "document-text-outline" as const, text: "تحويل تلقائي إلى PDF" },
              { icon: "scan-outline" as const, text: "تحسين جودة المستندات" },
              { icon: "text-outline" as const, text: "استخراج النصوص (OCR)" },
              { icon: "share-outline" as const, text: "مشاركة وتصدير TXT" },
            ].map((f, i) => (
              <View key={i} style={styles.featureRow}>
                <View style={[styles.featureDot, { backgroundColor: c.border }]}>
                  <Ionicons name={f.icon} size={14} color={c.textSecondary} />
                </View>
                <Text style={[styles.featureText, { color: c.textSecondary }]}>{f.text}</Text>
              </View>
            ))}
          </View>
        </View>

        {selectedCase && (
          <View style={[styles.caseBar, { backgroundColor: c.surface, borderColor: c.border, paddingBottom: bottomPad + 8 }]}>
            <Ionicons name="briefcase" size={14} color={c.textMuted} />
            <Text style={[styles.caseBarText, { color: c.textSecondary }]} numberOfLines={1}>{selectedCase.title}</Text>
          </View>
        )}
      </View>
    );
  }

  if (step === "processing") {
    const pct = processingProgress.total > 0
      ? Math.round((processingProgress.current / processingProgress.total) * 100) : 0;
    return (
      <View style={[styles.container, styles.centerContent, { backgroundColor: c.background }]}>
        <View style={[styles.processingIcon, { borderColor: c.border }]}>
          <ActivityIndicator size="large" color={c.white} />
        </View>
        <Text style={[styles.processingLabel, { color: c.textPrimary }]}>معالجة ذكية للمستندات</Text>
        <Text style={[styles.processingHint, { color: c.textMuted }]}>
          كشف الحدود • اقتصاص تلقائي • تحسين النصوص
        </Text>
        <View style={styles.progressBarWrap}>
          <View style={[styles.progressBarTrack, { backgroundColor: c.surface }]}>
            <View style={[styles.progressBarFill, { backgroundColor: c.white, width: `${pct}%` as any }]} />
          </View>
          <Text style={[styles.progressBarText, { color: c.textMuted }]}>
            {processingProgress.current} / {processingProgress.total} صورة
          </Text>
        </View>
      </View>
    );
  }

  if (step === "generating") {
    return (
      <View style={[styles.container, styles.centerContent, { backgroundColor: c.background }]}>
        <ActivityIndicator size="large" color={c.white} />
        <Text style={[styles.processingLabel, { color: c.textPrimary }]}>جاري إنشاء PDF...</Text>
        <Text style={[styles.processingHint, { color: c.textMuted }]}>{pages.length} صفحة مع شريط الأمان</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <Modal visible={showCasePicker} animationType="slide" transparent onRequestClose={() => setShowCasePicker(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { backgroundColor: c.surface }]}>
            <View style={[styles.modalHandle, { backgroundColor: c.border }]} />
            <View style={[styles.modalHeader, { borderBottomColor: c.border }]}>
              <Text style={[styles.modalTitle, { color: c.textPrimary }]}>اختر الملف القضائي</Text>
              <TouchableOpacity onPress={() => setShowCasePicker(false)} style={[styles.modalClose, { backgroundColor: c.surfaceElevated }]}>
                <Ionicons name="close" size={18} color={c.textMuted} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={casesData ?? []}
              keyExtractor={(item) => item.id}
              style={{ maxHeight: 440 }}
              renderItem={({ item }) => {
                const isSelected = selectedCase?.id === item.id;
                return (
                  <TouchableOpacity
                    style={[styles.caseItem, { borderBottomColor: c.border }, isSelected && { backgroundColor: c.white + "08" }]}
                    onPress={() => {
                      setSelectedCase({ id: item.id, title: item.title });
                      setShowCasePicker(false);
                    }}
                  >
                    <View style={styles.caseItemContent}>
                      <Text style={[styles.caseItemTitle, { color: c.textPrimary }]}>{item.title}</Text>
                      {item.case_number && (
                        <Text style={[styles.caseItemNum, { color: c.textMuted }]}>{item.case_number}</Text>
                      )}
                    </View>
                    {isSelected && <Ionicons name="checkmark-circle" size={20} color={c.white} />}
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                <View style={styles.emptyList}>
                  <Ionicons name="folder-open-outline" size={32} color={c.textMuted} />
                  <Text style={[styles.emptyListText, { color: c.textMuted }]}>لا توجد ملفات قضائية</Text>
                </View>
              }
            />
          </View>
        </View>
      </Modal>

      <View style={[styles.header, { paddingTop: topPad + 8, backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <TouchableOpacity onPress={resetAll} style={styles.headerBtn}>
          <Ionicons name="arrow-forward" size={20} color={c.textSecondary} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: c.textPrimary }]}>
            {step === "done" ? "PDF جاهز" : `${pages.length} صفحة`}
          </Text>
        </View>
        {step !== "done" && (
          <TouchableOpacity onPress={pickImages} style={styles.headerBtn}>
            <Ionicons name="add" size={22} color={c.textSecondary} />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        {selectedCase && (
          <TouchableOpacity
            style={[styles.caseTag, { backgroundColor: c.surface, borderColor: c.border }]}
            onPress={() => setShowCasePicker(true)}
          >
            <Ionicons name="briefcase-outline" size={14} color={c.textMuted} />
            <Text style={[styles.caseTagText, { color: c.textSecondary }]} numberOfLines={1}>{selectedCase.title}</Text>
            <Ionicons name="chevron-down" size={14} color={c.textMuted} />
          </TouchableOpacity>
        )}

        <View style={styles.pagesGrid}>
          {pages.map((page, idx) => (
            <View key={page.id} style={styles.pageCard}>
              <Image source={{ uri: page.uri }} style={[styles.pageImage, { borderColor: c.border }]} />
              <View style={styles.pageOverlay}>
                <View style={[styles.pageBadge, { backgroundColor: c.black + "cc" }]}>
                  <Text style={styles.pageBadgeText}>{idx + 1}</Text>
                </View>
                <TouchableOpacity
                  style={[styles.pageRemove, { backgroundColor: "#ef4444cc" }]}
                  onPress={() => removePage(page.id)}
                >
                  <Ionicons name="close" size={12} color="#fff" />
                </TouchableOpacity>
              </View>
              <View style={styles.pageActions}>
                {idx > 0 && (
                  <TouchableOpacity onPress={() => movePage(idx, -1)} style={[styles.moveBtn, { backgroundColor: c.surface }]}>
                    <Ionicons name="arrow-forward" size={12} color={c.textMuted} />
                  </TouchableOpacity>
                )}
                {idx < pages.length - 1 && (
                  <TouchableOpacity onPress={() => movePage(idx, 1)} style={[styles.moveBtn, { backgroundColor: c.surface }]}>
                    <Ionicons name="arrow-back" size={12} color={c.textMuted} />
                  </TouchableOpacity>
                )}
              </View>
            </View>
          ))}

          {step !== "done" && (
            <TouchableOpacity
              style={[styles.addPageCard, { borderColor: c.border }]}
              onPress={pickImages}
            >
              <Ionicons name="add" size={28} color={c.textMuted} />
              <Text style={[styles.addPageText, { color: c.textMuted }]}>إضافة</Text>
            </TouchableOpacity>
          )}
        </View>

        {step === "done" && pdfUri && (
          <View style={styles.resultSection}>
            <View style={[styles.successBanner, { backgroundColor: "#22c55e18", borderColor: "#22c55e44" }]}>
              <Ionicons name="checkmark-circle" size={20} color="#22c55e" />
              <Text style={[styles.successText, { color: "#22c55e" }]}>تم إنشاء PDF بنجاح — {pages.length} صفحة</Text>
            </View>

            <View style={styles.actionGrid}>
              <TouchableOpacity
                style={[styles.actionCard, { backgroundColor: c.surface, borderColor: c.border }]}
                onPress={sharePdf}
              >
                <View style={[styles.actionIconWrap, { backgroundColor: "#3b82f620" }]}>
                  <Ionicons name="share-outline" size={20} color="#3b82f6" />
                </View>
                <Text style={[styles.actionTitle, { color: c.textPrimary }]}>مشاركة PDF</Text>
                <Text style={[styles.actionDesc, { color: c.textMuted }]}>إرسال أو حفظ</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionCard, { backgroundColor: c.surface, borderColor: c.border }]}
                onPress={() => {
                  if (!selectedCase) {
                    setShowCasePicker(true);
                  } else {
                    uploadToServer();
                  }
                }}
              >
                <View style={[styles.actionIconWrap, { backgroundColor: "#8b5cf620" }]}>
                  <Ionicons name="cloud-upload-outline" size={20} color="#8b5cf6" />
                </View>
                <Text style={[styles.actionTitle, { color: c.textPrimary }]}>رفع للخادم</Text>
                <Text style={[styles.actionDesc, { color: c.textMuted }]}>حفظ في القضية</Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.ocrSection, { backgroundColor: c.surface, borderColor: c.border }]}>
              <View style={styles.ocrHeader}>
                <View style={styles.ocrTitleRow}>
                  <Ionicons name="text-outline" size={16} color={c.textSecondary} />
                  <Text style={[styles.ocrTitle, { color: c.textPrimary }]}>استخراج النصوص</Text>
                </View>
                {ocrText ? (
                  <TouchableOpacity onPress={shareText} style={[styles.ocrExportBtn, { borderColor: c.border }]}>
                    <Ionicons name="download-outline" size={14} color={c.textSecondary} />
                    <Text style={[styles.ocrExportText, { color: c.textSecondary }]}>تصدير TXT</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              {ocrLoading ? (
                <View style={styles.ocrLoading}>
                  <ActivityIndicator size="small" color={c.white} />
                  <Text style={[styles.ocrLoadingText, { color: c.textMuted }]}>جاري استخراج النصوص من {pages.length} صفحة...</Text>
                </View>
              ) : ocrText ? (
                <View style={[styles.ocrResult, { backgroundColor: c.background, borderColor: c.border }]}>
                  <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled>
                    <Text style={[styles.ocrResultText, { color: c.textSecondary }]} selectable>{ocrText}</Text>
                  </ScrollView>
                </View>
              ) : (
                <TouchableOpacity
                  style={[styles.ocrStartBtn, { borderColor: c.border }]}
                  onPress={runOcr}
                >
                  <Ionicons name="scan-outline" size={18} color={c.textSecondary} />
                  <Text style={[styles.ocrStartText, { color: c.textSecondary }]}>بدء استخراج النصوص من الصور</Text>
                </TouchableOpacity>
              )}
            </View>

            <TouchableOpacity
              style={[styles.newScanBtn, { borderColor: c.border }]}
              onPress={resetAll}
            >
              <Ionicons name="refresh-outline" size={16} color={c.textMuted} />
              <Text style={[styles.newScanText, { color: c.textMuted }]}>مسح ضوئي جديد</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {step === "ready" && pages.length > 0 && (
        <View style={[styles.bottomBar, { paddingBottom: bottomPad + 8, backgroundColor: c.background, borderTopColor: c.border }]}>
          <TouchableOpacity
            style={[styles.generateBtn, { backgroundColor: c.white }]}
            onPress={generatePdf}
            activeOpacity={0.85}
          >
            <Ionicons name="document" size={20} color={c.black} />
            <Text style={[styles.generateBtnText, { color: c.black }]}>
              إنشاء PDF — {pages.length} صفحة
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerContent: { alignItems: "center", justifyContent: "center", gap: 16 },

  emptyHeader: { alignItems: "center", paddingHorizontal: 24, gap: 6 },
  emptyTitle: { fontSize: 22, fontWeight: "800" },
  emptySubtitle: { fontSize: 13, textAlign: "center" },

  emptyCenter: { flex: 1, alignItems: "center", justifyContent: "center", gap: 24, paddingHorizontal: 32 },
  bigIconWrap: {
    width: 100, height: 100, borderRadius: 50, borderWidth: 1.5,
    alignItems: "center", justifyContent: "center", marginBottom: 8,
  },
  mainPickBtn: {
    flexDirection: "row-reverse", alignItems: "center", gap: 10,
    paddingHorizontal: 32, paddingVertical: 16, borderRadius: 14,
    width: "100%", justifyContent: "center",
  },
  mainPickBtnText: { fontSize: 16, fontWeight: "800" },

  featureList: { gap: 14, width: "100%", paddingHorizontal: 8 },
  featureRow: { flexDirection: "row-reverse", alignItems: "center", gap: 12 },
  featureDot: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  featureText: { fontSize: 13, fontWeight: "500" },

  caseBar: {
    flexDirection: "row-reverse", alignItems: "center", gap: 8,
    paddingHorizontal: 20, paddingTop: 12, borderTopWidth: 1,
  },
  caseBarText: { fontSize: 12, flex: 1, textAlign: "right" },

  processingIcon: {
    width: 80, height: 80, borderRadius: 40, borderWidth: 1,
    alignItems: "center", justifyContent: "center", marginBottom: 8,
  },
  processingLabel: { fontSize: 17, fontWeight: "700" },
  processingHint: { fontSize: 13, textAlign: "center" },
  progressBarWrap: { width: "80%", gap: 8, marginTop: 8 },
  progressBarTrack: { height: 4, borderRadius: 2, overflow: "hidden" },
  progressBarFill: { height: 4, borderRadius: 2 },
  progressBarText: { fontSize: 12, textAlign: "center" },

  header: {
    flexDirection: "row-reverse", alignItems: "center",
    paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1,
  },
  headerBtn: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  headerCenter: { flex: 1, alignItems: "center" },
  headerTitle: { fontSize: 16, fontWeight: "700" },

  scrollContent: { padding: 16, gap: 16 },

  caseTag: {
    flexDirection: "row-reverse", alignItems: "center",
    padding: 10, borderRadius: 10, borderWidth: 1, gap: 8,
  },
  caseTagText: { fontSize: 13, flex: 1, textAlign: "right" },

  pagesGrid: {
    flexDirection: "row-reverse", flexWrap: "wrap", gap: 10,
  },
  pageCard: { position: "relative" },
  pageImage: { width: 105, height: 140, borderRadius: 10, borderWidth: 1 },
  pageOverlay: {
    position: "absolute", top: 4, left: 4, right: 4,
    flexDirection: "row", justifyContent: "space-between",
  },
  pageBadge: {
    width: 20, height: 20, borderRadius: 10,
    alignItems: "center", justifyContent: "center",
  },
  pageBadgeText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  pageRemove: {
    width: 20, height: 20, borderRadius: 10,
    alignItems: "center", justifyContent: "center",
  },
  pageActions: {
    flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 4,
  },
  moveBtn: {
    width: 24, height: 24, borderRadius: 12,
    alignItems: "center", justifyContent: "center",
  },
  addPageCard: {
    width: 105, height: 140, borderRadius: 10,
    borderWidth: 1.5, borderStyle: "dashed",
    alignItems: "center", justifyContent: "center", gap: 4,
  },
  addPageText: { fontSize: 11, fontWeight: "600" },

  resultSection: { gap: 16 },
  successBanner: {
    flexDirection: "row-reverse", alignItems: "center", gap: 8,
    padding: 14, borderRadius: 12, borderWidth: 1,
  },
  successText: { fontSize: 14, fontWeight: "700" },

  actionGrid: { flexDirection: "row-reverse", gap: 10 },
  actionCard: {
    flex: 1, alignItems: "center", gap: 8,
    padding: 16, borderRadius: 12, borderWidth: 1,
  },
  actionIconWrap: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: "center", justifyContent: "center",
  },
  actionTitle: { fontSize: 13, fontWeight: "700" },
  actionDesc: { fontSize: 11 },

  ocrSection: { borderRadius: 12, borderWidth: 1, padding: 14, gap: 12 },
  ocrHeader: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  ocrTitleRow: { flexDirection: "row-reverse", alignItems: "center", gap: 6 },
  ocrTitle: { fontSize: 14, fontWeight: "700" },
  ocrExportBtn: {
    flexDirection: "row-reverse", alignItems: "center", gap: 4,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1,
  },
  ocrExportText: { fontSize: 11, fontWeight: "600" },
  ocrLoading: { flexDirection: "row-reverse", alignItems: "center", gap: 10, paddingVertical: 16, justifyContent: "center" },
  ocrLoadingText: { fontSize: 12 },
  ocrResult: { borderRadius: 8, borderWidth: 1, padding: 12 },
  ocrResultText: { fontSize: 13, lineHeight: 22, textAlign: "right" },
  ocrStartBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 14, borderRadius: 10, borderWidth: 1, borderStyle: "dashed",
  },
  ocrStartText: { fontSize: 13, fontWeight: "600" },

  newScanBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 6, paddingVertical: 12, borderRadius: 10, borderWidth: 1,
  },
  newScanText: { fontSize: 13, fontWeight: "600" },

  bottomBar: {
    position: "absolute", bottom: 0, left: 0, right: 0,
    paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1,
  },
  generateBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 10, paddingVertical: 16, borderRadius: 14,
  },
  generateBtnText: { fontSize: 16, fontWeight: "800" },

  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  modalSheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 40 },
  modalHandle: { width: 36, height: 4, borderRadius: 2, alignSelf: "center", marginTop: 10, marginBottom: 8 },
  modalHeader: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1,
  },
  modalTitle: { fontSize: 16, fontWeight: "700" },
  modalClose: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  caseItem: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1,
  },
  caseItemContent: { flex: 1, gap: 2 },
  caseItemTitle: { fontSize: 14, fontWeight: "600", textAlign: "right" },
  caseItemNum: { fontSize: 11, textAlign: "right" },
  emptyList: { alignItems: "center", justifyContent: "center", paddingVertical: 60, gap: 10 },
  emptyListText: { fontSize: 13 },
});
