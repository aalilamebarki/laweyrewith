import React, { useState, useCallback } from "react";
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, RefreshControl, ActivityIndicator, Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { apiRequest } from "@/lib/api";
import { useColors } from "@/hooks/useColors";
import CaseCard from "@/components/CaseCard";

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

export default function CasesScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState("");

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["/api/mobile/cases", search],
    queryFn: () => {
      const q = search ? `?search=${encodeURIComponent(search)}` : "";
      return apiRequest<{ cases: Case[] }>(`/api/mobile/cases${q}`);
    },
    select: (d) => d.cases,
  });

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const onCasePress = useCallback((item: Case) => {
    router.push({ pathname: "/(app)/scanner", params: { case_id: item.id, case_title: item.title } });
  }, []);

  const activeCount = data?.filter(c => c.status === "active").length ?? 0;
  const pendingCount = data?.filter(c => c.status === "pending").length ?? 0;

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: topPad + 8, backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <View style={styles.headerRow}>
          <Text style={[styles.headerTitle, { color: c.textPrimary }]}>الملفات القضائية</Text>
          <TouchableOpacity
            style={[styles.addBtn, { backgroundColor: c.primary }]}
            onPress={() => router.push("/(app)/add-case")}
          >
            <Ionicons name="add" size={22} color="#fff" />
          </TouchableOpacity>
        </View>
        <View style={styles.statsRow}>
          <View style={[styles.statChip, { backgroundColor: "#10b981" + "18", borderColor: "#10b981" + "30" }]}>
            <View style={[styles.statDot, { backgroundColor: "#10b981" }]} />
            <Text style={[styles.statText, { color: "#10b981" }]}>{activeCount} نشط</Text>
          </View>
          <View style={[styles.statChip, { backgroundColor: "#3b82f6" + "18", borderColor: "#3b82f6" + "30" }]}>
            <View style={[styles.statDot, { backgroundColor: "#3b82f6" }]} />
            <Text style={[styles.statText, { color: "#3b82f6" }]}>{pendingCount} معلق</Text>
          </View>
          <Text style={[styles.headerSub, { color: c.textMuted }]}>
            المجموع: {data?.length ?? 0}
          </Text>
        </View>
      </View>

      {/* Search */}
      <View style={[styles.searchWrap, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Ionicons name="search-outline" size={16} color={c.textMuted} />
        <TextInput
          style={[styles.searchInput, { color: c.textPrimary }]}
          value={search}
          onChangeText={setSearch}
          placeholder="ابحث باسم الملف أو رقمه أو الموكل..."
          placeholderTextColor={c.textMuted}
          textAlign="right"
          returnKeyType="search"
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch("")}>
            <Ionicons name="close-circle" size={16} color={c.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {/* List */}
      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.primary} />
          <Text style={[styles.loadingText, { color: c.textSecondary }]}>جاري جلب الملفات...</Text>
        </View>
      ) : isError ? (
        <View style={styles.center}>
          <Ionicons name="cloud-offline-outline" size={48} color={c.textMuted} />
          <Text style={[styles.emptyTitle, { color: c.textPrimary }]}>تعذّر الاتصال بالخادم</Text>
          <TouchableOpacity style={[styles.retryBtn, { backgroundColor: c.primary }]} onPress={() => refetch()}>
            <Text style={{ color: "#fff", fontWeight: "600" }}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <CaseCard item={item} onPress={onCasePress} />}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 90 },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isFetching && !isLoading}
              onRefresh={refetch}
              tintColor={c.primary}
              colors={[c.primary]}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="briefcase-outline" size={56} color={c.textMuted} />
              <Text style={[styles.emptyTitle, { color: c.textPrimary }]}>لا توجد ملفات</Text>
              <Text style={[styles.emptyDesc, { color: c.textSecondary }]}>
                {search ? "لم يُعثر على نتائج لبحثك" : "اضغط + لإضافة ملف جديد"}
              </Text>
              {!search && (
                <TouchableOpacity
                  style={[styles.addEmptyBtn, { backgroundColor: c.primary }]}
                  onPress={() => router.push("/(app)/add-case")}
                >
                  <Ionicons name="add" size={18} color="#fff" />
                  <Text style={styles.addEmptyText}>إضافة ملف جديد</Text>
                </TouchableOpacity>
              )}
            </View>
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
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  headerRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: "800",
    textAlign: "right",
  },
  statsRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
  },
  statChip: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
  },
  statDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statText: {
    fontSize: 12,
    fontWeight: "700",
  },
  headerSub: {
    fontSize: 12,
    textAlign: "right",
    marginRight: "auto",
  },
  addBtn: {
    width: 38, height: 38, borderRadius: 19,
    alignItems: "center", justifyContent: "center",
    shadowColor: "#3b82f6",
    shadowOpacity: 0.4,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  searchWrap: {
    flexDirection: "row-reverse",
    alignItems: "center",
    margin: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    height: 24,
  },
  list: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingTop: 60,
  },
  loadingText: {
    fontSize: 14,
    marginTop: 8,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  emptyDesc: {
    fontSize: 14,
    textAlign: "center",
    paddingHorizontal: 32,
  },
  retryBtn: {
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 4,
  },
  addEmptyBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 4,
  },
  addEmptyText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
  },
});
