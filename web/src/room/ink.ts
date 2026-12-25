/* Draws a design as ink in skin: it bends around the arm or leg, and the
   light and texture of the skin stay visible in it. */

import type { Age, Look, Placement } from "./types.ts";

export type Pixels = Pick<ImageData, "data" | "width" | "height">;

/* The arm or leg under the design, as a tube seen from the side. Along it
   (`s`), its two edges are straight lines: at + s * slope. */
export interface Limb {
  x: number; // Where it was measured, in pixels
  y: number;
  across: [number, number]; // Direction from edge to edge
  left: Edge;
  right: Edge;
}
interface Edge {
  at: number;
  slope: number;
}

export const CURVE = 0.85; // How far a design bends when nobody chose it
export const STRENGTH = 0.8;

const mix = (from: number, to: number, share: number) => from + (to - from) * share;
const step = (from: number, to: number, value: number) => {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
};
const light = (red: number, green: number, blue: number) => 0.299 * red + 0.587 * green + 0.114 * blue;

/* Finds the edges of the skin around a point. Empty when there are none, for
   example on a back that fills the photo: then the design stays flat. */
export function findLimb({ data, width, height }: Pixels, x: number, y: number): Limb | undefined {
  const color = (px: number, py: number) => {
    const at = (Math.min(height - 1, Math.max(0, Math.round(py))) * width + Math.min(width - 1, Math.max(0, Math.round(px)))) * 4;
    const [red, green, blue] = [data[at]!, data[at + 1]!, data[at + 2]!];
    const bright = light(red, green, blue);
    return [bright, red - bright, blue - bright] as const;
  };
  const near: (readonly [number, number, number])[] = [];
  for (let dx = -4; dx <= 4; dx += 2) for (let dy = -4; dy <= 4; dy += 2) near.push(color(x + dx, y + dy));
  const skin = [0, 1, 2].map((part) => near.map((item) => item[part]!).sort((a, b) => a - b)[12]!);

  const isSkin = (px: number, py: number, bright: number) => {
    const [now, red, blue] = color(px, py);
    return Math.hypot(red - skin[1]!, blue - skin[2]!) < 26 && Math.abs(now - bright) < 42;
  };
  // Walks from a point until the skin ends. Empty at the edge of the photo.
  const walk = (px: number, py: number, dx: number, dy: number) => {
    let bright = color(px, py)[0];
    let misses = 0;
    for (let far = 1; ; far += 1) {
      const [nx, ny] = [px + dx * far, py + dy * far];
      if (nx < 0 || ny < 0 || nx > width - 1 || ny > height - 1) return undefined;
      if (isSkin(nx, ny, bright)) {
        misses = 0;
        bright = mix(bright, color(nx, ny)[0], 0.2); // Skin gets darker slowly, a background suddenly
      } else if ((misses += 1) === 3) return far - 3;
    }
  };

  // Straight across is where the skin is narrowest.
  let best: { across: [number, number]; size: number } | undefined;
  for (let turn = 0; turn < 36; turn += 1) {
    const angle = (turn * Math.PI) / 36;
    const across: [number, number] = [Math.cos(angle), Math.sin(angle)];
    const right = walk(x, y, ...across);
    const left = walk(x, y, -across[0], -across[1]);
    if (right === undefined || left === undefined) continue;
    if (!best || right + left < best.size) best = { across, size: right + left };
  }
  if (!best || best.size < Math.min(width, height) * 0.08) return undefined;

  // The same a bit higher and lower, because arms get narrower.
  const { across, size } = best;
  const found: { s: number; left: number; right: number }[] = [];
  for (let part = -4; part <= 4; part += 1) {
    const s = (part / 8) * size;
    const [px, py] = [x - across[1] * s, y + across[0] * s];
    if (px < 0 || py < 0 || px > width - 1 || py > height - 1 || !isSkin(px, py, color(x, y)[0])) continue;
    const right = walk(px, py, ...across);
    const left = walk(px, py, -across[0], -across[1]);
    if (right === undefined || left === undefined) continue;
    if (right + left > size * 0.7 && right + left < size * 1.5) found.push({ s, left: -left, right });
  }
  const line = (side: "left" | "right"): Edge => {
    const middleS = found.reduce((sum, item) => sum + item.s, 0) / found.length;
    const middle = found.reduce((sum, item) => sum + item[side], 0) / found.length;
    const spread = found.reduce((sum, item) => sum + (item.s - middleS) ** 2, 0);
    const slope = found.length < 4 ? 0 : found.reduce((sum, item) => sum + (item.s - middleS) * (item[side] - middle), 0) / spread;
    return { at: middle - slope * middleS, slope };
  };
  // An arm has two long, straight edges. A shadow or the lines of a palm don't.
  if (found.length < 7) return undefined;
  const limb = { x, y, across, left: line("left"), right: line("right") };
  const misfit = (side: "left" | "right") =>
    Math.sqrt(found.reduce((sum, item) => sum + (item[side] - limb[side].at - limb[side].slope * item.s) ** 2, 0) / found.length);
  const isStraight = Math.max(misfit("left"), misfit("right")) < size * 0.045;
  const isEven = Math.max(Math.abs(limb.left.slope), Math.abs(limb.right.slope)) < 0.5;
  return isStraight && isEven ? limb : undefined;
}

/* The darkest parts of a design, so that a soft grey one still becomes black. */
export function darkest({ data }: Pixels) {
  const seen: number[] = [];
  for (let at = 0; at < data.length; at += 4) {
    const bright = light(data[at]!, data[at + 1]!, data[at + 2]!) / 255;
    if (bright < 0.92) seen.push(bright);
  }
  seen.sort((a, b) => a - b);
  return Math.min(0.5, seen[Math.floor(seen.length * 0.04)] ?? 0);
}

/* Ink is never perfectly even. The same for everybody who looks. */
const uneven = (x: number, y: number) => {
  const value = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return value - Math.floor(value);
};

/* Colours the skin where the design is. `soft` is the same photo, blurred:
   the difference is the texture of the skin. Returns only the changed part. */
export function paintInk({
  skin,
  soft,
  design,
  pale,
  halo,
  age = "healed",
  at,
  limb,
}: {
  skin: Pixels;
  soft: Pixels;
  design: Pixels;
  pale?: Pixels; // Where white ink goes, the same size as the design
  halo?: Pixels; // The design, very blurred: fresh skin is red around the ink
  age?: Age;
  at: Placement & Look;
  limb: Limb | undefined;
}) {
  const { width, height } = skin;
  const wide = at.width * width;
  const high = (wide * design.height) / design.width;
  const [midX, midY] = [at.x * width, at.y * height];
  const angle = (at.angle * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const reachX = (Math.abs(cos) * wide + Math.abs(sin) * high) / 2;
  const reachY = (Math.abs(sin) * wide + Math.abs(cos) * high) / 2;
  const left = Math.max(0, Math.floor(midX - reachX));
  const top = Math.max(0, Math.floor(midY - reachY));
  const right = Math.min(width, Math.ceil(midX + reachX));
  const bottom = Math.min(height, Math.ceil(midY + reachY));
  const size = { width: Math.max(1, right - left), height: Math.max(1, bottom - top) };
  const data = new Uint8ClampedArray(size.width * size.height * 4);
  const isFresh = age === "fresh";
  const power = (at.strength ?? STRENGTH) * { fresh: 1.12, healed: 0.98, old: 0.7 }[age];
  const tone = age === "old" ? [4, 16, 18] : [3, 7, 11]; // Black ink looks slightly blue under skin, and more with the years
  const curve = limb ? (at.curve ?? CURVE) : 0;

  /* Where a point lies on the skin once it is rolled out flat. */
  const unroll = (px: number, py: number) => {
    const { across, left: one, right: two } = limb!;
    const [dx, dy] = [px - limb!.x, py - limb!.y];
    const q = dx * across[0] + dy * across[1];
    const s = dy * across[0] - dx * across[1];
    const start = one.at + one.slope * s;
    const end = two.at + two.slope * s;
    const radius = Math.max(1, (end - start) / 2);
    const side = (q - (start + end) / 2) / radius;
    return { q, s, side, arc: radius * Math.asin(Math.min(1, Math.max(-1, side))) };
  };
  const middle = curve ? unroll(midX, midY) : undefined;

  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      let [dx, dy] = [x + 0.5 - midX, y + 0.5 - midY];
      let show = 1;
      if (middle) {
        const point = unroll(x + 0.5, y + 0.5);
        if (Math.abs(point.side) >= 1) continue; // Behind the arm
        const roll = mix(point.q - middle.q, point.arc - middle.arc, curve);
        const along = point.s - middle.s;
        const { across } = limb!;
        dx = across[0] * roll - across[1] * along;
        dy = across[1] * roll + across[0] * along;
        show = step(1, 0.9, Math.abs(point.side));
      }
      const across = ((dx * cos + dy * sin) / wide) * (at.isFlipped ? -1 : 1);
      const u = (across + 0.5) * design.width - 0.5;
      const v = ((dy * cos - dx * sin) / high + 0.5) * design.height - 0.5;
      if (u < 0 || v < 0 || u >= design.width - 1 || v >= design.height - 1) continue;

      const from = (Math.floor(v) * design.width + Math.floor(u)) * 4;
      const [fx, fy] = [u % 1, v % 1];
      const below = from + design.width * 4;
      const read = (part: number, { data: source } = design) =>
        mix(mix(source[from + part]!, source[from + 4 + part]!, fx), mix(source[below + part]!, source[below + 4 + part]!, fx), fy) / 255;
      let red = read(0);
      let green = read(1);
      let blue = read(2);
      const dark = 1 - Math.min(red, green, blue);
      const white = pale ? step(0.04, 0.6, 1 - read(0, pale)) : 0;
      const sore = isFresh && halo ? (1 - read(1, halo)) * step(0, 0.08, 0.5 - Math.abs(across)) * step(0, 0.08, 0.5 - Math.abs(v / design.height - 0.5)) : 0;
      const isInk = Math.max(step(0.04, 0.16, dark), white); // Paper is never quite white
      show *= Math.max(isInk, Math.min(1, sore * 4));
      if (show < 0.004) continue;

      const grey = light(red, green, blue);
      const vivid = isFresh ? 0.95 : age === "old" ? 0.65 : 0.85; // Skin over the ink takes some colour away
      red = mix(grey, red, vivid);
      green = mix(grey, green, vivid);
      blue = mix(grey, blue, vivid);
      const here = (y * width + x) * 4;
      const amount = 1 - light(red, green, blue);
      const dull = 1 - (Math.max(red, green, blue) - Math.min(red, green, blue));
      const strength = Math.min(0.94, power * (0.96 + 0.04 * uneven(x, y)));
      const texture = light(
        skin.data[here]! - soft.data[here]!,
        skin.data[here + 1]! - soft.data[here + 1]!,
        skin.data[here + 2]! - soft.data[here + 2]!,
      );
      const to = ((y - top) * size.width + (x - left)) * 4;
      const paint = (part: number, ink: number, soreness: number, whiteInk: number) => {
        const bare = skin.data[here + part]! * (1 - Math.min(0.5, sore) * soreness);
        const inked = bare * (1 - (1 - ink) * strength) + amount * (tone[part]! * dull + texture * 0.7);
        data[to + part] = mix(inked, mix(bare, whiteInk, 0.75) + texture * 0.5, white * strength);
      };
      paint(0, red, 0.04, 252);
      paint(1, green, 0.55, 244);
      paint(2, blue, 0.5, 232);
      data[to + 3] = show * 255;
    }
  }
  return { left, top, ...size, data };
}
