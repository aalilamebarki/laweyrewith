import React, { useState, useCallback, useMemo } from "react";
import {
  View, Text, FlatList, TouchableOpacity,
  StyleSheet, RefreshControl, ActivityIndicator, Platform, ScrollView, Alert,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { apiRequest } from "@/lib/api";
import { useColors } from "@/hooks/useColors";
import { fonts } from "@/constants/colors";
import CaseCard from "@/components/CaseCard";
import SearchBar from "@/components/ui/SearchBar";
import EmptyState from "@/components/ui/EmptyState";

interface Case {
  id: string;
  title: string;
  case_number?: string;
  status: string;
  case_type?: string;
  court?: string;
  client_name?: string;
  updated_at?: string;
}

type StatusFilter = "all" | "active" | "pending" | "suspended" | "closed";

const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "all", label: "الكل" },
  { key: "active", label: "نشطة" },
  { key: "pending", label: "معلقة" },
  { key: "suspended", label: "موقوفة" },
  { key: "closed", label: "مغلقة" },
];

export default function CasesScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkArchiving, setBulkArchiving] = useState(false);
  const [bulkRestoring, setBulkRestoring] = useState(false);
  const bulkBusy = bulkDeleting || bulkArchiving || bulkRestoring;
  const selectionMode = selection.size > 0;
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["/api/mobile/cases", search],
    queryFn: () => {
      const q = search ? `?search=${encodeURIComponent(search)}` : "";
      return apiRequest<{ cases: Case[] }>(`/api/mobile/cases${q}`);
    },
    select: (d) => d.cases,
  });

  const toggleSelected = useCallback((id: string) => {
    setSelection((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const exitSelection = useCallback(() => setSelection(new Set()), []);

  const onCasePress = useCallback(
    (item: Case) => {
      if (selectionMode) {
        toggleSelected(item.id);
        return;
      }
      router.push({ pathname: "/(app)/case-detail", params: { id: item.id, title: item.title } });
    },
    [selectionMode, toggleSelected],
  );

  const onCaseLongPress = useCallback(
    (item: Case) => {
      if (Platform.OS !== "web") {
        Haptics.selectionAsync().catch(() => {});
      }
      toggleSelected(item.id);
    },
    [toggleSelected],
  );

  const performBulkDelete = useCallback(async () => {
    const ids = Array.from(selection);
    if (ids.length === 0) return;
    setBulkDeleting(true);
    try {
      const result = await apiRequest<{
        deleted: number;
        requested: number;
        notFoundIds: string[];
      }>("/api/mobile/cases/bulk-delete", {
        method: "POST",
        body: JSON.stringify({ ids }),
      });
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      exitSelection();
      await queryClient.invalidateQueries({ queryKey: ["/api/mobile/cases"] });
      const skipped = (result?.notFoundIds?.length ?? 0);
      if (skipped > 0) {
        Alert.alert(
          "تم الحذف",
          `تم حذف ${result.deleted} ملف. تعذّر حذف ${skipped} ملف (غير موجود أو غير مملوك).`,
        );
      }
    } catch (e: any) {
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      Alert.alert("خطأ", e?.message || "تعذّر حذف الملفات");
    } finally {
      setBulkDeleting(false);
    }
  }, [selection, exitSelection, queryClient]);

  const confirmBulkDelete = useCallback(() => {
    if (selection.size === 0) return;
    Alert.alert(
      "حذف الملفات",
      `هل أنت متأكد من حذف ${selection.size} ملف؟ لا يمكن التراجع عن هذا الإجراء.`,
      [
        { text: "إلغاء", style: "cancel" },
        { text: "حذف", style: "destructive", onPress: () => { void performBulkDelete(); } },
      ],
    );
  }, [selection.size, performBulkDelete]);

  const performBulkArchive = useCallback(async () => {
    const ids = Array.from(selection);
    if (ids.length === 0) return;
    setBulkArchiving(true);
    try {
      const result = await apiRequest<{
        archived: number;
        requested: number;
        notFoundIds: string[];
        unchangedIds: string[];
      }>("/api/mobile/cases/bulk-archive", {
        method: "POST",
        body: JSON.stringify({ ids }),
      });
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      exitSelection();
      await queryClient.invalidateQueries({ queryKey: ["/api/mobile/cases"] });
      const skipped = result?.notFoundIds?.length ?? 0;
      const unchanged = result?.unchangedIds?.length ?? 0;
      const parts: string[] = [`تمت أرشفة ${result.archived} ملف.`];
      if (unchanged > 0) parts.push(`${unchanged} ملف كان مؤرشفاً مسبقاً.`);
      if (skipped > 0) parts.push(`${skipped} ملف غير موجود أو غير مملوك.`);
      Alert.alert("نتيجة الأرشفة", parts.join(" "));
    } catch (e: any) {
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      Alert.alert("خطأ", e?.message || "تعذّر أرشفة الملفات");
    } finally {
      setBulkArchiving(false);
    }
  }, [selection, exitSelection, queryClient]);

  const performBulkRestore = useCallback(async () => {
    const ids = Array.from(selection);
    if (ids.length === 0) return;
    setBulkRestoring(true);
    try {
      const result = await apiRequest<{
        restored: number;
        requested: number;
        notFoundIds: string[];
        unchangedIds: string[];
      }>("/api/mobile/cases/bulk-unarchive", {
        method: "POST",
        body: JSON.stringify({ ids }),
      });
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      exitSelection();
      await queryClient.invalidateQueries({ queryKey: ["/api/mobile/cases"] });
      const skipped = result?.notFoundIds?.length ?? 0;
      const unchanged = result?.unchangedIds?.length ?? 0;
      const parts: string[] = [`تمت استعادة ${result.restored} ملف.`];
      if (unchanged > 0) parts.push(`${unchanged} ملف لم يكن مؤرشفاً.`);
      if (skipped > 0) parts.push(`${skipped} ملف غير موجود أو غير مملوك.`);
      Alert.alert("نتيجة الاستعادة", parts.join(" "));
    } catch (e: any) {
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      Alert.alert("خطأ", e?.message || "تعذّر استعادة الملفات");
    } finally {
      setBulkRestoring(false);
    }
  }, [selection, exitSelection, queryClient]);

  const confirmBulkRestore = useCallback(() => {
    if (selection.size === 0) return;
    Alert.alert(
      "استعادة الملفات",
      `هل تريد استعادة ${selection.size} ملف إلى الحالة النشطة؟`,
      [
        { text: "إلغاء", style: "cancel" },
        { text: "استعادة", onPress: () => { void performBulkRestore(); } },
      ],
    );
  }, [selection.size, performBulkRestore]);

  const confirmBulkArchive = useCallback(() => {
    if (selection.size === 0) return;
    Alert.alert(
      "أرشفة الملفات",
      `هل أنت متأكد من أرشفة ${selection.size} ملف؟ ستُنقل إلى حالة «مغلق» ويمكن إعادتها لاحقًا.`,
      [
        { text: "إلغاء", style: "cancel" },
        { text: "أرشفة", onPress: () => { void performBulkArchive(); } },
      ],
    );
  }, [selection.size, performBulkArchive]);

  const filteredData = useMemo(() => {
    if (!data) return [];
    if (statusFilter === "all") return data;
    return data.filter(c => c.status === statusFilter);
  }, [data, statusFilter]);

  const counts = useMemo(() => {
    const all = data ?? [];
    return {
      all: all.length,
      active: all.filter(c => c.status === "active").length,
      pending: all.filter(c => c.status === "pending").length,
      suspended: all.filter(c => c.status === "suspended").length,
      closed: all.filter(c => c.status === "closed").length,
    };
  }, [data]);

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 16 }]}>
        <View style={styles.headerRow}>
          {selectionMode ? (
            <>
              <TouchableOpacity
                style={[styles.addBtn, { backgroundColor: c.surface }]}
                onPress={exitSelection}
                activeOpacity={0.7}
                disabled={bulkBusy}
              >
                <Ionicons name="close" size={22} color={c.textPrimary} />
              </TouchableOpacity>
              <View style={[styles.headerText, { flex: 1, alignItems: "center" }]}>
                <Text style={[styles.headerTitle, { color: c.textPrimary, fontFamily: fonts.bold, fontSize: 22 }]}>
                  {`${selection.size} محدد`}
                </Text>
              </View>
              <View style={styles.toolbarActions}>
                {statusFilter === "closed" ? (
                  <TouchableOpacity
                    style={[styles.addBtn, { backgroundColor: c.surface, opacity: bulkBusy ? 0.6 : 1 }]}
                    onPress={confirmBulkRestore}
                    activeOpacity={0.7}
                    disabled={bulkBusy}
                    accessibilityLabel="استعادة الملفات المحددة"
                  >
                    {bulkRestoring ? (
                      <ActivityIndicator size="small" color={c.textPrimary} />
                    ) : (
                      <Ionicons name="arrow-undo-outline" size={20} color={c.textPrimary} />
                    )}
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={[styles.addBtn, { backgroundColor: c.surface, opacity: bulkBusy ? 0.6 : 1 }]}
                    onPress={confirmBulkArchive}
                    activeOpacity={0.7}
                    disabled={bulkBusy}
                    accessibilityLabel="أرشفة الملفات المحددة"
                  >
                    {bulkArchiving ? (
                      <ActivityIndicator size="small" color={c.textPrimary} />
                    ) : (
                      <Ionicons name="archive-outline" size={20} color={c.textPrimary} />
                    )}
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={[styles.addBtn, { backgroundColor: "#ff3b30", opacity: bulkBusy ? 0.6 : 1 }]}
                  onPress={confirmBulkDelete}
                  activeOpacity={0.7}
                  disabled={bulkBusy}
                >
                  {bulkDeleting ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Ionicons name="trash-outline" size={20} color="#ffffff" />
                  )}
                </TouchableOpacity>
              </View>
            </>
          ) : (
            <>
              <View style={styles.headerText}>
                <Text style={[styles.headerTitle, { color: c.textPrimary, fontFamily: fonts.bold }]}>
                  الملفات
                </Text>
                <Text style={[styles.headerSub, { color: c.textMuted, fontFamily: fonts.regular }]}>
                  {counts.all > 0 ? `${counts.all} ملف • ${counts.active} نشط` : "لا توجد ملفات"}
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.addBtn, { backgroundColor: c.white }]}
                onPress={() => router.push("/(app)/add-case")}
                activeOpacity={0.7}
              >
                <Ionicons name="add" size={22} color={c.black} />
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>

      <SearchBar value={search} onChangeText={setSearch} placeholder="ابحث بالاسم أو الرقم..." />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.filterBar, { paddingHorizontal: 16 }]}
        style={{ flexGrow: 0 }}
      >
        {STATUS_FILTERS.map(f => {
          const active = statusFilter === f.key;
          const count = counts[f.key];
          return (
            <TouchableOpacity
              key={f.key}
              style={[
                styles.filterTab,
                { borderColor: c.border, backgroundColor: active ? c.white : c.surface },
                active && styles.filterTabActive,
              ]}
              onPress={() => setStatusFilter(f.key)}
            >
              <Text style={[
                styles.filterTabText,
                { color: active ? c.black : c.textMuted, fontFamily: active ? fonts.bold : fonts.regular },
              ]}>
                {f.label}
              </Text>
              {count > 0 && (
                <View style={[styles.filterCount, { backgroundColor: active ? c.black : c.border }]}>
                  <Text style={[styles.filterCountText, { color: active ? c.white : c.textMuted }]}>
                    {count}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.white} />
        </View>
      ) : isError ? (
        <View style={styles.center}>
          <EmptyState
            icon="cloud-offline-outline"
            title="تعذّر الاتصال"
            description="تحقق من اتصالك بالإنترنت"
            actionLabel="إعادة المحاولة"
            onAction={() => refetch()}
          />
        </View>
      ) : (
        <FlatList
          data={filteredData}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <CaseCard
              item={item}
              onPress={onCasePress}
              onLongPress={onCaseLongPress}
              selectable={selectionMode}
              selected={selection.has(item.id)}
            />
          )}
          extraData={selection}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 100 },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isFetching && !isLoading}
              onRefresh={refetch}
              tintColor={c.white}
              colors={[c.white]}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="briefcase-outline"
              title={search ? "لا توجد نتائج" : statusFilter !== "all" ? "لا توجد ملفات في هذه الحالة" : "لا توجد ملفات"}
              description={search ? "جرّب كلمات بحث مختلفة" : "ابدأ بإضافة ملف قضائي جديد"}
              actionLabel={search || statusFilter !== "all" ? undefined : "إضافة ملف"}
              onAction={search || statusFilter !== "all" ? undefined : () => router.push("/(app)/add-case")}
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 4,
  },
  headerRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
  },
  headerText: { gap: 3 },
  headerTitle: {
    fontSize: 30,
    textAlign: "right",
    letterSpacing: -0.5,
  },
  headerSub: {
    fontSize: 13,
    textAlign: "right",
  },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  toolbarActions: {
    flexDirection: "row-reverse",
    gap: 8,
  },
  filterBar: {
    gap: 8,
    paddingVertical: 10,
  },
  filterTab: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
  },
  filterTabActive: {
    borderWidth: 0,
  },
  filterTabText: {
    fontSize: 12,
  },
  filterCount: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  filterCountText: {
    fontSize: 10,
    fontFamily: "monospace",
  },
  list: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
