import React, { useState, useCallback, useMemo } from "react";
import {
  View, Text, FlatList, TouchableOpacity,
  StyleSheet, RefreshControl, ActivityIndicator, Platform, ScrollView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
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
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["/api/mobile/cases", search],
    queryFn: () => {
      const q = search ? `?search=${encodeURIComponent(search)}` : "";
      return apiRequest<{ cases: Case[] }>(`/api/mobile/cases${q}`);
    },
    select: (d) => d.cases,
  });

  const onCasePress = useCallback((item: Case) => {
    router.push({ pathname: "/(app)/case-detail", params: { id: item.id, title: item.title } });
  }, []);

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
          renderItem={({ item }) => <CaseCard item={item} onPress={onCasePress} />}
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
