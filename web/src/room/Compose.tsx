import { lazy, Suspense, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { BringToFront, Copy, Droplet, FlipVertical2, ImagePlus, Move, Redo2, Send, SendToBack, Trash2, Type, Undo2, X } from "lucide-react";

import { Button, Field, Notice } from "../ui.tsx";
import { LookOptions, PlacementSliders } from "./Looks.tsx";
import { realSize } from "./canvas.ts";
import { Measure } from "./Measure.tsx";
import { OnSkin, type Ruler } from "./OnSkin.tsx";
import { currentDesign, layersOf, MAX_LAYERS, type Layer, type RoomData, type Work } from "./types.ts";

// Its fonts only load when somebody writes.
const Lettering = lazy(() => import("./Lettering.tsx"));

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

const MIDDLE = { x: 0.5, y: 0.5, width: 0.4, angle: 0 };
const SAME_MOVE_MS = 500;

/* What lies on the photo, with undo. A whole drag is one step. */
function useLayers(start: Layer[]) {
  const [{ past, now, future }, setState] = useState({ past: [] as Layer[][], now: start, future: [] as Layer[][] });
  const last = useRef(0);
  const change = (next: (now: Layer[]) => Layer[], isStep = true) => {
    const time = Date.now();
    const isNew = isStep || time - last.current > SAME_MOVE_MS;
    last.current = isStep ? 0 : time;
    setState((old) => ({ past: isNew ? [...old.past.slice(-49), old.now] : old.past, now: next(old.now), future: [] }));
  };
  const undo = () => {
    last.current = 0;
    setState((old) => (old.past.length ? { past: old.past.slice(0, -1), now: old.past.at(-1)!, future: [old.now, ...old.future] } : old));
  };
  const redo = () => {
    last.current = 0;
    setState((old) => (old.future.length ? { past: [...old.past, old.now], now: old.future[0]!, future: old.future.slice(1) } : old));
  };
  const newStep = () => {
    last.current = 0;
  };
  return { layers: now, change, newStep, undo, redo, canUndo: past.length > 0, canRedo: future.length > 0 };
}

function Tool({ label, word, disabled = false, onClick, children }: { label: string; word?: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick}>{children}{word && <span>{word}</span>}</button>;
}

/* A phone shows one part of the tools at a time, under the photo. */
type Tab = "add" | "place" | "ink" | "send";
const TABS: [Tab, string, typeof Move][] = [["add", "Add", ImagePlus], ["place", "Move", Move], ["ink", "Ink", Droplet], ["send", "Send", Send]];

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
  const { layers, change, newStep, undo, redo, canUndo, canRedo } = useLayers(
    last ? layersOf(wish ?? last.design) : designs.slice(-1).map(({ id }) => ({ photoId: id, ...MIDDLE })),
  );
  const [picked, setPicked] = useState(0);
  const chosen = Math.max(0, Math.min(picked, layers.length - 1));
  const at = layers[chosen];
  const [isWriting, setWriting] = useState(false);
  const [bodyId, setBodyId] = useState<string | null | undefined>(
    last?.design.bodyId ?? (places.findLast((photo) => photo.kind === "body") ?? places.at(-1))?.id,
  );
  const [measured, setMeasured] = useState({ bodyId: last?.design.bodyId, cm: last?.design.photoCm ?? null });
  const photoCm = measured.bodyId === bodyId ? measured.cm : null; // Each photo has its own size
  const [ruler, setRuler] = useState<Ruler>();
  // Until the artist types a size, it is the measured one.
  const [ownSize, setSize] = useState(last?.design.photoCm ? undefined : last?.design.size);
  const [price, setPrice] = useState(last?.design.pricePaise ? String(last.design.pricePaise / 100) : "");
  const [work, setWork] = useState<Work>({ style: last?.design.style, needles: last?.design.needles, sessions: last?.design.sessions, hours: last?.design.hours });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [tip, setTip] = useState("");
  const body = places.find((photo) => photo.id === bodyId);
  const onSkin = realSize(layers, room.photos, body, photoCm);
  const size = ownSize || onSkin;
  const [wanted, setTab] = useState<Tab>("place");
  const canOpen = (tab: Tab) => tab === "add" || Boolean(at && (tab === "send" || body));
  const tab = canOpen(wanted) ? wanted : "add";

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

  const isFull = layers.length >= MAX_LAYERS;
  const setAt = (index: number, next: Layer) => change((now) => now.map((one, other) => (other === index ? next : one)), false);
  const put = (layer: Layer) => {
    // A little lower than the last one, so that both can be seen.
    change((now) => (now.length < MAX_LAYERS ? [...now, { ...layer, y: Math.min(0.9, layer.y + (now.length % 3) * 0.08) }] : now));
    setPicked(MAX_LAYERS);
    setTab("place");
  };
  const copy = () => at && put({ ...at, x: Math.min(0.95, at.x + 0.05) });
  const remove = () => change((now) => now.filter((_, index) => index !== chosen));
  const reorder = (to: number) => {
    change((now) => {
      const rest = now.filter((_, index) => index !== chosen);
      return [...rest.slice(0, to), now[chosen]!, ...rest.slice(to)];
    });
    setPicked(to);
  };
  function shortcut(event: KeyboardEvent) {
    const isCommand = event.ctrlKey || event.metaKey;
    const letter = event.key.toLowerCase();
    const action = isCommand
      ? { z: event.shiftKey ? redo : undo, y: redo, d: isFull ? undefined : copy }[letter]
      : (event.key === "Delete" || event.key === "Backspace") && at ? remove : undefined;
    if (!action) return;
    event.preventDefault();
    action();
  }

  const addBody = (file: File) =>
    void run("body", async () => {
      setBodyId((await addPhoto(file, "body")).id);
      setTab("place");
    });
  const add = (name: "design" | "text" | "swap") => (file: File) =>
    void run(name, async () => {
      const { id, onPaper } = await addPhoto(file, "design");
      if (name === "swap") change((now) => now.map((one, index) => (index === chosen ? { ...one, photoId: id } : one)));
      else put({ photoId: id, ...MIDDLE });
      setTab("place");
      setWriting(false);
      setTip(onPaper ? "" : "This design has a dark background, which will cover the skin. A drawing on white paper works best.");
    });

  const send = () =>
    run("send", async () => {
      const [first, ...more] = layers;
      await act("/designs", "POST", {
        ...first,
        more,
        bodyId: body?.id ?? null,
        ...work,
        size,
        photoCm,
        price: price ? Number(price) : null,
        text,
      });
      onDone();
    });

  const history = (
    <>
      <Tool label="Undo" disabled={!canUndo} onClick={undo}><Undo2 size={20} aria-hidden="true" /></Tool>
      <Tool label="Redo" disabled={!canRedo} onClick={redo}><Redo2 size={20} aria-hidden="true" /></Tool>
    </>
  );
  const close = () => (!canUndo || window.confirm("Close without sending? Your changes are lost.")) && onDone();

  return (
    <form className="compose" data-tab={tab} onPointerDownCapture={newStep} onSubmit={(event) => { event.preventDefault(); void send(); }}>
      <header className="compose-top">
        <Tool label="Close" onClick={close}><X size={22} aria-hidden="true" /></Tool>
        <strong>{room.client?.name ?? "Design Room"}</strong>
        {history}
      </header>
      <h2>{last ? "New version" : "Show the design on their skin"}</h2>
      {wish && <p className="tip compose-wish">This is where the client moved it to.</p>}
      {(at || canUndo || canRedo) && (
        <div className="canvas-tools" role="toolbar" aria-label="Edit">
          <span className="canvas-history">{history}<i /></span>
          <Tool label="Copy it" word="Copy" disabled={!at || isFull} onClick={copy}><Copy size={20} aria-hidden="true" /></Tool>
          <Tool label="Mirror it" word="Mirror" disabled={!at} onClick={() => change((now) => now.map((one, index) => (index === chosen ? { ...one, isFlipped: !one.isFlipped } : one)))}><FlipVertical2 size={20} aria-hidden="true" /></Tool>
          <Tool label="Bring to the front" word="Front" disabled={chosen >= layers.length - 1} onClick={() => reorder(layers.length - 1)}><BringToFront size={20} aria-hidden="true" /></Tool>
          <Tool label="Send to the back" word="Back" disabled={chosen === 0} onClick={() => reorder(0)}><SendToBack size={20} aria-hidden="true" /></Tool>
          <Tool label="Remove it" word="Remove" disabled={!at} onClick={remove}><Trash2 size={20} aria-hidden="true" /></Tool>
        </div>
      )}
      <div className="compose-photo" onKeyDown={at && shortcut}>
        {at
          ? <OnSkin url={url} photos={room.photos} body={body} layers={layers} canZoom chosen={chosen} onChoose={setPicked} onMove={ruler ? undefined : setAt} ruler={body && ruler} onRuler={setRuler} />
          : <p className="hint">Add your design: a drawing on white paper, or a picture with a white or see-through background. The white disappears on the skin.</p>}
      </div>
      <div className="compose-panel">
        {tab !== "send" && <div className="compose-news"><Notice>{error}</Notice></div>}
        {tip && <p className="tip">{tip}</p>}
        {layers.length > 1 && (
          <div className="thumbs thumbs--layers part part--place part--ink" role="group" aria-label="Choose what to edit">
            {layers.map((layer, index) => (
              <button key={index} type="button" aria-pressed={index === chosen} aria-label={`Part ${index + 1} of the design`} onClick={() => setPicked(index)}>
                <img src={url(layer.photoId)} alt="" draggable={false} />
              </button>
            ))}
          </div>
        )}
        {body && at && (
          <div className="part part--place">
            {!ruler && <PlacementSliders at={at} onMove={(next) => setAt(chosen, next)} />}
            <Measure
              key={body.id}
              body={body}
              at={at}
              size={onSkin}
              photoCm={photoCm}
              ruler={ruler}
              onRuler={setRuler}
              onMeasured={(cm) => { setMeasured({ bodyId: body.id, cm }); setSize(undefined); }}
              onWidth={(width) => setAt(chosen, { ...at, width })}
              onAsk={async () => void (await act("/messages", "POST", { text: "How many cm wide is the spot in your photo, for example straight across your wrist? Then I can show the tattoo in its real size." }))}
            />
            {!ruler && <small>Drag a design to move it. Pull a corner to make it bigger, or the round arrow to turn it. On a phone, two fingers do both.</small>}
          </div>
        )}
        <div className="part part--add">
          <div className="actions">
            {!isFull && <PickPhoto label={at ? "Add another design" : "Add your design"} kind={at ? "light" : "coral"} busy={busy === "design"} onPick={add("design")} />}
            {!isFull && <Button kind="light" aria-expanded={isWriting} onClick={() => setWriting(!isWriting)}><Type size={18} aria-hidden="true" /> Add text</Button>}
            {at && <PickPhoto label={layers.length > 1 ? "Replace the chosen one" : "Replace the design"} busy={busy === "swap"} onPick={add("swap")} />}
            <PickPhoto label={body ? "Another body photo" : "Add a body photo"} busy={busy === "body"} onPick={addBody} />
          </div>
          {isFull && <small>That’s the most for one photo: {MAX_LAYERS} designs and texts.</small>}
          {isWriting && !isFull && (
            <Suspense fallback={null}>
              <Lettering busy={busy === "text"} onAdd={add("text")} onClose={() => setWriting(false)} />
            </Suspense>
          )}
          {places.length > 1 && (
            <div className="thumbs" role="group" aria-label="Choose the body photo">
              {places.map((photo, index) => (
                <button key={photo.id} type="button" aria-pressed={photo.id === bodyId} aria-label={`Photo ${index + 1}`} onClick={() => { setBodyId(photo.id); setRuler(undefined); }}>
                  <img src={url(photo.id)} alt="" draggable={false} />
                </button>
              ))}
            </div>
          )}
          {!body && at && <small>Without a body photo, the client only sees the design.</small>}
        </div>
        {body && at && <div className="part part--ink"><LookOptions at={at} onMove={(next) => setAt(chosen, next)} /></div>}
        <div className="part part--send">
          <div className="pair">
            <Field label="Real size" placeholder="e.g. 8 cm wide" maxLength={40} value={ownSize ?? onSkin} onChange={(event) => setSize(event.target.value)} />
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
            <Button type="submit" kind="coral" busy={busy === "send"} disabled={!at || Boolean(busy)}>Send to the client</Button>
            <Button kind="light" onClick={onDone}>Cancel</Button>
          </div>
        </div>
      </div>
      <div className="compose-tabs" role="group" aria-label="Tools">
        {TABS.map(([name, label, Icon]) => (
          <button key={name} type="button" aria-pressed={tab === name} disabled={!canOpen(name)} onClick={() => { setTab(name); setRuler(undefined); }}><Icon size={21} aria-hidden="true" />{label}</button>
        ))}
      </div>
    </form>
  );
}
