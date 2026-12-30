export class PhotoError extends Error {}

/* Draws the photo again at a smaller size. This also removes hidden details
   that phones save in photos, such as the place where they were taken.
   A logo or cut-out with see-through parts stays a PNG. */
async function shrink(photo: ImageBitmap, longest: number, maxBytes: number, transparent: boolean) {
  const scale = Math.min(1, longest / Math.max(photo.width, photo.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(photo.width * scale));
  canvas.height = Math.max(1, Math.round(photo.height * scale));
  const context = canvas.getContext("2d")!;
  if (!transparent) {
    context.fillStyle = "#fff"; // Behind see-through pictures
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.imageSmoothingQuality = "high";
  context.drawImage(photo, 0, 0, canvas.width, canvas.height);
  // An ordinary photo is much too big as a PNG.
  const seeThrough = transparent && context.getImageData(0, 0, canvas.width, canvas.height).data.some((value, at) => at % 4 === 3 && value < 250);
  if (seeThrough) {
    const text = canvas.toDataURL("image/png").split(",")[1] ?? "";
    if (text && text.length * 0.75 <= maxBytes) return { text, width: canvas.width, height: canvas.height };
    throw new PhotoError("is too detailed. Try a smaller version.");
  }
  for (const quality of [0.84, 0.74, 0.62, 0.5, 0.35]) {
    const text = canvas.toDataURL("image/jpeg", quality).split(",")[1] ?? "";
    if (text && text.length * 0.75 <= maxBytes) {
      return { text, width: canvas.width, height: canvas.height };
    }
  }
  throw new PhotoError("is too detailed. Try a smaller version.");
}

/* Opens the file with the browser's own decoder. If that fails, a plain image element is tried. */
async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file);
  } catch {
    // Fall through to the image element below.
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return await createImageBitmap(image);
  } catch {
    throw new PhotoError("can’t be opened here. Save it as a JPG or PNG and try again.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function preparePhoto(file: File, transparent = false) {
  const photo = await decode(file);
  try {
    const small = await shrink(photo, 700, transparent ? 380_000 : 180_000, transparent);
    const large = await shrink(photo, 1600, transparent ? 1_400_000 : 550_000, transparent);
    return { small: small.text, large: large.text, width: large.width, height: large.height };
  } finally {
    photo.close();
  }
}

// No real page can have this address: an @ is never in one.
export const EXAMPLE_SLUG = "@example";

export const photoUrl = (slug: string, id: string, size: "small" | "large" = "small") =>
  slug === EXAMPLE_SLUG ? `/example-photos/${id}-${size}.webp` : `/api/book/${slug}/photos/${id}/${size}.jpg`;

/* Makes the paper around a drawing pure white. In the Design Room white
   disappears, so only the ink stays on the skin. */
export function cleanPaper({ data, width, height }: Pick<ImageData, "data" | "width" | "height">) {
  const edge: [number, number, number][] = [];
  const step = Math.max(1, Math.floor(Math.min(width, height) / 100));
  const look = (x: number, y: number) => {
    const at = (y * width + x) * 4;
    edge.push([data[at]!, data[at + 1]!, data[at + 2]!]);
  };
  for (let x = 0; x < width; x += step) { look(x, 0); look(x, height - 1); }
  for (let y = 0; y < height; y += step) { look(0, y); look(width - 1, y); }
  // A bit darker than most of the paper, so shadows on it go too.
  const paper = [0, 1, 2].map((color) => {
    const sorted = edge.map((pixel) => pixel[color]!).sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length * 0.25)]! * 0.94;
  });
  if (Math.min(...paper) < 90) return false; // Not on light paper
  for (let at = 0; at < data.length; at += 4) {
    for (let color = 0; color < 3; color += 1) {
      data[at + color] = Math.min(255, (data[at + color]! * 255) / paper[color]!);
    }
  }
  return true;
}

/* Where the drawing is on its white paper, with a narrow edge. Without the empty
   paper, the size in cm is the size of the drawing. */
export function drawnPart({ data, width, height }: Pick<ImageData, "data" | "width" | "height">) {
  const [rows, columns] = [new Uint32Array(height), new Uint32Array(width)];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      if (Math.min(data[at]!, data[at + 1]!, data[at + 2]!) > 232) continue;
      rows[y]! += 1;
      columns[x]! += 1;
    }
  }
  // A single dark point can be dust.
  const [top, bottom, left, right] = [rows, columns].flatMap((line) => [line.findIndex((count) => count > 1), line.findLastIndex((count) => count > 1)]) as [number, number, number, number];
  if (top < 0 || left < 0) return { left: 0, top: 0, width, height };
  const edge = Math.ceil(Math.max(right - left, bottom - top) * 0.015) + 2;
  const [x, y] = [Math.max(0, left - edge), Math.max(0, top - edge)];
  return { left: x, top: y, width: Math.min(width, right + edge + 1) - x, height: Math.min(height, bottom + edge + 1) - y };
}

/* One size is enough for the Design Room. */
export async function prepareRoomPhoto(file: File, isDesign: boolean) {
  const photo = await createImageBitmap(file).catch(() => {
    throw new PhotoError("can’t be opened here. Save it as a JPG and try again.");
  });
  let source: ImageBitmap | undefined;
  try {
    let onPaper = true;
    if (isDesign) {
      const scale = Math.min(1, 1400 / Math.max(photo.width, photo.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(photo.width * scale));
      canvas.height = Math.max(1, Math.round(photo.height * scale));
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(photo, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      onPaper = cleanPaper(pixels);
      context.putImageData(pixels, 0, 0);
      const part = drawnPart(pixels);
      source = await createImageBitmap(canvas, part.left, part.top, part.width, part.height);
    }
    const { text, width, height } = await shrink(source ?? photo, 1400, 450_000, false);
    return { data: text, width, height, onPaper };
  } finally {
    photo.close();
    source?.close();
  }
}
