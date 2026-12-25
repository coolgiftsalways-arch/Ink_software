import Ionicons from "@expo/vector-icons/Ionicons";
import { Platform } from "react-native";

import { color } from "./theme";
import type { IconName } from "./ui";

/* Both apps have the same tab bar. */
export const tab = (title: string, name: IconName, amount = 0) => ({
  title,
  tabBarIcon: ({ color: tint, size }: { color: unknown; size: number }) => <Ionicons name={name} color={tint as string} size={size} />,
  tabBarBadge: amount || undefined,
});

export const tabBar = {
  headerStyle: { backgroundColor: color.paper },
  headerTitleStyle: { fontSize: 24, fontWeight: "800" },
  headerTitleAlign: "left",
  headerTintColor: color.ink,
  headerShadowVisible: false,
  sceneStyle: { backgroundColor: color.paper },
  tabBarActiveTintColor: "#c9422e",
  tabBarInactiveTintColor: color.muted,
  tabBarBadgeStyle: { backgroundColor: "#c9422e", color: "#fff" },
  tabBarStyle: { backgroundColor: color.card, borderTopColor: color.line, ...(Platform.OS === "web" && { height: 62 }) },
} as const;
