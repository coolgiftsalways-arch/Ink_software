import { Tabs } from "expo-router";
import { useCallback } from "react";

import { api, type EnquiryPage } from "../../api";
import { tab, tabBar } from "../../tabs";
import { useLive } from "../../ui";

// The first tab after the login.
export const unstable_settings = { anchor: "today" };

/* The numbers on the tabs. */
const readNews = async () => {
  const [{ unread }, page] = await Promise.all([
    api<{ unread: number }>("/chats/unread"),
    api<EnquiryPage>("/enquiries?status=new"),
  ]);
  return { unread, waiting: (page.counts.new ?? 0) + page.dueCount };
};

export default function ArtistTabs() {
  const { data } = useLive(useCallback(readNews, []), 15);
  return (
    <Tabs screenOptions={tabBar}>
      <Tabs.Screen name="today" options={tab("Today", "sunny")} />
      <Tabs.Screen name="enquiries" options={tab("Enquiries", "file-tray-full", data?.waiting)} />
      <Tabs.Screen name="inbox" options={tab("Inbox", "chatbubbles", data?.unread)} />
      <Tabs.Screen name="calendar" options={tab("Calendar", "calendar")} />
      <Tabs.Screen name="page" options={tab("My page", "brush")} />
    </Tabs>
  );
}
