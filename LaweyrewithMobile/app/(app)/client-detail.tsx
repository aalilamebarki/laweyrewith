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
        <Ionicons name={icon as any} size={15} color={c.textMuted} />
        <Text style={[styles.infoLabel, { color: c.textMuted }]}>{label}</Text>
      </View>
      <Text style={[styles.infoValue, { color: c.textPrimary }]}>{value}</Text>
    </View>
  );
}

export default function ClientDetailScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["/api/mobile/clients", id],
    queryFn: () => apiRequest<{ client: Client; cases: Case[] }>(`/api/mobile/clients/${id}`),
  });

  const client = data?.client;
  const cases = data?.cases ?? [];
  const initials = (client?.full_name || "؟").trim().split(" ").slice(0, 2).map(w => w[0]).join("").toUpperCase();

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <Header title={name || "تفاصيل الموكل"} showBack />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.white} />
        </View>
      ) : isError ? (
        <View style={styles.center}>
          <Ionicons name="cloud-offline-outline" size={48} color={c.textMuted} />
          <Text style={[styles.emptyTitle, { color: c.textPrimary }]}>تعذّر التحميل</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={() => refetch()}>
            <Text style={styles.retryText}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 30 }}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.avatarSection}>
            <View style={[styles.bigAvatar, { borderColor: c.borderLight }]}>
              <Text style={[styles.bigAvatarText, { color: c.textPrimary }]}>{initials}</Text>
            </View>
            <Text style={[styles.bigName, { color: c.textPrimary }]}>{client?.full_name}</Text>
          </View>

          <View style={[styles.section, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text style={[styles.sectionTitle, { color: c.textMuted }]}>معلومات الموكل</Text>
            <InfoRow icon="call-outline" label="الهاتف" value={client?.phone} />
            <InfoRow icon="mail-outline" label="البريد" value={client?.email} />
            <InfoRow icon="card-outline" label="رقم البطاقة" value={client?.cin} />
            <InfoRow icon="location-outline" label="العنوان" value={client?.address} />
          </View>

          <View style={styles.casesSection}>
            <View style={styles.casesTitleRow}>
              <Text style={[styles.sectionTitle, { color: c.textMuted, padding: 0 }]}>
                الملفات القضائية ({cases.length})
              </Text>
              <TouchableOpacity
                onPress={() => router.push({
                  pathname: "/(app)/add-case",
                  params: { client_id: client?.id, client_name: client?.full_name },
                })}
                style={[styles.addCaseBtn, { borderColor: c.borderLight }]}
              >
                <Ionicons name="add" size={13} color={c.textPrimary} />
                <Text style={[styles.addCaseText, { color: c.textPrimary }]}>إضافة</Text>
              </TouchableOpacity>
            </View>

            {cases.length === 0 ? (
              <View style={[styles.emptyCase, { backgroundColor: c.surface, borderColor: c.border }]}>
                <Ionicons name="briefcase-outline" size={28} color={c.textMuted} />
                <Text style={[styles.emptyTitle, { color: c.textSecondary, fontSize: 13 }]}>لا توجد ملفات لهذا الموكل</Text>
              </View>
            ) : (
              <View style={{ paddingHorizontal: 16, gap: 8 }}>
                {cases.map((item) => (
                  <CaseCard
                    key={item.id}
                    item={item}
                    onPress={(c) => router.push({ pathname: "/(app)/case-detail", params: { id: c.id, title: c.title } })}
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
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  emptyTitle: { fontSize: 16, fontWeight: "600", textAlign: "center" },
  retryBtn: { paddingHorizontal: 24, paddingVertical: 10, borderRadius: 10, backgroundColor: "#fff" },
  retryText: { color: "#000", fontWeight: "600" },
  avatarSection: { alignItems: "center", paddingVertical: 28, gap: 12 },
  bigAvatar: {
    width: 72, height: 72, borderRadius: 36, borderWidth: 1,
    alignItems: "center", justifyContent: "center",
  },
  bigAvatarText: { fontSize: 26, fontWeight: "800" },
  bigName: { fontSize: 20, fontWeight: "800" },
  section: { marginHorizontal: 16, borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  sectionTitle: { fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1, padding: 14, paddingBottom: 4 },
  infoRow: {
    flexDirection: "row-reverse", alignItems: "center",
    justifyContent: "space-between", paddingHorizontal: 14,
    paddingVertical: 12, borderBottomWidth: 1,
  },
  infoRight: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  infoLabel: { fontSize: 13 },
  infoValue: { fontSize: 14, fontWeight: "600" },
  casesSection: { marginTop: 16, gap: 10 },
  casesTitleRow: {
    flexDirection: "row-reverse", justifyContent: "space-between",
    alignItems: "center", paddingHorizontal: 16, marginBottom: 6,
  },
  addCaseBtn: {
    flexDirection: "row-reverse", alignItems: "center", gap: 4,
    borderWidth: 1, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 5,
  },
  addCaseText: { fontSize: 12, fontWeight: "600" },
  emptyCase: {
    marginHorizontal: 16, padding: 24, borderRadius: 16,
    borderWidth: 1, alignItems: "center", gap: 8,
  },
});
