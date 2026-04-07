import React from "react";
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from "react-native";
import { useColors } from "@/hooks/useColors";

export type FilterMode = "original" | "magic" | "bw" | "grayscale";

const FILTERS: { id: FilterMode; label: string; icon: string }[] = [
  { id: "original", label: "أصلي",     icon: "🌄" },
  { id: "magic",    label: "ذكي",      icon: "✨" },
  { id: "bw",       label: "أبيض/أسود", icon: "⬛" },
  { id: "grayscale",label: "رمادي",    icon: "🌫" },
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
      {FILTERS.map(f => (
        <TouchableOpacity
          key={f.id}
          onPress={() => onSelect(f.id)}
          style={[
            styles.btn,
            { borderColor: f.id === selected ? c.primary : c.border,
              backgroundColor: f.id === selected ? c.primary + "20" : c.surface },
          ]}
          activeOpacity={0.7}
        >
          <Text style={styles.icon}>{f.icon}</Text>
          <Text style={[
            styles.label,
            { color: f.id === selected ? c.primary : c.textSecondary },
          ]}>
            {f.label}
          </Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    gap: 8,
    paddingVertical: 8,
    flexDirection: "row-reverse",
  },
  btn: {
    flexDirection: "column",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1.5,
    gap: 2,
    minWidth: 64,
  },
  icon: {
    fontSize: 20,
  },
  label: {
    fontSize: 11,
    fontWeight: "600",
  },
});
