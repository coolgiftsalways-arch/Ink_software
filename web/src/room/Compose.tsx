import { useState } from "react";
import { ImagePlus } from "lucide-react";

import { Button, Field, Notice } from "../ui.tsx";
import { LookOptions, OnSkin, PlacementSliders } from "./OnSkin.tsx";
import { currentDesign, type Look, type Placement, type RoomData, type Work } from "./types.ts";

const STYLES = ["Fine line", "Blackwork", "Black and grey", "Dotwork", "Geometric", "Mandala", "Traditional", "Neo-traditional", "Japanese", "Realism", "Portrait", "Lettering", "Tribal", "Watercolour", "Minimal", "Cover-up"];

export type Act = (path: string, method: string, body?: unknown) => Promise<RoomData>;
export type AddPhoto = (file: File, kind: "body" | "design" | "other") => Promise<{ id: string; onPaper: boolean }>;

/* A button that opens the photo picker. */
export function PickPhoto({
  label,
  kind = "light",
  busy = false,
  onPick,
}: {
  label: string;
  kind?: "dark" | "light" | "coral";
  busy?: boolean;
  onPick: (file: File) => void;
}) {
  return (
    <label className={`button button--${kind} pick-photo`} aria-disabled={busy}>
      <ImagePlus size={18} aria-hidden="true" /> {busy ? "Adding…" : label}
      <input
        type="file"
        accept="image/*"
        className="sr"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onPick(file);
        }}
      />
    </label>
  );
}

/* The artist puts a design on the client's photo and sends it. */
export function Compose({
  room,
  url,
  act,
  addPhoto,
  onDone,
}: {
  room: RoomData;
  url: (id: string) => string;
  act: Act;
  addPhoto: AddPhoto;
  onDone: () => void;
}) {
  const last = currentDesign(room.posts);
  const wish = last?.answer?.design; // Where the client moved it to
  const places = room.photos.filter((photo) => photo.kind !== "design");
  const designs = room.photos.filter((photo) => photo.kind === "design");
  const [designId, setDesignId] = useState(last?.design.photoId ?? designs.at(-1)?.id);
  const [bodyId, setBodyId] = useState<string | null | undefined>(
    last?.design.bodyId ?? (places.findLast((photo) => photo.kind === "body") ?? places.at(-1))?.id,
  );
  const [at, setAt] = useState<Placement & Look>(wish ?? last?.design ?? { x: 0.5, y: 0.5, width: 0.4, angle: 0 });
  const [size, setSize] = useState(last?.design.size ?? "");
  const [price, setPrice] = useState(last?.design.pricePaise ? String(last.design.pricePaise / 100) : "");
  const [work, setWork] = useState<Work>({ style: last?.design.style, needles: last?.design.needles, sessions: last?.design.sessions, hours: last?.design.hours });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [tip, setTip] = useState("");
  const design = designs.find((photo) => photo.id === designId);
  const body = places.find((photo) => photo.id === bodyId);

  async function run(name: string, work: () => Promise<unknown>) {
    setBusy(name);
    setError("");
    try {
      await work();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy("");
    }
  }

  const add = (kind: "design" | "body") => (file: File) =>
    void run(kind, async () => {
      const { id, onPaper } = await addPhoto(file, kind);
      if (kind === "body") return setBodyId(id);
      setDesignId(id);
      setTip(onPaper ? "" : "This design has a dark background, which will cover the skin. A drawing on white paper works best.");
    });

  const send = () =>
    run("send", async () => {
      const { x, y, width, angle, curve, strength, isFlipped, ink, fill, line, shade } = at;
      await act("/designs", "POST", {
        photoId: designId,
        bodyId: body?.id ?? null,
        x, y, width, angle, curve, strength, isFlipped, ink, fill, line, shade,
        ...work,
        size,
        price: price ? Number(price) : null,
        text,
      });
      onDone();
    });

  return (
    <form className="compose" onSubmit={(event) => { event.preventDefault(); void send(); }}>
      <h2>{last ? "New version" : "Show the design on their skin"}</h2>
      {wish && <p className="tip">This is where the client moved it to.</p>}
      {design ? (
        <>
          <OnSkin url={url} body={body} design={design} at={at} onMove={setAt} />
          {body && <PlacementSliders at={at} onMove={setAt} />}
          {body && <small>Drag the design to move it. On a phone, use two fingers to make it bigger or turn it.</small>}
        </>
      ) : (
        <p className="hint">Add your design: a drawing on white paper, or a picture with a white or see-through background. The white disappears on the skin.</p>
      )}
      {tip && <p className="tip">{tip}</p>}
      <div className="actions">
        <PickPhoto label={design ? "Another design" : "Add your design"} kind={design ? "light" : "coral"} busy={busy === "design"} onPick={add("design")} />
        <PickPhoto label={body ? "Another body photo" : "Add a body photo"} busy={busy === "body"} onPick={add("body")} />
      </div>
      {places.length > 1 && (
        <div className="thumbs" role="group" aria-label="Choose the body photo">
          {places.map((photo, index) => (
            <button key={photo.id} type="button" aria-pressed={photo.id === bodyId} aria-label={`Photo ${index + 1}`} onClick={() => setBodyId(photo.id)}>
              <img src={url(photo.id)} alt="" />
            </button>
          ))}
        </div>
      )}
      {body && design && <LookOptions at={at} onMove={setAt} />}
      {!body && design && <small>Without a body photo, the client only sees the design.</small>}
      <div className="pair">
        <Field label="Real size" placeholder="e.g. 8 cm wide" maxLength={40} value={size} onChange={(event) => setSize(event.target.value)} />
        <Field label="Price in ₹" type="number" inputMode="numeric" min={1} max={1_000_000} step={1} value={price} onChange={(event) => setPrice(event.target.value)} />
      </div>
      <details className="work-details" open={Boolean(work.style || work.needles || work.sessions || work.hours)}>
        <summary>Tattoo details (optional)</summary>
        <div className="pair">
          <Field label="Style">
            {(props) => (
              <select {...props} value={work.style ?? ""} onChange={(event) => setWork({ ...work, style: event.target.value })}>
                <option value="">Not chosen</option>
                {STYLES.map((style) => <option key={style}>{style}</option>)}
              </select>
            )}
          </Field>
          <Field label="Needles" placeholder="e.g. 3RL lines, 7M shading" maxLength={80} value={work.needles ?? ""} onChange={(event) => setWork({ ...work, needles: event.target.value })} />
        </div>
        <div className="pair">
          <Field label="Sessions" type="number" inputMode="numeric" min={1} max={50} step={1} value={work.sessions ?? ""} onChange={(event) => setWork({ ...work, sessions: event.target.value ? Number(event.target.value) : null })} />
          <Field label="Hours in total" type="number" inputMode="decimal" min={0.5} max={200} step={0.5} value={work.hours ?? ""} onChange={(event) => setWork({ ...work, hours: event.target.value ? Number(event.target.value) : null })} />
        </div>
        <small>The client sees these with the design.</small>
      </details>
      <Field label="Message (optional)">
        {(props) => <textarea {...props} rows={2} maxLength={1500} value={text} onChange={(event) => setText(event.target.value)} />}
      </Field>
      <Notice>{error}</Notice>
      <div className="actions">
        <Button type="submit" kind="coral" busy={busy === "send"} disabled={!design || Boolean(busy)}>Send to the client</Button>
        <Button kind="light" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}
