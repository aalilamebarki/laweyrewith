import React, { useEffect, useState } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, Platform,
  ScrollView, Alert, ActivityIndicator,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";

interface LicenseStatus {
  allowed: boolean;
  plan?: string;
  reason?: string;
}

const PLAN_LABELS: Record<string, string> = {
  starter: "مبتدئ",
  professional: "احترافي",
  enterprise: "مؤسسي",
};

export default function SettingsScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { serverUrl, signOut } = useAuth();
  const [license, setLicense] = useState<LicenseStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  useEffect(() => {
    apiRequest<LicenseStatus>("/api/mobile/license-check")
      .then(setLicense)
      .catch(() => setLicense({ allowed: false, reason: "تعذّر التحقق من الترخيص" }))
      .finally(() => setLoading(false));
  }, []);

  const handleSignOut = () => {
    Alert.alert("تسجيل الخروج", "هل تريد الخروج من الحساب؟", [
      { text: "إلغاء", style: "cancel" },
      {
        text: "خروج", style: "destructive", onPress: async () => {
          await signOut();
          router.replace("/login");
        },
      },
    ]);
  };

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>

      {/* Profile hero header */}
      <View style={[styles.profileHeader, { paddingTop: topPad + 12, backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <View style={[styles.profileAvatar, { backgroundColor: c.primary }]}>
          <Ionicons name="person" size={30} color="#fff" />
        </View>
        <View style={styles.profileInfo}>
          <Text style={[styles.profileName, { color: c.textPrimary }]}>المحامي</Text>
          <Text style={[styles.profileSub, { color: c.textMuted }]} numberOfLines={1}>{serverUrl || "محاماة ذكية"}</Text>
          {license?.plan && !loading && (
            <View style={[styles.planBadge, { backgroundColor: c.primary + "20", borderColor: c.primary + "40" }]}>
              <Ionicons name="shield-checkmark" size={10} color={c.primary} />
              <Text style={[styles.planBadgeText, { color: c.primary }]}>
                {PLAN_LABELS[license.plan] ?? license.plan}
              </Text>
            </View>
          )}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Server info */}
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: c.textMuted }]}>الاتصال</Text>
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={[styles.cardIconWrap, { backgroundColor: c.primary + "18" }]}>
              <Ionicons name="globe-outline" size={18} color={c.primary} />
            </View>
            <Text style={[styles.serverUrl, { color: c.textSecondary }]} numberOfLines={1}>{serverUrl || "—"}</Text>
          </View>
        </View>

        {/* License status */}
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: c.textMuted }]}>حالة الترخيص</Text>
          {loading ? (
            <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
              <ActivityIndicator size="small" color={c.primary} />
            </View>
          ) : (
            <View style={[styles.card, { backgroundColor: c.surface, borderColor: license?.allowed ? "#10b98140" : "#ef444440" }]}>
              <Ionicons
                name={license?.allowed ? "shield-checkmark" : "shield-outline"}
                size={22}
                color={license?.allowed ? "#10b981" : "#ef4444"}
              />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={[styles.licenseStatus, { color: license?.allowed ? "#10b981" : "#ef4444" }]}>
                  {license?.allowed ? "مرخَّص — تطبيق الموبايل مفعَّل" : "غير مرخَّص"}
                </Text>
                {license?.plan && (
                  <Text style={[styles.licenseplan, { color: c.textMuted }]}>
                    الخطة: {PLAN_LABELS[license.plan] ?? license.plan}
                  </Text>
                )}
                {license?.reason && !license.allowed && (
                  <Text style={[styles.licenseReason, { color: c.textMuted }]}>{license.reason}</Text>
                )}
              </View>
            </View>
          )}
        </View>

        {/* App info */}
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: c.textMuted }]}>معلومات التطبيق</Text>
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border, flexDirection: "column", gap: 8 }]}>
            {[
              { icon: "phone-portrait-outline", label: "الإصدار", value: "1.0.0" },
              { icon: "briefcase-outline", label: "النظام", value: "محاماة ذكية" },
              { icon: "flag-outline", label: "اللغة", value: "العربية (RTL)" },
            ].map(item => (
              <View key={item.label} style={styles.infoRow}>
                <Ionicons name={item.icon as any} size={15} color={c.textMuted} />
                <Text style={[styles.infoLabel, { color: c.textMuted }]}>{item.label}</Text>
                <Text style={[styles.infoValue, { color: c.textSecondary }]}>{item.value}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Sign out */}
        <TouchableOpacity
          style={[styles.signOutBtn, { borderColor: "#ef4444" }]}
          onPress={handleSignOut}
          activeOpacity={0.7}
        >
          <Ionicons name="log-out-outline" size={18} color="#ef4444" />
          <Text style={[styles.signOutText, { color: "#ef4444" }]}>تسجيل الخروج</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  profileHeader: {
    paddingHorizontal: 20,
    paddingBottom: 20,
    borderBottomWidth: 1,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 16,
  },
  profileAvatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#3b82f6",
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  profileInfo: { flex: 1, gap: 4 },
  profileName: { fontSize: 20, fontWeight: "800", textAlign: "right" },
  profileSub: { fontSize: 12, textAlign: "right" },
  planBadge: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-end",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 2,
  },
  planBadgeText: { fontSize: 11, fontWeight: "700" },
  scroll: { padding: 20, gap: 4 },
  section: { marginBottom: 20, gap: 8 },
  sectionLabel: { fontSize: 11, fontWeight: "700", textTransform: "uppercase", textAlign: "right", letterSpacing: 0.8 },
  card: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  cardIconWrap: {
    width: 36, height: 36, borderRadius: 10,
    alignItems: "center", justifyContent: "center",
  },
  serverUrl: { fontSize: 13, flex: 1, textAlign: "right" },
  licenseStatus: { fontSize: 14, fontWeight: "700", textAlign: "right" },
  licenseplan: { fontSize: 12, textAlign: "right" },
  licenseReason: { fontSize: 12, textAlign: "right", fontStyle: "italic" },
  infoRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  infoLabel: { fontSize: 13, flex: 1, textAlign: "right" },
  infoValue: { fontSize: 13, fontWeight: "500" },
  signOutBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1.5,
    marginTop: 12,
  },
  signOutText: { fontSize: 15, fontWeight: "700" },
});
