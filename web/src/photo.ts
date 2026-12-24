export class PhotoError extends Error {}

/* Draws the photo again at a smaller size. This also removes hidden details
   that phones save in photos, such as the place where they were taken. */
async function shrink(photo: ImageBitmap, longest: number, maxBytes: number) {
  const scale = Math.min(1, longest / Math.max(photo.width, photo.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(photo.width * scale));
  canvas.height = Math.max(1, Math.round(photo.height * scale));
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff"; // Behind see-through pictures
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(photo, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.84, 0.74, 0.62, 0.5, 0.35]) {
    const text = canvas.toDataURL("image/jpeg", quality).split(",")[1] ?? "";
    if (text && text.length * 0.75 <= maxBytes) {
      return { text, width: canvas.width, height: canvas.height };
    }
  }
  throw new PhotoError("is too detailed. Try a smaller version.");
}

export async function preparePhoto(file: File) {
  const photo = await createImageBitmap(file).catch(() => {
    throw new PhotoError("can’t be opened here. Save it as a JPG and try again.");
  });
  try {
    const small = await shrink(photo, 700, 180_000);
    const large = await shrink(photo, 1600, 550_000);
    return { small: small.text, large: large.text, width: large.width, height: large.height };
  } finally {
    photo.close();
  }
}

export const photoUrl = (slug: string, id: string, size: "small" | "large" = "small") =>
  `/api/book/${slug}/photos/${id}/${size}.jpg`;
