import { useState } from "react";

import "@fontsource/cinzel/400.css";
import "@fontsource/great-vibes/400.css";
import "@fontsource/special-elite/400.css";
import "@fontsource/tiro-devanagari-hindi/400.css";
import "@fontsource/unifrakturcook/700.css";
import { Button, Notice } from "../ui.tsx";

const FONTS = [
  { name: "Script", family: "Great Vibes", weight: 400 },
  { name: "Old English", family: "UnifrakturCook", weight: 700 },
  { name: "Roman", family: "Cinzel", weight: 400 },
  { name: "Typewriter", family: "Special Elite", weight: 400 },
  { name: "Capitals", family: "Bebas Neue", weight: 400 },
  { name: "हिन्दी", family: "Tiro Devanagari Hindi", weight: 400 },
];
type Font = (typeof FONTS)[number];
// Hindi letters are missing in the other fonts.
const stack = ({ family }: Font) => `"${family}", "Tiro Devanagari Hindi", serif`;

/* Writes the text on white paper, like a drawing of the artist. */
async function drawText(text: string, font: Font) {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const css = (size: number) => `${font.weight} ${size}px ${stack(font)}`;
  await document.fonts.load(css(100), text);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  const measure = (size: number) => {
    context.font = css(size);
    const all = lines.map((line) => context.measureText(line));
    const left = Math.max(...all.map((line) => line.actualBoundingBoxLeft));
    const right = Math.max(...all.map((line) => line.actualBoundingBoxRight));
    return { left, width: left + right, up: all[0]!.actualBoundingBoxAscent, down: all.at(-1)!.actualBoundingBoxDescent };
  };
  const gap = 1.15; // Between lines, in heights of a letter
  const once = measure(100);
  const high = once.up + once.down + (lines.length - 1) * 100 * gap;
  const size = Math.min(400, 100 * Math.min(1240 / once.width, 1240 / high));
  const { up, down } = measure(size);
  const edge = size * 0.16 + 12;
  const wide = Math.max(...lines.map((line) => context.measureText(line).width), measure(size).width);
  canvas.width = Math.ceil(wide + edge * 2);
  canvas.height = Math.ceil(up + down + (lines.length - 1) * size * gap + edge * 2);
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#000";
  context.font = css(size); // A canvas forgets it with a new size
  for (const [index, line] of lines.entries()) {
    const { actualBoundingBoxLeft: before, actualBoundingBoxRight: after } = context.measureText(line);
    context.fillText(line, (canvas.width - before - after) / 2 + before, edge + up + index * size * gap);
  }
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("This text can’t be drawn here. Try another browser.");
  return new File([blob], "text.png", { type: "image/png" });
}

/* A name, a date or a line, in a font that works as a tattoo. */
export default function Lettering({ busy, onAdd, onClose }: { busy: boolean; onAdd: (file: File) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const [font, setFont] = useState(FONTS[0]!);
  const [error, setError] = useState("");
  const add = () => {
    setError("");
    drawText(text, font).then(onAdd, (failure: Error) => setError(failure.message));
  };
  return (
    <section className="look lettering" aria-label="Add text">
      <h3>Add text</h3>
      <textarea className="input" aria-label="Your text" placeholder="A name, a date, a line" rows={2} maxLength={120} autoFocus value={text} style={{ fontFamily: stack(font), fontWeight: font.weight }} onChange={(event) => setText(event.target.value)} />
      <fieldset className="choices">
        <legend>Letters</legend>
        {FONTS.map((one) => (
          <button key={one.name} type="button" aria-pressed={font === one} style={{ fontFamily: stack(one), fontWeight: one.weight }} onClick={() => setFont(one)}>{one.name}</button>
        ))}
      </fieldset>
      <Notice>{error}</Notice>
      <div className="actions">
        <Button busy={busy} disabled={!text.trim()} onClick={add}>Put it on the photo</Button>
        <Button kind="light" onClick={onClose}>Cancel</Button>
      </div>
    </section>
  );
}
