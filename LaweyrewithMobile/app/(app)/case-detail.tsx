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
import Header from "@/components/ui/Header";

interface CaseDetail {
  id: string;
  title: string;
  case_number?: string;
  status: string;
  case_type?: string;
  court?: string;
  client_name?: string;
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
        <Ionicons name={icon as any} size={15} color={c.textMuted} />
        <Text style={[styles.infoLabel, { color: c.textMuted }]}>{label}</Text>
      </View>
      <Text style={[styles.infoValue, { color: c.textPrimary }]}>{value}</Text>
    </View>
  );
}

export default function CaseDetailScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["/api/mobile/cases", id],
    queryFn: () => apiRequest<{ cases: CaseDetail[] }>(`/api/mobile/cases?search=`),
    select: (d) => d.cases.find((c: any) => c.id === id),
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
          <Text style={[styles.emptyText, { color: c.textPrimary }]}>تعذّر التحميل</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={() => refetch()}>
            <Text style={styles.retryText}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 30 }]}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.titleCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={styles.titleRow}>
              <View style={[styles.statusDot, { backgroundColor: status.color }]} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.caseTitle, { color: c.textPrimary }]}>{data?.title}</Text>
                {data?.case_number && (
                  <Text style={[styles.caseNumber, { color: c.textMuted }]}>{data.case_number}</Text>
                )}
              </View>
              <View style={[styles.statusBadge, { backgroundColor: status.color + "14" }]}>
                <Text style={[styles.statusText, { color: status.color }]}>{status.label}</Text>
              </View>
            </View>
          </View>

          <View style={[styles.section, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text style={[styles.sectionTitle, { color: c.textMuted }]}>معلومات الملف</Text>
            <InfoItem icon="business-outline" label="المحكمة" value={data?.court} />
            <InfoItem icon="folder-outline" label="نوع القضية" value={data?.case_type} />
            <InfoItem icon="person-outline" label="الموكل" value={data?.client_name} />
            <InfoItem icon="calendar-outline" label="تاريخ الإنشاء" value={formatDate(data?.created_at)} />
            <InfoItem icon="time-outline" label="آخر تحديث" value={formatDate(data?.updated_at)} />
          </View>

          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: c.surface, borderColor: c.border }]}
              onPress={() => router.push({ pathname: "/(app)/scanner", params: { case_id: id, case_title: data?.title } })}
              activeOpacity={0.7}
            >
              <View style={[styles.actionIcon, { backgroundColor: c.primaryMuted }]}>
                <Ionicons name="scan-outline" size={18} color={c.textPrimary} />
              </View>
              <Text style={[styles.actionText, { color: c.textPrimary }]}>مسح مستند</Text>
              <Ionicons name="chevron-back" size={14} color={c.textMuted} />
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  emptyText: { fontSize: 16, fontWeight: "600" },
  retryBtn: { paddingHorizontal: 24, paddingVertical: 10, borderRadius: 10, backgroundColor: "#fff" },
  retryText: { color: "#000", fontWeight: "600" },
  scroll: { padding: 16, gap: 12 },
  titleCard: { borderRadius: 16, borderWidth: 1, padding: 16 },
  titleRow: { flexDirection: "row-reverse", alignItems: "flex-start", gap: 12 },
  statusDot: { width: 4, height: 36, borderRadius: 2, marginTop: 2 },
  caseTitle: { fontSize: 18, fontWeight: "800", textAlign: "right", lineHeight: 26 },
  caseNumber: { fontSize: 13, textAlign: "right", marginTop: 4, fontWeight: "500" },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20 },
  statusText: { fontSize: 11, fontWeight: "700" },
  section: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  sectionTitle: { fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1, padding: 14, paddingBottom: 4 },
  infoItem: {
    flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center",
    paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1,
  },
  infoRight: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  infoLabel: { fontSize: 13 },
  infoValue: { fontSize: 14, fontWeight: "600", textAlign: "left", maxWidth: "55%" },
  actions: { gap: 8 },
  actionBtn: {
    flexDirection: "row-reverse", alignItems: "center", gap: 12,
    padding: 14, borderRadius: 16, borderWidth: 1,
  },
  actionIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  actionText: { flex: 1, fontSize: 14, fontWeight: "600", textAlign: "right" },
});
