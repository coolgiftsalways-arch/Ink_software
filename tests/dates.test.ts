/* The client cancels a booking or asks for a new date, behind their link. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { indiaDay } from "../server/time.ts";
import { readWish, writeWish } from "../server/wish.ts";
import { booking, startApp, tattooRequest } from "./helpers.ts";

let app: Awaited<ReturnType<typeof startApp>>;
let asha: Awaited<ReturnType<typeof app.signUp>>;
let kabir: Awaited<ReturnType<typeof app.signUp>>;
before(async () => {
  app = await startApp();
  asha = await app.signUp("9876543210", "Asha Ink");
  kabir = await app.signUp("9123456789", "Kabir Ink");
});
after(() => app.stop());

let phones = 9820010000;
async function booked(on = app, artist = asha) {
  const client = on.browser();
  const { data } = await client("POST", `/book/${artist.slug}`, { ...tattooRequest, phone: String((phones += 1)) });
  const { id } = (await artist.send("GET", "/enquiries")).data.enquiries[0];
  await artist.send("POST", `/enquiries/${id}/quotes`, { amount: 8000, offeredDate: "", offeredTime: "", message: "Hi", followUp: "none" });
  const when = booking();
  await artist.send("PUT", `/enquiries/${id}/booking`, when);
  const path = `/room/${data.room}`;
  const read = async () => (await client("GET", path)).data;
  const { startsAt } = (await read()).booking;
  return { id, path, client, when, startsAt, read, enquiry: async () => (await artist.send("GET", `/enquiries/${id}`)).data.enquiry };
}
const wish = { day: indiaDay(new Date(), 30), part: "evening", note: "After work\nplease" };
const row = async (id: string) => (await asha.send("GET", "/enquiries")).data.enquiries.find((one: any) => one.id === id);

test("a wish survives being one text", () => {
  for (const one of [wish, { ...wish, note: "" }] as const) assert.deepEqual(readWish(writeWish(one as any)), one);
  assert.equal(readWish("rubbish").part, "any");
});

test("the client cancels, and the time is free at once", async () => {
  const { id, path, client, when, startsAt, read, enquiry } = await booked();
  const cancel = (body: object, by = client) => by("POST", `${path}/booking/cancel`, body);
  assert.equal((await cancel({ startsAt }, app.browser())).status, 403, "only after the 4 digits");
  assert.equal((await cancel({})).status, 400);
  assert.equal((await cancel({ startsAt: "2030-01-01T10:00:00.000Z" })).status, 409, "an old page");
  assert.equal((await cancel({ startsAt, note: "x".repeat(301) })).status, 400);

  const { data } = await cancel({ startsAt, note: "I am ill" });
  assert.deepEqual([data.status, data.booking, data.ended, data.posts.at(-1).kind, data.posts.at(-1).text], ["quoted", null, "client_cancelled", "cancelled", "I am ill"]);
  assert.equal((await cancel({ startsAt })).status, 409, "a second tap");
  const now = await enquiry();
  assert.deepEqual([now.status, now.startsAt, now.ended.length, now.ended[0].kind, now.isDue], ["quoted", null, 1, "client_cancelled", true]);
  assert.equal(now.ended[0].createdAt, now.events.at(-1).createdAt);
  assert.ok(now.messages?.every?.((message: any) => message.status !== "planned") ?? true);
  assert.equal((await row(id)).ended, "client_cancelled");

  // Somebody else gets the time, and a new booking clears the label.
  const other = await booked();
  assert.ok((await asha.send("PUT", `/enquiries/${other.id}/booking`, when)).data.enquiry);
  await asha.send("PUT", `/enquiries/${id}/booking`, booking());
  assert.equal((await read()).ended, null);
});

test("asking for a new date changes nothing until the artist answers", async () => {
  const { id, path, client, startsAt, read, enquiry } = await booked();
  const ask = (change = {}) => client("POST", `${path}/booking/move`, { startsAt, ...wish, ...change });
  for (const wrong of [{ day: "2020-01-01" }, { day: indiaDay(new Date(), 400) }, { day: "" }, { part: "night" }, { startsAt: "now" }]) {
    assert.equal((await ask(wrong)).status, 400, JSON.stringify(wrong));
  }
  const { data } = await ask();
  assert.equal(data.booking.startsAt, startsAt);
  const { number, ...asked } = data.booking.wish;
  assert.deepEqual(asked, wish);
  assert.equal((await ask()).data.posts.length, data.posts.length, "a second tap");
  assert.equal((await row(id)).wantsNewDate, true);
  assert.deepEqual((await enquiry()).wish, data.booking.wish);

  // Keep the old one. That leaves the chat unread, because nobody read it.
  const keep = (artist = asha, which = number) => artist.send("POST", `/rooms/${id}/booking/keep`, { wish: which });
  assert.equal((await keep(kabir)).status, 404);
  assert.equal((await client("POST", `${path}/booking/keep`, { wish: number })).status, 404);
  assert.equal((await keep(asha, number + 1)).status, 409);
  assert.equal((await keep()).status, 200);
  assert.equal((await keep()).status, 409);
  assert.ok((await enquiry()).unread > 0);
  assert.equal((await row(id)).wantsNewDate, false);
  const kept = await read();
  assert.deepEqual([kept.booking.startsAt, kept.booking.wish, kept.posts.at(-1).kind], [startsAt, null, "kept"]);

  // Ask again, and this time it works.
  await ask({ day: indiaDay(new Date(), 31) });
  const when = booking({ day: indiaDay(new Date(), 31), time: "18:00" });
  const changed = (await asha.send("PUT", `/enquiries/${id}/booking`, when)).data.enquiry;
  assert.equal(changed.wish, null);
  const moved = await read();
  assert.deepEqual([moved.posts.at(-1).kind, moved.posts.at(-1).author, moved.posts.at(-1).text], ["moved", "artist", moved.booking.startsAt]);
  assert.equal(moved.booking.startsAt, new Date(`${when.day}T18:00:00+05:30`).toISOString());
  assert.equal((await ask()).status, 409, "the old page has the old date");
  // Without a wish, a change of date says nothing in the chat.
  await asha.send("PUT", `/enquiries/${id}/booking`, booking());
  assert.equal((await read()).posts.length, moved.posts.length);
});

test("too late: the tattoo has started", async () => {
  const { id, path, client } = await booked();
  await app.pglite.exec(`RESET ROLE; UPDATE appointments SET starts_at = now() - interval '1 hour' WHERE enquiry_id = '${id}'; SET ROLE ink_app`);
  const { startsAt } = (await client("GET", path)).data.booking;
  assert.equal((await client("POST", `${path}/booking/cancel`, { startsAt })).status, 409);
  assert.equal((await client("POST", `${path}/booking/move`, { startsAt, ...wish })).status, 409);
});

test("a client can cancel on a database without the newest tables", async () => {
  const old = await startApp({}, {}, 34);
  try {
    const artist = await old.signUp("9811111111", "Old Ink");
    const { path, client, startsAt, enquiry } = await booked(old, artist);
    assert.equal((await client("POST", `${path}/booking/cancel`, { startsAt })).status, 200);
    assert.equal((await enquiry()).status, "quoted");
  } finally {
    await old.stop();
  }
});
