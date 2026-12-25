import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { CURVE, darkest, findLimb, paintInk } from "./ink.ts";
import type { Placement, RoomPhoto } from "./types.ts";

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const turn = (angle: number) => ((((angle + 180) % 360) + 360) % 360) - 180;

const LONGEST = 1100; // Pixels of the drawn photo
const SMALL = 260; // Enough to find the edges of an arm

/* The photo once it can be drawn. */
function usePicture(src: string | undefined) {
  const [picture, setPicture] = useState<HTMLImageElement>();
  useEffect(() => {
    if (!src) return undefined;
    let isGone = false;
    const image = new Image();
    image.src = src;
    image.decode().then(() => !isGone && setPicture(image), () => {});
    return () => {
      isGone = true;
    };
  }, [src]);
  return picture?.getAttribute("src") === src ? picture : undefined;
}

function pixels(image: CanvasImageSource, width: number, height: number, blur = 1) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  canvas.width = Math.max(2, Math.round(width));
  canvas.height = Math.max(2, Math.round(height));
  context.imageSmoothingQuality = "high";
  if (blur > 1) {
    // Smaller and back again is a blur that works in every browser.
    const small = document.createElement("canvas");
    small.width = Math.max(2, Math.round(width / blur));
    small.height = Math.max(2, Math.round(height / blur));
    const smallContext = small.getContext("2d")!;
    smallContext.imageSmoothingQuality = "high";
    smallContext.drawImage(image, 0, 0, small.width, small.height);
    context.drawImage(small, 0, 0, canvas.width, canvas.height);
  } else context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/* The tattoo itself, as a see-through layer over the photo. */
function Ink({ url, body, design, at }: { url: (id: string) => string; body: RoomPhoto; design: RoomPhoto; at: Placement }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const photo = usePicture(url(body.id));
  const drawing = usePicture(url(design.id));
  const scale = Math.min(1, LONGEST / Math.max(body.width, body.height));
  const width = Math.round(body.width * scale);
  const height = Math.round(body.height * scale);
  const skin = useMemo(() => {
    if (!photo) return undefined;
    const small = SMALL / Math.max(width, height);
    return { sharp: pixels(photo, width, height), soft: pixels(photo, width, height, 14), small: pixels(photo, width * small, height * small) };
  }, [photo, width, height]);
  const black = useMemo(() => (drawing ? darkest(pixels(drawing, 160, (160 * design.height) / design.width)) : 0), [drawing, design]);
  const wide = Math.min(design.width, Math.max(24, Math.round(at.width * width * 0.85))); // A little soft, like healed ink
  const art = useMemo(() => drawing && pixels(drawing, wide, (wide * design.height) / design.width), [drawing, wide, design]);

  const { x, y, width: size, angle, curve, isGrey } = at;
  useEffect(() => {
    if (!skin || !art) return undefined;
    const frame = requestAnimationFrame(() => {
      const { sharp, soft, small } = skin;
      const zoom = width / small.width;
      const found = findLimb(small, x * small.width, y * small.height);
      const limb = found && {
        ...found,
        x: found.x * zoom,
        y: found.y * zoom,
        left: { ...found.left, at: found.left.at * zoom },
        right: { ...found.right, at: found.right.at * zoom },
      };
      const part = paintInk({ skin: sharp, soft, design: art, black, limb, at: { x, y, width: size, angle, curve, isGrey } });
      const context = canvas.current!.getContext("2d")!;
      context.clearRect(0, 0, width, height);
      context.putImageData(new ImageData(part.data, part.width, part.height), part.left, part.top);
    });
    return () => cancelAnimationFrame(frame);
  }, [skin, art, black, width, height, x, y, size, angle, curve, isGrey]);
  return <canvas ref={canvas} className="ink" width={width} height={height} role="img" aria-label="The design on the skin" />;
}

/* A design on a photo. With onMove it can be dragged, and with two fingers
   made bigger or turned. White parts of the design disappear on the skin. */
export function OnSkin({
  url,
  body,
  design,
  at,
  isBare = false,
  onMove,
}: {
  url: (id: string) => string;
  body?: RoomPhoto;
  design: RoomPhoto;
  at: Placement;
  isBare?: boolean;
  onMove?: (at: Placement) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());

  if (!body) {
    return (
      <div className="skin skin--paper">
        <img src={url(design.id)} alt="The design" width={design.width} height={design.height} />
      </div>
    );
  }

  function down(event: PointerEvent) {
    if (!onMove) return;
    box.current!.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }
  function move(event: PointerEvent) {
    const old = fingers.current.get(event.pointerId);
    if (!old || !onMove) return;
    const now = { x: event.clientX, y: event.clientY };
    const other = [...fingers.current].find(([id]) => id !== event.pointerId)?.[1];
    fingers.current.set(event.pointerId, now);
    const { width, height } = box.current!.getBoundingClientRect();
    const share = other ? 0.5 : 1; // Two fingers move it by their middle
    const next = {
      ...at,
      x: clamp(at.x + ((now.x - old.x) * share) / width, 0, 1),
      y: clamp(at.y + ((now.y - old.y) * share) / height, 0, 1),
    };
    if (other) {
      const before = Math.hypot(old.x - other.x, old.y - other.y);
      const after = Math.hypot(now.x - other.x, now.y - other.y);
      const direction = (point: { x: number; y: number }) => Math.atan2(point.y - other.y, point.x - other.x);
      if (before > 10) next.width = clamp((at.width * after) / before, 0.03, 2);
      next.angle = turn(at.angle + ((direction(now) - direction(old)) * 180) / Math.PI);
    }
    onMove(next);
  }
  const up = (event: PointerEvent) => void fingers.current.delete(event.pointerId);

  function key(event: KeyboardEvent) {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!step || !onMove) return;
    event.preventDefault();
    onMove({ ...at, x: clamp(at.x + step[0]! * 0.01, 0, 1), y: clamp(at.y + step[1]! * 0.01, 0, 1) });
  }

  return (
    <div
      ref={box}
      className={`skin ${onMove ? "skin--move" : ""}`}
      style={{ aspectRatio: `${body.width} / ${body.height}`, ["--shape" as string]: body.width / body.height }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={key}
      {...(onMove && { tabIndex: 0, role: "group", "aria-label": "Move the design with the arrow keys" })}
    >
      <img src={url(body.id)} alt="Where the tattoo goes" draggable={false} />
      {!isBare && <Ink url={url} body={body} design={design} at={at} />}
      {!isBare && onMove && (
        <span
          className="skin-frame"
          style={{
            aspectRatio: `${design.width} / ${design.height}`,
            left: `${at.x * 100}%`,
            top: `${at.y * 100}%`,
            width: `${at.width * 100}%`,
            transform: `translate(-50%, -50%) rotate(${at.angle}deg)`,
          }}
        />
      )}
    </div>
  );
}

/* For everyone without two fingers on a screen. */
export function PlacementSliders({ at, onMove }: { at: Placement; onMove: (at: Placement) => void }) {
  return (
    <div className="sliders">
      <label>
        Size
        <input type="range" min={3} max={150} value={Math.round(at.width * 100)} onChange={(event) => onMove({ ...at, width: Number(event.target.value) / 100 })} />
      </label>
      <label>
        Turn
        <input type="range" min={-180} max={180} value={Math.round(at.angle)} onChange={(event) => onMove({ ...at, angle: Number(event.target.value) })} />
      </label>
    </div>
  );
}

/* How the artist wants the ink to look. */
export function InkOptions({ at, onMove }: { at: Placement; onMove: (at: Placement) => void }) {
  return (
    <div className="sliders">
      <label>
        Bend around the body
        <input type="range" min={0} max={100} value={Math.round((at.curve ?? CURVE) * 100)} onChange={(event) => onMove({ ...at, curve: Number(event.target.value) / 100 })} />
      </label>
      <label className="check">
        <input type="checkbox" checked={at.isGrey ?? false} onChange={(event) => onMove({ ...at, isGrey: event.target.checked })} /> Black and grey
      </label>
    </div>
  );
}
