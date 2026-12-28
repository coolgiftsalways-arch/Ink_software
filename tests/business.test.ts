/* The plan, the admin panel, alerts, clients, consent, reviews and photo storage. */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

import { pushKeys } from "../server/alerts.ts";
import { indiaDay } from "../server/time.ts";
import { booking, finishPage, startApp, tattooRequest } from "./helpers.ts";

const realFetch = globalThis.fetch;
/* A small Razorpay: payment links, and orders from before there were links. */
interface Link { id: string; short_url: string; status: string; amount: number; amount_paid: number; currency: string; payments: { payment_id: string }[] | null }
const links = new Map<string, Link>();
const payLink = (url: string, payment: string, amount = 49900, status = "paid") =>
  Object.assign([...links.values()].find((link) => link.short_url === url)!, { status, amount_paid: amount, payments: [{ payment_id: payment }] });
const orders = new Map<string, { id: string; status: string; amount: number; currency: string }[]>();
let captures = 0;
let isDown = false;
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (!url.startsWith("https://api.razorpay.com/v1")) return realFetch(input, init);
  assert.equal(new Headers(init?.headers).get("Authorization"), `Basic ${btoa("rzp_test_1:secret")}`);
  if (isDown) return Response.json({ error: { description: "down" } }, { status: 500 });
  const [, thing, id, action] = new URL(url).pathname.replace("/v1", "").split("/");
  if (thing === "payment_links" && !id) {
    const body = JSON.parse(String(init!.body));
    assert.equal(body.amount, 49900);
    assert.deepEqual(body.notify, { sms: false, email: false });
    const made = `plink_${links.size + 1}`;
    links.set(made, { id: made, short_url: `https://rzp.io/i/${made}`, status: "created", amount: body.amount, amount_paid: 0, currency: "INR", payments: null });
    return Response.json(links.get(made));
  }
  if (thing === "payment_links") return Response.json(links.get(id!));
  if (thing === "orders") return Response.json({ items: orders.get(id!) });
  const paid = [...orders.values()].flat().find((item) => item.id === id)!;
  assert.equal(action, "capture");
  captures += 1;
  paid.status = "captured";
  return Response.json(paid);
};

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "ink-photos-"));
let app: Awaited<ReturnType<typeof startApp>>;
let asha: Awaited<ReturnType<typeof app.signUp>>;
let kabir: Awaited<ReturnType<typeof app.signUp>>;
let owner: Awaited<ReturnType<typeof app.signUp>>;
before(async () => {
  app = await startApp({}, {
    razorpay: { keyId: "rzp_test_1", keySecret: "secret" },
    admin: { email: "owner@example.com", password: "a long password" },
    adminPhones: ["919800000009"],
    photoFolder: folder,
  });
  asha = await app.signUp("9800000001", "Asha Ink");
  kabir = await app.signUp("9800000002", "Kabir Tattoo");
  owner = await app.signUp("9800000009", "Site Owner");
});
after(async () => {
  globalThis.fetch = realFetch;
  await app.stop();
  fs.rmSync(folder, { recursive: true });
});

const days = (iso: string) => (Date.parse(iso) - Date.now()) / 86_400_000;
const endPlan = (name: string) =>
  app.pglite.exec(`UPDATE studio_plans SET trial_ends_at = now() - interval '1 day', paid_until = NULL
    WHERE studio_id = (SELECT id FROM studios WHERE name = '${name}')`);
const JPEG = Buffer.concat([Buffer.from("ffd8ffe0", "hex"), Buffer.alloc(400, 7)]).toString("base64");

/* A client whose tattoo is booked, or done. */
async function booked(artist: typeof asha, phone: string, isDone = false, name = "Riya Sharma") {
  const client = app.browser();
  const sent = await client("POST", `/book/${artist.slug}`, { ...tattooRequest, phone, name });
  const room = `/room/${sent.data.room}`;
  const { data } = await artist.send("GET", "/enquiries");
  const { id } = data.enquiries[0];
  await artist.send("POST", `/enquiries/${id}/quotes`, { amount: 8000, offeredDate: "", offeredTime: "", message: "Hi", followUp: "none" });
  await artist.send("PUT", `/enquiries/${id}/booking`, booking());
  if (isDone) assert.equal((await artist.send("PATCH", `/enquiries/${id}`, { status: "completed" })).status, 200);
  return { client, room, id };
}

test("every artist starts with 15 free days", async () => {
  const { plan } = (await asha.send("GET", "/me")).data;
  assert.equal(plan.state, "trial");
  assert.ok(days(plan.until) > 14.9 && days(plan.until) <= 15);
  assert.equal(plan.pricePaise, 49900);
});

test("after the trial an artist can read, chat and delete, but not go on", async () => {
  const { client, room, id } = await booked(asha, "98200 10001");
  await endPlan("Asha Ink");
  assert.equal((await asha.send("GET", "/me")).data.plan.state, "over");
  assert.equal((await asha.send("GET", `/enquiries/${id}`)).status, 200);
  assert.equal((await asha.send("PATCH", `/enquiries/${id}`, { status: "completed" })).status, 402);
  assert.equal((await asha.send("PUT", "/portfolio", {})).status, 402);
  assert.equal((await asha.send("POST", `/rooms/${id}/designs`, {})).status, 402);
  assert.equal((await asha.send("POST", `/rooms/${id}/messages`, { text: "Hello" })).status, 200);
  // The client notices nothing.
  assert.equal((await client("POST", `${room}/messages`, { text: "Hi" })).status, 200);
  assert.equal((await app.browser()("POST", `/book/${asha.slug}`, { ...tattooRequest, phone: "98200 10002" })).status, 201);
});

test("a payment adds one month, once, and only if Razorpay has the money", async () => {
  const { data } = await asha.send("POST", "/plan/pay");
  assert.deepEqual(Object.keys(data), ["url"]); // Razorpay's page, and no keys
  assert.match(data.url, /^https:\/\/rzp\.io\//);
  assert.equal((await asha.send("POST", "/plan/check")).data.plan.state, "over");
  // Tapping again opens the same page, so nobody pays two of them.
  assert.equal((await asha.send("POST", "/plan/pay")).data.url, data.url);

  payLink(data.url, "pay_1", 49900, "expired");
  assert.equal((await asha.send("POST", "/plan/check")).data.plan.state, "over");
  payLink(data.url, "pay_1", 100); // Not the whole price
  assert.equal((await asha.send("POST", "/plan/check")).data.plan.state, "over");
  payLink(data.url, "pay_1");

  const both = await Promise.all([asha.send("POST", "/plan/check"), asha.send("POST", "/plan/check")]);
  for (const { data: now } of both) assert.equal(now.plan.state, "paid");
  const { plan, payments } = (await asha.send("GET", "/plan")).data;
  assert.ok(days(plan.until) > 27 && days(plan.until) < 32);
  assert.equal(payments.length, 1);
  assert.equal(payments[0].paymentId, "pay_1");
  assert.equal((await kabir.send("GET", "/plan")).data.payments.length, 0);
  assert.equal((await asha.send("PUT", "/studio/deposit", { upiId: "", amount: null })).status, 200);
});

test("paying again after a lost answer uses the money that arrived", async () => {
  const { data } = await kabir.send("POST", "/plan/pay");
  payLink(data.url, "pay_2");
  const again = await kabir.send("POST", "/plan/pay");
  assert.equal(again.data.url, undefined);
  assert.equal(again.data.plan.state, "paid");
  assert.ok(days(again.data.plan.until) > 42); // The free days are not lost
});

test("a payment from before there were links still counts", async () => {
  orders.set("order_old", [{ id: "pay_old", status: "authorized", amount: 49900, currency: "INR" }]);
  const { rows } = await app.pglite.query<{ id: string }>("SELECT id FROM studios WHERE name = 'Kabir Tattoo'");
  await app.pglite.exec(`BEGIN; SELECT set_config('app.studio_id', '${rows[0]!.id}', true);
    INSERT INTO payments (studio_id, order_id, amount_paise, plan) VALUES ('${rows[0]!.id}', 'order_old', 49900, 'month'); COMMIT`);
  assert.equal((await kabir.send("POST", "/plan/check")).data.payments.length, 2);
  assert.equal(captures, 1);
});

test("when Razorpay is down, the plan page still opens", async () => {
  await asha.send("POST", "/plan/pay");
  isDown = true;
  assert.equal((await asha.send("GET", "/plan")).status, 200);
  assert.equal((await asha.send("POST", "/plan/pay")).status, 502);
  isDown = false;
});

test("the owner logs in with an email and password", async () => {
  const send = app.browser();
  const login = (email: string, password: string) => send("POST", "/admin/login", { email, password });
  assert.equal((await login("owner@example.com", "wrong password")).status, 401);
  assert.equal((await login("somebody@example.com", "a long password")).status, 401);
  assert.equal((await send("GET", "/admin")).status, 401);

  assert.equal((await login(" Owner@Example.com ", "a long password")).status, 200);
  const { status, data } = await send("GET", "/admin");
  assert.equal(status, 200);
  const { id } = data.artists.find((artist: any) => artist.name === "Kabir Tattoo");
  assert.equal((await send("POST", `/admin/artists/${id}`, { action: "give_days", days: 1 })).status, 200);
  for (const url of ["/me", "/enquiries", "/clients"]) assert.equal((await send("GET", url)).status, 401);

  assert.equal(data.monthPaise, data.totalPaise); // Every payment in these tests is from today

  await send("POST", "/admin/logout");
  assert.equal((await send("GET", "/admin")).status, 401);
});

test("an invented admin login, or a short password, opens nothing", async () => {
  const later = Date.now() + 1e9;
  for (const Cookie of ["ink_admin=", `ink_admin=${later}.`, `ink_admin=${later}.abc`]) {
    assert.equal((await fetch(`${app.base}/admin`, { headers: { Cookie } })).status, 401);
  }
  const weak = await startApp({}, { admin: { email: "owner@example.com", password: "short" } });
  assert.equal((await weak.browser()("POST", "/admin/login", { email: "owner@example.com", password: "short" })).status, 503);
  await weak.stop();
});

test("only the owner of the site sees the admin panel, without clients", async () => {
  assert.equal((await asha.send("GET", "/admin")).status, 404);
  assert.equal((await app.browser()("GET", "/admin")).status, 401);
  assert.equal((await asha.send("GET", "/me")).data.isAdmin, false);
  assert.equal((await owner.send("GET", "/me")).data.isAdmin, true);
  const { data } = await owner.send("GET", "/admin");
  assert.equal(data.artists.length, 3);
  const row = data.artists.find((artist: any) => artist.name === "Asha Ink");
  assert.equal(row.enquiries, 2);
  assert.equal(row.phone, "919800000001");
  assert.equal(data.totalPaise, 3 * 49900);
  assert.equal(data.setup.payments, "test");
  assert.ok(!JSON.stringify(data).includes("Riya"));
  assert.ok(!JSON.stringify(data).includes("98200"));
  await assert.rejects(app.pglite.query("SELECT * FROM admin_totals()"));
  assert.equal((await app.pglite.query("SELECT * FROM payments")).rows.length, 0);
});

test("the owner can give days and block a fake account", async () => {
  const fake = await app.signUp("9800000003", "Fake Artist");
  const id = (await owner.send("GET", "/admin")).data.artists.find((artist: any) => artist.name === "Fake Artist").id;
  assert.equal((await fake.send("POST", `/admin/artists/${id}`, { action: "give_days", days: 30 })).status, 404);
  const { data } = await owner.send("POST", `/admin/artists/${id}`, { action: "give_days", days: 30 });
  assert.ok(days(data.artists.find((artist: any) => artist.id === id).until) > 44);

  assert.equal((await owner.send("POST", `/admin/artists/${id}`, { action: "block" })).status, 200);
  assert.equal((await fake.send("GET", "/me")).status, 401);
  assert.equal((await app.browser()("POST", "/auth/login", { phone: "9800000003", password: "correct-horse" })).status, 403);
  assert.equal((await app.browser()("GET", `/book/${fake.slug}`)).status, 404);
  assert.equal((await app.browser()("POST", `/book/${fake.slug}`, tattooRequest)).status, 404);
  assert.equal((await app.browser()("GET", "/artists")).status, 200);

  await owner.send("POST", `/admin/artists/${id}`, { action: "unblock" });
  assert.equal((await app.browser()("POST", "/auth/login", { phone: "9800000003", password: "correct-horse" })).status, 200);
  const own = (await owner.send("GET", "/admin")).data.artists.find((artist: any) => artist.name === "Site Owner").id;
  assert.equal((await owner.send("POST", `/admin/artists/${own}`, { action: "block" })).status, 400);
});

test("a new request and message reach the artist's devices, and nobody else's", async () => {
  const web = (name: string) => ({
    kind: "web",
    address: `https://fcm.googleapis.com/fcm/send/${name}`,
    keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) },
  });
  assert.equal((await asha.send("POST", "/alerts", web("asha"))).status, 201);
  assert.equal((await kabir.send("POST", "/alerts", web("gone"))).status, 201);
  // The server must not be sent to other addresses.
  for (const address of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://evil.test/x", "https://fcm.googleapis.com.evil.test/x", "https://fcm.googleapis.com:8080/x"]) {
    assert.equal((await asha.send("POST", "/alerts", { ...web("x"), address })).status, 400);
  }
  app.pushed.length = 0;
  const { client, room, id } = await booked(asha, "98200 10003");
  await client("POST", `${room}/messages`, { text: "My secret idea" });
  await asha.send("POST", `/rooms/${id}/messages`, { text: "Mine" });
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.deepEqual(app.pushed.map(({ alert }) => alert.title).sort(), ["New message from Riya", "New request from Riya"]);
  assert.ok(app.pushed.every(({ to }) => to.endsWith("asha")));
  assert.ok(!JSON.stringify(app.pushed).includes("secret"));

  // A browser that is gone is forgotten, and logging out ends alerts.
  await kabir.send("POST", "/alerts/test");
  assert.equal((await kabir.send("GET", "/alerts")).data.address, null);
  const phone = app.browser();
  await phone("POST", "/auth/login", { phone: "9800000001", password: "correct-horse" });
  assert.equal((await phone("POST", "/alerts", { kind: "app", address: "ExponentPushToken[abcdefghijklmnop]" })).status, 201);
  await phone("POST", "/auth/logout");
  app.pushed.length = 0;
  await asha.send("POST", "/alerts/test");
  assert.equal(app.pushed.length, 1);
});

test("the key for alerts is always the same and valid", () => {
  const { publicKey, privateKey } = pushKeys("secret");
  assert.deepEqual(pushKeys("secret"), { publicKey, privateKey });
  assert.equal(Buffer.from(publicKey, "base64url").length, 65);
  assert.equal(Buffer.from(privateKey, "base64url").length, 32);
});

const signature = `M10 10${"L20 20".repeat(6)}`;
const signed = (text: string, change = {}) => ({
  legalName: "Riya Sharma",
  birthDate: "1998-04-02",
  emergency: "",
  answers: [false, false, false, false, false, false],
  notes: "",
  agreed: true,
  signature,
  text,
  ...change,
});

test("a client signs the consent form, and it can't be changed", async () => {
  const { client, room, id } = await booked(asha, "98200 10004");
  const { data } = await client("GET", room);
  assert.match(data.consentForm.text, /from Asha Ink/);
  const send = (change: object) => client("POST", `${room}/consent`, signed(data.consentForm.text, change));

  const seventeen = `${Number(indiaDay().slice(0, 4)) - 17}-01-01`;
  assert.match((await send({ birthDate: seventeen })).data.message, /18 or older/);
  assert.equal((await send({ agreed: false })).status, 400);
  assert.equal((await send({ signature: "M<script>" })).status, 400);
  assert.equal((await send({ answers: [true, false, false, false, false, false] })).status, 400); // Without telling more
  assert.equal((await send({ text: "Something else" })).status, 409);
  const done = await send({ answers: [true, false, false, false, false, false], notes: "Latex" });
  assert.equal(done.status, 200);
  assert.ok(done.data.consent.signedAt);
  assert.equal(done.data.consentForm, null);
  assert.equal((await send({ legalName: "Somebody Else" })).status, 200); // A second tap changes nothing

  const { consentId, clientId } = (await asha.send("GET", `/enquiries/${id}`)).data.enquiry;
  const { consent } = (await asha.send("GET", `/consents/${consentId}`)).data;
  assert.equal(consent.legalName, "Riya Sharma");
  assert.equal(consent.answers[0].answer, true);
  assert.equal((await kabir.send("GET", `/consents/${consentId}`)).status, 404);
  assert.equal((await kabir.send("GET", `/clients/${clientId}`)).status, 404);
  await assert.rejects(app.pglite.query("UPDATE consents SET notes = ''"));

  // The proof stays when the enquiry goes, and leaves with the client.
  await asha.send("DELETE", `/enquiries/${id}`);
  assert.equal((await asha.send("GET", `/clients/${clientId}`)).data.client.consents.length, 1);
  assert.equal((await kabir.send("DELETE", `/clients/${clientId}`)).status, 404);
  assert.equal((await asha.send("DELETE", `/clients/${clientId}`)).status, 200);
  assert.equal((await asha.send("GET", `/consents/${consentId}`)).status, 404);
});

test("nobody signs before the booking, and the artist's own text is used", async () => {
  const early = app.browser();
  const { data } = await early("POST", `/book/${asha.slug}`, { ...tattooRequest, phone: "98200 10005" });
  assert.equal((await early("GET", `/room/${data.room}`)).data.consentForm, null);
  assert.equal((await early("POST", `/room/${data.room}/consent`, signed("x"))).status, 409);

  const own = await asha.send("PUT", "/texts", { consent: "I agree with [studio].", aftercare: "" });
  assert.equal(own.data.texts.consent, "I agree with Asha Ink.");
  const { client, room } = await booked(asha, "98200 10006");
  assert.equal((await client("GET", room)).data.consentForm.text, "I agree with Asha Ink.");
  assert.match((await asha.send("PUT", "/texts", { consent: "", aftercare: "" })).data.texts.consent, /permanent/);
});

test("the client list can be searched", async () => {
  await booked(asha, "98200 10007", false, "Meera 100% Iyer");
  const find = async (text: string) => (await asha.send("GET", `/clients?search=${encodeURIComponent(text)}`)).data.clients;
  assert.deepEqual((await find("meera")).map((client: any) => client.name), ["Meera 100% Iyer"]);
  assert.equal((await find("100%")).length, 1);
  assert.equal((await find("98200 10007")).length, 1);
  assert.equal((await find("nobody")).length, 0);
  const all = await find("");
  assert.equal(all[0].name, "Meera 100% Iyer"); // Newest first
  assert.equal(all[0].requests, 1);
  assert.equal((await kabir.send("GET", "/clients")).data.clients.length, 0);
  assert.equal((await asha.send("PATCH", `/clients/${all[0].id}`, { name: "Meera Iyer" })).status, 200);
  assert.equal((await find("iyer"))[0].name, "Meera Iyer");
});

test("after the tattoo: aftercare, one review, an answer, and the admin can hide it", async () => {
  const { client, room, id } = await booked(kabir, "98200 10008", true);
  const { data } = await client("GET", room);
  assert.match(data.aftercare, /soap/);
  assert.equal(data.canReview, true);
  const planned = (await kabir.send("GET", `/enquiries/${id}`)).data.enquiry.messages;
  const care = planned.find((message: any) => message.title === "Aftercare");
  assert.match(care.body, /https:\/\/ink\.test\/room\//);
  assert.ok(days(planned.find((message: any) => message.title === "Review request").sendAt) > 12);

  assert.equal((await client("POST", `${room}/review`, { stars: 6, text: "" })).status, 400);
  assert.equal((await client("POST", `${room}/review`, { stars: 4, text: "Lovely lines" })).data.review.stars, 4);
  await client("POST", `${room}/review`, { stars: 1, text: "Again" });
  const page = async () => (await app.browser()("GET", `/book/${kabir.slug}`)).data.reviews;
  assert.deepEqual([(await page()).total, (await page()).stars, (await page()).newest[0].name], [1, 4, "Riya"]);

  assert.equal((await kabir.send("PUT", `/reviews/${id}/reply`, { reply: "Thank you!" })).data.reviews[0].reply, "Thank you!");
  assert.equal((await asha.send("PUT", `/reviews/${id}/reply`, { reply: "Not mine" })).status, 404);
  assert.equal((await page()).newest[0].reply, "Thank you!");
  await kabir.send("DELETE", `/enquiries/${id}`); // Doesn't get rid of a review
  assert.equal((await page()).total, 1);

  const { studioId } = (await owner.send("GET", "/admin")).data.reviews[0];
  await owner.send("POST", `/admin/reviews/${studioId}/${id}`, { isHidden: true });
  assert.equal((await page()).total, 0);
});

test("a tattoo marked done by mistake sends its messages only once", async () => {
  const { id } = await booked(kabir, "98200 10009", true);
  const states = async () =>
    (await kabir.send("GET", `/enquiries/${id}`)).data.enquiry.messages
      .filter((message: any) => ["Aftercare", "Review request"].includes(message.title))
      .map((message: any) => message.status);
  await kabir.send("PATCH", `/enquiries/${id}`, { status: "booked" });
  assert.deepEqual(await states(), []); // Cancelled ones are not shown
  await kabir.send("PATCH", `/enquiries/${id}`, { status: "completed" });
  assert.deepEqual(await states(), ["scheduled", "scheduled"]);
  for (const { job } of app.jobs.splice(0)) await app.automations.send(job, false);
  assert.deepEqual(await states(), ["skipped", "scheduled"]); // Test mode sends nothing, and the review waits
});

test("photos move to the host's folder once it survived an update", async () => {
  const added = await asha.send("POST", "/portfolio/photos", { kind: "work", width: 10, height: 10, small: JPEG, large: JPEG });
  const photo = added.data.photos[0].id;
  const { client, room, id } = await booked(asha, "98200 10010");
  const priv = (await client("POST", `${room}/photos`, { kind: "body", width: 10, height: 10, data: JPEG })).data.added;
  const open = async (url: string, cookie = "") => {
    const response = await realFetch(app.base + url, { headers: { cookie } });
    return { status: response.status, body: Buffer.from(await response.arrayBuffer()).toString("base64") };
  };
  const files = () => fs.readdirSync(folder, { recursive: true }).map(String).filter((name) => name.endsWith(".jpg"));

  await app.files.prove("build 1");
  assert.equal(await app.files.move(), 0); // Not proven yet
  await app.files.prove("build 1"); // Only a restart
  assert.equal(app.files.state(), "waiting");
  await app.files.prove("build 2");
  assert.equal(app.files.state(), "on");
  assert.equal(await app.files.move(), 3);
  assert.equal(files().length, 3);
  assert.equal(await app.files.move(), 0);

  assert.deepEqual(await open(`/book/${asha.slug}/photos/${photo}/large.jpg`), { status: 200, body: JPEG });
  assert.equal((await open(`${room}/photos/${priv}`)).status, 403); // Still behind the door
  assert.equal((await open(`/rooms/${id}/photos/${priv}`)).status, 401);

  await asha.send("DELETE", `/portfolio/photos/${photo}`);
  assert.equal(files().length, 1);
  await asha.send("DELETE", `/enquiries/${id}`);
  assert.equal(files().length, 0);
});

test("before db:setup, the live site keeps working without the new parts", async () => {
  const old = await startApp({}, { razorpay: { keyId: "rzp_test_1", keySecret: "secret" }, adminPhones: ["919800000001"] }, 15);
  try {
    const artist = await old.signUp("9800000001", "Old Ink");
    const me = (await artist.send("GET", "/me")).data;
    assert.equal(me.plan, undefined);
    assert.equal(me.hasForms, false);
    const client = old.browser();
    const { status, data } = await client("POST", `/book/${artist.slug}`, tattooRequest);
    assert.equal(status, 201);
    assert.equal((await client("POST", `/room/${data.room}/messages`, { text: "Hi" })).status, 200);
    const { id } = (await artist.send("GET", "/enquiries")).data.enquiries[0];
    assert.equal((await artist.send("POST", `/enquiries/${id}/quotes`, { amount: 8000, offeredDate: "", offeredTime: "", message: "Hi", followUp: "none" })).status, 201);
    assert.equal((await artist.send("PUT", `/enquiries/${id}/booking`, booking())).status, 200);
    assert.equal((await artist.send("PATCH", `/enquiries/${id}`, { status: "completed" })).status, 200);
    assert.equal((await artist.send("GET", `/enquiries/${id}`)).status, 200);
    assert.equal((await artist.send("GET", "/automations")).data.automations.length, 5);
    assert.equal((await artist.send("GET", "/clients")).data.clients.length, 1);
    assert.equal((await artist.send("GET", "/reviews")).data.reviews.length, 0);
    assert.equal((await artist.send("GET", "/alerts")).data.publicKey, "");
    const calendar = (await artist.send("GET", `/calendar?from=2027-03-05&days=1`)).data;
    assert.deepEqual(calendar, { appointments: [] }); // No notes yet
    assert.equal((await artist.send("POST", "/calendar/notes", { day: "2027-03-05", time: "", text: "Hi" })).status, 404);
    assert.equal(me.studio.theme, ""); // My page doesn't offer the looks yet
    assert.equal((await artist.send("PUT", "/studio/theme", { theme: "dark-luxury" })).status, 503);
    assert.equal((await client("GET", `/book/${artist.slug}`)).status, 200);
    await finishPage(artist);
    assert.equal((await old.browser()("GET", "/artists")).data.artists.length, 1);
    for (const url of ["/plan", "/admin", "/texts"]) assert.ok((await artist.send("GET", url)).status >= 404);
    assert.equal((await artist.send("POST", "/auth/logout")).status, 200);
    assert.equal((await artist.send("POST", "/auth/login", { phone: "9800000001", password: "correct-horse" })).status, 200);
  } finally {
    await old.stop();
  }
});
