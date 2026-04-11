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

const STATUS_MAP: Record<string, { label: string; color: string; icon: keyof typeof Ionicons.glyphMap }> = {
  active:    { label: "نشط",    color: "#00c853", icon: "radio-button-on" },
  closed:    { label: "مغلق",   color: "#666666", icon: "lock-closed" },
  suspended: { label: "موقوف",  color: "#ffab00", icon: "pause-circle" },
  pending:   { label: "معلق",   color: "#448aff", icon: "time" },
};

export default function CaseCard({ item, onPress }: Props) {
  const c = useColors();
  const status = STATUS_MAP[item.status] ?? { label: item.status, color: "#888", icon: "help-circle" as const };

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
      activeOpacity={0.6}
    >
      <View style={styles.inner}>
        <View style={styles.topRow}>
          <View style={[styles.statusLine, { backgroundColor: status.color }]} />
          <View style={styles.info}>
            <Text style={[styles.title, { color: c.textPrimary }]} numberOfLines={2}>
              {item.title}
            </Text>
            {item.case_number && (
              <Text style={[styles.caseNum, { color: c.textMuted }]}>
                {item.case_number}
              </Text>
            )}
          </View>
          <View style={[styles.badge, { backgroundColor: status.color + "14" }]}>
            <View style={[styles.badgeDot, { backgroundColor: status.color }]} />
            <Text style={[styles.badgeText, { color: status.color }]}>{status.label}</Text>
          </View>
        </View>

        {(item.client_name || item.court || item.updated_at) && (
          <View style={[styles.footer, { borderTopColor: c.border }]}>
            {item.client_name && (
              <View style={styles.footerItem}>
                <Ionicons name="person-outline" size={11} color={c.textMuted} />
                <Text style={[styles.footerText, { color: c.textSecondary }]} numberOfLines={1}>
                  {item.client_name}
                </Text>
              </View>
            )}
            {item.court && (
              <View style={styles.footerItem}>
                <Ionicons name="business-outline" size={11} color={c.textMuted} />
                <Text style={[styles.footerText, { color: c.textSecondary }]} numberOfLines={1}>
                  {item.court}
                </Text>
              </View>
            )}
            {item.updated_at && (
              <Text style={[styles.dateText, { color: c.textMuted }]}>{formatDate(item.updated_at)}</Text>
            )}
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 10,
    overflow: "hidden",
  },
  inner: {
    padding: 14,
    gap: 10,
  },
  topRow: {
    flexDirection: "row-reverse",
    alignItems: "flex-start",
    gap: 10,
  },
  statusLine: {
    width: 3,
    height: 40,
    borderRadius: 2,
    marginTop: 2,
  },
  info: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontSize: 15,
    fontWeight: "700",
    textAlign: "right",
    lineHeight: 22,
  },
  caseNum: {
    fontSize: 12,
    textAlign: "right",
    fontWeight: "500",
  },
  badge: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  badgeDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "700",
  },
  footer: {
    flexDirection: "row-reverse",
    gap: 16,
    borderTopWidth: 1,
    paddingTop: 10,
    alignItems: "center",
  },
  footerItem: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    flex: 1,
  },
  footerText: {
    fontSize: 11,
    flex: 1,
    textAlign: "right",
  },
  dateText: {
    fontSize: 10,
    fontWeight: "500",
  },
});
