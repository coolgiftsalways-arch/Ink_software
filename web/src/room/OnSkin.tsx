import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

import { CURVE, darkest, findBody, paintInk, type Pixels, settle, STRENGTH } from "./ink.ts";
import { FILLS, INKS, isPlain, redraw, SHADES } from "./look.ts";
import type { Age, Look, Placement, RoomPhoto } from "./types.ts";

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const turn = (angle: number) => ((((angle + 180) % 360) + 360) % 360) - 180;

const LONGEST = 1400; // Pixels of the drawn photo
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

function pixels(image: HTMLImageElement | HTMLCanvasElement, width: number, height: number, blur = 1) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  canvas.width = Math.max(2, Math.round(width));
  canvas.height = Math.max(2, Math.round(height));
  context.imageSmoothingQuality = "high";
  // Thin lines break when a picture gets much smaller at once, so it is halved
  // until it nearly fits.
  let [from, wide, high] = [image, image.width, image.height];
  while (blur === 1 && wide > canvas.width * 2 && high > canvas.height * 2) {
    const half = document.createElement("canvas");
    [half.width, half.height] = [Math.ceil(wide / 2), Math.ceil(high / 2)];
    const halfContext = half.getContext("2d")!;
    halfContext.imageSmoothingQuality = "high";
    halfContext.drawImage(from, 0, 0, half.width, half.height);
    [from, wide, high] = [half, half.width, half.height];
  }
  if (blur > 1) {
    // Smaller and back again is a blur that works in every browser.
    const small = document.createElement("canvas");
    small.width = Math.max(2, Math.round(width / blur));
    small.height = Math.max(2, Math.round(height / blur));
    const smallContext = small.getContext("2d")!;
    smallContext.imageSmoothingQuality = "high";
    smallContext.drawImage(image, 0, 0, small.width, small.height);
    context.drawImage(small, 0, 0, canvas.width, canvas.height);
  } else context.drawImage(from, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/* Redrawing takes a moment, and the chat shows the same design many times. */
const drawn = new Map<string, { color: HTMLCanvasElement; pale?: HTMLCanvasElement }>();

function toCanvas({ data, width, height }: Pixels) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
  return canvas;
}

function redrawn(image: HTMLImageElement, design: RoomPhoto, look: Look) {
  const key = [design.id, look.ink, look.fill, look.line, look.shade].join();
  let made = drawn.get(key);
  if (!made) {
    const zoom = Math.min(1, 900 / Math.max(design.width, design.height));
    const black = darkest(pixels(image, 160, (160 * design.height) / design.width));
    const { color, pale } = redraw(pixels(image, design.width * zoom, design.height * zoom), look, black);
    made = { color: toCanvas(color), ...(pale && { pale: toCanvas(pale) }) };
    if (drawn.size > 11) drawn.delete(drawn.keys().next().value!);
    drawn.set(key, made);
  }
  return made;
}

/* True from a change until nothing changed for a moment. Then the ink is drawn
   with half the detail, so that it follows the finger on slow phones too. */
function useMoving(place: string) {
  const [resting, setResting] = useState(place);
  useEffect(() => {
    const timer = setTimeout(() => setResting(place), 160);
    return () => clearTimeout(timer);
  }, [place]);
  return resting !== place;
}

/* How wide the photo is on this screen, in real pixels. A browser that makes
   the finished ink smaller leaves its lines jagged. */
function useScreenWidth(canvas: RefObject<HTMLCanvasElement | null>) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const measure = () => setWidth(Math.round(canvas.current!.clientWidth * window.devicePixelRatio));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, [canvas]);
  return width;
}

/* The tattoo itself, as a see-through layer over the photo. */
function Ink({ url, body, design, at, age }: { url: (id: string) => string; body: RoomPhoto; design: RoomPhoto; at: Placement & Look; age: Age }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const photo = usePicture(url(body.id));
  const drawing = usePicture(url(design.id));
  const shown = useScreenWidth(canvas);
  const scale = Math.min(1, LONGEST / Math.max(body.width, body.height), Math.max(shown, 40) / body.width);
  const full = { width: Math.round(body.width * scale), height: Math.round(body.height * scale) };
  const isMoving = useMoving([at.x, at.y, at.width, at.angle, at.curve, at.strength].join());
  const detail = isMoving && full.width > 600 ? 0.5 : 1;
  const width = Math.round(full.width * detail);
  const height = Math.round(full.height * detail);
  const skins = useMemo(() => new Map<number, { sharp: ImageData; soft: ImageData; small: ImageData }>(), [photo]);
  const skin = useMemo(() => {
    if (!photo || !shown) return undefined;
    let made = skins.get(width);
    if (!made) {
      const small = SMALL / Math.max(width, height);
      made = { sharp: pixels(photo, width, height), soft: pixels(photo, width, height, Math.max(4, width / 75)), small: pixels(photo, width * small, height * small) };
      if (skins.size > 3) skins.clear();
      skins.set(width, made);
    }
    return made;
  }, [photo, skins, shown, width, height]);

  const { x, y, width: size, angle, curve, strength, isFlipped, ink, fill, line, shade } = at;
  const wide = Math.min(design.width, Math.max(24, Math.round(size * width * 1.5))); // More than the screen, so that turned lines stay sharp
  const art = useMemo(() => {
    if (!drawing) return undefined;
    const look = { ink, fill, line, shade };
    const { color, pale } = isPlain(look) ? { color: drawing, pale: undefined } : redrawn(drawing, design, look);
    const high = (wide * design.height) / design.width;
    return {
      design: settle(pixels(color, wide, high), age),
      ...(pale && { pale: pixels(pale, wide, high) }),
      ...(age === "fresh" && { halo: pixels(pale ?? color, wide, high, Math.max(4, wide / 16)) }),
    };
  }, [drawing, design, wide, age, ink, fill, line, shade]);

  useEffect(() => {
    if (!skin || !art) return undefined;
    const frame = requestAnimationFrame(() => {
      const { sharp, soft, small } = skin;
      const zoom = width / small.width;
      const { limb: found, skin: body } = findBody(small, x * small.width, y * small.height);
      const limb = found && {
        ...found,
        x: found.x * zoom,
        y: found.y * zoom,
        left: { ...found.left, at: found.left.at * zoom },
        right: { ...found.right, at: found.right.at * zoom },
      };
      const part = paintInk({ skin: sharp, soft, ...art, age, limb, body, at: { x, y, width: size, angle, curve, strength, isFlipped } });
      const context = canvas.current!.getContext("2d")!;
      const { width: wideAll, height: highAll } = canvas.current!;
      context.clearRect(0, 0, wideAll, highAll);
      if (width === wideAll) context.putImageData(new ImageData(part.data, part.width, part.height), part.left, part.top);
      else {
        const [across, down] = [wideAll / width, highAll / height];
        context.drawImage(toCanvas(part), part.left * across, part.top * down, part.width * across, part.height * down);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [skin, art, age, width, height, x, y, size, angle, curve, strength, isFlipped]);
  return <canvas ref={canvas} className="ink" width={full.width} height={full.height} role="img" aria-label="The design on the skin" />;
}

/* A design on a photo. With onMove it can be dragged, and with two fingers
   made bigger or turned. White parts of the design disappear on the skin. */
export function OnSkin<At extends Placement & Look>({
  url,
  body,
  design,
  at,
  isBare = false,
  age = "healed",
  onMove,
}: {
  url: (id: string) => string;
  body?: RoomPhoto;
  design: RoomPhoto;
  at: At;
  isBare?: boolean;
  age?: Age;
  onMove?: (at: At) => void;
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
      {!isBare && <Ink url={url} body={body} design={design} at={at} age={age} />}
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
export function PlacementSliders<At extends Placement>({ at, onMove }: { at: At; onMove: (at: At) => void }) {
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

const LINES: [NonNullable<Look["line"]>, string][] = [["fine", "Fine line"], ["own", "As drawn"], ["bold", "Bold"]];

function Swatches<Id extends string>({ label, colors, value, onPick }: { label: string; colors: [Id, string, [number, number, number] | null][]; value: Id; onPick: (id: Id) => void }) {
  return (
    <fieldset className="swatches">
      <legend>{label}: <span>{colors.find(([id]) => id === value)?.[1]}</span></legend>
      {colors.map(([id, name, color]) => (
        <button key={id} type="button" aria-pressed={value === id} aria-label={name} title={name} style={color ? { background: `rgb(${color.join()})` } : undefined} onClick={() => onPick(id)} />
      ))}
    </fieldset>
  );
}

function Choices<Id extends string>({ label, options, value, onPick }: { label: string; options: [Id, string][]; value: Id; onPick: (id: Id) => void }) {
  return (
    <fieldset className="choices">
      <legend>{label}</legend>
      {options.map(([id, name]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onPick(id)}>{name}</button>)}
    </fieldset>
  );
}

/* How the artist will tattoo it. */
export function LookOptions<At extends Placement & Look>({ at, onMove }: { at: At; onMove: (at: At) => void }) {
  return (
    <section className="look" aria-label="Ink and technique">
      <h3>Ink and technique</h3>
      <Swatches label="Ink" colors={INKS} value={at.ink ?? "own"} onPick={(ink) => onMove({ ...at, ink })} />
      <Swatches label="Colour inside" colors={FILLS} value={at.fill ?? "none"} onPick={(fill) => onMove({ ...at, fill })} />
      <Choices label="Lines" options={LINES} value={at.line ?? "own"} onPick={(line) => onMove({ ...at, line })} />
      <Choices label="Shading" options={SHADES} value={at.shade ?? "own"} onPick={(shade) => onMove({ ...at, shade })} />
      {at.shade === "soft" && <small>Adds grey shading inside a line drawing.</small>}
      {at.shade === "real" && <small>Black and grey. Best with a photo or a pencil drawing on white.</small>}
      <div className="sliders">
        <label>
          Ink strength
          <input type="range" min={30} max={100} value={Math.round((at.strength ?? STRENGTH) * 100)} onChange={(event) => onMove({ ...at, strength: Number(event.target.value) / 100 })} />
        </label>
        <label>
          Bend around the body
          <input type="range" min={0} max={100} value={Math.round((at.curve ?? CURVE) * 100)} onChange={(event) => onMove({ ...at, curve: Number(event.target.value) / 100 })} />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={at.isFlipped ?? false} onChange={(event) => onMove({ ...at, isFlipped: event.target.checked })} /> Mirror the design
      </label>
    </section>
  );
}
