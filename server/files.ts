/*
  Photos in the host's own storage instead of the database.

  A new photo is first saved in the database, as before. A few minutes later
  it moves into PHOTO_FOLDER, is read back to be sure, and only then leaves
  the database. Private photos are only sent out by the routes that check who
  is asking, so the folder must never be a public one.

  Some hosts empty the whole app folder with each update. So nothing moves
  until the folder has proven that it is still there after an update.
*/
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, eq, sql } from "drizzle-orm";

import { photoFiles, roomPhotos, studios } from "../database/schema.ts";
import { isReady, withStudio, type Database } from "./db.ts";
import { HttpError } from "./http.ts";

const EVERY_MS = 3 * 60_000;
const EMPTY = Buffer.alloc(0);

/* The ids come from the database or were checked to be a uuid. */
export const workFile = (studioId: string, photoId: string, size: "small" | "large") =>
  path.join(studioId, "work", `${photoId}-${size}.jpg`);
export const roomFolder = (studioId: string, enquiryId: string) => path.join(studioId, "rooms", enquiryId);
export const roomFile = (studioId: string, enquiryId: string, photoId: string) =>
  path.join(roomFolder(studioId, enquiryId), `${photoId}.jpg`);

export type StorageState = "off" | "wrong_folder" | "waiting" | "on";

export function createFiles(db: Database, folder: string) {
  const root = folder && path.resolve(folder);
  const route = root ? path.relative(process.cwd(), root) : "";
  const inside = root && !route.startsWith("..") && !path.isAbsolute(route);
  const marker = path.join(root, ".ink-studio.json");
  let state: StorageState = !root ? "off" : inside || !path.isAbsolute(folder) ? "wrong_folder" : "waiting";
  let running = false;

  /* Is the folder still the one from before the last update? */
  async function prove(build: string) {
    if (state !== "waiting") return;
    await fs.mkdir(root, { recursive: true, mode: 0o700 });
    const known = await fs.readFile(marker, "utf8").then(JSON.parse, () => null);
    if (known && (known.isProven || known.build !== build)) {
      state = "on";
      if (!known.isProven) await fs.writeFile(marker, JSON.stringify({ ...known, isProven: true }));
    } else if (!known) {
      await fs.writeFile(marker, JSON.stringify({ build, isProven: false }));
    }
  }

  async function save(name: string, data: Buffer) {
    const file = path.join(root, name);
    await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    await fs.writeFile(`${file}.new`, data, { mode: 0o600, flush: true });
    await fs.rename(`${file}.new`, file);
    if (!(await fs.readFile(file)).equals(data)) throw new Error("A photo was not saved correctly.");
  }

  const remove = async (name: string) => {
    if (root) await fs.rm(path.join(root, name), { recursive: true, force: true }).catch((error) => console.error("Photos:", error.message));
  };

  /* Moves everything that is still in the database. One photo at a time. */
  async function move() {
    if (state !== "on" || running || !(await isReady(db))) return 0;
    running = true;
    let moved = 0;
    try {
      const has = (data: typeof photoFiles.data | typeof roomPhotos.data) => sql`octet_length(${data}) > 0`;
      for (const { id: studioId } of await db.select({ id: studios.id }).from(studios)) {
        for (;;) {
          const [photo] = await withStudio(db, studioId, (tx) =>
            tx.select().from(photoFiles).where(and(eq(photoFiles.studioId, studioId), has(photoFiles.data))).limit(1),
          );
          if (!photo) break;
          const name = workFile(studioId, photo.photoId, photo.size);
          await save(name, Buffer.from(photo.data));
          const left = await withStudio(db, studioId, (tx) =>
            tx
              .update(photoFiles)
              .set({ data: EMPTY })
              .where(and(eq(photoFiles.studioId, studioId), eq(photoFiles.photoId, photo.photoId), eq(photoFiles.size, photo.size)))
              .returning({ size: photoFiles.size }),
          );
          if (!left.length) await remove(name); // Deleted in the meantime
          moved += 1;
        }
        for (;;) {
          const [photo] = await withStudio(db, studioId, (tx) =>
            tx
              .select({ id: roomPhotos.id, enquiryId: roomPhotos.enquiryId, data: roomPhotos.data })
              .from(roomPhotos)
              .where(and(eq(roomPhotos.studioId, studioId), has(roomPhotos.data)))
              .limit(1),
          );
          if (!photo) break;
          const name = roomFile(studioId, photo.enquiryId, photo.id);
          await save(name, Buffer.from(photo.data));
          const left = await withStudio(db, studioId, (tx) =>
            tx
              .update(roomPhotos)
              .set({ data: EMPTY })
              .where(and(eq(roomPhotos.studioId, studioId), eq(roomPhotos.id, photo.id)))
              .returning({ id: roomPhotos.id }),
          );
          if (!left.length) await remove(name);
          moved += 1;
        }
      }
    } finally {
      running = false;
    }
    return moved;
  }

  return {
    prove,
    move,
    remove,
    state: () => state,

    /* The picture, from wherever it is now. */
    async read(data: Uint8Array, name: string): Promise<Buffer> {
      if (data.length) return Buffer.from(data);
      const file = root ? await fs.readFile(path.join(root, name)).catch(() => null) : null;
      if (!file) {
        console.error("Photos: a photo is missing in PHOTO_FOLDER.");
        throw new HttpError(404, "This photo doesn’t exist.");
      }
      return file;
    },

    async start() {
      if (state === "wrong_folder") {
        console.warn("   ⚠ PHOTO_FOLDER is inside the app's own folder, which updates can empty. Photos stay in the database.");
      }
      if (state !== "waiting") return () => {};
      try {
        const { mtimeMs } = await fs.stat(fileURLToPath(import.meta.url));
        await prove(String(mtimeMs));
      } catch (error) {
        console.error("Photos: PHOTO_FOLDER can't be used:", (error as Error).message);
        return () => {};
      }
      const run = () => void move().catch((error) => console.error("Photos:", error.cause?.message ?? error.message));
      const timer = setInterval(run, EVERY_MS);
      run();
      return () => clearInterval(timer);
    },
  };
}

export type Files = ReturnType<typeof createFiles>;
