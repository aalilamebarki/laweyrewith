import { Tabs, router } from "expo-router";
import { Platform, View, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useEffect } from "react";

export default function AppLayout() {
  const { isAuthenticated, isLoading } = useAuth();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isLoading, isAuthenticated]);

  const tabBarHeight = 64 + (Platform.OS === "web" ? 34 : insets.bottom);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: tabBarHeight,
          paddingBottom: Platform.OS === "web" ? 34 : insets.bottom,
          paddingTop: 8,
          shadowColor: "#000",
          shadowOpacity: 0.2,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: -4 },
          elevation: 12,
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: "700", marginTop: 2 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "الملفات",
          tabBarIcon: ({ color, focused }) => (
            <View style={focused ? [styles.activeTab, { backgroundColor: colors.primary + "18" }] : null}>
              <Ionicons name={focused ? "briefcase" : "briefcase-outline"} size={22} color={color} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="clients"
        options={{
          title: "الموكلون",
          tabBarIcon: ({ color, focused }) => (
            <View style={focused ? [styles.activeTab, { backgroundColor: colors.primary + "18" }] : null}>
              <Ionicons name={focused ? "people" : "people-outline"} size={22} color={color} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="scanner"
        options={{
          title: "",
          tabBarIcon: () => (
            <View style={[styles.fabIcon, { backgroundColor: colors.primary }]}>
              <Ionicons name="camera" size={26} color="#fff" />
            </View>
          ),
          tabBarLabel: () => null,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: "الحساب",
          tabBarIcon: ({ color, focused }) => (
            <View style={focused ? [styles.activeTab, { backgroundColor: colors.primary + "18" }] : null}>
              <Ionicons name={focused ? "person" : "person-outline"} size={22} color={color} />
            </View>
          ),
        }}
      />
      {/* Hidden screens — accessible via router.push */}
      <Tabs.Screen name="review" options={{ href: null }} />
      <Tabs.Screen name="crop" options={{ href: null }} />
      <Tabs.Screen name="client-detail" options={{ href: null }} />
      <Tabs.Screen name="add-case" options={{ href: null }} />
      <Tabs.Screen name="add-client" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  activeTab: {
    width: 44,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  fabIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 26,
    shadowColor: "#3b82f6",
    shadowOpacity: 0.55,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 10,
    borderWidth: 3,
    borderColor: "#1e293b",
  },
});
