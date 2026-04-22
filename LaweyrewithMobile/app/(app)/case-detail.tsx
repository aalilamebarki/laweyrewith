import React, { useState, useCallback } from "react";
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  Platform, ActivityIndicator, Modal, TextInput, Alert,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import { apiRequest, getToken, getServerUrl } from "@/lib/api";
import { useColors } from "@/hooks/useColors";
import { fonts } from "@/constants/colors";
import Header from "@/components/ui/Header";

interface CaseDetail {
  id: string;
  title: string;
  case_number?: string;
  status: string;
  case_type?: string;
  court?: string;
  client_name?: string;
  description?: string;
  created_at?: string;
  updated_at?: string;
}

interface CaseDocument {
  id: string;
  title: string;
  doc_type: string;
  file_path: string;
  created_at: string;
}

const STATUS_MAP: Record<string, { label: string; color: string }> = {
  active:    { label: "نشط",    color: "#00c853" },
  closed:    { label: "مغلق",   color: "#666666" },
  suspended: { label: "موقوف",  color: "#ffab00" },
  pending:   { label: "معلق",   color: "#448aff" },
};

function InfoItem({ icon, label, value }: { icon: string; label: string; value?: string | null }) {
  const c = useColors();
  if (!value) return null;
  return (
    <View style={[styles.infoItem, { borderBottomColor: c.border }]}>
      <View style={styles.infoRight}>
        <Ionicons name={icon as any} size={14} color={c.textMuted} />
        <Text style={[styles.infoLabel, { color: c.textMuted, fontFamily: fonts.medium }]}>{label}</Text>
      </View>
      <Text style={[styles.infoValue, { color: c.textPrimary, fontFamily: fonts.regular }]}>{value}</Text>
    </View>
  );
}

function MahakimImportModal({
  visible, onClose, caseId, caseNumber, court, onSuccess,
}: {
  visible: boolean;
  onClose: () => void;
  caseId: string;
  caseNumber?: string;
  court?: string;
  onSuccess: (data: any) => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [inputCaseNumber, setInputCaseNumber] = useState(caseNumber || "");
  const [inputCourt, setInputCourt] = useState(court || "");
  const [inputPrimaryCourt, setInputPrimaryCourt] = useState("");
  const [previewData, setPreviewData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");

  const handlePreview = useCallback(async () => {
    if (!inputCaseNumber.trim() || !inputCourt.trim()) {
      setError("يرجى إدخال رقم الملف واسم المحكمة");
      return;
    }
    setError("");
    setPreviewData(null);
    setLoading(true);
    try {
      const [token, serverUrl] = await Promise.all([getToken(), getServerUrl()]);
      if (!serverUrl) throw new Error("لم يتم إعداد عنوان الخادم");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`${serverUrl}/api/mobile/mahakim/preview`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          case_number: inputCaseNumber.trim(),
          court: inputCourt.trim(),
          primary_court: inputPrimaryCourt.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "خطأ في المعاينة");
      setPreviewData(data);
      if (!data.found) setError(data.message || "لم يتم العثور على الملف");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [inputCaseNumber, inputCourt, inputPrimaryCourt]);

  const handleImport = useCallback(async () => {
    setImporting(true);
    try {
      const [token, serverUrl] = await Promise.all([getToken(), getServerUrl()]);
      if (!serverUrl) throw new Error("لم يتم إعداد عنوان الخادم");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`${serverUrl}/api/mobile/mahakim/import`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          case_number: inputCaseNumber.trim(),
          court: inputCourt.trim(),
          primary_court: inputPrimaryCourt.trim() || undefined,
          case_id: caseId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "خطأ في الاستيراد");
      if (data.imported) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        onSuccess(data);
        onClose();
      } else {
        setError(data.message || "لم يتم الاستيراد");
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  }, [inputCaseNumber, inputCourt, inputPrimaryCourt, caseId, onSuccess, onClose]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={[styles.importSheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + 20 }]}>
          <View style={[styles.modalHandle, { backgroundColor: c.border }]} />

          <View style={[styles.importHeader, { borderBottomColor: c.border }]}>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={22} color={c.textSecondary} />
            </TouchableOpacity>
            <Text style={[styles.importTitle, { color: c.textPrimary, fontFamily: fonts.bold }]}>
              استيراد من بوابة محاكم
            </Text>
            <View style={{ width: 22 }} />
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 12 }}>
            <View style={[styles.importField, { backgroundColor: c.background, borderColor: c.border }]}>
              <Text style={[styles.importFieldLabel, { color: c.textMuted, fontFamily: fonts.bold }]}>
                رقم الملف *
              </Text>
              <TextInput
                style={[styles.importInput, { color: c.textPrimary, fontFamily: fonts.regular }]}
                value={inputCaseNumber}
                onChangeText={setInputCaseNumber}
                placeholder="مثال: 123/1101/2024"
                placeholderTextColor={c.textMuted}
                textAlign="right"
                autoCorrect={false}
              />
              <Text style={[styles.importHint, { color: c.textMuted, fontFamily: fonts.regular }]}>
                الصيغة: رقم/رمز/سنة
              </Text>
            </View>

            <View style={[styles.importField, { backgroundColor: c.background, borderColor: c.border }]}>
              <Text style={[styles.importFieldLabel, { color: c.textMuted, fontFamily: fonts.bold }]}>
                محكمة الاستئناف *
              </Text>
              <TextInput
                style={[styles.importInput, { color: c.textPrimary, fontFamily: fonts.regular }]}
                value={inputCourt}
                onChangeText={setInputCourt}
                placeholder="مثال: محكمة الاستئناف بالرباط"
                placeholderTextColor={c.textMuted}
                textAlign="right"
              />
            </View>

            <View style={[styles.importField, { backgroundColor: c.background, borderColor: c.border }]}>
              <Text style={[styles.importFieldLabel, { color: c.textMuted, fontFamily: fonts.bold }]}>
                المحكمة الابتدائية (اختياري)
              </Text>
              <TextInput
                style={[styles.importInput, { color: c.textPrimary, fontFamily: fonts.regular }]}
                value={inputPrimaryCourt}
                onChangeText={setInputPrimaryCourt}
                placeholder="مثال: المحكمة الابتدائية بالرباط"
                placeholderTextColor={c.textMuted}
                textAlign="right"
              />
            </View>

            {error ? (
              <View style={[styles.errorBox, { backgroundColor: "rgba(239,68,68,0.08)", borderColor: "rgba(239,68,68,0.2)" }]}>
                <Ionicons name="alert-circle-outline" size={16} color="#ef4444" />
                <Text style={[styles.errorText, { color: "#ef4444", fontFamily: fonts.regular }]}>{error}</Text>
              </View>
            ) : null}

            {previewData?.found && (
              <View style={[styles.previewCard, { backgroundColor: c.background, borderColor: c.border }]}>
                <Text style={[styles.previewCardTitle, { color: c.textPrimary, fontFamily: fonts.bold }]}>
                  ✓ تم العثور على الملف
                </Text>
                {previewData.case_type && (
                  <Text style={[{ fontSize: 12, color: c.textSecondary, textAlign: "right", fontFamily: fonts.regular }]}>
                    النوع: {previewData.case_type}
                  </Text>
                )}
                {previewData.status && (
                  <Text style={[{ fontSize: 12, color: c.textSecondary, textAlign: "right", fontFamily: fonts.regular }]}>
                    الحالة: {previewData.status}
                  </Text>
                )}
                {previewData.next_session_date && (
                  <Text style={[{ fontSize: 12, color: "#00c853", textAlign: "right", fontFamily: fonts.medium }]}>
                    أقرب جلسة: {previewData.next_session_date}
                  </Text>
                )}
                {previewData.plaintiff && (
                  <Text style={[{ fontSize: 12, color: c.textSecondary, textAlign: "right", fontFamily: fonts.regular }]}>
                    المدعي: {previewData.plaintiff}
                  </Text>
                )}
                {previewData.defendant && (
                  <Text style={[{ fontSize: 12, color: c.textSecondary, textAlign: "right", fontFamily: fonts.regular }]}>
                    المدعى عليه: {previewData.defendant}
                  </Text>
                )}
                <Text style={[{ fontSize: 11, color: c.textMuted, textAlign: "right", fontFamily: fonts.regular }]}>
                  {previewData.parties_count} طرف • {previewData.decisions_count} إجراء
                </Text>
              </View>
            )}

            <TouchableOpacity
              style={[styles.previewBtn, { backgroundColor: c.surface, borderColor: c.border }, loading && { opacity: 0.6 }]}
              onPress={handlePreview}
              disabled={loading || importing}
            >
              {loading
                ? <ActivityIndicator size="small" color={c.textSecondary} />
                : <Ionicons name="search-outline" size={18} color={c.textSecondary} />
              }
              <Text style={[{ fontSize: 14, fontFamily: fonts.semiBold, color: c.textPrimary }]}>
                معاينة من البوابة
              </Text>
            </TouchableOpacity>

            {previewData?.found && (
              <TouchableOpacity
                style={[styles.importBtn, { backgroundColor: c.white }, importing && { opacity: 0.6 }]}
                onPress={handleImport}
                disabled={importing}
              >
                {importing
                  ? <ActivityIndicator size="small" color={c.black} />
                  : <Ionicons name="cloud-download-outline" size={18} color={c.black} />
                }
                <Text style={[{ fontSize: 14, fontFamily: fonts.bold, color: c.black }]}>
                  استيراد وتحديث الملف
                </Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export default function CaseDetailScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const qc = useQueryClient();
  const [showImport, setShowImport] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["/api/mobile/cases", id],
    queryFn: () => apiRequest<{ case: CaseDetail }>(`/api/mobile/cases/${id}`),
    select: (d) => d.case,
  });

  const { data: documents, isLoading: docsLoading } = useQuery({
    queryKey: ["/api/mobile/cases", id, "documents"],
    queryFn: () => apiRequest<{ documents: CaseDocument[] }>(`/api/mobile/cases/${id}/documents`),
    select: (d) => d.documents,
    enabled: !!id,
  });

  const status = STATUS_MAP[data?.status ?? ""] ?? { label: data?.status ?? "", color: "#888" };

  const formatDate = (iso?: string) => {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleDateString("ar-MA", { year: "numeric", month: "long", day: "numeric" });
    } catch { return ""; }
  };

  const handleDelete = useCallback(() => {
    Alert.alert(
      "حذف الملف",
      `هل أنت متأكد من حذف "${data?.title || "هذا الملف"}"؟ لا يمكن التراجع عن هذا الإجراء.`,
      [
        { text: "إلغاء", style: "cancel" },
        {
          text: "حذف",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            try {
              await apiRequest(`/api/mobile/cases/${id}`, { method: "DELETE" });
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              qc.invalidateQueries({ queryKey: ["/api/mobile/cases"] });
              qc.removeQueries({ queryKey: ["/api/mobile/cases", id] });
              router.back();
            } catch (err: any) {
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
              Alert.alert("خطأ", err?.message || "تعذّر حذف الملف");
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );
  }, [id, data?.title, qc]);

  const performRestore = useCallback(async () => {
    setRestoring(true);
    try {
      const result = await apiRequest<{
        restored: number;
        requested: number;
        notFoundIds: string[];
        unchangedIds: string[];
      }>("/api/mobile/cases/bulk-unarchive", {
        method: "POST",
        body: JSON.stringify({ ids: [id] }),
      });
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      await qc.invalidateQueries({ queryKey: ["/api/mobile/cases"] });
      await qc.invalidateQueries({ queryKey: ["/api/mobile/cases", id] });
      const skipped = result?.notFoundIds?.length ?? 0;
      const unchanged = result?.unchangedIds?.length ?? 0;
      const parts: string[] = [`تمت استعادة ${result.restored} ملف.`];
      if (unchanged > 0) parts.push(`${unchanged} ملف لم يكن مؤرشفاً.`);
      if (skipped > 0) parts.push(`${skipped} ملف غير موجود أو غير مملوك.`);
      Alert.alert("نتيجة الاستعادة", parts.join(" "));
    } catch (e: any) {
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      Alert.alert("خطأ", e?.message || "تعذّر استعادة الملفات");
    } finally {
      setRestoring(false);
    }
  }, [id, qc]);

  const performArchive = useCallback(async () => {
    setArchiving(true);
    try {
      const result = await apiRequest<{
        archived: number;
        requested: number;
        notFoundIds: string[];
        unchangedIds: string[];
      }>("/api/mobile/cases/bulk-archive", {
        method: "POST",
        body: JSON.stringify({ ids: [id] }),
      });
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      await qc.invalidateQueries({ queryKey: ["/api/mobile/cases"] });
      await qc.invalidateQueries({ queryKey: ["/api/mobile/cases", id] });
      const skipped = result?.notFoundIds?.length ?? 0;
      const unchanged = result?.unchangedIds?.length ?? 0;
      const parts: string[] = [`تمت أرشفة ${result.archived} ملف.`];
      if (unchanged > 0) parts.push(`${unchanged} ملف كان مؤرشفاً مسبقاً.`);
      if (skipped > 0) parts.push(`${skipped} ملف غير موجود أو غير مملوك.`);
      Alert.alert("نتيجة الأرشفة", parts.join(" "));
    } catch (e: any) {
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      Alert.alert("خطأ", e?.message || "تعذّر أرشفة الملفات");
    } finally {
      setArchiving(false);
    }
  }, [id, qc]);

  const handleArchive = useCallback(() => {
    Alert.alert(
      "أرشفة الملفات",
      "هل أنت متأكد من أرشفة 1 ملف؟ ستُنقل إلى حالة «مغلق» ويمكن إعادتها لاحقًا.",
      [
        { text: "إلغاء", style: "cancel" },
        { text: "أرشفة", onPress: () => { void performArchive(); } },
      ],
    );
  }, [performArchive]);

  const handleRestore = useCallback(() => {
    Alert.alert(
      "استعادة الملفات",
      "هل تريد استعادة 1 ملف إلى الحالة النشطة؟",
      [
        { text: "إلغاء", style: "cancel" },
        { text: "استعادة", onPress: () => { void performRestore(); } },
      ],
    );
  }, [performRestore]);

  const handleImportSuccess = useCallback((importData: any) => {
    qc.invalidateQueries({ queryKey: ["/api/mobile/cases", id] });
    Alert.alert("تم الاستيراد", `تم تحديث الملف بنجاح${importData.next_session_date ? `\nأقرب جلسة: ${importData.next_session_date}` : ""}`);
  }, [id, qc]);

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <Header title={title || "تفاصيل الملف"} showBack />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.white} />
        </View>
      ) : isError ? (
        <View style={styles.center}>
          <Ionicons name="cloud-offline-outline" size={48} color={c.textMuted} />
          <Text style={[styles.emptyText, { color: c.textPrimary, fontFamily: fonts.bold }]}>تعذّر التحميل</Text>
          <TouchableOpacity style={[styles.retryBtn, { backgroundColor: c.white }]} onPress={() => refetch()}>
            <Text style={[styles.retryText, { fontFamily: fonts.bold }]}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 30 }]}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.titleCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={[styles.statusBar, { backgroundColor: status.color }]} />
            <View style={styles.titleContent}>
              <View style={styles.titleTopRow}>
                <Text style={[styles.caseTitle, { color: c.textPrimary, fontFamily: fonts.bold }]}>
                  {data?.title}
                </Text>
                <View style={[styles.statusBadge, { backgroundColor: status.color + "18" }]}>
                  <View style={[styles.statusDot, { backgroundColor: status.color }]} />
                  <Text style={[styles.statusText, { color: status.color, fontFamily: fonts.bold }]}>
                    {status.label}
                  </Text>
                </View>
              </View>
              {data?.case_number && (
                <Text style={[styles.caseNumber, { color: c.textMuted, fontFamily: fonts.regular }]}>
                  رقم الملف: {data.case_number}
                </Text>
              )}
            </View>
          </View>

          <View style={[styles.section, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text style={[styles.sectionTitle, { color: c.textMuted, fontFamily: fonts.bold }]}>
              معلومات الملف
            </Text>
            <InfoItem icon="business-outline" label="المحكمة" value={data?.court} />
            <InfoItem icon="folder-outline" label="نوع القضية" value={data?.case_type} />
            <InfoItem icon="person-outline" label="الموكل" value={data?.client_name} />
            <InfoItem icon="calendar-outline" label="تاريخ الإنشاء" value={formatDate(data?.created_at)} />
            <InfoItem icon="time-outline" label="آخر تحديث" value={formatDate(data?.updated_at)} />
          </View>

          {data?.description && (
            <View style={[styles.descCard, { backgroundColor: c.surface, borderColor: c.border }]}>
              <Text style={[styles.sectionTitle, { color: c.textMuted, fontFamily: fonts.bold }]}>
                ملاحظات
              </Text>
              <Text style={[styles.descText, { color: c.textSecondary, fontFamily: fonts.regular }]}>
                {data.description}
              </Text>
            </View>
          )}

          <View style={styles.actions}>
            {data?.status === "closed" && (
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: "rgba(0,200,83,0.10)", borderColor: "rgba(0,200,83,0.35)" }, restoring && { opacity: 0.6 }]}
                onPress={handleRestore}
                disabled={restoring}
                activeOpacity={0.7}
                accessibilityLabel="استعادة الملف"
              >
                <View style={[styles.actionIcon, { backgroundColor: "rgba(0,200,83,0.18)" }]}>
                  {restoring
                    ? <ActivityIndicator size="small" color="#00c853" />
                    : <Ionicons name="refresh-outline" size={18} color="#00c853" />
                  }
                </View>
                <Text style={[styles.actionText, { color: "#00c853", fontFamily: fonts.bold }]}>
                  استعادة
                </Text>
                <Ionicons name="chevron-back" size={14} color="#00c853" />
              </TouchableOpacity>
            )}

            {data?.status && data.status !== "closed" && (
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: c.surface, borderColor: c.border }, archiving && { opacity: 0.6 }]}
                onPress={handleArchive}
                disabled={archiving}
                activeOpacity={0.7}
                accessibilityLabel="أرشفة الملف"
              >
                <View style={[styles.actionIcon, { backgroundColor: "rgba(255,171,0,0.15)" }]}>
                  {archiving
                    ? <ActivityIndicator size="small" color="#ffab00" />
                    : <Ionicons name="archive-outline" size={18} color="#ffab00" />
                  }
                </View>
                <Text style={[styles.actionText, { color: c.textPrimary, fontFamily: fonts.semiBold }]}>
                  أرشفة
                </Text>
                <Ionicons name="chevron-back" size={14} color={c.textMuted} />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: c.surface, borderColor: c.border }]}
              onPress={() => router.push({ pathname: "/(app)/edit-case", params: { id } })}
              activeOpacity={0.7}
            >
              <View style={[styles.actionIcon, { backgroundColor: c.primaryMuted }]}>
                <Ionicons name="create-outline" size={18} color={c.textPrimary} />
              </View>
              <Text style={[styles.actionText, { color: c.textPrimary, fontFamily: fonts.semiBold }]}>
                تعديل الملف
              </Text>
              <Ionicons name="chevron-back" size={14} color={c.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: c.surface, borderColor: c.border }]}
              onPress={() => router.push({
                pathname: "/(app)/scanner",
                params: { case_id: id, case_title: data?.title, case_number: data?.case_number },
              })}
              activeOpacity={0.7}
            >
              <View style={[styles.actionIcon, { backgroundColor: c.primaryMuted }]}>
                <Ionicons name="scan-outline" size={18} color={c.textPrimary} />
              </View>
              <Text style={[styles.actionText, { color: c.textPrimary, fontFamily: fonts.semiBold }]}>
                مسح مستند
              </Text>
              <Ionicons name="chevron-back" size={14} color={c.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: c.surface, borderColor: c.border }]}
              onPress={() => setShowImport(true)}
              activeOpacity={0.7}
            >
              <View style={[styles.actionIcon, { backgroundColor: "rgba(59,130,246,0.12)" }]}>
                <Ionicons name="cloud-download-outline" size={18} color="#3b82f6" />
              </View>
              <Text style={[styles.actionText, { color: c.textPrimary, fontFamily: fonts.semiBold }]}>
                استيراد من بوابة المحكمة
              </Text>
              <Ionicons name="chevron-back" size={14} color={c.textMuted} />
            </TouchableOpacity>

            {data?.client_name && (
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: c.surface, borderColor: c.border }]}
                onPress={() => router.push("/(app)/clients")}
                activeOpacity={0.7}
              >
                <View style={[styles.actionIcon, { backgroundColor: c.primaryMuted }]}>
                  <Ionicons name="person-outline" size={18} color={c.textPrimary} />
                </View>
                <Text style={[styles.actionText, { color: c.textPrimary, fontFamily: fonts.semiBold }]}>
                  ملف الموكل
                </Text>
                <Ionicons name="chevron-back" size={14} color={c.textMuted} />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: c.surface, borderColor: "rgba(239,68,68,0.25)" }, deleting && { opacity: 0.6 }]}
              onPress={handleDelete}
              disabled={deleting}
              activeOpacity={0.7}
            >
              <View style={[styles.actionIcon, { backgroundColor: "rgba(239,68,68,0.12)" }]}>
                {deleting
                  ? <ActivityIndicator size="small" color="#ef4444" />
                  : <Ionicons name="trash-outline" size={18} color="#ef4444" />
                }
              </View>
              <Text style={[styles.actionText, { color: "#ef4444", fontFamily: fonts.semiBold }]}>
                حذف الملف
              </Text>
              <Ionicons name="chevron-back" size={14} color={c.textMuted} />
            </TouchableOpacity>
          </View>

          {documents && documents.length > 0 && (
            <View style={[styles.docsSection, { backgroundColor: c.surface, borderColor: c.border }]}>
              <Text style={[styles.sectionTitle, { color: c.textMuted, fontFamily: fonts.bold }]}>
                الوثائق المرفوعة ({documents.length})
              </Text>
              {documents.map(doc => (
                <View key={doc.id} style={[styles.docItem, { borderBottomColor: c.border }]}>
                  <View style={[styles.docIcon, { backgroundColor: c.surfaceElevated }]}>
                    <Ionicons
                      name={doc.doc_type === "mobile_scan" ? "scan-outline" : "document-outline"}
                      size={14}
                      color={c.textSecondary}
                    />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.docTitle, { color: c.textPrimary, fontFamily: fonts.medium }]} numberOfLines={1}>
                      {doc.title}
                    </Text>
                    <Text style={[styles.docDate, { color: c.textMuted, fontFamily: fonts.regular }]}>
                      {formatDate(doc.created_at)}
                    </Text>
                  </View>
                  <View style={[styles.docTypeBadge, { backgroundColor: c.border }]}>
                    <Text style={[{ fontSize: 9, color: c.textMuted, fontFamily: fonts.medium }]}>
                      {doc.doc_type === "mobile_scan" ? "مسح" : "وثيقة"}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          {docsLoading && (
            <View style={{ alignItems: "center", paddingVertical: 12 }}>
              <ActivityIndicator size="small" color={c.textMuted} />
            </View>
          )}
        </ScrollView>
      )}

      <MahakimImportModal
        visible={showImport}
        onClose={() => setShowImport(false)}
        caseId={id}
        caseNumber={data?.case_number}
        court={data?.court}
        onSuccess={handleImportSuccess}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14 },
  emptyText: { fontSize: 16 },
  retryBtn: { paddingHorizontal: 24, paddingVertical: 10, borderRadius: 12 },
  retryText: { color: "#000", fontSize: 14 },
  scroll: { padding: 16, gap: 12 },
  titleCard: {
    borderRadius: 16, borderWidth: 1,
    overflow: "hidden",
    flexDirection: "row-reverse",
  },
  statusBar: { width: 4 },
  titleContent: { flex: 1, padding: 16, gap: 8 },
  titleTopRow: {
    flexDirection: "row-reverse",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  caseTitle: { fontSize: 17, flex: 1, textAlign: "right", lineHeight: 26 },
  caseNumber: { fontSize: 13, textAlign: "right" },
  statusBadge: {
    flexDirection: "row-reverse", alignItems: "center", gap: 5,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20,
  },
  statusDot: { width: 5, height: 5, borderRadius: 3 },
  statusText: { fontSize: 11 },
  section: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  sectionTitle: {
    fontSize: 10, textTransform: "uppercase", letterSpacing: 1,
    textAlign: "right", padding: 14, paddingBottom: 8,
  },
  infoItem: {
    flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center",
    paddingHorizontal: 14, paddingVertical: 13, borderBottomWidth: 1,
  },
  infoRight: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  infoLabel: { fontSize: 13 },
  infoValue: { fontSize: 14, textAlign: "left", maxWidth: "55%" },
  descCard: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 8 },
  descText: { fontSize: 14, lineHeight: 22, textAlign: "right" },
  actions: { gap: 8 },
  actionBtn: {
    flexDirection: "row-reverse", alignItems: "center", gap: 12,
    padding: 14, borderRadius: 16, borderWidth: 1,
  },
  actionIcon: { width: 38, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  actionText: { flex: 1, fontSize: 14, textAlign: "right" },
  docsSection: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  docItem: {
    flexDirection: "row-reverse", alignItems: "center", gap: 10,
    paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1,
  },
  docIcon: { width: 32, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  docTitle: { fontSize: 13, textAlign: "right" },
  docDate: { fontSize: 11 },
  docTypeBadge: { paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6 },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  importSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: "90%", paddingTop: 8 },
  modalHandle: { width: 36, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 8 },
  importHeader: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1,
  },
  importTitle: { fontSize: 16 },
  importField: { borderRadius: 12, borderWidth: 1, padding: 12, gap: 4 },
  importFieldLabel: { fontSize: 10, textTransform: "uppercase", letterSpacing: 0.8 },
  importInput: { fontSize: 14, paddingVertical: 4 },
  importHint: { fontSize: 10 },
  errorBox: {
    flexDirection: "row-reverse", alignItems: "center", gap: 8,
    padding: 10, borderRadius: 10, borderWidth: 1,
  },
  errorText: { fontSize: 13, flex: 1, textAlign: "right" },
  previewCard: {
    borderRadius: 12, borderWidth: 1, padding: 14, gap: 6,
  },
  previewCardTitle: { fontSize: 14, textAlign: "right" },
  previewBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 8, padding: 14, borderRadius: 14, borderWidth: 1,
  },
  importBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 8, padding: 14, borderRadius: 14,
  },
});
