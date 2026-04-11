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
import { fonts } from "@/constants/colors";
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

const PLAN_COLORS: Record<string, string> = {
  starter: "#888888",
  professional: "#448aff",
  enterprise: "#ffab00",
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
  const shortUrl = cleanUrl.length > 28 ? cleanUrl.slice(0, 28) + "…" : cleanUrl;
  const planColor = license?.plan ? (PLAN_COLORS[license.plan] ?? c.white) : c.white;

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <Toast visible={toast.visible} message={toast.message} type={toast.type} />

      <View style={[styles.header, { paddingTop: topPad + 16 }]}>
        <Text style={[styles.headerTitle, { color: c.textPrimary, fontFamily: fonts.bold }]}>الحساب</Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.profileCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={[styles.avatar, { borderColor: c.borderLight }]}>
            <Ionicons name="person" size={22} color={c.textPrimary} />
          </View>
          <View style={styles.profileInfo}>
            <Text style={[styles.profileName, { color: c.textPrimary, fontFamily: fonts.bold }]}>المحامي</Text>
            <View style={styles.profileMeta}>
              {license?.plan && !loading && (
                <View style={[styles.planBadge, { backgroundColor: planColor + "15" }]}>
                  <View style={[styles.planDot, { backgroundColor: planColor }]} />
                  <Text style={[styles.planText, { color: planColor, fontFamily: fonts.bold }]}>
                    {PLAN_LABELS[license.plan] ?? license.plan}
                  </Text>
                </View>
              )}
              {shortUrl ? (
                <Text style={[styles.profileUrl, { color: c.textMuted, fontFamily: fonts.regular }]}>
                  {shortUrl}
                </Text>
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
              borderColor: license?.allowed ? "#00c85330" : "#ff174430",
            },
          ]}>
            <View style={[styles.statusIcon, { backgroundColor: license?.allowed ? "#00c85315" : "#ff174415" }]}>
              <Ionicons
                name={license?.allowed ? "shield-checkmark" : "shield-outline"}
                size={18}
                color={license?.allowed ? c.success : c.error}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.statusTitle, {
                color: license?.allowed ? c.success : c.error,
                fontFamily: fonts.bold,
              }]}>
                {license?.allowed ? "مرخَّص ✓" : "غير مرخَّص"}
              </Text>
              <Text style={[styles.statusSub, { color: c.textMuted, fontFamily: fonts.regular }]}>
                {license?.allowed ? "تطبيق الموبايل مفعَّل" : license?.reason || ""}
              </Text>
            </View>
          </View>
        )}

        <Text style={[styles.sectionLabel, { color: c.textMuted, fontFamily: fonts.bold }]}>المسح الضوئي</Text>
        <View style={[styles.settingCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <TouchableOpacity
            style={styles.settingRow}
            onPress={() => { setEditingOfficeName(!editingOfficeName); setOfficeNameInput(officeName); }}
            activeOpacity={0.7}
          >
            <View style={[styles.settingIcon, { backgroundColor: c.primaryMuted }]}>
              <Ionicons name="business-outline" size={15} color={c.textSecondary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.settingTitle, { color: c.textPrimary, fontFamily: fonts.semiBold }]}>
                اسم المكتب
              </Text>
              <Text style={[styles.settingValue, { color: c.textSecondary, fontFamily: fonts.regular }]}>
                {officeName}
              </Text>
            </View>
            <Ionicons
              name={editingOfficeName ? "chevron-up" : "chevron-back"}
              size={14}
              color={c.textMuted}
            />
          </TouchableOpacity>

          {editingOfficeName && (
            <View style={[styles.editArea, { borderTopColor: c.border }]}>
              <TextInput
                style={[styles.editInput, {
                  backgroundColor: c.background, borderColor: c.border,
                  color: c.textPrimary, fontFamily: fonts.regular,
                }]}
                value={officeNameInput}
                onChangeText={setOfficeNameInput}
                placeholder="اسم المكتب..."
                placeholderTextColor={c.textMuted}
                textAlign="right"
                autoFocus
              />
              <TouchableOpacity style={[styles.saveBtn, { backgroundColor: c.white }]} onPress={handleSaveOfficeName}>
                <Text style={[styles.saveBtnText, { fontFamily: fonts.bold }]}>حفظ</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <Text style={[styles.sectionLabel, { color: c.textMuted, fontFamily: fonts.bold }]}>التطبيق</Text>
        <View style={[styles.settingCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: c.textMuted, fontFamily: fonts.medium }]}>الإصدار</Text>
            <Text style={[styles.infoValue, { color: c.textSecondary, fontFamily: fonts.regular }]}>2.1.0</Text>
          </View>
          <View style={[styles.separator, { backgroundColor: c.border }]} />
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: c.textMuted, fontFamily: fonts.medium }]}>اللغة</Text>
            <Text style={[styles.infoValue, { color: c.textSecondary, fontFamily: fonts.regular }]}>العربية</Text>
          </View>
          <View style={[styles.separator, { backgroundColor: c.border }]} />
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: c.textMuted, fontFamily: fonts.medium }]}>الخط</Text>
            <Text style={[styles.infoValue, { color: c.textSecondary, fontFamily: fonts.regular }]}>Readex Pro</Text>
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
          <Text style={[styles.logoutText, {
            color: confirmLogout ? "#fff" : c.error,
            fontFamily: fonts.bold,
          }]}>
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
  headerTitle: { fontSize: 30, textAlign: "right", letterSpacing: -0.5 },
  scroll: { padding: 16, gap: 10 },
  profileCard: {
    flexDirection: "row-reverse", alignItems: "center", gap: 14,
    padding: 16, borderRadius: 16, borderWidth: 1,
  },
  avatar: {
    width: 50, height: 50, borderRadius: 25, borderWidth: 1,
    alignItems: "center", justifyContent: "center",
  },
  profileInfo: { flex: 1, gap: 6 },
  profileName: { fontSize: 17, textAlign: "right" },
  profileMeta: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  planBadge: {
    flexDirection: "row-reverse", alignItems: "center", gap: 5,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20,
  },
  planDot: { width: 5, height: 5, borderRadius: 3 },
  planText: { fontSize: 11 },
  profileUrl: { fontSize: 11 },
  statusCard: {
    flexDirection: "row-reverse", alignItems: "center", gap: 12,
    padding: 14, borderRadius: 14, borderWidth: 1,
  },
  statusIcon: { width: 38, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  statusTitle: { fontSize: 14, textAlign: "right" },
  statusSub: { fontSize: 12, textAlign: "right", marginTop: 2 },
  sectionLabel: {
    fontSize: 10, textAlign: "right", marginTop: 10, paddingHorizontal: 4,
    textTransform: "uppercase", letterSpacing: 1,
  },
  settingCard: { borderRadius: 14, borderWidth: 1, overflow: "hidden" },
  settingRow: { flexDirection: "row-reverse", alignItems: "center", gap: 12, padding: 14 },
  settingIcon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  settingTitle: { fontSize: 14, textAlign: "right" },
  settingValue: { fontSize: 12, textAlign: "right", marginTop: 1 },
  editArea: { padding: 14, borderTopWidth: 1, flexDirection: "row-reverse", gap: 10, alignItems: "center" },
  editInput: { flex: 1, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 },
  saveBtn: { borderRadius: 10, paddingHorizontal: 16, paddingVertical: 9 },
  saveBtnText: { fontSize: 13, color: "#000" },
  infoRow: {
    flexDirection: "row-reverse", justifyContent: "space-between",
    alignItems: "center", paddingHorizontal: 14, paddingVertical: 13,
  },
  infoLabel: { fontSize: 13 },
  infoValue: { fontSize: 13 },
  separator: { height: 1, marginHorizontal: 14 },
  logoutBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 15, borderRadius: 14, borderWidth: 1, marginTop: 8,
  },
  logoutText: { fontSize: 15 },
});
