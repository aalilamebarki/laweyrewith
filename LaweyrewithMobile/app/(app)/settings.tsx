import React, { useEffect, useState } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, Platform,
  ScrollView, ActivityIndicator, TextInput,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";
import { getOfficeName, setOfficeName } from "@/lib/officeStore";
import Toast, { useToast } from "@/components/ui/Toast";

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
  const toast = useToast();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const [license, setLicense] = useState<LicenseStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [officeName, setOfficeNameState] = useState("مكتب المحاماة");
  const [editingOfficeName, setEditingOfficeName] = useState(false);
  const [officeNameInput, setOfficeNameInput] = useState("");
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    apiRequest<LicenseStatus>("/api/mobile/license-check")
      .then(setLicense)
      .catch(() => setLicense({ allowed: false, reason: "تعذّر التحقق" }))
      .finally(() => setLoading(false));
    getOfficeName().then(name => {
      setOfficeNameState(name);
      setOfficeNameInput(name);
    });
  }, []);

  const handleSaveOfficeName = async () => {
    const trimmed = officeNameInput.trim() || "مكتب المحاماة";
    await setOfficeName(trimmed);
    setOfficeNameState(trimmed);
    setEditingOfficeName(false);
    toast.show("تم حفظ اسم المكتب", "success");
  };

  const handleSignOut = async () => {
    if (!confirmLogout) {
      setConfirmLogout(true);
      setTimeout(() => setConfirmLogout(false), 3000);
      return;
    }
    await signOut();
    router.replace("/login");
  };

  const cleanUrl = serverUrl?.replace(/^https?:\/\//, "").replace(/\/$/, "") || "";
  const shortUrl = cleanUrl.length > 30 ? cleanUrl.slice(0, 30) + "…" : cleanUrl;

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <Toast visible={toast.visible} message={toast.message} type={toast.type} />

      <View style={[styles.header, { paddingTop: topPad + 12 }]}>
        <Text style={[styles.headerTitle, { color: c.textPrimary }]}>الحساب</Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 90 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.profileCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={[styles.avatar, { borderColor: c.borderLight }]}>
            <Ionicons name="person" size={22} color={c.textPrimary} />
          </View>
          <View style={styles.profileInfo}>
            <Text style={[styles.profileName, { color: c.textPrimary }]}>المحامي</Text>
            <View style={styles.profileMeta}>
              {license?.plan && !loading && (
                <View style={[styles.badge, { backgroundColor: c.successBg }]}>
                  <Text style={[styles.badgeText, { color: c.success }]}>
                    {PLAN_LABELS[license.plan] ?? license.plan}
                  </Text>
                </View>
              )}
              {shortUrl ? (
                <Text style={[styles.profileUrl, { color: c.textMuted }]}>{shortUrl}</Text>
              ) : null}
            </View>
          </View>
        </View>

        {loading ? (
          <View style={[styles.statusCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <ActivityIndicator size="small" color={c.white} />
          </View>
        ) : (
          <View style={[
            styles.statusCard,
            {
              backgroundColor: license?.allowed ? c.successBg : c.errorBg,
              borderColor: license?.allowed ? c.success + "20" : c.error + "20",
            },
          ]}>
            <View style={[styles.statusIcon, { backgroundColor: license?.allowed ? c.success + "15" : c.error + "15" }]}>
              <Ionicons
                name={license?.allowed ? "shield-checkmark" : "shield-outline"}
                size={18}
                color={license?.allowed ? c.success : c.error}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.statusTitle, { color: license?.allowed ? c.success : c.error }]}>
                {license?.allowed ? "مرخَّص" : "غير مرخَّص"}
              </Text>
              <Text style={[styles.statusSub, { color: c.textMuted }]}>
                {license?.allowed ? "تطبيق الموبايل مفعَّل" : license?.reason || ""}
              </Text>
            </View>
          </View>
        )}

        <Text style={[styles.sectionLabel, { color: c.textMuted }]}>المسح الضوئي</Text>
        <View style={[styles.settingCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <TouchableOpacity
            style={styles.settingRow}
            onPress={() => { setEditingOfficeName(!editingOfficeName); setOfficeNameInput(officeName); }}
            activeOpacity={0.7}
          >
            <View style={[styles.settingIcon, { backgroundColor: c.primaryMuted }]}>
              <Ionicons name="business-outline" size={15} color={c.textPrimary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.settingTitle, { color: c.textPrimary }]}>اسم المكتب</Text>
              <Text style={[styles.settingValue, { color: c.textSecondary }]}>{officeName}</Text>
            </View>
            <Ionicons name="chevron-back" size={14} color={c.textMuted} />
          </TouchableOpacity>

          {editingOfficeName && (
            <View style={[styles.editArea, { borderTopColor: c.border }]}>
              <TextInput
                style={[styles.editInput, { backgroundColor: c.background, borderColor: c.border, color: c.textPrimary }]}
                value={officeNameInput}
                onChangeText={setOfficeNameInput}
                placeholder="اسم المكتب..."
                placeholderTextColor={c.textHint}
                textAlign="right"
                autoFocus
              />
              <TouchableOpacity style={styles.saveBtn} onPress={handleSaveOfficeName}>
                <Text style={styles.saveBtnText}>حفظ</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <Text style={[styles.sectionLabel, { color: c.textMuted }]}>التطبيق</Text>
        <View style={[styles.settingCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: c.textMuted }]}>الإصدار</Text>
            <Text style={[styles.infoValue, { color: c.textSecondary }]}>2.0.0</Text>
          </View>
          <View style={[styles.separator, { backgroundColor: c.border }]} />
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: c.textMuted }]}>اللغة</Text>
            <Text style={[styles.infoValue, { color: c.textSecondary }]}>العربية</Text>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.logoutBtn, {
            backgroundColor: confirmLogout ? c.error : c.errorBg,
            borderColor: confirmLogout ? c.error : c.error + "20",
          }]}
          onPress={handleSignOut}
          activeOpacity={0.7}
        >
          <Ionicons name="log-out-outline" size={18} color={confirmLogout ? "#fff" : c.error} />
          <Text style={[styles.logoutText, { color: confirmLogout ? "#fff" : c.error }]}>
            {confirmLogout ? "اضغط مرة أخرى للتأكيد" : "تسجيل الخروج"}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 20, paddingBottom: 12 },
  headerTitle: { fontSize: 28, fontWeight: "900", textAlign: "right", letterSpacing: -0.5 },
  scroll: { padding: 16, gap: 10 },
  profileCard: {
    flexDirection: "row-reverse", alignItems: "center", gap: 14,
    padding: 16, borderRadius: 16, borderWidth: 1,
  },
  avatar: {
    width: 48, height: 48, borderRadius: 24, borderWidth: 1,
    alignItems: "center", justifyContent: "center",
  },
  profileInfo: { flex: 1, gap: 4 },
  profileName: { fontSize: 17, fontWeight: "700", textAlign: "right" },
  profileMeta: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  badgeText: { fontSize: 11, fontWeight: "700" },
  profileUrl: { fontSize: 11 },
  statusCard: {
    flexDirection: "row-reverse", alignItems: "center", gap: 12,
    padding: 14, borderRadius: 14, borderWidth: 1,
  },
  statusIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  statusTitle: { fontSize: 14, fontWeight: "700", textAlign: "right" },
  statusSub: { fontSize: 12, textAlign: "right" },
  sectionLabel: { fontSize: 11, fontWeight: "700", textAlign: "right", marginTop: 8, paddingHorizontal: 4, textTransform: "uppercase", letterSpacing: 1 },
  settingCard: { borderRadius: 14, borderWidth: 1, overflow: "hidden" },
  settingRow: { flexDirection: "row-reverse", alignItems: "center", gap: 12, padding: 14 },
  settingIcon: { width: 32, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  settingTitle: { fontSize: 13, fontWeight: "600", textAlign: "right" },
  settingValue: { fontSize: 12, textAlign: "right" },
  editArea: { padding: 14, borderTopWidth: 1, flexDirection: "row-reverse", gap: 10, alignItems: "center" },
  editInput: { flex: 1, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14 },
  saveBtn: { borderRadius: 10, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: "#ffffff" },
  saveBtnText: { fontWeight: "700", fontSize: 13, color: "#000" },
  infoRow: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 14, paddingVertical: 12 },
  infoLabel: { fontSize: 13 },
  infoValue: { fontSize: 13, fontWeight: "500" },
  separator: { height: 1, marginHorizontal: 14 },
  logoutBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 14, borderRadius: 14, borderWidth: 1, marginTop: 8,
  },
  logoutText: { fontSize: 15, fontWeight: "700" },
});
