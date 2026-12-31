import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";

import { api, ApiError, timeAgo } from "../api.ts";
import { photoUrl } from "../photo.ts";
import { forgetRoom, savedRooms } from "../room/saved.ts";
import { lastWords, type LastPost } from "../room/types.ts";
import { SitePage } from "../cover/Site.tsx";
import { LoadingRows, Notice } from "../ui.tsx";

const REFRESH_MS = 10_000;

interface Summary {
  studioName: string;
  needsDigits?: true;
  profilePhotoId?: string | null;
  idea?: string;
  at?: string;
  unread?: number;
  last?: LastPost | null;
}
type Chat = Summary & { slug: string; token: string };

/* All rooms of one client, with every artist they asked. It only knows the
   rooms this browser remembers, so nobody has to log in. */
export default function MyChats() {
  const [chats, setChats] = useState<Chat[]>();
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    let problem = "";
    const found = await Promise.all(
      savedRooms().map(async (room) => {
        try {
          return { ...room, ...(await api<Summary>(`/room/${room.token}/summary`)) };
        } catch (failure) {
          if (failure instanceof ApiError && [404, 410].includes(failure.status)) forgetRoom(room.token);
          else problem = (failure as Error).message;
          return undefined;
        }
      }),
    );
    setError(problem);
    // With a bad connection, the list that is already there stays.
    setChats((old) =>
      problem && old
        ? old
        : found.filter((chat) => chat !== undefined).sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "")),
    );
  }, []);

  useEffect(() => {
    const run = () => {
      if (document.visibilityState === "visible") void load();
    };
    run();
    const timer = setInterval(run, REFRESH_MS);
    document.addEventListener("visibilitychange", run);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [load]);

  async function forgetAll() {
    if (!window.confirm("Remove your chats from this phone? You can open them again with the links from your artists.")) return;
    const rooms = savedRooms();
    try {
      await Promise.all(rooms.map(({ token }) => api(`/room/${token}/close`, { method: "POST" })));
      for (const { token } of rooms) forgetRoom(token);
      setChats([]);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  const isRepeated = (chat: Chat) => chats!.filter(({ slug }) => slug === chat.slug).length > 1;
  return (
    <SitePage title="My chats" intro="Your chats with tattoo artists, all in one place. No login needed.">
    <div className="my-chats">
      <Notice>{error}</Notice>
      {!chats && <LoadingRows faces />}
      {chats?.length === 0 && !error && (
        <div className="card">
          <h2>No chats here yet</h2>
          <p>After you send a request to a tattoo artist, your chat appears here. Used another phone before? Open the link your artist sent you, and that chat comes back.</p>
        </div>
      )}
      <ul>
        {chats?.map((chat) => (
          <li key={chat.token}>
            <Link to={`/room/${chat.token}`} className={chat.unread ? "is-unread" : ""}>
              <span className="chat-face" aria-hidden="true">
                {chat.profilePhotoId ? <img src={photoUrl(chat.slug, chat.profilePhotoId)} alt="" /> : chat.studioName[0]?.toUpperCase()}
              </span>
              <span className="chat-lines">
                <span className="row-top">
                  <strong>{chat.studioName}</strong>
                  {chat.at && <time className="row-meta" dateTime={chat.at}>{timeAgo(chat.at)}</time>}
                </span>
                {chat.idea && isRepeated(chat) && <span className="row-idea row-meta">{chat.idea}</span>}
                <span className="row-top">
                  <span className="row-idea">
                    {chat.needsDigits ? "Type your 4 digits to open it" : lastWords(chat.last ?? null, "client") || "No messages yet"}
                  </span>
                  {Boolean(chat.unread) && <span className="unread">{chat.unread}<span className="sr"> new</span></span>}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {Boolean(chats?.length) && (
        <footer>
          <small>Artists can’t see your other chats. This list is only in this browser.</small>
          <button type="button" className="link" onClick={() => void forgetAll()}>Remove my chats from this phone</button>
        </footer>
      )}
    </div>
    </SitePage>
  );
}
