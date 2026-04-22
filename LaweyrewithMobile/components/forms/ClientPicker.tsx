import React, { useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ScrollView, ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";
import { useColors } from "@/hooks/useColors";
import { fonts } from "@/constants/colors";

export interface ClientRow {
  id: string;
  full_name: string;
  phone?: string | null;
}

interface Props {
  selectedId: string | null;
  selectedName: string | null;
  onSelect: (client: ClientRow) => void;
  onClear: () => void;
  onError?: (msg: string) => void;
  onCreated?: (client: ClientRow) => void;
}

export default function ClientPicker({
  selectedId, selectedName, onSelect, onClear, onError, onCreated,
}: Props) {
  const c = useColors();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const { data: clients = [], isLoading } = useQuery({
    queryKey: ["/api/mobile/clients", "picker", query.trim()],
    queryFn: () => apiRequest<{ clients: ClientRow[] }>(
      `/api/mobile/clients${query.trim() ? `?search=${encodeURIComponent(query.trim())}` : ""}`,
    ).then(d => d.clients),
    enabled: open && !creating,
  });

  const startCreate = () => {
    setNewName(query.trim());
    setNewPhone("");
    setCreating(true);
  };

  const cancelCreate = () => {
    setCreating(false);
    setNewName("");
    setNewPhone("");
  };

  const submitCreate = async () => {
    const name = newName.trim();
    if (!name) {
      onError?.("اسم الموكل مطلوب");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ client: ClientRow; success: boolean }>("/api/mobile/clients", {
        method: "POST",
        body: JSON.stringify({
          full_name: name,
          phone: newPhone.trim() || undefined,
        }),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/mobile/clients"] });
      onSelect(res.client);
      onCreated?.(res.client);
      setCreating(false);
      setNewName("");
      setNewPhone("");
      setQuery("");
      setOpen(false);
    } catch (err: any) {
      onError?.(err.message || "فشل إنشاء الموكل");
    } finally {
      setSubmitting(false);
    }
  };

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
          {creating ? (
            <View style={styles.createForm}>
              <Text style={[styles.createTitle, { color: c.textPrimary, fontFamily: fonts.semiBold }]}>
                موكل جديد
              </Text>
              <TextInput
                style={[styles.input, { backgroundColor: c.background, borderColor: c.border, color: c.textPrimary, fontFamily: fonts.regular }]}
                value={newName}
                onChangeText={setNewName}
                placeholder="الاسم الكامل *"
                placeholderTextColor={c.textMuted}
                textAlign="right"
                autoFocus
              />
              <TextInput
                style={[styles.input, { backgroundColor: c.background, borderColor: c.border, color: c.textPrimary, fontFamily: fonts.regular }]}
                value={newPhone}
                onChangeText={setNewPhone}
                placeholder="رقم الهاتف (اختياري)"
                placeholderTextColor={c.textMuted}
                textAlign="right"
                keyboardType="phone-pad"
              />
              <View style={styles.createBtnRow}>
                <TouchableOpacity
                  style={[styles.createSubmit, { backgroundColor: c.white }, submitting && { opacity: 0.6 }]}
                  onPress={submitCreate}
                  disabled={submitting}
                >
                  {submitting ? (
                    <ActivityIndicator color="#000" />
                  ) : (
                    <>
                      <Ionicons name="person-add-outline" size={15} color="#000" />
                      <Text style={[styles.createSubmitText, { fontFamily: fonts.bold }]}>حفظ واختيار</Text>
                    </>
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.createCancel, { borderColor: c.border }]}
                  onPress={cancelCreate}
                  disabled={submitting}
                >
                  <Text style={[styles.createCancelText, { color: c.textSecondary, fontFamily: fonts.semiBold }]}>
                    إلغاء
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <>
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
              <TouchableOpacity
                style={[styles.newClientRow, { borderBottomColor: c.border, backgroundColor: c.primaryMuted }]}
                onPress={startCreate}
              >
                <Ionicons name="add-circle" size={18} color={c.textPrimary} />
                <Text style={[styles.newClientText, { color: c.textPrimary, fontFamily: fonts.semiBold }]}>
                  {query.trim() ? `إنشاء "${query.trim()}" كموكل جديد` : "موكل جديد"}
                </Text>
              </TouchableOpacity>
              <ScrollView style={{ maxHeight: 240 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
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
            </>
          )}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  picker: {
    borderWidth: 1, borderRadius: 14, paddingHorizontal: 14,
    paddingVertical: 14, flexDirection: "row-reverse",
    alignItems: "center", justifyContent: "space-between",
  },
  pickerText: { fontSize: 14, flex: 1, textAlign: "right", marginRight: 8 },
  dropDown: { borderWidth: 1, borderRadius: 14, marginTop: 4, overflow: "hidden" },
  searchRow: {
    flexDirection: "row-reverse", alignItems: "center", gap: 8,
    paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1,
  },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 0 },
  newClientRow: {
    flexDirection: "row-reverse", alignItems: "center", gap: 8,
    paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1,
  },
  newClientText: { fontSize: 13, flex: 1, textAlign: "right" },
  dropItem: {
    flexDirection: "row-reverse", alignItems: "center",
    justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 14,
    borderBottomWidth: 1,
  },
  dropItemText: { fontSize: 14 },
  createForm: { padding: 14, gap: 10 },
  createTitle: { fontSize: 14, textAlign: "right" },
  input: {
    borderWidth: 1, borderRadius: 12, paddingHorizontal: 12,
    paddingVertical: 11, fontSize: 14,
  },
  createBtnRow: { flexDirection: "row-reverse", gap: 8, marginTop: 4 },
  createSubmit: {
    flex: 1, flexDirection: "row-reverse", alignItems: "center",
    justifyContent: "center", gap: 6, paddingVertical: 12, borderRadius: 12,
  },
  createSubmitText: { color: "#000", fontSize: 13 },
  createCancel: {
    paddingHorizontal: 18, paddingVertical: 12, borderRadius: 12, borderWidth: 1,
    alignItems: "center", justifyContent: "center",
  },
  createCancelText: { fontSize: 13 },
});
