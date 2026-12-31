/* Adding by hand, sources, search, full quotes, cancelled bookings, refunds,
   private links, money and the monthly file. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { indiaDay } from "../server/time.ts";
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

const add = (change = {}, artist = asha) =>
  artist.send("POST", "/enquiries", { name: "Meera Iyer", phone: "98200 22201", source: "walk_in", idea: "Fine line rose", ...change });
const quote = { amount: 8000, offeredDate: "", offeredTime: "", message: "Hi", followUp: "none" };
const list = async (query = "", artist = asha) => (await artist.send("GET", `/enquiries?${query}`)).data;

test("an artist adds somebody by hand", async () => {
  const before = app.jobs.length;
  const { status, data } = await add();
  assert.equal(status, 201);
  const { enquiry } = data;
  assert.deepEqual([enquiry.source, enquiry.clientPhone, enquiry.size, enquiry.events[0].isByHand], ["walk_in", "919820022201", "Not said yet", true]);
  assert.equal(app.jobs.length, before, "no message to somebody who never asked for one");

  // The same number is the same client, also when the name is written differently.
  const again = (await add({ name: "M. Iyer", source: "call" })).data.enquiry;
  assert.equal(again.clientId, enquiry.clientId);
  assert.equal(again.clientName, "Meera Iyer");
  assert.notEqual((await add({}, kabir)).data.enquiry.clientId, enquiry.clientId);

  for (const wrong of [{ name: " " }, { phone: "12" }, { source: "booking_link" }, { source: "" }, { idea: "" }, { preferredDate: "2020-01-01" }]) {
    assert.equal((await add(wrong)).status, 400, JSON.stringify(wrong));
  }
  assert.equal((await app.browser()("POST", "/enquiries", {})).status, 401);
});

test("a request says where the client came from", async () => {
  const ask = async (source: unknown, phone: string) => {
    assert.equal((await app.browser()("POST", `/book/${asha.slug}`, { ...tattooRequest, phone, source })).status, 201);
    const { id } = (await list()).enquiries[0];
    const { enquiry } = (await asha.send("GET", `/enquiries/${id}`)).data;
    assert.equal(enquiry.events[0].isByHand, false);
    return enquiry.source;
  };
  assert.equal(await ask("instagram", "9820033301"), "instagram");
  assert.equal(await ask("directory", "9820033302"), "directory");
  assert.equal(await ask("<b>hack</b>", "9820033303"), "booking_link"); // Never a reason to refuse
  assert.equal(await ask(undefined, "9820033304"), "booking_link");
});

test("enquiries can be searched, only your own", async () => {
  const names = async (q: string, artist = asha) => (await list(`q=${encodeURIComponent(q)}`, artist)).enquiries.map((row: any) => row.clientName);
  await add({ name: "Zoya 100%_Real", phone: "98200 22299", idea: "Koi fish" });
  assert.deepEqual(await names("zoya"), ["Zoya 100%_Real"]);
  assert.deepEqual(await names("KOI"), ["Zoya 100%_Real"]);
  assert.deepEqual(await names("+91 98200 22299"), ["Zoya 100%_Real"]);
  assert.deepEqual(await names("098200 22299"), ["Zoya 100%_Real"]);
  assert.deepEqual(await names("100%_"), ["Zoya 100%_Real"]);
  assert.deepEqual(await names("%"), ["Zoya 100%_Real"]); // Not "everything"
  assert.deepEqual(await names("zoya", kabir), []);
  assert.deepEqual((await list("q=zoya&status=quoted")).enquiries, []);
  assert.equal((await asha.send("GET", `/enquiries?q=${"x".repeat(61)}`)).status, 400);
});

test("unread messages have their own filter", async () => {
  const client = app.browser();
  const { data } = await client("POST", `/book/${asha.slug}`, { ...tattooRequest, name: "Uma", phone: "9820044401" });
  assert.equal((await list("status=unread")).enquiries.length, 0);
  await client("POST", `/room/${data.room}/messages`, { text: "Hello?" });
  const { enquiries, unreadCount } = await list("status=unread");
  assert.deepEqual(enquiries.map((row: any) => row.clientName), ["Uma"]);
  assert.equal(unreadCount, 1);
  await asha.send("GET", `/rooms/${enquiries[0].id}`);
  assert.equal((await list()).unreadCount, 0);
});

test("a quote with an advance, sittings, a last day and terms", async () => {
  const { id, room } = (await add({ phone: "9820055501" })).data.enquiry;
  const full = { ...quote, advance: 2000, sittings: 2, validUntil: indiaDay(new Date(), 10), terms: "No refund within 2 days." };
  for (const wrong of [{ advance: 8001 }, { advance: 0 }, { advance: 1.5 }, { sittings: 51 }, { validUntil: "2020-01-01" }, { terms: "x".repeat(601) }]) {
    assert.equal((await asha.send("POST", `/enquiries/${id}/quotes`, { ...full, ...wrong })).status, 400, JSON.stringify(wrong));
  }
  const { enquiry } = (await asha.send("POST", `/enquiries/${id}/quotes`, full)).data;
  const details = { advancePaise: 200_000, sittings: 2, validUntil: full.validUntil, terms: full.terms };
  assert.deepEqual(enquiry.quotes[0].details, details);
  assert.equal((await add({ phone: "9820055502" })).data.enquiry.lastTerms, full.terms);
  assert.equal((await add({ phone: "9820055502" }, kabir)).data.enquiry.lastTerms, "");

  // The client sees it, and it stays with the price of the design they approve.
  await asha.send("PUT", "/studio/deposit", { upiId: "asha@okaxis", amount: 500 });
  const client = app.browser();
  await client("POST", `/room/${room}/open`, { digits: "5501" });
  assert.deepEqual((await client("GET", `/room/${room}`)).data.quote, { amountPaise: 800_000, ...details });
  const data = Buffer.concat([Buffer.from("ffd8ffe0", "hex"), Buffer.alloc(300, 7)]).toString("base64");
  const photoId = (await asha.send("POST", `/rooms/${id}/photos`, { kind: "design", width: 10, height: 10, data })).data.added;
  const design = (await asha.send("POST", `/rooms/${id}/designs`, { x: 0.5, y: 0.5, width: 0.3, angle: 0, photoId, bodyId: null, size: "", price: 9000, text: "" })).data.posts.at(-1).number;
  const agreed = (await client("POST", `/room/${room}/approve`, { design })).data;
  assert.deepEqual(agreed.quote, { amountPaise: 900_000, ...details });
  assert.equal(agreed.deposit.amountPaise, 200_000, "the advance of the quote, not the usual deposit");

  // Older apps send none of it.
  const plain = (await add({ phone: "9820055503" })).data.enquiry.id;
  assert.equal((await asha.send("POST", `/enquiries/${plain}/quotes`, quote)).data.enquiry.quotes[0].details, null);
});

test("a cancelled booking and a no-show are remembered", async () => {
  const { id } = (await add({ phone: "9820066601" })).data.enquiry;
  const end = (kind: string, artist = asha) => artist.send("POST", `/enquiries/${id}/booking/end`, { kind });
  assert.equal((await end("client_cancelled")).status, 409, "nothing booked yet");
  await asha.send("POST", `/enquiries/${id}/quotes`, quote);
  const when = booking();
  await asha.send("PUT", `/enquiries/${id}/booking`, when);
  assert.equal((await end("client_cancelled", kabir)).status, 404);
  assert.equal((await end("no_show")).status, 409, "not before it starts");
  assert.equal((await end("tired")).status, 400);

  const { enquiry } = (await end("client_cancelled")).data;
  assert.deepEqual([enquiry.status, enquiry.startsAt, enquiry.ended[0].kind], ["quoted", null, "client_cancelled"]);
  assert.equal(enquiry.ended[0].createdAt, enquiry.events.at(-1).createdAt, "the history finds its reason");
  assert.equal((await end("client_cancelled")).status, 409, "a second tap");
  assert.equal((await list()).enquiries.find((row: any) => row.id === id).ended, "client_cancelled");

  // The time is free again. A new booking takes the label away.
  await asha.send("PUT", `/enquiries/${id}/booking`, when);
  assert.equal((await list()).enquiries.find((row: any) => row.id === id).ended, null);
  await app.pglite.exec(`RESET ROLE; UPDATE appointments SET starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour' WHERE enquiry_id = '${id}'; SET ROLE ink_app`);
  assert.equal((await end("no_show")).data.enquiry.ended.length, 2);
});

test("two bookings at the same moment can't take the same time", async () => {
  const ids = await Promise.all(["9820077701", "9820077702", "9820077703"].map(async (phone) => {
    const { id } = (await add({ phone })).data.enquiry;
    await asha.send("POST", `/enquiries/${id}/quotes`, quote);
    return id;
  }));
  const when = booking();
  const results = await Promise.all(ids.map((id) => asha.send("PUT", `/enquiries/${id}/booking`, when)));
  assert.equal(results.filter(({ data }) => data.enquiry).length, 1);
  assert.equal(results.filter(({ data }) => data.overlap).length, 2);
});

test("a deposit can be marked as sent back, once", async () => {
  await asha.send("PUT", "/studio/deposit", { upiId: "asha@okaxis", amount: null });
  const { id, room } = (await add({ phone: "9820088801" })).data.enquiry;
  const asked = (await asha.send("POST", `/rooms/${id}/deposit`, { amount: 700 })).data.deposit.number;
  const refund = (artist = asha) => artist.send("POST", `/rooms/${id}/deposit/refund`, { deposit: asked });
  assert.equal((await refund()).status, 409, "it never arrived");
  await asha.send("POST", `/rooms/${id}/deposit/answer`, { deposit: asked, answer: "received" });
  assert.equal((await refund(kabir)).status, 404);
  const client = app.browser();
  await client("POST", `/room/${room}/open`, { digits: "8801" });
  assert.equal((await client("POST", `/room/${room}/deposit/refund`, { deposit: asked })).status, 404);
  assert.equal((await refund()).data.deposit.state, "refunded");
  assert.equal((await refund()).status, 409);
  assert.equal((await client("GET", `/room/${room}`)).data.deposit.state, "refunded");
  assert.equal((await asha.send("POST", `/rooms/${id}/deposit`, { amount: 300 })).data.deposit.state, "asked");
});

test("a private link can be switched off, and ends when nobody uses it", async () => {
  const client = app.browser();
  const { data } = await client("POST", `/book/${asha.slug}`, { ...tattooRequest, phone: "9820099901" });
  const old = `/room/${data.room}`;
  const { id } = (await list()).enquiries[0];
  const read = async () => (await asha.send("GET", `/enquiries/${id}`)).data.enquiry;
  assert.equal((await read()).room, data.room);
  assert.equal((await kabir.send("POST", `/rooms/${id}/link`)).status, 404);
  assert.equal((await client("POST", `${old}/link`)).status, 404, "only the artist");

  assert.equal((await asha.send("POST", `/rooms/${id}/link`)).status, 200);
  for (const [method, path] of [["GET", old], ["GET", `${old}/summary`], ["POST", `${old}/messages`], ["POST", `${old}/open`]] as const) {
    assert.equal((await client(method, path, method === "POST" ? { text: "Hi", digits: "9901" } : undefined)).status, 410, path);
  }
  assert.equal((await client("POST", `${old}/close`)).status, 200);
  const { room } = await read();
  assert.notEqual(room, data.room);
  assert.equal((await client("GET", `/room/${room}`)).data.needsDigits, true, "the old browser has to prove itself again");
  assert.equal((await client("POST", `/room/${room}/open`, { digits: "9901" })).status, 200);
  assert.equal((await client("POST", `/room/${room}/messages`, { text: "Hi" })).status, 200);

  const age = (days: number) => app.pglite.exec(`RESET ROLE;
    UPDATE enquiries SET created_at = now() - interval '${days} days' WHERE id = '${id}';
    UPDATE rooms SET link_made_at = now() - interval '${days} days' WHERE enquiry_id = '${id}';
    UPDATE room_posts SET created_at = now() - interval '${days} days' WHERE enquiry_id = '${id}';
    UPDATE enquiry_events SET created_at = now() - interval '${days} days' WHERE enquiry_id = '${id}'; SET ROLE ink_app`);
  await age(179);
  assert.equal((await client("GET", `/room/${room}`)).status, 200);
  await age(181);
  assert.equal((await client("GET", `/room/${room}`)).status, 410);
  assert.equal((await read()).hasLinkEnded, true);
  await asha.send("POST", `/rooms/${id}/link`);
  assert.equal((await client("GET", `/room/${(await read()).room}`)).status, 200);
});

test("the month in money, and as a file", async () => {
  const sana = await app.signUp("9000011111", "Sana Ink");
  await sana.send("PUT", "/studio/deposit", { upiId: "sana@okaxis", amount: null });
  const empty = (await sana.send("GET", "/stats")).data;
  assert.deepEqual(empty.money, { bookedPaise: 0, donePaise: 0, unpriced: 0, depositsPaise: 0, refundedPaise: 0 });
  assert.deepEqual([empty.cancelled, empty.noShows, empty.sources], [0, 0, []]);

  const { id } = (await add({ name: "=HYPERLINK(1)", idea: 'Say "hi", ok', source: "instagram" }, sana)).data.enquiry;
  await add({ phone: "9820012399", source: "instagram" }, sana);
  await sana.send("POST", `/enquiries/${id}/quotes`, { ...quote, amount: 5000 });
  await sana.send("POST", `/enquiries/${id}/quotes`, quote); // Only the newest price counts
  const number = (await sana.send("POST", `/rooms/${id}/deposit`, { amount: 1000 })).data.deposit.number;
  await sana.send("POST", `/rooms/${id}/deposit/answer`, { deposit: number, answer: "received" });
  await sana.send("PUT", `/enquiries/${id}/booking`, booking({ day: indiaDay(new Date(), 1) }));
  // In this month, whatever day the test runs.
  await app.pglite.exec(`RESET ROLE; UPDATE appointments SET starts_at = now(), ends_at = now() + interval '1 hour' WHERE enquiry_id = '${id}'; SET ROLE ink_app`);
  const now = (await sana.send("GET", "/stats")).data;
  assert.deepEqual(now.money, { bookedPaise: 800_000, donePaise: 0, unpriced: 0, depositsPaise: 100_000, refundedPaise: 0 });
  assert.deepEqual(now.sources, [{ name: "Instagram", total: 2, booked: 1 }]);
  await sana.send("PATCH", `/enquiries/${id}`, { status: "completed" });
  assert.equal((await sana.send("GET", "/stats")).data.money.donePaise, 800_000);

  const login = await fetch(`${app.base}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone: "9000011111", password: "correct-horse" }) });
  const file = await fetch(`${app.base}/stats/export`, { headers: { cookie: login.headers.getSetCookie()[0]!.split(";")[0]! } });
  assert.match(file.headers.get("content-type")!, /text\/csv/);
  assert.match(file.headers.get("content-disposition")!, /ink-convention-20\d\d-\d\d\.csv/);
  const lines = (await file.text()).trim().split("\r\n");
  assert.equal(lines.length, 3);
  assert.ok(lines[1]!.includes(`"'=HYPERLINK(1)","91 98200 22201","Instagram","Say ""hi"", ok","completed",8000,1000,`), lines[1]);
  assert.equal((await fetch(`${app.base}/stats/export`)).status, 401);
});

test("before the new tables are there, everything older still works", async () => {
  const old = await startApp({}, {}, 34);
  try {
    const { send, slug } = await old.signUp("9811111111", "Old Ink");
    const client = old.browser();
    const { data } = await client("POST", `/book/${slug}`, tattooRequest);
    assert.equal((await client("GET", `/room/${data.room}`)).status, 200);
    const { enquiries } = (await send("GET", "/enquiries")).data;
    const path = `/enquiries/${enquiries[0].id}`;
    const quoted = await send("POST", `${path}/quotes`, { ...quote, advance: 100 });
    assert.equal(quoted.status, 201);
    assert.equal(quoted.data.enquiry.quotes[0].details, null);
    assert.equal((await send("PUT", `${path}/booking`, booking())).status, 200);
    assert.equal((await send("GET", "/stats")).status, 200);
    assert.equal((await send("POST", `${path}/booking/end`, { kind: "no_show" })).status, 503);
    assert.equal((await send("POST", `/rooms/${enquiries[0].id}/link`)).status, 503);
    assert.equal((await send("PATCH", path, { status: "quoted" })).status, 200);
  } finally {
    await old.stop();
  }
});
