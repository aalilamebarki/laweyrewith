import React from "react";
import { View, Text, TouchableOpacity, StyleSheet, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useColors } from "@/hooks/useColors";
import { fonts } from "@/constants/colors";

interface HeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  rightAction?: React.ReactNode;
  leftAction?: React.ReactNode;
  transparent?: boolean;
}

export default function Header({ title, subtitle, showBack, rightAction, leftAction, transparent }: HeaderProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  return (
    <View style={[
      styles.container,
      { paddingTop: topPad + 8 },
      !transparent && { backgroundColor: c.background, borderBottomColor: c.border, borderBottomWidth: 1 },
    ]}>
      <View style={styles.row}>
        {showBack ? (
          <TouchableOpacity
            style={[styles.iconBtn, { backgroundColor: c.surface }]}
            onPress={() => router.back()}
            hitSlop={8}
          >
            <Ionicons name="arrow-forward" size={18} color={c.textPrimary} />
          </TouchableOpacity>
        ) : leftAction ? leftAction : <View style={{ width: 40 }} />}

        <View style={styles.center}>
          <Text style={[styles.title, { color: c.textPrimary, fontFamily: fonts.bold }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle && (
            <Text style={[styles.subtitle, { color: c.textMuted, fontFamily: fonts.regular }]}>
              {subtitle}
            </Text>
          )}
        </View>

        {rightAction ? rightAction : <View style={{ width: 40 }} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  row: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  center: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  title: {
    fontSize: 17,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 11,
  },
});
