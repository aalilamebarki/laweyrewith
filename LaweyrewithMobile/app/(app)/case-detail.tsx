import React from "react";
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  Platform, ActivityIndicator,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { apiRequest } from "@/lib/api";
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

export default function CaseDetailScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["/api/mobile/cases", id],
    queryFn: () => apiRequest<{ case: CaseDetail }>(`/api/mobile/cases/${id}`).catch(() =>
      apiRequest<{ cases: CaseDetail[] }>(`/api/mobile/cases?search=`).then(d => ({
        case: d.cases.find((c: any) => c.id === id) as CaseDetail,
      }))
    ),
    select: (d) => d.case,
  });

  const status = STATUS_MAP[data?.status ?? ""] ?? { label: data?.status ?? "", color: "#888" };

  const formatDate = (iso?: string) => {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleDateString("ar-MA", { year: "numeric", month: "long", day: "numeric" });
    } catch { return ""; }
  };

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
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: c.surface, borderColor: c.border }]}
              onPress={() => router.push({
                pathname: "/(app)/scanner",
                params: { case_id: id, case_title: data?.title },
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
          </View>
        </ScrollView>
      )}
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
});
