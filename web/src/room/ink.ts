/* Draws a design as ink in skin: it bends around the arm or leg, and the
   light and texture of the skin stay visible in it. */

import { blur } from "./look.ts";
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
  hold?: number; // How surely this is an arm, from 0 (flat) to 1
}
interface Edge {
  at: number;
  slope: number;
}

export const CURVE = 0.85; // How far a design bends when nobody chose it
export const STRENGTH = 0.9;

const mix = (from: number, to: number, share: number) => from + (to - from) * share;
const step = (from: number, to: number, value: number) => {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
};
const light = (red: number, green: number, blue: number) => 0.299 * red + 0.587 * green + 0.114 * blue;

/* How far the colour is from grey towards skin. The same for light and dark
   skin in the sun and in the shade, and about zero for walls and most clothes. */
const warmth = (red: number, green: number, blue: number) => (red - blue) / Math.max(24, light(red, green, blue));

export interface Body {
  limb: Limb | undefined;
  skin: Skin | undefined;
}
/* Where there is skin, from 0 to 1. Ink never goes anywhere else. */
export interface Skin {
  data: Float32Array;
  width: number;
  height: number;
}

/* What was measured on a photo, because a design is dragged over it slowly. */
const measured = new WeakMap<Pixels["data"], { skins: Skin[]; limbs: Map<number, Limb | undefined> }>();
const GRID = 9;
const REACH = 27;

/* Finds the skin around a point, and the arm or leg it belongs to. The arm is
   measured at many places near the design, and the nearest count most. So the
   bend changes smoothly from the arm to the wrist, and while it is dragged. */
export function findBody(photo: Pixels, x: number, y: number): Body {
  const { data, width, height } = photo;
  const start = nearestSkin(photo, x, y);
  if (!start) return { limb: findLimb(photo, x, y), skin: undefined };
  let known = measured.get(data);
  if (!known) measured.set(data, (known = { skins: [], limbs: new Map() }));
  const { skins, limbs } = known;
  let skin = skins.find((one) => one.data[start.at]! > 0.5);
  if (!skin) {
    skin = findSkin(photo, start.at, start.warm);
    if (!skin) return { limb: findLimb(photo, x, y), skin: undefined };
    skins.push(skin);
  }

  const near: { limb: Limb | undefined; weight: number }[] = [];
  for (let gy = Math.ceil((start.y - REACH) / GRID) * GRID; gy <= start.y + REACH; gy += GRID) {
    for (let gx = Math.ceil((start.x - REACH) / GRID) * GRID; gx <= start.x + REACH; gx += GRID) {
      const far = Math.hypot(gx - start.x, gy - start.y) / REACH;
      if (far >= 1 || gx < 0 || gy < 0 || gx >= width || gy >= height) continue;
      const at = gy * width + gx;
      if (skin.data[at]! < 0.9) continue;
      const id = at + skins.indexOf(skin) * width * height;
      if (!limbs.has(id)) limbs.set(id, findLimb(photo, gx, gy, skin));
      near.push({ limb: limbs.get(id), weight: (1 - far * far) ** 2 });
    }
  }
  return { limb: blend(near, x, y), skin };
}

/* One arm from many measurements, seen from one point. */
function blend(near: { limb: Limb | undefined; weight: number }[], x: number, y: number): Limb | undefined {
  // Twice the angle, because an arm looks the same from both sides.
  const angleOf = ({ across }: Limb) => Math.atan2(across[1], across[0]);
  let [cos, sin] = [0, 0];
  for (const { limb, weight } of near) {
    if (!limb) continue;
    cos += Math.cos(2 * angleOf(limb)) * weight;
    sin += Math.sin(2 * angleOf(limb)) * weight;
  }
  const middle = Math.atan2(sin, cos) / 2;
  const sum = { all: 0, used: 0, turn: 0, left: 0, right: 0, leftSlope: 0, rightSlope: 0 };
  for (const { limb, weight } of near) {
    sum.all += weight;
    if (!limb) continue;
    let turn = angleOf(limb) - middle;
    const isTurned = Math.cos(turn) < 0; // Its left is our right
    if (isTurned) turn += Math.PI;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    const share = weight * step(0.6, 0.3, Math.abs(turn)); // Leaves out another arm
    const [a, b] = limb.across;
    const q = (x - limb.x) * a + (y - limb.y) * b;
    const s = (y - limb.y) * a - (x - limb.x) * b;
    const [one, two] = [limb.left, limb.right].map((edge) => edge.at + edge.slope * s - q) as [number, number];
    sum.used += share;
    sum.turn += turn * share;
    sum.left += (isTurned ? -two : one) * share;
    sum.right += (isTurned ? -one : two) * share;
    sum.leftSlope += (isTurned ? limb.right : limb.left).slope * share;
    sum.rightSlope += (isTurned ? limb.left : limb.right).slope * share;
  }
  const hold = step(0.1, 0.45, sum.used / Math.max(0.001, sum.all));
  if (!hold) return undefined;
  const angle = middle + sum.turn / sum.used;
  return {
    x,
    y,
    across: [Math.cos(angle), Math.sin(angle)],
    left: { at: sum.left / sum.used, slope: sum.leftSlope / sum.used },
    right: { at: sum.right / sum.used, slope: sum.rightSlope / sum.used },
    hold,
  };
}

/* The middle of a design can hang over the edge, so the nearest skin counts. */
function nearestSkin({ data, width, height }: Pixels, x: number, y: number) {
  const place = (px: number, py: number) =>
    Math.min(height - 1, Math.max(0, Math.round(py))) * width + Math.min(width - 1, Math.max(0, Math.round(px)));
  const warm = (at: number) => warmth(data[at * 4]!, data[at * 4 + 1]!, data[at * 4 + 2]!);
  const furthest = Math.max(width, height) * 0.2;
  for (let far = 0; far <= furthest; far += 2) {
    for (let turn = 0; turn < (far ? 32 : 1); turn += 1) {
      const inside = far ? far + 4 : 0; // Away from the soft edge
      const [px, py] = [x + Math.cos((turn * Math.PI) / 16) * inside, y + Math.sin((turn * Math.PI) / 16) * inside];
      if (px < 0 || py < 0 || px > width - 1 || py > height - 1) continue;
      const around = [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].map(([a, b]) => warm(place(px + a!, py + b!))).sort((a, b) => a - b)[2]!;
      if (around > 0.17) return { x: px, y: py, at: place(px, py), warm: around };
    }
  }
  return undefined;
}

function findSkin({ data, width, height }: Pixels, start: number, warm: number): Skin | undefined {
  const bright = (at: number) => light(data[at * 4]!, data[at * 4 + 1]!, data[at * 4 + 2]!);
  const darkest = bright(start) * 0.22;
  const found = new Float32Array(width * height);
  const grow = (from: number[], isPart: (at: number) => boolean, value: number) => {
    let count = 0;
    while (from.length) {
      const at = from.pop()!;
      if (found[at] === value || !isPart(at)) continue;
      found[at] = value;
      count += 1;
      const x = at % width;
      if (x > 0) from.push(at - 1);
      if (x < width - 1) from.push(at + 1);
      if (at >= width) from.push(at - width);
      if (at < found.length - width) from.push(at + width);
    }
    return count;
  };
  const isSkin = (at: number) => warmth(data[at * 4]!, data[at * 4 + 1]!, data[at * 4 + 2]!) > warm * 0.52 && bright(at) > darkest;
  if (grow([start], isSkin, 1) < found.length * 0.01) return undefined;

  // Holes are shine, moles or older tattoos, so they are skin too.
  const edge: number[] = [];
  for (let x = 0; x < width; x += 1) edge.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y += 1) edge.push(y * width, y * width + width - 1);
  const wall = 2;
  grow(edge, (at) => found[at] !== 1, wall);
  const whole = found.map((value) => (value === wall ? 0 : 1));
  // Rounds off the steps of the pixels.
  const smooth = blur(blur(whole, width, height, 1), width, height, 1);
  return { data: smooth.map((value) => step(0.35, 0.8, value)), width, height };
}

/* Finds the edges of the skin around a point. Empty when there are none, for
   example on a back that fills the photo: then the design stays flat. */
export function findLimb({ data, width, height }: Pixels, x: number, y: number, body?: Skin): Limb | undefined {
  const color = (px: number, py: number) => {
    const at = (Math.min(height - 1, Math.max(0, Math.round(py))) * width + Math.min(width - 1, Math.max(0, Math.round(px)))) * 4;
    const [red, green, blue] = [data[at]!, data[at + 1]!, data[at + 2]!];
    const bright = light(red, green, blue);
    return [bright, red - bright, blue - bright, at / 4] as const;
  };
  const near: (readonly [number, number, number, number])[] = [];
  for (let dx = -4; dx <= 4; dx += 2) for (let dy = -4; dy <= 4; dy += 2) near.push(color(x + dx, y + dy));
  const skin = [0, 1, 2].map((part) => near.map((item) => item[part]!).sort((a, b) => a - b)[12]!);

  const isSkin = (px: number, py: number, bright: number) => {
    const [now, red, blue, at] = color(px, py);
    const isColor = body ? body.data[at]! > 0.5 : Math.hypot(red - skin[1]!, blue - skin[2]!) < 26;
    return isColor && Math.abs(now - bright) < 42;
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

  // Straight across is where the skin is narrowest. From the middle of the arm
  // that is found best, so it is measured again from there.
  let best: { across: [number, number]; size: number; middle: number } | undefined;
  for (let time = 0; time < (body ? 3 : 1); time += 1) {
    if (best) [x, y] = [x + best.across[0] * best.middle, y + best.across[1] * best.middle];
    best = undefined;
    for (let turn = 0; turn < 36; turn += 1) {
      const angle = (turn * Math.PI) / 36;
      const across: [number, number] = [Math.cos(angle), Math.sin(angle)];
      const right = walk(x, y, ...across);
      const left = walk(x, y, -across[0], -across[1]);
      if (right === undefined || left === undefined) continue;
      if (!best || right + left < best.size) best = { across, size: right + left, middle: (right - left) / 2 };
    }
    if (!best || best.size < Math.min(width, height) * 0.08) return undefined;
  }
  // Near a wrist or an elbow only a short part is straight.
  const limb = straightPart(0.83, 0.68, 0.36) ?? straightPart(0.42, 0.8, 0.6);
  return limb && turned(limb);

  function straightPart(reach: number, most: number, least: number): Limb | undefined {

    // The same a bit higher and lower, because arms get narrower. Another hand or
    // a sleeve can hide one of the edges, so each edge is looked at by itself.
    const { across, size } = best!;
    const seen: { left: [number, number][]; right: [number, number][] } = { left: [], right: [] };
    let slices = 0;
    for (let part = -10; part <= 10; part += 1) {
      const s = (part / 10) * reach * size;
      const [px, py] = [x - across[1] * s, y + across[0] * s];
      if (px < 0 || py < 0 || px > width - 1 || py > height - 1) continue;
      slices += 1;
      if (!isSkin(px, py, color(px, py)[0])) continue;
      const right = walk(px, py, ...across);
      const left = walk(px, py, -across[0], -across[1]);
      if (right !== undefined && right < size * 1.6) seen.right.push([s, right]);
      if (left !== undefined && left < size * 1.6) seen.left.push([s, -left]);
    }
    // The straight line that most of the points agree on.
    const line = (points: [number, number][]) => {
      let found = { at: 0, slope: 0, near: [] as [number, number][], score: 0 };
      for (const [index, [s, at]] of points.entries()) {
        for (const [other, end] of points.slice(index + 4)) {
          const slope = (end - at) / (other - s);
          if (Math.abs(slope) > 0.5) continue;
          const near = points.filter(([a, b]) => Math.abs(b - at - slope * (a - s)) < size * 0.05);
          const score = near.reduce((sum, [a, b]) => sum + 1 - Math.abs(b - at - slope * (a - s)) / (size * 0.05), 0);
          if (score > found.score) found = { at: at - slope * s, slope, near, score };
        }
      }
      const { near } = found;
      if (near.length < 6) return undefined;
      const middleS = near.reduce((sum, [s]) => sum + s, 0) / near.length;
      const middle = near.reduce((sum, [, at]) => sum + at, 0) / near.length;
      const spread = near.reduce((sum, [s]) => sum + (s - middleS) ** 2, 0);
      const slope = near.reduce((sum, [s, at]) => sum + (s - middleS) * (at - middle), 0) / spread;
      return { edge: { at: middle - slope * middleS, slope }, share: near.length / slices };
    };
    // An arm has two long, straight edges. A shadow or the lines of a palm don't.
    const [left, right] = [line(seen.left), line(seen.right)];
    if (!left || !right || slices < 9) return undefined;
    if (Math.max(left.share, right.share) < most || Math.min(left.share, right.share) < least) return undefined;
    const isWide = [-size / 2, 0, size / 2].every((s) => right.edge.at + right.edge.slope * s - left.edge.at - left.edge.slope * s > size * 0.45);
    return isWide ? { x, y, across, left: left.edge, right: right.edge } : undefined;
  }
}

/* The same arm, measured exactly along its middle. The first direction is one
   of 36, and a design would jump from one to the next while it is dragged. */
function turned(limb: Limb): Limb {
  const angle = Math.atan((limb.left.slope + limb.right.slope) / 2);
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const [a, b] = limb.across;
  const edge = ({ at, slope }: Edge): Edge => {
    // Two points of the edge, seen in the new direction.
    const [one, two] = [-50, 50].map((s) => {
      const q = at + slope * s;
      return [q * cos - s * sin, s * cos + q * sin] as const;
    });
    const newSlope = (two![0] - one![0]) / (two![1] - one![1]);
    return { at: one![0] - newSlope * one![1], slope: newSlope };
  };
  return { ...limb, across: [a * cos + b * sin, b * cos - a * sin], left: edge(limb.left), right: edge(limb.right) };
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

/* Needles leave thousands of tiny dots, so shading has a grain and solid ink
   small clouds. A square of 256 by 256 that repeats, from about -1 to 1. */
const GRAIN = 256;
let grain: Float32Array | undefined;
function needles() {
  if (grain) return grain;
  const made = new Float32Array(GRAIN * GRAIN);
  const random = Float32Array.from(made, (_, at) => {
    const value = Math.sin((at % GRAIN) * 12.9898 + Math.floor(at / GRAIN) * 78.233) * 43758.5453;
    return (value - Math.floor(value)) * 2 - 1;
  });
  for (const [reach, share] of [[0, 0.45], [1, 1.5], [5, 3]] as const) {
    const soft = reach ? blur(random, GRAIN, GRAIN, reach) : random;
    for (let at = 0; at < made.length; at += 1) made[at]! += soft[at]! * share;
  }
  return (grain = made);
}

/* In a small tattoo the dots of a drawing are smaller than a pixel and look
   like dirt. An artist would shade there: so lines get clear, and everything
   fine between them becomes smooth. Large designs stay as they are drawn. */
export function crisp(design: Pixels): Pixels {
  const { data: from, width, height } = design;
  const most = step(270, 150, width);
  if (!most) return design;
  const dark = new Float32Array(width * height);
  for (let at = 0; at < dark.length; at += 1) dark[at] = 1 - light(from[at * 4]!, from[at * 4 + 1]!, from[at * 4 + 2]!) / 255;
  const near = blur(dark, width, height, 1);
  const wide = blur(blur(dark, width, height, 2), width, height, 2);
  const data = new Uint8ClampedArray(from);
  for (let at = 0; at < dark.length; at += 1) {
    const now = dark[at]!;
    // A line stands out from what is around it, also after a small blur. A dot doesn't.
    const isLine = step(0.03, 0.1, near[at]! - wide[at]!) * step(0.1, 0.3, now);
    const shade = mix(near[at]!, wide[at]!, 0.6);
    const line = Math.min(1, (now + (now - near[at]!) * 1.4) * 1.15);
    const next = mix(now, Math.max(0, mix(shade, line, isLine)), most);
    for (let part = 0; part < 3; part += 1) {
      const color = from[at * 4 + part]!;
      data[at * 4 + part] = now > 0.02 ? 255 - Math.min(255, ((255 - color) * next) / now) : 255 - next * 255;
    }
  }
  return { data, width, height };
}

/* How far ink has spread in the skin: not at all when fresh, a little once
   healed, and clearly after years. Lines stay sharp, with a soft edge. */
export function settle(design: Pixels, age: Age): Pixels {
  if (age === "fresh") return design;
  const { width, height } = design;
  const reach = Math.round(width / (age === "old" ? 190 : 600));
  if (!reach) return design;
  const share = age === "old" ? 0.75 : 0.3;
  const data = new Uint8ClampedArray(design.data);
  for (let part = 0; part < 3; part += 1) {
    const one = new Float32Array(width * height);
    for (let at = 0; at < one.length; at += 1) one[at] = data[at * 4 + part]!;
    const wide = blur(one, width, height, reach);
    for (let at = 0; at < one.length; at += 1) data[at * 4 + part] = mix(one[at]!, wide[at]!, share);
  }
  return { data, width, height };
}

/* Skin lies over the ink and lets red light through best. So thin black lines
   look warm and brown, never grey. A wide black area hides the skin. */
const WARM = [0.86, 1, 1.05];
/* Even a light hand puts in enough ink to hide most of the skin. */
const handOf = (strength = STRENGTH) => mix(0.64, 0.94, (strength - 0.3) / 0.7);

/* What is left of the light where the ink is, for the live camera. */
export function inkOf(design: Pixels["data"], strength?: number) {
  const hand = handOf(strength);
  const data = new Uint8ClampedArray(design.length);
  for (let at = 0; at < data.length; at += 4) {
    for (let part = 0; part < 3; part += 1) data[at + part] = 255 * Math.max(0.08, 1 - (1 - design[at + part]! / 255) * hand) ** (WARM[part]! * 1.25);
    data[at + 3] = 255;
  }
  return data;
}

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
  body,
}: {
  skin: Pixels;
  soft: Pixels;
  design: Pixels;
  pale?: Pixels; // Where white ink goes, the same size as the design
  halo?: Pixels; // The design, very blurred: fresh skin is red around the ink
  age?: Age;
  at: Placement & Look;
  limb: Limb | undefined;
  body?: Skin; // Where there is skin, a smaller picture of the same photo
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
  const hand = handOf(at.strength);
  const strength = Math.min(0.95, hand * { fresh: 1.05, healed: 1, old: 0.78 }[age]);
  // Measured on photos of real tattoos: grey shading keeps the warm colour of
  // the skin, solid black hides it, and turns slightly blue with the years.
  const tone = age === "old" ? [8, 20, 24] : [8, 10, 12];
  const warm = age === "old" ? [0.98, 1, 0.98] : WARM;
  const dots = needles();
  // A needle leaves a full line of ink, however thin. In a small tattoo such
  // lines are thinner than a pixel and would look pale.
  const thin = mix(0.4, 0, step(180, 700, wide));
  const curve = limb ? (at.curve ?? CURVE) * (limb.hold ?? 1) : 0;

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
        const roll = mix(point.q - middle.q, point.arc - middle.arc, curve);
        const along = point.s - middle.s;
        const { across } = limb!;
        dx = across[0] * roll - across[1] * along;
        dy = across[1] * roll + across[0] * along;
        // Behind the arm. Where it isn't surely an arm, nothing is hidden.
        show = mix(1, step(1, 0.9, Math.abs(point.side)), step(0, 0.6, limb!.hold ?? 1));
        if (!show) continue;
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
      if (body) {
        const [bx, by] = [Math.min(body.width - 1.001, ((x + 0.5) / width) * body.width - 0.5), Math.min(body.height - 1.001, ((y + 0.5) / height) * body.height - 0.5)].map((value) => Math.max(0, value)) as [number, number];
        const at = Math.floor(by) * body.width + Math.floor(bx);
        const { data: on } = body;
        show *= mix(mix(on[at]!, on[at + 1]!, bx % 1), mix(on[at + body.width]!, on[at + body.width + 1]!, bx % 1), by % 1);
      }
      if (show < 0.004) continue;

      const grey = light(red, green, blue);
      const vivid = isFresh ? 1 : age === "old" ? 0.65 : 0.9; // Skin over the ink takes some colour away
      const full = Math.max(0.02, dark) ** (-thin * step(0.12, 0.4, dark)); // Not the soft shading
      red = Math.max(0, 1 - (1 - mix(grey, red, vivid)) * full);
      green = Math.max(0, 1 - (1 - mix(grey, green, vivid)) * full);
      blue = Math.max(0, 1 - (1 - mix(grey, blue, vivid)) * full);
      const here = (y * width + x) * 4;
      const amount = 1 - light(red, green, blue);
      const color = Math.max(red, green, blue) - Math.min(red, green, blue);
      const solid = amount * amount * (1 - color);
      // Grain shows most in light shading and hardly in solid ink.
      const dot = dots[(Math.floor(v) % GRAIN) * GRAIN + (Math.floor(u) % GRAIN)]!;
      const dose = strength * (1 + dot * (0.03 + 0.2 * (1 - amount)) * step(120, 500, wide));
      // How much light falls here, and the colour it gets in the skin on top.
      const [softRed, softGreen, softBlue] = [soft.data[here]!, soft.data[here + 1]!, soft.data[here + 2]!];
      const most = Math.max(1, softRed, softGreen, softBlue);
      const lit = Math.min(1.3, light(softRed, softGreen, softBlue) / 135);
      const shine = Math.max(0, lit - 0.75) ** 2 * 22; // Skin over black ink still reflects light
      const packed = color * 0.6 * strength;
      const texture = light(
        skin.data[here]! - soft.data[here]!,
        skin.data[here + 1]! - soft.data[here + 1]!,
        skin.data[here + 2]! - soft.data[here + 2]!,
      );
      const to = ((y - top) * size.width + (x - left)) * 4;
      const paint = (part: number, ink: number, soreness: number, whiteInk: number) => {
        const bare = skin.data[here + part]! * (1 - Math.min(0.5, sore) * soreness);
        const skinTone = Math.sqrt(soft.data[here + part]! / most);
        const left = Math.max(0.04, 1 - (1 - ink) * dose);
        const seen = bare * mix(left, left ** warm[part]!, (1 - color) * step(0.08, 0.35, left)) + solid * (tone[part]! * lit + shine) + amount * texture * 0.45;
        // Colour is packed in the skin and sends back light of its own.
        const inked = mix(seen, Math.min(255, most * 1.12) * skinTone * ink + texture * 0.7, packed);
        data[to + part] = mix(inked, Math.min(whiteInk, 90 + most * 0.78) * mix(skinTone, 1, 0.65) + texture * 0.5, white * strength * (isFresh ? 0.95 : 0.82));
      };
      paint(0, red, 0.04, 252);
      paint(1, green, 0.55, 244);
      paint(2, blue, 0.5, 232);
      data[to + 3] = show * 255;
    }
  }
  return { left, top, ...size, data };
}
