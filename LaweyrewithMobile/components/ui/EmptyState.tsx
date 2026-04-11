import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";

interface EmptyStateProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export default function EmptyState({ icon, title, description, actionLabel, onAction }: EmptyStateProps) {
  const c = useColors();
  return (
    <View style={styles.container}>
      <View style={[styles.iconCircle, { backgroundColor: c.surfaceElevated }]}>
        <Ionicons name={icon} size={36} color={c.textMuted} />
      </View>
      <Text style={[styles.title, { color: c.textPrimary }]}>{title}</Text>
      {description && <Text style={[styles.desc, { color: c.textSecondary }]}>{description}</Text>}
      {actionLabel && onAction && (
        <TouchableOpacity style={[styles.btn, { borderColor: c.borderLight }]} onPress={onAction} activeOpacity={0.7}>
          <Ionicons name="add" size={16} color={c.textPrimary} />
          <Text style={[styles.btnText, { color: c.textPrimary }]}>{actionLabel}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
    paddingHorizontal: 32,
    gap: 12,
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  desc: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
  },
  btn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 4,
  },
  btnText: {
    fontSize: 14,
    fontWeight: "600",
  },
});
