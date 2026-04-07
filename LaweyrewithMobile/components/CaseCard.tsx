import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";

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

interface Props {
  item: Case;
  onPress: (c: Case) => void;
}

const STATUS_MAP: Record<string, { label: string; color: string; icon: string }> = {
  active:    { label: "نشط",    color: "#10b981", icon: "radio-button-on" },
  closed:    { label: "مغلق",   color: "#64748b", icon: "lock-closed" },
  suspended: { label: "موقوف", color: "#f59e0b", icon: "pause-circle" },
  pending:   { label: "معلق",   color: "#3b82f6", icon: "time" },
};

export default function CaseCard({ item, onPress }: Props) {
  const c = useColors();
  const status = STATUS_MAP[item.status] ?? { label: item.status, color: "#94a3b8", icon: "help-circle" };

  const formatDate = (iso?: string) => {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleDateString("ar-MA", { day: "2-digit", month: "short" });
    } catch { return ""; }
  };

  return (
    <TouchableOpacity
      onPress={() => onPress(item)}
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
      activeOpacity={0.7}
    >
      <View style={[styles.accent, { backgroundColor: status.color }]} />

      <View style={styles.inner}>
        <View style={styles.topRow}>
          <View style={[styles.iconWrap, { backgroundColor: status.color + "18" }]}>
            <Ionicons name="briefcase" size={18} color={status.color} />
          </View>
          <View style={styles.info}>
            <Text style={[styles.title, { color: c.textPrimary }]} numberOfLines={2}>
              {item.title}
            </Text>
            {item.case_number && (
              <Text style={[styles.caseNum, { color: c.textMuted }]}>#{item.case_number}</Text>
            )}
          </View>
          <View style={styles.rightCol}>
            <View style={[styles.badge, { backgroundColor: status.color + "20", borderColor: status.color + "40" }]}>
              <View style={[styles.badgeDot, { backgroundColor: status.color }]} />
              <Text style={[styles.badgeText, { color: status.color }]}>{status.label}</Text>
            </View>
            {item.updated_at && (
              <Text style={[styles.date, { color: c.textMuted }]}>{formatDate(item.updated_at)}</Text>
            )}
          </View>
        </View>

        {(item.client_name || item.court) && (
          <View style={[styles.footer, { borderTopColor: c.border + "80" }]}>
            {item.client_name && (
              <View style={styles.footerItem}>
                <Ionicons name="person-outline" size={11} color={c.textMuted} />
                <Text style={[styles.footerText, { color: c.textMuted }]} numberOfLines={1}>
                  {item.client_name}
                </Text>
              </View>
            )}
            {item.court && (
              <View style={styles.footerItem}>
                <Ionicons name="business-outline" size={11} color={c.textMuted} />
                <Text style={[styles.footerText, { color: c.textMuted }]} numberOfLines={1}>
                  {item.court}
                </Text>
              </View>
            )}
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
    flexDirection: "row",
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  accent: { width: 4, alignSelf: "stretch" },
  inner: { flex: 1, padding: 13, gap: 8 },
  topRow: { flexDirection: "row-reverse", alignItems: "flex-start", gap: 10 },
  iconWrap: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  info: { flex: 1, gap: 3 },
  title: { fontSize: 14, fontWeight: "700", textAlign: "right", lineHeight: 20 },
  caseNum: { fontSize: 11, textAlign: "right" },
  rightCol: { alignItems: "flex-start", gap: 6, flexShrink: 0 },
  badge: { flexDirection: "row-reverse", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20, borderWidth: 1 },
  badgeDot: { width: 5, height: 5, borderRadius: 3 },
  badgeText: { fontSize: 11, fontWeight: "700" },
  date: { fontSize: 10, textAlign: "left" },
  footer: { flexDirection: "row-reverse", gap: 14, borderTopWidth: 1, paddingTop: 7 },
  footerItem: { flexDirection: "row-reverse", alignItems: "center", gap: 4, flex: 1 },
  footerText: { fontSize: 11, flex: 1, textAlign: "right" },
});
