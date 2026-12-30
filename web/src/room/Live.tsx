import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Camera, Download, Minus, Plus, RotateCcw, RotateCw, Send, SwitchCamera, X } from "lucide-react";

import { Button, Notice } from "../ui.tsx";
import type { AddPhoto } from "./Compose.tsx";
import { flatten, pixels, SMALL, toCanvas, type Flat } from "./canvas.ts";
import { crisp, findBody, paintInk, settle } from "./ink.ts";
import { aroundOf, calmer, drawInk, prepare, type Around, type LiveInk } from "./live.ts";
import type { Answer, Question } from "./live.worker.ts";
import type { Pose } from "./track.ts";
import type { Layer, RoomPhoto } from "./types.ts";

const LONGEST = 1280; // Of the picture on the screen
const FOLLOWED = 300; // Of the picture in which the spot is followed
const LOST_AFTER = 45; // Pictures, about two seconds

/* A worker answers one question at a time. */
function createHelper() {
  const worker = new Worker(new URL("./live.worker.ts", import.meta.url), { type: "module" });
  let done: ((answer: Answer) => void) | undefined;
  worker.onmessage = ({ data }: MessageEvent<Answer>) => {
    const tell = done;
    done = undefined;
    tell?.(data);
  };
  worker.onerror = () => {
    done?.({});
    done = undefined;
  };
  return {
    isBusy: () => Boolean(done),
    ask: (question: Question) =>
      new Promise<Answer>((resolve) => {
        done = resolve;
        const { data, width, height } = question.photo;
        const photo = { data, width, height };
        worker.postMessage({ ...question, photo }, [data.buffer as ArrayBuffer]);
      }),
    stop: () => {
      worker.terminate();
      done?.({});
    },
  };
}

function whyNot(error: unknown) {
  const name = (error as Error)?.name;
  if (name === "NotAllowedError" || name === "SecurityError") return "The camera is blocked. Allow the camera for this site in your browser, then try again.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "There is no camera on this device. Open this page on your phone.";
  if (name === "NotReadableError" || name === "AbortError") return "Another app is using the camera. Close it and try again.";
  return "The camera doesn’t work in this browser. Open this page in Chrome or Safari.";
}

/* How the design lies on the arm in the body photo, so that the camera shows it
   just as large and in the same direction. */
interface Fit {
  share: number; // Of the width of the arm
  turn: number; // From straight across the arm
}
async function fitOf(flat: Flat, body: RoomPhoto | undefined, url: (id: string) => string): Promise<Fit | undefined> {
  if (!body) return undefined;
  const image = new Image();
  image.src = url(body.id);
  await image.decode();
  const small = SMALL / Math.max(body.width, body.height);
  const { limb } = findBody(pixels(image, body.width * small, body.height * small), flat.x * small, flat.y * small);
  if (!limb || (limb.hold ?? 1) < 0.5) return undefined;
  return { share: (flat.width * small) / (limb.right.at - limb.left.at), turn: upright((Math.atan2(limb.across[1], limb.across[0]) * 180) / Math.PI) };
}
const upright = (angle: number) => ((((angle + 90) % 180) + 180) % 180) - 90;

type Mode = "aim" | "held";

/* The design on the skin in the camera, live. The video never leaves the phone. */
export default function Live({ url, photos, body, layers, other, addPhoto, onClose }: {
  url: (id: string) => string;
  photos: RoomPhoto[];
  body?: RoomPhoto;
  layers: Layer[];
  other: string; // Who gets the photo
  addPhoto: AddPhoto;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [tries, setTries] = useState(0);
  const [cameras, setCameras] = useState(0);
  const [problem, setProblem] = useState("");
  const [isReady, setReady] = useState(false);
  const [mode, setMode] = useState<Mode>("aim");
  const [isLooking, setLooking] = useState(false); // The spot is out of sight
  const [shot, setShot] = useState<{ file: File; src: string }>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  // What the camera loop works with. It runs outside of React.
  const now = useRef({
    mode: "aim" as Mode,
    pose: undefined as Pose | undefined, // In pixels of the followed picture
    arm: undefined as Around | undefined,
    grow: 1, // Changes by hand
    turn: 0,
    isMoved: false,
    isStopped: false,
    shown: undefined as { frame: ImageBitmap; pose?: Pose } | undefined, // The newest picture on the screen
    art: undefined as { flat: Flat; ink: LiveInk; fit?: Fit } | undefined,
  }).current;
  const change = (next: Mode) => {
    now.mode = next;
    now.isMoved = next === "held";
    setMode(next);
    setLooking(false);
  };

  useEffect(() => {
    dialog.current?.showModal(); // Escape closes it
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);
  useEffect(() => () => void (shot && URL.revokeObjectURL(shot.src)), [shot]);

  useEffect(() => {
    let isGone = false;
    let stream: MediaStream | undefined;
    const [finder, follower] = [createHelper(), createHelper()];
    const element = video.current!;
    const screen = canvas.current!.getContext("2d")!;
    const small = document.createElement("canvas");
    const smallContext = small.getContext("2d", { willReadFrequently: true })!;
    setProblem("");
    setReady(false);
    change("aim");

    async function open() {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("No camera here");
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (isGone) return close();
      element.srcObject = stream;
      await element.play();
      setCameras((await navigator.mediaDevices.enumerateDevices()).filter(({ kind }) => kind === "videoinput").length);
      if (!now.art) {
        const flat = await flatten(layers, photos, url, body ?? { width: 1000, height: 1000 });
        now.art = { flat, ink: prepare(flat, layers[0]?.strength), fit: await fitOf(flat, body, url).catch(() => undefined) };
      }
    }
    const close = () => stream?.getTracks().forEach((track) => track.stop());

    /* Before it is placed, the tattoo waits in the middle, on the arm there. */
    function aim(width: number, height: number): Pose {
      const { art, arm, grow, turn, pose } = now;
      const isArm = Boolean(arm && arm.hold > 0.4);
      const wide = isArm && art!.fit ? arm!.pose.size * (arm!.right - arm!.left) * art!.fit.share : Math.min(width, height) * 0.36;
      const size = Math.min(Math.max(width, height), wide * grow);
      const across = isArm ? upright(arm!.pose.angle + arm!.turn) : 0;
      const angle = isArm && art!.fit ? across - art!.fit.turn + turn : turn;
      if (!pose || Math.abs(pose.angle - angle) > 60) return { x: width / 2, y: height / 2, size, angle };
      return { x: width / 2, y: height / 2, size: pose.size + (size - pose.size) * 0.3, angle: pose.angle + (angle - pose.angle) * 0.3 };
    }

    async function run() {
      let missed = 0;
      let measured = 0;
      while (!isGone) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (isGone || now.isStopped || element.readyState < 2 || !element.videoWidth || document.hidden) continue;
        const { videoWidth, videoHeight } = element;
        const scale = Math.min(1, LONGEST / Math.max(videoWidth, videoHeight));
        const [width, height] = [Math.round(videoWidth * scale), Math.round(videoHeight * scale)];
        const less = FOLLOWED / Math.max(width, height);
        const [smallWide, smallHigh] = [Math.round(width * less), Math.round(height * less)];
        if (small.width !== smallWide || small.height !== smallHigh) {
          [small.width, small.height] = [smallWide, smallHigh];
          now.pose = now.arm = undefined;
        }
        const frame = await createImageBitmap(element);
        if (isGone) return frame.close();
        smallContext.imageSmoothingQuality = "high";
        smallContext.drawImage(frame, 0, 0, smallWide, smallHigh);
        const look = () => smallContext.getImageData(0, 0, smallWide, smallHigh);

        let isSeen = true;
        if (now.mode === "aim") now.pose = aim(smallWide, smallHigh);
        else if (now.isMoved && now.pose) {
          now.isMoved = false;
          const pose = now.pose;
          const { body: found } = await follower.ask({ what: "start", photo: look(), pose });
          if (found) now.arm = calmer(now.arm, aroundOf(found, pose));
        } else {
          const before = now.pose!;
          const { pose } = await follower.ask({ what: "next", photo: look() });
          if (pose && !now.isMoved && now.pose === before) {
            missed = 0;
            // Takes away the trembling of the camera, but not a real move.
            const far = Math.hypot(pose.x - before.x, pose.y - before.y) + Math.abs(pose.angle - before.angle) * 0.3 + Math.abs(pose.size - before.size);
            const share = Math.min(1, 0.35 + far / 3);
            now.pose = {
              x: before.x + (pose.x - before.x) * share,
              y: before.y + (pose.y - before.y) * share,
              size: before.size + (pose.size - before.size) * share,
              angle: before.angle + (pose.angle - before.angle) * share,
            };
          } else if (!pose) missed += 1;
          isSeen = missed < 4;
          if (missed > LOST_AFTER) {
            missed = 0;
            now.pose = now.arm = undefined;
            change("aim");
            setNote("The spot was out of sight. Point the camera at it again.");
          }
        }
        if (isGone || now.isStopped) {
          frame.close();
          continue;
        }
        setLooking(!isSeen);

        if (!finder.isBusy() && isSeen && now.pose && performance.now() - measured > (now.mode === "aim" ? 120 : 500)) {
          measured = performance.now();
          const pose = now.pose;
          const wanted = now.mode;
          void finder.ask({ what: "body", photo: look(), x: pose.x, y: pose.y }).then(({ body: found }) => {
            if (found && now.mode === wanted && now.pose) now.arm = calmer(now.arm, aroundOf(found, pose));
          });
        }

        const { canvas: page } = screen;
        if (page.width !== width || page.height !== height) [page.width, page.height] = [width, height];
        screen.drawImage(frame, 0, 0, width, height);
        now.shown?.frame.close();
        now.shown = { frame, pose: isSeen ? now.pose : undefined };
        if (now.art && now.pose && isSeen) {
          const { x, y, size, angle } = now.pose;
          drawInk(screen, now.art.ink, { x: x / less, y: y / less, size: size / less, angle }, now.arm, layers[0]?.curve);
          setReady(true);
        }
      }
    }

    open().then(run).catch((error: unknown) => {
      if (isGone) return;
      close();
      setProblem(whyNot(error));
    });
    return () => {
      isGone = true;
      close();
      finder.stop();
      follower.stop();
      now.shown?.frame.close();
      now.shown = undefined;
    };
    // The room is loaded again every few seconds, but the design stays the same.
  }, [facing, tries]);

  /* Two fingers make it bigger and turn it, one moves it once it is placed. */
  const fingers = useRef(new Map<number, { x: number; y: number }>()).current;
  function move(event: PointerEvent) {
    const old = fingers.get(event.pointerId);
    if (!old || !now.pose) return;
    const point = { x: event.clientX, y: event.clientY };
    const second = [...fingers].find(([id]) => id !== event.pointerId)?.[1];
    fingers.set(event.pointerId, point);
    if (second) {
      const [before, after] = [old, point].map((one) => [Math.hypot(one.x - second.x, one.y - second.y), (Math.atan2(one.y - second.y, one.x - second.x) * 180) / Math.PI]) as [[number, number], [number, number]];
      if (before[0] > 10) adjust(after[0] / before[0], upright(after[1] - before[1]));
    } else if (now.mode === "held") {
      const { clientWidth, clientHeight, width, height } = canvas.current!;
      const isCover = getComputedStyle(canvas.current!).objectFit === "cover";
      const shown = (isCover ? Math.max : Math.min)(clientWidth / width, clientHeight / height);
      const less = FOLLOWED / Math.max(width, height);
      now.pose = { ...now.pose, x: now.pose.x + ((point.x - old.x) / shown) * less, y: now.pose.y + ((point.y - old.y) / shown) * less };
      now.isMoved = true;
    }
  }
  function adjust(factor: number, turn: number) {
    now.grow = Math.min(4, Math.max(0.2, now.grow * factor));
    now.turn += turn;
    if (now.mode !== "held" || !now.pose) return;
    now.pose = { ...now.pose, size: Math.min(FOLLOWED * 1.5, Math.max(12, now.pose.size * factor)), angle: now.pose.angle + turn };
    now.isMoved = true;
  }

  /* The photo gets the best ink, the same as in the Design Room. */
  async function take() {
    const { art, shown } = now;
    if (!art || !shown?.pose) return;
    now.isStopped = true;
    const { frame, pose: at } = shown;
    const picture = document.createElement("canvas");
    const scale = Math.min(1, 1400 / Math.max(frame.width, frame.height));
    [picture.width, picture.height] = [Math.round(frame.width * scale), Math.round(frame.height * scale)];
    const context = picture.getContext("2d")!;
    context.imageSmoothingQuality = "high";
    const { width, height } = picture;
    const [less, tall] = [Math.max(width, height) / FOLLOWED, art.ink.tall];
    context.drawImage(frame, 0, 0, width, height);
    const small = SMALL / Math.max(width, height);
    const { limb, skin: body } = findBody(pixels(picture, width * small, height * small), at.x * less * small, at.y * less * small);
    const wide = Math.max(24, Math.round(at.size * less * 1.5));
    const part = paintInk({
      skin: pixels(picture, width, height),
      soft: pixels(picture, width, height, Math.max(4, width / 75)),
      design: settle(crisp(pixels(art.flat.color, wide, wide * tall)), "healed"),
      ...(art.flat.pale && { pale: pixels(art.flat.pale, wide, wide * tall) }),
      limb: limb && {
        ...limb,
        x: limb.x / small,
        y: limb.y / small,
        left: { ...limb.left, at: limb.left.at / small },
        right: { ...limb.right, at: limb.right.at / small },
      },
      body,
      at: { x: (at.x * less) / width, y: (at.y * less) / height, width: (at.size * less) / width, angle: at.angle, curve: layers[0]?.curve, strength: layers[0]?.strength },
    });
    context.drawImage(toCanvas(part), part.left, part.top);
    const blob = await new Promise<Blob | null>((resolve) => picture.toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) return void (now.isStopped = false);
    const file = new File([blob], "tattoo-try-on.jpg", { type: "image/jpeg" });
    setNote("");
    setShot({ file, src: URL.createObjectURL(file) });
  }
  const back = () => {
    setShot(undefined);
    setNote("");
    now.isStopped = false;
  };

  async function send() {
    setBusy(true);
    try {
      await addPhoto(shot!.file, "other");
      setNote(`Sent to the chat with ${other}.`);
    } catch (failure) {
      setNote((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const hint = !isReady ? "Opening the camera…"
    : isLooking ? "Hold still, looking for the spot…"
    : mode === "aim" ? note || "Point the camera at the spot. When it looks right, tap “Put it here”."
    : "Now move your arm or the phone. Drag to move the tattoo, use two fingers to make it bigger or turn it.";
  return (
    <dialog ref={dialog} className="live" aria-label="The tattoo in the camera" onClose={onClose}>
      <video ref={video} playsInline muted aria-hidden="true" />
      <canvas
        ref={canvas}
        role="img"
        aria-label="The camera with the tattoo"
        hidden={Boolean(problem || shot)}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        }}
        onPointerMove={move}
        onPointerUp={(event) => fingers.delete(event.pointerId)}
        onPointerCancel={(event) => fingers.delete(event.pointerId)}
      />
      {shot && <img src={shot.src} alt="You with the tattoo" />}
      <header>
        {cameras > 1 && !shot && !problem && (
          <button type="button" className="round" aria-label="Other camera" title="Other camera" onClick={() => setFacing(facing === "user" ? "environment" : "user")}><SwitchCamera size={21} aria-hidden="true" /></button>
        )}
        <button type="button" className="round" aria-label="Close" title="Close" onClick={() => dialog.current?.close()}><X size={22} aria-hidden="true" /></button>
      </header>
      {problem ? (
        <div className="live-problem">
          <Notice>{problem}</Notice>
          <Button kind="coral" onClick={() => setTries(tries + 1)}>Try again</Button>
        </div>
      ) : shot ? (
        <footer>
          <p role="status">{note || "This is only on your device until you send it."}</p>
          <div className="actions">
            <Button kind="coral" busy={busy} disabled={note.startsWith("Sent")} onClick={() => void send()}><Send size={18} aria-hidden="true" /> Send to the chat</Button>
            <a className="button button--light" href={shot.src} download={shot.file.name}><Download size={18} aria-hidden="true" /> Save</a>
            <Button kind="light" onClick={back}>Back to the camera</Button>
          </div>
        </footer>
      ) : (
        <footer>
          <p role="status">{hint}</p>
          {isReady && (
            <>
              <div className="live-tools" role="group" aria-label="Change the tattoo">
                <button type="button" className="round" aria-label="Smaller" title="Smaller" onClick={() => adjust(1 / 1.12, 0)}><Minus size={20} aria-hidden="true" /></button>
                <button type="button" className="round" aria-label="Bigger" title="Bigger" onClick={() => adjust(1.12, 0)}><Plus size={20} aria-hidden="true" /></button>
                <button type="button" className="round" aria-label="Turn left" title="Turn left" onClick={() => adjust(1, -8)}><RotateCcw size={19} aria-hidden="true" /></button>
                <button type="button" className="round" aria-label="Turn right" title="Turn right" onClick={() => adjust(1, 8)}><RotateCw size={19} aria-hidden="true" /></button>
              </div>
              <div className="actions">
                {mode === "aim"
                  ? <Button kind="coral" onClick={() => { setNote(""); change("held"); }}>Put it here</Button>
                  : <Button kind="light" onClick={() => change("aim")}>Place it again</Button>}
                <Button kind={mode === "aim" ? "light" : "coral"} onClick={() => void take()}><Camera size={18} aria-hidden="true" /> Take a photo</Button>
              </div>
              <small>{mode === "aim" ? "Good light helps. So does a small pen mark on the skin." : "The video stays on your phone. Nobody else sees it."}</small>
            </>
          )}
        </footer>
      )}
    </dialog>
  );
}
