import React, { useState, useCallback, useEffect, useRef } from "react";
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  StyleSheet, Platform, Alert, ActivityIndicator, Image,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import QRCode from "react-native-qrcode-svg";
import { getToken, getServerUrl } from "@/lib/api";
import { useColors } from "@/hooks/useColors";
import { fonts } from "@/constants/colors";
import { generateDocumentId, buildSecurePdfHtml } from "@/lib/scanUtils";
import { getOfficeName } from "@/lib/officeStore";

type UploadStep = "idle" | "pdf" | "ocr" | "upload" | "done" | "error";
type UploadDest = "documents" | "vault";

const VAULT_CATEGORIES = [
  "عام", "عقود", "مستندات رسمية", "مراسلات",
  "أحكام وقرارات", "إثبات الهوية", "وثائق مالية", "تقارير خبرة",
];

const STEP_LABELS: Record<UploadStep, string> = {
  idle: "",
  pdf: "إنشاء PDF مع شريط الأمان...",
  ocr: "استخراج النصوص بالذكاء الاصطناعي (جميع الصفحات)...",
  upload: "رفع المستند إلى الخادم...",
  done: "تم بنجاح!",
  error: "حدث خطأ",
};

const STEP_PROGRESS: Record<UploadStep, number> = {
  idle: 0, pdf: 25, ocr: 55, upload: 80, done: 100, error: 0,
};

export default function ReviewScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ case_id?: string; case_title?: string; case_number?: string; pages?: string }>();
  const pages: string[] = params.pages ? JSON.parse(params.pages) : [];

  const _caseLabel = params.case_number || params.case_title || "";
  const _smartTitle = _caseLabel
    ? `مسح ضوئي — ملف ${_caseLabel} — ${new Date().toLocaleDateString("ar-MA")}`
    : `مسح ضوئي — ${new Date().toLocaleDateString("ar-MA")}`;
  const [docTitle, setDocTitle] = useState(_smartTitle);
  const [ocrText, setOcrText] = useState("");
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null);
  const [ocrEngine, setOcrEngine] = useState<string | null>(null);
  const [step, setStep] = useState<UploadStep>("idle");
  const [uploadDest, setUploadDest] = useState<UploadDest>("vault");
  const [vaultCategory, setVaultCategory] = useState("عام");
  const [showCategories, setShowCategories] = useState(false);
  const [securityId, setSecurityId] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [officeName, setOfficeName] = useState("مكتب المحاماة");

  const documentId = useRef(generateDocumentId());

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const progress = STEP_PROGRESS[step];
  const isProcessing = ["pdf", "ocr", "upload"].includes(step);

  useEffect(() => {
    getOfficeName().then(setOfficeName);
  }, []);

  const multipartPost = useCallback(async (
    path: string,
    fields: Record<string, string>,
    fileField: string,
    fileUri: string,
    fileType: string,
    fileName: string,
  ): Promise<any> => {
    const [token, serverUrl] = await Promise.all([getToken(), getServerUrl()]);
    if (!serverUrl) throw new Error("لم يتم إعداد عنوان الخادم");
    const formData = new FormData();
    formData.append(fileField, { uri: fileUri, type: fileType, name: fileName } as any);
    Object.entries(fields).forEach(([k, v]) => formData.append(k, v));
    const headers: Record<string, string> = {};
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const response = await fetch(`${serverUrl}${path}`, { method: "POST", body: formData, headers });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error((data as any)?.error || `خطأ ${response.status}`);
    }
    return response.json();
  }, []);

  const buildPdf = useCallback(async (): Promise<string> => {
    const html = await buildSecurePdfHtml(pages, docTitle, documentId.current, officeName);
    const { uri } = await Print.printToFileAsync({ html, base64: false });
    return uri;
  }, [pages, docTitle, officeName]);

  const handlePreviewPdf = useCallback(async () => {
    if (pages.length === 0) { Alert.alert("تنبيه", "لا توجد صفحات للمعاينة"); return; }
    setPreviewLoading(true);
    try {
      const pdfUri = await buildPdf();
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(pdfUri, { mimeType: "application/pdf", dialogTitle: "معاينة المستند" });
      } else {
        Alert.alert("تعذّر المعاينة", "مشاركة الملفات غير متاحة على هذا الجهاز");
      }
    } catch (err: any) {
      Alert.alert("خطأ", "فشل إنشاء معاينة PDF: " + err.message);
    } finally {
      setPreviewLoading(false);
    }
  }, [buildPdf, pages]);

  const runOcr = useCallback(async (imageUris: string[]): Promise<{ text: string; confidence: number | null; engine: string | null }> => {
    try {
      const [token, serverUrl] = await Promise.all([getToken(), getServerUrl()]);
      if (!serverUrl) return { text: "", confidence: null, engine: null };

      // Try batch endpoint first (all pages in one request)
      const batchFormData = new FormData();
      imageUris.forEach((uri, i) =>
        batchFormData.append("images", { uri, type: "image/jpeg", name: `page_${i}.jpg` } as any)
      );
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const batchRes = await fetch(`${serverUrl}/api/mobile/ocr-batch`, {
        method: "POST", body: batchFormData, headers,
      });

      if (batchRes.ok) {
        const batchData = await batchRes.json() as {
          combinedText?: string; texts?: string[];
          confidence?: number; engine?: string;
        };
        return {
          text: (batchData.combinedText || batchData.texts?.join("\n\n") || "").trim(),
          confidence: typeof batchData.confidence === "number" ? batchData.confidence : null,
          engine: batchData.engine || null,
        };
      }

      // Per-page fallback
      const parts: string[] = [];
      let confSum = 0, confCount = 0;
      let engine: string | null = null;
      for (let i = 0; i < imageUris.length; i++) {
        const data = await multipartPost("/api/mobile/ocr", {}, "image", imageUris[i], "image/jpeg", "scan.jpg") as { text?: string; confidence?: number; engine?: string };
        if (data?.text) parts.push(`--- الصفحة ${i + 1} ---\n${data.text}`);
        if (typeof data?.confidence === "number" && data.confidence > 0) { confSum += data.confidence; confCount++; }
        if (data?.engine && !engine) engine = data.engine;
      }
      return {
        text: parts.join("\n\n"),
        confidence: confCount ? confSum / confCount : null,
        engine,
      };
    } catch {
      return { text: "", confidence: null, engine: null };
    }
  }, [multipartPost]);

  const handleUpload = useCallback(async () => {
    if (!params.case_id) { Alert.alert("خطأ", "لم يتم تحديد الملف القضائي"); return; }
    if (pages.length === 0) { Alert.alert("تنبيه", "لا توجد صفحات مضافة"); return; }

    try {
      setStep("pdf");
      const pdfUri = await buildPdf();

      setStep("ocr");
      let text = ocrText;
      let conf = ocrConfidence;
      let eng = ocrEngine;
      if (!text && pages.length > 0) {
        const r = await runOcr(pages);
        text = r.text;
        conf = r.confidence;
        eng = r.engine;
        if (text) {
          setOcrText(text);
          setOcrConfidence(conf);
          setOcrEngine(eng);
        }
      }

      setStep("upload");
      const docId = documentId.current;

      if (uploadDest === "vault") {
        const fields: Record<string, string> = {
          title: docTitle,
          category: vaultCategory,
          ocr_text: text || "",
          client_security_id: docId,
          office_name: officeName,
          ocr_lang: "ar+fr",
          scanner_source: "mobile_pipeline",
        };
        if (conf !== null && conf !== undefined) fields.ocr_confidence = String(conf);
        if (eng) fields.ocr_engine = eng;

        const result = await multipartPost(
          `/api/cases/${params.case_id}/vault`,
          fields,
          "file", pdfUri, "application/pdf", "scan.pdf",
        ) as { data?: { security_id?: string } };
        setSecurityId(result?.data?.security_id || docId);
      } else {
        await multipartPost(
          "/api/mobile/upload-document",
          {
            case_id: params.case_id!,
            title: docTitle,
            document_id: docId,
            office_name: officeName,
            ...(text ? { extracted_text: text } : {}),
          },
          "file", pdfUri, "application/pdf", "scan.pdf",
        );
      }

      setStep("done");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      if (uploadDest === "documents") {
        setTimeout(() => router.replace("/(app)"), 2000);
      }
    } catch (err: any) {
      setStep("error");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert("فشل الرفع", err.message || "تحقق من الاتصال وأعد المحاولة");
    }
  }, [pages, docTitle, ocrText, ocrConfidence, ocrEngine, params.case_id, buildPdf, runOcr, uploadDest, vaultCategory, officeName, multipartPost]);

  const displaySecId = securityId || documentId.current;

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 8, backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-forward" size={20} color={c.textSecondary} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: c.textPrimary, fontFamily: fonts.bold }]}>
            مراجعة المستند
          </Text>
          <Text style={[styles.headerSub, { color: c.textMuted, fontFamily: fonts.regular }]}>
            {pages.length} صفحة • {officeName}
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.previewBtn, { borderColor: c.border, opacity: previewLoading || pages.length === 0 ? 0.4 : 1 }]}
          onPress={handlePreviewPdf}
          disabled={previewLoading || pages.length === 0}
        >
          {previewLoading
            ? <ActivityIndicator size="small" color={c.textMuted} />
            : (
              <>
                <Ionicons name="eye-outline" size={14} color={c.textSecondary} />
                <Text style={[styles.previewBtnText, { color: c.textSecondary, fontFamily: fonts.medium }]}>
                  معاينة
                </Text>
              </>
            )}
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {params.case_title ? (
          <View style={[styles.caseTag, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Ionicons name="briefcase-outline" size={14} color={c.textMuted} />
            <Text style={[styles.caseTagText, { color: c.textSecondary, fontFamily: fonts.medium }]} numberOfLines={1}>
              {params.case_title}
            </Text>
          </View>
        ) : null}

        <View style={[styles.securityPreviewCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.securityPreviewRow}>
            <View style={[styles.securityPreviewQr, { backgroundColor: c.background }]}>
              <QRCode value={documentId.current} size={50} backgroundColor="transparent" color={c.white} />
            </View>
            <View style={styles.securityPreviewInfo}>
              <Text style={[styles.securityPreviewTitle, { color: c.textPrimary, fontFamily: fonts.bold }]}>
                شريط الأمان
              </Text>
              <Text style={[styles.securityPreviewOffice, { color: c.textSecondary, fontFamily: fonts.regular }]}>
                {officeName}
              </Text>
              <Text style={[styles.securityPreviewId, { color: c.textMuted }]}>
                {documentId.current.slice(0, 8)}...
              </Text>
            </View>
            <View style={[styles.securityPreviewBadge, { backgroundColor: c.white }]}>
              <Text style={[styles.securityPreviewBadgeText, { color: c.black, fontFamily: fonts.bold }]}>
                مُضمَّن
              </Text>
            </View>
          </View>
          <Text style={[styles.securityPreviewHint, { color: c.textMuted, fontFamily: fonts.regular }]}>
            يُضاف هذا الشريط تلقائياً في أسفل كل صفحة من الـ PDF
          </Text>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={[styles.label, { color: c.textMuted, fontFamily: fonts.bold }]}>
            الصفحات ({pages.length})
          </Text>
          <TouchableOpacity onPress={handlePreviewPdf} disabled={previewLoading || pages.length === 0}>
            <Text style={[styles.previewLink, { color: c.textSecondary, fontFamily: fonts.medium }]}>
              معاينة PDF كاملة
            </Text>
          </TouchableOpacity>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pagesRow}>
          {pages.map((uri, idx) => (
            <View key={idx} style={styles.pageWrap}>
              <Image source={{ uri }} style={[styles.pageThumb, { borderColor: c.border }]} />
              <Text style={[styles.pageNum, { color: c.textMuted, fontFamily: fonts.medium }]}>{idx + 1}</Text>
            </View>
          ))}
        </ScrollView>

        <Text style={[styles.label, { color: c.textMuted, fontFamily: fonts.bold }]}>وجهة الرفع</Text>
        <View style={[styles.toggleRow, { backgroundColor: c.surface, borderColor: c.border }]}>
          {(["vault", "documents"] as UploadDest[]).map((dest) => {
            const active = uploadDest === dest;
            return (
              <TouchableOpacity
                key={dest}
                style={[styles.toggleOption, active && { backgroundColor: c.white }]}
                onPress={() => setUploadDest(dest)}
              >
                <Ionicons
                  name={dest === "vault" ? "lock-closed-outline" : "document-outline"}
                  size={15}
                  color={active ? c.black : c.textMuted}
                />
                <Text style={[styles.toggleText, { color: active ? c.black : c.textMuted, fontFamily: fonts.semiBold }]}>
                  {dest === "vault" ? "المخزن الرقمي" : "وثائق القضية"}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {uploadDest === "vault" && (
          <>
            <Text style={[styles.label, { color: c.textMuted, fontFamily: fonts.bold }]}>التصنيف</Text>
            <TouchableOpacity
              style={[styles.selectBtn, { backgroundColor: c.surface, borderColor: c.border }]}
              onPress={() => setShowCategories(!showCategories)}
            >
              <Text style={[styles.selectBtnText, { color: c.textPrimary, fontFamily: fonts.medium }]}>
                {vaultCategory}
              </Text>
              <Ionicons name={showCategories ? "chevron-up" : "chevron-down"} size={16} color={c.textMuted} />
            </TouchableOpacity>
            {showCategories && (
              <View style={[styles.categoryList, { backgroundColor: c.surface, borderColor: c.border }]}>
                {VAULT_CATEGORIES.map(cat => (
                  <TouchableOpacity
                    key={cat}
                    style={[
                      styles.categoryItem,
                      { borderBottomColor: c.border },
                      cat === vaultCategory && { backgroundColor: c.primaryMuted },
                    ]}
                    onPress={() => { setVaultCategory(cat); setShowCategories(false); }}
                  >
                    <Text style={[styles.categoryText, {
                      color: cat === vaultCategory ? c.white : c.textSecondary,
                      fontFamily: fonts.medium,
                    }]}>
                      {cat}
                    </Text>
                    {cat === vaultCategory && <Ionicons name="checkmark" size={14} color={c.white} />}
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </>
        )}

        <Text style={[styles.label, { color: c.textMuted, fontFamily: fonts.bold }]}>عنوان الوثيقة</Text>
        <View style={[styles.inputWrap, { backgroundColor: c.surface, borderColor: c.border }]}>
          <TextInput
            style={[styles.titleInput, { color: c.textPrimary, fontFamily: fonts.regular }]}
            value={docTitle}
            onChangeText={setDocTitle}
            placeholder="عنوان الوثيقة..."
            placeholderTextColor={c.textMuted}
            textAlign="right"
          />
        </View>

        <View style={styles.ocrHeader}>
          <Text style={[styles.label, { color: c.textMuted, marginBottom: 0, fontFamily: fonts.bold }]}>
            النص المستخرج (OCR)
          </Text>
          <Text style={[styles.ocrHint, { color: c.textMuted, fontFamily: fonts.regular }]}>للبحث</Text>
        </View>
        <View style={[styles.ocrWrap, { backgroundColor: c.surface, borderColor: c.border }]}>
          <TextInput
            style={[styles.ocrInput, { color: c.textPrimary, fontFamily: fonts.regular }]}
            value={ocrText}
            onChangeText={setOcrText}
            multiline
            placeholder="سيتم استخراج النص تلقائياً عند الرفع..."
            placeholderTextColor={c.textMuted}
            textAlign="right"
            textAlignVertical="top"
          />
        </View>

        {isProcessing && (
          <View style={[styles.progressCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={styles.progressRow}>
              <ActivityIndicator size="small" color={c.white} />
              <Text style={[styles.progressText, { color: c.textSecondary, fontFamily: fonts.medium }]}>
                {STEP_LABELS[step]}
              </Text>
            </View>
            <View style={[styles.progressTrack, { backgroundColor: c.border }]}>
              <View style={[styles.progressFill, { backgroundColor: c.white, width: `${progress}%` as any }]} />
            </View>
            <Text style={[styles.progressSub, { color: c.textMuted, fontFamily: fonts.regular }]}>
              شريط الأمان + QR Code مضمَّن تلقائياً في كل صفحة
            </Text>
          </View>
        )}

        {step === "done" && (
          <View style={[styles.successCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={styles.successHeader}>
              <Ionicons name="checkmark-circle" size={22} color="#22c55e" />
              <Text style={[styles.successTitle, { color: c.textPrimary, fontFamily: fonts.bold }]}>
                {uploadDest === "vault" ? "تم الحفظ في المخزن الرقمي" : "تم رفع الوثيقة"}
              </Text>
            </View>

            <View style={[styles.qrCard, { backgroundColor: "#fff", borderColor: c.border }]}>
              <Text style={[styles.qrTitle, { fontFamily: fonts.bold }]}>رمز التحقق من الوثيقة</Text>
              <View style={styles.qrBox}>
                <QRCode value={displaySecId} size={150} backgroundColor="#ffffff" color="#0a0a0a" />
              </View>
              <Text style={[styles.qrSub, { fontFamily: fonts.regular }]}>
                امسح هذا الرمز للتحقق من موثوقية الوثيقة على الويب
              </Text>
            </View>

            <View style={[styles.secIdBox, { backgroundColor: c.background, borderColor: c.border }]}>
              <Text style={[styles.secIdLabel, { color: c.textMuted, fontFamily: fonts.medium }]}>
                الرمز الأمني للوثيقة
              </Text>
              <Text style={[styles.secIdValue, { color: c.white }]}>{displaySecId}</Text>
              <Text style={[styles.secIdNote, { color: c.textMuted, fontFamily: fonts.regular }]}>
                هذا الرمز مطابق لما هو مضمَّن في شريط أمان الـ PDF
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.doneBtn, { borderColor: c.border }]}
              onPress={() => router.replace("/(app)")}
            >
              <Text style={[styles.doneBtnText, { color: c.textSecondary, fontFamily: fonts.semiBold }]}>
                العودة للرئيسية
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {step !== "done" && (
          <>
            {pages.length > 0 && !isProcessing && (
              <TouchableOpacity
                style={[styles.previewFullBtn, { backgroundColor: c.surface, borderColor: c.border }]}
                onPress={handlePreviewPdf}
                disabled={previewLoading}
              >
                {previewLoading ? (
                  <ActivityIndicator color={c.textMuted} size="small" />
                ) : (
                  <>
                    <Ionicons name="eye-outline" size={18} color={c.textSecondary} />
                    <Text style={[styles.previewFullBtnText, { color: c.textSecondary, fontFamily: fonts.medium }]}>
                      معاينة PDF مع شريط الأمان
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.uploadBtn, {
                backgroundColor: isProcessing ? c.surfaceElevated : c.white,
                opacity: isProcessing ? 0.6 : 1,
              }]}
              onPress={handleUpload}
              disabled={isProcessing}
              activeOpacity={0.85}
            >
              {isProcessing ? (
                <ActivityIndicator color={c.white} />
              ) : (
                <>
                  <Ionicons
                    name={uploadDest === "vault" ? "lock-closed" : "cloud-upload-outline"}
                    size={20}
                    color={c.black}
                  />
                  <Text style={[styles.uploadBtnText, { color: c.black, fontFamily: fonts.bold }]}>
                    {uploadDest === "vault" ? "حفظ في المخزن الرقمي" : "رفع الوثيقة"}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row-reverse", alignItems: "center",
    paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1,
  },
  backBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  headerCenter: { flex: 1, alignItems: "center" },
  headerTitle: { fontSize: 16 },
  headerSub: { fontSize: 11, marginTop: 1 },
  previewBtn: {
    flexDirection: "row-reverse", alignItems: "center", gap: 4,
    borderRadius: 8, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6, minWidth: 60,
  },
  previewBtnText: { fontSize: 11 },
  scroll: { padding: 16, gap: 12 },
  caseTag: {
    flexDirection: "row-reverse", alignItems: "center",
    padding: 12, borderRadius: 12, borderWidth: 1, gap: 8,
  },
  caseTagText: { fontSize: 13, flex: 1, textAlign: "right" },
  securityPreviewCard: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 8 },
  securityPreviewRow: { flexDirection: "row-reverse", alignItems: "center", gap: 12 },
  securityPreviewQr: {
    width: 62, height: 62, borderRadius: 10, alignItems: "center", justifyContent: "center",
  },
  securityPreviewInfo: { flex: 1 },
  securityPreviewTitle: { fontSize: 13, textAlign: "right" },
  securityPreviewOffice: { fontSize: 11, textAlign: "right", marginTop: 2 },
  securityPreviewId: { fontSize: 9, fontFamily: "Courier New", textAlign: "right", marginTop: 2 },
  securityPreviewBadge: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  securityPreviewBadgeText: { fontSize: 11 },
  securityPreviewHint: { fontSize: 11, textAlign: "right" },
  sectionHeader: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  label: {
    fontSize: 10, textTransform: "uppercase",
    letterSpacing: 0.8, textAlign: "right", marginBottom: 4,
  },
  previewLink: { fontSize: 12 },
  pagesRow: { gap: 10, paddingVertical: 8 },
  pageWrap: { alignItems: "center", gap: 4 },
  pageThumb: { width: 72, height: 96, borderRadius: 8, borderWidth: 1 },
  pageNum: { fontSize: 10 },
  toggleRow: {
    flexDirection: "row-reverse", borderRadius: 12, borderWidth: 1, padding: 3,
  },
  toggleOption: {
    flex: 1, flexDirection: "row-reverse", alignItems: "center",
    justifyContent: "center", gap: 6, paddingVertical: 10, borderRadius: 10,
  },
  toggleText: { fontSize: 13 },
  selectBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between",
    borderRadius: 12, borderWidth: 1, padding: 14,
  },
  selectBtnText: { fontSize: 14 },
  categoryList: { borderRadius: 12, borderWidth: 1, overflow: "hidden" },
  categoryItem: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 14, paddingVertical: 13, borderBottomWidth: 1,
  },
  categoryText: { fontSize: 14 },
  inputWrap: { borderRadius: 12, borderWidth: 1, padding: 14 },
  titleInput: { fontSize: 15, minHeight: 36 },
  ocrHeader: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  ocrHint: { fontSize: 11 },
  ocrWrap: { borderRadius: 12, borderWidth: 1, padding: 14 },
  ocrInput: { fontSize: 13, lineHeight: 21, minHeight: 90 },
  progressCard: { borderRadius: 14, borderWidth: 1, padding: 16, gap: 10 },
  progressRow: { flexDirection: "row-reverse", alignItems: "center", gap: 10 },
  progressText: { fontSize: 13, flex: 1, textAlign: "right" },
  progressTrack: { height: 4, borderRadius: 2, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 2 },
  progressSub: { fontSize: 11, textAlign: "right" },
  successCard: { borderRadius: 16, borderWidth: 1, padding: 20, gap: 16 },
  successHeader: { flexDirection: "row-reverse", alignItems: "center", gap: 10 },
  successTitle: { fontSize: 16, flex: 1, textAlign: "right" },
  qrCard: { borderRadius: 14, borderWidth: 1, padding: 20, alignItems: "center", gap: 12 },
  qrTitle: { fontSize: 14, color: "#333" },
  qrBox: { padding: 12 },
  qrSub: { fontSize: 11, color: "#666", textAlign: "center" },
  secIdBox: { borderRadius: 12, borderWidth: 1, padding: 14, gap: 6 },
  secIdLabel: { fontSize: 10, textTransform: "uppercase", letterSpacing: 0.5, textAlign: "right" },
  secIdValue: { fontSize: 12, fontFamily: "Courier New", textAlign: "center", letterSpacing: 1 },
  secIdNote: { fontSize: 10, textAlign: "right" },
  notifBadge: {
    flexDirection: "row-reverse", alignItems: "center", gap: 8,
    padding: 10, borderRadius: 10, borderWidth: 1,
  },
  notifBadgeText: { fontSize: 12, flex: 1, textAlign: "right" },
  doneBtn: { borderRadius: 12, borderWidth: 1, padding: 14, alignItems: "center" },
  doneBtnText: { fontSize: 15 },
  previewFullBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 8, padding: 14, borderRadius: 14, borderWidth: 1,
  },
  previewFullBtnText: { fontSize: 14 },
  uploadBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 10, paddingVertical: 18, borderRadius: 16, marginTop: 4,
  },
  uploadBtnText: { fontSize: 16 },
});
