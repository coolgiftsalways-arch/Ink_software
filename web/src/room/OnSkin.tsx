import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from "react";
import { Minus, Plus, RotateCw } from "lucide-react";

import { darkest, findBody, paintInk, type Pixels, settle } from "./ink.ts";
import { isPlain, redraw } from "./look.ts";
import type { Age, Layer, Look, Placement, RoomPhoto } from "./types.ts";
import { onPhoto, pan, WHOLE, zoomAt } from "./zoom.ts";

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
    if (drawn.size > 23) drawn.delete(drawn.keys().next().value!);
    drawn.set(key, made);
  }
  return made;
}

/* The value once it stayed the same for a moment. */
function useResting<Value extends string | number>(place: Value) {
  const [resting, setResting] = useState(place);
  useEffect(() => {
    const timer = setTimeout(() => setResting(place), 160);
    return () => clearTimeout(timer);
  }, [place]);
  return resting;
}

/* How wide the photo is on this screen, in real pixels. A browser that makes
   the finished ink smaller leaves its lines jagged. */
function useScreenWidth(canvas: RefObject<HTMLCanvasElement | null>) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = canvas.current!; // The observer can still call after it left the page
    const measure = () => setWidth(Math.round(element.clientWidth * window.devicePixelRatio));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [canvas]);
  return width;
}

type Skins = Map<number, { sharp: ImageData; soft: ImageData; small: ImageData }>;

/* One tattoo, as a see-through layer over the photo. Its ink has more detail
   when somebody looks closer. All tattoos on a photo share `skins`. */
function Ink({ url, body, design, at, age, zoom: closer, skins }: { url: (id: string) => string; body: RoomPhoto; design: RoomPhoto; at: Placement & Look; age: Age; zoom: number; skins: Skins }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const photo = usePicture(url(body.id));
  const drawing = usePicture(url(design.id));
  const shown = useScreenWidth(canvas) * closer;
  const scale = Math.min(1, LONGEST / Math.max(body.width, body.height), Math.max(shown, 40) / body.width);
  const full = { width: Math.round(body.width * scale), height: Math.round(body.height * scale) };
  // While it moves it has half the detail, to follow the finger on slow phones.
  const spot = [at.x, at.y, at.width, at.angle, at.curve, at.strength].join();
  const isMoving = useResting(spot) !== spot;
  const detail = isMoving && full.width > 600 ? 0.5 : 1;
  const width = Math.round(full.width * detail);
  const height = Math.round(full.height * detail);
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

/* Whether a point of the photo is on this drawing, or close enough for a finger. */
function isOn(at: Layer, design: RoomPhoto, body: RoomPhoto, point: { x: number; y: number }, close: number) {
  const angle = (-at.angle * Math.PI) / 180;
  const [dx, dy] = [(point.x - at.x) * body.width, (point.y - at.y) * body.height];
  const wide = at.width * body.width;
  const high = (wide * design.height) / design.width;
  return (
    Math.abs(dx * Math.cos(angle) - dy * Math.sin(angle)) <= Math.max(wide / 2, close) &&
    Math.abs(dx * Math.sin(angle) + dy * Math.cos(angle)) <= Math.max(high / 2, close)
  );
}

type Grip = { what: "layer" | "size" | "turn"; index: number } | { what: "photo" };

/* Designs on a photo. With onMove each can be chosen, dragged, and made bigger
   or turned with its handles or two fingers. With canZoom the photo can be
   seen from closer. White parts of a design disappear on the skin. */
export function OnSkin({
  url,
  photos,
  body,
  layers,
  isBare = false,
  age = "healed",
  canZoom = false,
  chosen = 0,
  onChoose,
  onMove,
}: {
  url: (id: string) => string;
  photos: RoomPhoto[];
  body?: RoomPhoto;
  layers: Layer[];
  isBare?: boolean;
  age?: Age;
  canZoom?: boolean;
  chosen?: number;
  onChoose?: (index: number) => void;
  onMove?: (index: number, at: Layer) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const grip = useRef<Grip>(undefined);
  const wasMoved = useRef(false);
  const [view, setView] = useState(WHOLE);
  const zoom = useResting(view.scale);
  const skins = useMemo<Skins>(() => new Map(), [body?.id]);
  // Fingers can move twice before the page is drawn again.
  const newest = useRef(layers);
  newest.current = layers;
  const designOf = (at: Layer) => photos.find(({ id }) => id === at.photoId);

  useEffect(() => setView(WHOLE), [body?.id]);
  useEffect(() => {
    const frame = box.current;
    if (!canZoom || !frame) return undefined;
    // Two fingers on a laptop's touchpad, or Ctrl and the wheel.
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const point = inFrame(frame, event);
      setView((old) => zoomAt(old, point, Math.exp(-event.deltaY / 200)));
    };
    frame.addEventListener("wheel", wheel, { passive: false });
    return () => frame.removeEventListener("wheel", wheel);
  }, [canZoom, body?.id]);

  if (!body) {
    return (
      <div className="skin skin--paper">
        {layers.map((at, index) => {
          const design = designOf(at);
          return design && <img key={index} src={url(design.id)} alt="The design" width={design.width} height={design.height} />;
        })}
      </div>
    );
  }
  const photo = body;

  const isLayerAt = (index: number, event: { clientX: number; clientY: number }) => {
    const at = newest.current[index];
    const design = at && designOf(at);
    if (!at || !design) return false;
    const close = (22 / box.current!.clientWidth / view.scale) * photo.width;
    return isOn(at, design, photo, onPhoto(view, inFrame(box.current!, event)), close);
  };
  const topAt = (event: { clientX: number; clientY: number }) => newest.current.findLastIndex((_, index) => isLayerAt(index, event));

  function down(event: PointerEvent) {
    if (!onMove && !canZoom) return;
    box.current!.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const handle = (event.target as HTMLElement).dataset.handle as "size" | "turn" | undefined;
    if (fingers.current.size > 1) {
      if (grip.current?.what === "photo" && onMove && isLayerAt(chosen, event)) grip.current = { what: "layer", index: chosen };
      return;
    }
    wasMoved.current = false;
    if (!onMove) grip.current = { what: "photo" };
    else if (handle) grip.current = { what: handle, index: chosen };
    else {
      const index = isLayerAt(chosen, event) ? chosen : topAt(event);
      if (index >= 0) {
        grip.current = { what: "layer", index };
        if (index !== chosen) onChoose?.(index);
      } else grip.current = view.scale > 1 ? { what: "photo" } : { what: "layer", index: chosen };
    }
  }

  function move(event: PointerEvent) {
    const old = fingers.current.get(event.pointerId);
    const held = grip.current;
    if (!old || !held) return;
    const now = { x: event.clientX, y: event.clientY };
    const other = [...fingers.current].find(([id]) => id !== event.pointerId)?.[1];
    fingers.current.set(event.pointerId, now);
    if (now.x !== old.x || now.y !== old.y) wasMoved.current = true;
    const frame = box.current!.getBoundingClientRect();
    const share = other ? 0.5 : 1; // Two fingers move it by their middle
    const [dx, dy] = [((now.x - old.x) * share) / frame.width, ((now.y - old.y) * share) / frame.height];
    const far = (one: { x: number; y: number }, from: { x: number; y: number }) => Math.hypot(one.x - from.x, one.y - from.y);
    const direction = (one: { x: number; y: number }, from: { x: number; y: number }) => (Math.atan2(one.y - from.y, one.x - from.x) * 180) / Math.PI;

    if (held.what === "photo") {
      setView((before) => {
        const moved = pan(before, dx, dy);
        if (!other || far(old, other) < 10) return moved;
        const middle = inFrame(box.current!, { clientX: (now.x + other.x) / 2, clientY: (now.y + other.y) / 2 });
        return zoomAt(moved, middle, far(now, other) / far(old, other));
      });
      return;
    }
    const at = newest.current[held.index];
    if (!at || !onMove) return;
    const next = { ...at };
    if (held.what === "layer") {
      next.x = clamp(at.x + dx / view.scale, 0, 1);
      next.y = clamp(at.y + dy / view.scale, 0, 1);
    }
    // Two fingers turn around each other, a handle around the middle of the design.
    const middle = held.what === "layer" ? other : {
      x: frame.left + (view.x + at.x * view.scale) * frame.width,
      y: frame.top + (view.y + at.y * view.scale) * frame.height,
    };
    if (middle) {
      if (held.what !== "turn" && far(old, middle) > 10) next.width = clamp((at.width * far(now, middle)) / far(old, middle), 0.03, 2);
      if (held.what !== "size") next.angle = turn(at.angle + direction(now, middle) - direction(old, middle));
    }
    newest.current = newest.current.map((one, index) => (index === held.index ? next : one));
    onMove(held.index, next);
  }

  function up(event: PointerEvent) {
    fingers.current.delete(event.pointerId);
    if (fingers.current.size) return;
    // A tap chooses what lies on top.
    if (event.type === "pointerup" && grip.current?.what === "layer" && !wasMoved.current) {
      const top = topAt(event);
      if (top >= 0 && top !== chosen) onChoose?.(top);
    }
    grip.current = undefined;
  }

  const closer = (factor: number, point = { x: 0.5, y: 0.5 }) => setView((old) => zoomAt(old, point, factor));

  function key(event: KeyboardEvent) {
    if (canZoom && ["+", "=", "-", "0"].includes(event.key) && !event.ctrlKey && !event.metaKey) {
      if (event.key === "0") setView(WHOLE);
      else closer(event.key === "-" ? 1 / 1.5 : 1.5);
      return;
    }
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    const at = layers[chosen];
    if (!step || (!onMove && view.scale === 1)) return;
    event.preventDefault();
    if (onMove && at) onMove(chosen, { ...at, x: clamp(at.x + step[0]! * 0.01, 0, 1), y: clamp(at.y + step[1]! * 0.01, 0, 1) });
    else setView((old) => pan(old, step[0]! * -0.1, step[1]! * -0.1));
  }

  const isActive = Boolean(onMove) || canZoom;
  const shape = { ["--shape" as string]: body.width / body.height };
  const frameOf = layers[chosen];
  const frameDesign = frameOf && designOf(frameOf);
  const picture = (
    <div
      ref={box}
      className={`skin ${onMove ? "skin--move" : ""} ${canZoom ? "skin--zoom" : ""} ${view.scale > 1 ? "is-close" : ""}`}
      style={{ aspectRatio: `${body.width} / ${body.height}`, ...shape }}
      // With something selected on the page, the browser would drag a copy of the whole photo along.
      onDragStart={(event) => event.preventDefault()}
      {...(isActive && {
        onPointerDown: down,
        onPointerMove: move,
        onPointerUp: up,
        onPointerCancel: up,
        onKeyDown: key,
        tabIndex: 0,
        role: "group",
        "aria-label": onMove ? "Move the design with the arrow keys" : "The photo. Plus and minus change how close it is",
      })}
      {...(canZoom && {
        onDoubleClick: (event: MouseEvent) => (view.scale > 1 ? setView(WHOLE) : closer(2.5, inFrame(box.current!, event))),
      })}
    >
      <div className="skin-view" style={{ transform: `translate(${view.x * 100}%, ${view.y * 100}%) scale(${view.scale})`, ["--zoom" as string]: view.scale }}>
        <img className="skin-photo" src={url(body.id)} alt="Where the tattoo goes" draggable={false} />
        {!isBare && layers.map((at, index) => {
          const design = designOf(at);
          return design && <Ink key={index} url={url} body={body} design={design} at={at} age={age} zoom={zoom} skins={skins} />;
        })}
        {!isBare && onMove && frameOf && frameDesign && (
          <span
            className="skin-frame"
            style={{
              aspectRatio: `${frameDesign.width} / ${frameDesign.height}`,
              left: `${frameOf.x * 100}%`,
              top: `${frameOf.y * 100}%`,
              width: `${frameOf.width * 100}%`,
              transform: `translate(-50%, -50%) rotate(${frameOf.angle}deg)`,
            }}
          >
            {["nw", "ne", "sw", "se"].map((corner) => <i key={corner} className={`grip grip--${corner}`} data-handle="size" />)}
            <i className="grip grip--turn" data-handle="turn"><RotateCw aria-hidden="true" /></i>
          </span>
        )}
      </div>
    </div>
  );
  if (!canZoom) return picture;
  return (
    <div className="skin-box" style={shape}>
      {picture}
      <div className="zoom" role="group" aria-label="Zoom">
        <button type="button" aria-label="Zoom out" title="Zoom out" disabled={view.scale === 1} onClick={() => closer(1 / 1.5)}><Minus size={18} aria-hidden="true" /></button>
        <button type="button" className="zoom-now" aria-label={`${Math.round(view.scale * 100)}%, show the whole photo`} title="Show the whole photo" onClick={() => setView(WHOLE)}>{Math.round(view.scale * 100)}%</button>
        <button type="button" aria-label="Zoom in" title="Zoom in" disabled={view.scale >= 6} onClick={() => closer(1.5)}><Plus size={18} aria-hidden="true" /></button>
      </div>
    </div>
  );
}

function inFrame(frame: HTMLElement, { clientX, clientY }: { clientX: number; clientY: number }) {
  const { left, top, width, height } = frame.getBoundingClientRect();
  return { x: (clientX - left) / width, y: (clientY - top) / height };
}
