import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { ArrowLeft, Brush, MessageCircle } from "lucide-react";

import { api, clock, indiaDay, longDay, rupees, type Enquiry } from "../api.ts";
import { PhotoError, prepareRoomPhoto } from "../photo.ts";
import { Booking } from "../room/Booking.tsx";
import { Compose, type Act, type AddPhoto } from "../room/Compose.tsx";
import { Deposit } from "../room/Deposit.tsx";
import { Forms } from "../room/Forms.tsx";
import { QuoteLines } from "../room/QuoteCard.tsx";
import { saveRoom } from "../room/saved.ts";
import { Stage } from "../room/Stage.tsx";
import { Talk } from "../room/Talk.tsx";
import { Thumb } from "../room/Thumb.tsx";
import { currentDesign, type RoomData } from "../room/types.ts";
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

type Tab = "chat" | "design";

/* The height above the keyboard. An iPhone lays the keyboard over the page. */
function useScreen(element: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return undefined;
    const fit = () => {
      if (view.scale > 1.05) return; // Somebody zooms in
      element.current?.style.setProperty("--high", `${view.height}px`);
      element.current?.style.setProperty("--down", `${view.offsetTop}px`);
    };
    fit();
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => {
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
    };
  }, [element]);
}

/* What waits for this side in the design, in a few words. */
function designNews(room: RoomData) {
  const isArtist = room.side === "artist";
  const now = currentDesign(room.posts);
  const { deposit } = room;
  if (isArtist && room.booking?.wish) return "Asks for a new date";
  if (deposit?.state === "paid") return isArtist ? "Paid the deposit. Did it arrive?" : `${room.studioName} checks your deposit`;
  if (!isArtist && deposit?.state === "asked") return `Deposit to pay: ${rupees(deposit.amountPaise)}`;
  if (!isArtist && room.consentForm && room.status === "booked") return "Sign the consent form";
  if (!isArtist && room.canReview) return "How was it? Write a review";
  if (!isArtist && room.booking && now?.state !== "waiting") return `Booked: ${longDay(indiaDay(room.booking.startsAt))}, ${clock(room.booking.startsAt)}`;
  if (now) return { waiting: isArtist ? "Waiting for the client" : "Do you like it?", change: isArtist ? "The client asks for a change" : "Change asked", approved: "Agreed" }[now.state];
  const hasBody = room.photos.some(({ kind }) => kind === "body");
  if (isArtist) return hasBody ? "Their photo is here" : "Nothing sent yet";
  return hasBody ? "Your photo is in" : "Add a photo of the spot";
}

/* Something the client has to do there, so their link opens on the design. */
function needsClient(room: RoomData) {
  const now = currentDesign(room.posts);
  return (
    room.deposit?.state === "asked" ||
    (room.consentForm !== null && room.status === "booked") ||
    room.canReview ||
    (now ? now.state === "waiting" : !room.photos.some(({ kind }) => kind === "body"))
  );
}

/* A design and the chat about it. A phone shows one of the two, the whole screen
   for it. On a wide page they stand next to each other. */
function RoomView({
  room, path, act, addPhoto, enquiryId, first, bar, notice, isNarrow = false,
}: {
  room: RoomData;
  path: string;
  act: Act;
  addPhoto: AddPhoto;
  enquiryId?: string;
  first: Tab;
  bar: ReactNode;
  notice?: ReactNode;
  isNarrow?: boolean; // Beside the list of the inbox
}) {
  // In the address, so that the back button of a phone closes the editor.
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const isOpenedHere = useRef(false);
  const page = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useScreen(page);
  const isComposing = room.side === "artist" && params.has("design");
  const [start] = useState(first); // What it opened on. News must not switch it
  const wanted = params.get("tab");
  const tab: Tab = isComposing ? "design" : wanted === "chat" || wanted === "design" ? wanted : start;
  const setTab = (next: Tab) => setParams({ tab: next }, { replace: true });
  const [shown, setShown] = useState<number>(); // An older version
  const url = (id: string) => `/api${path}/photos/${id}`;
  const toTop = () => panel.current?.scrollIntoView({ block: "nearest" });
  const compose = (on: boolean) => {
    if (on) setParams({ tab: "design", design: "1" });
    else if (isOpenedHere.current) navigate(-1);
    else setParams({ tab: "design" }, { replace: true });
    isOpenedHere.current = on;
    setShown(undefined);
    panel.current?.scrollTo({ top: 0 });
    toTop();
  };

  // Messages that came while the design was on the screen. A design is on it already.
  const newest = room.posts.at(-1)?.number ?? 0;
  const [read, setRead] = useState(room.read);
  useEffect(() => {
    if (tab === "chat") setRead(newest);
  }, [tab, newest]);
  const unread = tab === "chat" ? 0 : room.posts.filter((post) => post.number > read && post.author !== room.side && post.kind !== "design").length;

  const now = currentDesign(room.posts);
  const openDesign = (number?: number) => {
    setShown(number === now?.post.number ? undefined : number);
    setTab("design");
    panel.current?.scrollTo({ top: 0 });
    toTop();
  };
  // What waits for an answer comes first. The offer to ask for one can wait.
  const isOnlyAsking = room.side === "artist" && (!room.deposit || ["waived", "refunded"].includes(room.deposit.state));
  const deposit = <Deposit room={room} act={act} enquiryId={enquiryId} />;
  return (
    <div className={`room-app ${isNarrow ? "room-app--narrow" : ""}`} data-tab={tab} ref={page}>
      <header className="room-bar">{bar}</header>
      <div className="room-tabs" role="group" aria-label="Show">
        <button type="button" aria-pressed={tab === "chat"} onClick={() => setTab("chat")}>
          <MessageCircle size={18} aria-hidden="true" /> Chat
          {unread > 0 && <span className="unread">{unread}<span className="sr"> new</span></span>}
        </button>
        <button type="button" aria-pressed={tab === "design"} onClick={() => setTab("design")}><Brush size={18} aria-hidden="true" /> Design</button>
      </div>
      {notice}
      <div className="room">
        <div className="room-design" ref={panel}>
          {!isComposing && <div className="room-forms"><Booking room={room} act={act} enquiryId={enquiryId} /><Forms room={room} act={act} /></div>}
          <div className="card room-stage">
            {!isComposing && room.quote && (
              <details className="room-quote" open={room.side === "client" && room.status === "quoted"}>
                <summary>{room.side === "client" ? "Your price" : "Your quote"}: <strong>{rupees(room.quote.amountPaise)}</strong></summary>
                <QuoteLines {...room.quote} />
              </details>
            )}
            {!isComposing && !isOnlyAsking && deposit}
            {isComposing
              ? <Compose room={room} url={url} act={act} addPhoto={addPhoto} onDone={() => compose(false)} />
              : <Stage key={shown ?? "newest"} room={room} url={url} act={act} addPhoto={addPhoto} onCompose={() => compose(true)} shown={shown} onNewest={() => openDesign()} />}
            {!isComposing && isOnlyAsking && deposit}
          </div>
        </div>
        <div className="room-chat">
          <button type="button" className="room-strip" onClick={() => openDesign()}>
            {now ? <Thumb room={room} url={url} design={now.design} size={44} /> : <i><Brush size={19} aria-hidden="true" /></i>}
            <span className="strip-words"><strong>{now ? `Version ${now.version}` : "Design"}</strong><small>{designNews(room)}</small></span>
            <b>Open</b>
          </button>
          <Talk room={room} url={url} act={act} addPhoto={addPhoto} onDesign={openDesign} isShown={tab === "chat"} />
        </div>
      </div>
    </div>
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

/* The artist's side. The inbox opens it on the chat, an enquiry on the design. */
export function ArtistRoom({ inboxId }: { inboxId?: string }) {
  const params = useParams();
  const id = inboxId ?? params.id!;
  const path = `/rooms/${id}`;
  const { room, error, act, addPhoto } = useRoom(path);

  const back = inboxId
    ? <Link className="back" to="/inbox" aria-label="All chats"><ArrowLeft size={22} aria-hidden="true" /></Link>
    : <Link className="back" to={`/enquiries/${id}`} aria-label="Back to the enquiry"><ArrowLeft size={22} aria-hidden="true" /></Link>;
  if (!room || !("side" in room)) {
    return (
      <div className={`room-app ${inboxId ? "room-app--narrow" : ""}`}>
        <header className="room-bar">{back}</header>
        {error ? <div className="room-notice"><Notice>{error}</Notice></div> : <Loading />}
      </div>
    );
  }
  const { name, isLockedOut } = room.client!;
  return (
    <RoomView
      room={room}
      path={path}
      act={act}
      addPhoto={addPhoto}
      enquiryId={id}
      first={inboxId ? "chat" : "design"}
      isNarrow={Boolean(inboxId)}
      bar={
        <>
          {back}
          <div className="room-name">
            <h1><Link to={`/enquiries/${id}`} title="See the enquiry">{name}</Link></h1>
            <p>{room.idea}</p>
          </div>
          <div className="actions">
            {inboxId && <Link className="button button--dark wide-only" to={path}><Brush size={18} aria-hidden="true" /> Design Room</Link>}
            <TellThem room={room} id={id} label="Tell them on WhatsApp" />
          </div>
        </>
      }
      notice={(error || isLockedOut) && (
        <div className="room-notice">
          <Notice>{error}</Notice>
          {isLockedOut && (
            <div className="tip room-locked">
              The room is locked: somebody typed the 4 digits wrong 5 times. Ask the client if it was them.
              <Button kind="light" onClick={() => void act("/unlock", "POST")}>Unlock</Button>
            </div>
          )}
        </div>
      )}
    />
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
      <RoomView
        room={room}
        path={path}
        act={act}
        addPhoto={addPhoto}
        first={needsClient(room) ? "design" : "chat"}
        bar={
          <>
            <Link className="back" to="/my-chats" aria-label="My chats"><ArrowLeft size={22} aria-hidden="true" /></Link>
            <div className="room-name">
              <h1><Link to={`/book/${room.slug}`}>{room.studioName}</Link></h1>
              <p>Your Design Room</p>
            </div>
            <div className="actions room-link-save">
              <WhatsApp kind="light" phone="" text={`My Design Room with ${room.studioName}: ${window.location.href}`} label="Save link" />
            </div>
          </>
        }
        notice={error && <div className="room-notice"><Notice>{error}</Notice></div>}
      />
    </main>
  );
}
