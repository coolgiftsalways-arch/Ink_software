import { lazy, Suspense, useRef, useState } from "react";
import { Camera, Heart, Pencil, SplitSquareHorizontal } from "lucide-react";

import { rupees } from "../api.ts";
import { Button, DrawnCheck, FillingHeart, Notice } from "../ui.tsx";
import type { Act, AddPhoto } from "./Compose.tsx";
import { PickPhoto } from "./Compose.tsx";
import { PlacementSliders } from "./Looks.tsx";
import { realSize } from "./canvas.ts";
import { OnSkin } from "./OnSkin.tsx";
import { currentDesign, layersOf, type Age, type Design, type Layer, type Placement, type RoomData } from "./types.ts";

const Live = lazy(() => import("./Live.tsx"));

const AGES: [Age, string][] = [["fresh", "Just done"], ["healed", "Healed"], ["old", "After years"]];

/* What the artist plans, in one line. */
function plan({ style, needles, sessions, hours }: Design) {
  return [
    style,
    sessions && `${sessions} ${sessions === 1 ? "session" : "sessions"}`,
    hours && `about ${hours} ${hours === 1 ? "hour" : "hours"}`,
    needles && `needles: ${needles}`,
  ].filter(Boolean).join(" · ");
}

const WISHES = ["Make it smaller", "Make it bigger", "Fewer details", "More details", "Thinner lines"];

/* The newest design, large, and the answer to it. */
export function Stage({
  room,
  url,
  act,
  addPhoto,
  onCompose,
  shown,
  onNewest,
}: {
  room: RoomData;
  url: (id: string) => string;
  act: Act;
  addPhoto: AddPhoto;
  onCompose: () => void;
  shown?: number; // An older design, to look at
  onNewest: () => void;
}) {
  const [mode, setMode] = useState<"look" | "sure" | "change">("look");
  const [split, setSplit] = useState<number>();
  const [isLive, setLive] = useState(false);
  const [age, setAge] = useState<Age>("healed");
  const [moved, setMoved] = useState<Layer[]>();
  const [chosen, setChosen] = useState(0);
  const [wish, setWish] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const now = currentDesign(room.posts, shown);
  const top = useRef<HTMLElement>(null);
  const isClient = room.side === "client";
  const isClosed = room.status === "declined";

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await work();
      setMode("look");
      setMoved(undefined);
      setChosen(0);
      setWish("");
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const hasBody = room.photos.some((photo) => photo.kind === "body");
  if (!now) {
    return (
      <section className="stage-empty">
        {isClient ? (
          <>
            <h2>{hasBody ? "Your photo is in" : "See the tattoo on you first"}</h2>
            <p>
              {hasBody
                ? `${room.studioName} can now place your design on it. You’ll see it here.`
                : `Add a photo of the spot${room.placement === "Not said yet" ? "" : ` (${room.placement.toLowerCase()})`}. ${room.studioName} places your design on it, so you see how it looks before you decide.`}
            </p>
            {!isClosed && (
              <PickPhoto label={hasBody ? "Add another photo" : "Add a photo of the spot"} kind={hasBody ? "light" : "coral"} busy={busy} onPick={(file) => void run(() => addPhoto(file, "body"))} />
            )}
            <small>Show only the spot for the tattoo. Only you and {room.studioName} can see it, and you can delete it.</small>
          </>
        ) : (
          <>
            <h2>{hasBody ? "Their photo is here" : "No body photo yet"}</h2>
            <p>
              {hasBody
                ? "Place your design on it, so they see how it looks on them."
                : "Send the client the link and ask for a photo of the spot. You can also add one yourself, or send only a design."}
            </p>
            <Button kind={hasBody ? "coral" : "dark"} onClick={onCompose}>Place a design</Button>
          </>
        )}
        <Notice>{error}</Notice>
      </section>
    );
  }

  const { design, state, version, post, isOld } = now;
  const body = room.photos.find(({ id }) => id === design.bodyId);
  const facts = [design.size, design.pricePaise && rupees(design.pricePaise)].filter(Boolean).join(", ");
  const isMoving = mode === "change" && Boolean(body);
  const layers = (mode === "change" && moved) || layersOf(design);
  const move = (index: number, at: Layer) => setMoved(layers.map((one, other) => (other === index ? at : one)));
  const spot = ({ x, y, width, angle }: Placement) => ({ x, y, width, angle });

  return (
    <section className={`stage ${isMoving ? "stage--move" : ""}`} ref={top}>
      <header>
        <h2>Version {version}</h2>
        {state === "approved" && <span className="badge badge--booked">Agreed</span>}
        {state === "change" && <span className="badge badge--new">Change asked</span>}
        {state === "waiting" && !isOld && <span className="badge badge--quoted">{isClient ? "Your answer?" : "Waiting for the client"}</span>}
        {isOld && <span className="badge">Older version</span>}
        {facts && <strong>{facts}</strong>}
      </header>
      {isMoving && <p className="move-tip"><strong>Move it yourself.</strong> {layers.length > 1 ? "Tap a part of the design, then drag it to where you want it." : "Drag the design to where you want it."}</p>}
      <OnSkin
        url={url}
        photos={room.photos}
        body={body}
        layers={layers}
        split={isMoving ? undefined : split}
        onSplit={setSplit}
        age={mode === "change" ? "healed" : age}
        canZoom
        chosen={chosen}
        onChoose={setChosen}
        onMove={isMoving ? move : undefined}
      />
      {body && mode !== "change" && (
        <div className="ages">
          <div className="choices segments" role="group" aria-label="How it looks over time">
            {AGES.map(([value, name]) => <button key={value} type="button" aria-pressed={age === value} onClick={() => setAge(value)}>{name}</button>)}
          </div>
          {age === "old" && <small>An idea of how ink softens. Skin, sun and care make it different for everyone.</small>}
        </div>
      )}
      {mode !== "change" && (
        <div className="actions stage-tools">
          {body && (
            <Button kind="light" aria-pressed={split !== undefined} onClick={() => setSplit(split === undefined ? Math.min(0.8, Math.max(0.2, layers[0]!.x)) : undefined)}>
              <SplitSquareHorizontal size={18} aria-hidden="true" /> {split === undefined ? "Before/after" : "Whole tattoo"}
            </Button>
          )}
          <Button kind="light" onClick={() => setLive(true)}><Camera size={18} aria-hidden="true" /> {isClient ? "Try it live" : "Show on client’s arm"}</Button>
        </div>
      )}
      {isLive && (
        <Suspense fallback={null}>
          <Live url={url} photos={room.photos} body={body} layers={layersOf(design)} other={isClient ? room.studioName : room.client!.name} addPhoto={addPhoto} onClose={() => setLive(false)} />
        </Suspense>
      )}

      {plan(design) && <p className="plan">{plan(design)}</p>}
      {state === "approved" && !isOld && (
        <p className="agreed">
          {isClient ? <FillingHeart /> : <DrawnCheck />}
          {isClient
            ? `You approved this design. ${room.studioName} will contact you about the date.`
            : "The client approved this design. Choose the date with them."}
        </p>
      )}

      {isOld && <div className="stage-bar"><Button onClick={onNewest}>See the newest version</Button></div>}
      {isClient && !isClosed && !isOld && mode === "look" && (
        <div className="actions stage-bar">
          {state !== "approved" && <Button kind="coral" onClick={() => setMode("sure")}><Heart size={18} aria-hidden="true" /> I love it</Button>}
          <Button kind="light" onClick={() => { setMode("change"); setSplit(undefined); top.current?.scrollIntoView({ block: "start" }); }}><Pencil size={18} aria-hidden="true" /> Change something</Button>
        </div>
      )}
      {mode === "sure" && (
        <div className="sure stage-bar">
          <p>
            <strong>Agree on version {version}{facts && `: ${facts}`}?</strong>
            {room.studioName} gets your yes, and you choose a date together.{" "}
            {room.depositPaise > 0 && !room.deposit
              ? `Next, you pay a deposit of ${rupees(Math.min(room.depositPaise, design.pricePaise ?? room.depositPaise))} to keep your date.`
              : "You don’t pay anything now."}
          </p>
          <div className="actions">
            <Button kind="coral" busy={busy} onClick={() => void run(() => act("/approve", "POST", { design: post.number }))}>Yes, I agree</Button>
            <Button kind="light" onClick={() => setMode("look")}>Not yet</Button>
          </div>
        </div>
      )}
      {mode === "change" && (
        <div className="sure">
          {body && (
            <>
              <PlacementSliders at={layers[chosen]!} onMove={(at) => move(chosen, at)} />
              {design.photoCm && <p className="real-size">Now about <strong>{realSize(layers, room.photos, body, design.photoCm)}</strong></p>}
            </>
          )}
          <div className="choices" role="group" aria-label="Quick wishes">
            {WISHES.map((text) => (
              <button key={text} type="button" aria-pressed={wish === text} onClick={() => setWish(wish === text ? "" : text)}>{text}</button>
            ))}
          </div>
          <textarea className="input" rows={2} maxLength={1500} aria-label="What should change?" placeholder="Or say it in your own words" value={wish} onChange={(event) => setWish(event.target.value)} />
          <div className="actions stage-bar">
            <Button
              kind="coral"
              busy={busy}
              disabled={!wish.trim() && !moved}
              onClick={() =>
                void run(() =>
                  act("/change", "POST", {
                    design: post.number,
                    text: wish,
                    moved: moved ? { ...spot(moved[0]!), more: moved.slice(1).map(spot) } : null,
                  }),
                )
              }
            >
              Send to the artist
            </Button>
            <Button kind="light" onClick={() => { setMode("look"); setMoved(undefined); }}>Cancel</Button>
          </div>
        </div>
      )}
      {!isClient && !isOld && (
        <div className="stage-bar"><Button kind={state === "approved" ? "light" : "coral"} onClick={onCompose}>Make a new version</Button></div>
      )}
      <Notice>{error}</Notice>
    </section>
  );
}
