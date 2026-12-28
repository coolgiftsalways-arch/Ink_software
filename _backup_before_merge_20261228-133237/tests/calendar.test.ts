import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";

import { indiaDay } from "../server/time.ts";
import { booking, startApp, tattooRequest } from "./helpers.ts";

let app: Awaited<ReturnType<typeof startApp>>;
let asha: Awaited<ReturnType<typeof app.signUp>>;
let kabir: Awaited<ReturnType<typeof app.signUp>>;
let sent: any[] = [];
const realFetch = globalThis.fetch;

before(async () => {
  globalThis.fetch = async (input, init) => {
    if (!String(input).includes("interakt")) return realFetch(input, init);
    sent.push(JSON.parse(String(init!.body)));
    return Response.json({ result: true }, { status: 201 });
  };
  app = await startApp();
  asha = await app.signUp("9876543210", "Black Lotus Tattoo");
  kabir = await app.signUp("9123456789", "Kabir Ink");
});
beforeEach(() => {
  sent = [];
});
after(async () => {
  globalThis.fetch = realFetch;
  await app.stop();
});

let phone = 9820000000;
async function quoted(artist = asha) {
  phone += 1;
  await app.browser()("POST", `/book/${artist.slug}`, { ...tattooRequest, phone: String(phone) });
  const { data } = await artist.send("GET", "/enquiries");
  const path = `/enquiries/${data.enquiries[0].id}`;
  await artist.send("POST", `${path}/quotes`, {
    amount: 8000, offeredDate: "", offeredTime: "", message: "Hi", followUp: "2",
  });
  app.jobs.length = 0;
  return path;
}
const book = async (path: string, body: object) => {
  const result = await asha.send("PUT", `${path}/booking`, body);
  assert.equal(result.status, 200, result.data.message);
  return result.data;
};
const calendar = async (day: string, artist = asha) =>
  (await artist.send("GET", `/calendar?from=${day}&days=1`)).data.appointments;
const run = (index: number, now: Date) => app.liveAutomations.send(app.jobs[index]!.job, false, now);
const at = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`);
const dayBefore = (day: string) => indiaDay(at(day, "12:00"), -1);

test("a booking appears on the right day, in Indian time", async () => {
  // 00:30 in India is still the day before in UTC.
  const wish = booking({ time: "00:30" });
  const { enquiry } = await book(await quoted(), wish);
  assert.equal(enquiry.status, "booked");
  assert.equal(enquiry.startsAt, at(wish.day, "00:30").toISOString());
  assert.equal((await calendar(wish.day)).length, 1);
  assert.equal((await calendar(dayBefore(wish.day))).length, 0);
});

test("bad bookings are refused", async () => {
  const path = await quoted();
  for (const change of [
    { day: "2020-01-01" }, { day: "2027-02-30" }, { day: "2099-01-01" },
    { time: "25:00" }, { time: "4 pm" }, { minutes: 0 }, { minutes: 900 },
  ]) {
    const result = await asha.send("PUT", `${path}/booking`, booking(change));
    assert.equal(result.status, 400, JSON.stringify(change));
  }
  assert.equal((await asha.send("GET", "/calendar?from=x&days=1")).status, 400);
  assert.equal((await asha.send("GET", "/calendar?from=2027-01-01&days=900")).status, 400);
});

test("an overlap is a warning the artist can ignore", async () => {
  const wish = booking();
  await book(await quoted(), wish);
  const path = await quoted();
  const { overlap } = await book(path, { ...wish, time: "17:30" });
  assert.equal(overlap.clientName, "Riya Sharma");
  assert.equal((await asha.send("GET", path)).data.enquiry.status, "quoted");
  // Starting exactly when the other one ends is fine.
  assert.ok((await book(path, { ...wish, time: "18:00" })).enquiry);
  // Changing your own booking doesn't overlap with itself.
  assert.ok((await book(path, { ...wish, time: "18:30" })).enquiry);
  assert.ok((await book(path, { ...wish, time: "17:30", allowOverlap: true })).enquiry);
  assert.equal((await calendar(wish.day)).length, 2);
});

test("another artist can't see or make a booking", async () => {
  const wish = booking();
  const path = await quoted();
  assert.equal((await kabir.send("PUT", `${path}/booking`, wish)).status, 404);
  await book(path, wish);
  assert.equal((await calendar(wish.day, kabir)).length, 0);
  // Not even as an overlap warning.
  const theirs = await quoted(kabir);
  assert.ok((await kabir.send("PUT", `${theirs}/booking`, wish)).data.enquiry);
  assert.equal((await app.pglite.query("SELECT * FROM appointments")).rows.length, 0);
});

test("the client gets a confirmation now and a reminder the day before", async () => {
  await asha.send("PATCH", "/studio", {
    name: "Black Lotus Tattoo", city: "Mumbai", address: "12 Hill Road, Bandra",
  });
  const wish = booking();
  await book(await quoted(), wish);
  assert.equal(app.jobs.length, 2);
  const reminder = at(dayBefore(wish.day), "10:00");
  assert.equal(app.jobs[1]!.at.getTime(), reminder.getTime());
  await run(0, at(indiaDay(), "12:00"));
  await run(1, reminder);
  assert.deepEqual(sent.map((item) => item.template.name), ["confirmed", "reminder"]);
  const values = sent[0].template.bodyValues;
  assert.equal(values.length, 6);
  assert.equal(values[3], "4:00 pm");
  assert.equal(values[4], "12 Hill Road, Bandra");
  assert.equal(values[5], "+91 98765 43210");
});

test("a changed date replaces the old messages", async () => {
  const path = await quoted();
  await book(path, booking());
  const wish = booking();
  await book(path, wish);
  assert.equal(app.jobs.length, 4);
  const noon = at(indiaDay(), "12:00");
  for (const index of [0, 1, 2]) await run(index, noon);
  assert.equal(sent.length, 1);
  assert.ok(sent[0].template.bodyValues[2].includes(String(Number(wish.day.slice(8)))));
  // Only the length changed: nothing new for the client.
  await book(path, { ...wish, minutes: 240 });
  assert.equal(app.jobs.length, 4);
});

test("a cancelled, finished or past booking sends nothing", async () => {
  const path = await quoted();
  const wish = booking();
  await book(path, wish);
  await asha.send("PATCH", path, { status: "quoted" });
  assert.equal((await calendar(wish.day)).length, 0);
  await run(0, at(indiaDay(), "12:00"));

  const done = await quoted();
  await book(done, booking());
  await asha.send("PATCH", done, { status: "completed" });
  await run(1, at(indiaDay(), "12:00"));

  const late = booking();
  await book(await quoted(), late);
  await run(1, at(late.day, "10:00")); // The server was off yesterday.
  assert.equal(sent.length, 0);
});

test("a last-minute booking gets no extra reminder", async () => {
  await book(await quoted(), booking({ day: indiaDay(new Date(), 1), time: "00:05" }));
  const planned = app.jobs.length;
  const reminderPassed = new Date() > at(indiaDay(), "10:00");
  assert.equal(planned, reminderPassed ? 1 : 2);
});

test("this week and the month's numbers count a booking", async () => {
  const day = indiaDay(new Date(), 1);
  const before = (await asha.send("GET", `/stats?month=${day.slice(0, 7)}`)).data;
  await book(await quoted(), booking({ day, time: "15:00" }));
  const { data } = await asha.send("GET", `/stats?month=${day.slice(0, 7)}`);
  assert.equal(data.bookings, before.bookings + 1);
  assert.equal(data.trend.length, 12);
  assert.equal(data.trend.at(-1).bookings, data.bookings);

  const { thisWeek } = (await asha.send("GET", "/schedule")).data;
  const inWeek = day >= thisWeek.from && day <= thisWeek.to;
  assert.equal(thisWeek.appointments.some((item: any) => indiaDay(new Date(item.startsAt)) === day), inWeek);
  assert.deepEqual((await kabir.send("GET", "/schedule")).data.thisWeek.appointments, []);
  const own = (await kabir.send("GET", "/enquiries")).data.enquiries.length;
  assert.equal((await kabir.send("GET", "/stats")).data.enquiries.total, own);
  assert.equal((await asha.send("GET", "/stats?month=2026-13")).status, 400);
});

test("deleting an enquiry deletes everything in it, but only your own", async () => {
  const wish = booking({ time: "19:00" });
  const path = await quoted();
  await book(path, wish);
  const room = path.replace("/enquiries/", "/rooms/");
  await asha.send("POST", `${room}/messages`, { text: "Hello" });
  const planned = [...app.jobs.keys()];

  assert.equal((await kabir.send("DELETE", path)).status, 404);
  assert.equal((await asha.send("GET", path)).status, 200);
  assert.equal((await asha.send("DELETE", path)).status, 200);

  assert.equal((await asha.send("GET", path)).status, 404);
  assert.equal((await asha.send("GET", room)).status, 404);
  assert.ok(!(await calendar(wish.day)).some((item: any) => path.endsWith(item.enquiryId)));
  // Messages that were already planned don't go out.
  for (const index of planned) await run(index, at(wish.day, "10:00"));
  assert.equal(sent.length, 0);
});

test("an artist can write, change and delete notes on a day", async () => {
  const notes = async (from: string, artist = asha) => (await artist.send("GET", `/calendar?from=${from}&days=1`)).data.notes;
  const note = { day: "2027-03-05", time: "", text: "  Order black ink  " };
  const { status, data } = await asha.send("POST", "/calendar/notes", note);
  assert.equal(status, 201);
  assert.equal(data.note.text, "Order black ink");
  await asha.send("POST", "/calendar/notes", { ...note, time: "16:30", text: "Guest artist" });
  assert.deepEqual((await notes(note.day)).map((item: any) => item.text), ["Order black ink", "Guest artist"]);
  assert.equal((await notes("2027-03-04")).length, 0);
  assert.equal((await notes("2027-03-06")).length, 0);

  // Another studio can't see, change or delete it. Without a login nobody can.
  const path = `/calendar/notes/${data.note.id}`;
  assert.equal((await notes(note.day, kabir)).length, 0);
  assert.equal((await kabir.send("PUT", path, note)).status, 404);
  assert.equal((await kabir.send("DELETE", path)).status, 404);
  assert.equal((await app.browser()("POST", "/calendar/notes", note)).status, 401);

  for (const change of [{ text: "  " }, { text: "x".repeat(501) }, { day: "2027-02-30" }, { day: "0001-01-01" }, { time: "25:00" }]) {
    assert.equal((await asha.send("POST", "/calendar/notes", { ...note, ...change })).status, 400, JSON.stringify(change));
  }
  assert.equal((await asha.send("PUT", path, { day: "2027-03-06", time: "09:00", text: "Day off" })).status, 200);
  assert.deepEqual(await notes("2027-03-06"), [{ id: data.note.id, day: "2027-03-06", time: "09:00", text: "Day off" }]);
  assert.equal((await asha.send("DELETE", path)).status, 200);
  assert.equal((await asha.send("DELETE", path)).status, 404);
  assert.equal((await asha.send("DELETE", "/calendar/notes/x")).status, 400);
  assert.equal((await notes("2027-03-06")).length, 0);
});
