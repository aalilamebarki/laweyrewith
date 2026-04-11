import React, { useEffect, useRef, useState, useCallback } from "react";
import { Animated, Text, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type ToastType = "success" | "error" | "warning" | "info";

interface ToastState {
  visible: boolean;
  message: string;
  type: ToastType;
}

const TYPE_CONFIG: Record<ToastType, { color: string; icon: keyof typeof Ionicons.glyphMap }> = {
  success: { color: "#00c853", icon: "checkmark-circle" },
  error: { color: "#ff1744", icon: "close-circle" },
  warning: { color: "#ffab00", icon: "alert-circle" },
  info: { color: "#448aff", icon: "information-circle" },
};

export function useToast() {
  const [state, setState] = useState<ToastState>({ visible: false, message: "", type: "success" });

  const show = useCallback((message: string, type: ToastType = "success") => {
    setState({ visible: true, message, type });
    setTimeout(() => setState(s => ({ ...s, visible: false })), 2800);
  }, []);

  return { ...state, show };
}

export default function Toast({ visible, message, type }: ToastState) {
  const insets = useSafeAreaInsets();
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(anim, { toValue: visible ? 1 : 0, useNativeDriver: true, tension: 80, friction: 12 }).start();
  }, [visible]);

  if (!visible && !anim) return null;

  const cfg = TYPE_CONFIG[type];

  return (
    <Animated.View style={[
      styles.container,
      {
        top: insets.top + 8,
        backgroundColor: cfg.color + "12",
        borderColor: cfg.color + "30",
        opacity: anim,
        transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }],
      },
    ]}>
      <Ionicons name={cfg.icon} size={18} color={cfg.color} />
      <Text style={[styles.text, { color: cfg.color }]}>{message}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    left: 16,
    right: 16,
    zIndex: 999,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  text: {
    fontSize: 13,
    fontWeight: "600",
    flex: 1,
    textAlign: "right",
  },
});
