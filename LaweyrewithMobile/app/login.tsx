import React, { useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator,
  Alert,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { login } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";

export default function LoginScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { signIn } = useAuth();

  const [serverUrl, setServerUrl] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!serverUrl.trim() || !email.trim() || !password.trim()) {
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

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.container, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 32 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Hero */}
        <View style={styles.hero}>
          <View style={[styles.heroBg, { backgroundColor: c.primary + "10" }]} />
          <View style={[styles.heroBgSmall, { backgroundColor: c.primary + "08" }]} />
          <View style={[styles.logoCircle, { backgroundColor: c.primary }]}>
            <Ionicons name="briefcase" size={38} color="#fff" />
          </View>
          <Text style={[styles.appName, { color: c.textPrimary }]}>نِـبـراس - الخبير القانوني</Text>
          <View style={[styles.subtitleWrap, { backgroundColor: c.primary + "18", borderColor: c.primary + "30" }]}>
            <Ionicons name="phone-portrait-outline" size={12} color={c.primary} />
            <Text style={[styles.subtitle, { color: c.primary }]}>الماسح القانوني المحمول</Text>
          </View>
        </View>

        {/* Form Card */}
        <View style={[styles.form, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text style={[styles.formTitle, { color: c.textPrimary }]}>مرحباً بك</Text>
          <Text style={[styles.formSub, { color: c.textMuted }]}>أدخل بيانات حسابك للمتابعة</Text>

          <View style={styles.divider} />

          <InputField
            icon="globe-outline"
            label="عنوان الخادم"
            value={serverUrl}
            onChangeText={setServerUrl}
            placeholder="laweyrewith.growhubtips.com"
            keyboardType="url"
            c={c}
          />

          <InputField
            icon="mail-outline"
            label="البريد الإلكتروني"
            value={email}
            onChangeText={setEmail}
            placeholder="lawyer@office.com"
            keyboardType="email-address"
            c={c}
          />

          <View style={styles.field}>
            <Text style={[styles.label, { color: c.textSecondary }]}>كلمة المرور</Text>
            <View style={[styles.inputWrap, { backgroundColor: c.background, borderColor: c.border }]}>
              <TextInput
                style={[styles.input, { color: c.textPrimary }]}
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={c.textMuted}
                secureTextEntry={!showPass}
                textAlign="right"
              />
              <TouchableOpacity onPress={() => setShowPass(v => !v)} style={styles.eyeBtn}>
                <Ionicons name={showPass ? "eye-off-outline" : "eye-outline"} size={18} color={c.textMuted} />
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
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <>
                <Ionicons name="arrow-back" size={20} color="#fff" />
                <Text style={styles.btnText}>تسجيل الدخول</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.hintWrap}>
          <Ionicons name="shield-checkmark-outline" size={13} color={c.textMuted} />
          <Text style={[styles.hint, { color: c.textMuted }]}>
            استخدم بيانات حسابك في نظام نِـبـراس - الخبير القانوني
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function InputField({ icon, label, value, onChangeText, placeholder, keyboardType, c }: any) {
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: c.textSecondary }]}>{label}</Text>
      <View style={[styles.inputWrap, { backgroundColor: c.background, borderColor: c.border }]}>
        <TextInput
          style={[styles.input, { color: c.textPrimary }]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={c.textMuted}
          autoCapitalize="none"
          keyboardType={keyboardType}
          textAlign="right"
        />
        <View style={styles.inputIconWrap}>
          <Ionicons name={icon} size={17} color={c.textMuted} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, paddingHorizontal: 20, alignItems: "center" },
  hero: {
    alignItems: "center",
    marginBottom: 28,
    gap: 12,
    paddingVertical: 32,
    width: "100%",
    position: "relative",
  },
  heroBg: {
    position: "absolute",
    width: 280,
    height: 280,
    borderRadius: 140,
    top: -40,
    alignSelf: "center",
  },
  heroBgSmall: {
    position: "absolute",
    width: 180,
    height: 180,
    borderRadius: 90,
    top: 20,
    alignSelf: "center",
  },
  logoCircle: {
    width: 90,
    height: 90,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#3b82f6",
    shadowOpacity: 0.4,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  appName: { fontSize: 30, fontWeight: "800", letterSpacing: -0.5 },
  subtitleWrap: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
  },
  subtitle: { fontSize: 12, fontWeight: "600" },
  form: {
    width: "100%",
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
    gap: 14,
    marginBottom: 16,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  formTitle: { fontSize: 20, fontWeight: "800", textAlign: "right" },
  formSub: { fontSize: 13, textAlign: "right", marginTop: -6 },
  divider: { height: 1, backgroundColor: "#334155", marginVertical: 4 },
  field: { gap: 7 },
  label: { fontSize: 13, fontWeight: "600", textAlign: "right" },
  inputWrap: {
    flexDirection: "row-reverse",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    height: 50,
  },
  inputIconWrap: { marginLeft: 10 },
  eyeBtn: { marginLeft: 10, padding: 2 },
  input: { flex: 1, fontSize: 15, height: "100%" },
  btn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    height: 54,
    gap: 10,
    marginTop: 6,
    shadowColor: "#3b82f6",
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  btnDisabled: { opacity: 0.65 },
  btnText: { fontSize: 17, fontWeight: "800", color: "#fff" },
  hintWrap: { flexDirection: "row-reverse", alignItems: "center", gap: 5 },
  hint: { fontSize: 12 },
});
