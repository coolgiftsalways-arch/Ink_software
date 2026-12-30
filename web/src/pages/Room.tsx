import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { ArrowLeft } from "lucide-react";

import { api, rupees, type Enquiry } from "../api.ts";
import { PhotoError, prepareRoomPhoto } from "../photo.ts";
import { Compose, type Act, type AddPhoto } from "../room/Compose.tsx";
import { Deposit } from "../room/Deposit.tsx";
import { Forms } from "../room/Forms.tsx";
import { saveRoom } from "../room/saved.ts";
import { Stage } from "../room/Stage.tsx";
import { Talk } from "../room/Talk.tsx";
import type { RoomData } from "../room/types.ts";
import { Button, Field, Loading, Logo, Notice } from "../ui.tsx";
import { WhatsApp } from "./Quote.tsx";

const REFRESH_MS = 4_000;

type Locked = { needsDigits: true; studioName: string };

/* Keeps the room up to date while it is on the screen. */
export function useRoom(path: string) {
  const [room, setRoom] = useState<RoomData | Locked>();
  const [error, setError] = useState("");
  const version = useRef("");
  const changes = useRef(0); // An answer from before a change is too old

  const show = useCallback((fresh: RoomData | Locked) => {
    version.current = "version" in fresh ? fresh.version : "";
    setRoom(fresh);
  }, []);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const before = changes.current;
      try {
        const fresh = await api<RoomData | Locked>(`${path}?version=${version.current}`, { signal });
        setError("");
        const isSame = "version" in fresh && fresh.version === version.current;
        if (!isSame && before === changes.current) show(fresh);
      } catch (failure) {
        if ((failure as Error).name !== "AbortError") setError((failure as Error).message);
      }
    },
    [path, show],
  );

  useEffect(() => {
    const controller = new AbortController();
    version.current = "";
    setRoom(undefined);
    const run = () => {
      if (document.visibilityState === "visible") void load(controller.signal);
    };
    run();
    const timer = setInterval(run, REFRESH_MS);
    document.addEventListener("visibilitychange", run);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [load]);

  const act: Act = useCallback(
    async (action, method, body) => {
      changes.current += 1;
      const fresh = await api<RoomData>(`${path}${action}`, { method, body });
      changes.current += 1;
      show(fresh);
      return fresh;
    },
    [path, show],
  );
  const addPhoto: AddPhoto = useCallback(
    async (file, kind) => {
      const { onPaper, ...photo } = await prepareRoomPhoto(file, kind === "design").catch((failure) => {
        throw failure instanceof PhotoError ? new Error(`This photo ${failure.message}`) : failure;
      });
      const { added } = await act("/photos", "POST", { ...photo, kind });
      return { id: added!, onPaper };
    },
    [act],
  );
  return { room, error, load, act, addPhoto };
}

function RoomView({ room, path, act, addPhoto, enquiryId }: { room: RoomData; path: string; act: Act; addPhoto: AddPhoto; enquiryId?: string }) {
  // In the address, so that the back button of a phone closes the editor.
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const isOpenedHere = useRef(false);
  const isComposing = room.side === "artist" && params.has("design");
  const top = useRef<HTMLDivElement>(null);
  const url = (id: string) => `/api${path}/photos/${id}`;
  const compose = (on: boolean) => {
    if (on) setParams({ design: "1" });
    else if (isOpenedHere.current) navigate(-1);
    else setParams({}, { replace: true });
    isOpenedHere.current = on;
    top.current?.scrollIntoView({ block: "start" });
  };
  // What waits for an answer comes first. The offer to ask for one can wait.
  const isOnlyAsking = room.side === "artist" && (!room.deposit || room.deposit.state === "waived");
  const deposit = <Deposit room={room} act={act} enquiryId={enquiryId} />;
  return (
    <>
    {!isComposing && <div className="room-forms"><Forms room={room} act={act} /></div>}
    <div className="room" ref={top}>
      <div className="card room-stage">
        {!isComposing && !isOnlyAsking && deposit}
        {isComposing
          ? <Compose room={room} url={url} act={act} addPhoto={addPhoto} onDone={() => compose(false)} />
          : <Stage room={room} url={url} act={act} addPhoto={addPhoto} onCompose={() => compose(true)} />}
        {!isComposing && isOnlyAsking && deposit}
      </div>
      <Talk room={room} url={url} act={act} addPhoto={addPhoto} />
    </div>
    </>
  );
}

/* Opens WhatsApp with the client's private link in the message. */
export function TellThem({ room, id, label }: { room: RoomData; id: string; label: string }) {
  const [link, setLink] = useState("");
  useEffect(() => {
    api<{ enquiry: Enquiry }>(`/enquiries/${id}`)
      .then(({ enquiry }) => setLink(`${window.location.origin}/room/${enquiry.room}`))
      .catch(() => {}); // The room itself shows what is wrong.
  }, [id]);
  if (!link) return null;
  const { name, phone } = room.client!;
  const newest = room.posts.findLast((post) => post.author === "artist")?.kind;
  const news = room.deposit?.state === "asked"
    ? `To keep your date, please pay the deposit of ${rupees(room.deposit.amountPaise)}. You can do it here`
    : room.posts.some((post) => post.kind === "design")
    ? "There’s something new about your design. Have a look and tell me what you think"
    : newest === "text"
      ? "I sent you a message about your tattoo. Read it and answer here"
      : "This is our private Design Room. Add a photo of the spot, and I’ll show you the design on your own skin";
  return (
    <WhatsApp kind="light" phone={phone} text={`Hi ${name.split(/\s+/)[0]}, this is ${room.studioName}. ${news}: ${link}`} label={label} />
  );
}

/* The artist's side, inside the dashboard. */
export function ArtistRoom() {
  const { id } = useParams();
  const path = `/rooms/${id}`;
  const { room, error, act, addPhoto } = useRoom(path);

  const back = <Link className="back back--room" to={`/enquiries/${id}`}><ArrowLeft size={18} aria-hidden="true" /> Back to the enquiry</Link>;
  if (!room || !("side" in room)) return <>{back}{error ? <Notice>{error}</Notice> : <Loading />}</>;
  const { name, isLockedOut } = room.client!;
  return (
    <>
      {back}
      <header className="room-head">
        <div>
          <h1>Design Room</h1>
          <p>{name}: {room.idea}</p>
        </div>
        <TellThem room={room} id={id!} label="Tell them on WhatsApp" />
      </header>
      <Notice>{error}</Notice>
      {isLockedOut && (
        <div className="tip room-locked">
          The room is locked: somebody typed the 4 digits wrong 5 times. Ask the client if it was them.
          <Button kind="light" onClick={() => void act("/unlock", "POST")}>Unlock</Button>
        </div>
      )}
      <RoomView room={room} path={path} act={act} addPhoto={addPhoto} enquiryId={id} />
    </>
  );
}

/* The client's side, behind the private link. */
export function ClientRoom() {
  const { token = "" } = useParams();
  const path = `/room/${token}`;
  const { room, error, load, act, addPhoto } = useRoom(path);
  const [digits, setDigits] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const name = room?.studioName;
  useEffect(() => {
    document.title = name ? `Design Room | ${name}` : "Design Room";
  }, [name]);
  const slug = room && "side" in room ? room.slug : "";
  useEffect(() => {
    if (slug) saveRoom(slug, token);
  }, [slug, token]);

  async function open(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      await api(`${path}/open`, { method: "POST", body: { digits } });
      await load();
    } catch (failure) {
      setProblem((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!room) {
    return error ? <div className="message"><Notice>{error}</Notice><Button onClick={() => void load()}>Try again</Button></div> : <Loading />;
  }
  if ("needsDigits" in room) {
    return (
      <main className="room-door">
        <Logo />
        <form className="card form" onSubmit={open}>
          <h1>Your Design Room</h1>
          <p>{room.studioName} is waiting inside. To keep your photos private, type the last 4 digits of your WhatsApp number.</p>
          <Field label="Last 4 digits" inputMode="numeric" autoComplete="off" pattern="\d{4}" maxLength={4} value={digits} onChange={(event) => setDigits(event.target.value.replace(/\D/g, ""))} required autoFocus />
          <Notice>{problem}</Notice>
          <Button type="submit" kind="coral" busy={busy}>Open my room</Button>
        </form>
      </main>
    );
  }
  return (
    <main className="room-page">
      <Link className="back back--room" to="/my-chats"><ArrowLeft size={18} aria-hidden="true" /> My chats</Link>
      <header className="room-head">
        <div>
          <h1>Design Room</h1>
          <p>You and <Link to={`/book/${room.slug}`}>{room.studioName}</Link></p>
        </div>
        <WhatsApp
          kind="light"
          phone=""
          text={`My Design Room with ${room.studioName}: ${window.location.href}`}
          label="Save the link on WhatsApp"
        />
      </header>
      <p className="room-save">To come back later, save the link in a chat with yourself, or open the page of {room.studioName} again in this browser.</p>
      <Notice>{error}</Notice>
      <RoomView room={room} path={path} act={act} addPhoto={addPhoto} />
    </main>
  );
}
