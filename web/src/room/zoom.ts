/* How a photo is shown in its frame: how large, and which part of it. */
export interface View {
  scale: number;
  x: number; // Where the photo starts, as a share of the frame. Never more than 0
  y: number;
}
interface Point {
  x: number; // As a share of the frame
  y: number;
}

export const WHOLE: View = { scale: 1, x: 0, y: 0 };
const MOST = 6;

/* The photo always covers its frame. */
function fit({ scale, x, y }: View): View {
  const inside = (start: number) => Math.min(0, Math.max(1 - scale, start));
  return { scale, x: inside(x), y: inside(y) };
}

/* The point under the finger stays under the finger. */
export function zoomAt(view: View, point: Point, factor: number): View {
  const scale = Math.min(MOST, Math.max(1, view.scale * factor));
  const { x, y } = onPhoto(view, point);
  return fit({ scale, x: point.x - x * scale, y: point.y - y * scale });
}

export const pan = (view: View, x: number, y: number) => fit({ ...view, x: view.x + x, y: view.y + y });

/* From a place in the frame to a place on the photo. */
export const onPhoto = (view: View, point: Point): Point => ({
  x: (point.x - view.x) / view.scale,
  y: (point.y - view.y) / view.scale,
});
