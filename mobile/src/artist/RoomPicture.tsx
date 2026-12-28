import { useEffect, useState } from "react";
import { Image, Platform, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";

import { loginHeader, roomPhotoUrl, type Design, type Layer, type RoomPhoto } from "../api";
import { color } from "../theme";

/* A browser can't send the login with a picture, so there it is loaded first. */
const loaded = new Map<string, Promise<string>>();
async function loadForBrowser(url: string) {
  const response = await fetch(url, { headers: loginHeader() });
  if (!response.ok) throw new Error("This photo can’t be loaded.");
  return URL.createObjectURL(await response.blob());
}

export function useRoomPhoto(enquiryId: string, id: string | undefined): ImageSourcePropType | undefined {
  const [uri, setUri] = useState<string>();
  const url = id && roomPhotoUrl(enquiryId, id);
  useEffect(() => {
    setUri(undefined);
    if (Platform.OS !== "web" || !url) return undefined;
    let isHere = true;
    if (!loaded.has(url)) loaded.set(url, loadForBrowser(url));
    loaded.get(url)!.then(
      (local) => isHere && setUri(local),
      () => loaded.delete(url),
    );
    return () => {
      isHere = false;
    };
  }, [url]);
  if (!url) return undefined;
  if (Platform.OS === "web") return uri ? { uri } : undefined;
  return { uri: url, headers: loginHeader() };
}

const shape = (photo: RoomPhoto, width: number) => ({ width, height: (width * photo.height) / photo.width });

export function RoomPicture({ enquiryId, photo, width, label }: { enquiryId: string; photo: RoomPhoto; width: number; label: string }) {
  const source = useRoomPhoto(enquiryId, photo.id);
  return (
    <View style={[styles.photo, shape(photo, width)]}>
      {source && <Image accessible accessibilityLabel={label} source={source} style={StyleSheet.absoluteFill} />}
    </View>
  );
}

/* What the website can do with a design and this app only names. */
function extras({ ink, fill }: Design) {
  return [
    ink && ink !== "own" && `${ink.startsWith("#") ? "own colour" : ink} ink`,
    fill && fill !== "none" && `${fill.startsWith("#") ? "own colour" : fill} fill`,
  ].filter(Boolean).join(", ");
}

function Tattoo({ enquiryId, photos, at, box }: { enquiryId: string; photos: RoomPhoto[]; at: Layer; box: { width: number; height: number } }) {
  const design = photos.find(({ id }) => id === at.photoId);
  const ink = useRoomPhoto(enquiryId, design?.id);
  if (!design || !ink) return null;
  const tattoo = shape(design, at.width * box.width);
  return (
    <Image
      source={ink}
      style={[
        styles.ink,
        tattoo,
        { left: at.x * box.width - tattoo.width / 2, top: at.y * box.height - tattoo.height / 2, transform: [{ rotate: `${at.angle}deg` }, { scaleX: at.isFlipped ? -1 : 1 }] },
      ]}
    />
  );
}

/* The design on the client's photo. The website also bends it around the arm. */
export function OnSkin({ enquiryId, photos, at, width }: { enquiryId: string; photos: RoomPhoto[]; at: Design; width: number }) {
  const design = photos.find(({ id }) => id === at.photoId);
  const body = photos.find(({ id }) => id === at.bodyId);
  const skin = useRoomPhoto(enquiryId, body?.id);
  if (!design) return null;
  if (!body) return <RoomPicture enquiryId={enquiryId} photo={design} width={width} label="The design" />;
  const box = shape(body, width);
  const more = extras(at);
  return (
    <>
      <View accessible accessibilityLabel="The design on the client’s photo" style={[styles.photo, styles.skin, box]}>
        {skin && <Image source={skin} style={StyleSheet.absoluteFill} />}
        {skin && [at, ...(at.more ?? [])].map((one, index) => <Tattoo key={index} enquiryId={enquiryId} photos={photos} at={one} box={box} />)}
      </View>
      {more !== "" && <Text style={styles.more}>On the website: {more}</Text>}
    </>
  );
}

const styles = StyleSheet.create({
  photo: { overflow: "hidden", borderRadius: 12, backgroundColor: color.line },
  skin: { isolation: "isolate" },
  ink: { position: "absolute", opacity: 0.86, mixBlendMode: "multiply" },
  more: { fontSize: 13, color: color.muted },
});
