/* Remembers the client's newest room in this browser, so the artist's page
   can lead back to it. The link alone doesn't open the room. */
const key = (slug: string) => `ink:room:${slug}`;

export function savedRoom(slug: string): string {
  try {
    return localStorage.getItem(key(slug)) ?? "";
  } catch {
    return ""; // Some browsers don't allow saving.
  }
}

export function saveRoom(slug: string, token: string) {
  try {
    localStorage.setItem(key(slug), token);
  } catch {
    // The link itself still works.
  }
}
