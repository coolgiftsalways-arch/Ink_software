import { Tabs } from "expo-router";

import { tab, tabBar } from "../../tabs";

export default function CustomerTabs() {
  return (
    <Tabs screenOptions={tabBar}>
      <Tabs.Screen name="artists" options={tab("Artists", "people")} />
      <Tabs.Screen name="try-on" options={tab("Try a tattoo", "body")} />
    </Tabs>
  );
}
