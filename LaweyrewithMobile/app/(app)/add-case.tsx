import React, { useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  Platform, ScrollView, ActivityIndicator, KeyboardAvoidingView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { useColors } from "@/hooks/useColors";
import Header from "@/components/ui/Header";
import Toast, { useToast } from "@/components/ui/Toast";

const CASE_TYPES = [
  "مدني", "جنائي", "إداري", "أسري", "عقاري", "تجاري",
  "شغلي", "استئنافي", "دستوري", "المسؤولية التقصيرية",
  "المدني المتنوع", "النسب", "الرجوع لبيت الزوجية", "جنحي استئنافي تلبسي",
];

const COURTS = [
  "المحكمة الابتدائية بالرباط",
  "المحكمة الابتدائية بسلا",
  "المحكمة الابتدائية بتمارة",
  "المحكمة الابتدائية بالرماني",
  "محكمة الاستئناف بالرباط",
  "المحكمة الابتدائية بالدار البيضاء",
  "محكمة الاستئناف بالدار البيضاء",
  "المحكمة التجارية بالرباط",
  "المحكمة الإدارية بالرباط",
];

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

function PickerSheet({ options, selected, onSelect, placeholder }: {
  options: string[]; selected: string; onSelect: (v: string) => void; placeholder: string;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  return (
    <>
      <TouchableOpacity
        style={[styles.picker, { backgroundColor: c.surface, borderColor: c.border }]}
        onPress={() => setOpen(!open)}
      >
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={14} color={c.textMuted} />
        <Text style={[styles.pickerText, { color: selected ? c.textPrimary : c.textHint }]} numberOfLines={1}>
          {selected || placeholder}
        </Text>
      </TouchableOpacity>
      {open && (
        <View style={[styles.dropDown, { backgroundColor: c.surface, borderColor: c.border }]}>
          <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled>
            {options.map((opt) => (
              <TouchableOpacity
                key={opt}
                style={[styles.dropItem, selected === opt && { backgroundColor: c.primaryMuted }]}
                onPress={() => { onSelect(opt); setOpen(false); }}
              >
                <Text style={[styles.dropItemText, { color: selected === opt ? c.textPrimary : c.textSecondary }]}>
                  {opt}
                </Text>
                {selected === opt && <Ionicons name="checkmark" size={14} color={c.textPrimary} />}
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
    </>
  );
}

export default function AddCaseScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ client_id?: string; client_name?: string }>();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [title, setTitle] = useState("");
  const [caseNumber, setCaseNumber] = useState("");
  const [court, setCourt] = useState("");
  const [caseType, setCaseType] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!title.trim()) {
      toast.show("عنوان الملف مطلوب", "warning");
      return;
    }
    setLoading(true);
    try {
      await apiRequest("/api/mobile/cases", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          case_number: caseNumber.trim() || undefined,
          court: court || undefined,
          case_type: caseType || undefined,
          client_id: params.client_id || undefined,
        }),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/mobile/cases"] });
      if (params.client_id) {
        queryClient.invalidateQueries({ queryKey: ["/api/mobile/clients", params.client_id] });
      }
      toast.show("تم إنشاء الملف بنجاح", "success");
      setTimeout(() => router.back(), 800);
    } catch (err: any) {
      toast.show(err.message || "فشل إنشاء الملف", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={[styles.container, { backgroundColor: c.background }]} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Toast visible={toast.visible} message={toast.message} type={toast.type} />
      <Header title="ملف قضائي جديد" showBack />

      <ScrollView
        contentContainerStyle={[styles.form, { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 40 }]}
        keyboardShouldPersistTaps="handled"
      >
        {params.client_name && (
          <View style={[styles.clientBadge, { backgroundColor: c.primaryMuted, borderColor: c.borderLight }]}>
            <Ionicons name="person-outline" size={14} color={c.textPrimary} />
            <Text style={[styles.clientBadgeText, { color: c.textPrimary }]}>{params.client_name}</Text>
          </View>
        )}

        <FormField label="عنوان الملف" required>
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary }]}
            value={title}
            onChangeText={setTitle}
            placeholder="مثال: ملف نفقة - عائشة بنعلي"
            placeholderTextColor={c.textHint}
            textAlign="right"
            multiline
          />
        </FormField>

        <FormField label="رقم الملف">
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary }]}
            value={caseNumber}
            onChangeText={setCaseNumber}
            placeholder="مثال: 192/1645/2026"
            placeholderTextColor={c.textHint}
            textAlign="right"
          />
        </FormField>

        <FormField label="المحكمة">
          <PickerSheet options={COURTS} selected={court} onSelect={setCourt} placeholder="اختر المحكمة..." />
        </FormField>

        <FormField label="نوع القضية">
          <PickerSheet options={CASE_TYPES} selected={caseType} onSelect={setCaseType} placeholder="اختر نوع القضية..." />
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
              <Ionicons name="checkmark-circle-outline" size={18} color="#000" />
              <Text style={styles.submitText}>حفظ الملف</Text>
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
  clientBadge: {
    flexDirection: "row-reverse", alignItems: "center", gap: 6,
    padding: 12, borderRadius: 12, borderWidth: 1,
  },
  clientBadgeText: { fontSize: 14, fontWeight: "600" },
  field: { gap: 6 },
  fieldLabel: { fontSize: 13, fontWeight: "600", textAlign: "right" },
  input: {
    borderWidth: 1, borderRadius: 12, paddingHorizontal: 14,
    paddingVertical: 12, fontSize: 14, minHeight: 48,
  },
  picker: {
    borderWidth: 1, borderRadius: 12, paddingHorizontal: 14,
    paddingVertical: 14, flexDirection: "row-reverse",
    alignItems: "center", justifyContent: "space-between",
  },
  pickerText: { fontSize: 14, flex: 1, textAlign: "right" },
  dropDown: { borderWidth: 1, borderRadius: 12, marginTop: 2, overflow: "hidden" },
  dropItem: {
    flexDirection: "row-reverse", alignItems: "center",
    justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 12,
  },
  dropItemText: { fontSize: 14 },
  submitBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 16, borderRadius: 14, marginTop: 8,
    backgroundColor: "#ffffff",
  },
  submitText: { color: "#000", fontSize: 16, fontWeight: "700" },
});
