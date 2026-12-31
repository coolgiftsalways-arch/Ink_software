import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ChevronRight, Ellipsis, ImagePlus, SendHorizontal, Trash2 } from "lucide-react";

import { PARTS, readWish } from "../../../server/wish.ts";
import { clock, dateTime, indiaDay, longDay, rupees } from "../api.ts";
import { Notice } from "../ui.tsx";
import type { Act, AddPhoto } from "./Compose.tsx";
import { Thumb } from "./Thumb.tsx";
import { type Design, type Post, type RoomData, type RoomPhoto } from "./types.ts";
import { Viewer } from "./Viewer.tsx";

/* The chat next to the design. */
export function Talk({
  room,
  url,
  act,
  addPhoto,
  onDesign,
  isShown,
}: {
  room: RoomData;
  url: (id: string) => string;
  act: Act;
  addPhoto: AddPhoto;
  onDesign: (number: number) => void; // Shows that version large
  isShown: boolean; // Not behind the other tab
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<{ body: RoomPhoto; design?: Design }>();
  const list = useRef<HTMLOListElement>(null);
  const { posts, side } = room;
  const isClosed = room.status === "declined" && side === "client";
  const other = side === "client" ? room.studioName : room.client!.name;
  const versions = posts.filter((post) => post.kind === "design").map((post) => post.number);
  const versionOf = (number: number | null) => `version ${versions.indexOf(number ?? 0) + 1}`;
  const lastMine = posts.findLast((post) => post.author === side)?.number;

  // The list stays at the newest message, also when the keyboard opens or a
  // photo arrives. Somebody who reads older messages isn't moved.
  const isAtEnd = useRef(true);
  const place = useRef(0);
  const [hasNew, setHasNew] = useState(false);
  const toEnd = () => {
    isAtEnd.current = true;
    setHasNew(false);
    list.current?.scrollTo({ top: list.current.scrollHeight });
  };
  useLayoutEffect(() => {
    const box = list.current!;
    const stay = () => box.clientHeight && box.scrollTo({ top: isAtEnd.current ? box.scrollHeight : place.current });
    if (isShown) stay();
    const observer = new ResizeObserver(stay);
    observer.observe(box);
    return () => observer.disconnect();
  }, [isShown]);
  const newest = posts.at(-1);
  const isNewestMine = newest?.author === side;
  useLayoutEffect(() => {
    if (isAtEnd.current || isNewestMine) toEnd();
    else setHasNew(true);
  }, [newest?.number, isNewestMine]);
  function scrolled() {
    const box = list.current!;
    if (!box.clientHeight) return; // Behind the other tab
    // A photo that just got its height also makes a gap. Only moving up leaves the end.
    if (box.scrollHeight - box.scrollTop - box.clientHeight < 60) isAtEnd.current = true;
    else if (box.scrollTop < place.current - 2) isAtEnd.current = false;
    place.current = box.scrollTop;
    if (isAtEnd.current) setHasNew(false);
  }

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await work();
      return true;
    } catch (failure) {
      setError((failure as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || busy) return;
    if (await run(() => act("/messages", "POST", { text }))) setText("");
  }

  /* Next to the time, so that nothing lies on the photo. */
  function menu(post: Post) {
    const photo = post.kind === "photo" && room.photos.find(({ id }) => id === post.photoId);
    if (!photo || (side === "client" && photo.author !== "client")) return null;
    const close = (event: { currentTarget: HTMLElement }) => event.currentTarget.closest("details")!.removeAttribute("open");
    return (
      <details className="talk-menu" onKeyDown={(event) => event.key === "Escape" && close(event)} onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && close(event)}>
        <summary aria-label="More for this photo" title="More"><Ellipsis size={18} aria-hidden="true" /></summary>
        <button
          type="button"
          onClick={(event) => {
            close(event);
            if (window.confirm("Delete this photo for both of you?")) void run(() => act(`/photos/${photo.id}`, "DELETE"));
          }}
        >
          <Trash2 size={17} aria-hidden="true" /> Delete photo
        </button>
      </details>
    );
  }

  function content(post: Post) {
    if (post.kind === "photo") {
      const photo = room.photos.find(({ id }) => id === post.photoId);
      if (!photo) return <em className="gone">Photo deleted</em>;
      return (
        <button type="button" className="talk-photo" aria-label="Open the photo" onClick={() => setOpen({ body: photo })}>
          <img src={url(photo.id)} alt={photo.kind === "body" ? "Where the tattoo goes" : "Photo"} width={photo.width} height={photo.height} />
        </button>
      );
    }
    if (post.kind === "approved") return <strong>I love it! Agreed on {versionOf(post.about)}.</strong>;
    if (post.kind === "deposit") return <strong>Deposit: {rupees(post.amountPaise!)}</strong>;
    if (post.kind === "paid") return <><strong>I’ve paid the deposit.</strong>{post.text && `Reference: ${post.text}`}</>;
    if (post.kind === "received") return <strong>The deposit has arrived. Thank you!</strong>;
    if (post.kind === "missing") return "I can’t find your payment yet. Please check it in your UPI app.";
    if (post.kind === "waived") return "You don’t need to pay a deposit.";
    if (post.kind === "refunded") return <strong>I sent your deposit of {rupees(post.amountPaise!)} back.</strong>;
    if (post.kind === "move") {
      const { day, part, note } = readWish(post.text);
      return <><strong>Can we move my date? {longDay(day)}, {PARTS[part]}</strong>{note}</>;
    }
    if (post.kind === "kept") return "That day doesn’t work for me, so your booked date stays.";
    if (post.kind === "moved") return <strong>Your new date: {longDay(indiaDay(post.text))}, {clock(post.text)}</strong>;
    if (post.kind === "cancelled") return <><strong>I have to cancel my booking.</strong>{post.text}</>;
    const picture = post.design;
    const body = room.photos.find(({ id }) => id === picture?.bodyId);
    if (post.kind !== "design" && post.kind !== "change") return post.text;
    const isDesign = post.kind === "design";
    const title = isDesign ? `Design, ${versionOf(post.number)}` : `Please change ${versionOf(post.about)}`;
    if (!picture) return <><strong>{title}</strong>{post.text}</>;
    return (
      <>
        <div className="talk-card">
          <Thumb room={room} url={url} design={picture} size={68} />
          <span className="talk-card-words">
            <strong>{title}</strong>
            <small>{isDesign ? [picture.size, picture.pricePaise && rupees(picture.pricePaise)].filter(Boolean).join(", ") || "Tap to see it" : "Moved on the skin"}</small>
          </span>
          <ChevronRight size={20} aria-hidden="true" />
          {(isDesign || body) && (
            <button type="button" aria-label={`Open ${title}`} onClick={() => (isDesign ? onDesign(post.number) : setOpen({ body: body!, design: picture }))} />
          )}
        </div>
        {post.text}
      </>
    );
  }

  return (
    <section className="talk" aria-label="Chat">
      <ol ref={list} tabIndex={0} aria-label="Messages" onScroll={scrolled} onLoadCapture={() => isAtEnd.current && toEnd()}>
        <li className="talk-start">
          Your private room. Only {side === "client" ? `you and ${room.studioName}` : `you and ${other}`} can see it.
          {side === "client" && " To come back later, tap “Save link” and send it to yourself on WhatsApp."}
        </li>
        {posts.map((post) => (
          <li key={post.number} className={post.author === side ? "mine" : ""}>
            <div className={post.kind === "approved" || post.kind === "received" ? "yes" : ""}>{content(post)}</div>
            <small>
              <span className="sr">{post.author === side ? "You" : other}, </span>
              {dateTime(post.createdAt)}
              {post.number === lastMine && room.seen >= post.number && ", seen"}
              {menu(post)}
            </small>
          </li>
        ))}
      </ol>
      {hasNew && <button type="button" className="talk-new" onClick={toEnd}><ArrowDown size={17} aria-hidden="true" /> New message</button>}
      {open && <Viewer url={url} photos={room.photos} {...open} onClose={() => setOpen(undefined)} />}
      <Notice>{error}</Notice>
      {isClosed ? (
        <p className="talk-closed">This request is closed.</p>
      ) : (
        <form onSubmit={send}>
          <label className="round" title="Add a photo">
            <ImagePlus size={21} aria-hidden="true" />
            <span className="sr">Add a photo</span>
            <input
              type="file"
              accept="image/*"
              className="sr"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void run(() => addPhoto(file, "other"));
              }}
            />
          </label>
          <input className="input" aria-label="Message" placeholder={`Message ${other}`} enterKeyHint="send" autoComplete="off" maxLength={1500} value={text} onChange={(event) => setText(event.target.value)} />
          <button className="round talk-send" aria-label="Send" onPointerDown={(event) => event.preventDefault()} onMouseDown={(event) => event.preventDefault()} /* The keyboard stays open */ disabled={busy || !text.trim()}>
            <SendHorizontal size={20} aria-hidden="true" />
          </button>
        </form>
      )}
    </section>
  );
}
