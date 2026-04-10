import React, { useState, useEffect, useRef } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator,
  Modal, Animated, Dimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { login, getServerUrl, setServerUrl as saveServerUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";

function useToast() {
  const [visible, setVisible] = useState(false);
  const [msg, setMsg] = useState("");
  const [type, setType] = useState<"error" | "success" | "warning">("error");
  const anim = useRef(new Animated.Value(0)).current;

  const show = (message: string, t: "error" | "success" | "warning" = "error") => {
    setMsg(message);
    setType(t);
    setVisible(true);
    Animated.sequence([
      Animated.timing(anim, { toValue: 1, duration: 250, useNativeDriver: true }),
      Animated.delay(2500),
      Animated.timing(anim, { toValue: 0, duration: 250, useNativeDriver: true }),
    ]).start(() => setVisible(false));
  };

  return { visible, msg, type, anim, show };
}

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
    getServerUrl().then((url) => {
      if (url) setServerUrl(url);
    });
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
    if (!clean) {
      toast.show("يرجى إدخال عنوان صحيح", "warning");
      return;
    }
    if (!clean.startsWith("http://") && !clean.startsWith("https://")) {
      clean = "https://" + clean;
    }
    setServerUrl(clean);
    await saveServerUrl(clean);
    setShowServerModal(false);
    toast.show("تم حفظ عنوان الخادم", "success");
  };

  const serverLabel = serverUrl
    ? serverUrl.replace(/^https?:\/\//, "")
    : "";

  const toastColors = { error: "#ef4444", success: "#22c55e", warning: "#f59e0b" };
  const toastIcons = { error: "close-circle" as const, success: "checkmark-circle" as const, warning: "alert-circle" as const };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>

        {toast.visible && (
          <Animated.View
            style={[
              styles.toast,
              {
                backgroundColor: toastColors[toast.type] + "18",
                borderColor: toastColors[toast.type] + "50",
                top: insets.top + 12,
                opacity: toast.anim,
                transform: [{ translateY: toast.anim.interpolate({ inputRange: [0, 1], outputRange: [-20, 0] }) }],
              },
            ]}
          >
            <Ionicons name={toastIcons[toast.type]} size={18} color={toastColors[toast.type]} />
            <Text style={[styles.toastText, { color: toastColors[toast.type] }]}>{toast.msg}</Text>
          </Animated.View>
        )}

        <View style={styles.content}>
          <View style={styles.hero}>
            <View style={[styles.logoBox, { backgroundColor: c.primary }]}>
              <Ionicons name="briefcase" size={24} color={c.textInverse} />
            </View>
            <Text style={[styles.title, { color: c.textPrimary }]}>نِـبـراس</Text>
            <Text style={[styles.subtitle, { color: c.textMuted }]}>الخبير القانوني</Text>
          </View>

          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={styles.inputGroup}>
              <View style={[styles.inputBox, { backgroundColor: c.background, borderColor: c.border }]}>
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
                <Ionicons name="person-outline" size={16} color={c.textMuted} />
              </View>

              <View style={[styles.inputBox, { backgroundColor: c.background, borderColor: c.border }]}>
                <TextInput
                  style={[styles.input, { color: c.textPrimary }]}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="كلمة المرور"
                  placeholderTextColor={c.textMuted}
                  secureTextEntry={!showPass}
                  textAlign="right"
                />
                <TouchableOpacity onPress={() => setShowPass(v => !v)}>
                  <Ionicons name={showPass ? "eye-off-outline" : "eye-outline"} size={16} color={c.textMuted} />
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity
              style={[styles.loginBtn, { backgroundColor: c.primary }, loading && { opacity: 0.6 }]}
              onPress={handleLogin}
              disabled={loading}
              activeOpacity={0.8}
            >
              {loading ? (
                <ActivityIndicator color={c.textInverse} size="small" />
              ) : (
                <Text style={[styles.loginBtnText, { color: c.textInverse }]}>تسجيل الدخول</Text>
              )}
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.serverBtn, { borderColor: serverUrl ? c.border : c.warning + "50" }]}
            onPress={openServerModal}
            activeOpacity={0.7}
          >
            <View style={[styles.dot, { backgroundColor: serverUrl ? c.success : c.warning }]} />
            <Text style={[styles.serverBtnText, { color: c.textSecondary }]} numberOfLines={1}>
              {serverLabel || "إعداد الخادم"}
            </Text>
            <Ionicons name="server-outline" size={14} color={c.textMuted} />
          </TouchableOpacity>
        </View>
      </View>

      <Modal visible={showServerModal} transparent animationType="fade">
        <TouchableOpacity style={styles.modalBg} activeOpacity={1} onPress={() => setShowServerModal(false)}>
          <TouchableOpacity activeOpacity={1} style={[styles.modal, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={styles.modalTop}>
              <TouchableOpacity onPress={() => setShowServerModal(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Ionicons name="close" size={20} color={c.textMuted} />
              </TouchableOpacity>
              <Text style={[styles.modalTitle, { color: c.textPrimary }]}>عنوان الخادم</Text>
              <View style={{ width: 20 }} />
            </View>

            <View style={[styles.inputBox, { backgroundColor: c.background, borderColor: c.border }]}>
              <TextInput
                style={[styles.input, { color: c.textPrimary, textAlign: "left" }]}
                value={tempUrl}
                onChangeText={setTempUrl}
                placeholder="example.com"
                placeholderTextColor={c.textMuted}
                autoCapitalize="none"
                keyboardType="url"
                autoFocus
              />
              <Ionicons name="globe-outline" size={16} color={c.textMuted} />
            </View>

            <TouchableOpacity
              style={[styles.loginBtn, { backgroundColor: c.primary }]}
              onPress={saveServer}
              activeOpacity={0.8}
            >
              <Text style={[styles.loginBtnText, { color: c.textInverse }]}>حفظ</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 28,
    gap: 20,
  },
  hero: { alignItems: "center", gap: 6, marginBottom: 4 },
  logoBox: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
    elevation: 8,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  title: { fontSize: 28, fontWeight: "900", letterSpacing: -0.5 },
  subtitle: { fontSize: 14, fontWeight: "500" },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 16,
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
  },
  inputGroup: { gap: 10 },
  inputBox: {
    flexDirection: "row-reverse",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    height: 48,
    gap: 10,
  },
  input: { flex: 1, fontSize: 15, height: "100%" },
  loginBtn: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    height: 48,
    elevation: 3,
  },
  loginBtnText: { fontSize: 16, fontWeight: "700" },
  serverBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: "dashed",
  },
  serverBtnText: { fontSize: 13 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  toast: {
    position: "absolute",
    left: 20,
    right: 20,
    zIndex: 100,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  toastText: { fontSize: 14, fontWeight: "600", flex: 1, textAlign: "right" },
  modalBg: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  modal: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 16,
  },
  modalTop: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
  },
  modalTitle: { fontSize: 16, fontWeight: "700" },
});
