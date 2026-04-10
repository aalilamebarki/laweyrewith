import React from "react";
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from "react-native";
import { useColors } from "@/hooks/useColors";

export type FilterMode = "original" | "magic" | "bw" | "grayscale" | "shadow";

const FILTERS: { id: FilterMode; label: string; icon: string; desc: string }[] = [
  { id: "original",  label: "أصلي",       icon: "◎",  desc: "بلا معالجة" },
  { id: "magic",     label: "ذكي",        icon: "◈",  desc: "تعزيز تلقائي" },
  { id: "bw",        label: "أسود/أبيض",  icon: "◉",  desc: "تباين عالٍ" },
  { id: "grayscale", label: "رمادي",      icon: "◑",  desc: "تدرج رمادي" },
  { id: "shadow",    label: "إزالة ظل",   icon: "◐",  desc: "وضوح تام" },
];

interface Props {
  selected: FilterMode;
  onSelect: (f: FilterMode) => void;
}

export default function FilterBar({ selected, onSelect }: Props) {
  const c = useColors();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.container}
    >
      {FILTERS.map(f => {
        const isSelected = f.id === selected;
        return (
          <TouchableOpacity
            key={f.id}
            onPress={() => onSelect(f.id)}
            style={[
              styles.btn,
              {
                borderColor: isSelected ? c.white : c.border,
                backgroundColor: isSelected ? c.white : c.surface,
              },
            ]}
            activeOpacity={0.7}
          >
            <Text style={[styles.icon, { color: isSelected ? c.black : c.textMuted }]}>
              {f.icon}
            </Text>
            <Text style={[styles.label, { color: isSelected ? c.black : c.textSecondary }]}>
              {f.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    gap: 8,
    paddingVertical: 10,
    flexDirection: "row-reverse",
  },
  btn: {
    flexDirection: "column",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    gap: 2,
    minWidth: 72,
  },
  icon: {
    fontSize: 18,
    fontWeight: "300",
  },
  label: {
    fontSize: 11,
    fontWeight: "600",
  },
});
