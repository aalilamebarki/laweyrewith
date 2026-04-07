import React, { useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  Platform, ScrollView, Alert, ActivityIndicator, KeyboardAvoidingView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { useColors } from "@/hooks/useColors";

const CASE_TYPES = [
  "مدني", "جنائي", "إداري", "أسري", "عقاري", "تجاري",
  "شغلي", "استئنافي", "دستوري", "المسؤولية التقصيرية",
  "المدني المتنوع", "النسب", "الرجوع لبيت الزوجية", "عقاري", "جنحي استئنافي تلبسي",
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
        {label} {required && <Text style={{ color: "#ef4444" }}>*</Text>}
      </Text>
      {children}
    </View>
  );
}

function PickerSheet({ options, selected, onSelect, placeholder }: {
  options: string[];
  selected: string;
  onSelect: (v: string) => void;
  placeholder: string;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  return (
    <>
      <TouchableOpacity
        style={[styles.picker, { backgroundColor: c.surface, borderColor: c.border }]}
        onPress={() => setOpen(!open)}
      >
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={c.textMuted} />
        <Text style={[styles.pickerText, { color: selected ? c.textPrimary : c.textMuted }]} numberOfLines={1}>
          {selected || placeholder}
        </Text>
      </TouchableOpacity>
      {open && (
        <View style={[styles.dropDown, { backgroundColor: c.surface, borderColor: c.border }]}>
          <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled>
            {options.map((opt) => (
              <TouchableOpacity
                key={opt}
                style={[styles.dropItem, selected === opt && { backgroundColor: c.primary + "18" }]}
                onPress={() => { onSelect(opt); setOpen(false); }}
              >
                <Text style={[styles.dropItemText, { color: selected === opt ? c.primary : c.textPrimary }]}>
                  {opt}
                </Text>
                {selected === opt && <Ionicons name="checkmark" size={16} color={c.primary} />}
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
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const [title, setTitle] = useState("");
  const [caseNumber, setCaseNumber] = useState("");
  const [court, setCourt] = useState("");
  const [caseType, setCaseType] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!title.trim()) {
      Alert.alert("تنبيه", "عنوان الملف مطلوب");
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
      Alert.alert("تم", "تم إنشاء الملف بنجاح", [
        { text: "حسناً", onPress: () => router.back() },
      ]);
    } catch (err: any) {
      Alert.alert("خطأ", err.message || "فشل إنشاء الملف");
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
        <TouchableOpacity style={[styles.backBtn, { backgroundColor: c.border + "80" }]} onPress={() => router.back()}>
          <Ionicons name="arrow-forward" size={20} color={c.textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Ionicons name="briefcase" size={18} color={c.primary} />
          <Text style={[styles.headerTitle, { color: c.textPrimary }]}>ملف قضائي جديد</Text>
        </View>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.form, { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 40 }]}
        keyboardShouldPersistTaps="handled"
      >
        {params.client_name ? (
          <View style={[styles.clientBadge, { backgroundColor: c.primary + "18", borderColor: c.primary + "40" }]}>
            <Ionicons name="person-outline" size={14} color={c.primary} />
            <Text style={[styles.clientBadgeText, { color: c.primary }]}>{params.client_name}</Text>
          </View>
        ) : null}

        <FormField label="عنوان الملف" required>
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary }]}
            value={title}
            onChangeText={setTitle}
            placeholder="مثال: ملف نفقة - عائشة بنعلي"
            placeholderTextColor={c.textMuted}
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
            placeholderTextColor={c.textMuted}
            textAlign="right"
            keyboardType="default"
          />
        </FormField>

        <FormField label="المحكمة">
          <PickerSheet
            options={COURTS}
            selected={court}
            onSelect={setCourt}
            placeholder="اختر المحكمة..."
          />
        </FormField>

        <FormField label="نوع القضية">
          <PickerSheet
            options={CASE_TYPES}
            selected={caseType}
            onSelect={setCaseType}
            placeholder="اختر نوع القضية..."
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
              <Ionicons name="checkmark-circle-outline" size={20} color="#fff" />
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
  header: {
    paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1,
    flexDirection: "row-reverse", alignItems: "center", gap: 8,
  },
  backBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 18 },
  headerCenter: { flex: 1, flexDirection: "row-reverse", alignItems: "center", gap: 7, justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "700", textAlign: "right", color: "#f1f5f9" },
  form: { padding: 16, gap: 16 },
  clientBadge: {
    flexDirection: "row-reverse", alignItems: "center", gap: 6,
    padding: 10, borderRadius: 10, borderWidth: 1, marginBottom: 4,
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
  dropItem: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 12 },
  dropItemText: { fontSize: 14 },
  submitBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 16, borderRadius: 14, marginTop: 8,
  },
  submitText: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
