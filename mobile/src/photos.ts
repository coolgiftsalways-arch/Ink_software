import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

export interface Picked {
  uri: string;
  width: number;
  height: number;
  isJpeg?: boolean;
}

/* From the gallery or the camera. Null when the person changed their mind. */
export async function pickPhoto(from: "gallery" | "camera"): Promise<Picked | null> {
  if (from === "camera") {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) throw new Error("Allow the camera in your phone’s settings, or choose a photo from the gallery.");
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1 };
  const result = await (from === "camera"
    ? ImagePicker.launchCameraAsync(options)
    : ImagePicker.launchImageLibraryAsync(options));
  const photo = result.canceled ? undefined : result.assets[0];
  return photo ? { uri: photo.uri, width: photo.width, height: photo.height, isJpeg: photo.mimeType === "image/jpeg" } : null;
}

/* Saves the photo again at a smaller size. That also leaves out details that
   phones hide in photos, such as the place where they were taken. */
async function shrink({ uri, width, height }: Picked, longest: number, maxBytes: number) {
  const context = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > longest) {
    context.resize(width > height ? { width: longest } : { height: longest });
  }
  const image = await context.renderAsync();
  for (const compress of [0.84, 0.74, 0.62, 0.5, 0.35]) {
    const saved = await image.saveAsync({ base64: true, compress, format: SaveFormat.JPEG });
    const text = saved.base64?.replace(/^data:[^,]*,/, "") ?? "";
    if (text && text.length * 0.75 <= maxBytes) return { text, width: saved.width, height: saved.height };
  }
  throw new Error("This photo is too detailed. Try a smaller one.");
}

/* The two sizes that the website uses. */
export async function prepare(photo: Picked) {
  const small = await shrink(photo, 700, 180_000);
  const large = await shrink(photo, 1600, 550_000);
  return { small: small.text, large: large.text, width: large.width, height: large.height };
}

/* One size is enough for a chat. */
export async function prepareForRoom(photo: Picked) {
  const { text, width, height } = await shrink(photo, 1400, 450_000);
  return { data: text, width, height };
}
