import React, { useState, useEffect } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator,
  Alert, Modal, Dimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { login, getServerUrl, setServerUrl as saveServerUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";

const { height: SCREEN_H } = Dimensions.get("window");

export default function LoginScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { signIn } = useAuth();

  const [serverUrl, setServerUrl] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showServerModal, setShowServerModal] = useState(false);
  const [tempUrl, setTempUrl] = useState("");

  useEffect(() => {
    getServerUrl().then((url) => {
      if (url) setServerUrl(url);
    });
  }, []);

  const handleLogin = async () => {
    if (!serverUrl.trim()) {
      setShowServerModal(true);
      return;
    }
    if (!email.trim() || !password.trim()) {
      Alert.alert("تنبيه", "يرجى ملء جميع الحقول");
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
      Alert.alert("خطأ في تسجيل الدخول", err.message || "تحقق من البيانات وعنوان الخادم");
    } finally {
      setLoading(false);
    }
  };

  const openServerModal = () => {
    setTempUrl(serverUrl);
    setShowServerModal(true);
  };

  const saveServer = async () => {
    const clean = tempUrl.trim().replace(/\/+$/, "");
    setServerUrl(clean);
    if (clean) await saveServerUrl(clean);
    setShowServerModal(false);
  };

  const serverDisplay = serverUrl
    ? serverUrl.replace(/^https?:\/\//, "")
    : "اضغط لإعداد الاتصال";

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={[styles.container, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>

        <View style={styles.hero}>
          <View style={[styles.logoCircle, { backgroundColor: c.primary }]}>
            <Ionicons name="briefcase" size={30} color={c.textInverse} />
          </View>
          <View style={styles.titleWrap}>
            <Text style={[styles.appName, { color: c.textPrimary }]}>نِـبـراس</Text>
            <Text style={[styles.appSub, { color: c.textSecondary }]}>الخبير القانوني</Text>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.serverBar, { backgroundColor: c.surface, borderColor: serverUrl ? c.success + "40" : c.warning + "40" }]}
          onPress={openServerModal}
          activeOpacity={0.7}
        >
          <Ionicons name="settings-outline" size={16} color={serverUrl ? c.success : c.warning} />
          <Text style={[styles.serverText, { color: serverUrl ? c.textSecondary : c.warning }]} numberOfLines={1}>
            {serverDisplay}
          </Text>
          <View style={[styles.statusDot, { backgroundColor: serverUrl ? c.success : c.warning }]} />
        </TouchableOpacity>

        <View style={[styles.form, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text style={[styles.formTitle, { color: c.textPrimary }]}>تسجيل الدخول</Text>

          <View style={styles.field}>
            <View style={[styles.inputWrap, { backgroundColor: c.background, borderColor: c.border }]}>
              <TextInput
                style={[styles.input, { color: c.textPrimary }]}
                value={email}
                onChangeText={setEmail}
                placeholder="البريد الإلكتروني"
                placeholderTextColor={c.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                textAlign="right"
              />
              <Ionicons name="mail-outline" size={17} color={c.textMuted} style={styles.inputIcon} />
            </View>
          </View>

          <View style={styles.field}>
            <View style={[styles.inputWrap, { backgroundColor: c.background, borderColor: c.border }]}>
              <TextInput
                style={[styles.input, { color: c.textPrimary }]}
                value={password}
                onChangeText={setPassword}
                placeholder="كلمة المرور"
                placeholderTextColor={c.textMuted}
                secureTextEntry={!showPass}
                textAlign="right"
              />
              <TouchableOpacity onPress={() => setShowPass(v => !v)} style={styles.inputIcon}>
                <Ionicons name={showPass ? "eye-off-outline" : "eye-outline"} size={17} color={c.textMuted} />
              </TouchableOpacity>
            </View>
          </View>

          <TouchableOpacity
            style={[styles.btn, { backgroundColor: c.primary }, loading && styles.btnDisabled]}
            onPress={handleLogin}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color={c.textInverse} size="small" />
            ) : (
              <Text style={[styles.btnText, { color: c.textInverse }]}>دخول</Text>
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.footer}>
          <Ionicons name="shield-checkmark-outline" size={12} color={c.textMuted} />
          <Text style={[styles.footerText, { color: c.textMuted }]}>اتصال آمن ومشفر</Text>
        </View>
      </View>

      <Modal visible={showServerModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setShowServerModal(false)}>
                <Ionicons name="close" size={22} color={c.textMuted} />
              </TouchableOpacity>
              <Text style={[styles.modalTitle, { color: c.textPrimary }]}>إعداد الخادم</Text>
              <View style={{ width: 22 }} />
            </View>

            <Text style={[styles.modalDesc, { color: c.textSecondary }]}>
              أدخل عنوان خادم نِـبـراس الخاص بمكتبك
            </Text>

            <View style={[styles.inputWrap, { backgroundColor: c.background, borderColor: c.border }]}>
              <TextInput
                style={[styles.input, { color: c.textPrimary }]}
                value={tempUrl}
                onChangeText={setTempUrl}
                placeholder="example.com"
                placeholderTextColor={c.textMuted}
                autoCapitalize="none"
                keyboardType="url"
                textAlign="left"
                autoFocus
              />
              <Ionicons name="globe-outline" size={17} color={c.textMuted} style={styles.inputIcon} />
            </View>

            <TouchableOpacity
              style={[styles.btn, { backgroundColor: c.primary }]}
              onPress={saveServer}
              activeOpacity={0.85}
            >
              <Text style={[styles.btnText, { color: c.textInverse }]}>حفظ</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: "center",
  },
  hero: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 14,
    marginBottom: 20,
    alignSelf: "center",
  },
  logoCircle: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  titleWrap: { alignItems: "flex-end" },
  appName: { fontSize: 26, fontWeight: "800", letterSpacing: -0.5 },
  appSub: { fontSize: 13, fontWeight: "500", marginTop: -2 },
  serverBar: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 16,
  },
  serverText: { flex: 1, fontSize: 13, textAlign: "right" },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  form: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 14,
    elevation: 4,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  formTitle: { fontSize: 18, fontWeight: "800", textAlign: "right" },
  field: { gap: 6 },
  inputWrap: {
    flexDirection: "row-reverse",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    height: 48,
  },
  inputIcon: { marginLeft: 8 },
  input: { flex: 1, fontSize: 15, height: "100%" },
  btn: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    height: 50,
    marginTop: 2,
    elevation: 4,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  btnDisabled: { opacity: 0.65 },
  btnText: { fontSize: 17, fontWeight: "800" },
  footer: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    marginTop: 16,
  },
  footerText: { fontSize: 11 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 28,
  },
  modalContent: {
    width: "100%",
    borderRadius: 20,
    borderWidth: 1,
    padding: 22,
    gap: 16,
  },
  modalHeader: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
  },
  modalTitle: { fontSize: 17, fontWeight: "700" },
  modalDesc: { fontSize: 13, textAlign: "right", lineHeight: 20 },
});
