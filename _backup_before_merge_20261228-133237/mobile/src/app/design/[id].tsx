import { useLocalSearchParams, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useRef, useState } from "react";
import { Image, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import type { Placement, Room, RoomPhoto } from "../../api";
import { readAmount } from "../../artist/QuoteForm";
import { RoomPicture, useRoomPhoto } from "../../artist/RoomPicture";
import { useRoom } from "../../artist/useRoom";
import { useFlatten } from "../../flatten";
import { Movable, type MovableActions } from "../../Movable";
import { pickPhoto } from "../../photos";
import { color } from "../../theme";
import { Button, Card, Field, Loading, Notice, Problem, useWork } from "../../ui";

const MIDDLE: Placement = { x: 0.5, y: 0.5, width: 0.4, angle: 0 };

export default function DesignScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { room, error, load, act, addPhoto } = useRoom(id);
  if (!room) return error ? <Problem text={error} onRetry={load} /> : <Loading />;
  return <Compose id={id} room={room} act={act} addPhoto={addPhoto} />;
}

/* The artist puts a design on the client's photo and sends it. */
function Compose({ id, room, act, addPhoto }: { id: string; room: Room } & Pick<ReturnType<typeof useRoom>, "act" | "addPhoto">) {
  const router = useRouter();
  const headerHeight = useHeaderHeight();
  const screen = useWindowDimensions();
  const designs = room.photos.filter((photo) => photo.kind === "design");
  const places = room.photos.filter((photo) => photo.kind !== "design");
  // A new version starts where the last one was, or where the client moved it.
  const [last] = useState(() => {
    const sent = [...room.posts].reverse().find((post) => post.kind === "design");
    const wish = sent && [...room.posts].reverse().find((post) => post.about === sent.number && post.design);
    return sent && { ...sent.design!, ...wish?.design };
  });
  const [designId, setDesignId] = useState(last?.photoId ?? designs.at(-1)?.id);
  const [bodyId, setBodyId] = useState(last?.bodyId ?? ([...places].reverse().find((photo) => photo.kind === "body") ?? places.at(-1))?.id);
  const [size, setSize] = useState(last?.size ?? "");
  const [price, setPrice] = useState(last?.pricePaise ? String(last.pricePaise / 100) : "");
  const [text, setText] = useState("");
  const actions = useRef<MovableActions>(null);
  const { stage, flatten } = useFlatten();
  const { busy, error, run } = useWork();

  const design = designs.find((photo) => photo.id === designId);
  const body = places.find((photo) => photo.id === bodyId);
  const add = (kind: "design" | "body") =>
    void run(kind, async () => {
      const photo = await pickPhoto("gallery");
      if (!photo) return;
      const added = await addPhoto(kind === "design" && !photo.isJpeg ? await flatten(photo) : photo, kind);
      if (kind === "design") setDesignId(added);
      else setBodyId(added);
    });
  const send = () =>
    void run("send", async () => {
      const { photoId: _photo, bodyId: _body, pricePaise: _price, ...look } = last ?? { photoId: "", bodyId: "", pricePaise: 0 };
      await act("/designs", {
        ...look,
        ...((body && actions.current?.place()) || MIDDLE),
        photoId: designId,
        bodyId: body?.id ?? null,
        size,
        price: price ? readAmount(price) : null,
        text,
      });
      if (router.canGoBack()) router.back();
      else router.replace(`/chat/${id}`);
    });

  const width = Math.min(screen.width - 32, 480);
  const wide = body ? Math.min(width, (screen.height * 0.5 * body.width) / body.height) : width;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
      {stage}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
        {!design && <Text style={styles.text}>Add your design: a drawing on white paper, or a picture with a white or see-through background. The white disappears on the skin.</Text>}
        {design && !body && (
          <>
            <Text style={styles.text}>Add a photo of the spot, or ask the client for one in the chat. Without it, they only see the design.</Text>
            <RoomPicture enquiryId={id} photo={design} width={Math.min(width, 240)} label="Your design" />
          </>
        )}
        {!design && body && <RoomPicture enquiryId={id} photo={body} width={wide} label="The client’s photo" />}
        {design && body && (
          <Place key={`${design.id} ${body.id}`} id={id} design={design} body={body} width={wide} start={last ?? MIDDLE} actions={actions} />
        )}
        {last?.more?.length ? <Text style={styles.text}>The other designs and texts on this photo stay where they are. Change them on the website.</Text> : null}
        <Button label={design ? "Another design" : "Add your design"} kind={design ? "light" : "coral"} icon="brush" busy={busy === "design"} onPress={() => add("design")} />
        <Button label={body ? "Another body photo" : "Add a body photo"} kind="light" icon="body" busy={busy === "body"} onPress={() => add("body")} />
        {places.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {places.map((photo, index) => <Thumb key={photo.id} id={id} photo={photo} label={`Body photo ${index + 1}`} chosen={photo.id === bodyId} onPress={() => setBodyId(photo.id)} />)}
          </ScrollView>
        )}
        <Card>
          <Field label="Real size" value={size} onChangeText={setSize} placeholder="8 cm wide" maxLength={40} />
          <Field label="Price in ₹" value={price} onChangeText={setPrice} keyboardType="number-pad" placeholder="5000" />
          <Field label="Message (optional)" value={text} onChangeText={setText} multiline maxLength={1500} />
          <Notice text={error} />
          {design && <Button label="Send to the client" icon="send" busy={busy === "send"} onPress={send} />}
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Place({ id, design, body, width, start, actions }: { id: string; design: RoomPhoto; body: RoomPhoto; width: number; start: Placement; actions: React.RefObject<MovableActions | null> }) {
  const skin = useRoomPhoto(id, body.id);
  const ink = useRoomPhoto(id, design.id);
  if (!skin || !ink) return <Loading />;
  return (
    <View style={{ gap: 10, alignItems: "center" }}>
      <Movable photo={skin} design={ink} width={width} height={(width * body.height) / body.width} start={start} aspect={design.width / design.height} actions={actions} />
      <Text style={styles.hint}>One finger moves it. Two fingers resize and turn it.</Text>
      <View style={styles.tools}>
        <Button label="Smaller" kind="light" onPress={() => actions.current?.resize(1 / 1.15)} />
        <Button label="Bigger" kind="light" onPress={() => actions.current?.resize(1.15)} />
        <Button label="Turn" kind="light" onPress={() => actions.current?.turn(15)} />
      </View>
    </View>
  );
}

function Thumb({ id, photo, label, chosen, onPress }: { id: string; photo: RoomPhoto; label: string; chosen: boolean; onPress: () => void }) {
  const source = useRoomPhoto(id, photo.id);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: chosen }} onPress={onPress} style={[styles.thumb, chosen && { borderColor: color.coral }]}>
      {source && <Image source={source} style={StyleSheet.absoluteFill} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, paddingBottom: 40, gap: 12, width: "100%", maxWidth: 512, alignSelf: "center" },
  text: { fontSize: 15, lineHeight: 22, color: color.muted },
  hint: { fontSize: 14, color: color.muted },
  tools: { flexDirection: "row", gap: 8 },
  thumb: { width: 72, height: 72, borderRadius: 12, overflow: "hidden", borderWidth: 3, borderColor: color.line },
});
