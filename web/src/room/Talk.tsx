import { useEffect, useRef, useState, type FormEvent } from "react";
import { Ellipsis, ImagePlus, SendHorizontal, Trash2 } from "lucide-react";

import { dateTime, rupees } from "../api.ts";
import { Notice } from "../ui.tsx";
import type { Act, AddPhoto } from "./Compose.tsx";
import { OnSkin } from "./OnSkin.tsx";
import { layersOf, type Design, type Post, type RoomData, type RoomPhoto } from "./types.ts";
import { Viewer } from "./Viewer.tsx";

/* The chat next to the design. */
export function Talk({
  room,
  url,
  act,
  addPhoto,
}: {
  room: RoomData;
  url: (id: string) => string;
  act: Act;
  addPhoto: AddPhoto;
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

  // New messages come into view inside the list, never by moving the page.
  useEffect(() => {
    const box = list.current;
    box?.scrollTo({ top: box.scrollHeight });
  }, [posts.length]);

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
    const picture = post.design;
    const body = room.photos.find(({ id }) => id === picture?.bodyId);
    return (
      <>
        {post.kind === "design" && (
          <strong>
            Design, {versionOf(post.number)}
            {picture?.pricePaise ? `, ${rupees(picture.pricePaise)}` : ""}
          </strong>
        )}
        {post.kind === "change" && <strong>Please change {versionOf(post.about)}</strong>}
        {picture && (
          <div className="talk-design">
            <OnSkin url={url} photos={room.photos} body={body} layers={layersOf(picture)} />
            {body && <button type="button" aria-label="Open the design" title="Open the design" onClick={() => setOpen({ body, design: picture })} />}
          </div>
        )}
        {post.text}
      </>
    );
  }

  return (
    <section className="talk" aria-label="Chat">
      <ol ref={list} tabIndex={0} aria-label="Messages">
        <li className="talk-start">
          Your private room. Only {side === "client" ? `you and ${room.studioName}` : `you and ${other}`} can see it.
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
          <input className="input" aria-label="Message" placeholder={`Message ${other}`} maxLength={1500} value={text} onChange={(event) => setText(event.target.value)} />
          <button className="round talk-send" aria-label="Send" disabled={busy || !text.trim()}>
            <SendHorizontal size={20} aria-hidden="true" />
          </button>
        </form>
      )}
    </section>
  );
}
