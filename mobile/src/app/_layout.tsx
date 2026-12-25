import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { SessionProvider } from "../session";
import { color } from "../theme";

export default function Layout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SessionProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: color.paper },
            headerTintColor: color.ink,
            headerShadowVisible: false,
            headerBackButtonDisplayMode: "minimal",
            contentStyle: { backgroundColor: color.paper },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: "Artists" }} />
          <Stack.Screen name="artist/[slug]" options={{ title: "" }} />
        </Stack>
      </SessionProvider>
    </GestureHandlerRootView>
  );
}
