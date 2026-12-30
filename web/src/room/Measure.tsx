import { useState } from "react";
import { Ruler as RulerIcon } from "lucide-react";

import { Button, Field } from "../ui.tsx";
import type { Ruler } from "./OnSkin.tsx";
import type { Layer, RoomPhoto } from "./types.ts";

export const FIRST_LINE: Ruler = { from: { x: 0.3, y: 0.5 }, to: { x: 0.7, y: 0.5 } };
const CARD_CM = 8.56; // Every bank card in the world

/* The artist draws a line over something with a known size. From then on every
   design on this photo has a real size in cm. */
export function Measure({ body, at, size, photoCm, ruler, onRuler, onMeasured, onWidth, onAsk }: {
  body: RoomPhoto;
  at: Layer;
  size: string; // All designs together, like "8 × 6 cm"
  photoCm: number | null;
  ruler?: Ruler;
  onRuler: (ruler?: Ruler) => void;
  onMeasured: (photoCm: number) => void;
  onWidth: (width: number) => void;
  onAsk: () => Promise<void>;
}) {
  const [line, setLine] = useState("");
  const [wide, setWide] = useState<string>(); // While somebody types
  const [asked, setAsked] = useState("");
  if (ruler) {
    const share = Math.hypot((ruler.to.x - ruler.from.x) * body.width, (ruler.to.y - ruler.from.y) * body.height) / body.width;
    const cm = Number(line);
    const isRight = cm >= 0.5 && cm <= 200 && share > 0.02;
    const done = () => {
      if (!isRight) return;
      onMeasured(Math.min(1000, Math.max(1, Math.round((cm / share) * 100) / 100)));
      onRuler(undefined);
    };
    return (
      <div className="measure">
        <p><strong className="measure-title">Put the line over something you know</strong> For example straight across the wrist, or a bank card in the photo. Drag the two ends.</p>
        <div className="measure-row">
          {/* Enter must not send the whole design */}
          <Field label="This line is, in cm" inputMode="decimal" maxLength={5} value={line} onChange={(event) => setLine(event.target.value.replace(",", ".").replace(/[^\d.]/g, ""))} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); done(); } }} />
          <Button kind="light" onClick={() => setLine(String(CARD_CM))}>It’s a bank card</Button>
        </div>
        <div className="actions">
          <Button kind="coral" disabled={!isRight} onClick={done}>Set the size</Button>
          <Button kind="light" onClick={() => onRuler(undefined)}>Cancel</Button>
        </div>
        <button type="button" className="link" disabled={Boolean(asked)} onClick={() => void onAsk().then(() => setAsked("Asked in the chat"), (error: Error) => setAsked(error.message))}>{asked || "I don’t know it. Ask the client"}</button>
      </div>
    );
  }
  if (!photoCm) return <Button kind="light" onClick={() => onRuler(FIRST_LINE)}><RulerIcon size={18} aria-hidden="true" /> Set the real size in cm</Button>;
  const now = String(Math.round(at.width * photoCm * 10) / 10);
  return (
    <div className="measure">
      <p>On the skin: <strong>about {size}</strong></p>
      <div className="measure-row">
        <Field
          label="Make this one, in cm wide"
          inputMode="decimal"
          maxLength={5}
          value={wide ?? now}
          onBlur={() => setWide(undefined)}
          onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
          onChange={(event) => {
            const text = event.target.value.replace(",", ".").replace(/[^\d.]/g, "");
            setWide(text);
            const width = Number(text) / photoCm;
            if (width >= 0.03 && width <= 2) onWidth(width);
          }}
        />
        <Button kind="light" onClick={() => onRuler(FIRST_LINE)}>Measure again</Button>
      </div>
    </div>
  );
}
