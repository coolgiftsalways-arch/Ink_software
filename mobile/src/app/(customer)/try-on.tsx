import Ionicons from "@expo/vector-icons/Ionicons";
import { useRef, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";

import { Movable, type MovableActions } from "../../Movable";
import { pickPhoto, type Picked } from "../../photos";
import { color } from "../../theme";
import { Button, Notice, type IconName } from "../../ui";

const DESIGNS: [string, ImageSourcePropType][] = [
  ["Rose", require("../../../assets/designs/rose.png")],
  ["Butterfly", require("../../../assets/designs/butterfly.png")],
  ["Mandala", require("../../../assets/designs/mandala.png")],
  ["Fern", require("../../../assets/designs/fern.png")],
  ["Compass", require("../../../assets/designs/compass.png")],
  ["Mountains", require("../../../assets/designs/mountains.png")],
];

/* The photo stays on the phone. Nothing on this screen is sent anywhere. */
export default function TryOn() {
  const [photo, setPhoto] = useState<Picked>();
  const [design, setDesign] = useState<ImageSourcePropType>(DESIGNS[0]![1]);
  const [own, setOwn] = useState<ImageSourcePropType>();
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [error, setError] = useState("");
  const actions = useRef<MovableActions>(null);

  async function choose(from: "gallery" | "camera", use: (picked: Picked) => void) {
    setError("");
    try {
      const picked = await pickPhoto(from);
      if (picked) use(picked);
    } catch (pickError) {
      setError((pickError as Error).message);
    }
  }

  if (!photo) {
    return (
      <View style={styles.start}>
        <Ionicons name="body-outline" size={54} color={color.coral} />
        <Text style={styles.title}>See the tattoo on you first</Text>
        <Text style={styles.help}>Take a photo of the place where you want it. The photo stays on your phone.</Text>
        <Notice text={error} />
        <Button label="Take a photo" icon="camera" onPress={() => choose("camera", setPhoto)} />
        <Button label="Choose from gallery" icon="images" kind="light" onPress={() => choose("gallery", setPhoto)} />
      </View>
    );
  }

  const fit = Math.min(room.width / photo.width, room.height / photo.height);
  return (
    <View style={styles.page}>
      <View style={styles.room} onLayout={({ nativeEvent: { layout } }) => setRoom({ width: layout.width, height: layout.height })}>
        {fit > 0 && (
          <Movable
            key={photo.uri}
            photo={{ uri: photo.uri }}
            design={design}
            width={photo.width * fit}
            height={photo.height * fit}
            actions={actions}
          />
        )}
      </View>
      <Text style={styles.hint}>One finger moves it. Two fingers resize and turn it.</Text>
      <Notice text={error} />
      <View style={styles.tools}>
        <Tool label="Smaller" icon="remove" onPress={() => actions.current?.resize(1 / 1.2)} />
        <Tool label="Bigger" icon="add" onPress={() => actions.current?.resize(1.2)} />
        <Tool label="Turn" icon="refresh" onPress={() => actions.current?.turn(15)} />
        <Tool label="Reset" icon="locate" onPress={() => actions.current?.reset()} />
        <Tool label="Photo" icon="image" onPress={() => choose("gallery", setPhoto)} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.designs}>
        {[...DESIGNS, ...(own ? [["Your design", own] as const] : [])].map(([name, source]) => (
          <Pressable
            key={name}
            accessibilityRole="button"
            accessibilityLabel={name}
            accessibilityState={{ selected: source === design }}
            onPress={() => setDesign(source)}
            style={[styles.design, source === design && styles.chosen]}
          >
            <Image source={source} style={styles.thumb} resizeMode="contain" />
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Use your own design"
          style={[styles.design, styles.add]}
          onPress={() => choose("gallery", ({ uri }) => { const mine = { uri }; setOwn(mine); setDesign(mine); })}
        >
          <Ionicons name="add" size={28} color={color.ink} />
        </Pressable>
      </ScrollView>
    </View>
  );
}

function Tool({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.tool, pressed && { opacity: 0.5 }]}>
      <View style={styles.round}><Ionicons name={icon} size={22} color={color.ink} /></View>
      <Text style={styles.toolText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  start: { flex: 1, justifyContent: "center", gap: 14, padding: 28, width: "100%", maxWidth: 460, alignSelf: "center" },
  title: { fontSize: 24, fontWeight: "800", color: color.ink },
  help: { fontSize: 16, lineHeight: 23, color: color.muted, marginBottom: 8 },
  page: { flex: 1, padding: 14, gap: 10 },
  room: { flex: 1, alignItems: "center", justifyContent: "center" },
  hint: { textAlign: "center", fontSize: 14, color: color.muted },
  tools: { flexDirection: "row", justifyContent: "center", gap: 14 },
  tool: { alignItems: "center", gap: 3, minWidth: 52 },
  round: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: color.card, borderWidth: 1, borderColor: color.line },
  toolText: { fontSize: 13, color: color.ink },
  strip: { flexGrow: 0, marginHorizontal: -14 },
  designs: { gap: 10, paddingHorizontal: 14 },
  design: { width: 68, height: 68, padding: 7, borderRadius: 14, backgroundColor: color.card, borderWidth: 2, borderColor: color.line },
  chosen: { borderColor: color.coral },
  add: { alignItems: "center", justifyContent: "center", borderStyle: "dashed" },
  thumb: { width: "100%", height: "100%" },
});
