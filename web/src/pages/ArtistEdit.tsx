import { useState } from "react";

import { Button, Field, Notice } from "../ui.tsx";
import type { Artist } from "./AdminParts.tsx";
import type { Send } from "./AdminSettings.tsx";

/* 2026-12-29, in India. */
const dayOf = (date: string | null) => new Date(date ?? Date.now()).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/* Opens below an artist in the list. */
export function ArtistEdit({ artist, send, onDeleted }: { artist: Artist; send: Send; onDeleted: () => void }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const path = `artists/${artist.id}`;
  async function run(kind: string, work: () => Promise<void>, message: string) {
    setBusy(kind);
    setError("");
    setDone("");
    try {
      await work();
      setDone(message);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="artist-edit">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void run("edit", () => send(path, { action: "edit", name: form.get("name"), city: form.get("city"), isListed: form.get("isListed") === "on" }), "Saved.");
        }}
      >
        <Field label="Name" name="name" required maxLength={80} defaultValue={artist.name} />
        <Field label="City" name="city" required maxLength={60} defaultValue={artist.city} />
        <label className="tick"><input type="checkbox" name="isListed" defaultChecked={artist.isListed} /> Show in Find an artist</label>
        <Button type="submit" busy={busy === "edit"}>Save</Button>
      </form>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const day = new FormData(event.currentTarget).get("day");
          void run("day", () => send(path, { action: "set_until", day }), "Saved.");
        }}
      >
        <Field key={artist.until} label={artist.state === "paid" ? "The paid plan ends on" : "The free trial ends on"} hint="Also for an artist who paid you in cash. A day in the past ends it now." name="day" type="date" required defaultValue={dayOf(artist.until)} />
        <Button type="submit" busy={busy === "day"}>Set day</Button>
      </form>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get("name"));
          void run("delete", async () => {
            await send(path, { name }, "DELETE");
            onDeleted();
          }, "");
        }}
      >
        <Field label="Delete for good" hint={`Type “${artist.name}”. Their page, clients, chats and photos are gone, and can’t come back.`} name="name" required autoComplete="off" placeholder={artist.name} />
        <Button kind="light" type="submit" busy={busy === "delete"}>Delete artist</Button>
      </form>
      <Notice>{error}</Notice>
      <Notice good>{done}</Notice>
    </div>
  );
}
