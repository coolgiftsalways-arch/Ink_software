import Ionicons from "@expo/vector-icons/Ionicons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useMemo, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, rupees, SERVER, type Enquiry, type Post, type Room } from "../../api";
import { DepositCard } from "../../artist/DepositCard";
import { hello } from "../../artist/QuoteForm";
import { OnSkin, RoomPicture } from "../../artist/RoomPicture";
import { useRoom } from "../../artist/useRoom";
import { dateTime, shortDay } from "../../dates";
import { pickPhoto } from "../../photos";
import { color } from "../../theme";
import { Button, confirm, Loading, Notice, Problem, useWork, whatsApp, type IconName } from "../../ui";

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const { room, error, load, act, addPhoto } = useRoom(id);
  const [text, setText] = useState("");
  const [isMore, setMore] = useState(false);
  const work = useWork();
  const newestFirst = useMemo(() => [...(room?.posts ?? [])].reverse(), [room?.posts]);
  if (!room) return error ? <Problem text={error} onRetry={load} /> : <Loading />;

  const send = () => {
    const message = text.trim();
    if (message) void work.run("send", async () => { await act("/messages", { text: message }); setText(""); });
  };
  const sendPhoto = (from: "gallery" | "camera") =>
    void work.run("photo", async () => {
      const photo = await pickPhoto(from);
      if (photo) await addPhoto(photo, "other");
      setMore(false);
    });
  const tellThem = () =>
    void work.run("tell", async () => {
      const { enquiry } = await api<{ enquiry: Enquiry }>(`/enquiries/${id}`);
      const hasDesign = room.posts.some((post) => post.kind === "design");
      const news = hasDesign ? "There’s something new about your design. Have a look and tell me what you think" : "Read my message and answer here";
      whatsApp(room.client.phone, `${hello(room.client.name, room.studioName)} ${news}: ${SERVER}/room/${enquiry.room}`);
    });
  const lastMine = newestFirst.find((post) => post.author === "artist")?.number;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <Stack.Screen
        options={{
          title: room.client.name,
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel="See the enquiry" hitSlop={10} style={{ padding: 8 }} onPress={() => router.navigate(`/enquiry/${id}`)}>
              <Ionicons name="information-circle-outline" size={25} color={color.ink} />
            </Pressable>
          ),
        }}
      />
      <FlatList
        inverted
        data={newestFirst}
        keyExtractor={(post) => String(post.number)}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListHeaderComponent={room.deposit?.state === "paid" ? <DepositCard room={room} act={act} /> : undefined}
        ListFooterComponent={<Text style={styles.start}>Their idea: {room.idea}{"\n"}Only you and {room.client.name} can see this chat.</Text>}
        renderItem={({ item: post }) => {
          const isMine = post.author === "artist";
          return (
            <View style={[styles.post, isMine && styles.minePost]}>
              <View style={[styles.bubble, isMine && styles.mine, (post.kind === "approved" || post.kind === "received") && styles.yes]}>
                <Content
                  room={room}
                  enquiryId={id}
                  post={post}
                  color={isMine && post.kind !== "received" ? "#fff" : color.ink}
                  onDelete={(photo) => confirm("Delete this photo for both of you?", "Delete", () => void work.run("delete", () => act(`/photos/${photo}`, undefined, "DELETE")))}
                />
              </View>
              <Text style={styles.time}>{dateTime(post.createdAt)}{post.number === lastMine && room.seen >= post.number ? ", seen" : ""}</Text>
            </View>
          );
        }}
      />
      <View style={[styles.bottom, { paddingBottom: 10 + insets.bottom }]}>
        <Notice text={work.error || error} />
        {room.client.isLockedOut && <Button label="They typed the 4 digits wrong. Unlock" kind="light" busy={work.busy === "unlock"} onPress={() => void work.run("unlock", () => act("/unlock"))} />}
        {isMore && (
          <View style={styles.more}>
            <Button label="Show a design on their skin" icon="brush" onPress={() => { setMore(false); router.push(`/design/${id}`); }} />
            <Button label="Send a photo" kind="light" icon="images" busy={work.busy === "photo"} onPress={() => sendPhoto("gallery")} />
            <Button label="Take a photo" kind="light" icon="camera" onPress={() => sendPhoto("camera")} />
            <Button label="Tell them on WhatsApp" kind="light" icon="logo-whatsapp" busy={work.busy === "tell"} onPress={tellThem} />
            {room.deposit?.state !== "paid" && <DepositCard room={room} act={act} />}
          </View>
        )}
        <View style={styles.write}>
          <Round label={isMore ? "Close" : "More"} icon={isMore ? "close" : "add"} onPress={() => setMore(!isMore)} />
          <TextInput accessibilityLabel="Message" placeholder={`Message ${room.client.name.split(/\s+/)[0]}`} placeholderTextColor="#767980" multiline {...(Platform.OS === "web" && { rows: 1 })} maxLength={1500} value={text} onChangeText={setText} style={styles.input} />
          <Round label="Send" icon="send" isDark isOff={!text.trim() || work.busy === "send"} onPress={send} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function Round({ label, icon, isDark = false, isOff = false, onPress }: { label: string; icon: IconName; isDark?: boolean; isOff?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: isOff }} disabled={isOff} onPress={onPress} style={[styles.round, isDark && styles.dark, isOff && { opacity: 0.4 }]}>
      <Ionicons name={icon} size={21} color={isDark ? "#fff" : color.ink} />
    </Pressable>
  );
}

function Content({ room, enquiryId, post, color: ink, onDelete }: { room: Room; enquiryId: string; post: Post; color: string; onDelete: (photoId: string) => void }) {
  const screen = useWindowDimensions();
  const width = Math.min(300, screen.width * 0.66);
  const versions = room.posts.filter(({ kind }) => kind === "design").map(({ number }) => number);
  const versionOf = (number: number | null) => `version ${versions.indexOf(number ?? 0) + 1}`;
  const plain = [styles.text, { color: ink }];
  const bold = [styles.text, styles.bold, { color: ink }];

  if (post.kind === "photo") {
    const photo = room.photos.find(({ id }) => id === post.photoId);
    if (!photo) return <Text style={plain}>Photo deleted</Text>;
    return (
      <>
        <RoomPicture enquiryId={enquiryId} photo={photo} width={width} label={photo.kind === "body" ? "Where the tattoo goes" : "Photo"} />
        <Text accessibilityRole="button" onPress={() => onDelete(photo.id)} style={[styles.delete, { color: ink }]}>Delete</Text>
      </>
    );
  }
  if (post.kind === "approved") return <Text style={bold}>I love it! Agreed on {versionOf(post.about)}.</Text>;
  if (post.kind === "deposit") return <Text style={bold}>Deposit: {rupees(post.amountPaise ?? 0)}</Text>;
  if (post.kind === "paid") return <Text style={bold}>I’ve paid the deposit.{post.text ? ` Reference: ${post.text}` : ""}</Text>;
  if (post.kind === "received") return <Text style={bold}>The deposit has arrived. Thank you!</Text>;
  if (post.kind === "missing") return <Text style={plain}>I can’t find your payment yet. Please check it in your UPI app.</Text>;
  if (post.kind === "refunded") return <Text style={bold}>I sent your deposit back.</Text>;
  // The first line is the day and "morning", "evening" and so on (server/wish.ts).
  if (post.kind === "move") {
    const [wish = "", ...note] = post.text.split("\n");
    const [day = "", part = "any"] = wish.split(" ");
    return <Text style={bold}>Can we move my date? {shortDay(day)}{part === "any" ? "" : `, ${part}`}{note.length ? `\n${note.join("\n")}` : ""}</Text>;
  }
  if (post.kind === "kept") return <Text style={plain}>That day doesn’t work for me, so your booked date stays.</Text>;
  if (post.kind === "moved") return <Text style={bold}>Your new date: {dateTime(post.text)}</Text>;
  if (post.kind === "cancelled") return <Text style={bold}>I have to cancel my booking.{post.text ? `\n${post.text}` : ""}</Text>;
  if (post.kind === "waived") return <Text style={plain}>You don’t need to pay a deposit.</Text>;
  return (
    <>
      {post.kind === "design" && <Text style={bold}>Design, {versionOf(post.number)}{post.design?.pricePaise ? `, ${rupees(post.design.pricePaise)}` : ""}</Text>}
      {post.kind === "change" && <Text style={bold}>Please change {versionOf(post.about)}</Text>}
      {post.design && <OnSkin enquiryId={enquiryId} photos={room.photos} at={post.design} width={width} />}
      {post.text !== "" && <Text selectable style={plain}>{post.text}</Text>}
    </>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12, width: "100%", maxWidth: 640, alignSelf: "center" },
  start: { padding: 12, textAlign: "center", fontSize: 14, lineHeight: 20, color: color.muted },
  post: { alignItems: "flex-start", gap: 3, maxWidth: "86%", alignSelf: "flex-start" },
  minePost: { alignItems: "flex-end", alignSelf: "flex-end" },
  bubble: { gap: 8, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 16, backgroundColor: color.card, borderWidth: 1, borderColor: color.line },
  mine: { backgroundColor: color.ink, borderColor: color.ink },
  yes: { backgroundColor: color.mint, borderColor: color.mint },
  text: { fontSize: 16, lineHeight: 22 },
  bold: { fontWeight: "700" },
  delete: { alignSelf: "flex-end", fontSize: 14, textDecorationLine: "underline" },
  time: { fontSize: 12, color: color.muted },
  bottom: { gap: 10, padding: 10, backgroundColor: color.card, borderTopWidth: 1, borderTopColor: color.line },
  more: { gap: 8 },
  write: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  input: { flex: 1, minHeight: 46, maxHeight: 120, paddingHorizontal: 15, paddingVertical: 11, fontSize: 16, color: color.ink, borderRadius: 23, borderWidth: 1, borderColor: "#a9a69c", backgroundColor: "#fff" },
  round: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: "#ebe7db" },
  dark: { backgroundColor: "#c9422e" },
});
