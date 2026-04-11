import React, { useState, useEffect } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator,
  Modal,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { login, getServerUrl, setServerUrl as saveServerUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";
import { fonts } from "@/constants/colors";
import Toast, { useToast } from "@/components/ui/Toast";

export default function LoginScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { signIn } = useAuth();
  const toast = useToast();

  const [serverUrl, setServerUrl] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showServerModal, setShowServerModal] = useState(false);
  const [tempUrl, setTempUrl] = useState("");

  useEffect(() => {
    getServerUrl().then((url) => { if (url) setServerUrl(url); });
  }, []);

  const handleLogin = async () => {
    if (!serverUrl.trim()) {
      toast.show("يرجى إعداد عنوان الخادم أولاً", "warning");
      setShowServerModal(true);
      return;
    }
    if (!email.trim() || !password.trim()) {
      toast.show("يرجى ملء جميع الحقول", "warning");
      return;
    }
    setLoading(true);
    try {
      let cleanUrl = serverUrl.trim();
      if (!cleanUrl.startsWith("http://") && !cleanUrl.startsWith("https://")) {
        cleanUrl = "https://" + cleanUrl;
      }
      const { token } = await login(cleanUrl, email.trim(), password.trim());
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      signIn(token, cleanUrl);
      router.replace("/(app)");
    } catch (err: any) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      toast.show(err.message || "تحقق من البيانات وعنوان الخادم", "error");
    } finally {
      setLoading(false);
    }
  };

  const openServerModal = () => {
    setTempUrl(serverUrl.replace(/^https?:\/\//, ""));
    setShowServerModal(true);
  };

  const saveServer = async () => {
    let clean = tempUrl.trim().replace(/\/+$/, "");
    if (!clean) { toast.show("يرجى إدخال عنوان صحيح", "warning"); return; }
    if (!clean.startsWith("http://") && !clean.startsWith("https://")) clean = "https://" + clean;
    setServerUrl(clean);
    await saveServerUrl(clean);
    setShowServerModal(false);
    toast.show("تم حفظ عنوان الخادم", "success");
  };

  const serverLabel = serverUrl ? serverUrl.replace(/^https?:\/\//, "") : "";

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Toast visible={toast.visible} message={toast.message} type={toast.type} />

      <View style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.content}>
          <View style={styles.hero}>
            <View style={styles.logoContainer}>
              <View style={[styles.logoOuter, { borderColor: c.borderLight }]}>
                <View style={[styles.logoInner, { backgroundColor: c.white }]}>
                  <Ionicons name="briefcase" size={28} color={c.black} />
                </View>
              </View>
            </View>
            <Text style={[styles.appName, { color: c.textPrimary, fontFamily: fonts.bold }]}>نِـبـراس</Text>
            <Text style={[styles.appNameFr, { color: c.textSecondary, fontFamily: fonts.light }]}>
              NIBRAS – Elite Juris
            </Text>
            <Text style={[styles.appTag, { color: c.textMuted, fontFamily: fonts.regular }]}>
              الخبير القانوني
            </Text>
          </View>

          <View style={[styles.formCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={styles.inputGroup}>
              <View style={[styles.inputBox, { backgroundColor: c.background, borderColor: c.border }]}>
                <TextInput
                  style={[styles.input, { color: c.textPrimary, fontFamily: fonts.regular }]}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="البريد الإلكتروني"
                  placeholderTextColor={c.textMuted}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  textAlign="right"
                />
                <View style={[styles.inputIcon, { backgroundColor: c.surfaceElevated }]}>
                  <Ionicons name="mail-outline" size={14} color={c.textMuted} />
                </View>
              </View>

              <View style={[styles.inputBox, { backgroundColor: c.background, borderColor: c.border }]}>
                <TextInput
                  style={[styles.input, { color: c.textPrimary, fontFamily: fonts.regular }]}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="كلمة المرور"
                  placeholderTextColor={c.textMuted}
                  secureTextEntry={!showPass}
                  textAlign="right"
                />
                <TouchableOpacity
                  onPress={() => setShowPass(v => !v)}
                  style={[styles.inputIcon, { backgroundColor: c.surfaceElevated }]}
                >
                  <Ionicons name={showPass ? "eye-off-outline" : "eye-outline"} size={14} color={c.textMuted} />
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity
              style={[styles.loginBtn, { backgroundColor: c.white }, loading && { opacity: 0.6 }]}
              onPress={handleLogin}
              disabled={loading}
              activeOpacity={0.8}
            >
              {loading ? (
                <ActivityIndicator color="#000" size="small" />
              ) : (
                <Text style={[styles.loginBtnText, { fontFamily: fonts.bold }]}>تسجيل الدخول</Text>
              )}
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.serverBtn, { borderColor: serverUrl ? c.border : c.warningBg }]}
            onPress={openServerModal}
            activeOpacity={0.7}
          >
            <View style={[styles.dot, { backgroundColor: serverUrl ? c.success : c.warning }]} />
            <Text style={[styles.serverBtnText, { color: c.textSecondary, fontFamily: fonts.medium }]} numberOfLines={1}>
              {serverLabel || "إعداد عنوان الخادم"}
            </Text>
            <Ionicons name="server-outline" size={13} color={c.textMuted} />
          </TouchableOpacity>
        </View>
      </View>

      <Modal visible={showServerModal} transparent animationType="fade">
        <TouchableOpacity
          style={styles.modalBg}
          activeOpacity={1}
          onPress={() => setShowServerModal(false)}
        >
          <TouchableOpacity
            activeOpacity={1}
            style={[styles.modal, { backgroundColor: c.surface, borderColor: c.border }]}
          >
            <View style={styles.modalTop}>
              <TouchableOpacity onPress={() => setShowServerModal(false)} hitSlop={10}>
                <Ionicons name="close" size={20} color={c.textMuted} />
              </TouchableOpacity>
              <Text style={[styles.modalTitle, { color: c.textPrimary, fontFamily: fonts.bold }]}>
                عنوان الخادم
              </Text>
              <View style={{ width: 20 }} />
            </View>

            <Text style={[styles.modalHint, { color: c.textMuted, fontFamily: fonts.regular }]}>
              أدخل عنوان خادم نِبراس (Replit أو مجال مخصص)
            </Text>

            <View style={[styles.inputBox, { backgroundColor: c.background, borderColor: c.border }]}>
              <TextInput
                style={[styles.input, { color: c.textPrimary, textAlign: "left", fontFamily: fonts.regular }]}
                value={tempUrl}
                onChangeText={setTempUrl}
                placeholder="example.replit.app"
                placeholderTextColor={c.textMuted}
                autoCapitalize="none"
                keyboardType="url"
                autoFocus
              />
              <Ionicons name="globe-outline" size={16} color={c.textMuted} />
            </View>

            <TouchableOpacity
              style={[styles.loginBtn, { backgroundColor: c.white }]}
              onPress={saveServer}
              activeOpacity={0.8}
            >
              <Text style={[styles.loginBtnText, { fontFamily: fonts.bold }]}>حفظ</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flex: 1, justifyContent: "center", paddingHorizontal: 24, gap: 20 },
  hero: { alignItems: "center", gap: 6, marginBottom: 8 },
  logoContainer: { marginBottom: 8 },
  logoOuter: {
    width: 80, height: 80, borderRadius: 40,
    borderWidth: 1, alignItems: "center", justifyContent: "center",
  },
  logoInner: {
    width: 58, height: 58, borderRadius: 29,
    alignItems: "center", justifyContent: "center",
  },
  appName: { fontSize: 36, letterSpacing: -1 },
  appNameFr: { fontSize: 13, letterSpacing: 2 },
  appTag: { fontSize: 14, letterSpacing: 0.3 },
  formCard: {
    borderRadius: 20, borderWidth: 1, padding: 20, gap: 14,
  },
  inputGroup: { gap: 10 },
  inputBox: {
    flexDirection: "row-reverse", alignItems: "center",
    borderRadius: 14, borderWidth: 1, paddingHorizontal: 4, height: 52, gap: 8,
    paddingLeft: 14,
  },
  input: { flex: 1, fontSize: 15, height: "100%" },
  inputIcon: {
    width: 38, height: 38, borderRadius: 10,
    alignItems: "center", justifyContent: "center",
  },
  loginBtn: {
    alignItems: "center", justifyContent: "center",
    borderRadius: 14, height: 52,
  },
  loginBtnText: { fontSize: 16, color: "#000000" },
  serverBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 13, borderRadius: 14, borderWidth: 1, borderStyle: "dashed",
  },
  serverBtnText: { fontSize: 13 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  modalBg: {
    flex: 1, backgroundColor: "rgba(0,0,0,0.8)",
    justifyContent: "center", paddingHorizontal: 24,
  },
  modal: { borderRadius: 20, borderWidth: 1, padding: 20, gap: 14 },
  modalTop: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between",
  },
  modalTitle: { fontSize: 16 },
  modalHint: { fontSize: 12, textAlign: "right" },
});
