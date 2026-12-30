/* Keeps a tattoo on the same spot of the skin in a live video. It remembers one
   picture of the spot, and looks in every new picture for where that went: how
   far it moved, turned and grew. Everything happens on the phone itself. */

import type { Pixels, Skin } from "./ink.ts";
import { blur } from "./look.ts";

interface Gray {
  data: Float32Array;
  width: number;
  height: number;
}
/* Where the tattoo is, in pixels of the small picture. */
export interface Pose {
  x: number;
  y: number;
  size: number;
  angle: number; // In degrees
}

const LEVELS = 4; // The picture, and three times half of it: fast moves are found in the smallest
const POINTS = 560;
const LOST = 0.3;
const SURE = 0.82;
const CALM = 9; // Less than this is only the noise of the camera

function toGray({ data, width, height }: Pixels): Gray {
  const gray = new Float32Array(width * height);
  for (let at = 0; at < gray.length; at += 1) gray[at] = 0.299 * data[at * 4]! + 0.587 * data[at * 4 + 1]! + 0.114 * data[at * 4 + 2]!;
  return { data: gray, width, height };
}

function half({ data, width, height }: Gray): Gray {
  const small = { width: width >> 1, height: height >> 1, data: new Float32Array((width >> 1) * (height >> 1)) };
  for (let y = 0; y < small.height; y += 1) {
    for (let x = 0; x < small.width; x += 1) {
      const at = y * 2 * width + x * 2;
      small.data[y * small.width + x] = (data[at]! + data[at + 1]! + data[at + width]! + data[at + width + 1]!) / 4;
    }
  }
  return small;
}

/* Makes a faint vein count as much as the strong edge of the arm. An edge alone
   doesn't say how far the arm slid along itself. Also takes the light away. */
function even({ data, width, height }: Gray): Gray {
  const near = 4;
  const usual = blur(data, width, height, near);
  const wide = blur(data.map((value) => value * value), width, height, near);
  return { data: data.map((value, at) => ((value - usual[at]!) * 20) / (Math.sqrt(Math.max(0, wide[at]! - usual[at]! ** 2)) + CALM)), width, height };
}

function pyramid(photo: Pixels) {
  const all = [toGray(photo)];
  while (all.length < LEVELS) all.push(half(all.at(-1)!));
  return all.map(even);
}

/* How the spot moved since it was remembered: turned and grown around its
   middle (a, b), then moved (x, y). */
type Move = [a: number, b: number, x: number, y: number];
const STILL: Move = [1, 0, 0, 0];
type IsSkin = (x: number, y: number) => boolean; // In pixels of the small picture

interface Spot {
  pose: Pose;
  reach: number;
  isSkin: IsSkin;
  levels: { x: Float32Array; y: Float32Array; value: Float32Array }[]; // Seen from the middle
}

/* The points that say most about where the skin is: moles, folds, a pen mark
   and the edges of the arm. From all over the spot, not only from one side. */
function remember(levels: Gray[], pose: Pose, isSkin: IsSkin): Spot {
  const [{ width, height }] = levels as [Gray];
  const reach = Math.max(pose.size * 0.8, Math.min(width, height) * 0.36);
  return {
    pose,
    reach,
    isSkin,
    levels: levels.map((gray, level) => {
      const scale = 2 ** level;
      const cell = Math.max(2, (reach * 2) / scale / 12);
      const cells = new Map<number, { x: number; y: number; value: number; clear: number }[]>();
      const [midX, midY] = [pose.x / scale, pose.y / scale];
      const far = reach / scale;
      for (let y = Math.max(2, Math.ceil(midY - far)); y < Math.min(gray.height - 2, midY + far); y += 1) {
        for (let x = Math.max(2, Math.ceil(midX - far)); x < Math.min(gray.width - 2, midX + far); x += 1) {
          if (Math.hypot(x - midX, y - midY) > far) continue;
          if (!isSkin((x + 0.5) * scale, (y + 0.5) * scale)) continue;
          const at = y * gray.width + x;
          const clear = Math.hypot(gray.data[at + 1]! - gray.data[at - 1]!, gray.data[at + gray.width]! - gray.data[at - gray.width]!);
          const key = Math.floor((y - midY + far) / cell) * 100 + Math.floor((x - midX + far) / cell);
          const list = cells.get(key) ?? [];
          list.push({ x: x - midX, y: y - midY, value: gray.data[at]!, clear });
          cells.set(key, list);
        }
      }
      const most = Math.max(2, Math.ceil(POINTS / Math.max(1, cells.size)));
      const best = [...cells.values()].flatMap((list) => list.sort((one, two) => two.clear - one.clear).slice(0, most));
      return {
        x: Float32Array.from(best, (point) => point.x),
        y: Float32Array.from(best, (point) => point.y),
        value: Float32Array.from(best, (point) => point.value),
      };
    }),
  };
}

/* Solves four equations. Empty when the picture says too little. */
function solve(rows: Float64Array, right: Float64Array) {
  const n = right.length;
  for (let column = 0; column < n; column += 1) {
    let best = column;
    for (let row = column + 1; row < n; row += 1) if (Math.abs(rows[row * n + column]!) > Math.abs(rows[best * n + column]!)) best = row;
    if (Math.abs(rows[best * n + column]!) < 1e-9) return undefined;
    if (best !== column) {
      for (let at = 0; at < n; at += 1) [rows[column * n + at], rows[best * n + at]] = [rows[best * n + at]!, rows[column * n + at]!];
      [right[column], right[best]] = [right[best]!, right[column]!];
    }
    for (let row = column + 1; row < n; row += 1) {
      const share = rows[row * n + column]! / rows[column * n + column]!;
      if (!share) continue;
      for (let at = column; at < n; at += 1) rows[row * n + at]! -= share * rows[column * n + at]!;
      right[row]! -= share * right[column]!;
    }
  }
  for (let row = n - 1; row >= 0; row -= 1) {
    for (let at = row + 1; at < n; at += 1) right[row]! -= rows[row * n + at]! * right[at]!;
    right[row]! /= rows[row * n + row]!;
  }
  return right;
}

/* Finds the spot again, from the smallest picture to the sharpest. */
function find(levels: Gray[], spot: Spot, guess: Move, until = 0): { move: Move; sure: number; seen: number } | undefined {
  let [a, b, x, y] = guess;
  const { reach, pose } = spot;
  let sure = 0;
  let seen = 0;
  for (let level = LEVELS - 1; level >= until; level -= 1) {
    const gray = levels[level]!;
    const points = spot.levels[level]!;
    const count = points.value.length;
    if (count < 12) continue;
    const scale = 2 ** level;
    const far = reach / scale; // So that turning and moving count alike
    const { data, width, height } = gray;
    const missed = new Float32Array(count);
    let usual = 12;
    for (let time = 0; time < (level ? 8 : 5); time += 1) {
      const rows = new Float64Array(16);
      const right = new Float64Array(4);
      const all: number[] = [];
      const sums = { n: 0, t: 0, i: 0, tt: 0, ii: 0, ti: 0, good: 0 };
      for (let at = 0; at < count; at += 1) {
        const [px, py, value] = [points.x[at]!, points.y[at]!, points.value[at]!];
        const qx = (pose.x + x) / scale + a * px - b * py;
        const qy = (pose.y + y) / scale + b * px + a * py;
        missed[at] = Infinity;
        if (qx < 1 || qy < 1 || qx >= width - 2 || qy >= height - 2) continue;
        const [ix, iy] = [Math.floor(qx), Math.floor(qy)];
        const [fx, fy] = [qx - ix, qy - iy];
        const here = iy * width + ix;
        const [one, two, three, four] = [data[here]!, data[here + 1]!, data[here + width]!, data[here + width + 1]!];
        const now = (one * (1 - fx) + two * fx) * (1 - fy) + (three * (1 - fx) + four * fx) * fy;
        const sideways = ((data[here + 1]! - data[here - 1]!) * (1 - fx) + (data[here + 2]! - one) * fx) / 2;
        const down = ((data[here + width]! - data[here - width]!) * (1 - fy) + (data[here + 2 * width]! - one) * fy) / 2;
        const miss = now - value;
        missed[at] = Math.abs(miss);
        all.push(missed[at]!);
        // What doesn't fit, like a finger in front, counts less and less.
        const limit = usual * 4.7;
        const weight = missed[at]! < limit ? (1 - (missed[at]! / limit) ** 2) ** 2 : 0;
        if (!weight) continue;
        sums.good += 1;
        sums.n += weight;
        sums.t += weight * value;
        sums.i += weight * now;
        sums.tt += weight * value * value;
        sums.ii += weight * now * now;
        sums.ti += weight * value * now;
        const slope = [(sideways * px + down * py) / far, (down * px - sideways * py) / far, sideways, down];
        for (let row = 0; row < 4; row += 1) {
          right[row]! -= weight * slope[row]! * miss;
          for (let column = row; column < 4; column += 1) rows[row * 4 + column]! += weight * slope[row]! * slope[column]!;
        }
      }
      if (all.length < count * 0.4 || sums.good < 10) return undefined; // Mostly out of the picture
      for (let row = 0; row < 4; row += 1) {
        for (let column = 0; column < row; column += 1) rows[row * 4 + column] = rows[column * 4 + row]!;
        // Skin without any marks says little about turning and growing: then it stays.
        rows[row * 4 + row]! += sums.n * (row < 2 ? 0.15 : 0.02);
      }
      all.sort((one, two) => one - two);
      usual = Math.max(1.6, all[all.length >> 1]! * 1.48);
      seen = all.length / count;
      const [t, i] = [sums.t / sums.n, sums.i / sums.n];
      const alike = (sums.ti / sums.n - t * i) / Math.sqrt(Math.max(1e-6, (sums.tt / sums.n - t * t) * (sums.ii / sums.n - i * i)));
      // The noise of a dark room is only in the sharpest picture.
      if (level || until) sure = alike * Math.min(1, (sums.good / all.length) * 1.25);
      const step = solve(rows, right);
      if (!step) break;
      a += step[0]! / far;
      b += step[1]! / far;
      x += step[2]! * scale;
      y += step[3]! * scale;
      if (Math.abs(step[2]!) + Math.abs(step[3]!) + Math.abs(step[0]!) + Math.abs(step[1]!) < 0.015) break;
    }
  }
  const size = Math.hypot(a, b);
  if (![a, b, x, y].every(Number.isFinite) || size < 0.4 || size > 2.5) return undefined;
  return { move: [a, b, x, y], sure, seen };
}

const AROUND = [[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14], [20, 20], [-20, -20], [20, -20], [-20, 20]] as const;

export function createTracker() {
  let spot: Spot | undefined;
  let last: Move = STILL;
  let before: Move = STILL;
  const poseOf = ([a, b, x, y]: Move): Pose => {
    const { pose } = spot!;
    return { x: pose.x + x, y: pose.y + y, size: pose.size * Math.hypot(a, b), angle: pose.angle + (Math.atan2(b, a) * 180) / Math.PI };
  };
  const start = (levels: Gray[], pose: Pose, isSkin: IsSkin) => {
    spot = remember(levels, pose, isSkin);
    last = before = STILL;
  };
  return {
    start: (photo: Pixels, pose: Pose, skin?: Skin) =>
      start(pyramid(photo), pose, (x, y) => {
        if (!skin) return true;
        const [sx, sy] = [Math.floor((x / photo.width) * skin.width), Math.floor((y / photo.height) * skin.height)];
        return sx >= 0 && sy >= 0 && sx < skin.width && sy < skin.height && skin.data[sy * skin.width + sx]! > 0.3;
      }),
    /* Where the spot is now. Empty when it can't be seen. */
    next(photo: Pixels): (Pose & { sure: number }) | undefined {
      if (!spot) return undefined;
      const levels = pyramid(photo);
      // A hand goes on the way it went. If that is wrong, it stayed.
      const onward = last.map((value, at) => value * 2 - before[at]!) as Move;
      let found = find(levels, spot, onward);
      if (!found || found.sure < SURE) {
        // It went fast: looks further around, in the smallest picture only.
        let best: ReturnType<typeof find>;
        for (const turn of [0, -0.14, 0.14]) {
          for (const [x, y] of AROUND) {
            const [a, b] = [last[0] - turn * last[1], last[1] + turn * last[0]];
            const one = find(levels, spot, [a, b, last[2] + x, last[3] + y], LEVELS - 1);
            if (one && one.sure > (best?.sure ?? 0)) best = one;
          }
        }
        const again = best && find(levels, spot, best.move);
        if (again && again.sure > (found?.sure ?? 0)) found = again;
      }
      if (!found || found.sure < LOST) {
        before = last;
        return undefined;
      }
      [before, last] = [last, found.move];
      const pose = poseOf(last);
      const grown = Math.hypot(last[0], last[1]);
      // Seen from much closer or turned far, the skin looks different: remember it again.
      if (found.sure > 0.45 && (grown > 1.3 || grown < 0.77 || Math.abs(Math.atan2(last[1], last[0])) > 0.45 || found.seen < 0.7)) {
        // What was skin before still is, only somewhere else.
        const { isSkin, pose: old } = spot;
        const [a, b, x, y] = last.map((value, at) => (at < 2 ? value / grown ** 2 : value)) as Move;
        start(levels, pose, (px, py) => {
          const [dx, dy] = [px - old.x - x, py - old.y - y];
          return isSkin(old.x + a * dx + b * dy, old.y + a * dy - b * dx);
        });
      }
      return { ...pose, sure: found.sure };
    },
  };
}
