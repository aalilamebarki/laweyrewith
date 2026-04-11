import React, { useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  Platform, ScrollView, ActivityIndicator, KeyboardAvoidingView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { useColors } from "@/hooks/useColors";
import Header from "@/components/ui/Header";
import Toast, { useToast } from "@/components/ui/Toast";

function FormField({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: c.textSecondary }]}>
        {label} {required && <Text style={{ color: "#ff1744" }}>*</Text>}
      </Text>
      {children}
    </View>
  );
}

export default function AddClientScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [fullName, setFullName] = useState("");
  const [fullNameFr, setFullNameFr] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [cin, setCin] = useState("");
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!fullName.trim()) {
      toast.show("اسم الموكل مطلوب", "warning");
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ client: any; success: boolean }>("/api/mobile/clients", {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName.trim(),
          full_name_fr: fullNameFr.trim() || undefined,
          phone: phone.trim() || undefined,
          email: email.trim() || undefined,
          cin: cin.trim() || undefined,
          address: address.trim() || undefined,
        }),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/mobile/clients"] });
      toast.show(`تم إضافة "${fullName}"`, "success");
      setTimeout(() => router.back(), 800);
    } catch (err: any) {
      toast.show(err.message || "فشل إضافة الموكل", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={[styles.container, { backgroundColor: c.background }]} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Toast visible={toast.visible} message={toast.message} type={toast.type} />
      <Header title="موكل جديد" showBack />

      <ScrollView
        contentContainerStyle={[styles.form, { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 40 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.iconWrap, { borderColor: c.borderLight }]}>
          <Ionicons name="person-add-outline" size={28} color={c.textPrimary} />
        </View>

        <FormField label="الاسم الكامل (عربي)" required>
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary }]}
            value={fullName}
            onChangeText={setFullName}
            placeholder="الاسم الكامل للموكل"
            placeholderTextColor={c.textHint}
            textAlign="right"
            autoFocus
          />
        </FormField>

        <FormField label="الاسم الكامل (فرنسي)">
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary }]}
            value={fullNameFr}
            onChangeText={setFullNameFr}
            placeholder="Nom complet en français"
            placeholderTextColor={c.textHint}
            textAlign="left"
          />
        </FormField>

        <FormField label="رقم الهاتف">
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary }]}
            value={phone}
            onChangeText={setPhone}
            placeholder="0600000000"
            placeholderTextColor={c.textHint}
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
            placeholderTextColor={c.textHint}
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
            placeholderTextColor={c.textHint}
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
            placeholderTextColor={c.textHint}
            textAlign="right"
            multiline
            numberOfLines={3}
          />
        </FormField>

        <TouchableOpacity
          style={[styles.submitBtn, loading && { opacity: 0.6 }]}
          onPress={handleSubmit}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#000" />
          ) : (
            <>
              <Ionicons name="person-add-outline" size={18} color="#000" />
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
  form: { padding: 16, gap: 16 },
  iconWrap: {
    alignSelf: "center", width: 64, height: 64, borderRadius: 32,
    borderWidth: 1, alignItems: "center", justifyContent: "center", marginBottom: 4,
  },
  field: { gap: 6 },
  fieldLabel: { fontSize: 13, fontWeight: "600", textAlign: "right" },
  input: {
    borderWidth: 1, borderRadius: 12, paddingHorizontal: 14,
    paddingVertical: 13, fontSize: 14,
  },
  multiInput: { minHeight: 80, textAlignVertical: "top", paddingTop: 12 },
  submitBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 16, borderRadius: 14, marginTop: 8,
    backgroundColor: "#ffffff",
  },
  submitText: { color: "#000", fontSize: 16, fontWeight: "700" },
});
