import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, useParams } from "react-router";
import { ArrowLeft, Brush, MessagesSquare } from "lucide-react";

import { api, timeAgo } from "../api.ts";
import { useStudio } from "../Dashboard.tsx";
import { Deposit } from "../room/Deposit.tsx";
import { Talk } from "../room/Talk.tsx";
import { lastWords, type LastPost } from "../room/types.ts";
import { Button, Loading, LoadingRows, Notice, useReveal } from "../ui.tsx";
import { TellThem, useRoom } from "./Room.tsx";

const REFRESH_MS = 5_000;
const PAGE_SIZE = 30;

interface Chat {
  id: string;
  clientName: string;
  idea: string;
  at: string;
  unread: number;
  last: LastPost | null;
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
    document.title = "Inbox | Ink Convention";
  }, []);

  return (
    <div className={`inbox ${id ? "inbox--open" : ""}`}>
      <section className="inbox-list chat-list" ref={scope}>
        <h1>Inbox</h1>
        <Notice>{error}</Notice>
        {!chats && !error && <LoadingRows faces />}
        {chats?.length === 0 && <p className="empty">Your chats with clients appear here after their first request.</p>}
        {chats && <ul>
          {chats.map((chat) => {
            const unread = chat.id === id ? 0 : chat.unread; // An open chat is being read
            return (
              <li key={chat.id} data-reveal>
                <NavLink to={`/inbox/${chat.id}`} className={({ isActive }) => `chat-row ${isActive ? "active" : ""} ${unread ? "is-unread" : ""}`}>
                  <span className="chat-face" aria-hidden="true">{chat.clientName[0]?.toUpperCase()}</span>
                  <span className="chat-lines">
                    <span className="row-top">
                      <strong>{chat.clientName}</strong>
                      <time className="row-meta" dateTime={chat.at}>{timeAgo(chat.at)}</time>
                    </span>
                    <span className="row-top">
                      <span className="row-idea">{lastWords(chat.last, "artist") || `No messages yet. Idea: ${chat.idea}`}</span>
                      {unread > 0 && <span className="unread">{unread}<span className="sr"> new</span></span>}
                    </span>
                  </span>
                </NavLink>
              </li>
            );
          })}
        </ul>}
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
  const back = <Link className="back" to="/inbox" aria-label="All chats"><ArrowLeft size={22} aria-hidden="true" /></Link>;
  if (!room || !("side" in room)) return <>{back}{error ? <Notice>{error}</Notice> : <Loading />}</>;
  return (
    <div className="conversation">
      <header>
        {back}
        <div className="chat-name">
          <h2><Link to={`/enquiries/${id}`} title="See the enquiry">{room.client!.name}</Link></h2>
          <p>{room.idea}</p>
        </div>
        <div className="actions">
          <Link className="button button--dark" to={path}><Brush size={18} aria-hidden="true" /> Design Room</Link>
          <TellThem room={room} id={id} label="WhatsApp" />
        </div>
      </header>
      <Notice>{error}</Notice>
      {room.deposit?.state === "paid" && <Deposit room={room} act={act} enquiryId={id} />}
      <Talk room={room} url={(photo) => `/api${path}/photos/${photo}`} act={act} addPhoto={addPhoto} />
    </div>
  );
}
