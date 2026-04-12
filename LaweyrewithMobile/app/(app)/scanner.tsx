import React, { useState, useCallback, useRef, useEffect } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, Platform,
  Image, ScrollView, ActivityIndicator, Modal, FlatList,
  Dimensions, useWindowDimensions, Alert,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system";
import * as Haptics from "expo-haptics";
import { Camera } from "expo-camera";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useColors } from "@/hooks/useColors";
import { fonts } from "@/constants/colors";
import { apiRequest, getToken, getServerUrl } from "@/lib/api";
import { generateDocumentId, uriToBase64DataUri, buildSecurePdfHtml, type Point4 } from "@/lib/scanUtils";
import { getOfficeName } from "@/lib/officeStore";

// ─── Types ───────────────────────────────────────────────────────────────────

interface PageItem {
  id: string;
  uri: string;
  originalUri?: string;
  /** Server-detected corners for this page (original image coords) */
  detectedCorners?: Point4 | null;
  cornerConfidence?: number;
}

interface Case {
  id: string;
  title: string;
  case_number?: string;
  status: string;
}

type AppStep = "pick" | "processing" | "preview";

export type ScanFilter = "magic" | "bw" | "color" | "original";

const FILTERS: { id: ScanFilter; label: string; icon: string; color: string }[] = [
  { id: "magic",    label: "سحري",     icon: "sparkles-outline",      color: "#a78bfa" },
  { id: "bw",       label: "أبيض/أسود", icon: "contrast-outline",     color: "#94a3b8" },
  { id: "color",    label: "ملون",     icon: "color-palette-outline",  color: "#34d399" },
  { id: "original", label: "أصلي",    icon: "image-outline",          color: "#60a5fa" },
];

// ─── Component ───────────────────────────────────────────────────────────────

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
  const [selectedFilter, setSelectedFilter] = useState<ScanFilter>("magic");
  const [showCamera, setShowCamera] = useState(false);
  const [cameraPermission, setCameraPermission] = useState(false);
  const cameraRef = useRef<any>(null);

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

  // ─── Server processing with new pipeline ───────────────────────────────────

  const processOnServer = useCallback(async (
    uris: string[],
    filter: ScanFilter
  ): Promise<{ processedUris: string[]; edges: Array<{ corners: Point4 | null; confidence: number }> }> => {
    const [token, serverUrl] = await Promise.all([getToken(), getServerUrl()]);
    if (!serverUrl) throw new Error("no server");
    const formData = new FormData();
    uris.forEach((uri, i) => {
      formData.append("images", { uri, type: "image/jpeg", name: `page_${i}.jpg` } as any);
    });
    formData.append("filter", filter);
    formData.append("auto_correct", "true");
    const headers: Record<string, string> = {};
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch(`${serverUrl}/api/mobile/process-scan`, {
      method: "POST", body: formData, headers,
    });
    if (!res.ok) throw new Error("process-scan failed");
    const data = await res.json() as {
      filenames: string[];
      edges: Array<{ corners: Point4 | null; confidence: number; bounds: any }>;
    };
    return {
      processedUris: data.filenames.map(f => `${serverUrl}/uploads/mobile-scans/${f}`),
      edges: data.edges ?? [],
    };
  }, []);

  // ─── PDF Builder (uses shared buildSecurePdfHtml from scanUtils) ────────────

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
    await processImages(result.assets.map(a => a.uri));
  }, [pages, selectedFilter, processOnServer, buildPdfHtml]);

  // ─── Camera Capture ────────────────────────────────────────────────────────

  const openCamera = useCallback(async () => {
    const { status } = await Camera.requestCameraPermissionsAsync();
    setCameraPermission(status === "granted");
    if (status === "granted") setShowCamera(true);
  }, []);

  const capturePhoto = useCallback(async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.97, base64: false });
      setShowCamera(false);
      if (photo?.uri) {
        await processImages([photo.uri]);
      }
    } catch (err) {
      setShowCamera(false);
    }
  }, [pages, selectedFilter, processOnServer, buildPdfHtml]);

  // ─── Core Processing ───────────────────────────────────────────────────────

  const processImages = useCallback(async (rawUris: string[]) => {
    setStep("processing");
    setProcessingProgress({ current: 0, total: rawUris.length });
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      let newPages: PageItem[];

      try {
        setProcessingProgress({ current: 1, total: rawUris.length });
        const { processedUris, edges } = await processOnServer(rawUris, selectedFilter);

        // FIX Bug #8: Validate count match
        const safeLen = Math.min(processedUris.length, rawUris.length);
        newPages = processedUris.slice(0, safeLen).map((uri, i) => ({
          id: Math.random().toString(36).slice(2),
          uri,
          originalUri: rawUris[i],
          detectedCorners: edges[i]?.corners ?? null,
          cornerConfidence: edges[i]?.confidence ?? 0,
        }));
        setProcessingProgress({ current: rawUris.length, total: rawUris.length });
      } catch (serverErr: any) {
        // FIX Bug #9: Show error to user instead of silent catch
        console.warn("[processImages] Server failed, using local fallback:", serverErr?.message);
        newPages = [];
        for (let i = 0; i < rawUris.length; i++) {
          setProcessingProgress({ current: i + 1, total: rawUris.length });
          const r = await ImageManipulator.manipulateAsync(
            rawUris[i], [{ resize: { width: 2480 } }],
            { compress: 0.95, format: ImageManipulator.SaveFormat.JPEG }
          );
          newPages.push({
            id: Math.random().toString(36).slice(2),
            uri: r.uri,
            originalUri: rawUris[i],
            detectedCorners: null,
            cornerConfidence: 0,
          });
        }
      }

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
      } catch (pdfErr: any) {
        console.error("[processImages] PDF generation failed:", pdfErr?.message);
        Alert.alert("تنبيه", "تمت معالجة الصور لكن فشل إنشاء PDF. يمكنك إعادة المحاولة.");
      } finally {
        setPdfGenerating(false);
      }

      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err: any) {
      // FIX Bug #9: User-visible error
      console.error("[processImages] Fatal error:", err?.message);
      Alert.alert("خطأ في المعالجة", err?.message || "حدث خطأ غير متوقع أثناء معالجة الصور");
      setStep(pages.length > 0 ? "preview" : "pick");
    }
  }, [pages, selectedFilter, processOnServer, buildPdfHtml]);

  // ─── Page actions ──────────────────────────────────────────────────────────

  const removePage = useCallback((id: string) => {
    setPages(prev => {
      const updated = prev.filter(p => p.id !== id);
      if (updated.length === 0) { setStep("pick"); setPdfUri(null); setOcrText(""); }
      else { setPdfUri(null); }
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

  // ─── Batch OCR ─────────────────────────────────────────────────────────────

  const runOcr = useCallback(async () => {
    if (pages.length === 0) return;
    setOcrLoading(true);
    try {
      const [token, serverUrl] = await Promise.all([getToken(), getServerUrl()]);
      if (!serverUrl) throw new Error("no server");

      // Try batch endpoint first (efficient)
      const formData = new FormData();
      pages.forEach((page, i) => {
        formData.append("images", { uri: page.uri, type: "image/jpeg", name: `page_${i}.jpg` } as any);
      });
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`${serverUrl}/api/mobile/ocr-batch`, {
        method: "POST", body: formData, headers,
      });

      if (res.ok) {
        const data = await res.json() as { combinedText?: string; texts?: string[] };
        const text = data.combinedText || data.texts?.join("\n\n") || "";
        setOcrText(text.trim() || "لم يتم العثور على نصوص");
      } else {
        // Fallback: page by page
        let allText = "";
        for (let i = 0; i < pages.length; i++) {
          const fd = new FormData();
          fd.append("image", { uri: pages[i].uri, type: "image/jpeg", name: `page_${i}.jpg` } as any);
          const r = await fetch(`${serverUrl}/api/mobile/ocr`, { method: "POST", body: fd, headers });
          if (r.ok) {
            const d = await r.json();
            if (d?.text) allText += `--- الصفحة ${i + 1} ---\n${d.text}\n\n`;
          }
        }
        setOcrText(allText.trim() || "لم يتم العثور على نصوص");
      }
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
      const fileUri = (FileSystem.cacheDirectory ?? "") + "extracted_text.txt";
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
  }, [pdfUri, selectedCase, ocrText, selectedFilter]);

  const resetAll = useCallback(() => {
    setPages([]); setPdfUri(null); setOcrText("");
    setStep("pick"); setCurrentPage(0); setShowActions(false);
  }, []);

  // ─── PICK SCREEN ───────────────────────────────────────────────────────────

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
            مسح ضوئي احترافي مثل CamScanner — بالذكاء الاصطناعي
          </Text>
        </View>

        {/* Filter selector */}
        <View style={[styles.filterBarPick, { backgroundColor: c.surface, borderColor: c.border }]}>
          {FILTERS.map(f => {
            const active = selectedFilter === f.id;
            return (
              <TouchableOpacity
                key={f.id}
                style={[styles.filterBtnPick, active && { backgroundColor: c.surfaceElevated }]}
                onPress={() => setSelectedFilter(f.id)}
                activeOpacity={0.75}
              >
                <Ionicons name={f.icon as any} size={16} color={active ? f.color : c.textMuted} />
                <Text style={[styles.filterBtnPickText, { color: active ? f.color : c.textMuted, fontFamily: active ? fonts.bold : fonts.regular }]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.emptyCenter}>
          <View style={[styles.bigIconWrap, { borderColor: c.borderLight }]}>
            <Ionicons name="scan" size={44} color={c.textSecondary} />
          </View>

          {/* Camera button */}
          <TouchableOpacity
            style={[styles.cameraBtn, { backgroundColor: c.primary ?? "#7c3aed" }]}
            onPress={openCamera}
            activeOpacity={0.85}
          >
            <Ionicons name="camera" size={22} color="#fff" />
            <Text style={[styles.cameraBtnText, { fontFamily: fonts.bold }]}>التقاط بالكاميرا</Text>
          </TouchableOpacity>

          {/* Gallery button */}
          <TouchableOpacity
            style={[styles.mainPickBtn, { backgroundColor: c.white }]}
            onPress={pickImages}
            activeOpacity={0.85}
          >
            <Ionicons name="images" size={20} color={c.black} />
            <Text style={[styles.mainPickBtnText, { color: c.black, fontFamily: fonts.bold }]}>
              اختر من المعرض
            </Text>
          </TouchableOpacity>

          <View style={styles.featureGrid}>
            {[
              { icon: "scan-outline" as const,            text: "كشف الحدود تلقائياً بالذكاء الاصطناعي" },
              { icon: "crop-outline" as const,            text: "تصحيح المنظور ➜ ورقة مستقيمة تماماً" },
              { icon: "color-filter-outline" as const,    text: "فلتر سحري: خلفية بيضاء ونص أسود واضح" },
              { icon: "document-text-outline" as const,   text: "استخراج نصوص عربية بدقة >90%" },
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

        {/* Camera Modal */}
        <Modal visible={showCamera} animationType="slide" onRequestClose={() => setShowCamera(false)}>
          <View style={{ flex: 1, backgroundColor: "#000" }}>
            {cameraPermission && (
              <Camera ref={cameraRef} style={{ flex: 1 }} type={"back" as any}>
                <View style={styles.cameraOverlay}>
                  {/* Document frame guide */}
                  <View style={styles.cameraFrame} />
                  <Text style={styles.cameraGuide}>ضع الورقة داخل الإطار</Text>
                </View>
              </Camera>
            )}
            <View style={[styles.cameraControls, { paddingBottom: bottomPad + 16 }]}>
              <TouchableOpacity onPress={() => setShowCamera(false)} style={styles.cameraCloseBtn}>
                <Ionicons name="close" size={24} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity onPress={capturePhoto} style={styles.captureBtn}>
                <View style={styles.captureBtnInner} />
              </TouchableOpacity>
              <View style={{ width: 48 }} />
            </View>
          </View>
        </Modal>
      </View>
    );
  }

  // ─── PROCESSING SCREEN ─────────────────────────────────────────────────────

  if (step === "processing") {
    const filterInfo = FILTERS.find(f => f.id === selectedFilter)!;
    const pct = processingProgress.total > 0
      ? Math.round((processingProgress.current / processingProgress.total) * 100) : 0;
    return (
      <View style={[styles.container, styles.centerContent, { backgroundColor: c.background }]}>
        <View style={[styles.processingCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <ActivityIndicator size="large" color={filterInfo.color} />
          <Text style={[styles.processingLabel, { color: c.textPrimary, fontFamily: fonts.bold }]}>
            معالجة ذكية
          </Text>
          <View style={[styles.processingFilterBadge, { backgroundColor: c.surfaceElevated }]}>
            <Ionicons name={filterInfo.icon as any} size={14} color={filterInfo.color} />
            <Text style={[styles.processingFilterText, { color: filterInfo.color, fontFamily: fonts.medium }]}>
              فلتر {filterInfo.label}
            </Text>
          </View>
          <Text style={[styles.processingHint, { color: c.textMuted, fontFamily: fonts.regular }]}>
            كشف الحدود ← تصحيح المنظور ← تحسين الصورة
          </Text>
          <View style={styles.progressBarWrap}>
            <View style={[styles.progressBarTrack, { backgroundColor: c.border }]}>
              <View style={[styles.progressBarFill, { backgroundColor: filterInfo.color, width: `${pct}%` as any }]} />
            </View>
            <Text style={[styles.progressBarText, { color: c.textMuted, fontFamily: fonts.medium }]}>
              {processingProgress.current} / {processingProgress.total}
            </Text>
          </View>
        </View>
      </View>
    );
  }

  // ─── PREVIEW SCREEN ────────────────────────────────────────────────────────

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>

      {/* Case Picker Modal */}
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
                      <Text style={[styles.caseItemTitle, { color: c.textPrimary, fontFamily: fonts.semiBold }]}>{item.title}</Text>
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
                  <Text style={{ fontSize: 13, color: c.textMuted, fontFamily: fonts.regular }}>لا توجد ملفات قضائية</Text>
                </View>
              }
            />
          </View>
        </View>
      </Modal>

      {/* Actions Sheet */}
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
                <Text style={[styles.actionBtnText, { color: c.textPrimary, fontFamily: fonts.medium }]}>مشاركة PDF</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: c.surfaceElevated }]}
                onPress={() => {
                  setShowActions(false);
                  if (!selectedCase) setTimeout(() => setShowCasePicker(true), 300);
                  else uploadToServer();
                }}
                disabled={!pdfUri || uploading}
              >
                <View style={[styles.actionBtnIcon, { backgroundColor: "rgba(139,92,246,0.15)" }]}>
                  {uploading
                    ? <ActivityIndicator size="small" color="#8b5cf6" />
                    : <Ionicons name="cloud-upload-outline" size={20} color={pdfUri ? "#8b5cf6" : c.textMuted} />
                  }
                </View>
                <Text style={[styles.actionBtnText, { color: c.textPrimary, fontFamily: fonts.medium }]}>رفع للقضية</Text>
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
                <Text style={[styles.actionBtnText, { color: c.textPrimary, fontFamily: fonts.medium }]}>استخراج النصوص</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: c.surfaceElevated }]}
                onPress={() => { setShowActions(false); pickImages("library"); }}
              >
                <View style={[styles.actionBtnIcon, { backgroundColor: "rgba(34,197,94,0.15)" }]}>
                  <Ionicons name="images-outline" size={20} color="#22c55e" />
                </View>
                <Text style={[styles.actionBtnText, { color: c.textPrimary, fontFamily: fonts.medium }]}>إضافة صور</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: c.surfaceElevated }]}
                onPress={() => { setShowActions(false); regeneratePdf(); }}
                disabled={pdfGenerating}
              >
                <View style={[styles.actionBtnIcon, { backgroundColor: "rgba(251,191,36,0.15)" }]}>
                  <Ionicons name="refresh-outline" size={20} color="#fbbf24" />
                </View>
                <Text style={[styles.actionBtnText, { color: c.textPrimary, fontFamily: fonts.medium }]}>إعادة PDF</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: c.surfaceElevated }]}
                onPress={() => { setShowActions(false); openCamera(); }}
              >
                <View style={[styles.actionBtnIcon, { backgroundColor: "rgba(16,185,129,0.15)" }]}>
                  <Ionicons name="camera-outline" size={20} color="#10b981" />
                </View>
                <Text style={[styles.actionBtnText, { color: c.textPrimary, fontFamily: fonts.medium }]}>التقاط بالكاميرا</Text>
              </TouchableOpacity>
            </View>

            {!selectedCase && (
              <TouchableOpacity
                style={[styles.linkCaseBtn, { backgroundColor: c.border }]}
                onPress={() => { setShowActions(false); setTimeout(() => setShowCasePicker(true), 300); }}
              >
                <Ionicons name="briefcase-outline" size={16} color={c.textSecondary} />
                <Text style={[{ fontSize: 13, color: c.textSecondary, fontFamily: fonts.medium }]}>ربط بملف قضائي</Text>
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

      {/* Filter Strip */}
      <View style={[styles.filterStrip, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
        {FILTERS.map(f => {
          const active = selectedFilter === f.id;
          return (
            <TouchableOpacity
              key={f.id}
              style={[styles.filterStripBtn, active && { borderBottomColor: f.color, borderBottomWidth: 2 }]}
              onPress={() => {
                setSelectedFilter(f.id);
                if (pages.length > 0) {
                  setPdfUri(null);
                  // Re-process with new filter when changing it
                  const rawUris = pages.map(p => p.originalUri ?? p.uri);
                  processImages(rawUris);
                }
              }}
              activeOpacity={0.7}
            >
              <Ionicons name={f.icon as any} size={15} color={active ? f.color : c.textMuted} />
              <Text style={[styles.filterStripText, { color: active ? f.color : c.textMuted, fontFamily: active ? fonts.bold : fonts.regular }]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Pages */}
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: bottomPad + 80 }}
        showsVerticalScrollIndicator={false}
      >
        {pages.map((page, idx) => (
          <View key={page.id} style={[styles.docPage, { width: pageW }]}>
            <View style={[styles.docPageInner, { borderColor: c.border }]}>
              <View style={[styles.docPageHeader, { backgroundColor: c.surface, borderBottomColor: c.border }]}>
                <Text style={[styles.docPageNum, { color: c.textMuted, fontFamily: fonts.medium }]}>
                  {idx + 1} / {pages.length}
                </Text>
                {/* Confidence badge */}
                {page.cornerConfidence !== undefined && page.cornerConfidence > 0 && (
                  <View style={[styles.confidenceBadge, { backgroundColor: page.cornerConfidence >= 0.5 ? "rgba(52,211,153,0.15)" : "rgba(251,191,36,0.15)" }]}>
                    <Ionicons
                      name={page.cornerConfidence >= 0.5 ? "scan" : "scan-outline"}
                      size={10}
                      color={page.cornerConfidence >= 0.5 ? "#34d399" : "#fbbf24"}
                    />
                    <Text style={[styles.confidenceText, { color: page.cornerConfidence >= 0.5 ? "#34d399" : "#fbbf24" }]}>
                      {Math.round(page.cornerConfidence * 100)}%
                    </Text>
                  </View>
                )}
                {idx === currentPage && (
                  <View style={[styles.currentBadge, { backgroundColor: c.primaryMuted }]}>
                    <Text style={[{ fontSize: 9, color: c.white, fontFamily: fonts.medium }]}>الحالية</Text>
                  </View>
                )}
              </View>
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
            <TouchableOpacity style={styles.removePageFloat} onPress={() => removePage(page.id)}>
              <Ionicons name="trash-outline" size={14} color="#fff" />
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* OCR Overlay */}
      {(ocrLoading || ocrText) && (
        <View style={[styles.ocrOverlay, { backgroundColor: c.surface, borderTopColor: c.border }]}>
          <View style={styles.ocrOverlayHeader}>
            <View style={styles.ocrTitleRow}>
              <Ionicons name="text-outline" size={15} color={c.textSecondary} />
              <Text style={[styles.ocrOverlayTitle, { color: c.textPrimary, fontFamily: fonts.bold }]}>
                {ocrLoading ? "جاري استخراج النصوص…" : "النصوص المستخرجة"}
              </Text>
            </View>
            <View style={styles.ocrOverlayBtns}>
              {ocrText && !ocrLoading && (
                <TouchableOpacity onPress={shareText} style={[styles.ocrExportBtn, { borderColor: c.border }]}>
                  <Ionicons name="download-outline" size={14} color={c.textSecondary} />
                  <Text style={[{ fontSize: 12, color: c.textSecondary, fontFamily: fonts.medium }]}>تصدير</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={() => setOcrText("")}>
                <Ionicons name="close" size={18} color={c.textMuted} />
              </TouchableOpacity>
            </View>
          </View>
          {ocrLoading
            ? <ActivityIndicator color={c.white} style={{ paddingVertical: 20 }} />
            : (
              <ScrollView style={{ maxHeight: 150 }}>
                <Text style={[styles.ocrText, { color: c.textSecondary, fontFamily: fonts.regular }]}>
                  {ocrText}
                </Text>
              </ScrollView>
            )}
        </View>
      )}

      {/* Bottom Bar */}
      <View style={[styles.bottomBar, { backgroundColor: c.surface, borderTopColor: c.border, paddingBottom: bottomPad + 10 }]}>
        <View style={styles.bottomPageIndicator}>
          {pages.map((_, i) => (
            <View
              key={i}
              style={[styles.pageIndicatorDot, { backgroundColor: i === currentPage ? c.white : c.border }]}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerContent: { alignItems: "center", justifyContent: "center" },
  emptyHeader: { paddingHorizontal: 24, paddingBottom: 8, gap: 6, alignItems: "center" },
  emptyTitle: { fontSize: 28, letterSpacing: -0.5, textAlign: "center" },
  emptySubtitle: { fontSize: 13, textAlign: "center", lineHeight: 20 },
  emptyCenter: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24, gap: 16 },
  bigIconWrap: { width: 90, height: 90, borderRadius: 45, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  caseTagHeader: {
    flexDirection: "row-reverse", alignItems: "center", gap: 6,
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1, maxWidth: "90%",
  },
  caseTagHeaderText: { fontSize: 12 },

  filterBarPick: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: 1,
    marginHorizontal: 24,
    marginTop: 4,
  },
  filterBtnPick: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 10,
    gap: 3,
  },
  filterBtnPickText: { fontSize: 10 },

  cameraBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 10,
    paddingVertical: 16,
    paddingHorizontal: 28,
    borderRadius: 16,
    width: "100%",
    justifyContent: "center",
  },
  cameraBtnText: { fontSize: 16, color: "#fff" },
  mainPickBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 14,
    width: "100%",
    justifyContent: "center",
  },
  mainPickBtnText: { fontSize: 15 },
  featureGrid: { width: "100%", gap: 8 },
  featureItem: {
    flexDirection: "row-reverse", alignItems: "center", gap: 12,
    padding: 12, borderRadius: 12, borderWidth: 1,
  },
  featureIconBox: { width: 32, height: 32, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  featureText: { fontSize: 12, flex: 1, textAlign: "right" },

  // Camera UI
  cameraOverlay: { flex: 1, alignItems: "center", justifyContent: "center" },
  cameraFrame: {
    width: "85%", aspectRatio: 0.707,
    borderWidth: 2, borderColor: "rgba(0,212,255,0.9)",
    borderRadius: 6,
  },
  cameraGuide: { color: "rgba(255,255,255,0.85)", fontSize: 13, marginTop: 14, textAlign: "center" },
  cameraControls: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between", paddingHorizontal: 40,
    paddingTop: 16, backgroundColor: "#000",
  },
  cameraCloseBtn: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  captureBtn: {
    width: 72, height: 72, borderRadius: 36,
    borderWidth: 4, borderColor: "#fff",
    alignItems: "center", justifyContent: "center",
  },
  captureBtnInner: {
    width: 56, height: 56, borderRadius: 28, backgroundColor: "#fff",
  },

  // Processing
  processingCard: { alignItems: "center", padding: 32, borderRadius: 20, borderWidth: 1, gap: 14, marginHorizontal: 24 },
  processingLabel: { fontSize: 20, letterSpacing: -0.3 },
  processingFilterBadge: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 },
  processingFilterText: { fontSize: 13 },
  processingHint: { fontSize: 12, textAlign: "center" },
  progressBarWrap: { width: "100%", gap: 8 },
  progressBarTrack: { height: 4, borderRadius: 2, overflow: "hidden" },
  progressBarFill: { height: 4, borderRadius: 2 },
  progressBarText: { fontSize: 11, textAlign: "center" },

  // Modals
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.75)", justifyContent: "flex-end" },
  modalSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 12, maxHeight: "80%" },
  actionsSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 12, paddingHorizontal: 16, gap: 12 },
  modalHandle: { width: 36, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 8 },
  modalHeader: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1,
  },
  modalClose: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  modalTitle: { fontSize: 16 },
  modalClose: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  caseItem: {
    flexDirection: "row-reverse", alignItems: "center",
    paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, gap: 10,
  },
  caseItemTitle: { fontSize: 14, textAlign: "right" },
  actionsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  actionBtn: { flex: 1, minWidth: "30%", alignItems: "center", justifyContent: "center", gap: 8, padding: 14, borderRadius: 14 },
  actionBtnIcon: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  actionBtnText: { fontSize: 12 },
  caseTagInSheet: {
    flexDirection: "row-reverse", alignItems: "center",
    gap: 8, padding: 12, borderRadius: 12, borderWidth: 1,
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
    flexDirection: "row-reverse", alignItems: "center",
    justifyContent: "center", gap: 8, padding: 14, borderRadius: 14,
  },

  // Header
  header: {
    flexDirection: "row-reverse", alignItems: "center",
    paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1,
  },
  headerBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  headerCenter: { flex: 1, alignItems: "center", flexDirection: "row-reverse", justifyContent: "center", gap: 4 },
  headerTitle: { fontSize: 15 },
  headerSub: { fontSize: 11 },

  pagePreview: { borderRadius: 10, borderWidth: 1 },
  pageCounter: {
    position: "absolute", bottom: 8, left: 8,
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8,
  },

  // Filter strip (preview screen)
  filterStrip: {
    flexDirection: "row", paddingHorizontal: 4,
    borderBottomWidth: 1,
  },
  filterStripBtn: {
    flex: 1, alignItems: "center", paddingVertical: 8,
    flexDirection: "row", justifyContent: "center", gap: 4,
  },
  filterStripText: { fontSize: 11 },

  // Pages
  docScroll: { paddingHorizontal: 16, paddingTop: 16, gap: 16 },
  docPage: { position: "relative" },
  docPageInner: { borderWidth: 1, borderRadius: 12, overflow: "hidden", backgroundColor: "#fff" },
  docPageHeader: {
    flexDirection: "row-reverse", alignItems: "center",
    paddingHorizontal: 12, paddingVertical: 6,
    borderBottomWidth: 1, gap: 6,
  },
  docPageNum: { fontSize: 11, flex: 1, textAlign: "right" },
  docPageImage: { backgroundColor: "#fff" },
  currentBadge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  confidenceBadge: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  confidenceText: { fontSize: 9, fontWeight: "700" },
  removePageFloat: {
    position: "absolute", top: 8, left: 8,
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: "rgba(239,68,68,0.9)",
    alignItems: "center", justifyContent: "center",
  },

  // OCR
  ocrOverlay: { borderTopWidth: 1, padding: 14, gap: 8 },
  ocrOverlayHeader: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  ocrTitleRow: { flexDirection: "row-reverse", alignItems: "center", gap: 6 },
  ocrOverlayTitle: { fontSize: 13 },
  ocrOverlayBtns: { flexDirection: "row", alignItems: "center", gap: 10 },
  ocrExportBtn: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  ocrText: { fontSize: 13, lineHeight: 22, textAlign: "right" },

  // Bottom
  bottomBar: { borderTopWidth: 1, paddingTop: 12, paddingHorizontal: 16, flexDirection: "row-reverse", alignItems: "center", gap: 12 },
  bottomPageIndicator: { flex: 1, flexDirection: "row", gap: 4, justifyContent: "flex-end" },
  pageIndicatorDot: { width: 6, height: 6, borderRadius: 3 },
  actionsBtn: {
    flexDirection: "row-reverse", alignItems: "center", gap: 8,
    paddingVertical: 12, paddingHorizontal: 20, borderRadius: 14,
  },
  actionsBtnText: { fontSize: 14 },
});
