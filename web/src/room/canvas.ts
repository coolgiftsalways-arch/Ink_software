/* Pictures of the Design Room as pixels, and all parts of a design as one. */

import { darkest, type Pixels } from "./ink.ts";
import { isPlain, redraw } from "./look.ts";
import type { Layer, Look, RoomPhoto } from "./types.ts";

export const SMALL = 260; // Enough to find the edges of an arm

export function pixels(image: HTMLImageElement | HTMLCanvasElement, width: number, height: number, blur = 1) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  canvas.width = Math.max(2, Math.round(width));
  canvas.height = Math.max(2, Math.round(height));
  context.imageSmoothingQuality = "high";
  // Thin lines break when a picture gets much smaller at once, so it is halved
  // until it nearly fits.
  let [from, wide, high] = [image, image.width, image.height];
  while (blur === 1 && wide > canvas.width * 2 && high > canvas.height * 2) {
    const half = document.createElement("canvas");
    [half.width, half.height] = [Math.ceil(wide / 2), Math.ceil(high / 2)];
    const halfContext = half.getContext("2d")!;
    halfContext.imageSmoothingQuality = "high";
    halfContext.drawImage(from, 0, 0, half.width, half.height);
    [from, wide, high] = [half, half.width, half.height];
  }
  if (blur > 1) {
    // Smaller and back again is a blur that works in every browser.
    const small = document.createElement("canvas");
    small.width = Math.max(2, Math.round(width / blur));
    small.height = Math.max(2, Math.round(height / blur));
    const smallContext = small.getContext("2d")!;
    smallContext.imageSmoothingQuality = "high";
    smallContext.drawImage(image, 0, 0, small.width, small.height);
    context.drawImage(small, 0, 0, canvas.width, canvas.height);
  } else context.drawImage(from, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/* Redrawing takes a moment, and the chat shows the same design many times. */
const drawn = new Map<string, { color: HTMLCanvasElement; pale?: HTMLCanvasElement }>();

export function toCanvas({ data, width, height }: Pixels) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
  return canvas;
}

export function redrawn(image: HTMLImageElement, design: RoomPhoto, look: Look) {
  const key = [design.id, look.ink, look.fill, look.line, look.shade].join();
  let made = drawn.get(key);
  if (!made) {
    const zoom = Math.min(1, 900 / Math.max(design.width, design.height));
    const black = darkest(pixels(image, 160, (160 * design.height) / design.width));
    const { color, pale } = redraw(pixels(image, design.width * zoom, design.height * zoom), look, black);
    made = { color: toCanvas(color), ...(pale && { pale: toCanvas(pale) }) };
    if (drawn.size > 23) drawn.delete(drawn.keys().next().value!);
    drawn.set(key, made);
  }
  return made;
}

/* How much of the photo the parts take together, in pixels of the photo. */
export function around(layers: Layer[], photos: RoomPhoto[], body: { width: number; height: number }) {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { photoId, x, y, width, angle } of layers) {
    const design = photos.find(({ id }) => id === photoId);
    if (!design) continue;
    const wide = width * body.width;
    const high = (wide * design.height) / design.width;
    const [cos, sin] = [Math.abs(Math.cos((angle * Math.PI) / 180)), Math.abs(Math.sin((angle * Math.PI) / 180))];
    const [halfX, halfY] = [(cos * wide + sin * high) / 2, (sin * wide + cos * high) / 2];
    left = Math.min(left, x * body.width - halfX);
    right = Math.max(right, x * body.width + halfX);
    top = Math.min(top, y * body.height - halfY);
    bottom = Math.max(bottom, y * body.height + halfY);
  }
  return { left, top, width: right - left, height: bottom - top };
}

export interface Flat {
  color: HTMLCanvasElement;
  pale?: HTMLCanvasElement; // Where white ink goes
  x: number; // Its middle on the photo, in pixels of the photo
  y: number;
  width: number;
}

/* All parts of a design in one picture on white paper. */
export async function flatten(layers: Layer[], photos: RoomPhoto[], url: (id: string) => string, body: { width: number; height: number }): Promise<Flat> {
  const known = layers.filter(({ photoId }) => photos.some(({ id }) => id === photoId));
  const place = around(known, photos, body);
  const zoom = 1000 / Math.max(place.width, place.height);
  const sheet = () => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(place.width * zoom));
    canvas.height = Math.max(1, Math.round(place.height * zoom));
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.globalCompositeOperation = "multiply"; // Paper over a drawing hides nothing
    context.imageSmoothingQuality = "high";
    return context;
  };
  const color = sheet();
  let pale: CanvasRenderingContext2D | undefined;
  for (const layer of known) {
    const design = photos.find(({ id }) => id === layer.photoId)!;
    const image = new Image();
    image.src = url(design.id);
    await image.decode();
    const art: { color: CanvasImageSource; pale?: HTMLCanvasElement } = isPlain(layer) ? { color: image } : redrawn(image, design, layer);
    const wide = layer.width * body.width * zoom;
    const high = (wide * design.height) / design.width;
    const put = (context: CanvasRenderingContext2D, picture: CanvasImageSource) => {
      context.save();
      context.translate((layer.x * body.width - place.left) * zoom, (layer.y * body.height - place.top) * zoom);
      context.rotate((layer.angle * Math.PI) / 180);
      if (layer.isFlipped) context.scale(-1, 1);
      context.drawImage(picture, -wide / 2, -high / 2, wide, high);
      context.restore();
    };
    put(color, art.color);
    if (art.pale) put((pale ??= sheet()), art.pale);
  }
  return { color: color.canvas, ...(pale && { pale: pale.canvas }), x: place.left + place.width / 2, y: place.top + place.height / 2, width: place.width };
}

/* The size on the skin, like "8.5 × 6 cm". `photoCm` is how wide the whole
   photo is in reality. Empty when nobody measured it. */
export function realSize(layers: Layer[], photos: RoomPhoto[], body: RoomPhoto | undefined, photoCm: number | null | undefined) {
  if (!body || !photoCm || !layers.length) return "";
  // One design is measured along itself, also when it is turned.
  const size = around(layers.length === 1 ? [{ ...layers[0]!, angle: 0 }] : layers, photos, body);
  if (!Number.isFinite(size.width)) return "";
  const cm = (value: number) => {
    const real = (value / body.width) * photoCm;
    return real < 10 ? Math.round(real * 10) / 10 : Math.round(real);
  };
  return `${cm(size.width)} × ${cm(size.height)} cm`;
}
