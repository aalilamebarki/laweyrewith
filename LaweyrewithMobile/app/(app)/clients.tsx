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

interface Client {
  id: string;
  full_name: string;
  phone?: string;
  email?: string;
  cin?: string;
  address?: string;
  created_at?: string;
}

const AVATAR_COLORS = [
  "#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ef4444", "#06b6d4", "#84cc16",
];

function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function ClientCard({ item, onPress }: { item: Client; onPress: (c: Client) => void }) {
  const c = useColors();
  const initials = item.full_name.trim().split(" ").slice(0, 2).map(w => w[0]).join("").toUpperCase();
  const avatarColor = getAvatarColor(item.full_name);

  return (
    <TouchableOpacity
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
      onPress={() => onPress(item)}
      activeOpacity={0.7}
    >
      <View style={[styles.avatar, { backgroundColor: avatarColor }]}>
        <Text style={styles.avatarText}>{initials}</Text>
      </View>
      <View style={styles.cardBody}>
        <Text style={[styles.cardName, { color: c.textPrimary }]} numberOfLines={1}>
          {item.full_name}
        </Text>
        {item.phone ? (
          <View style={styles.row}>
            <Ionicons name="call-outline" size={12} color={c.textMuted} />
            <Text style={[styles.cardSub, { color: c.textSecondary }]}>{item.phone}</Text>
          </View>
        ) : null}
        {item.cin ? (
          <View style={styles.row}>
            <Ionicons name="card-outline" size={12} color={c.textMuted} />
            <Text style={[styles.cardSub, { color: c.textMuted }]}>{item.cin}</Text>
          </View>
        ) : null}
      </View>
      <View style={[styles.chevronWrap, { backgroundColor: c.border + "60" }]}>
        <Ionicons name="chevron-back" size={14} color={c.textMuted} />
      </View>
    </TouchableOpacity>
  );
}

export default function ClientsScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState("");
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["/api/mobile/clients", search],
    queryFn: () => {
      const q = search ? `?search=${encodeURIComponent(search)}` : "";
      return apiRequest<{ clients: Client[] }>(`/api/mobile/clients${q}`);
    },
    select: (d) => d.clients,
  });

  const onPress = useCallback((item: Client) => {
    router.push({ pathname: "/(app)/client-detail", params: { id: item.id, name: item.full_name } });
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 8, backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <View style={styles.headerRow}>
          <Text style={[styles.headerTitle, { color: c.textPrimary }]}>الموكلون</Text>
          <TouchableOpacity
            style={[styles.addBtn, { backgroundColor: c.primary }]}
            onPress={() => router.push("/(app)/add-client")}
          >
            <Ionicons name="add" size={20} color="#fff" />
          </TouchableOpacity>
        </View>
        <Text style={[styles.headerSub, { color: c.textSecondary }]}>
          {data?.length ?? 0} موكل
        </Text>
      </View>

      <View style={[styles.searchWrap, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Ionicons name="search-outline" size={16} color={c.textMuted} />
        <TextInput
          style={[styles.searchInput, { color: c.textPrimary }]}
          value={search}
          onChangeText={setSearch}
          placeholder="ابحث بالاسم أو رقم البطاقة..."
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

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.primary} />
          <Text style={[styles.loadingText, { color: c.textSecondary }]}>جاري جلب الموكلين...</Text>
        </View>
      ) : isError ? (
        <View style={styles.center}>
          <Ionicons name="cloud-offline-outline" size={48} color={c.textMuted} />
          <Text style={[styles.emptyTitle, { color: c.textPrimary }]}>تعذّر الاتصال</Text>
          <TouchableOpacity style={[styles.retryBtn, { backgroundColor: c.primary }]} onPress={() => refetch()}>
            <Text style={{ color: "#fff", fontWeight: "600" }}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <ClientCard item={item} onPress={onPress} />}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 90 },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={isFetching && !isLoading} onRefresh={refetch} tintColor={c.primary} colors={[c.primary]} />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="people-outline" size={56} color={c.textMuted} />
              <Text style={[styles.emptyTitle, { color: c.textPrimary }]}>لا يوجد موكلون</Text>
              <Text style={[styles.emptyDesc, { color: c.textSecondary }]}>
                {search ? "لم يُعثر على نتائج" : "اضغط + لإضافة موكل جديد"}
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 20, paddingBottom: 14, borderBottomWidth: 1 },
  headerRow: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" },
  headerTitle: { fontSize: 22, fontWeight: "800", textAlign: "right" },
  headerSub: { fontSize: 13, textAlign: "right", marginTop: 2 },
  addBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  searchWrap: {
    flexDirection: "row-reverse", alignItems: "center",
    margin: 16, paddingHorizontal: 14, paddingVertical: 10,
    borderRadius: 12, borderWidth: 1, gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, height: 24 },
  list: { paddingHorizontal: 16, paddingTop: 4 },
  card: {
    flexDirection: "row-reverse", alignItems: "center",
    borderRadius: 14, borderWidth: 1, padding: 14,
    marginBottom: 10, gap: 12,
  },
  avatar: {
    width: 48, height: 48, borderRadius: 24,
    alignItems: "center", justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  avatarText: { fontSize: 16, fontWeight: "800", color: "#fff" },
  cardBody: { flex: 1, gap: 4 },
  cardName: { fontSize: 15, fontWeight: "700", textAlign: "right" },
  row: { flexDirection: "row-reverse", alignItems: "center", gap: 4 },
  cardSub: { fontSize: 12, textAlign: "right" },
  chevronWrap: {
    width: 26, height: 26, borderRadius: 13,
    alignItems: "center", justifyContent: "center",
  },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, paddingTop: 60 },
  loadingText: { fontSize: 14, marginTop: 8 },
  emptyTitle: { fontSize: 18, fontWeight: "700", textAlign: "center" },
  emptyDesc: { fontSize: 14, textAlign: "center", paddingHorizontal: 32 },
  retryBtn: { paddingHorizontal: 24, paddingVertical: 10, borderRadius: 10, marginTop: 4 },
});
