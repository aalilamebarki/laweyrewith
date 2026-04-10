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
import { generateDocumentId, buildSecurePdfHtml } from "@/lib/scanUtils";
import { getOfficeName } from "@/lib/officeStore";

type UploadStep = "idle" | "pdf" | "ocr" | "upload" | "done" | "error";
type UploadDest = "documents" | "vault";

const VAULT_CATEGORIES = [
  "عام", "عقود", "مستندات رسمية", "مراسلات",
  "أحكام وقرارات", "إثبات الهوية", "وثائق مالية", "تقارير خبرة",
];

const STEP_LABELS: Record<UploadStep, string> = {
  idle:   "",
  pdf:    "إنشاء PDF مع شريط الأمان...",
  ocr:    "استخراج النص بالذكاء الاصطناعي...",
  upload: "رفع المستند إلى الخادم...",
  done:   "تم بنجاح!",
  error:  "حدث خطأ",
};

const STEP_PROGRESS: Record<UploadStep, number> = {
  idle: 0, pdf: 25, ocr: 55, upload: 80, done: 100, error: 0,
};

export default function ReviewScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ case_id?: string; case_title?: string; pages?: string }>();
  const pages: string[] = params.pages ? JSON.parse(params.pages) : [];

  const [docTitle, setDocTitle] = useState(`مسح ضوئي — ${new Date().toLocaleDateString("ar-MA")}`);
  const [ocrText, setOcrText] = useState("");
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
      const pdfUri = await buildPdf();

      setStep("ocr");
      let text = ocrText;
      if (!text && pages.length > 0) {
        text = await runOcr(pages[0]);
        if (text) setOcrText(text);
      }

      setStep("upload");
      const docId = documentId.current;

      if (uploadDest === "vault") {
        const result = await multipartPost(
          `/api/cases/${params.case_id}/vault`,
          {
            title: docTitle,
            category: vaultCategory,
            ocr_text: text || "",
            client_security_id: docId,
            office_name: officeName,
          },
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
  }, [pages, docTitle, ocrText, params.case_id, buildPdf, runOcr, uploadDest, vaultCategory, officeName, multipartPost]);

  const displaySecId = securityId || documentId.current;

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: topPad + 8, backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-forward" size={20} color={c.textSecondary} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: c.textPrimary }]}>مراجعة المستند</Text>
          <Text style={[styles.headerSub, { color: c.textMuted }]}>{pages.length} صفحة • {officeName}</Text>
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
                <Text style={[styles.previewBtnText, { color: c.textSecondary }]}>معاينة</Text>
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

        {/* Security bar preview */}
        <View style={[styles.securityPreviewCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.securityPreviewRow}>
            <View style={[styles.securityPreviewQr, { backgroundColor: c.background }]}>
              <QRCode value={documentId.current} size={50} backgroundColor="transparent" color={c.white} />
            </View>
            <View style={styles.securityPreviewInfo}>
              <Text style={[styles.securityPreviewTitle, { color: c.textPrimary }]}>شريط الأمان</Text>
              <Text style={[styles.securityPreviewOffice, { color: c.textSecondary }]}>{officeName}</Text>
              <Text style={[styles.securityPreviewId, { color: c.textMuted }]}>
                {documentId.current.slice(0, 8)}...
              </Text>
            </View>
            <View style={[styles.securityPreviewBadge, { backgroundColor: c.white }]}>
              <Text style={[styles.securityPreviewBadgeText, { color: c.black }]}>مُضمَّن</Text>
            </View>
          </View>
          <Text style={[styles.securityPreviewHint, { color: c.textMuted }]}>
            يُضاف هذا الشريط تلقائياً في أسفل كل صفحة من الـ PDF
          </Text>
        </View>

        {/* Pages */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.label, { color: c.textMuted }]}>الصفحات ({pages.length})</Text>
          <TouchableOpacity onPress={handlePreviewPdf} disabled={previewLoading || pages.length === 0}>
            <Text style={[styles.previewLink, { color: c.primary }]}>معاينة PDF كاملة</Text>
          </TouchableOpacity>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pagesRow}>
          {pages.map((uri, idx) => (
            <View key={idx} style={styles.pageWrap}>
              <Image source={{ uri }} style={[styles.pageThumb, { borderColor: c.border }]} />
              <Text style={[styles.pageNum, { color: c.textMuted }]}>{idx + 1}</Text>
            </View>
          ))}
        </ScrollView>

        {/* Upload destination */}
        <Text style={[styles.label, { color: c.textMuted }]}>وجهة الرفع</Text>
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
                <Text style={[styles.toggleText, { color: active ? c.black : c.textMuted }]}>
                  {dest === "vault" ? "المخزن الرقمي" : "وثائق القضية"}
                </Text>
              </TouchableOpacity>
            );
          })}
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
                    style={[styles.categoryItem, { borderBottomColor: c.border }, cat === vaultCategory && { backgroundColor: c.white + "10" }]}
                    onPress={() => { setVaultCategory(cat); setShowCategories(false); }}
                  >
                    <Text style={[styles.categoryText, { color: cat === vaultCategory ? c.white : c.textSecondary }]}>{cat}</Text>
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

        {/* OCR */}
        <View style={styles.ocrHeader}>
          <Text style={[styles.label, { color: c.textMuted, marginBottom: 0 }]}>النص المستخرج (OCR)</Text>
          <Text style={[styles.ocrHint, { color: c.textMuted }]}>للبحث</Text>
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
            <Text style={[styles.progressSub, { color: c.textMuted }]}>
              شريط الأمان + QR Code مضمَّن تلقائياً في كل صفحة
            </Text>
          </View>
        )}

        {/* Success */}
        {step === "done" && (
          <View style={[styles.successCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={styles.successHeader}>
              <Ionicons name="checkmark-circle" size={22} color="#22c55e" />
              <Text style={[styles.successTitle, { color: c.textPrimary }]}>
                {uploadDest === "vault" ? "تم الحفظ في المخزن الرقمي" : "تم رفع الوثيقة"}
              </Text>
            </View>

            <View style={[styles.qrCard, { backgroundColor: "#fff", borderColor: c.border }]}>
              <Text style={styles.qrTitle}>رمز التحقق من الوثيقة</Text>
              <View style={styles.qrBox}>
                <QRCode value={displaySecId} size={150} backgroundColor="#ffffff" color="#0a0a0a" />
              </View>
              <Text style={styles.qrSub}>امسح هذا الرمز للتحقق من موثوقية الوثيقة على الويب</Text>
            </View>

            <View style={[styles.secIdBox, { backgroundColor: c.background, borderColor: c.border }]}>
              <Text style={[styles.secIdLabel, { color: c.textMuted }]}>الرمز الأمني للوثيقة</Text>
              <Text style={[styles.secIdValue, { color: c.white }]}>{displaySecId}</Text>
              <Text style={[styles.secIdNote, { color: c.textMuted }]}>
                هذا الرمز مطابق لما هو مضمَّن في شريط أمان الـ PDF
              </Text>
            </View>

            {uploadDest === "vault" && (
              <View style={[styles.notifBadge, { backgroundColor: c.surfaceElevated, borderColor: c.border }]}>
                <Ionicons name="notifications-outline" size={14} color={c.textMuted} />
                <Text style={[styles.notifBadgeText, { color: c.textMuted }]}>
                  تم إرسال إشعار للمتصلين بالويب
                </Text>
              </View>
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
                    <Text style={[styles.previewFullBtnText, { color: c.textSecondary }]}>معاينة PDF مع شريط الأمان</Text>
                  </>
                )}
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.uploadBtn, { backgroundColor: isProcessing ? c.surfaceElevated : c.white, opacity: isProcessing ? 0.6 : 1 }]}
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
    flexDirection: "row-reverse", alignItems: "center",
    paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1,
  },
  backBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  headerCenter: { flex: 1, alignItems: "center" },
  headerTitle: { fontSize: 16, fontWeight: "700" },
  headerSub: { fontSize: 11, marginTop: 1 },
  previewBtn: {
    flexDirection: "row-reverse", alignItems: "center", gap: 4,
    borderRadius: 8, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6, minWidth: 60,
  },
  previewBtnText: { fontSize: 11, fontWeight: "600" },

  scroll: { padding: 16, gap: 10 },

  caseTag: {
    flexDirection: "row-reverse", alignItems: "center",
    padding: 10, borderRadius: 8, borderWidth: 1, gap: 8,
  },
  caseTagText: { fontSize: 13, flex: 1, textAlign: "right" },

  securityPreviewCard: {
    borderRadius: 10, borderWidth: 1, padding: 12, gap: 8,
  },
  securityPreviewRow: { flexDirection: "row-reverse", alignItems: "center", gap: 10 },
  securityPreviewQr: {
    width: 58, height: 58, borderRadius: 8, alignItems: "center", justifyContent: "center",
  },
  securityPreviewInfo: { flex: 1 },
  securityPreviewTitle: { fontSize: 12, fontWeight: "700", textAlign: "right" },
  securityPreviewOffice: { fontSize: 11, textAlign: "right", marginTop: 2 },
  securityPreviewId: { fontSize: 9, fontFamily: "Courier New", textAlign: "right", marginTop: 2 },
  securityPreviewBadge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  securityPreviewBadgeText: { fontSize: 10, fontWeight: "800" },
  securityPreviewHint: { fontSize: 10, textAlign: "right" },

  sectionHeader: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  label: {
    fontSize: 10, fontWeight: "700", textTransform: "uppercase",
    letterSpacing: 0.5, textAlign: "right",
  },
  previewLink: { fontSize: 12, fontWeight: "600" },

  pagesRow: { gap: 10, paddingVertical: 8 },
  pageWrap: { alignItems: "center", gap: 4 },
  pageThumb: { width: 72, height: 95, borderRadius: 8, borderWidth: 1 },
  pageNum: { fontSize: 10 },

  toggleRow: {
    flexDirection: "row-reverse", borderRadius: 10, borderWidth: 1, padding: 3,
  },
  toggleOption: {
    flex: 1, flexDirection: "row-reverse", alignItems: "center",
    justifyContent: "center", gap: 6, paddingVertical: 10, borderRadius: 8,
  },
  toggleText: { fontSize: 13, fontWeight: "600" },

  selectBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between",
    borderRadius: 10, borderWidth: 1, padding: 14,
  },
  selectBtnText: { fontSize: 14 },
  categoryList: { borderRadius: 10, borderWidth: 1, overflow: "hidden" },
  categoryItem: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1,
  },
  categoryText: { fontSize: 14 },

  inputWrap: { borderRadius: 10, borderWidth: 1, padding: 14 },
  titleInput: { fontSize: 15, minHeight: 36 },

  ocrHeader: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  ocrHint: { fontSize: 11 },
  ocrWrap: { borderRadius: 10, borderWidth: 1, padding: 14 },
  ocrInput: { fontSize: 13, lineHeight: 21, minHeight: 90 },

  progressCard: { borderRadius: 12, borderWidth: 1, padding: 16, gap: 10 },
  progressRow: { flexDirection: "row-reverse", alignItems: "center", gap: 10 },
  progressText: { fontSize: 13, fontWeight: "600", flex: 1, textAlign: "right" },
  progressTrack: { height: 5, borderRadius: 3, overflow: "hidden" },
  progressFill: { height: 5, borderRadius: 3 },
  progressSub: { fontSize: 10, textAlign: "right" },

  successCard: { borderRadius: 12, borderWidth: 1, padding: 16, gap: 14 },
  successHeader: { flexDirection: "row-reverse", alignItems: "center", gap: 10 },
  successTitle: { fontSize: 15, fontWeight: "700" },

  qrCard: {
    borderRadius: 12, borderWidth: 1, padding: 16, alignItems: "center", gap: 10,
  },
  qrTitle: { fontSize: 13, fontWeight: "700", color: "#111" },
  qrBox: {
    padding: 12, borderRadius: 10, backgroundColor: "#fff",
    shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 }, elevation: 4,
  },
  qrSub: { fontSize: 11, textAlign: "center", color: "#555" },

  secIdBox: { borderRadius: 8, borderWidth: 1, padding: 14, gap: 6 },
  secIdLabel: { fontSize: 10, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1, textAlign: "right" },
  secIdValue: {
    fontSize: 13, fontWeight: "800", letterSpacing: 1.5,
    textAlign: "center", fontVariant: ["tabular-nums"],
  },
  secIdNote: { fontSize: 10, textAlign: "center" },

  notifBadge: {
    flexDirection: "row-reverse", alignItems: "center", gap: 6,
    borderRadius: 8, borderWidth: 1, padding: 10,
  },
  notifBadgeText: { fontSize: 12, flex: 1, textAlign: "right" },

  doneBtn: { borderRadius: 10, borderWidth: 1, paddingVertical: 12, alignItems: "center" },
  doneBtnText: { fontSize: 14, fontWeight: "600" },

  previewFullBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 8, borderRadius: 12, borderWidth: 1, height: 46,
  },
  previewFullBtnText: { fontSize: 14, fontWeight: "600" },

  uploadBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    borderRadius: 12, height: 56, gap: 10,
  },
  uploadBtnText: { fontSize: 16, fontWeight: "700" },
});
