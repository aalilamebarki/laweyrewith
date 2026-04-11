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
import { fonts } from "@/constants/colors";
import Header from "@/components/ui/Header";
import Toast, { useToast } from "@/components/ui/Toast";

function FormField({ label, required, hint, children }: {
  label: string; required?: boolean; hint?: string; children: React.ReactNode;
}) {
  const c = useColors();
  return (
    <View style={styles.field}>
      <View style={styles.fieldLabelRow}>
        <Text style={[styles.fieldLabel, { color: c.textSecondary, fontFamily: fonts.semiBold }]}>
          {label} {required && <Text style={{ color: "#ff1744" }}>*</Text>}
        </Text>
        {hint && <Text style={[styles.fieldHint, { color: c.textMuted, fontFamily: fonts.regular }]}>{hint}</Text>}
      </View>
      {children}
    </View>
  );
}

const CLIENT_TYPES = [
  { value: "individual", label: "شخص طبيعي", icon: "person-outline" as const },
  { value: "company", label: "شركة", icon: "business-outline" as const },
];

export default function AddClientScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [clientType, setClientType] = useState("individual");
  const [fullName, setFullName] = useState("");
  const [fullNameFr, setFullNameFr] = useState("");
  const [phone, setPhone] = useState("");
  const [phone2, setPhone2] = useState("");
  const [email, setEmail] = useState("");
  const [cin, setCin] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!fullName.trim()) {
      toast.show("اسم الموكل مطلوب", "warning");
      return;
    }
    setLoading(true);
    try {
      await apiRequest<{ client: any; success: boolean }>("/api/mobile/clients", {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName.trim(),
          full_name_fr: fullNameFr.trim() || undefined,
          phone: phone.trim() || undefined,
          phone2: phone2.trim() || undefined,
          email: email.trim() || undefined,
          cin: cin.trim() || undefined,
          address: address.trim() || undefined,
          notes: notes.trim() || undefined,
          client_type: clientType,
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
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: c.background }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Toast visible={toast.visible} message={toast.message} type={toast.type} />
      <Header title="موكل جديد" showBack />

      <ScrollView
        contentContainerStyle={[styles.form, { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 40 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.typeRow, { backgroundColor: c.surface, borderColor: c.border }]}>
          {CLIENT_TYPES.map(t => {
            const active = clientType === t.value;
            return (
              <TouchableOpacity
                key={t.value}
                style={[styles.typeBtn, active && { backgroundColor: c.white }]}
                onPress={() => setClientType(t.value)}
              >
                <Ionicons name={t.icon} size={15} color={active ? c.black : c.textMuted} />
                <Text style={[styles.typeBtnText, {
                  color: active ? c.black : c.textMuted,
                  fontFamily: fonts.semiBold,
                }]}>
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <FormField label="الاسم الكامل (عربي)" required>
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary, fontFamily: fonts.regular }]}
            value={fullName}
            onChangeText={setFullName}
            placeholder="الاسم الكامل للموكل"
            placeholderTextColor={c.textMuted}
            textAlign="right"
            autoFocus
          />
        </FormField>

        <FormField label="الاسم الكامل (فرنسي)" hint="Nom en français">
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary, fontFamily: fonts.regular }]}
            value={fullNameFr}
            onChangeText={setFullNameFr}
            placeholder="Nom complet en français"
            placeholderTextColor={c.textMuted}
            textAlign="left"
          />
        </FormField>

        <FormField label="رقم الهاتف الأول">
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary, fontFamily: fonts.regular }]}
            value={phone}
            onChangeText={setPhone}
            placeholder="0600000000"
            placeholderTextColor={c.textMuted}
            textAlign="right"
            keyboardType="phone-pad"
          />
        </FormField>

        <FormField label="رقم الهاتف الثاني (اختياري)">
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary, fontFamily: fonts.regular }]}
            value={phone2}
            onChangeText={setPhone2}
            placeholder="0600000000"
            placeholderTextColor={c.textMuted}
            textAlign="right"
            keyboardType="phone-pad"
          />
        </FormField>

        <FormField label="البريد الإلكتروني">
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary, fontFamily: fonts.regular }]}
            value={email}
            onChangeText={setEmail}
            placeholder="example@gmail.com"
            placeholderTextColor={c.textMuted}
            textAlign="left"
            keyboardType="email-address"
            autoCapitalize="none"
          />
        </FormField>

        <FormField label="رقم البطاقة الوطنية (CIN)">
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary, fontFamily: fonts.regular }]}
            value={cin}
            onChangeText={setCin}
            placeholder="AB123456"
            placeholderTextColor={c.textMuted}
            textAlign="right"
            autoCapitalize="characters"
          />
        </FormField>

        <FormField label="العنوان الكامل">
          <TextInput
            style={[styles.input, styles.multiInput, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary, fontFamily: fonts.regular }]}
            value={address}
            onChangeText={setAddress}
            placeholder="المدينة، الحي، الشارع..."
            placeholderTextColor={c.textMuted}
            textAlign="right"
            multiline
            numberOfLines={3}
          />
        </FormField>

        <FormField label="ملاحظات (اختياري)">
          <TextInput
            style={[styles.input, styles.multiInput, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary, fontFamily: fonts.regular }]}
            value={notes}
            onChangeText={setNotes}
            placeholder="أي معلومات إضافية..."
            placeholderTextColor={c.textMuted}
            textAlign="right"
            multiline
            numberOfLines={3}
          />
        </FormField>

        <TouchableOpacity
          style={[styles.submitBtn, { backgroundColor: c.white }, loading && { opacity: 0.6 }]}
          onPress={handleSubmit}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#000" />
          ) : (
            <>
              <Ionicons name="person-add-outline" size={18} color="#000" />
              <Text style={[styles.submitText, { fontFamily: fonts.bold }]}>حفظ الموكل</Text>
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
  typeRow: {
    flexDirection: "row-reverse",
    borderRadius: 14, borderWidth: 1, padding: 3,
  },
  typeBtn: {
    flex: 1, flexDirection: "row-reverse", alignItems: "center",
    justifyContent: "center", gap: 6, paddingVertical: 10, borderRadius: 11,
  },
  typeBtnText: { fontSize: 13 },
  field: { gap: 8 },
  fieldLabelRow: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" },
  fieldLabel: { fontSize: 12, textAlign: "right", textTransform: "uppercase", letterSpacing: 0.5 },
  fieldHint: { fontSize: 11 },
  input: {
    borderWidth: 1, borderRadius: 14, paddingHorizontal: 14,
    paddingVertical: 13, fontSize: 14,
  },
  multiInput: { minHeight: 90, textAlignVertical: "top", paddingTop: 12 },
  submitBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 17, borderRadius: 16, marginTop: 8,
  },
  submitText: { color: "#000", fontSize: 16 },
});
