import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { IS_PRO } from "../api";
import { SessionProvider, useSession } from "../session";
import { color } from "../theme";
import { Loading, Problem } from "../ui";

export default function Layout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SessionProvider>
        <StatusBar style="dark" />
        <Screens />
      </SessionProvider>
    </GestureHandlerRootView>
  );
}

function Screens() {
  const { studio, isLoading, problem, retry } = useSession();
  if (IS_PRO && (isLoading || problem)) {
    return (
      <View style={{ flex: 1, justifyContent: "center", backgroundColor: color.paper }}>
        {isLoading ? <Loading /> : <Problem text={problem} onRetry={retry} />}
      </View>
    );
  }
  const hidden = { headerShown: false };
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: color.paper },
        headerTintColor: color.ink,
        headerShadowVisible: false,
        headerBackButtonDisplayMode: "minimal",
        contentStyle: { backgroundColor: color.paper },
      }}
    >
      <Stack.Screen name="index" options={hidden} />
      <Stack.Protected guard={!IS_PRO}>
        <Stack.Screen name="(customer)" options={{ ...hidden, title: "Artists" }} />
        <Stack.Screen name="artist/[slug]" options={{ title: "" }} />
      </Stack.Protected>
      <Stack.Protected guard={IS_PRO && !studio} redirectTo="(artist)">
        <Stack.Screen name="login" options={hidden} />
      </Stack.Protected>
      <Stack.Protected guard={IS_PRO && Boolean(studio)} redirectTo="login">
        <Stack.Screen name="(artist)" options={{ ...hidden, title: "Back" }} />
        <Stack.Screen name="enquiry/[id]" options={{ title: "Enquiry" }} />
        <Stack.Screen name="chat/[id]" options={{ title: "Chat" }} />
        <Stack.Screen name="design/[id]" options={{ title: "New design" }} />
      </Stack.Protected>
    </Stack>
  );
}
