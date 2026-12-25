import type { Picked } from "./photos";

/* A browser can draw the design on white paper itself. */
export const useFlatten = () => ({
  stage: null,
  async flatten(photo: Picked): Promise<Picked> {
    const image = new Image();
    image.src = photo.uri;
    await image.decode();
    const scale = Math.min(1, 1400 / Math.max(photo.width, photo.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(photo.width * scale));
    canvas.height = Math.max(1, Math.round(photo.height * scale));
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { uri: canvas.toDataURL("image/jpeg", 0.95), width: canvas.width, height: canvas.height, isJpeg: true };
  },
});
