import React, { useState, useCallback, useRef, useEffect } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, Platform,
  Image, ScrollView, ActivityIndicator, Modal, FlatList,
  Linking, Dimensions, useWindowDimensions,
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

type AppStep = "pick" | "processing" | "preview";

export default function ScannerScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const params = useLocalSearchParams<{ case_id?: string; case_title?: string }>();
  const scrollRef = useRef<ScrollView>(null);

  const [pages, setPages] = useState<PageItem[]>([]);
  const [step, setStep] = useState<AppStep>("pick");
  const [processingProgress, setProcessingProgress] = useState({ current: 0, total: 0 });
  const [pdfUri, setPdfUri] = useState<string | null>(null);
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const [ocrText, setOcrText] = useState("");
  const [ocrLoading, setOcrLoading] = useState(false);
  const [showCasePicker, setShowCasePicker] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [currentPage, setCurrentPage] = useState(0);
  const [selectedCase, setSelectedCase] = useState<{ id: string; title: string } | null>(
    params.case_id ? { id: params.case_id, title: params.case_title || "" } : null
  );

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;
  const pageW = screenW - 32;
  const pageH = pageW * 1.414;

  const { data: casesData } = useQuery({
    queryKey: ["/api/mobile/cases"],
    queryFn: () => apiRequest<{ cases: Case[] }>("/api/mobile/cases"),
    select: (d) => d.cases,
  });

  const processOnServer = useCallback(async (uris: string[]): Promise<string[]> => {
    const [token, serverUrl] = await Promise.all([getToken(), getServerUrl()]);
    if (!serverUrl) throw new Error("no server");
    const formData = new FormData();
    uris.forEach((uri, i) => {
      formData.append("images", { uri, type: "image/jpeg", name: `page_${i}.jpg` } as any);
    });
    const headers: Record<string, string> = {};
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch(`${serverUrl}/api/mobile/process-scan`, {
      method: "POST", body: formData, headers,
    });
    if (!res.ok) throw new Error("fail");
    const data = await res.json() as { filenames: string[] };
    return data.filenames.map(f => `${serverUrl}/uploads/mobile-scans/${f}`);
  }, []);

  const buildPdfHtml = useCallback(async (items: PageItem[]) => {
    const officeName = await getOfficeName() || "مكتب المحاماة";
    const docId = generateDocumentId();
    const date = new Date().toLocaleDateString("ar-MA", {
      year: "numeric", month: "long", day: "numeric",
    });
    const pagesHtml = items.map((p, i) => `
      <div style="page-break-after:always;display:flex;flex-direction:column;min-height:100vh;background:#fff;">
        <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 14px;background:#f5f5f5;border-bottom:1px solid #ddd;direction:rtl;">
          <span style="font-size:10px;color:#666;">الصفحة ${i + 1} من ${items.length}</span>
          <span style="font-size:10px;color:#333;font-weight:bold;">${officeName}</span>
        </div>
        <img src="${p.uri}" style="width:100%;flex:1;object-fit:contain;display:block;" />
        <div style="display:flex;align-items:center;gap:10px;padding:8px 14px;background:#fafafa;border-top:2px solid #222;direction:rtl;">
          <div style="flex:1;text-align:right;">
            <div style="font-size:12px;font-weight:900;color:#111;">${officeName}</div>
            <div style="font-size:9px;color:#555;margin-top:2px;">${date}</div>
            <div style="font-size:8px;color:#999;margin-top:2px;font-family:monospace;direction:ltr;text-align:left;">${docId}</div>
          </div>
          <div style="width:40px;height:40px;border:2px solid #222;border-radius:50%;display:flex;align-items:center;justify-content:center;">
            <span style="font-size:7px;font-weight:900;color:#222;text-align:center;line-height:1.1;">وثيقة<br/>رسمية</span>
          </div>
        </div>
      </div>
    `).join("");
    return `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"/><style>*{margin:0;padding:0;box-sizing:border-box;}body{background:#fff;font-family:Arial,sans-serif;}</style></head><body>${pagesHtml}</body></html>`;
  }, []);

  const pickImages = useCallback(async () => {
    const { granted } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!granted) { Linking.openSettings(); return; }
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
            rawUris[i], [{ resize: { width: 2000 } }],
            { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG }
          );
          processedUris.push(r.uri);
        }
      }

      const newPages: PageItem[] = processedUris.map(uri => ({
        id: Math.random().toString(36).slice(2), uri,
      }));

      const allPages = [...pages, ...newPages];
      setPages(allPages);
      setCurrentPage(pages.length);
      setPdfUri(null);
      setOcrText("");
      setStep("preview");

      setPdfGenerating(true);
      try {
        const html = await buildPdfHtml(allPages);
        const { uri } = await Print.printToFileAsync({ html, base64: false });
        setPdfUri(uri);
      } catch {} finally {
        setPdfGenerating(false);
      }

      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      setStep(pages.length > 0 ? "preview" : "pick");
    }
  }, [pages, processOnServer, buildPdfHtml]);

  const removePage = useCallback((id: string) => {
    setPages(prev => {
      const updated = prev.filter(p => p.id !== id);
      if (updated.length === 0) {
        setStep("pick");
        setPdfUri(null);
        setOcrText("");
      } else {
        setPdfUri(null);
      }
      return updated;
    });
    setCurrentPage(p => Math.max(0, p - 1));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  const regeneratePdf = useCallback(async () => {
    if (pages.length === 0) return;
    setPdfGenerating(true);
    try {
      const html = await buildPdfHtml(pages);
      const { uri } = await Print.printToFileAsync({ html, base64: false });
      setPdfUri(uri);
    } catch {} finally {
      setPdfGenerating(false);
    }
  }, [pages, buildPdfHtml]);

  useEffect(() => {
    if (step === "preview" && pages.length > 0 && !pdfUri && !pdfGenerating) {
      regeneratePdf();
    }
  }, [pages, step]);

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
      if (!serverUrl) throw new Error("no server");
      let allText = "";
      for (let i = 0; i < pages.length; i++) {
        const formData = new FormData();
        formData.append("image", { uri: pages[i].uri, type: "image/jpeg", name: `page_${i}.jpg` } as any);
        const headers: Record<string, string> = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;
        const res = await fetch(`${serverUrl}/api/mobile/ocr`, { method: "POST", body: formData, headers });
        if (res.ok) {
          const data = await res.json();
          if (data?.text) allText += `--- الصفحة ${i + 1} ---\n${data.text}\n\n`;
        }
      }
      setOcrText(allText.trim() || "لم يتم العثور على نصوص");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      setOcrText("خطأ في استخراج النصوص");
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
    if (!pdfUri || !selectedCase) return;
    setUploading(true);
    try {
      const [token, serverUrl] = await Promise.all([getToken(), getServerUrl()]);
      if (!serverUrl) throw new Error("no server");
      const formData = new FormData();
      formData.append("file", { uri: pdfUri, type: "application/pdf", name: "scan.pdf" } as any);
      formData.append("case_id", selectedCase.id);
      formData.append("title", `مسح ضوئي — ${new Date().toLocaleDateString("ar-MA")}`);
      if (ocrText) formData.append("extracted_text", ocrText);
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;
      await fetch(`${serverUrl}/api/mobile/upload-document`, { method: "POST", body: formData, headers });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setShowActions(false);
    } catch {} finally {
      setUploading(false);
    }
  }, [pdfUri, selectedCase, ocrText]);

  const resetAll = useCallback(() => {
    setPages([]);
    setPdfUri(null);
    setOcrText("");
    setStep("pick");
    setCurrentPage(0);
    setShowActions(false);
  }, []);

  if (step === "pick") {
    return (
      <View style={[styles.container, { backgroundColor: c.background }]}>
        <View style={[styles.emptyHeader, { paddingTop: topPad + 16 }]}>
          <Text style={[styles.emptyTitle, { color: c.textPrimary }]}>الماسح الضوئي</Text>
          <Text style={[styles.emptySubtitle, { color: c.textMuted }]}>حوّل صورك إلى مستندات PDF احترافية</Text>
        </View>

        <View style={styles.emptyCenter}>
          <View style={[styles.bigIconWrap, { borderColor: c.border }]}>
            <Ionicons name="scan" size={44} color={c.textMuted} />
          </View>

          <TouchableOpacity
            style={[styles.mainPickBtn, { backgroundColor: c.white }]}
            onPress={pickImages}
            activeOpacity={0.85}
          >
            <Ionicons name="images" size={22} color={c.black} />
            <Text style={[styles.mainPickBtnText, { color: c.black }]}>اختر الصور من المعرض</Text>
          </TouchableOpacity>

          <View style={styles.featureList}>
            {[
              { icon: "crop-outline" as const, text: "اقتصاص ذكي وكشف الحدود" },
              { icon: "color-wand-outline" as const, text: "تحسين وتنظيف النصوص تلقائياً" },
              { icon: "document-text-outline" as const, text: "تحويل فوري إلى PDF" },
              { icon: "text-outline" as const, text: "استخراج النصوص وتصدير TXT" },
            ].map((f, i) => (
              <View key={i} style={styles.featureRow}>
                <View style={[styles.featureDot, { backgroundColor: c.surface, borderColor: c.border }]}>
                  <Ionicons name={f.icon} size={15} color={c.textSecondary} />
                </View>
                <Text style={[styles.featureText, { color: c.textSecondary }]}>{f.text}</Text>
              </View>
            ))}
          </View>
        </View>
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
        <Text style={[styles.processingLabel, { color: c.textPrimary }]}>معالجة ذكية</Text>
        <Text style={[styles.processingHint, { color: c.textMuted }]}>
          كشف الحدود • اقتصاص • تحسين النصوص
        </Text>
        <View style={styles.progressBarWrap}>
          <View style={[styles.progressBarTrack, { backgroundColor: c.surface }]}>
            <View style={[styles.progressBarFill, { backgroundColor: c.white, width: `${pct}%` as any }]} />
          </View>
          <Text style={[styles.progressBarText, { color: c.textMuted }]}>
            {processingProgress.current} / {processingProgress.total}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      {/* Case Picker Modal */}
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
                const sel = selectedCase?.id === item.id;
                return (
                  <TouchableOpacity
                    style={[styles.caseItem, { borderBottomColor: c.border }, sel && { backgroundColor: c.white + "08" }]}
                    onPress={() => { setSelectedCase({ id: item.id, title: item.title }); setShowCasePicker(false); }}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.caseItemTitle, { color: c.textPrimary }]}>{item.title}</Text>
                      {item.case_number && <Text style={[{ fontSize: 11, color: c.textMuted, textAlign: "right" }]}>{item.case_number}</Text>}
                    </View>
                    {sel && <Ionicons name="checkmark-circle" size={20} color={c.white} />}
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                <View style={{ alignItems: "center", paddingVertical: 60, gap: 10 }}>
                  <Ionicons name="folder-open-outline" size={32} color={c.textMuted} />
                  <Text style={{ fontSize: 13, color: c.textMuted }}>لا توجد ملفات قضائية</Text>
                </View>
              }
            />
          </View>
        </View>
      </Modal>

      {/* Actions Bottom Sheet */}
      <Modal visible={showActions} animationType="slide" transparent onRequestClose={() => setShowActions(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowActions(false)}>
          <View style={[styles.actionsSheet, { backgroundColor: c.surface, paddingBottom: bottomPad + 16 }]}>
            <View style={[styles.modalHandle, { backgroundColor: c.border }]} />

            <View style={styles.actionsGrid}>
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: c.surfaceElevated }]}
                onPress={() => { setShowActions(false); sharePdf(); }}
                disabled={!pdfUri || pdfGenerating}
              >
                <Ionicons name="share-outline" size={22} color={pdfUri ? "#3b82f6" : c.textMuted} />
                <Text style={[styles.actionBtnText, { color: c.textPrimary }]}>مشاركة PDF</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: c.surfaceElevated }]}
                onPress={() => {
                  setShowActions(false);
                  if (!selectedCase) { setShowCasePicker(true); }
                  else { uploadToServer(); }
                }}
                disabled={!pdfUri || uploading}
              >
                {uploading
                  ? <ActivityIndicator size="small" color="#8b5cf6" />
                  : <Ionicons name="cloud-upload-outline" size={22} color={pdfUri ? "#8b5cf6" : c.textMuted} />
                }
                <Text style={[styles.actionBtnText, { color: c.textPrimary }]}>رفع للقضية</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: c.surfaceElevated }]}
                onPress={() => { setShowActions(false); runOcr(); }}
                disabled={ocrLoading}
              >
                <Ionicons name="text-outline" size={22} color="#f59e0b" />
                <Text style={[styles.actionBtnText, { color: c.textPrimary }]}>استخراج النصوص</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: c.surfaceElevated }]}
                onPress={() => { setShowActions(false); pickImages(); }}
              >
                <Ionicons name="add-circle-outline" size={22} color="#22c55e" />
                <Text style={[styles.actionBtnText, { color: c.textPrimary }]}>إضافة صور</Text>
              </TouchableOpacity>
            </View>

            {selectedCase && (
              <TouchableOpacity
                style={[styles.caseTagInSheet, { borderColor: c.border }]}
                onPress={() => setShowCasePicker(true)}
              >
                <Ionicons name="briefcase-outline" size={14} color={c.textMuted} />
                <Text style={[styles.caseTagText, { color: c.textSecondary }]} numberOfLines={1}>{selectedCase.title}</Text>
                <Ionicons name="chevron-down" size={12} color={c.textMuted} />
              </TouchableOpacity>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Header */}
      <View style={[styles.header, { paddingTop: topPad + 8, backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <TouchableOpacity onPress={resetAll} style={styles.headerBtn} hitSlop={8}>
          <Ionicons name="close" size={22} color={c.textSecondary} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: c.textPrimary }]}>
            {pdfGenerating ? "جاري إنشاء PDF..." : pdfUri ? "PDF جاهز" : `${pages.length} صفحة`}
          </Text>
          {pdfGenerating && <ActivityIndicator size="small" color={c.textMuted} style={{ marginRight: 6 }} />}
        </View>
        <TouchableOpacity onPress={() => setShowActions(true)} style={styles.headerBtn} hitSlop={8}>
          <Ionicons name="ellipsis-horizontal" size={22} color={c.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Document Preview - Full page scroll like CamScanner */}
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.docScroll, { paddingBottom: bottomPad + 100 }]}
        showsVerticalScrollIndicator={false}
        onScroll={(e) => {
          const y = e.nativeEvent.contentOffset.y;
          const idx = Math.round(y / (pageH + 12));
          if (idx !== currentPage && idx >= 0 && idx < pages.length) setCurrentPage(idx);
        }}
        scrollEventThrottle={100}
      >
        {pages.map((page, idx) => (
          <View key={page.id} style={[styles.docPage, { width: pageW }]}>
            <View style={[styles.docPageInner, { backgroundColor: "#fff", borderColor: c.border }]}>
              <Image
                source={{ uri: page.uri }}
                style={[styles.docPageImage, { width: pageW - 2, height: pageH - 32 }]}
                resizeMode="contain"
              />
              <View style={styles.docPageFooter}>
                <Text style={styles.docPageNum}>الصفحة {idx + 1} من {pages.length}</Text>
              </View>
            </View>
            <TouchableOpacity
              style={[styles.removePageFloat, { backgroundColor: "#ef4444" }]}
              onPress={() => removePage(page.id)}
            >
              <Ionicons name="trash-outline" size={14} color="#fff" />
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>

      {/* OCR Result Overlay */}
      {(ocrLoading || ocrText) && (
        <View style={[styles.ocrOverlay, { backgroundColor: c.surface, borderTopColor: c.border }]}>
          <View style={styles.ocrOverlayHeader}>
            <View style={styles.ocrTitleRow}>
              <Ionicons name="text-outline" size={15} color={c.textSecondary} />
              <Text style={[styles.ocrOverlayTitle, { color: c.textPrimary }]}>
                {ocrLoading ? "جاري الاستخراج..." : "النصوص المستخرجة"}
              </Text>
            </View>
            <View style={styles.ocrOverlayBtns}>
              {ocrText && !ocrLoading && (
                <TouchableOpacity onPress={shareText} style={[styles.ocrExportBtn, { borderColor: c.border }]}>
                  <Ionicons name="download-outline" size={13} color={c.textSecondary} />
                  <Text style={[styles.ocrExportText, { color: c.textSecondary }]}>TXT</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={() => { setOcrText(""); setOcrLoading(false); }}>
                <Ionicons name="close-circle" size={22} color={c.textMuted} />
              </TouchableOpacity>
            </View>
          </View>
          {ocrLoading ? (
            <View style={styles.ocrLoadingWrap}>
              <ActivityIndicator size="small" color={c.white} />
            </View>
          ) : (
            <ScrollView style={{ maxHeight: 180 }} nestedScrollEnabled showsVerticalScrollIndicator>
              <Text style={[styles.ocrResultText, { color: c.textSecondary }]} selectable>{ocrText}</Text>
            </ScrollView>
          )}
        </View>
      )}

      {/* Bottom Bar */}
      <View style={[styles.bottomBar, { paddingBottom: bottomPad + 8, backgroundColor: c.background, borderTopColor: c.border }]}>
        <View style={styles.bottomRow}>
          <TouchableOpacity onPress={pickImages} style={[styles.bottomSmallBtn, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Ionicons name="add" size={20} color={c.textSecondary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.bottomMainBtn, { backgroundColor: pdfUri ? c.white : c.surface, opacity: pdfGenerating ? 0.6 : 1 }]}
            onPress={pdfUri ? sharePdf : undefined}
            disabled={pdfGenerating || !pdfUri}
            activeOpacity={0.85}
          >
            {pdfGenerating ? (
              <>
                <ActivityIndicator size="small" color={c.textMuted} />
                <Text style={[styles.bottomMainText, { color: c.textMuted }]}>إنشاء PDF...</Text>
              </>
            ) : pdfUri ? (
              <>
                <Ionicons name="share-outline" size={18} color={c.black} />
                <Text style={[styles.bottomMainText, { color: c.black }]}>مشاركة PDF</Text>
              </>
            ) : (
              <>
                <Ionicons name="document-outline" size={18} color={c.textMuted} />
                <Text style={[styles.bottomMainText, { color: c.textMuted }]}>PDF غير جاهز</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setShowActions(true)}
            style={[styles.bottomSmallBtn, { backgroundColor: c.surface, borderColor: c.border }]}
          >
            <Ionicons name="ellipsis-horizontal" size={20} color={c.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerContent: { alignItems: "center", justifyContent: "center", gap: 16 },

  emptyHeader: { alignItems: "center", paddingHorizontal: 24, gap: 6 },
  emptyTitle: { fontSize: 24, fontWeight: "800" },
  emptySubtitle: { fontSize: 13, textAlign: "center" },

  emptyCenter: { flex: 1, alignItems: "center", justifyContent: "center", gap: 28, paddingHorizontal: 32 },
  bigIconWrap: {
    width: 100, height: 100, borderRadius: 50, borderWidth: 1.5,
    alignItems: "center", justifyContent: "center",
  },
  mainPickBtn: {
    flexDirection: "row-reverse", alignItems: "center", gap: 10,
    paddingHorizontal: 32, paddingVertical: 16, borderRadius: 14,
    width: "100%", justifyContent: "center",
  },
  mainPickBtnText: { fontSize: 16, fontWeight: "800" },

  featureList: { gap: 16, width: "100%", paddingHorizontal: 8 },
  featureRow: { flexDirection: "row-reverse", alignItems: "center", gap: 12 },
  featureDot: {
    width: 34, height: 34, borderRadius: 17,
    alignItems: "center", justifyContent: "center", borderWidth: 1,
  },
  featureText: { fontSize: 13, fontWeight: "500" },

  processingIcon: {
    width: 80, height: 80, borderRadius: 40, borderWidth: 1,
    alignItems: "center", justifyContent: "center", marginBottom: 8,
  },
  processingLabel: { fontSize: 18, fontWeight: "700" },
  processingHint: { fontSize: 13, textAlign: "center" },
  progressBarWrap: { width: "70%", gap: 8, marginTop: 8 },
  progressBarTrack: { height: 3, borderRadius: 2, overflow: "hidden" },
  progressBarFill: { height: 3, borderRadius: 2 },
  progressBarText: { fontSize: 12, textAlign: "center" },

  header: {
    flexDirection: "row-reverse", alignItems: "center",
    paddingHorizontal: 14, paddingBottom: 10, borderBottomWidth: 1,
  },
  headerBtn: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  headerCenter: { flex: 1, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 15, fontWeight: "700" },

  docScroll: { alignItems: "center", paddingTop: 12, gap: 12 },
  docPage: { position: "relative", marginBottom: 0 },
  docPageInner: {
    borderRadius: 4, borderWidth: 1, overflow: "hidden",
    shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 }, elevation: 4,
  },
  docPageImage: { backgroundColor: "#fff" },
  docPageFooter: {
    paddingVertical: 6, paddingHorizontal: 12,
    backgroundColor: "#f5f5f5", borderTopWidth: 1, borderTopColor: "#eee",
  },
  docPageNum: { fontSize: 10, color: "#888", textAlign: "center" },
  removePageFloat: {
    position: "absolute", top: 8, left: 8,
    width: 28, height: 28, borderRadius: 14,
    alignItems: "center", justifyContent: "center",
    shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 }, elevation: 6,
  },

  ocrOverlay: {
    position: "absolute", bottom: 80, left: 0, right: 0,
    borderTopWidth: 1, padding: 14, gap: 10,
  },
  ocrOverlayHeader: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between",
  },
  ocrTitleRow: { flexDirection: "row-reverse", alignItems: "center", gap: 6 },
  ocrOverlayTitle: { fontSize: 13, fontWeight: "700" },
  ocrOverlayBtns: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  ocrExportBtn: {
    flexDirection: "row-reverse", alignItems: "center", gap: 4,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, borderWidth: 1,
  },
  ocrExportText: { fontSize: 11, fontWeight: "600" },
  ocrLoadingWrap: { paddingVertical: 20, alignItems: "center" },
  ocrResultText: { fontSize: 13, lineHeight: 22, textAlign: "right" },

  bottomBar: {
    position: "absolute", bottom: 0, left: 0, right: 0,
    paddingHorizontal: 16, paddingTop: 10, borderTopWidth: 1,
  },
  bottomRow: { flexDirection: "row-reverse", alignItems: "center", gap: 10 },
  bottomSmallBtn: {
    width: 44, height: 44, borderRadius: 22,
    alignItems: "center", justifyContent: "center", borderWidth: 1,
  },
  bottomMainBtn: {
    flex: 1, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 14, borderRadius: 12,
  },
  bottomMainText: { fontSize: 15, fontWeight: "700" },

  actionsSheet: {
    borderTopLeftRadius: 20, borderTopRightRadius: 20,
    paddingHorizontal: 16, paddingTop: 8,
  },
  actionsGrid: {
    flexDirection: "row-reverse", flexWrap: "wrap", gap: 10,
    paddingVertical: 16,
  },
  actionBtn: {
    width: "47%", alignItems: "center", gap: 8,
    paddingVertical: 18, borderRadius: 14,
  },
  actionBtnText: { fontSize: 13, fontWeight: "600" },
  caseTagInSheet: {
    flexDirection: "row-reverse", alignItems: "center", gap: 8,
    padding: 12, borderRadius: 10, borderWidth: 1, marginBottom: 8,
  },
  caseTagText: { fontSize: 12, flex: 1, textAlign: "right" },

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
  caseItemTitle: { fontSize: 14, fontWeight: "600", textAlign: "right" },
});
