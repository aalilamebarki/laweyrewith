import React, { useState, useCallback } from "react";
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

type UploadStep = "idle" | "pdf" | "ocr" | "upload" | "done" | "error";
type UploadDest = "documents" | "vault";

const VAULT_CATEGORIES = [
  "عام",
  "عقود",
  "مستندات رسمية",
  "مراسلات",
  "أحكام وقرارات",
  "إثبات الهوية",
  "وثائق مالية",
  "تقارير خبرة",
];

const STEP_LABELS: Record<UploadStep, string> = {
  idle:   "",
  pdf:    "جاري إنشاء ملف PDF...",
  ocr:    "جاري استخراج النص...",
  upload: "جاري رفع المستند...",
  done:   "تم بنجاح!",
  error:  "حدث خطأ",
};

export default function ReviewScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ case_id?: string; case_title?: string; pages?: string }>();

  const pages: string[] = params.pages ? JSON.parse(params.pages) : [];

  const [docTitle, setDocTitle] = useState(`مسح ضوئي — ${new Date().toLocaleDateString("ar-MA")}`);
  const [ocrText, setOcrText] = useState("");
  const [step, setStep] = useState<UploadStep>("idle");
  const [progress, setProgress] = useState(0);
  const [uploadDest, setUploadDest] = useState<UploadDest>("vault");
  const [vaultCategory, setVaultCategory] = useState("عام");
  const [showCategories, setShowCategories] = useState(false);
  const [securityId, setSecurityId] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const buildPdf = useCallback(async (): Promise<string> => {
    const imgTags = pages
      .map(uri => `<img src="${uri}" style="width:100%;display:block;page-break-after:always;" />`)
      .join("\n");
    const html = `<!DOCTYPE html>
<html dir="rtl">
<head>
  <meta charset="utf-8"/>
  <title>${docTitle}</title>
  <style>body{margin:0;padding:0;background:#fff;} img{display:block;width:100%;}</style>
</head>
<body>${imgTags}</body>
</html>`;
    const { uri } = await Print.printToFileAsync({ html, base64: false });
    return uri;
  }, [pages, docTitle]);

  const handlePreviewPdf = useCallback(async () => {
    if (pages.length === 0) { Alert.alert("تنبيه", "لا توجد صفحات للمعاينة"); return; }
    setPreviewLoading(true);
    try {
      const pdfUri = await buildPdf();
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(pdfUri, { mimeType: "application/pdf", dialogTitle: "معاينة PDF" });
      } else {
        Alert.alert("تعذّر المعاينة", "المعاينة المباشرة غير متاحة على هذا الجهاز");
      }
    } catch (err: any) {
      Alert.alert("خطأ", "فشل إنشاء معاينة PDF: " + err.message);
    } finally {
      setPreviewLoading(false);
    }
  }, [buildPdf, pages]);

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

  const runOcr = useCallback(async (imageUri: string): Promise<string> => {
    try {
      const data = await multipartPost("/api/mobile/ocr", {}, "image", imageUri, "image/jpeg", "scan.jpg") as { text?: string };
      return data?.text || "";
    } catch {
      return "";
    }
  }, [multipartPost]);

  const handleUpload = useCallback(async () => {
    if (!params.case_id) { Alert.alert("خطأ", "لم يتم تحديد الملف القضائي"); return; }
    if (pages.length === 0) { Alert.alert("تنبيه", "لا توجد صفحات مضافة"); return; }

    try {
      setStep("pdf");
      setProgress(20);
      const pdfUri = await buildPdf();

      setStep("ocr");
      setProgress(45);
      let text = ocrText;
      if (!text && pages.length > 0) {
        text = await runOcr(pages[0]);
        if (text) setOcrText(text);
      }

      setStep("upload");
      setProgress(70);

      if (uploadDest === "vault") {
        const result = await multipartPost(
          `/api/cases/${params.case_id}/vault`,
          { title: docTitle, category: vaultCategory, ocr_text: text || "" },
          "file", pdfUri, "application/pdf", "scan.pdf",
        ) as { data?: { security_id?: string } };
        setSecurityId(result?.data?.security_id || null);
      } else {
        const fields: Record<string, string> = { case_id: params.case_id!, title: docTitle };
        if (text) fields["extracted_text"] = text;
        await multipartPost("/api/mobile/upload-document", fields, "file", pdfUri, "application/pdf", "scan.pdf");
      }

      setProgress(100);
      setStep("done");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      if (uploadDest === "documents") {
        setTimeout(() => router.replace("/(app)"), 1800);
      }
    } catch (err: any) {
      setStep("error");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert("فشل الرفع", err.message || "تحقق من الاتصال وأعد المحاولة");
    }
  }, [pages, docTitle, ocrText, params.case_id, buildPdf, runOcr, uploadDest, vaultCategory, multipartPost]);

  const isProcessing = ["pdf", "ocr", "upload"].includes(step);

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: topPad + 8, backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-forward" size={20} color={c.textSecondary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: c.textPrimary }]}>مراجعة المستند</Text>
        {/* PDF Preview button */}
        <TouchableOpacity
          style={[styles.previewBtn, { borderColor: c.border, opacity: previewLoading ? 0.5 : 1 }]}
          onPress={handlePreviewPdf}
          disabled={previewLoading || pages.length === 0}
        >
          {previewLoading ? (
            <ActivityIndicator size="small" color={c.textMuted} />
          ) : (
            <>
              <Ionicons name="eye-outline" size={14} color={c.textSecondary} />
              <Text style={[styles.previewBtnText, { color: c.textSecondary }]}>معاينة PDF</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Case tag */}
        {params.case_title ? (
          <View style={[styles.caseTag, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Ionicons name="briefcase-outline" size={14} color={c.textMuted} />
            <Text style={[styles.caseTagText, { color: c.textSecondary }]} numberOfLines={1}>
              {params.case_title}
            </Text>
          </View>
        ) : null}

        {/* Pages preview */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.label, { color: c.textMuted }]}>الصفحات ({pages.length})</Text>
          <TouchableOpacity onPress={handlePreviewPdf} disabled={previewLoading || pages.length === 0} style={styles.miniPreviewBtn}>
            <Ionicons name="document-text-outline" size={14} color={c.primary} />
            <Text style={[styles.miniPreviewText, { color: c.primary }]}>معاينة مجمعة</Text>
          </TouchableOpacity>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pagesRow}>
          {pages.map((uri, idx) => (
            <View key={idx} style={styles.pageWrap}>
              <Image source={{ uri }} style={[styles.pageThumb, { borderColor: c.border }]} />
              <Text style={[styles.pageNum, { color: c.textMuted }]}>صفحة {idx + 1}</Text>
            </View>
          ))}
        </ScrollView>

        {/* Upload destination toggle */}
        <Text style={[styles.label, { color: c.textMuted }]}>وجهة الرفع</Text>
        <View style={[styles.toggleRow, { backgroundColor: c.surface, borderColor: c.border }]}>
          <TouchableOpacity
            style={[styles.toggleOption, uploadDest === "vault" && { backgroundColor: c.white }]}
            onPress={() => setUploadDest("vault")}
          >
            <Ionicons name="lock-closed-outline" size={15} color={uploadDest === "vault" ? c.black : c.textMuted} />
            <Text style={[styles.toggleText, { color: uploadDest === "vault" ? c.black : c.textMuted }]}>
              المخزن الرقمي
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toggleOption, uploadDest === "documents" && { backgroundColor: c.white }]}
            onPress={() => setUploadDest("documents")}
          >
            <Ionicons name="document-outline" size={15} color={uploadDest === "documents" ? c.black : c.textMuted} />
            <Text style={[styles.toggleText, { color: uploadDest === "documents" ? c.black : c.textMuted }]}>
              وثائق القضية
            </Text>
          </TouchableOpacity>
        </View>

        {/* Vault category */}
        {uploadDest === "vault" && (
          <>
            <Text style={[styles.label, { color: c.textMuted }]}>التصنيف</Text>
            <TouchableOpacity
              style={[styles.selectBtn, { backgroundColor: c.surface, borderColor: c.border }]}
              onPress={() => setShowCategories(!showCategories)}
            >
              <Text style={[styles.selectBtnText, { color: c.textPrimary }]}>{vaultCategory}</Text>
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
                      cat === vaultCategory && { backgroundColor: c.white + "10" },
                    ]}
                    onPress={() => { setVaultCategory(cat); setShowCategories(false); }}
                  >
                    <Text style={[styles.categoryText, { color: cat === vaultCategory ? c.white : c.textSecondary }]}>
                      {cat}
                    </Text>
                    {cat === vaultCategory && <Ionicons name="checkmark" size={14} color={c.white} />}
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </>
        )}

        {/* Document title */}
        <Text style={[styles.label, { color: c.textMuted }]}>عنوان الوثيقة</Text>
        <View style={[styles.inputWrap, { backgroundColor: c.surface, borderColor: c.border }]}>
          <TextInput
            style={[styles.titleInput, { color: c.textPrimary }]}
            value={docTitle}
            onChangeText={setDocTitle}
            placeholder="عنوان الوثيقة..."
            placeholderTextColor={c.textMuted}
            textAlign="right"
          />
        </View>

        {/* OCR text */}
        <View style={styles.ocrHeader}>
          <Text style={[styles.label, { color: c.textMuted, marginBottom: 0 }]}>النص المستخرج</Text>
          <Text style={[styles.ocrHint, { color: c.textMuted }]}>يُستخدم في البحث</Text>
        </View>
        <View style={[styles.ocrWrap, { backgroundColor: c.surface, borderColor: c.border }]}>
          <TextInput
            style={[styles.ocrInput, { color: c.textPrimary }]}
            value={ocrText}
            onChangeText={setOcrText}
            multiline
            placeholder="سيتم استخراج النص تلقائياً عند الرفع..."
            placeholderTextColor={c.textMuted}
            textAlign="right"
            textAlignVertical="top"
          />
        </View>

        {/* Progress */}
        {isProcessing && (
          <View style={[styles.progressCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={styles.progressRow}>
              <ActivityIndicator size="small" color={c.white} />
              <Text style={[styles.progressText, { color: c.textSecondary }]}>{STEP_LABELS[step]}</Text>
            </View>
            <View style={[styles.progressTrack, { backgroundColor: c.border }]}>
              <View style={[styles.progressFill, { backgroundColor: c.white, width: `${progress}%` as any }]} />
            </View>
          </View>
        )}

        {/* Success banner with QR Code */}
        {step === "done" && (
          <View style={[styles.successCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={styles.successHeader}>
              <Ionicons name="checkmark-circle" size={22} color="#22c55e" />
              <Text style={[styles.successTitle, { color: c.textPrimary }]}>
                {uploadDest === "vault" ? "تم الحفظ في المخزن الرقمي" : "تم رفع الوثيقة"}
              </Text>
            </View>

            {securityId && (
              <>
                {/* QR Code */}
                <View style={[styles.qrContainer, { backgroundColor: "#fff", borderColor: c.border }]}>
                  <Text style={[styles.qrLabel, { color: "#333" }]}>رمز التحقق من الوثيقة</Text>
                  <View style={styles.qrWrapper}>
                    <QRCode
                      value={securityId}
                      size={140}
                      backgroundColor="#ffffff"
                      color="#0a0a0a"
                    />
                  </View>
                  <Text style={[styles.qrNote, { color: "#666" }]}>امسح هذا الرمز للتحقق من موثوقية الوثيقة</Text>
                </View>

                {/* Security ID */}
                <View style={[styles.securityBox, { backgroundColor: c.background, borderColor: c.border }]}>
                  <Text style={[styles.securityLabel, { color: c.textMuted }]}>الرمز الأمني</Text>
                  <Text style={[styles.securityId, { color: c.white }]}>{securityId}</Text>
                  <TouchableOpacity
                    style={styles.copyHint}
                    onPress={() => Alert.alert("الرمز الأمني", securityId)}
                  >
                    <Ionicons name="copy-outline" size={12} color={c.textMuted} />
                    <Text style={[styles.copyHintText, { color: c.textMuted }]}>اضغط لعرض الرمز كاملاً</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            <TouchableOpacity
              style={[styles.doneBtn, { borderColor: c.border }]}
              onPress={() => router.replace("/(app)")}
            >
              <Text style={[styles.doneBtnText, { color: c.textSecondary }]}>العودة للرئيسية</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Upload button */}
        {step !== "done" && (
          <>
            {/* Preview before upload */}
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
                    <Text style={[styles.previewFullBtnText, { color: c.textSecondary }]}>
                      معاينة سريعة قبل الرفع
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[
                styles.uploadBtn,
                { backgroundColor: isProcessing ? c.surfaceElevated : c.white, opacity: isProcessing ? 0.6 : 1 },
              ]}
              onPress={handleUpload}
              disabled={isProcessing}
              activeOpacity={0.85}
            >
              {isProcessing ? (
                <ActivityIndicator color={c.white} />
              ) : (
                <>
                  <Ionicons name={uploadDest === "vault" ? "lock-closed" : "cloud-upload-outline"} size={20} color={c.black} />
                  <Text style={[styles.uploadBtnText, { color: c.black }]}>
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
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  backBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "700", flex: 1, textAlign: "center" },
  previewBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  previewBtnText: { fontSize: 12, fontWeight: "600" },

  scroll: { padding: 20, gap: 8 },

  caseTag: {
    flexDirection: "row-reverse",
    alignItems: "center",
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    gap: 8,
    marginBottom: 8,
  },
  caseTagText: { fontSize: 13, flex: 1, textAlign: "right" },

  sectionHeader: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  label: {
    fontSize: 11, fontWeight: "600",
    textTransform: "uppercase", letterSpacing: 0.5,
    marginBottom: 0, marginTop: 4, textAlign: "right",
  },
  miniPreviewBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
  },
  miniPreviewText: { fontSize: 12, fontWeight: "600" },

  pagesRow: { gap: 10, marginBottom: 8 },
  pageWrap: { alignItems: "center", gap: 4 },
  pageThumb: { width: 72, height: 95, borderRadius: 8, borderWidth: 1 },
  pageNum: { fontSize: 10 },

  toggleRow: {
    flexDirection: "row-reverse",
    borderRadius: 10, borderWidth: 1,
    padding: 3, marginBottom: 8,
  },
  toggleOption: {
    flex: 1, flexDirection: "row-reverse",
    alignItems: "center", justifyContent: "center",
    gap: 6, paddingVertical: 10, borderRadius: 8,
  },
  toggleText: { fontSize: 13, fontWeight: "600" },

  selectBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 10, borderWidth: 1,
    padding: 14, marginBottom: 4,
  },
  selectBtnText: { fontSize: 14 },
  categoryList: { borderRadius: 10, borderWidth: 1, marginBottom: 8, overflow: "hidden" },
  categoryItem: {
    flexDirection: "row-reverse", alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1,
  },
  categoryText: { fontSize: 14 },

  inputWrap: { borderRadius: 10, borderWidth: 1, padding: 14, marginBottom: 8 },
  titleInput: { fontSize: 15, minHeight: 36 },

  ocrHeader: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginBottom: 6 },
  ocrHint: { fontSize: 11 },
  ocrWrap: { borderRadius: 10, borderWidth: 1, padding: 14, marginBottom: 8 },
  ocrInput: { fontSize: 13, lineHeight: 21, minHeight: 100 },

  progressCard: { borderRadius: 12, borderWidth: 1, padding: 16, gap: 12, marginBottom: 8 },
  progressRow: { flexDirection: "row-reverse", alignItems: "center", gap: 10 },
  progressText: { fontSize: 13, fontWeight: "500" },
  progressTrack: { height: 4, borderRadius: 2, overflow: "hidden" },
  progressFill: { height: 4, borderRadius: 2 },

  successCard: { borderRadius: 12, borderWidth: 1, padding: 16, gap: 14, marginBottom: 8 },
  successHeader: { flexDirection: "row-reverse", alignItems: "center", gap: 10 },
  successTitle: { fontSize: 15, fontWeight: "700" },

  qrContainer: {
    borderRadius: 12, borderWidth: 1,
    padding: 16, alignItems: "center", gap: 8,
  },
  qrLabel: { fontSize: 12, fontWeight: "700", textAlign: "center" },
  qrWrapper: {
    padding: 12, borderRadius: 8,
    backgroundColor: "#fff",
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  qrNote: { fontSize: 11, textAlign: "center", lineHeight: 16 },

  securityBox: { borderRadius: 8, borderWidth: 1, padding: 14, gap: 6 },
  securityLabel: {
    fontSize: 10, fontWeight: "600",
    textTransform: "uppercase", letterSpacing: 1, textAlign: "right",
  },
  securityId: {
    fontSize: 15, fontWeight: "800", letterSpacing: 2,
    textAlign: "center", fontVariant: ["tabular-nums"],
  },
  copyHint: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  copyHintText: { fontSize: 11 },

  doneBtn: { borderRadius: 10, borderWidth: 1, paddingVertical: 12, alignItems: "center" },
  doneBtnText: { fontSize: 14, fontWeight: "600" },

  previewFullBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12, borderWidth: 1,
    height: 46, marginTop: 4,
  },
  previewFullBtnText: { fontSize: 14, fontWeight: "600" },

  uploadBtn: {
    flexDirection: "row-reverse",
    alignItems: "center", justifyContent: "center",
    borderRadius: 12, height: 54, gap: 10, marginTop: 4,
  },
  uploadBtnText: { fontSize: 16, fontWeight: "700" },
});
