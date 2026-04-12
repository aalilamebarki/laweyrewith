import React, { useState, useCallback, useRef, useEffect } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, Platform,
  Image, ScrollView, ActivityIndicator, Modal, FlatList,
  Dimensions, useWindowDimensions,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useColors } from "@/hooks/useColors";
import { fonts } from "@/constants/colors";
import { apiRequest, getToken, getServerUrl } from "@/lib/api";
import { generateDocumentId, uriToBase64DataUri } from "@/lib/scanUtils";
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
  const scrollRef = useRef<ScrollView>(null);
  const params = useLocalSearchParams<{ case_id?: string; case_title?: string; case_number?: string }>();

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
  const [selectedCase, setSelectedCase] = useState<{ id: string; title: string; case_number?: string } | null>(null);

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;
  const pageW = screenW - 32;
  const pageH = pageW * 1.414;

  useEffect(() => {
    if (params.case_id && params.case_title) {
      setSelectedCase({
        id: params.case_id,
        title: params.case_title,
        case_number: params.case_number,
      });
    }
  }, [params.case_id, params.case_title, params.case_number]);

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
    formData.append("mode", "document");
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
    const caseLabel = selectedCase?.case_number || selectedCase?.title || "";
    const docTitle = caseLabel
      ? `مسح ضوئي — ${caseLabel} — ${date}`
      : `مسح ضوئي — ${date}`;

    const base64Uris = await Promise.all(items.map(p => uriToBase64DataUri(p.uri)));

    const pagesHtml = base64Uris.map((dataUri, i) => `
      <div style="page-break-after:always;display:flex;flex-direction:column;min-height:100vh;background:#fff;">
        <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 14px;background:#f5f5f5;border-bottom:1px solid #ddd;direction:rtl;">
          <span style="font-size:10px;color:#666;">الصفحة ${i + 1} من ${items.length}</span>
          <span style="font-size:10px;color:#333;font-weight:bold;">${officeName}</span>
        </div>
        <div style="flex:1;display:flex;align-items:center;justify-content:center;overflow:hidden;">
          <img src="${dataUri}" style="width:100%;display:block;object-fit:contain;" />
        </div>
        <div style="display:flex;align-items:center;gap:10px;padding:8px 14px;background:#fafafa;border-top:2px solid #222;direction:rtl;">
          <div style="flex:1;text-align:right;">
            <div style="font-size:12px;font-weight:900;color:#111;">${officeName}</div>
            <div style="font-size:9px;color:#555;margin-top:2px;">${docTitle}</div>
            <div style="font-size:9px;color:#777;margin-top:2px;">${date}</div>
            <div style="font-size:8px;color:#999;margin-top:2px;font-family:monospace;direction:ltr;text-align:left;">${docId}</div>
          </div>
          <div style="width:40px;height:40px;border:2px solid #222;border-radius:50%;display:flex;align-items:center;justify-content:center;">
            <span style="font-size:7px;font-weight:900;color:#222;text-align:center;line-height:1.1;">وثيقة<br/>رسمية</span>
          </div>
        </div>
      </div>
    `).join("");

    return `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"/><style>*{margin:0;padding:0;box-sizing:border-box;}body{background:#fff;font-family:Arial,sans-serif;}</style></head><body>${pagesHtml}</body></html>`;
  }, [selectedCase]);

  const pickImages = useCallback(async (source: "library" | "camera" = "library") => {
    let result: ImagePicker.ImagePickerResult;

    if (source === "camera") {
      const { granted } = await ImagePicker.requestCameraPermissionsAsync();
      if (!granted) return;
      result = await ImagePicker.launchCameraAsync({
        quality: 0.95,
        allowsEditing: false,
      });
    } else {
      const { granted } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!granted) return;
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsMultipleSelection: true,
        quality: 0.95,
        orderedSelection: true,
      });
    }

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
            rawUris[i], [{ resize: { width: 2480 } }],
            { compress: 0.95, format: ImageManipulator.SaveFormat.JPEG }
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
      } catch { } finally {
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
    } catch { } finally {
      setPdfGenerating(false);
    }
  }, [pages, buildPdfHtml]);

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
      const cacheDir = FileSystem.cacheDirectory as string ?? "";
      const fileUri = cacheDir + "extracted_text.txt";
      await FileSystem.writeAsStringAsync(fileUri, ocrText, { encoding: "utf8" as any });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, { mimeType: "text/plain", dialogTitle: "تصدير النص" });
      }
    } catch { }
  }, [ocrText]);

  const uploadToServer = useCallback(async () => {
    if (!pdfUri || !selectedCase) return;
    setUploading(true);
    try {
      const [token, serverUrl] = await Promise.all([getToken(), getServerUrl()]);
      if (!serverUrl) throw new Error("no server");
      const date = new Date().toLocaleDateString("ar-MA", { year: "numeric", month: "long", day: "numeric" });
      const caseLabel = selectedCase.case_number || selectedCase.title;
      const docTitle = `مسح ضوئي — ${caseLabel} — ${date}`;
      const formData = new FormData();
      formData.append("file", { uri: pdfUri, type: "application/pdf", name: "scan.pdf" } as any);
      formData.append("case_id", selectedCase.id);
      formData.append("title", docTitle);
      if (ocrText) formData.append("extracted_text", ocrText);
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;
      await fetch(`${serverUrl}/api/mobile/upload-document`, { method: "POST", body: formData, headers });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setShowActions(false);
    } catch { } finally {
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
        <View style={[styles.emptyHeader, { paddingTop: topPad + 20 }]}>
          <Text style={[styles.emptyTitle, { color: c.textPrimary, fontFamily: fonts.bold }]}>الماسح الضوئي</Text>
          {selectedCase && (
            <View style={[styles.caseTagHeader, { backgroundColor: c.surface, borderColor: c.border }]}>
              <Ionicons name="briefcase-outline" size={13} color={c.textMuted} />
              <Text style={[styles.caseTagHeaderText, { color: c.textSecondary, fontFamily: fonts.medium }]} numberOfLines={1}>
                {selectedCase.case_number ? `${selectedCase.case_number} — ` : ""}{selectedCase.title}
              </Text>
            </View>
          )}
          <Text style={[styles.emptySubtitle, { color: c.textMuted, fontFamily: fonts.regular }]}>
            حوّل صورك إلى مستندات PDF احترافية مؤمَّنة
          </Text>
        </View>

        <View style={styles.emptyCenter}>
          <View style={[styles.bigIconWrap, { borderColor: c.borderLight }]}>
            <Ionicons name="scan" size={44} color={c.textSecondary} />
          </View>

          <View style={styles.pickBtnsRow}>
            <TouchableOpacity
              style={[styles.mainPickBtn, { backgroundColor: c.white, flex: 1 }]}
              onPress={() => pickImages("library")}
              activeOpacity={0.85}
            >
              <Ionicons name="images" size={20} color={c.black} />
              <Text style={[styles.mainPickBtnText, { color: c.black, fontFamily: fonts.bold }]}>
                المعرض
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.mainPickBtn, { backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, flex: 1 }]}
              onPress={() => pickImages("camera")}
              activeOpacity={0.85}
            >
              <Ionicons name="camera" size={20} color={c.textPrimary} />
              <Text style={[styles.mainPickBtnText, { color: c.textPrimary, fontFamily: fonts.bold }]}>
                الكاميرا
              </Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.featureGrid]}>
            {[
              { icon: "crop-outline" as const, text: "اقتصاص ذكي وتحسين تلقائي" },
              { icon: "shield-checkmark-outline" as const, text: "شريط أمان مع QR Code" },
              { icon: "document-text-outline" as const, text: "تحويل فوري إلى PDF" },
              { icon: "text-outline" as const, text: "استخراج النصوص (OCR)" },
            ].map((f, i) => (
              <View key={i} style={[styles.featureItem, { backgroundColor: c.surface, borderColor: c.border }]}>
                <View style={[styles.featureIconBox, { backgroundColor: c.surfaceElevated }]}>
                  <Ionicons name={f.icon} size={16} color={c.textSecondary} />
                </View>
                <Text style={[styles.featureText, { color: c.textSecondary, fontFamily: fonts.medium }]}>
                  {f.text}
                </Text>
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
        <View style={[styles.processingCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <ActivityIndicator size="large" color={c.white} />
          <Text style={[styles.processingLabel, { color: c.textPrimary, fontFamily: fonts.bold }]}>
            معالجة ذكية
          </Text>
          <Text style={[styles.processingHint, { color: c.textMuted, fontFamily: fonts.regular }]}>
            كشف الحدود • اقتصاص • تحسين النصوص
          </Text>
          <View style={styles.progressBarWrap}>
            <View style={[styles.progressBarTrack, { backgroundColor: c.border }]}>
              <View style={[styles.progressBarFill, { backgroundColor: c.white, width: `${pct}%` as any }]} />
            </View>
            <Text style={[styles.progressBarText, { color: c.textMuted, fontFamily: fonts.medium }]}>
              {processingProgress.current} / {processingProgress.total}
            </Text>
          </View>
        </View>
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
              <TouchableOpacity onPress={() => setShowCasePicker(false)} style={[styles.modalClose, { backgroundColor: c.surfaceElevated }]}>
                <Ionicons name="close" size={18} color={c.textSecondary} />
              </TouchableOpacity>
              <Text style={[styles.modalTitle, { color: c.textPrimary, fontFamily: fonts.bold }]}>
                اختر الملف القضائي
              </Text>
              <View style={{ width: 36 }} />
            </View>
            <FlatList
              data={casesData ?? []}
              keyExtractor={(item) => item.id}
              style={{ maxHeight: 440 }}
              renderItem={({ item }) => {
                const sel = selectedCase?.id === item.id;
                return (
                  <TouchableOpacity
                    style={[styles.caseItem, { borderBottomColor: c.border }, sel && { backgroundColor: c.primaryMuted }]}
                    onPress={() => { setSelectedCase({ id: item.id, title: item.title, case_number: item.case_number }); setShowCasePicker(false); }}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.caseItemTitle, { color: c.textPrimary, fontFamily: fonts.semiBold }]}>
                        {item.title}
                      </Text>
                      {item.case_number && (
                        <Text style={[{ fontSize: 11, color: c.textMuted, textAlign: "right", fontFamily: fonts.regular }]}>
                          {item.case_number}
                        </Text>
                      )}
                    </View>
                    {sel && <Ionicons name="checkmark-circle" size={20} color={c.white} />}
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                <View style={{ alignItems: "center", paddingVertical: 60, gap: 10 }}>
                  <Ionicons name="folder-open-outline" size={32} color={c.textMuted} />
                  <Text style={{ fontSize: 13, color: c.textMuted, fontFamily: fonts.regular }}>
                    لا توجد ملفات قضائية
                  </Text>
                </View>
              }
            />
          </View>
        </View>
      </Modal>

      <Modal visible={showActions} animationType="slide" transparent onRequestClose={() => setShowActions(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowActions(false)}>
          <View style={[styles.actionsSheet, { backgroundColor: c.surface, paddingBottom: bottomPad + 16 }]}>
            <View style={[styles.modalHandle, { backgroundColor: c.border }]} />

            {selectedCase && (
              <TouchableOpacity
                style={[styles.caseTagInSheet, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}
                onPress={() => { setShowActions(false); setTimeout(() => setShowCasePicker(true), 300); }}
              >
                <Ionicons name="briefcase-outline" size={14} color={c.textMuted} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.caseTagText, { color: c.textSecondary, fontFamily: fonts.medium }]} numberOfLines={1}>
                    {selectedCase.title}
                  </Text>
                  {selectedCase.case_number && (
                    <Text style={[{ fontSize: 10, color: c.textMuted, textAlign: "right", fontFamily: fonts.regular }]}>
                      {selectedCase.case_number}
                    </Text>
                  )}
                </View>
                <Ionicons name="chevron-down" size={12} color={c.textMuted} />
              </TouchableOpacity>
            )}

            <View style={styles.actionsGrid}>
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: c.surfaceElevated }]}
                onPress={() => { setShowActions(false); sharePdf(); }}
                disabled={!pdfUri || pdfGenerating}
              >
                <View style={[styles.actionBtnIcon, { backgroundColor: "rgba(59,130,246,0.15)" }]}>
                  <Ionicons name="share-outline" size={20} color={pdfUri ? "#3b82f6" : c.textMuted} />
                </View>
                <Text style={[styles.actionBtnText, { color: c.textPrimary, fontFamily: fonts.medium }]}>
                  مشاركة PDF
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: c.surfaceElevated }]}
                onPress={() => {
                  setShowActions(false);
                  if (!selectedCase) { setTimeout(() => setShowCasePicker(true), 300); }
                  else { uploadToServer(); }
                }}
                disabled={!pdfUri || uploading}
              >
                <View style={[styles.actionBtnIcon, { backgroundColor: "rgba(139,92,246,0.15)" }]}>
                  {uploading
                    ? <ActivityIndicator size="small" color="#8b5cf6" />
                    : <Ionicons name="cloud-upload-outline" size={20} color={pdfUri ? "#8b5cf6" : c.textMuted} />
                  }
                </View>
                <Text style={[styles.actionBtnText, { color: c.textPrimary, fontFamily: fonts.medium }]}>
                  رفع للقضية
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: c.surfaceElevated }]}
                onPress={() => { setShowActions(false); runOcr(); }}
                disabled={ocrLoading}
              >
                <View style={[styles.actionBtnIcon, { backgroundColor: "rgba(245,158,11,0.15)" }]}>
                  {ocrLoading
                    ? <ActivityIndicator size="small" color="#f59e0b" />
                    : <Ionicons name="text-outline" size={20} color="#f59e0b" />
                  }
                </View>
                <Text style={[styles.actionBtnText, { color: c.textPrimary, fontFamily: fonts.medium }]}>
                  استخراج النصوص
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: c.surfaceElevated }]}
                onPress={() => { setShowActions(false); pickImages("library"); }}
              >
                <View style={[styles.actionBtnIcon, { backgroundColor: "rgba(34,197,94,0.15)" }]}>
                  <Ionicons name="images-outline" size={20} color="#22c55e" />
                </View>
                <Text style={[styles.actionBtnText, { color: c.textPrimary, fontFamily: fonts.medium }]}>
                  إضافة من المعرض
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: c.surfaceElevated }]}
                onPress={() => { setShowActions(false); pickImages("camera"); }}
              >
                <View style={[styles.actionBtnIcon, { backgroundColor: "rgba(6,182,212,0.15)" }]}>
                  <Ionicons name="camera-outline" size={20} color="#06b6d4" />
                </View>
                <Text style={[styles.actionBtnText, { color: c.textPrimary, fontFamily: fonts.medium }]}>
                  التقاط صورة
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: c.surfaceElevated }]}
                onPress={() => { setShowActions(false); resetAll(); }}
              >
                <View style={[styles.actionBtnIcon, { backgroundColor: "rgba(239,68,68,0.15)" }]}>
                  <Ionicons name="trash-outline" size={20} color="#ef4444" />
                </View>
                <Text style={[styles.actionBtnText, { color: c.textPrimary, fontFamily: fonts.medium }]}>
                  بدء من جديد
                </Text>
              </TouchableOpacity>
            </View>

            {!selectedCase && (
              <TouchableOpacity
                style={[styles.linkCaseBtn, { backgroundColor: c.border }]}
                onPress={() => { setShowActions(false); setTimeout(() => setShowCasePicker(true), 300); }}
              >
                <Ionicons name="briefcase-outline" size={16} color={c.textSecondary} />
                <Text style={[{ fontSize: 13, color: c.textSecondary, fontFamily: fonts.medium }]}>
                  ربط بملف قضائي
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      <View style={[styles.header, {
        paddingTop: topPad + 8,
        backgroundColor: c.surface,
        borderBottomColor: c.border,
      }]}>
        <TouchableOpacity onPress={resetAll} style={styles.headerBtn} hitSlop={8}>
          <Ionicons name="close" size={22} color={c.textSecondary} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: c.textPrimary, fontFamily: fonts.bold }]}>
            {pdfGenerating ? "جاري إنشاء PDF..." : pdfUri ? "✓ PDF جاهز" : `${pages.length} صفحة`}
          </Text>
          {selectedCase && (
            <Text style={[styles.headerSub, { color: c.textMuted, fontFamily: fonts.regular }]} numberOfLines={1}>
              {selectedCase.case_number ? `${selectedCase.case_number} — ` : ""}{selectedCase.title}
            </Text>
          )}
          {pdfGenerating && <ActivityIndicator size="small" color={c.textMuted} style={{ marginRight: 6 }} />}
        </View>
        <TouchableOpacity onPress={() => setShowActions(true)} style={styles.headerBtn} hitSlop={8}>
          <Ionicons name="ellipsis-horizontal" size={22} color={c.textSecondary} />
        </TouchableOpacity>
      </View>

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: bottomPad + 80 }}
        showsVerticalScrollIndicator={false}
      >
        {pages.length > 0 && (
          <View style={{ padding: 16, gap: 12 }}>
            <View style={{ position: "relative", width: pageW, alignSelf: "center" }}>
              <Image
                source={{ uri: pages[currentPage]?.uri }}
                style={[styles.pagePreview, { width: pageW, height: pageH, borderColor: c.border }]}
                resizeMode="contain"
              />
              {pages.length > 1 && (
                <View style={[styles.pageCounter, { backgroundColor: "rgba(0,0,0,0.6)" }]}>
                  <Text style={{ color: "#fff", fontSize: 12, fontFamily: fonts.medium }}>
                    {currentPage + 1} / {pages.length}
                  </Text>
                </View>
              )}
            </View>

            {pages.length > 1 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {pages.map((p, i) => (
                  <TouchableOpacity key={p.id} onPress={() => setCurrentPage(i)} style={{ gap: 4 }}>
                    <Image
                      source={{ uri: p.uri }}
                      style={[
                        styles.thumbImg,
                        { borderColor: currentPage === i ? c.white : c.border },
                      ]}
                    />
                    <TouchableOpacity
                      onPress={() => removePage(p.id)}
                      style={[styles.thumbRemove, { backgroundColor: "rgba(0,0,0,0.5)" }]}
                    >
                      <Ionicons name="close" size={10} color="#fff" />
                    </TouchableOpacity>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}

            {ocrText ? (
              <View style={[styles.ocrBox, { backgroundColor: c.surface, borderColor: c.border }]}>
                <View style={styles.ocrHeader}>
                  <Text style={[styles.ocrLabel, { color: c.textMuted, fontFamily: fonts.bold }]}>
                    النص المستخرج (OCR)
                  </Text>
                  <TouchableOpacity onPress={shareText}>
                    <Ionicons name="share-outline" size={16} color={c.textSecondary} />
                  </TouchableOpacity>
                </View>
                <Text style={[styles.ocrText, { color: c.textSecondary, fontFamily: fonts.regular }]}>
                  {ocrText}
                </Text>
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>

      <View style={[styles.bottomBar, {
        backgroundColor: c.surface,
        borderTopColor: c.border,
        paddingBottom: bottomPad + 8,
      }]}>
        <View style={styles.bottomBtns}>
          <TouchableOpacity
            style={[styles.bottomBtn, { backgroundColor: c.surfaceElevated, flex: 1 }]}
            onPress={() => pickImages("camera")}
          >
            <Ionicons name="camera" size={18} color={c.textSecondary} />
            <Text style={[styles.bottomBtnText, { color: c.textSecondary, fontFamily: fonts.medium }]}>كاميرا</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.bottomBtn, { backgroundColor: c.surfaceElevated, flex: 1 }]}
            onPress={() => pickImages("library")}
          >
            <Ionicons name="images" size={18} color={c.textSecondary} />
            <Text style={[styles.bottomBtnText, { color: c.textSecondary, fontFamily: fonts.medium }]}>معرض</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.bottomBtn, { backgroundColor: c.surfaceElevated, flex: 1 }]}
            onPress={runOcr}
            disabled={ocrLoading || pages.length === 0}
          >
            {ocrLoading
              ? <ActivityIndicator size="small" color={c.textSecondary} />
              : <Ionicons name="text-outline" size={18} color={c.textSecondary} />
            }
            <Text style={[styles.bottomBtnText, { color: c.textSecondary, fontFamily: fonts.medium }]}>OCR</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.bottomBtnPrimary, { backgroundColor: c.white }]}
            onPress={() => setShowActions(true)}
          >
            <Ionicons name="ellipsis-horizontal" size={18} color={c.black} />
            <Text style={[styles.bottomBtnText, { color: c.black, fontFamily: fonts.bold }]}>خيارات</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerContent: { alignItems: "center", justifyContent: "center" },
  emptyHeader: { alignItems: "center", paddingHorizontal: 24, gap: 8 },
  emptyTitle: { fontSize: 28, letterSpacing: -0.5 },
  emptySubtitle: { fontSize: 13, textAlign: "center", lineHeight: 20 },
  caseTagHeader: {
    flexDirection: "row-reverse", alignItems: "center", gap: 6,
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1,
    maxWidth: "90%",
  },
  caseTagHeaderText: { fontSize: 12 },
  emptyCenter: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24, gap: 20 },
  bigIconWrap: {
    width: 100, height: 100, borderRadius: 28, borderWidth: 1,
    alignItems: "center", justifyContent: "center",
  },
  pickBtnsRow: { flexDirection: "row-reverse", gap: 10, width: "100%" },
  mainPickBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 14, borderRadius: 14,
  },
  mainPickBtnText: { fontSize: 14 },
  featureGrid: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 8, justifyContent: "center", width: "100%" },
  featureItem: {
    flexDirection: "row-reverse", alignItems: "center", gap: 8,
    paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, borderWidth: 1,
    width: "47%",
  },
  featureIconBox: { width: 28, height: 28, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  featureText: { fontSize: 11, flex: 1, textAlign: "right", lineHeight: 16 },
  processingCard: {
    width: 260, borderRadius: 20, borderWidth: 1, padding: 28,
    alignItems: "center", gap: 14,
  },
  processingLabel: { fontSize: 17 },
  processingHint: { fontSize: 12, textAlign: "center" },
  progressBarWrap: { width: "100%", gap: 6 },
  progressBarTrack: { height: 4, borderRadius: 2, overflow: "hidden" },
  progressBarFill: { height: 4, borderRadius: 2 },
  progressBarText: { fontSize: 11, textAlign: "center" },
  header: {
    flexDirection: "row-reverse", alignItems: "center",
    paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, gap: 10,
  },
  headerBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  headerCenter: { flex: 1, alignItems: "center" },
  headerTitle: { fontSize: 15 },
  headerSub: { fontSize: 11, marginTop: 1 },
  pagePreview: { borderRadius: 10, borderWidth: 1 },
  pageCounter: {
    position: "absolute", bottom: 8, left: 8,
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8,
  },
  thumbImg: { width: 56, height: 76, borderRadius: 8, borderWidth: 2 },
  thumbRemove: {
    position: "absolute", top: -4, right: -4,
    width: 18, height: 18, borderRadius: 9,
    alignItems: "center", justifyContent: "center",
  },
  ocrBox: { borderRadius: 12, borderWidth: 1, padding: 12, gap: 8 },
  ocrHeader: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" },
  ocrLabel: { fontSize: 10, textTransform: "uppercase", letterSpacing: 0.8 },
  ocrText: { fontSize: 13, lineHeight: 22, textAlign: "right" },
  bottomBar: { borderTopWidth: 1, paddingHorizontal: 16, paddingTop: 10 },
  bottomBtns: { flexDirection: "row-reverse", gap: 8 },
  bottomBtn: {
    flexDirection: "column", alignItems: "center", justifyContent: "center",
    gap: 4, paddingVertical: 10, borderRadius: 12,
  },
  bottomBtnPrimary: {
    flexDirection: "column", alignItems: "center", justifyContent: "center",
    gap: 4, paddingVertical: 10, borderRadius: 12, paddingHorizontal: 16,
  },
  bottomBtnText: { fontSize: 10 },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  modalSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: "80%", paddingTop: 8 },
  modalHandle: { width: 36, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 8 },
  modalHeader: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1,
  },
  modalClose: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  modalTitle: { fontSize: 16 },
  caseItem: {
    flexDirection: "row-reverse", alignItems: "center", gap: 12,
    paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1,
  },
  caseItemTitle: { fontSize: 14, textAlign: "right" },
  actionsSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 8, paddingHorizontal: 16, gap: 12 },
  caseTagInSheet: {
    flexDirection: "row-reverse", alignItems: "center", gap: 8,
    padding: 12, borderRadius: 12, borderWidth: 1,
  },
  caseTagText: { fontSize: 13, textAlign: "right" },
  actionsGrid: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 10 },
  actionBtn: {
    width: "30%", flexGrow: 1,
    alignItems: "center", gap: 6,
    padding: 14, borderRadius: 14,
  },
  actionBtnIcon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  actionBtnText: { fontSize: 12, textAlign: "center" },
  linkCaseBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 8, padding: 14, borderRadius: 14,
  },
});
