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
import CaseCard from "@/components/CaseCard";

interface Client {
  id: string;
  full_name: string;
  phone?: string;
  email?: string;
  cin?: string;
  address?: string;
}
interface Case {
  id: string;
  title: string;
  case_number?: string;
  status: string;
  case_type?: string;
  court?: string;
  updated_at?: string;
}

function InfoRow({ icon, label, value }: { icon: string; label: string; value?: string }) {
  const c = useColors();
  if (!value) return null;
  return (
    <View style={[styles.infoRow, { borderBottomColor: c.border }]}>
      <View style={styles.infoRight}>
        <Ionicons name={icon as any} size={16} color={c.primary} />
        <Text style={[styles.infoLabel, { color: c.textSecondary }]}>{label}</Text>
      </View>
      <Text style={[styles.infoValue, { color: c.textPrimary }]}>{value}</Text>
    </View>
  );
}

export default function ClientDetailScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["/api/mobile/clients", id],
    queryFn: () => apiRequest<{ client: Client; cases: Case[] }>(`/api/mobile/clients/${id}`),
  });

  const client = data?.client;
  const cases = data?.cases ?? [];

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 8, backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-forward" size={22} color={c.primary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: c.textPrimary }]} numberOfLines={1}>
          {name || "تفاصيل الموكل"}
        </Text>
        <View style={{ width: 36 }} />
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.primary} />
        </View>
      ) : isError ? (
        <View style={styles.center}>
          <Ionicons name="cloud-offline-outline" size={48} color={c.textMuted} />
          <Text style={[styles.emptyTitle, { color: c.textPrimary }]}>تعذّر التحميل</Text>
          <TouchableOpacity style={[styles.retryBtn, { backgroundColor: c.primary }]} onPress={() => refetch()}>
            <Text style={{ color: "#fff", fontWeight: "600" }}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 30 }}
          showsVerticalScrollIndicator={false}
        >
          {/* Avatar & Name */}
          <View style={[styles.avatarSection, { backgroundColor: c.surface }]}>
            <View style={[styles.bigAvatar, { backgroundColor: c.primary + "22" }]}>
              <Text style={[styles.bigAvatarText, { color: c.primary }]}>
                {(client?.full_name || "؟").trim().split(" ").slice(0, 2).map(w => w[0]).join("").toUpperCase()}
              </Text>
            </View>
            <Text style={[styles.bigName, { color: c.textPrimary }]}>{client?.full_name}</Text>
          </View>

          {/* Info */}
          <View style={[styles.section, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text style={[styles.sectionTitle, { color: c.textSecondary }]}>معلومات الموكل</Text>
            <InfoRow icon="call-outline" label="الهاتف" value={client?.phone} />
            <InfoRow icon="mail-outline" label="البريد الإلكتروني" value={client?.email} />
            <InfoRow icon="card-outline" label="رقم البطاقة الوطنية" value={client?.cin} />
            <InfoRow icon="location-outline" label="العنوان" value={client?.address} />
          </View>

          {/* Cases */}
          <View style={styles.casesSection}>
            <View style={[styles.casesTitleRow, { paddingHorizontal: 16 }]}>
              <Text style={[styles.sectionTitle, { color: c.textSecondary }]}>ملفاته القضائية ({cases.length})</Text>
              <TouchableOpacity
                onPress={() => router.push({
                  pathname: "/(app)/add-case",
                  params: { client_id: client?.id, client_name: client?.full_name },
                })}
                style={[styles.addCaseBtn, { borderColor: c.primary }]}
              >
                <Ionicons name="add" size={14} color={c.primary} />
                <Text style={[styles.addCaseText, { color: c.primary }]}>إضافة ملف</Text>
              </TouchableOpacity>
            </View>

            {cases.length === 0 ? (
              <View style={[styles.emptyCase, { backgroundColor: c.surface, borderColor: c.border }]}>
                <Ionicons name="briefcase-outline" size={32} color={c.textMuted} />
                <Text style={[styles.emptyTitle, { color: c.textSecondary, fontSize: 14 }]}>لا توجد ملفات لهذا الموكل</Text>
              </View>
            ) : (
              <View style={{ paddingHorizontal: 16, gap: 10 }}>
                {cases.map((item) => (
                  <CaseCard
                    key={item.id}
                    item={item}
                    onPress={(c) => router.push({ pathname: "/(app)/scanner", params: { case_id: c.id, case_title: c.title } })}
                  />
                ))}
              </View>
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1,
    flexDirection: "row-reverse", alignItems: "center", gap: 8,
  },
  backBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  headerTitle: { flex: 1, fontSize: 18, fontWeight: "700", textAlign: "right" },
  avatarSection: { alignItems: "center", paddingVertical: 28, gap: 12 },
  bigAvatar: { width: 80, height: 80, borderRadius: 40, alignItems: "center", justifyContent: "center" },
  bigAvatarText: { fontSize: 30, fontWeight: "800" },
  bigName: { fontSize: 20, fontWeight: "800" },
  section: { marginHorizontal: 16, marginTop: 12, borderRadius: 14, borderWidth: 1, overflow: "hidden" },
  sectionTitle: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5, padding: 12, paddingBottom: 0 },
  infoRow: {
    flexDirection: "row-reverse", alignItems: "center",
    justifyContent: "space-between", paddingHorizontal: 14,
    paddingVertical: 12, borderBottomWidth: 1,
  },
  infoRight: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  infoLabel: { fontSize: 13 },
  infoValue: { fontSize: 14, fontWeight: "600" },
  casesSection: { marginTop: 16, gap: 10 },
  casesTitleRow: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  addCaseBtn: { flexDirection: "row-reverse", alignItems: "center", gap: 4, borderWidth: 1, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  addCaseText: { fontSize: 12, fontWeight: "600" },
  emptyCase: { marginHorizontal: 16, padding: 24, borderRadius: 14, borderWidth: 1, alignItems: "center", gap: 8 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  emptyTitle: { fontSize: 16, fontWeight: "600", textAlign: "center" },
  retryBtn: { paddingHorizontal: 24, paddingVertical: 10, borderRadius: 10 },
});
