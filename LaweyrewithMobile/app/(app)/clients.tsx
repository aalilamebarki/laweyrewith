import React, { useState, useCallback } from "react";
import {
  View, Text, FlatList, TouchableOpacity,
  StyleSheet, RefreshControl, ActivityIndicator, Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { apiRequest } from "@/lib/api";
import { useColors } from "@/hooks/useColors";
import SearchBar from "@/components/ui/SearchBar";
import EmptyState from "@/components/ui/EmptyState";

interface Client {
  id: string;
  full_name: string;
  phone?: string;
  email?: string;
  cin?: string;
  address?: string;
  created_at?: string;
}

const AVATAR_COLORS = ["#ffffff", "#e0e0e0", "#cccccc", "#999999", "#777777"];

function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function ClientCard({ item, onPress }: { item: Client; onPress: (c: Client) => void }) {
  const c = useColors();
  const initials = item.full_name.trim().split(" ").slice(0, 2).map(w => w[0]).join("").toUpperCase();

  return (
    <TouchableOpacity
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
      onPress={() => onPress(item)}
      activeOpacity={0.6}
    >
      <View style={[styles.avatar, { borderColor: c.borderLight }]}>
        <Text style={[styles.avatarText, { color: c.textPrimary }]}>{initials}</Text>
      </View>
      <View style={styles.cardBody}>
        <Text style={[styles.cardName, { color: c.textPrimary }]} numberOfLines={1}>
          {item.full_name}
        </Text>
        <View style={styles.metaRow}>
          {item.phone && (
            <View style={styles.metaItem}>
              <Ionicons name="call-outline" size={11} color={c.textMuted} />
              <Text style={[styles.metaText, { color: c.textSecondary }]}>{item.phone}</Text>
            </View>
          )}
          {item.cin && (
            <View style={styles.metaItem}>
              <Ionicons name="card-outline" size={11} color={c.textMuted} />
              <Text style={[styles.metaText, { color: c.textMuted }]}>{item.cin}</Text>
            </View>
          )}
        </View>
      </View>
      <Ionicons name="chevron-back" size={16} color={c.textMuted} />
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
      <View style={[styles.header, { paddingTop: topPad + 12 }]}>
        <View style={styles.headerRow}>
          <View>
            <Text style={[styles.headerTitle, { color: c.textPrimary }]}>الموكلون</Text>
            <Text style={[styles.headerSub, { color: c.textMuted }]}>
              {data?.length ?? 0} موكل
            </Text>
          </View>
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => router.push("/(app)/add-client")}
            activeOpacity={0.7}
          >
            <Ionicons name="add" size={20} color="#000" />
          </TouchableOpacity>
        </View>
      </View>

      <SearchBar value={search} onChangeText={setSearch} placeholder="ابحث بالاسم أو رقم البطاقة..." />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.white} />
        </View>
      ) : isError ? (
        <EmptyState icon="cloud-offline-outline" title="تعذّر الاتصال" actionLabel="إعادة المحاولة" onAction={() => refetch()} />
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
            <RefreshControl refreshing={isFetching && !isLoading} onRefresh={refetch} tintColor={c.white} colors={[c.white]} />
          }
          ListEmptyComponent={
            <EmptyState
              icon="people-outline"
              title={search ? "لا توجد نتائج" : "لا يوجد موكلون"}
              description={search ? "جرّب بحثاً مختلفاً" : "ابدأ بإضافة موكل جديد"}
              actionLabel={search ? undefined : "إضافة موكل"}
              onAction={search ? undefined : () => router.push("/(app)/add-client")}
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 20, paddingBottom: 4 },
  headerRow: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" },
  headerTitle: { fontSize: 28, fontWeight: "900", textAlign: "right", letterSpacing: -0.5 },
  headerSub: { fontSize: 13, textAlign: "right", marginTop: 2, fontWeight: "500" },
  addBtn: {
    width: 42, height: 42, borderRadius: 21,
    backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center",
  },
  list: { paddingHorizontal: 16, paddingTop: 4 },
  card: {
    flexDirection: "row-reverse",
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 8,
    gap: 12,
  },
  avatar: {
    width: 46, height: 46, borderRadius: 23,
    borderWidth: 1,
    alignItems: "center", justifyContent: "center",
  },
  avatarText: { fontSize: 16, fontWeight: "800" },
  cardBody: { flex: 1, gap: 4 },
  cardName: { fontSize: 15, fontWeight: "700", textAlign: "right" },
  metaRow: { flexDirection: "row-reverse", gap: 12 },
  metaItem: { flexDirection: "row-reverse", alignItems: "center", gap: 4 },
  metaText: { fontSize: 11 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});
