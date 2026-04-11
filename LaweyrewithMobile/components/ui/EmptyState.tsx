import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { fonts } from "@/constants/colors";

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
      <View style={[styles.iconCircle, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Ionicons name={icon} size={34} color={c.textMuted} />
      </View>
      <Text style={[styles.title, { color: c.textPrimary, fontFamily: fonts.bold }]}>{title}</Text>
      {description && (
        <Text style={[styles.desc, { color: c.textSecondary, fontFamily: fonts.regular }]}>
          {description}
        </Text>
      )}
      {actionLabel && onAction && (
        <TouchableOpacity style={[styles.btn, { backgroundColor: c.white }]} onPress={onAction} activeOpacity={0.8}>
          <Text style={[styles.btnText, { color: c.black, fontFamily: fonts.bold }]}>{actionLabel}</Text>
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
    gap: 14,
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    marginBottom: 4,
  },
  title: {
    fontSize: 18,
    textAlign: "center",
  },
  desc: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 22,
  },
  btn: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 14,
    marginTop: 4,
  },
  btnText: {
    fontSize: 14,
  },
});
