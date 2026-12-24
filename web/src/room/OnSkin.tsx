import { useRef, type KeyboardEvent, type PointerEvent } from "react";

import type { Placement, RoomPhoto } from "./types.ts";

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const turn = (angle: number) => ((((angle + 180) % 360) + 360) % 360) - 180;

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
      {!isBare && (
        <img
          className="skin-design"
          src={url(design.id)}
          alt="The design on the skin"
          draggable={false}
          style={{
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
