import React, { useEffect, useMemo, useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  Platform, ScrollView, ActivityIndicator, KeyboardAvoidingView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { getCaseTypeCodes, findCodeEntry, inferCourtLevel, type CaseTypeCode } from "@/lib/caseTypeCodes";
import { useColors } from "@/hooks/useColors";
import { fonts } from "@/constants/colors";
import Header from "@/components/ui/Header";
import Toast, { useToast } from "@/components/ui/Toast";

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
  "المحكمة الابتدائية بفاس",
  "المحكمة الابتدائية بمراكش",
  "المحكمة الابتدائية بأكادير",
  "المحكمة الابتدائية بطنجة",
  "المحكمة الابتدائية بمكناس",
];

const CASE_STATUSES = [
  { value: "active", label: "نشط", color: "#00c853" },
  { value: "pending", label: "معلق", color: "#448aff" },
  { value: "suspended", label: "موقوف", color: "#ffab00" },
  { value: "closed", label: "مغلق", color: "#555555" },
];

interface CaseRow {
  id: string;
  title: string;
  case_number?: string;
  court?: string;
  case_type?: string;
  court_level?: string;
  status?: string;
  description?: string;
  client_id?: string | null;
  client_name?: string | null;
}

interface ClientRow {
  id: string;
  full_name: string;
  phone?: string | null;
}

function ClientPicker({
  selectedId, selectedName, onSelect, onClear,
}: {
  selectedId: string | null;
  selectedName: string | null;
  onSelect: (client: ClientRow) => void;
  onClear: () => void;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const { data: clients = [], isLoading } = useQuery({
    queryKey: ["/api/mobile/clients", "picker", query.trim()],
    queryFn: () => apiRequest<{ clients: ClientRow[] }>(
      `/api/mobile/clients${query.trim() ? `?search=${encodeURIComponent(query.trim())}` : ""}`,
    ).then(d => d.clients),
    enabled: open,
  });

  return (
    <>
      <TouchableOpacity
        style={[styles.picker, { backgroundColor: c.surface, borderColor: open ? c.borderAccent : c.border }]}
        onPress={() => setOpen(!open)}
      >
        <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 8 }}>
          {!!selectedId && (
            <TouchableOpacity onPress={(e) => { e.stopPropagation?.(); onClear(); }} hitSlop={10}>
              <Ionicons name="close-circle" size={18} color={c.textMuted} />
            </TouchableOpacity>
          )}
          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={14} color={c.textMuted} />
        </View>
        <Text style={[
          styles.pickerText,
          { color: selectedName ? c.textPrimary : c.textMuted, fontFamily: fonts.regular },
        ]} numberOfLines={1}>
          {selectedName || "بدون موكل — اختر موكلاً..."}
        </Text>
      </TouchableOpacity>
      {open && (
        <View style={[styles.dropDown, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={[styles.searchRow, { borderBottomColor: c.border }]}>
            <Ionicons name="search" size={14} color={c.textMuted} />
            <TextInput
              style={[styles.searchInput, { color: c.textPrimary, fontFamily: fonts.regular }]}
              value={query}
              onChangeText={setQuery}
              placeholder="ابحث بالاسم أو الهاتف..."
              placeholderTextColor={c.textMuted}
              textAlign="right"
              autoCorrect={false}
              autoCapitalize="none"
            />
          </View>
          <ScrollView style={{ maxHeight: 260 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {isLoading ? (
              <View style={[styles.dropItem, { justifyContent: "center" }]}>
                <ActivityIndicator color={c.textMuted} />
              </View>
            ) : clients.length === 0 ? (
              <View style={styles.dropItem}>
                <Text style={[styles.dropItemText, { color: c.textMuted, fontFamily: fonts.regular }]}>
                  لا يوجد موكلون
                </Text>
              </View>
            ) : clients.map((cli) => {
              const isSel = selectedId === cli.id;
              return (
                <TouchableOpacity
                  key={cli.id}
                  style={[styles.dropItem, { borderBottomColor: c.border }, isSel && { backgroundColor: c.primaryMuted }]}
                  onPress={() => { onSelect(cli); setOpen(false); setQuery(""); }}
                >
                  <View style={{ flex: 1, flexDirection: "row-reverse", alignItems: "center", gap: 8 }}>
                    <Text style={[styles.dropItemText, {
                      color: isSel ? c.textPrimary : c.textSecondary,
                      fontFamily: isSel ? fonts.semiBold : fonts.regular,
                      flex: 1,
                    }]} numberOfLines={1}>
                      {cli.full_name}
                    </Text>
                    {!!cli.phone && (
                      <Text style={[styles.dropItemText, { color: c.textMuted, fontFamily: fonts.regular, fontSize: 12 }]} numberOfLines={1}>
                        {cli.phone}
                      </Text>
                    )}
                  </View>
                  {isSel && <Ionicons name="checkmark" size={14} color={c.white} />}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}
    </>
  );
}

function FormField({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: c.textSecondary, fontFamily: fonts.semiBold }]}>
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
        style={[styles.picker, { backgroundColor: c.surface, borderColor: open ? c.borderAccent : c.border }]}
        onPress={() => setOpen(!open)}
      >
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={14} color={c.textMuted} />
        <Text style={[
          styles.pickerText,
          { color: selected ? c.textPrimary : c.textMuted, fontFamily: fonts.regular },
        ]} numberOfLines={1}>
          {selected || placeholder}
        </Text>
      </TouchableOpacity>
      {open && (
        <View style={[styles.dropDown, { backgroundColor: c.surface, borderColor: c.border }]}>
          <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled>
            {options.map((opt) => (
              <TouchableOpacity
                key={opt}
                style={[styles.dropItem, { borderBottomColor: c.border }, selected === opt && { backgroundColor: c.primaryMuted }]}
                onPress={() => { onSelect(opt); setOpen(false); }}
              >
                <Text style={[styles.dropItemText, {
                  color: selected === opt ? c.textPrimary : c.textSecondary,
                  fontFamily: selected === opt ? fonts.semiBold : fonts.regular,
                }]}>
                  {opt}
                </Text>
                {selected === opt && <Ionicons name="checkmark" size={14} color={c.white} />}
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
    </>
  );
}

function CaseTypePickerSheet({ catalog, selected, onSelect, placeholder }: {
  catalog: CaseTypeCode[];
  selected: string;
  onSelect: (entry: CaseTypeCode) => void;
  placeholder: string;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(e =>
      e.code.includes(q) ||
      e.label_ar.toLowerCase().includes(q) ||
      (e.label_fr ?? "").toLowerCase().includes(q)
    );
  }, [catalog, query]);

  return (
    <>
      <TouchableOpacity
        style={[styles.picker, { backgroundColor: c.surface, borderColor: open ? c.borderAccent : c.border }]}
        onPress={() => setOpen(!open)}
      >
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={14} color={c.textMuted} />
        <Text style={[
          styles.pickerText,
          { color: selected ? c.textPrimary : c.textMuted, fontFamily: fonts.regular },
        ]} numberOfLines={1}>
          {selected || placeholder}
        </Text>
      </TouchableOpacity>
      {open && (
        <View style={[styles.dropDown, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={[styles.searchRow, { borderBottomColor: c.border }]}>
            <Ionicons name="search" size={14} color={c.textMuted} />
            <TextInput
              style={[styles.searchInput, { color: c.textPrimary, fontFamily: fonts.regular }]}
              value={query}
              onChangeText={setQuery}
              placeholder="ابحث بالرمز أو الاسم..."
              placeholderTextColor={c.textMuted}
              textAlign="right"
              autoCorrect={false}
              autoCapitalize="none"
            />
          </View>
          <ScrollView style={{ maxHeight: 260 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {filtered.length === 0 ? (
              <View style={styles.dropItem}>
                <Text style={[styles.dropItemText, { color: c.textMuted, fontFamily: fonts.regular }]}>
                  لا توجد نتائج
                </Text>
              </View>
            ) : filtered.map((entry) => {
              const isSel = selected === entry.label_ar;
              return (
                <TouchableOpacity
                  key={entry.code}
                  style={[styles.dropItem, { borderBottomColor: c.border }, isSel && { backgroundColor: c.primaryMuted }]}
                  onPress={() => { onSelect(entry); setOpen(false); setQuery(""); }}
                >
                  <View style={{ flex: 1, flexDirection: "row-reverse", alignItems: "center", gap: 8 }}>
                    <Text style={[styles.codeBadge, { color: c.textMuted, borderColor: c.border, fontFamily: fonts.semiBold }]}>
                      {entry.code}
                    </Text>
                    <Text style={[styles.dropItemText, {
                      color: isSel ? c.textPrimary : c.textSecondary,
                      fontFamily: isSel ? fonts.semiBold : fonts.regular,
                      flex: 1,
                    }]} numberOfLines={1}>
                      {entry.label_ar}
                    </Text>
                  </View>
                  {isSel && <Ionicons name="checkmark" size={14} color={c.white} />}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}
    </>
  );
}

export default function EditCaseScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data: existing, isLoading: loadingCase, isError } = useQuery({
    queryKey: ["/api/mobile/cases", id, "edit"],
    queryFn: () => apiRequest<{ case: CaseRow }>(`/api/mobile/cases/${id}`),
    select: (d) => d.case,
    enabled: !!id,
  });

  const [title, setTitle] = useState("");
  const [caseNumber, setCaseNumber] = useState("");
  const [court, setCourt] = useState("");
  const [caseType, setCaseType] = useState("");
  const [status, setStatus] = useState("active");
  const [description, setDescription] = useState("");
  const [clientId, setClientId] = useState<string | null>(null);
  const [clientName, setClientName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Catalog of official 4-digit case-type codes (cached in AsyncStorage with TTL).
  const [codeCatalog, setCodeCatalog] = useState<CaseTypeCode[]>([]);
  const [courtLevel, setCourtLevel] = useState<string>("");
  const [autoFilledType, setAutoFilledType] = useState(false);
  const [codeHint, setCodeHint] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    getCaseTypeCodes()
      .then(data => { if (!cancelled) setCodeCatalog(data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Hydrate the form once the existing case has been fetched.
  useEffect(() => {
    if (!existing || hydrated) return;
    setTitle(existing.title ?? "");
    setCaseNumber(existing.case_number ?? "");
    setCourt(existing.court ?? "");
    setCaseType(existing.case_type ?? "");
    setStatus(existing.status ?? "active");
    setDescription(existing.description ?? "");
    setCourtLevel(existing.court_level ?? "");
    setClientId(existing.client_id ?? null);
    setClientName(existing.client_name ?? null);
    setHydrated(true);
  }, [existing, hydrated]);

  // Parse the middle segment of the case number (e.g. 192/1645/2026 → "1645").
  const parsedCode = useMemo(() => {
    const parts = caseNumber.split("/");
    return parts[1]?.trim() || "";
  }, [caseNumber]);

  // Auto-fill case_type and court_level when a valid 4-digit code is typed.
  // Mirrors add-case.tsx; only overwrites the case_type if it was empty or
  // previously filled in by us (so a user-chosen value is preserved).
  useEffect(() => {
    if (!hydrated) return;
    if (parsedCode.length !== 4) {
      setCodeHint("");
      if (autoFilledType) {
        setCaseType("");
        setAutoFilledType(false);
      }
      // Keep any pre-existing court_level when there's no parsable code.
      return;
    }
    const entry = findCodeEntry(codeCatalog, parsedCode);
    const level = inferCourtLevel(parsedCode, entry);
    if (level) setCourtLevel(level);
    if (entry) {
      setCodeHint(entry.label_ar);
      if (!caseType || autoFilledType) {
        setCaseType(entry.label_ar);
        setAutoFilledType(true);
      }
    } else {
      setCodeHint("");
    }
  }, [parsedCode, codeCatalog, hydrated]);

  const handleSubmit = async () => {
    if (!title.trim()) {
      toast.show("عنوان الملف مطلوب", "warning");
      return;
    }
    setSaving(true);
    try {
      await apiRequest(`/api/mobile/cases/${id}`, {
        method: "PUT",
        body: JSON.stringify({
          title: title.trim(),
          case_number: caseNumber.trim() || null,
          court: court || null,
          case_type: caseType || null,
          court_level: courtLevel || null,
          status: status,
          description: description.trim() || null,
          client_id: clientId,
        }),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/mobile/cases"] });
      queryClient.invalidateQueries({ queryKey: ["/api/mobile/cases", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/mobile/clients"] });
      toast.show("تم تحديث الملف", "success");
      setTimeout(() => router.back(), 700);
    } catch (err: any) {
      toast.show(err.message || "فشل تحديث الملف", "error");
    } finally {
      setSaving(false);
    }
  };

  if (loadingCase || !hydrated) {
    return (
      <View style={[styles.container, { backgroundColor: c.background }]}>
        <Header title="تعديل الملف" showBack />
        <View style={styles.center}>
          {isError ? (
            <Text style={[{ color: c.textPrimary, fontFamily: fonts.bold }]}>تعذّر تحميل الملف</Text>
          ) : (
            <ActivityIndicator size="large" color={c.white} />
          )}
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: c.background }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Toast visible={toast.visible} message={toast.message} type={toast.type} />
      <Header title="تعديل الملف" showBack />

      <ScrollView
        contentContainerStyle={[styles.form, { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 40 }]}
        keyboardShouldPersistTaps="handled"
      >
        <FormField label="عنوان الملف" required>
          <TextInput
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary, fontFamily: fonts.regular }]}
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
            style={[styles.input, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary, fontFamily: fonts.regular }]}
            value={caseNumber}
            onChangeText={setCaseNumber}
            placeholder="مثال: 192/1645/2026"
            placeholderTextColor={c.textMuted}
            textAlign="right"
            keyboardType="numbers-and-punctuation"
          />
          {!!codeHint && (
            <Text style={[styles.hint, { color: c.textSecondary, fontFamily: fonts.regular }]}>
              {parsedCode} — {codeHint}{courtLevel ? `  ·  ${courtLevel}` : ""}
            </Text>
          )}
        </FormField>

        <FormField label="المحكمة">
          <PickerSheet options={COURTS} selected={court} onSelect={setCourt} placeholder="اختر المحكمة..." />
        </FormField>

        <FormField label="الموكل">
          <ClientPicker
            selectedId={clientId}
            selectedName={clientName}
            onSelect={(cli) => { setClientId(cli.id); setClientName(cli.full_name); }}
            onClear={() => { setClientId(null); setClientName(null); }}
          />
        </FormField>

        <FormField label="نوع القضية">
          <CaseTypePickerSheet
            catalog={codeCatalog}
            selected={caseType}
            onSelect={(entry) => {
              setCaseType(entry.label_ar);
              setAutoFilledType(false);
              const level = inferCourtLevel(entry.code, entry);
              if (level) setCourtLevel(level);
            }}
            placeholder="اختر نوع القضية..."
          />
        </FormField>

        <FormField label="الحالة">
          <View style={styles.statusRow}>
            {CASE_STATUSES.map(s => (
              <TouchableOpacity
                key={s.value}
                style={[
                  styles.statusBtn,
                  { borderColor: s.color + "40" },
                  status === s.value && { backgroundColor: s.color + "18", borderColor: s.color },
                ]}
                onPress={() => setStatus(s.value)}
              >
                <View style={[styles.statusDot, { backgroundColor: s.color }]} />
                <Text style={[
                  styles.statusBtnText,
                  { color: status === s.value ? s.color : c.textMuted, fontFamily: fonts.semiBold },
                ]}>
                  {s.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </FormField>

        <FormField label="ملاحظات (اختياري)">
          <TextInput
            style={[styles.input, styles.multiInput, { backgroundColor: c.surface, borderColor: c.border, color: c.textPrimary, fontFamily: fonts.regular }]}
            value={description}
            onChangeText={setDescription}
            placeholder="أي معلومات إضافية حول الملف..."
            placeholderTextColor={c.textMuted}
            textAlign="right"
            multiline
            numberOfLines={3}
          />
        </FormField>

        <TouchableOpacity
          style={[styles.submitBtn, { backgroundColor: c.white }, saving && { opacity: 0.6 }]}
          onPress={handleSubmit}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color="#000" />
          ) : (
            <>
              <Ionicons name="checkmark-circle-outline" size={18} color="#000" />
              <Text style={[styles.submitText, { fontFamily: fonts.bold }]}>حفظ التعديلات</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14 },
  form: { padding: 16, gap: 16 },
  field: { gap: 8 },
  fieldLabel: { fontSize: 12, textAlign: "right", textTransform: "uppercase", letterSpacing: 0.5 },
  input: {
    borderWidth: 1, borderRadius: 14, paddingHorizontal: 14,
    paddingVertical: 13, fontSize: 14, minHeight: 48,
  },
  multiInput: { minHeight: 90, textAlignVertical: "top", paddingTop: 12 },
  hint: { fontSize: 12, textAlign: "right", marginTop: 4, opacity: 0.85 },
  picker: {
    borderWidth: 1, borderRadius: 14, paddingHorizontal: 14,
    paddingVertical: 14, flexDirection: "row-reverse",
    alignItems: "center", justifyContent: "space-between",
  },
  pickerText: { fontSize: 14, flex: 1, textAlign: "right", marginRight: 8 },
  dropDown: { borderWidth: 1, borderRadius: 14, marginTop: 4, overflow: "hidden" },
  dropItem: {
    flexDirection: "row-reverse", alignItems: "center",
    justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 14,
    borderBottomWidth: 1,
  },
  dropItemText: { fontSize: 14 },
  searchRow: {
    flexDirection: "row-reverse", alignItems: "center", gap: 8,
    paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1,
  },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 0 },
  codeBadge: {
    fontSize: 11, paddingHorizontal: 6, paddingVertical: 2,
    borderWidth: 1, borderRadius: 6, minWidth: 40, textAlign: "center",
  },
  statusRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 },
  statusBtn: {
    flexDirection: "row-reverse", alignItems: "center", gap: 6,
    paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, borderWidth: 1,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusBtnText: { fontSize: 13 },
  submitBtn: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 17, borderRadius: 16, marginTop: 8,
  },
  submitText: { color: "#000", fontSize: 16 },
});
