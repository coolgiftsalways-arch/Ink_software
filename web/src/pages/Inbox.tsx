import { useCallback, useEffect, useState } from "react";
import { NavLink, useParams } from "react-router";
import { MessagesSquare } from "lucide-react";

import { api, timeAgo } from "../api.ts";
import { useStudio } from "../Dashboard.tsx";
import { lastWords, type LastPost } from "../room/types.ts";
import { Button, LoadingRows, Notice, useReveal } from "../ui.tsx";
import { ArtistRoom } from "./Room.tsx";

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
          <ArtistRoom key={id} inboxId={id} />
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
