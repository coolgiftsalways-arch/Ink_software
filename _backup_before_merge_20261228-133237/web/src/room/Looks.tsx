import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";

import { CURVE, STRENGTH } from "./ink.ts";
import { FILLS, INKS, isOwn, SHADES } from "./look.ts";
import type { Look, OwnColor, Placement } from "./types.ts";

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

/* Colours this artist mixed before, on this device. */
const OWN_COLORS = "ink-own-colors";
function readOwn(): OwnColor[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(OWN_COLORS) ?? "[]");
    return Array.isArray(saved) ? saved.filter((color): color is OwnColor => /^#[0-9a-f]{6}$/i.test(color)).slice(0, 5) : [];
  } catch {
    return [];
  }
}
function keepOwn(color: OwnColor) {
  const all = [color, ...readOwn().filter((one) => one !== color)].slice(0, 5);
  try {
    localStorage.setItem(OWN_COLORS, JSON.stringify(all));
  } catch {
    // A private window can't keep it.
  }
  return all;
}

/* Opens the colour picker of the phone or computer. */
function OwnColorButton({ label, value, onPick, onDone }: { label: string; value: OwnColor | undefined; onPick: (color: OwnColor) => void; onDone: (color: OwnColor) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    // React calls every step "change". The browser's own event comes at the end.
    const element = input.current!;
    const finish = () => {
      clearTimeout(waiting.current);
      done.current(element.value as OwnColor);
    };
    element.addEventListener("change", finish);
    return () => {
      element.removeEventListener("change", finish);
      clearTimeout(waiting.current);
    };
  }, []);
  // The browser keeps the value: React would put the old one back while the
  // new colour still waits.
  useEffect(() => {
    if (value) input.current!.value = value;
  }, [value]);
  function pick(color: OwnColor) {
    clearTimeout(waiting.current);
    waiting.current = setTimeout(() => onPick(color), 90); // Drawing the ink again takes a moment
  }
  return (
    <label className="swatch-own" title="Make your own colour">
      <Plus size={18} aria-hidden="true" />
      <input ref={input} type="color" className="sr" aria-label={`${label}: make your own colour`} defaultValue={value ?? "#c2185b"} onChange={(event) => pick(event.target.value as OwnColor)} />
    </label>
  );
}

function Swatches<Id extends string>({ label, colors, value, own, onOwn, onPick }: { label: string; colors: [Id, string, [number, number, number] | null][]; value: Id | OwnColor; own: OwnColor[]; onOwn: (color: OwnColor) => void; onPick: (id: Id | OwnColor) => void }) {
  const mine = isOwn(value) ? value : undefined;
  const shown = mine && !own.includes(mine) ? [mine, ...own] : own;
  return (
    <fieldset className="swatches">
      <legend>{label}: <span>{mine ? `Your own, ${mine}` : colors.find(([id]) => id === value)?.[1]}</span></legend>
      {colors.map(([id, name, color]) => (
        <button key={id} type="button" aria-pressed={value === id} aria-label={name} title={name} style={color ? { background: `rgb(${color.join()})` } : undefined} onClick={() => onPick(id)} />
      ))}
      {shown.map((color) => (
        <button key={color} type="button" aria-pressed={value === color} aria-label={`Your colour ${color}`} title={color} style={{ background: color }} onClick={() => onPick(color)} />
      ))}
      <OwnColorButton label={label} value={mine} onPick={onPick} onDone={(color) => { onPick(color); onOwn(color); }} />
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
  const [own, setOwn] = useState(readOwn);
  const colors = { own, onOwn: (color: OwnColor) => setOwn(keepOwn(color)) };
  return (
    <section className="look" aria-label="Ink and technique">
      <h3>Ink and technique</h3>
      <Swatches label="Ink" {...colors} colors={INKS} value={at.ink ?? "own"} onPick={(ink) => onMove({ ...at, ink })} />
      <Swatches label="Colour inside" {...colors} colors={FILLS} value={at.fill ?? "none"} onPick={(fill) => onMove({ ...at, fill })} />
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
