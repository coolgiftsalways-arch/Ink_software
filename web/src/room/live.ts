/* Draws a design as ink on a moving picture. Much quicker than on a photo:
   the ink darkens the video, so the light and texture of the skin stay. */

import { pixels, toCanvas, type Flat } from "./canvas.ts";
import { crisp, CURVE, inkOf, settle, type Body } from "./ink.ts";
import type { Pose } from "./track.ts";

export interface LiveInk {
  ink: HTMLCanvasElement;
  pale?: HTMLCanvasElement;
  tall: number; // Its height, for a width of 1
}

export function prepare(flat: Flat, strength?: number): LiveInk {
  const wide = 560;
  const tall = flat.color.height / flat.color.width;
  const design = settle(crisp(pixels(flat.color, wide, wide * tall)), "healed");
  const ink = toCanvas({ ...design, data: inkOf(design.data, strength) });
  if (!flat.pale) return { ink, tall };
  const white = pixels(flat.pale, wide, wide * tall);
  for (let at = 0; at < white.data.length; at += 4) {
    white.data[at + 3] = (255 - white.data[at]!) * 0.8;
    white.data.set([250, 240, 226], at);
  }
  return { ink, pale: toCanvas(white), tall };
}

/* The arm as the tattoo sees it: measured from its middle, with its own width
   as 1. So it stays right while the arm moves on. */
export interface Around {
  turn: number; // From the design to straight across the arm, in degrees
  left: number;
  right: number;
  hold: number;
  mask?: HTMLCanvasElement; // Where there was skin
  pose: Pose; // When it was measured
}

export function aroundOf({ limb, skin }: Body, pose: Pose): Around {
  const found: Around = { turn: 0, left: -1, right: 1, hold: 0, pose };
  if (skin) {
    const mask = new ImageData(skin.width, skin.height);
    for (let at = 0; at < skin.data.length; at += 1) mask.data[at * 4 + 3] = skin.data[at]! * 255;
    found.mask = toCanvas(mask);
  }
  if (!limb) return found;
  let { across, left, right } = limb;
  let turn = (Math.atan2(across[1], across[0]) * 180) / Math.PI - pose.angle;
  // Across has two directions. The one closest to the design is used.
  turn = ((((turn + 180) % 360) + 360) % 360) - 180;
  if (Math.abs(turn) > 90) {
    turn -= Math.sign(turn) * 180;
    across = [-across[0], -across[1]];
    [left, right] = [right, left].map(({ at, slope }) => ({ at: -at, slope: -slope })) as [typeof left, typeof right];
  }
  // The tattoo needn't be exactly where the arm was measured.
  const [dx, dy] = [pose.x - limb.x, pose.y - limb.y];
  const q = dx * across[0] + dy * across[1];
  const s = dy * limb.across[0] - dx * limb.across[1];
  return { ...found, turn, left: (left.at + left.slope * s - q) / pose.size, right: (right.at + right.slope * s - q) / pose.size, hold: limb.hold ?? 1 };
}

/* The arm changes slowly, a single measurement can be a bit off. */
export function calmer(old: Around | undefined, now: Around): Around {
  if (!old || !old.hold || !now.hold || Math.abs(old.turn - now.turn) > 40) return now;
  const mix = (one: number, two: number) => one + (two - one) * 0.45;
  return { ...now, turn: mix(old.turn, now.turn), left: mix(old.left, now.left), right: mix(old.right, now.right), hold: mix(old.hold, now.hold) };
}

const sheets: HTMLCanvasElement[] = [];
function sheet(index: number, size: number) {
  const canvas = (sheets[index] ??= document.createElement("canvas"));
  if (canvas.width !== size) canvas.width = canvas.height = size;
  const context = canvas.getContext("2d")!;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalCompositeOperation = "source-over";
  context.clearRect(0, 0, size, size);
  context.imageSmoothingQuality = "high";
  return context;
}

const rad = (degrees: number) => (degrees * Math.PI) / 180;

/* `pose` is in pixels of the picture to draw on. The arm was measured in a
   smaller one, and moved on with the design since then. */
export function drawInk(context: CanvasRenderingContext2D, art: LiveInk, pose: Pose, arm: Around | undefined, curve = CURVE) {
  const [wide, high] = [pose.size, pose.size * art.tall];
  const size = Math.ceil(Math.hypot(wide, high) / 2) * 2 + 4;
  if (size < 12 || size > 4000) return;
  const middle = size / 2;
  const across = pose.angle + (arm?.turn ?? 0);

  for (const [picture, how] of [[art.ink, "multiply"], [art.pale, "source-over"]] as const) {
    if (!picture) continue;
    const isInk = how === "multiply";
    // 1. The design, turned so that the arm is upright.
    const flat = sheet(0, size);
    if (isInk) {
      flat.fillStyle = "#fff";
      flat.fillRect(0, 0, size, size);
    }
    flat.translate(middle, middle);
    flat.rotate(rad(pose.angle - across));
    flat.drawImage(picture, -wide / 2, -high / 2, wide, high);

    // 2. Rolled around the arm, in narrow strips.
    let done = flat;
    if (arm?.hold) {
      done = sheet(1, size);
      const [left, right] = [arm.left * wide, arm.right * wide];
      const radius = Math.max(4, (right - left) / 2);
      const center = (left + right) / 2;
      const roll = (q: number) => radius * Math.asin(Math.min(1, Math.max(-1, (q - center) / radius)));
      const [bend, zero, strip] = [curve * arm.hold, roll(0), Math.max(1, Math.round(size / 240))];
      const from = (q: number) => q + (roll(q) - zero - q) * bend;
      for (let x = 0; x < size; x += strip) {
        const q = x - middle;
        if (arm.hold > 0.6 && (q < left || q + strip > right)) continue;
        const [start, end] = [from(q) + middle, from(q + strip) + middle];
        if (end <= 0 || start >= size) continue;
        const [a, b] = [Math.max(0, start), Math.min(size, end)];
        done.drawImage(flat.canvas, a, 0, Math.max(0.01, b - a), size, x, 0, strip, size);
      }
    }

    // 3. Only where there is skin: not on a sleeve, or a finger's gap.
    if (arm?.mask) {
      const { pose: then, mask } = arm;
      done.setTransform(1, 0, 0, 1, 0, 0);
      done.globalCompositeOperation = "destination-in";
      done.translate(middle, middle);
      done.rotate(rad(pose.angle - then.angle - across));
      done.scale(pose.size / then.size, pose.size / then.size);
      done.translate(-then.x, -then.y);
      done.drawImage(mask, 0, 0);
    }

    context.save();
    context.translate(pose.x, pose.y);
    context.rotate(rad(across));
    context.globalCompositeOperation = how;
    context.drawImage(done.canvas, -middle, -middle);
    context.restore();
  }
}
