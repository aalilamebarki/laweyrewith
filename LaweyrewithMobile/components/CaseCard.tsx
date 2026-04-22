import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { fonts } from "@/constants/colors";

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
  onLongPress?: (c: Case) => void;
  selectable?: boolean;
  selected?: boolean;
}

const STATUS_MAP: Record<string, { label: string; color: string }> = {
  active:    { label: "نشط",    color: "#00c853" },
  closed:    { label: "مغلق",   color: "#555555" },
  suspended: { label: "موقوف",  color: "#ffab00" },
  pending:   { label: "معلق",   color: "#448aff" },
};

export default function CaseCard({ item, onPress, onLongPress, selectable, selected }: Props) {
  const c = useColors();
  const status = STATUS_MAP[item.status] ?? { label: item.status, color: "#888" };

  const formatDate = (iso?: string) => {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleDateString("ar-MA", { day: "2-digit", month: "short" });
    } catch { return ""; }
  };

  return (
    <TouchableOpacity
      onPress={() => onPress(item)}
      onLongPress={onLongPress ? () => onLongPress(item) : undefined}
      delayLongPress={250}
      style={[
        styles.card,
        {
          backgroundColor: c.surface,
          borderColor: selected ? c.white : c.border,
          borderWidth: selected ? 2 : 1,
        },
      ]}
      activeOpacity={0.6}
    >
      <View style={[styles.statusStrip, { backgroundColor: status.color }]} />
      {selectable && (
        <View
          style={[
            styles.checkbox,
            {
              backgroundColor: selected ? c.white : "transparent",
              borderColor: selected ? c.white : c.border,
            },
          ]}
        >
          {selected && <Ionicons name="checkmark" size={14} color={c.black} />}
        </View>
      )}
      <View style={styles.inner}>
        <View style={styles.topRow}>
          <View style={styles.info}>
            <Text style={[styles.title, { color: c.textPrimary, fontFamily: fonts.bold }]} numberOfLines={2}>
              {item.title}
            </Text>
            {item.case_number && (
              <Text style={[styles.caseNum, { color: c.textMuted, fontFamily: fonts.regular }]}>
                {item.case_number}
              </Text>
            )}
          </View>
          <View style={[styles.badge, { backgroundColor: status.color + "14" }]}>
            <View style={[styles.badgeDot, { backgroundColor: status.color }]} />
            <Text style={[styles.badgeText, { color: status.color, fontFamily: fonts.bold }]}>
              {status.label}
            </Text>
          </View>
        </View>

        {(item.client_name || item.court || item.case_type || item.updated_at) && (
          <View style={[styles.footer, { borderTopColor: c.border }]}>
            {item.client_name && (
              <View style={styles.footerItem}>
                <Ionicons name="person-outline" size={11} color={c.textMuted} />
                <Text style={[styles.footerText, { color: c.textSecondary, fontFamily: fonts.regular }]} numberOfLines={1}>
                  {item.client_name}
                </Text>
              </View>
            )}
            {item.court && (
              <View style={styles.footerItem}>
                <Ionicons name="business-outline" size={11} color={c.textMuted} />
                <Text style={[styles.footerText, { color: c.textSecondary, fontFamily: fonts.regular }]} numberOfLines={1}>
                  {item.court}
                </Text>
              </View>
            )}
            {item.updated_at && (
              <Text style={[styles.dateText, { color: c.textMuted, fontFamily: fonts.regular }]}>
                {formatDate(item.updated_at)}
              </Text>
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
    flexDirection: "row-reverse",
  },
  statusStrip: {
    width: 4,
  },
  checkbox: {
    position: "absolute",
    top: 10,
    left: 10,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  inner: {
    flex: 1,
    padding: 14,
    gap: 10,
  },
  topRow: {
    flexDirection: "row-reverse",
    alignItems: "flex-start",
    gap: 10,
  },
  info: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontSize: 15,
    textAlign: "right",
    lineHeight: 22,
  },
  caseNum: {
    fontSize: 12,
    textAlign: "right",
  },
  badge: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },
  badgeDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  badgeText: {
    fontSize: 10,
  },
  footer: {
    flexDirection: "row-reverse",
    gap: 12,
    borderTopWidth: 1,
    paddingTop: 10,
    alignItems: "center",
    flexWrap: "wrap",
  },
  footerItem: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    flex: 1,
    minWidth: 80,
  },
  footerText: {
    fontSize: 11,
    flex: 1,
    textAlign: "right",
  },
  dateText: {
    fontSize: 10,
  },
});
