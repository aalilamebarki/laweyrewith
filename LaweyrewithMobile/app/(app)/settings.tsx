import React, { useEffect, useState, useRef } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, Platform,
  ScrollView, ActivityIndicator, TextInput, Animated,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";
import { getOfficeName, setOfficeName } from "@/lib/officeStore";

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

function Toast({ visible, message, type }: { visible: boolean; message: string; type: "success" | "error" | "warning" }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, { toValue: visible ? 1 : 0, duration: 200, useNativeDriver: true }).start();
  }, [visible]);
  const colors = { success: "#22c55e", error: "#ef4444", warning: "#f59e0b" };
  const icons = { success: "checkmark-circle" as const, error: "close-circle" as const, warning: "alert-circle" as const };
  if (!visible) return null;
  return (
    <Animated.View style={[styles.toast, { backgroundColor: colors[type] + "15", borderColor: colors[type] + "40", opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }] }]}>
      <Ionicons name={icons[type]} size={16} color={colors[type]} />
      <Text style={[styles.toastText, { color: colors[type] }]}>{message}</Text>
    </Animated.View>
  );
}

export default function SettingsScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { serverUrl, signOut } = useAuth();
  const [license, setLicense] = useState<LicenseStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [officeName, setOfficeNameState] = useState("مكتب المحاماة");
  const [editingOfficeName, setEditingOfficeName] = useState(false);
  const [officeNameInput, setOfficeNameInput] = useState("");
  const [toastMsg, setToastMsg] = useState("");
  const [toastType, setToastType] = useState<"success" | "error" | "warning">("success");
  const [toastVisible, setToastVisible] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const showToast = (msg: string, type: "success" | "error" | "warning" = "success") => {
    setToastMsg(msg);
    setToastType(type);
    setToastVisible(true);
    setTimeout(() => setToastVisible(false), 2500);
  };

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
    showToast("تم حفظ اسم المكتب بنجاح");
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

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <Toast visible={toastVisible} message={toastMsg} type={toastType} />

      <View style={[styles.header, { paddingTop: topPad + 12, backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <Text style={[styles.headerTitle, { color: c.textPrimary }]}>الحساب</Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 90 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.profileCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={[styles.avatar, { backgroundColor: c.primary }]}>
            <Ionicons name="person" size={24} color={c.textInverse} />
          </View>
          <View style={styles.profileInfo}>
            <Text style={[styles.profileName, { color: c.textPrimary }]}>المحامي</Text>
            <View style={styles.profileMeta}>
              {license?.plan && !loading && (
                <View style={[styles.badge, { backgroundColor: c.success + "18" }]}>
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
            <ActivityIndicator size="small" color={c.primary} />
          </View>
        ) : (
          <View style={[styles.statusCard, { backgroundColor: license?.allowed ? "#22c55e08" : "#ef444408", borderColor: license?.allowed ? "#22c55e25" : "#ef444425" }]}>
            <View style={[styles.statusIcon, { backgroundColor: license?.allowed ? "#22c55e18" : "#ef444418" }]}>
              <Ionicons
                name={license?.allowed ? "shield-checkmark" : "shield-outline"}
                size={18}
                color={license?.allowed ? "#22c55e" : "#ef4444"}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.statusTitle, { color: license?.allowed ? "#22c55e" : "#ef4444" }]}>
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
            <View style={[styles.settingIcon, { backgroundColor: c.primary + "12" }]}>
              <Ionicons name="business-outline" size={16} color={c.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.settingTitle, { color: c.textPrimary }]}>اسم المكتب</Text>
              <Text style={[styles.settingValue, { color: c.textSecondary }]}>{officeName}</Text>
            </View>
            <Ionicons name="chevron-back" size={16} color={c.textMuted} />
          </TouchableOpacity>

          {editingOfficeName && (
            <View style={[styles.editArea, { borderTopColor: c.border }]}>
              <TextInput
                style={[styles.editInput, { backgroundColor: c.background, borderColor: c.border, color: c.textPrimary }]}
                value={officeNameInput}
                onChangeText={setOfficeNameInput}
                placeholder="اسم المكتب..."
                placeholderTextColor={c.textMuted}
                textAlign="right"
                autoFocus
              />
              <TouchableOpacity style={[styles.saveBtn, { backgroundColor: c.primary }]} onPress={handleSaveOfficeName}>
                <Text style={[styles.saveBtnText, { color: c.textInverse }]}>حفظ</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <Text style={[styles.sectionLabel, { color: c.textMuted }]}>التطبيق</Text>
        <View style={[styles.settingCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: c.textMuted }]}>الإصدار</Text>
            <Text style={[styles.infoValue, { color: c.textSecondary }]}>1.0.0</Text>
          </View>
          <View style={[styles.separator, { backgroundColor: c.border }]} />
          <View style={styles.infoRow}>
            <Text style={[styles.infoLabel, { color: c.textMuted }]}>اللغة</Text>
            <Text style={[styles.infoValue, { color: c.textSecondary }]}>العربية</Text>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.logoutBtn, { backgroundColor: confirmLogout ? "#ef4444" : "#ef444410", borderColor: confirmLogout ? "#ef4444" : "#ef444430" }]}
          onPress={handleSignOut}
          activeOpacity={0.7}
        >
          <Ionicons name="log-out-outline" size={18} color={confirmLogout ? "#fff" : "#ef4444"} />
          <Text style={[styles.logoutText, { color: confirmLogout ? "#fff" : "#ef4444" }]}>
            {confirmLogout ? "اضغط مرة أخرى للتأكيد" : "تسجيل الخروج"}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
  },
  headerTitle: { fontSize: 22, fontWeight: "800", textAlign: "right" },
  scroll: { padding: 16, gap: 12 },

  profileCard: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  profileInfo: { flex: 1, gap: 4 },
  profileName: { fontSize: 17, fontWeight: "700", textAlign: "right" },
  profileMeta: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  badgeText: { fontSize: 11, fontWeight: "700" },
  profileUrl: { fontSize: 11 },

  statusCard: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  statusIcon: {
    width: 36, height: 36, borderRadius: 10,
    alignItems: "center", justifyContent: "center",
  },
  statusTitle: { fontSize: 14, fontWeight: "700", textAlign: "right" },
  statusSub: { fontSize: 12, textAlign: "right" },

  sectionLabel: { fontSize: 12, fontWeight: "700", textAlign: "right", marginTop: 8, paddingHorizontal: 4 },

  settingCard: { borderRadius: 14, borderWidth: 1, overflow: "hidden" },
  settingRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 12,
    padding: 14,
  },
  settingIcon: {
    width: 32, height: 32, borderRadius: 8,
    alignItems: "center", justifyContent: "center",
  },
  settingTitle: { fontSize: 13, fontWeight: "600", textAlign: "right" },
  settingValue: { fontSize: 12, textAlign: "right" },

  editArea: {
    padding: 14,
    borderTopWidth: 1,
    flexDirection: "row-reverse",
    gap: 10,
    alignItems: "center",
  },
  editInput: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
  },
  saveBtn: { borderRadius: 10, paddingHorizontal: 16, paddingVertical: 8 },
  saveBtnText: { fontWeight: "700", fontSize: 13 },

  infoRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  infoLabel: { fontSize: 13 },
  infoValue: { fontSize: 13, fontWeight: "500" },
  separator: { height: 1, marginHorizontal: 14 },

  logoutBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 8,
  },
  logoutText: { fontSize: 15, fontWeight: "700" },

  toast: {
    position: "absolute",
    top: 0,
    left: 16,
    right: 16,
    zIndex: 100,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  toastText: { fontSize: 13, fontWeight: "600", flex: 1, textAlign: "right" },
});
