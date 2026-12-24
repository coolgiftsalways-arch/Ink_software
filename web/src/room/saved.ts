/* Remembers the client's rooms in this browser, so they need no login and no
   links. A link alone doesn't open a room: the server also checks a cookie. */
export interface SavedRoom {
  slug: string;
  token: string; // The end of the private link
}

const KEY = "ink:rooms";
const MAX_ROOMS = 30;

export function savedRooms(): SavedRoom[] {
  try {
    const rooms: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(rooms) ? rooms.filter((room) => room?.slug && room?.token) : [];
  } catch {
    return []; // Some browsers don't allow saving.
  }
}

function write(rooms: SavedRoom[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(rooms.slice(0, MAX_ROOMS)));
  } catch {
    // The links themselves still work.
  }
}

/* The newest room with one artist. */
export const savedRoom = (slug: string) => savedRooms().find((room) => room.slug === slug)?.token ?? "";

export function saveRoom(slug: string, token: string) {
  const rooms = savedRooms();
  if (!rooms.some((room) => room.token === token)) write([{ slug, token }, ...rooms]);
}

export const forgetRoom = (token: string) => write(savedRooms().filter((room) => room.token !== token));
