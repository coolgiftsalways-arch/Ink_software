/* Redraws a design the way an artist would tattoo it: which ink, how thick
   the lines are, how it is shaded and what colour goes inside. */

import type { Pixels } from "./ink.ts";
import type { Look, OwnColor } from "./types.ts";

type Color = [number, number, number];

export const isOwn = (id: string): id is OwnColor => id.startsWith("#");
const fromHex = (hex: OwnColor): Color => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Color;
function colorOf(id: string, colors: [string, string, Color | null][]) {
  return isOwn(id) ? fromHex(id) : (colors.find(([one]) => one === id)?.[2] ?? null);
}
/* As light as paper. It can only be drawn as white ink. */
const isPale = (color: Color | null) => color !== null && Math.min(...color) > 214;

export const INKS: [NonNullable<Look["ink"]>, string, Color | null][] = [
  ["own", "As drawn", null],
  ["grey", "Black and grey", [96, 98, 102]],
  ["black", "Solid black", [18, 18, 20]],
  ["red", "Red", [186, 22, 28]],
  ["blue", "Blue", [24, 62, 150]],
  ["green", "Green", [16, 98, 62]],
  ["purple", "Purple", [92, 38, 130]],
  ["brown", "Brown", [92, 50, 26]],
  ["white", "White", [250, 246, 238]],
];
export const FILLS: [NonNullable<Look["fill"]>, string, Color | null][] = [
  ["none", "None", null],
  ["grey", "Grey wash", [120, 122, 128]],
  ["red", "Red", [214, 40, 40]],
  ["orange", "Orange", [240, 124, 30]],
  ["yellow", "Yellow", [250, 200, 40]],
  ["green", "Green", [48, 150, 92]],
  ["teal", "Teal", [24, 150, 160]],
  ["blue", "Blue", [44, 104, 200]],
  ["purple", "Purple", [130, 72, 180]],
  ["pink", "Pink", [236, 100, 150]],
];

export const SHADES: [NonNullable<Look["shade"]>, string][] = [["own", "As drawn"], ["soft", "Soft shading"], ["real", "Realism"], ["dots", "Dotwork"], ["lines", "Lines only"]];

export const isPlain = (look: Look) =>
  (look.ink ?? "own") === "own" && (look.fill ?? "none") === "none" && (look.line ?? "own") === "own" && (look.shade ?? "own") === "own";

const step = (from: number, to: number, value: number) => {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
};

const mix = (from: number, to: number, share: number) => from + (to - from) * share;

/* The darkest (or lightest) value around each pixel: thicker or thinner lines. */
function spread(from: Float32Array, width: number, height: number, reach: number, isDarker: boolean) {
  const pick = isDarker ? Math.max : Math.min;
  let now = from;
  for (const [length, count, next, line] of [[width, height, 1, width], [height, width, width, 1]] as const) {
    const to = new Float32Array(now.length);
    for (let row = 0; row < count; row += 1) {
      for (let place = 0; place < length; place += 1) {
        let value = now[row * line + place * next]!;
        for (let near = Math.max(0, place - reach); near <= Math.min(length - 1, place + reach); near += 1) {
          value = pick(value, now[row * line + near * next]!);
        }
        to[row * line + place * next] = value;
      }
    }
    now = to;
  }
  return now;
}

/* The average around each pixel. */
export function blur(from: Float32Array, width: number, height: number, reach: number) {
  let now = from;
  for (const [length, count, next, line] of [[width, height, 1, width], [height, width, width, 1]] as const) {
    const to = new Float32Array(now.length);
    for (let row = 0; row < count; row += 1) {
      const start = row * line;
      let sum = 0;
      for (let place = 0; place <= Math.min(reach, length - 1); place += 1) sum += now[start + place * next]!;
      for (let place = 0; place < length; place += 1) {
        to[start + place * next] = sum / (Math.min(length - 1, place + reach) - Math.max(0, place - reach) + 1);
        if (place + reach + 1 < length) sum += now[start + (place + reach + 1) * next]!;
        if (place - reach >= 0) sum -= now[start + (place - reach) * next]!;
      }
    }
    now = to;
  }
  return now;
}

/* The paper around the drawing, which stops at closed lines. */
function outside(dark: Float32Array, width: number, height: number) {
  const seen = new Uint8Array(dark.length);
  const todo: number[] = [];
  const visit = (at: number) => {
    if (seen[at] || dark[at]! > 0.22) return;
    seen[at] = 1;
    todo.push(at);
  };
  for (let x = 0; x < width; x += 1) { visit(x); visit((height - 1) * width + x); }
  for (let y = 0; y < height; y += 1) { visit(y * width); visit(y * width + width - 1); }
  while (todo.length) {
    const at = todo.pop()!;
    const x = at % width;
    if (x > 0) visit(at - 1);
    if (x < width - 1) visit(at + 1);
    if (at >= width) visit(at - width);
    if (at < dark.length - width) visit(at + width);
  }
  return seen;
}

/* Leaves out dots and specks, so only the lines stay. */
function onlyLines(dark: Float32Array, width: number, height: number) {
  const to = new Float32Array(dark.length);
  const seen = new Uint8Array(dark.length);
  const smallest = width * height * 0.00014;
  for (let start = 0; start < dark.length; start += 1) {
    if (seen[start] || dark[start]! < 0.35) continue;
    const part = [start];
    seen[start] = 1;
    for (let index = 0; index < part.length; index += 1) {
      const at = part[index]!;
      const x = at % width;
      for (let dy = -width; dy <= width; dy += width) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const next = at + dy + dx;
          if (x + dx < 0 || x + dx >= width || next < 0 || next >= dark.length || seen[next] || dark[next]! < 0.35) continue;
          seen[next] = 1;
          part.push(next);
        }
      }
    }
    if (part.length >= smallest) for (const at of part) to[at] = step(0.3, 0.65, dark[at]!);
  }
  return to;
}

/* Turns soft shading into dots: many where it is dark, few where it is light. */
function inDots(dark: Float32Array, width: number, height: number) {
  const size = Math.max(4, Math.round(Math.max(width, height) / 125));
  const to = new Float32Array(dark.length);
  for (let at = 0; at < dark.length; at += 1) if (dark[at]! > 0.82) to[at] = dark[at]!;
  const soft = blur(dark, width, height, Math.floor(size / 2));
  for (let row = 0; row * size < height; row += 1) {
    for (let column = 0; column * size < width; column += 1) {
      const chance = Math.abs(Math.sin(row * 127.1 + column * 311.7) * 43758.5453) % 1;
      const x = Math.round((column + 0.5 + (row % 2) / 2 + (chance - 0.5) * 0.5) * size);
      const y = Math.round((row + 0.5 + (((chance * 7) % 1) - 0.5) * 0.5) * size);
      if (x >= width || y >= height) continue;
      const amount = soft[y * width + x]!;
      if (amount < 0.07) continue;
      const radius = size * 0.6 * Math.sqrt(amount);
      const reach = Math.ceil(radius + 1);
      for (let py = Math.max(0, y - reach); py <= Math.min(height - 1, y + reach); py += 1) {
        for (let px = Math.max(0, x - reach); px <= Math.min(width - 1, x + reach); px += 1) {
          const at = py * width + px;
          to[at] = Math.max(to[at]!, Math.min(1, Math.max(0, radius + 0.5 - Math.hypot(px - x, py - y))));
        }
      }
    }
  }
  return to;
}

/* Grey shading the way a needle is flicked away from a line: dark at the
   line, and gone a little further on. Only inside closed shapes. */
function withShading(dark: Float32Array, width: number, height: number, around: Uint8Array) {
  const longest = Math.max(width, height);
  const line = onlyLines(dark, width, height);
  const fade = Math.exp(-1 / (longest / 26));
  const [side, down] = [0.45, 1]; // Down and a bit to the right, as if light comes from above
  let flick = new Float32Array(dark.length);
  for (let y = 1; y < height; y += 1) {
    for (let x = 1; x < width; x += 1) {
      const at = y * width + x;
      const before = mix(flick[at - width]!, flick[at - width - 1]!, side / down);
      flick[at] = Math.max(line[at]!, before * fade);
    }
  }
  flick = blur(flick, width, height, Math.max(1, Math.round(longest / 220))) as typeof flick;
  return dark.map((value, at) => (around[at] ? value : Math.max(value, 0.78 * flick[at]! ** 1.4)));
}

/* Black and grey realism, from a photo or a soft pencil drawing: deep blacks,
   smooth greys, sharp details, and bare skin for the highlights. */
function inRealism(dark: Float32Array, width: number, height: number) {
  const longest = Math.max(width, height);
  const average = (from: Float32Array, reach: number) => blur(blur(from, width, height, reach), width, height, reach);
  const isInk = dark.map((value) => step(0.02, 0.1, value));
  const share = average(isInk, Math.round(longest / 16));
  const around = average(dark, Math.round(longest / 16));
  const near = average(dark, Math.max(1, Math.round(longest / 450)));
  const tones: number[] = [];
  for (let at = 0; at < dark.length; at += 37) if (isInk[at]! > 0.5) tones.push(dark[at]!);
  tones.sort((a, b) => a - b);
  const tone = (part: number) => tones[Math.floor(tones.length * part)] ?? part;
  const [low, high] = [tone(0.04), Math.max(tone(0.99), tone(0.04) + 0.15)];
  const white = new Float32Array(dark.length);
  const to = dark.map((value, at) => {
    const base = around[at]! / Math.max(0.05, share[at]!); // Without the paper around it
    const sharp = value + (value - near[at]!) * 0.8 + (value - base) * 0.3;
    const full = (sharp - low) / (high - low);
    // Small lights inside dark parts, like the spark in an eye, get white ink.
    white[at] = step(0.45, 0.65, base) * step(0.12, -0.05, full) * isInk[at]!;
    return mix(full, step(0, 1, full), 0.6) * isInk[at]!;
  });
  return { to, white };
}

/* White paper with the ink on it. White ink can't be drawn on white paper, so
   it comes back by itself in `pale`: black there is where white ink goes. */
export function redraw({ data, width, height }: Pixels, look: Look, black: number): { color: Pixels; pale?: Pixels } {
  const { ink = "own", fill = "none", line = "own", shade = "own" } = look;
  const amount = width * height;
  const dark = new Float32Array(amount);
  for (let at = 0; at < amount; at += 1) {
    dark[at] = 1 - (0.299 * data[at * 4]! + 0.587 * data[at * 4 + 1]! + 0.114 * data[at * 4 + 2]!) / 255;
  }

  let lines: Float32Array = dark;
  if (shade === "lines") lines = onlyLines(lines, width, height);
  if (shade === "dots") lines = inDots(lines, width, height);
  if (shade === "soft") lines = withShading(lines, width, height, outside(dark, width, height));
  const real = shade === "real" ? inRealism(lines, width, height) : undefined;
  if (real) lines = real.to;
  const longest = Math.max(width, height);
  if (line === "bold") lines = spread(lines, width, height, Math.max(1, Math.round(longest / 480)), true);
  if (line === "fine") {
    const thin = spread(lines, width, height, 1, false);
    lines = lines.map((value, at) => value * 0.35 + thin[at]! * 0.65);
  }

  const around = fill === "none" ? undefined : outside(line === "bold" ? lines : dark, width, height);
  const near = around && blur(dark, width, height, Math.round(longest / 28));
  const inside = colorOf(fill, FILLS);
  const solid = colorOf(ink, INKS);
  const isWhite = isPale(solid);
  const isWhiteInside = isPale(inside);
  const isRedrawn = shade !== "own" || line !== "own";

  const color = new Uint8ClampedArray(amount * 4).fill(255);
  const pale = isWhite || isWhiteInside || real ? new Uint8ClampedArray(amount * 4).fill(255) : undefined;
  for (let at = 0; at < amount; at += 1) {
    // The same black for a soft pencil drawing as for a pen.
    const full = real ? lines[at]! : Math.min(1, lines[at]! / (1 - black));
    const strong = ink === "black" ? step(0.2, 0.6, full) : full;
    // Packed colour is strongest next to the lines.
    const packed = near && !around![at] ? Math.min(0.95, 0.5 + near[at]! * 1.3) : 0;
    for (let part = 0; part < 3; part += 1) {
      const here = at * 4 + part;
      let value: number;
      if (isWhite) value = 1;
      else if (ink === "grey") value = 1 - strong;
      else if (solid) value = 1 - strong * (1 - solid[part]! / 255);
      else if (!isRedrawn) value = data[here]! / 255;
      else {
        // Keeps the colour of the drawing where the ink still is.
        const own = dark[at]! > 0.05 ? (1 - data[here]! / 255) / dark[at]! : 1;
        value = 1 - Math.min(1, lines[at]! * own);
      }
      if (packed && inside && !isWhiteInside) value *= 1 - packed * (1 - inside[part]! / 255);
      color[here] = value * 255;
      if (!pale) continue;
      const drawn = isWhite ? strong : (real?.white[at] ?? 0);
      const between = isWhiteInside ? packed * (1 - strong) : 0; // Never over the lines
      pale[here] = (1 - Math.max(drawn, between)) * 255;
    }
  }
  return { color: { data: color, width, height }, ...(pale && { pale: { data: pale, width, height } }) };
}
