import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Text } from "react-native";

import { api, lastWords, type Chat } from "../../api";
import { timeAgo } from "../../dates";
import { color } from "../../theme";
import { Loading, Notice, Problem, Row, Unread, useLive } from "../../ui";

/* Every chat with a client, the newest message first. */
export default function Inbox() {
  const router = useRouter();
  const [amount, setAmount] = useState(30);
  const [before, setBefore] = useState<Chat[]>([]); // Stays while more are loading
  const { data, error, isPulling, load, pull } = useLive(
    useCallback(() => api<{ chats: Chat[]; hasMore: boolean }>(`/chats?amount=${amount}`), [amount]),
    5,
  );
  const chats = data?.chats ?? before;
  if (!data && !before.length) return error ? <Problem text={error} onRetry={load} /> : <Loading />;
  return (
    <FlatList
      data={chats}
      keyExtractor={(chat) => chat.id}
      contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={isPulling} onRefresh={pull} tintColor={color.coral} />}
      ListHeaderComponent={error ? <Notice text={error} /> : undefined}
      ListEmptyComponent={<Text style={styles.empty}>Your chats with clients appear here after their first request.</Text>}
      onEndReached={() => {
        if (!data?.hasMore || amount >= 600) return;
        setBefore(data.chats);
        setAmount(Math.min(600, amount + 30));
      }}
      renderItem={({ item: chat }) => (
        <Row
          title={chat.clientName}
          text={lastWords(chat.last) || `No messages yet. Idea: ${chat.idea}`}
          onPress={() => router.push(`/chat/${chat.id}`)}
          side={<><Text style={styles.ago}>{timeAgo(chat.at)}</Text><Unread amount={chat.unread} /></>}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 10, width: "100%", maxWidth: 640, alignSelf: "center" },
  empty: { padding: 28, textAlign: "center", fontSize: 16, lineHeight: 23, color: color.muted },
  ago: { fontSize: 13, color: color.muted },
});
