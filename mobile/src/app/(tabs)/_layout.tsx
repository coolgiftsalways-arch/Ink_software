import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";
import { Platform } from "react-native";

import { color } from "../../theme";
import type { IconName } from "../../ui";

const tab = (title: string, name: IconName) => ({
  title,
  tabBarIcon: ({ color: tint, size }: { color: any; size: number }) => <Ionicons name={name} color={tint} size={size} />,
});

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: color.paper },
        headerTitleStyle: { fontSize: 24, fontWeight: "800" },
        headerTitleAlign: "left",
        headerTintColor: color.ink,
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: color.paper },
        tabBarActiveTintColor: "#c9422e",
        tabBarInactiveTintColor: color.muted,
        tabBarStyle: { backgroundColor: color.card, borderTopColor: color.line, ...(Platform.OS === "web" && { height: 62 }) },
      }}
    >
      <Tabs.Screen name="index" options={tab("Artists", "people")} />
      <Tabs.Screen name="try-on" options={tab("Try a tattoo", "body")} />
      <Tabs.Screen name="me" options={tab("My studio", "brush")} />
    </Tabs>
  );
}
