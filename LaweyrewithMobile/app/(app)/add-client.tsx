import React, { useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  Platform, ScrollView, Alert, ActivityIndicator, KeyboardAvoidingView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { useColors } from "@/hooks/useColors";

function FormField({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: c.textSecondary }]}>
        {label} {required && <Text style={{ color: "#ef4444" }}>*</Text>}
      </Text>
      {children}
    </View>
  );
}

export default function AddClientScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [cin, setCin] = useState("");
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!fullName.trim()) {
      Alert.alert("تنبيه", "اسم الموكل مطلوب");
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ client: any; success: boolean }>("/api/mobile/clients", {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName.trim(),
          phone: phone.trim() || undefined,
          email: email.trim() || undefined,
          cin: cin.trim() || undefined,
          address: address.trim() || undefined,
        }),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/mobile/clients"] });
      Alert.alert("تم", `تم إضافة الموكل "${fullName}" بنجاح`, [
        {
          text: "إضافة ملف له",
          onPress: () => router.replace({
            pathname: "/(app)/add-case",
            params: { client_id: res.client?.id, client_name: fullName.trim() },
          }),
        },
        { text: "العودة", onPress: () => router.back() },
      ]);
    } catch (err: any) {
      Alert.alert("خطأ", err.message || "فشل إضافة الموكل");
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: c.background }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={[styles.header, { paddingTop: topPad + 8, backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-forward" size={22} color={c.primary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: c.textPrimary }]}>موكل جديد</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.form, { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 40 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.iconWrap, { backgroundColor: c.primary + "18" }]}>
          <Ionicons name="person-add-outline" size={32} color={c.primary} />
        </View>

        <FormField label="الاسم الكامل" required>
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary }]}
            value={fullName}
            onChangeText={setFullName}
            placeholder="الاسم الكامل للموكل"
            placeholderTextColor={c.textMuted}
            textAlign="right"
            autoFocus
          />
        </FormField>

        <FormField label="رقم الهاتف">
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary }]}
            value={phone}
            onChangeText={setPhone}
            placeholder="0600000000"
            placeholderTextColor={c.textMuted}
            textAlign="right"
            keyboardType="phone-pad"
          />
        </FormField>

        <FormField label="البريد الإلكتروني">
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary }]}
            value={email}
            onChangeText={setEmail}
            placeholder="example@gmail.com"
            placeholderTextColor={c.textMuted}
            textAlign="left"
            keyboardType="email-address"
            autoCapitalize="none"
          />
        </FormField>

        <FormField label="رقم البطاقة الوطنية">
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary }]}
            value={cin}
            onChangeText={setCin}
            placeholder="AB123456"
            placeholderTextColor={c.textMuted}
            textAlign="right"
            autoCapitalize="characters"
          />
        </FormField>

        <FormField label="العنوان">
          <TextInput
            style={[styles.input, styles.multiInput, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary }]}
            value={address}
            onChangeText={setAddress}
            placeholder="العنوان الكامل"
            placeholderTextColor={c.textMuted}
            textAlign="right"
            multiline
            numberOfLines={3}
          />
        </FormField>

        <TouchableOpacity
          style={[styles.submitBtn, { backgroundColor: loading ? c.primaryDark : c.primary, opacity: loading ? 0.7 : 1 }]}
          onPress={handleSubmit}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Ionicons name="person-add-outline" size={20} color="#fff" />
              <Text style={styles.submitText}>حفظ الموكل</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1,
    flexDirection: "row-reverse", alignItems: "center", gap: 8,
  },
  backBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  headerTitle: { flex: 1, fontSize: 18, fontWeight: "700", textAlign: "right" },
  form: { padding: 16, gap: 16 },
  iconWrap: { alignSelf: "center", width: 70, height: 70, borderRadius: 35, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  field: { gap: 6 },
  fieldLabel: { fontSize: 13, fontWeight: "600", textAlign: "right" },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 13, fontSize: 14 },
  multiInput: { minHeight: 80, textAlignVertical: "top", paddingTop: 12 },
  submitBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 16, borderRadius: 14, marginTop: 8,
  },
  submitText: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
