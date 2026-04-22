import React, { useCallback, useState } from "react";
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  Platform, ActivityIndicator, Alert,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import { apiRequest } from "@/lib/api";
import { useColors } from "@/hooks/useColors";
import { fonts } from "@/constants/colors";
import Header from "@/components/ui/Header";
import CaseCard from "@/components/CaseCard";

interface Client {
  id: string;
  full_name: string;
  full_name_fr?: string;
  phone?: string;
  phone2?: string;
  email?: string;
  cin?: string;
  address?: string;
  notes?: string;
  client_type?: string;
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

function InfoRow({ icon, label, value, dir }: {
  icon: string; label: string; value?: string; dir?: "ltr";
}) {
  const c = useColors();
  if (!value) return null;
  return (
    <View style={[styles.infoRow, { borderBottomColor: c.border }]}>
      <View style={styles.infoRight}>
        <Ionicons name={icon as any} size={14} color={c.textMuted} />
        <Text style={[styles.infoLabel, { color: c.textMuted, fontFamily: fonts.medium }]}>{label}</Text>
      </View>
      <Text style={[
        styles.infoValue,
        { color: c.textPrimary, fontFamily: fonts.regular },
        dir === "ltr" && { textAlign: "left", writingDirection: "ltr" },
      ]}>
        {value}
      </Text>
    </View>
  );
}

export default function ClientDetailScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const [deleting, setDeleting] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["/api/mobile/clients", id],
    queryFn: () => apiRequest<{ client: Client; cases: Case[] }>(`/api/mobile/clients/${id}`),
  });

  const client = data?.client;
  const cases = data?.cases ?? [];

  const handleDelete = useCallback(() => {
    const hasCases = cases.length > 0;
    if (hasCases) {
      Alert.alert(
        "تعذّر حذف الموكل",
        `هذا الموكل مرتبط بـ ${cases.length} ملف${cases.length === 1 ? "" : "ات"}. الرجاء حذف أو نقل الملفات أولاً.`,
        [{ text: "حسناً" }],
      );
      return;
    }
    Alert.alert(
      "حذف الموكل",
      `هل أنت متأكد من حذف "${client?.full_name || "هذا الموكل"}"؟ لا يمكن التراجع عن هذا الإجراء.`,
      [
        { text: "إلغاء", style: "cancel" },
        {
          text: "حذف",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            try {
              await apiRequest(`/api/mobile/clients/${id}`, { method: "DELETE" });
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              qc.invalidateQueries({ queryKey: ["/api/mobile/clients"] });
              qc.removeQueries({ queryKey: ["/api/mobile/clients", id] });
              router.back();
            } catch (err: any) {
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
              Alert.alert("خطأ", err?.message || "تعذّر حذف الموكل");
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );
  }, [id, client?.full_name, cases.length, qc]);

  const words = (client?.full_name || "؟").trim().split(" ");
  const initials = words.slice(0, 2).map(w => w[0] || "").join("").toUpperCase();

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
          <Text style={[styles.emptyTitle, { color: c.textPrimary, fontFamily: fonts.bold }]}>تعذّر التحميل</Text>
          <TouchableOpacity style={[styles.retryBtn, { backgroundColor: c.white }]} onPress={() => refetch()}>
            <Text style={[styles.retryText, { fontFamily: fonts.bold }]}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 30 }}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.profileCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={[styles.bigAvatar, { borderColor: c.borderLight }]}>
              <Text style={[styles.bigAvatarText, { color: c.textPrimary, fontFamily: fonts.bold }]}>
                {initials}
              </Text>
            </View>
            <View style={styles.profileInfo}>
              <Text style={[styles.bigName, { color: c.textPrimary, fontFamily: fonts.bold }]}>
                {client?.full_name}
              </Text>
              {client?.full_name_fr && (
                <Text style={[styles.nameFr, { color: c.textSecondary, fontFamily: fonts.regular }]}>
                  {client.full_name_fr}
                </Text>
              )}
              {client?.client_type === "company" && (
                <View style={[styles.typeBadge, { backgroundColor: c.primaryMuted }]}>
                  <Ionicons name="business-outline" size={11} color={c.textSecondary} />
                  <Text style={[styles.typeBadgeText, { color: c.textSecondary, fontFamily: fonts.medium }]}>
                    شركة
                  </Text>
                </View>
              )}
            </View>
          </View>

          <View style={[styles.section, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text style={[styles.sectionTitle, { color: c.textMuted, fontFamily: fonts.bold }]}>معلومات الموكل</Text>
            <InfoRow icon="call-outline" label="الهاتف" value={client?.phone} />
            <InfoRow icon="call-outline" label="هاتف 2" value={client?.phone2} />
            <InfoRow icon="mail-outline" label="البريد" value={client?.email} dir="ltr" />
            <InfoRow icon="card-outline" label="رقم البطاقة (CIN)" value={client?.cin} />
            <InfoRow icon="location-outline" label="العنوان" value={client?.address} />
          </View>

          {client?.notes && (
            <View style={[styles.notesCard, { backgroundColor: c.surface, borderColor: c.border }]}>
              <Text style={[styles.sectionTitle, { color: c.textMuted, fontFamily: fonts.bold }]}>ملاحظات</Text>
              <Text style={[styles.notesText, { color: c.textSecondary, fontFamily: fonts.regular }]}>
                {client.notes}
              </Text>
            </View>
          )}

          <View style={styles.casesSection}>
            <View style={styles.casesTitleRow}>
              <Text style={[styles.sectionTitle, { color: c.textMuted, padding: 0, fontFamily: fonts.bold }]}>
                الملفات القضائية ({cases.length})
              </Text>
              <TouchableOpacity
                onPress={() => router.push({
                  pathname: "/(app)/add-case",
                  params: { client_id: client?.id, client_name: client?.full_name },
                })}
                style={[styles.addCaseBtn, { backgroundColor: c.white }]}
              >
                <Ionicons name="add" size={14} color={c.black} />
                <Text style={[styles.addCaseText, { color: c.black, fontFamily: fonts.bold }]}>إضافة</Text>
              </TouchableOpacity>
            </View>

            {cases.length === 0 ? (
              <View style={[styles.emptyCase, { backgroundColor: c.surface, borderColor: c.border }]}>
                <Ionicons name="briefcase-outline" size={28} color={c.textMuted} />
                <Text style={[styles.emptyTitle, { color: c.textSecondary, fontSize: 14, fontFamily: fonts.medium }]}>
                  لا توجد ملفات لهذا الموكل
                </Text>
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

          <TouchableOpacity
            style={[
              styles.deleteBtn,
              { backgroundColor: c.surface, borderColor: "rgba(239,68,68,0.25)" },
              deleting && { opacity: 0.6 },
            ]}
            onPress={handleDelete}
            disabled={deleting}
            activeOpacity={0.7}
          >
            <View style={[styles.deleteIcon, { backgroundColor: "rgba(239,68,68,0.12)" }]}>
              {deleting
                ? <ActivityIndicator size="small" color="#ef4444" />
                : <Ionicons name="trash-outline" size={18} color="#ef4444" />
              }
            </View>
            <Text style={[styles.deleteText, { color: "#ef4444", fontFamily: fonts.semiBold }]}>
              حذف الموكل
            </Text>
            <Ionicons name="chevron-back" size={14} color={c.textMuted} />
          </TouchableOpacity>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14 },
  emptyTitle: { fontSize: 16, textAlign: "center" },
  retryBtn: { paddingHorizontal: 24, paddingVertical: 10, borderRadius: 12 },
  retryText: { color: "#000", fontSize: 14 },
  profileCard: {
    margin: 16, borderRadius: 20, borderWidth: 1, padding: 20,
    flexDirection: "row-reverse", alignItems: "center", gap: 16,
  },
  bigAvatar: {
    width: 70, height: 70, borderRadius: 35, borderWidth: 1,
    alignItems: "center", justifyContent: "center",
  },
  bigAvatarText: { fontSize: 24 },
  profileInfo: { flex: 1, gap: 4, alignItems: "flex-end" },
  bigName: { fontSize: 20, textAlign: "right" },
  nameFr: { fontSize: 13, textAlign: "right" },
  typeBadge: {
    flexDirection: "row-reverse", alignItems: "center", gap: 4,
    paddingHorizontal: 10, paddingVertical: 3, borderRadius: 20,
    marginTop: 4,
  },
  typeBadgeText: { fontSize: 11 },
  section: { marginHorizontal: 16, borderRadius: 16, borderWidth: 1, overflow: "hidden", marginBottom: 12 },
  sectionTitle: {
    fontSize: 10, textTransform: "uppercase", letterSpacing: 1,
    textAlign: "right", padding: 14, paddingBottom: 8,
  },
  infoRow: {
    flexDirection: "row-reverse", alignItems: "center",
    justifyContent: "space-between", paddingHorizontal: 14,
    paddingVertical: 13, borderBottomWidth: 1,
  },
  infoRight: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  infoLabel: { fontSize: 13 },
  infoValue: { fontSize: 14 },
  notesCard: {
    marginHorizontal: 16, borderRadius: 16, borderWidth: 1, padding: 16, gap: 8, marginBottom: 12,
  },
  notesText: { fontSize: 14, lineHeight: 22, textAlign: "right" },
  casesSection: { marginTop: 4, gap: 10 },
  casesTitleRow: {
    flexDirection: "row-reverse", justifyContent: "space-between",
    alignItems: "center", paddingHorizontal: 16, marginBottom: 6,
  },
  addCaseBtn: {
    flexDirection: "row-reverse", alignItems: "center", gap: 4,
    borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6,
  },
  addCaseText: { fontSize: 12 },
  emptyCase: {
    marginHorizontal: 16, padding: 24, borderRadius: 16,
    borderWidth: 1, alignItems: "center", gap: 8,
  },
  deleteBtn: {
    flexDirection: "row-reverse", alignItems: "center", gap: 12,
    marginHorizontal: 16, marginTop: 16, padding: 14,
    borderRadius: 16, borderWidth: 1,
  },
  deleteIcon: {
    width: 34, height: 34, borderRadius: 10,
    alignItems: "center", justifyContent: "center",
  },
  deleteText: { flex: 1, fontSize: 14, textAlign: "right" },
});
