import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { withInk } from "../server/routes/room.ts";
import { readRoomToken, roomToken } from "../server/secrets.ts";
import { cleanPaper } from "../web/src/photo.ts";
import { drawnPart } from "../web/src/photo.ts";
import { crisp, findBody, findLimb, paintInk, settle } from "../web/src/room/ink.ts";
import { realSize } from "../web/src/room/canvas.ts";
import { createTracker } from "../web/src/room/track.ts";
import { FILLS, INKS, redraw, SHADES } from "../web/src/room/look.ts";
import { onPhoto, pan, WHOLE, zoomAt } from "../web/src/room/zoom.ts";
import { startApp, tattooRequest } from "./helpers.ts";

let app: Awaited<ReturnType<typeof startApp>>;
let asha: Awaited<ReturnType<typeof app.signUp>>;
let kabir: Awaited<ReturnType<typeof app.signUp>>;
type Send = ReturnType<typeof app.browser>;

const jpeg = Buffer.concat([Buffer.from("ffd8ffe0", "hex"), Buffer.alloc(300, 7)]).toString("base64");
const photo = (kind: string) => ({ kind, width: 800, height: 1000, data: jpeg });
const place = { x: 0.5, y: 0.4, width: 0.3, angle: 12 };

before(async () => {
  app = await startApp();
  asha = await app.signUp("9876543210", "Black Lotus Tattoo");
  kabir = await app.signUp("9123456789", "Kabir Ink");
});
after(() => app.stop());

/* A new request, with the client's browser and the artist's paths. */
async function newRoom(change = {}) {
  const client: Send = app.browser();
  const { data } = await client("POST", `/book/${asha.slug}`, { ...tattooRequest, ...change });
  const list = await asha.send("GET", "/enquiries");
  const id: string = list.data.enquiries[0].id;
  return { client, id, link: `/room/${data.room}`, desk: `/rooms/${id}` };
}

async function sendDesign(desk: string, change = {}) {
  const added = await asha.send("POST", `${desk}/photos`, photo("design"));
  const sent = await asha.send("POST", `${desk}/designs`, {
    ...place, photoId: added.data.added, bodyId: null, size: "8 cm", price: 8000, text: "First idea", ...change,
  });
  assert.equal(sent.status, 200, sent.data.message);
  return sent.data.posts.at(-1).number as number;
}

test("client and artist can chat, and see what is new", async () => {
  const { client, id, link, desk } = await newRoom({ phone: "9000000001" });
  const said = await client("POST", `${link}/messages`, { text: "Hello!" });
  assert.equal(said.status, 200);
  assert.equal(said.data.client, null, "the client's side never shows a saved name or number");
  assert.ok(!JSON.stringify(said.data).includes("9000000001"));

  assert.equal((await asha.send("GET", `/enquiries/${id}`)).data.enquiry.unread, 1);
  const inbox = (await asha.send("GET", "/chats")).data;
  assert.equal(inbox.unread, 1);
  assert.equal(inbox.chats[0].id, id);
  assert.deepEqual(inbox.chats[0].last, { author: "client", kind: "text", text: "Hello!" });
  assert.deepEqual((await kabir.send("GET", "/chats")).data, { chats: [], hasMore: false, unread: 0 });

  const seen = await asha.send("GET", desk);
  assert.equal(seen.data.posts[0].text, "Hello!");
  assert.equal(seen.data.client.name, "Riya Sharma");
  assert.equal((await asha.send("GET", "/chats/unread")).data.unread, 0);
  assert.equal((await client("GET", link)).data.seen, 1);

  // Nothing new: a tiny answer.
  const now = (await client("GET", link)).data;
  assert.deepEqual((await client("GET", `${link}?version=${now.version}`)).data, { version: now.version });
  assert.equal((await client("POST", `${link}/messages`, { text: "  " })).status, 400);
});

test("the inbox shows every chat, the newest message first", async () => {
  const older = await newRoom({ phone: "9000000011" });
  const newer = await newRoom({ phone: "9000000012" });
  const read = async (query = "") => (await asha.send("GET", `/chats${query}`)).data;
  const before = await read();
  assert.deepEqual(before.chats.slice(0, 2).map((chat: any) => [chat.id, chat.last]), [[newer.id, null], [older.id, null]]);
  await asha.send("POST", `${older.desk}/messages`, { text: "Good morning" });
  const first = await read("?amount=1");
  assert.equal(first.hasMore, true);
  assert.equal(first.chats[0].id, older.id);
  assert.equal(first.chats[0].last.author, "artist");
  assert.equal(first.chats[0].unread, 0);
  await asha.send("PATCH", `/enquiries/${newer.id}`, { status: "declined" });
  assert.ok(!(await read()).chats.some((chat: any) => chat.id === newer.id), "declined without a message");
  assert.equal((await app.browser()("GET", "/chats")).status, 401);
});

test("a client sees all their chats, and artists don't see each other", async () => {
  const { client, link, desk } = await newRoom({ phone: "9000000021" });
  const other = await client("POST", `/book/${kabir.slug}`, { ...tattooRequest, phone: "9000000021" });
  assert.equal(other.status, 201);

  await asha.send("POST", `${desk}/messages`, { text: "Which day suits you?" });
  const read = () => client("GET", `${link}/summary`);
  // The test browser keeps one cookie, so open this room again.
  await client("POST", `${link}/open`, { digits: "0021" });
  const { data } = await read();
  assert.equal(data.studioName, "Black Lotus Tattoo");
  assert.equal(data.unread, 1);
  assert.deepEqual(data.last, { author: "artist", kind: "text", text: "Which day suits you?" });
  assert.equal((await read()).data.unread, 1, "the list alone doesn't count as reading");
  assert.equal((await asha.send("GET", desk)).data.seen, 0);
  await client("GET", link);
  assert.equal((await read()).data.unread, 0);

  assert.ok(!JSON.stringify((await asha.send("GET", desk)).data).includes("Kabir"));
  assert.deepEqual((await app.browser()("GET", `${link}/summary`)).data, { needsDigits: true, studioName: "Black Lotus Tattoo" });

  // On a borrowed phone.
  const { setCookie } = await client("POST", `${link}/close`);
  assert.match(setCookie, /ink_room=;.*Path=\/api\/room\//);
  assert.equal((await read()).data.needsDigits, true);
});

test("the deposit: asked after a yes, paid by the client, confirmed by the artist", async () => {
  const setUp = (upiId: string, amount: number | null) => asha.send("PUT", "/studio/deposit", { upiId, amount });
  for (const wrong of ["asha", "asha@", "a b@okaxis", "asha@ok&am=1", "https://x@y"]) {
    assert.equal((await setUp(wrong, 500)).status, 400, wrong);
  }
  const { client, link, desk, id } = await newRoom({ phone: "9000000031" });
  assert.equal((await asha.send("POST", `${desk}/deposit`, { amount: 500 })).status, 400, "no UPI ID yet");
  const saved = await setUp("asha.ink@okaxis", 500);
  assert.equal(saved.data.studio.depositPaise, 50_000);
  assert.equal((await kabir.send("GET", "/me")).data.studio.upiId, "");
  assert.equal((await client("GET", link)).data.upiId, "", "nothing to pay yet");

  const design = await sendDesign(desk);
  const agreed = (await client("POST", `${link}/approve`, { design })).data;
  assert.deepEqual(agreed.posts.slice(-2).map((post: any) => [post.author, post.kind]), [["client", "approved"], ["artist", "deposit"]]);
  assert.equal(agreed.deposit.amountPaise, 50_000);
  assert.equal(agreed.upiId, "asha.ink@okaxis");
  const deposit = agreed.deposit.number;

  // The client can't confirm it, and other artists can't touch it.
  assert.equal((await client("POST", `${link}/deposit/answer`, { deposit, answer: "received" })).status, 404);
  assert.equal((await client("POST", `${link}/deposit`, { amount: 1 })).status, 404);
  assert.equal((await kabir.send("POST", `${desk}/deposit/answer`, { deposit, answer: "received" })).status, 404);
  assert.equal((await asha.send("POST", `${desk}/deposit`, { amount: 900 })).status, 409, "already asked");
  assert.equal((await asha.send("POST", `${desk}/deposit/answer`, { deposit, answer: "missing" })).status, 409);

  const pay = () => client("POST", `${link}/deposit/paid`, { deposit, note: "412345678901" });
  const paid = (await pay()).data;
  assert.equal(paid.deposit.state, "paid");
  assert.equal((await pay()).data.posts.length, paid.posts.length, "a second tap adds nothing");
  assert.equal((await asha.send("GET", `/enquiries/${id}`)).data.enquiry.deposit.note, "412345678901");

  const missing = (await asha.send("POST", `${desk}/deposit/answer`, { deposit, answer: "missing" })).data;
  assert.equal(missing.deposit.state, "asked");
  assert.equal(missing.deposit.isMissing, true);
  await pay();
  const done = (await asha.send("POST", `${desk}/deposit/answer`, { deposit, answer: "received" })).data;
  assert.equal(done.deposit.state, "received");
  assert.equal((await asha.send("POST", `${desk}/deposit/answer`, { deposit, answer: "waived" })).status, 409);

  // A new version after paying doesn't ask again.
  const second = await sendDesign(desk);
  assert.equal((await client("POST", `${link}/approve`, { design: second })).data.deposit.state, "received");

  // Never more than the price, and it can be dropped and asked again.
  const small = await newRoom({ phone: "9000000032" });
  const cheap = await sendDesign(small.desk, { price: 300 });
  const asked = (await small.client("POST", `${small.link}/approve`, { design: cheap })).data.deposit;
  assert.equal(asked.amountPaise, 30_000);
  await asha.send("POST", `${small.desk}/deposit/answer`, { deposit: asked.number, answer: "waived" });
  assert.equal((await small.client("GET", small.link)).data.upiId, "");
  assert.equal((await asha.send("POST", `${small.desk}/deposit`, { amount: 100 })).data.deposit.amountPaise, 10_000);
  await setUp("", null);
});

test("nobody else gets in", async () => {
  const { client, link, desk } = await newRoom({ phone: "9000000002" });
  const added = await client("POST", `${link}/photos`, photo("body"));
  const picture = `/photos/${added.data.added}`;
  const get = (path: string, cookie = "") => fetch(app.base + path, { headers: { cookie } });

  // The link without the digits shows only whose room it is.
  const stranger = app.browser();
  assert.deepEqual((await stranger("GET", link)).data, { needsDigits: true, studioName: "Black Lotus Tattoo" });
  assert.equal((await get(link + picture)).status, 403);
  assert.equal((await stranger("POST", `${link}/messages`, { text: "x" })).status, 403);
  assert.equal((await get(link + picture, "ink_room=9999999999999.made-up")).status, 403);

  // A pass for one room does not open another, and links can't be made up.
  const other = await newRoom({ phone: "9000000003" });
  assert.equal((await other.client("GET", link)).data.needsDigits, true);
  assert.equal((await other.client("GET", other.link + picture)).status, 404);
  const last = link.at(-1) === "A" ? "Q" : "A";
  assert.equal((await stranger("GET", link.slice(0, -1) + last)).status, 404);
  assert.equal((await stranger("GET", `/room/${"A".repeat(64)}`)).status, 404);

  // Other artists, and people without a login.
  for (const path of ["", picture]) assert.equal((await kabir.send("GET", desk + path)).status, 404);
  assert.equal((await kabir.send("POST", `${desk}/messages`, { text: "x" })).status, 404);
  assert.equal((await kabir.send("POST", `${desk}/unlock`)).status, 404);
  assert.equal((await get(desk)).status, 401);

  // The people it belongs to.
  const { setCookie } = await other.client("POST", `/book/${asha.slug}`, { ...tattooRequest, phone: "9000000002" });
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Path=\/api\/room\//);
  const response = await fetch(app.base + desk + picture, { headers: { cookie: await login() } });
  assert.equal(response.headers.get("content-type"), "image/jpeg");
  assert.match(response.headers.get("cache-control")!, /private/);
});

async function login() {
  const { setCookie } = await app.browser()("POST", "/auth/login", { phone: "9876543210", password: "correct-horse" });
  return setCookie.split(";")[0]!;
}

test("the 4 digits open the room, and can't be guessed", async () => {
  const { link, desk } = await newRoom({ phone: "9000004321" });
  const phone = app.browser();
  assert.equal((await phone("POST", `${link}/open`, { digits: "1111" })).status, 400);
  assert.equal((await phone("POST", `${link}/open`, { digits: "4321" })).status, 200);
  assert.equal((await phone("GET", link)).data.side, "client");

  const thief = app.browser();
  const tries = await Promise.all(["0001", "0002", "0003", "0004", "0005"].map((digits) => thief("POST", `${link}/open`, { digits })));
  assert.equal(tries.filter(({ status }) => status === 429).length, 1);
  assert.equal((await thief("POST", `${link}/open`, { digits: "4321" })).status, 429, "locked, even with the right digits");
  assert.equal((await phone("GET", link)).data.side, "client", "the real client stays in");

  assert.equal((await asha.send("GET", desk)).data.client.isLockedOut, true);
  assert.equal((await asha.send("POST", `${desk}/unlock`)).data.client.isLockedOut, false);
  assert.equal((await thief("POST", `${link}/open`, { digits: "4321" })).status, 200);
});

test("from a photo to an agreed design and price", async () => {
  const { client, id, link, desk } = await newRoom({ phone: "9000000005" });
  const body = (await client("POST", `${link}/photos`, photo("body"))).data.added;
  assert.equal((await client("POST", `${link}/photos`, photo("design"))).status, 403);
  assert.equal((await client("POST", `${link}/designs`, {})).status, 404);

  const first = await sendDesign(desk, { bodyId: body });
  const moved = { ...place, x: 0.7 };
  const change = await client("POST", `${link}/change`, { design: first, text: "", moved });
  assert.equal(change.data.posts.at(-1).design.x, 0.7);
  assert.equal(change.data.posts.at(-1).design.pricePaise, 800000);
  assert.equal((await client("POST", `${link}/change`, { design: first, text: "", moved: null })).status, 400);

  const second = await sendDesign(desk, { bodyId: body, price: 9500 });
  assert.equal((await client("POST", `${link}/approve`, { design: first })).status, 409, "an old version");
  await Promise.all([1, 2].map(() => client("POST", `${link}/approve`, { design: second })));
  const { posts } = (await client("GET", link)).data;
  assert.equal(posts.filter((post: any) => post.kind === "approved").length, 1, "two taps are one yes");

  const { enquiry } = (await asha.send("GET", `/enquiries/${id}`)).data;
  assert.equal(enquiry.design, "approved");
  assert.equal(enquiry.status, "quoted");
  assert.equal(enquiry.isDue, true);
  assert.equal(enquiry.quotes.length, 1);
  assert.equal(enquiry.quotes[0].amountPaise, 950000);
  assert.match(enquiry.quotes[0].message, /Hi Riya, this is Black Lotus Tattoo\. You approved your design for ₹9,500/);

  // What was agreed can't be changed in the database.
  await app.pglite.query("SELECT set_config('app.studio_id', (SELECT id::text FROM studios WHERE slug = $1), false)", [asha.slug]);
  await assert.rejects(app.pglite.query("UPDATE room_posts SET text = 'x'"), /permission denied/);
  await assert.rejects(app.pglite.query("DELETE FROM room_posts"), /permission denied/);
  await app.pglite.query("SELECT set_config('app.studio_id', '', false)");
});

test("photos can be deleted, and there is a limit", async () => {
  const { client, link, desk } = await newRoom({ phone: "9000000006" });
  const body = (await client("POST", `${link}/photos`, photo("body"))).data.added;
  const fromArtist = (await asha.send("POST", `${desk}/photos`, photo("other"))).data.added;
  assert.equal((await client("DELETE", `${link}/photos/${fromArtist}`)).status, 404);
  const deleted = await client("DELETE", `${link}/photos/${body}`);
  assert.ok(!deleted.data.photos.some(({ id }: any) => id === body));
  assert.equal((await asha.send("GET", `${desk}/photos/${body}`)).status, 404);
  assert.equal((await sendDesignTo(desk, body)).status, 409, "a deleted photo can't be used");

  const many = await Promise.all(Array.from({ length: 11 }, () => client("POST", `${link}/photos`, photo("other"))));
  assert.equal(many.filter(({ status }) => status === 200).length, 10);
  const text = Buffer.from("<svg onload=alert(1)>".repeat(20)).toString("base64");
  assert.equal((await asha.send("POST", `${desk}/photos`, { ...photo("other"), data: text })).status, 400);
});

async function sendDesignTo(desk: string, bodyId: string) {
  const added = await asha.send("POST", `${desk}/photos`, photo("design"));
  return asha.send("POST", `${desk}/designs`, { ...place, photoId: added.data.added, bodyId, size: "", price: null, text: "" });
}

test("a declined request closes the room for the client", async () => {
  const { client, id, link } = await newRoom({ phone: "9000000007" });
  await asha.send("PATCH", `/enquiries/${id}`, { status: "declined" });
  assert.equal((await client("POST", `${link}/messages`, { text: "Why?" })).status, 409);
  assert.equal((await client("GET", link)).data.status, "declined");
});

test("a link only works with our secret", () => {
  const ids = ["6f2b8a70-0d7e-4a58-9a35-2f3d1f1f7c11", "0b9f3f52-5c1a-4c39-8f0e-9a7c55aa0d22"] as const;
  const token = roomToken(...ids, "one");
  assert.deepEqual(readRoomToken(token, "one"), { studioId: ids[0], enquiryId: ids[1], link: 0 });
  assert.equal(readRoomToken(roomToken(...ids, "one", 3), "one")?.link, 3);
  assert.notEqual(roomToken(...ids, "one", 3), roomToken(...ids, "one", 4));
  assert.equal(readRoomToken(token, "two"), undefined);
  assert.equal(readRoomToken(`${token}=`, "one"), undefined);
});

test("paper turns white and the drawing stays", () => {
  const paint = (paper: number, ink: number) => {
    const data = new Uint8ClampedArray(20 * 20 * 4).fill(paper);
    data.fill(ink, (10 * 20 + 10) * 4, (10 * 20 + 11) * 4);
    return { data, width: 20, height: 20 };
  };
  const sheet = paint(205, 30);
  assert.equal(cleanPaper(sheet), true);
  assert.equal(sheet.data[0], 255);
  assert.ok(sheet.data[(10 * 20 + 10) * 4]! < 50);
  assert.equal(cleanPaper(paint(20, 200)), false, "a dark background stays as it is");
});

/* A light arm from x 60 to 140 in a dark photo of 200 by 200. */
function arm(isEverywhere = false) {
  const data = new Uint8ClampedArray(200 * 200 * 4).fill(255);
  for (let y = 0; y < 200; y += 1) {
    for (let x = 0; x < 200; x += 1) {
      const isSkin = isEverywhere || (x >= 60 && x < 140);
      data.set(isSkin ? [205, 150, 118] : [70, 84, 92], (y * 200 + x) * 4);
    }
  }
  return { data, width: 200, height: 200 };
}

test("the design finds the arm and bends around it", () => {
  const skin = arm();
  const limb = findLimb(skin, 90, 100)!;
  const middle = Math.abs((limb.left.at + limb.right.at) / 2) * Math.abs(limb.across[0]);
  assert.ok(Math.abs(middle - 10) <= 2, "the middle of the arm is 10 pixels away");
  assert.ok(Math.abs(limb.right.at - limb.left.at - 80) <= 4, "the arm is 80 pixels wide");
  assert.equal(findLimb(arm(true), 100, 100), undefined, "a back without edges stays flat");

  const patch = arm(true);
  for (let y = 0; y < 200; y += 1) for (let x = 0; x < 200; x += 1) if (Math.hypot(x - 100, y - 100) > 50) patch.data.set([70, 84, 92], (y * 200 + x) * 4);
  assert.equal(findLimb(patch, 100, 100), undefined, "a round patch of light is not an arm");

  // Black lines on white paper, 10 pixels apart on flat skin.
  const design = { data: new Uint8ClampedArray(120 * 40 * 4).fill(255), width: 120, height: 40 };
  for (let y = 0; y < 40; y += 1) for (let x = 5; x < 120; x += 10) for (let w = 0; w < 3; w += 1) design.data.set([0, 0, 0, 255], (y * 120 + x + w) * 4);
  const lines = (curve: number) => {
    const part = paintInk({ skin, soft: skin, design, limb: findLimb(skin, 100, 100), at: { x: 0.5, y: 0.5, width: 0.6, angle: 0, curve } });
    const row = Math.floor(part.height / 2);
    const inked: number[] = [];
    for (let x = 0; x < part.width; x += 1) if (part.data[(row * part.width + x) * 4 + 3]! > 60) inked.push(x + part.left);
    return { inked, starts: inked.filter((x) => !inked.includes(x - 1)) };
  };
  const flat = lines(0);
  const bent = lines(1);
  assert.ok(flat.inked.some((x) => x < 58), "flat goes over the edge");
  assert.ok(bent.inked.every((x) => x >= 57 && x <= 143), "ink stays on the arm");
  const gaps = bent.starts.slice(1).map((x, index) => x - bent.starts[index]!);
  assert.ok(gaps[0]! < gaps[Math.floor(gaps.length / 2)]!, "lines get closer at the edge");
});

test("ink stays on the skin and bends smoothly while it is dragged", () => {
  const design = { data: new Uint8ClampedArray(40 * 40 * 4).fill(0), width: 40, height: 40 };
  const pale = arm();
  // The same arm on deep skin, with another hand touching it from the right.
  const deep = arm();
  for (let at = 0; at < deep.data.length; at += 4) for (let color = 0; color < 3; color += 1) deep.data[at + color]! *= [0.42, 0.38, 0.35][color]!;
  for (let y = 130; y < 170; y += 1) for (let x = 140; x < 200; x += 1) deep.data.set([84, 56, 41], (y * 200 + x) * 4);
  for (const skin of [pale, deep]) {
    let before: number | undefined;
    for (let x = 48; x <= 130; x += 2) {
      const { limb, skin: body } = findBody(skin, x, 80);
      assert.ok(body && limb && limb.hold! > 0.9, `the arm is found from ${x}`);
      const middle = (x + ((limb.left.at + limb.right.at) / 2) * limb.across[0]);
      assert.ok(Math.abs(middle - 100) < 3, `the middle stays in the middle: ${middle}`);
      if (before !== undefined) assert.ok(Math.abs(middle - before) < 1, "without jumps");
      before = middle;
    }
    const { limb, skin: body } = findBody(skin, 62, 80);
    for (const curve of [0, 1]) {
      const part = paintInk({ skin, soft: skin, design, limb, body, at: { x: 62 / 200, y: 0.4, width: 0.3, angle: 0, curve } });
      for (let row = 0; row < part.height; row += 1) {
        for (let x = 0; x < part.width; x += 1) if (x + part.left < 57) assert.ok(part.data[(row * part.width + x) * 4 + 3]! < 60, "nothing on the wall");
      }
    }
  }
  const back = findBody(arm(true), 100, 100);
  assert.equal(back.limb, undefined, "a back stays flat");
  assert.ok(back.skin!.data.every((value) => value === 1), "and is skin everywhere");
  const grey = { width: 200, height: 200, data: arm().data.map((_, at) => (at % 4 === 3 ? 255 : 128)) };
  assert.equal(findBody(grey, 100, 100).skin, undefined, "a photo without colour has no outline, so nothing is hidden");
});

/* A black ring on white paper, with a small dot next to it. */
function ring() {
  const data = new Uint8ClampedArray(100 * 100 * 4).fill(255);
  for (let y = 0; y < 100; y += 1) {
    for (let x = 0; x < 100; x += 1) {
      const far = Math.hypot(x - 50, y - 50);
      if ((far > 27 && far < 31) || (x === 8 && y === 8)) data.set([0, 0, 0], (y * 100 + x) * 4);
    }
  }
  return { data, width: 100, height: 100 };
}

test("a design can be redrawn with other ink and techniques", () => {
  const at = (drawing: { data: Uint8ClampedArray }, x: number, y: number) => [...drawing.data.slice((y * 100 + x) * 4, (y * 100 + x) * 4 + 3)];
  const inkOf = (drawing: { data: Uint8ClampedArray }) => drawing.data.reduce((sum, value) => sum + 255 - value, 0);
  const plain = ring();

  const [red, green] = at(redraw(plain, { ink: "red" }, 0).color, 50, 21);
  assert.ok(red! > 150 && green! < 60, "the line is red");
  const filled = redraw(plain, { fill: "blue" }, 0).color;
  assert.ok(at(filled, 50, 50)[2]! > at(filled, 50, 50)[0]! + 40, "blue inside the ring");
  assert.deepEqual(at(filled, 3, 50), [255, 255, 255], "no colour outside");
  assert.ok(inkOf(redraw(plain, { line: "bold" }, 0).color) > inkOf(plain));
  assert.ok(inkOf(redraw(plain, { line: "fine" }, 0).color) < inkOf(plain));
  const lines = redraw(plain, { shade: "lines" }, 0).color;
  assert.deepEqual(at(lines, 8, 8), [255, 255, 255], "the dot is gone");
  assert.ok(at(lines, 50, 21)[0]! < 20, "the line stays");
  const white = redraw(plain, { ink: "white" }, 0);
  assert.equal(inkOf(white.color), 0);
  const shaded = redraw(plain, { shade: "soft" }, 0).color;
  assert.ok(at(shaded, 50, 24)[0]! < at(shaded, 50, 50)[0]!, "shading fades away from the line");
  assert.deepEqual(at(shaded, 50, 90), [255, 255, 255], "no shading outside");
  assert.ok(at(white.pale!, 50, 21)[0]! < 20);
});

test("ink looks like ink in skin", () => {
  const skin = arm(true);
  const sheet = (color: [number, number, number]) => {
    const data = new Uint8ClampedArray(60 * 60 * 4).fill(255);
    for (let at = 0; at < data.length; at += 4) data.set(color, at);
    return { data, width: 60, height: 60 };
  };
  const inked = (color: [number, number, number], age: "fresh" | "healed" | "old" = "healed") => {
    const part = paintInk({ skin, soft: skin, design: settle(sheet(color), age), age, limb: undefined, at: { x: 0.5, y: 0.5, width: 0.3, angle: 0 } });
    const sum = [0, 0, 0];
    let count = 0;
    for (let at = 0; at < part.data.length; at += 4) {
      if (part.data[at + 3]! < 250) continue;
      count += 1;
      for (let color = 0; color < 3; color += 1) sum[color]! += part.data[at + color]!;
    }
    return sum.map((value) => value / count) as [number, number, number];
  };
  const black = inked([0, 0, 0]);
  assert.ok(Math.max(...black) < 45, `solid black is dark: ${black}`);
  assert.ok(black[0] / black[2] < 1.2, "and not brown");
  const grey = inked([140, 140, 140]);
  assert.ok(grey[0] / grey[2] > 1.4, "light shading keeps the colour of the skin");
  const yellow = inked([250, 200, 40]);
  assert.ok(yellow[0] > 180 && yellow[2] < 60, `yellow is bright: ${yellow}`);
  assert.ok(inked([0, 0, 0], "old")[0] > black[0] + 10, "old ink is paler");
  const light = paintInk({ skin, soft: skin, design: sheet([0, 0, 0]), limb: undefined, at: { x: 0.5, y: 0.5, width: 0.3, angle: 0, strength: 0.3 } });
  assert.ok(light.data[(Math.floor(light.height / 2) * light.width + Math.floor(light.width / 2)) * 4]! < 205 * 0.5, "the lightest ink still looks like ink");
});

test("a photo becomes black and grey realism", () => {
  // A soft grey ball with a small light in its dark side, on white paper.
  const data = new Uint8ClampedArray(200 * 200 * 4).fill(255);
  for (let y = 0; y < 200; y += 1) {
    for (let x = 0; x < 200; x += 1) {
      if (Math.hypot(x - 100, y - 100) > 80) continue;
      const value = Math.hypot(x - 140, y - 100) < 3 ? 250 : 190 - (x - 20) * 0.7;
      data.set([value, value, value], (y * 200 + x) * 4);
    }
  }
  const { color, pale } = redraw({ data, width: 200, height: 200 }, { shade: "real" }, 0);
  const at = (from: { data: Uint8ClampedArray }, x: number, y: number) => from.data[(y * 200 + x) * 4]!;
  assert.ok(at(color, 172, 100) < 60, "the dark side is black");
  assert.ok(at(color, 40, 100) > 200, "the light side is nearly bare skin");
  assert.equal(at(color, 5, 5), 255);
  assert.ok(at(pale!, 5, 5) === 255 && at(pale!, 60, 100) === 255, "white ink only in small lights");
});

test("the ink and the details of the work are saved with the design", async () => {
  const { desk } = await newRoom({ phone: "9000000077" });
  for (const [ink] of INKS) await sendDesign(desk, { ink });
  for (const [fill] of FILLS) await sendDesign(desk, { fill });
  for (const [shade] of SHADES) await sendDesign(desk, { shade });
  const work = { style: "Dotwork", needles: "3RL", sessions: 2, hours: 4.5, line: "fine", shade: "dots", strength: 0.9, isFlipped: true };
  await sendDesign(desk, work);
  const { design } = (await asha.send("GET", desk)).data.posts.at(-1);
  for (const [key, value] of Object.entries(work)) assert.equal(design[key], value, key);
  const wrong = await asha.send("POST", `${desk}/designs`, { ...design, price: null, ink: "gold" });
  assert.equal(wrong.status, 400);

  await sendDesign(desk, { photoCm: 21.25 });
  assert.equal((await asha.send("GET", desk)).data.posts.at(-1).design.photoCm, 21.25);
  for (const photoCm of [0, -3, 5000, "20"]) assert.equal((await asha.send("POST", `${desk}/designs`, { ...design, price: null, photoCm })).status, 400);

  const { isGrey, ink } = withInk({ ...design, ink: undefined, isGrey: true }) as any;
  assert.deepEqual([isGrey, ink], [undefined, "grey"], "an older black and grey design stays grey");
});

test("several designs lie on one photo, in the artist's own colours", async () => {
  const { client, link, desk } = await newRoom({ phone: "9000000071" });
  const add = async () => (await asha.send("POST", `${desk}/photos`, photo("design"))).data.added as string;
  const [text, moon] = [await add(), await add()];
  const more = [{ ...place, photoId: text, ink: "#c2185b" }, { ...place, x: 0.2, photoId: moon, fill: "#00aa99" }];
  const design = await sendDesign(desk, { ink: "#102030", more });
  const seen = (await client("GET", link)).data.posts.at(-1).design;
  assert.equal(seen.ink, "#102030");
  assert.deepEqual(seen.more.map((one: any) => [one.photoId, one.ink ?? one.fill]), [[text, "#c2185b"], [moon, "#00aa99"]]);

  // The client moves one of them. The colours and pictures stay.
  const moved = { ...place, more: [{ ...place, y: 0.9 }, { ...place, x: 0.2, ink: "red", photoId: text }] };
  const changed = (await client("POST", `${link}/change`, { design, text: "", moved })).data.posts.at(-1).design;
  assert.deepEqual(changed.more.map((one: any) => [one.photoId, one.x, one.y, one.ink]), [[text, 0.5, 0.9, "#c2185b"], [moon, 0.2, 0.4, undefined]]);

  const send = (change: object) => asha.send("POST", `${desk}/designs`, { ...place, photoId: text, bodyId: null, size: "", price: null, text: "", ...change });
  const body = (await asha.send("POST", `${desk}/photos`, photo("body"))).data.added;
  assert.equal((await send({ more: [{ ...place, photoId: body }] })).status, 400, "a body photo is no design");
  assert.equal((await send({ more: Array(6).fill({ ...place, photoId: text }) })).status, 400, "too many");
  for (const ink of ["#12345", "url(x)", "#12345g", "pinkish"]) assert.equal((await send({ ink })).status, 400, ink);
});

test("own colours are used, and very light ones become white ink", () => {
  const [width, height] = [60, 60];
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let at = 0; at < width * height; at += 1) {
    const [x, y] = [at % width, Math.floor(at / width)];
    const isLine = Math.max(Math.abs(x - 30), Math.abs(y - 30)) <= 18 && Math.max(Math.abs(x - 30), Math.abs(y - 30)) >= 15;
    if (isLine) data.fill(0, at * 4, at * 4 + 3);
  }
  const drawing = { data, width, height };
  const [line, middle] = [(30 * width + 13) * 4, (30 * width + 30) * 4];
  const own = redraw(drawing, { ink: "#1060c0", fill: "#ffc0cb" }, 0).color.data;
  assert.deepEqual([...redraw(drawing, { ink: "#1060c0" }, 0).color.data.slice(line, line + 3)], [16, 96, 192]);
  assert.ok(own[middle]! > own[middle + 1]! + 15, "pink inside");
  const light = redraw(drawing, { fill: "#fffff0" }, 0);
  assert.equal(light.color.data[middle], 255);
  assert.ok(light.pale!.data[middle]! < 160, "white ink inside");
  assert.equal(light.pale!.data[line], 255, "but not over the lines");
  assert.ok(redraw(drawing, { ink: "#ffffff" }, 0).pale!.data[line]! < 5);
});

test("zoom keeps the point under the finger, and the photo in its frame", () => {
  const point = { x: 0.7, y: 0.3 };
  const near = zoomAt(WHOLE, point, 3);
  assert.equal(near.scale, 3);
  const same = onPhoto(near, point);
  assert.ok(Math.abs(same.x - 0.7) < 1e-9 && Math.abs(same.y - 0.3) < 1e-9);
  assert.deepEqual(zoomAt(near, { x: 0.1, y: 0.9 }, 0.01), WHOLE);
  assert.equal(zoomAt(near, point, 100).scale, 6);
  assert.deepEqual(pan(near, 9, -9), { scale: 3, x: 0, y: -2 });
});

test("photos sent with a request go to that artist only", async () => {
  const { client, id, link } = await newRoom({ phone: "9000000031" });
  assert.deepEqual((await asha.send("GET", `/enquiries/${id}`)).data.enquiry.clientPhotos, []);
  const sent = await client("POST", `${link}/photos`, photo("other"));
  assert.equal(sent.status, 200, sent.data.message);
  const { enquiry } = (await asha.send("GET", `/enquiries/${id}`)).data;
  assert.deepEqual(enquiry.clientPhotos, [sent.data.added]);
  assert.equal(enquiry.unread, 1);
  assert.equal((await kabir.send("GET", `/rooms/${id}/photos/${sent.data.added}`)).status, 404);
  assert.equal((await app.browser()("POST", `${link}/photos`, photo("other"))).status, 403, "a link alone is not enough");
});

test("the camera keeps the tattoo on its spot while the arm moves", () => {
  // Skin with a few veins and moles, seen from a place that moves, turns and comes closer.
  const seen = (x: number, y: number) =>
    170 + 14 * Math.sin(x / 9 + Math.sin(y / 17) * 2) + 10 * Math.cos(y / 13 + x / 31) - 60 * Math.exp(-((x - 12) ** 2 + (y + 9) ** 2) / 12) - 50 * Math.exp(-((x + 25) ** 2 + (y - 20) ** 2) / 9);
  const [width, height] = [200, 260];
  const picture = (at: { x: number; y: number; size: number; angle: number }, isDark = false) => {
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    const [cos, sin] = [Math.cos(at.angle), Math.sin(at.angle)];
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const [dx, dy] = [(x - at.x) / at.size, (y - at.y) / at.size];
        const value = isDark ? 40 + ((x * 7 + y * 13) % 9) : seen(cos * dx + sin * dy, cos * dy - sin * dx) * (1 - at.angle * 0.3);
        data.fill(value, (y * width + x) * 4, (y * width + x) * 4 + 3);
      }
    }
    return { data, width, height };
  };
  const place = (time: number) => ({ x: 100 + 25 * Math.sin(time / 9), y: 130 + 20 * Math.sin(time / 13), size: 1 + 0.35 * Math.sin(time / 19), angle: 0.4 * Math.sin(time / 15) });
  const tracker = createTracker();
  tracker.start(picture(place(0)), { x: 100, y: 130, size: 50, angle: 10 });
  for (let time = 1; time <= 40; time += 1) {
    const real = place(time);
    const found = tracker.next(picture(real));
    assert.ok(found, `lost at ${time}`);
    assert.ok(Math.hypot(found.x - real.x, found.y - real.y) < 1.5, `${time}: ${found.x}, ${found.y} instead of ${real.x}, ${real.y}`);
    assert.ok(Math.abs(found.size / 50 / real.size - 1) < 0.04);
    assert.ok(Math.abs(found.angle - 10 - (real.angle * 180) / Math.PI) < 1.5);
  }
  assert.equal(tracker.next(picture(place(40), true)), undefined); // Something else before the camera
});

test("small tattoos get clear lines and smooth shading instead of specks", () => {
  const [width, height] = [120, 60];
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const set = (x: number, y: number, value: number) => data.fill(value, (y * width + x) * 4, (y * width + x) * 4 + 3);
  for (let y = 0; y < height; y += 1) for (let x = 60; x < width; x += 1) if ((x * 5 + y * 3) % 7 < 2) set(x, y, 130); // Dots
  for (let y = 0; y < height; y += 1) set(20, y, 60);
  const made = crisp({ data, width, height }).data;
  const at = (x: number, y: number) => made[(y * width + x) * 4]!;
  const dots = Array.from({ length: 30 }, (_, index) => at(75 + index, 30));
  assert.ok(Math.max(...dots) - Math.min(...dots) < 40); // Before: 125
  assert.ok(at(20, 30) < 60 && at(24, 30) > 240);
  const large = { data: new Uint8ClampedArray(400 * 4).fill(90), width: 400, height: 1 };
  assert.equal(crisp(large), large);
});

test("a measured photo gives the design its real size", async () => {
  const photos = [{ id: "a", author: "artist", kind: "design", width: 400, height: 200 }] as const;
  const body = { id: "b", author: "client", kind: "body", width: 1000, height: 1500 } as const;
  const layer = { photoId: "a", x: 0.5, y: 0.5, width: 0.4, angle: 90 };
  assert.equal(realSize([layer], [...photos], body, 21.25), "8.5 × 4.3 cm"); // Measured along itself
  assert.equal(realSize([layer, { ...layer, y: 0.8 }], [...photos], body, 50), "10 × 43 cm");
  assert.equal(realSize([layer], [...photos], body, null), "");
});

test("empty paper around a drawing doesn't count for its size", () => {
  const [width, height] = [200, 100];
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  assert.deepEqual(drawnPart({ data, width, height }), { left: 0, top: 0, width, height });
  for (let y = 30; y < 70; y += 1) for (let x = 60; x < 160; x += 1) data.fill(20, (y * width + x) * 4, (y * width + x) * 4 + 3);
  data.fill(20, 0, 3); // Dust in the corner
  const { left, top, ...size } = drawnPart({ data, width, height });
  assert.ok(left >= 55 && left < 60 && top >= 25 && top < 30);
  assert.ok(size.width > 100 && size.width < 112 && size.height > 40 && size.height < 52);
});
