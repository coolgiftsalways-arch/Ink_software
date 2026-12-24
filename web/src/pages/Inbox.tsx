import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, useParams } from "react-router";
import { ArrowLeft, Brush, MessagesSquare } from "lucide-react";

import { api, timeAgo } from "../api.ts";
import { useStudio } from "../App.tsx";
import { Talk } from "../room/Talk.tsx";
import type { Post, Side } from "../room/types.ts";
import { Button, Loading, Notice, useReveal } from "../ui.tsx";
import { TellThem, useRoom } from "./Room.tsx";

const REFRESH_MS = 5_000;
const PAGE_SIZE = 30;

interface Chat {
  id: string;
  clientName: string;
  idea: string;
  at: string;
  unread: number;
  last: { author: Side; kind: Post["kind"]; text: string } | null;
}

function preview({ last, idea }: Chat) {
  if (!last) return `No messages yet. Idea: ${idea}`;
  const words = {
    text: last.text,
    photo: "Photo",
    design: last.text ? `Design: ${last.text}` : "Design",
    approved: "Approved the design",
    change: last.text ? `Please change: ${last.text}` : "Moved the design",
  }[last.kind];
  return last.author === "artist" ? `You: ${words}` : words;
}

/* Every chat with a client, the newest message first. */
export default function Inbox() {
  const { id } = useParams();
  const { setUnread } = useStudio();
  const [chats, setChats] = useState<Chat[]>();
  const [hasMore, setHasMore] = useState(false);
  const [amount, setAmount] = useState(PAGE_SIZE);
  const [error, setError] = useState("");
  const scope = useReveal<HTMLElement>(Boolean(chats));

  const load = useCallback(
    async (signal: AbortSignal) => {
      try {
        const data = await api<{ chats: Chat[]; hasMore: boolean; unread: number }>(`/chats?amount=${amount}`, { signal });
        setError("");
        setChats(data.chats);
        setHasMore(data.hasMore);
        setUnread(data.unread);
      } catch (failure) {
        if ((failure as Error).name !== "AbortError") setError((failure as Error).message);
      }
    },
    [amount, setUnread],
  );
  useEffect(() => {
    const controller = new AbortController();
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
  useEffect(() => {
    document.title = "Inbox | Ink Studio";
  }, []);

  return (
    <div className={`inbox ${id ? "inbox--open" : ""}`}>
      <section className="inbox-list" ref={scope}>
        <h1>Inbox</h1>
        <Notice>{error}</Notice>
        {!chats && !error && <Loading />}
        {chats?.length === 0 && <p className="empty">Your chats with clients appear here after their first request.</p>}
        <ul>
          {chats?.map((chat) => {
            const unread = chat.id === id ? 0 : chat.unread; // An open chat is being read
            return (
              <li key={chat.id} data-reveal>
                <NavLink to={`/inbox/${chat.id}`} className={({ isActive }) => `${isActive ? "active" : ""} ${unread ? "is-unread" : ""}`}>
                  <span className="row-top">
                    <strong>{chat.clientName}</strong>
                    <time className="row-meta" dateTime={chat.at}>{timeAgo(chat.at)}</time>
                  </span>
                  <span className="row-top">
                    <span className="row-idea">{preview(chat)}</span>
                    {unread > 0 && <span className="unread">{unread}<span className="sr"> new</span></span>}
                  </span>
                </NavLink>
              </li>
            );
          })}
        </ul>
        {hasMore && <Button kind="light" onClick={() => setAmount(amount + PAGE_SIZE)}>Show more</Button>}
      </section>
      <section className="inbox-panel" aria-label="Chat">
        {id ? (
          <Conversation key={id} id={id} />
        ) : (
          <div className="pick">
            <MessagesSquare size={30} aria-hidden="true" />
            <p>Choose a chat.</p>
          </div>
        )}
      </section>
    </div>
  );
}

function Conversation({ id }: { id: string }) {
  const path = `/rooms/${id}`;
  const { room, error, act, addPhoto } = useRoom(path);
  const back = <Link className="back" to="/inbox"><ArrowLeft size={18} aria-hidden="true" /> All chats</Link>;
  if (!room || !("side" in room)) return <>{back}{error ? <Notice>{error}</Notice> : <Loading />}</>;
  return (
    <div className="conversation">
      {back}
      <header>
        <div>
          <h2><Link to={`/enquiries/${id}`} title="See the enquiry">{room.client!.name}</Link></h2>
          <p>{room.idea}</p>
        </div>
        <div className="actions">
          <Link className="button button--dark" to={path}><Brush size={18} aria-hidden="true" /> Design Room</Link>
          <TellThem room={room} id={id} label="WhatsApp" />
        </div>
      </header>
      <Notice>{error}</Notice>
      <Talk room={room} url={(photo) => `/api${path}/photos/${photo}`} act={act} addPhoto={addPhoto} />
    </div>
  );
}
