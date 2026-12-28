/* Yearly plans, automatic payment, reminders, receipts and "Find an artist". */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { isFinished } from "../server/finished.ts";
import { finishPage, startApp } from "./helpers.ts";

/* ---------- A small Razorpay with subscriptions ---------- */

interface Sub { id: string; status: string; plan_id: string; start_at?: number; charge_at: number | null; total_count: number }
const links = new Map<string, { amount: number; status: string; amount_paid: number; payments: object[] | null }>();
const idOf = (data: { url: string }) => data.url.split("/").pop()!;
const plans = new Map<string, { period: string; item: { amount: number } }>();
const subs = new Map<string, Sub>();
const invoices = new Map<string, object[]>();
const whatsapps: { phoneNumber: string; template: { name: string; bodyValues: string[] } }[] = [];
let count = 0;
let hasSubscriptions = true;
let interakt = 200;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.hostname === "api.interakt.ai") {
    if (interakt === 200) whatsapps.push(JSON.parse(String(init!.body)));
    return Response.json({ result: interakt === 200 }, { status: interakt });
  }
  if (url.hostname !== "api.razorpay.com") return realFetch(input, init);
  const [, , thing, id, action] = url.pathname.split("/");
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  const no = () => Response.json({ error: { description: "The id provided does not exist" } }, { status: 400 });
  count += 1;
  if (thing === "orders") return Response.json({ items: [] });
  if (thing === "payment_links" && !id) {
    const link = { id: `plink_${count}`, short_url: `https://rzp.io/i/plink_${count}`, status: "created", amount: body.amount, amount_paid: 0, currency: "INR", payments: null };
    links.set(link.id, link);
    return Response.json(link);
  }
  if (thing === "payment_links") return Response.json(links.get(id!));
  // Keys of another Razorpay account don't know these subscriptions.
  const isOther = Buffer.from(new Headers(init?.headers).get("Authorization")!.slice(6), "base64").toString().includes("Other");
  if (!hasSubscriptions || (isOther && id)) return no();
  if (thing === "plans" && !id) {
    plans.set(`plan_${count}`, body);
    return Response.json({ id: `plan_${count}` });
  }
  if (thing === "plans") return plans.has(id!) ? Response.json({ id }) : no();
  if (thing === "invoices") return Response.json({ items: invoices.get(url.searchParams.get("subscription_id")!) ?? [] });
  if (thing === "subscriptions" && !id) {
    const sub = { id: `sub_${count}`, short_url: `https://rzp.io/i/sub_${count}`, status: "created", charge_at: body.start_at ?? null, ...body };
    subs.set(sub.id, sub);
    return Response.json(sub);
  }
  const sub = subs.get(id!);
  if (!sub) return no();
  if (action === "cancel") sub.status = "cancelled";
  return Response.json(sub);
};
const charge = (id: string, payment: string, amount = 49900, status = "paid") =>
  invoices.set(id, [...(invoices.get(id) ?? []), { id: `inv_${payment}`, order_id: `order_${payment}`, payment_id: payment, status, amount, currency: "INR", paid_at: Math.floor(Date.now() / 1000) }]);

const admin = { email: "owner@example.com", password: "a long password" };
let app: Awaited<ReturnType<typeof startApp>>;
type Artist = Awaited<ReturnType<typeof app.signUp>>;
let asha: Artist, kabir: Artist, meera: Artist;
let owner: ReturnType<typeof app.browser>;
before(async () => {
  app = await startApp({}, { admin, razorpay: { keyId: "rzp_test_Abc12345", keySecret: "testSecret123" } });
  asha = await app.signUp("9800000001", "Asha Ink");
  kabir = await app.signUp("9800000002", "Kabir Tattoo");
  meera = await app.signUp("9800000003", "मीरा Tattoo Žižkov");
  owner = app.browser();
  await owner("POST", "/admin/login", admin);
});
after(async () => {
  globalThis.fetch = realFetch;
  await app.stop();
});
const days = (iso: string) => (Date.parse(iso) - Date.now()) / 86_400_000;
const planOf = async (artist: Artist) => (await artist.send("GET", "/plan")).data;
const endsIn = (name: string, time: string) =>
  app.pglite.exec(`UPDATE studio_plans SET trial_ends_at = now() + interval '${time}', paid_until = NULL WHERE studio_id = (SELECT id FROM studios WHERE name = '${name}')`);
const adminPage = async () => (await owner("GET", "/admin")).data;
const inAdmin = async (name: string) => (await adminPage()).artists.find((artist: any) => artist.name === name);

test("a yearly plan costs its own price and gives twelve months", async () => {
  assert.equal((await kabir.send("POST", "/plan/pay", { plan: "week" })).status, 400);
  const link = links.get(idOf((await kabir.send("POST", "/plan/pay", { plan: "year" })).data))!;
  assert.equal(link.amount, 499000);
  Object.assign(link, { status: "paid", amount_paid: 49900 }); // Only a month's price
  assert.equal((await planOf(kabir)).plan.state, "trial");
  Object.assign(link, { amount_paid: 499000, payments: [{ payment_id: "pay_year" }] });
  const page = await planOf(kabir);
  assert.equal(page.plan.state, "paid");
  assert.ok(days(page.plan.until) > 375 && days(page.plan.until) < 385); // With the 15 free days
  assert.equal(page.payments[0].plan, "year");
  assert.equal((await inAdmin("Kabir Tattoo")).plan, "year");
});

test("automatic payment starts after the free days, and gives nothing before money arrives", async () => {
  const { data } = await asha.send("POST", "/plan/pay", { plan: "month", isAutomatic: true });
  const sub = subs.get(idOf(data))!;
  assert.ok(Math.abs(days(new Date(sub.start_at! * 1000).toISOString()) - 15) < 0.1);
  assert.equal(plans.get(sub.plan_id)!.period, "monthly");
  assert.equal(plans.get(sub.plan_id)!.item.amount, 49900);
  assert.equal((await planOf(asha)).plan.autopay, null); // Not agreed in the UPI app yet

  sub.status = "authenticated";
  const { plan, payments } = await planOf(asha);
  assert.equal(plan.state, "trial");
  assert.equal(plan.autopay.plan, "month");
  assert.equal(payments.length, 0);
  assert.equal((await kabir.send("GET", "/me")).data.plan.autopay, null);
  // No second payment next to it.
  assert.equal((await asha.send("POST", "/plan/pay", { plan: "year" })).data.url, undefined);
});

test("each automatic payment adds one month, once, also without the artist", async () => {
  const [id] = [...subs.keys()];
  await endsIn("Asha Ink", "-1 hour");
  assert.equal((await planOf(asha)).plan.state, "trial"); // The bank gets three days
  charge(id!, "pay_wrong", 100);
  charge(id!, "pay_failed", 49900, "issued");
  charge(id!, "pay_auto1");
  subs.get(id!)!.status = "active";
  await app.pglite.exec("UPDATE autopays SET next_charge_at = now() - interval '1 minute'");
  await Promise.all([app.billing.run(), app.billing.run()]);
  const page = await planOf(asha);
  assert.equal(page.plan.state, "paid");
  assert.ok(days(page.plan.until) > 27 && days(page.plan.until) < 32);
  assert.deepEqual(page.payments.map((payment: any) => payment.paymentId), ["pay_auto1"]);
  charge(id!, "pay_auto2");
  assert.ok(days((await planOf(asha)).plan.until) > 57);
  assert.equal((await inAdmin("Asha Ink")).isAutomatic, true);
});

test("when the bank keeps refusing, the plan ends after the grace days", async () => {
  await endsIn("Asha Ink", "-4 days");
  subs.values().next().value!.status = "pending";
  assert.equal((await planOf(asha)).plan.state, "over");
  assert.equal((await planOf(asha)).plan.autopay.isRetrying, true);
  subs.values().next().value!.status = "active";
});

test("the artist stops it, and keeps the days that are paid", async () => {
  await endsIn("Asha Ink", "20 days");
  const { data } = await asha.send("POST", "/plan/stop");
  assert.equal(data.plan.autopay, null);
  assert.ok(days(data.plan.until) > 19);
  assert.equal(subs.values().next().value!.status, "cancelled");
});

test("turned on in two windows: only one goes on", async () => {
  const both = [await meera.send("POST", "/plan/pay", { isAutomatic: true }), await meera.send("POST", "/plan/pay", { plan: "year", isAutomatic: true })];
  const [first, second] = both.map(({ data }) => subs.get(idOf(data))!);
  first!.status = second!.status = "authenticated";
  assert.equal((await planOf(meera)).plan.autopay.plan, "month");
  assert.deepEqual([first!.status, second!.status], ["authenticated", "cancelled"]);
});

test("blocking an artist, or removing the keys, stops automatic payments", async () => {
  const live = () => [...subs.values()].filter(({ status }) => status === "authenticated").length;
  assert.equal(live(), 1);
  const { id } = await inAdmin("मीरा Tattoo Žižkov");
  await owner("POST", `/admin/artists/${id}`, { action: "block" });
  assert.equal(live(), 0);
  await owner("POST", `/admin/artists/${id}`, { action: "unblock" });
  await meera.send("POST", "/auth/login", { phone: "9800000003", password: "correct-horse" });
  const { data } = await meera.send("POST", "/plan/pay", { isAutomatic: true });
  subs.get(idOf(data))!.status = "authenticated";
  await planOf(meera);
  assert.equal(live(), 1);
  assert.equal((await owner("DELETE", "/admin/keys")).status, 200);
  assert.equal(live(), 0);
});

test("keys of another Razorpay account stop the old automatic payments, new keys of the same one don’t", async () => {
  const { data } = await meera.send("POST", "/plan/pay", { isAutomatic: true });
  const sub = subs.get(idOf(data))!;
  sub.status = "authenticated";
  await planOf(meera);
  assert.equal((await owner("POST", "/admin/keys", { keyId: "rzp_test_Fresh12345", keySecret: "freshSecret123" })).status, 200);
  assert.equal(sub.status, "authenticated");
  assert.equal((await owner("POST", "/admin/keys", { keyId: "rzp_test_Other12345", keySecret: "otherSecret123" })).status, 200);
  assert.equal(sub.status, "cancelled");
  await owner("DELETE", "/admin/keys");
});

test("without Subscriptions in the Razorpay account there is a clear answer", async () => {
  hasSubscriptions = false;
  const { status, data } = await kabir.send("POST", "/plan/pay", { isAutomatic: true });
  assert.equal(status, 503);
  assert.match(data.message, /pay once/);
  hasSubscriptions = true;
});

test("reminders go out three days and one day before, and after the end, once each", async () => {
  const noon = new Date();
  noon.setUTCHours(6, 30); // 12:00 in India
  const night = new Date(noon);
  night.setUTCHours(20);
  await kabir.send("POST", "/alerts", { kind: "app", address: "ExponentPushToken[kabir1234567]", keys: null });
  await app.pglite.exec("UPDATE studio_plans SET trial_ends_at = now() + interval '40 days', paid_until = NULL");
  const at = (time: string) =>
    app.pglite.exec(`UPDATE studio_plans SET trial_ends_at = '${noon.toISOString()}'::timestamptz + interval '${time}' WHERE studio_id = (SELECT id FROM studios WHERE name = 'Kabir Tattoo')`);
  const news = async (now = noon) => {
    app.pushed.length = whatsapps.length = 0;
    await Promise.all([app.billing.run(now), app.billing.run(now)]);
    return [app.pushed.map(({ alert }) => alert.title), whatsapps.length];
  };
  await at("5 days");
  assert.deepEqual(await news(), [[], 0]);
  await at("60 hours");
  assert.deepEqual(await news(night), [[], 0]);
  const [titles, sent] = await news();
  assert.equal((titles as string[]).length, 1);
  assert.match((titles as string[])[0]!, /Your free trial ends on /);
  assert.equal(sent, 1);
  assert.equal(whatsapps[0]!.phoneNumber, "9800000002");
  assert.equal(whatsapps[0]!.template.bodyValues.length, 4);
  assert.deepEqual(await news(), [[], 0]); // Not again
  assert.ok((await inAdmin("Kabir Tattoo")).remindedAt);
  await at("5 hours");
  assert.deepEqual(await news(), [["Your free trial ends soon"], 1]);
  await at("-1 hour");
  assert.deepEqual(await news(), [["Your free trial has ended"], 0]);
  await at("-9 days");
  assert.deepEqual(await news(), [[], 0]);

  // WhatsApp is away, and there is no device: the next hour tries again.
  await kabir.send("DELETE", "/alerts");
  await at("50 hours");
  interakt = 503;
  assert.deepEqual(await news(), [[], 0]);
  interakt = 200;
  assert.deepEqual(await news(), [[], 1]);
});

test("nobody with automatic payment is reminded", async () => {
  const { data } = await asha.send("POST", "/plan/pay", { isAutomatic: true });
  subs.get(idOf(data))!.status = "authenticated";
  await planOf(asha);
  const noon = new Date();
  noon.setUTCHours(6, 30);
  await app.pglite.exec(`UPDATE studio_plans SET trial_ends_at = '${noon.toISOString()}'::timestamptz + interval '2 days' WHERE studio_id = (SELECT id FROM studios WHERE name = 'Asha Ink')`);
  whatsapps.length = 0;
  await app.billing.run(noon);
  assert.equal(whatsapps.length, 0);
});

test("a receipt is a PDF with its own number, only for the artist and the owner", async () => {
  const { payments } = await planOf(kabir);
  const { id } = payments[0];
  const cookieOf = async (phone: string, path = "/auth/login", body: object = { phone, password: "correct-horse" }) => {
    const response = await fetch(app.base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return response.headers.getSetCookie()[0]!.split(";")[0]!;
  };
  const open = async (path: string, cookie: string) => {
    const response = await fetch(app.base + path, { headers: { cookie } });
    return { status: response.status, type: response.headers.get("Content-Type"), bytes: Buffer.from(await response.arrayBuffer()) };
  };
  const mine = await open(`/plan/receipts/${id}`, await cookieOf("9800000002"));
  assert.equal(mine.type, "application/pdf");
  assert.equal(mine.bytes.subarray(0, 5).toString(), "%PDF-");
  assert.equal((await open(`/plan/receipts/${id}`, await cookieOf("9800000001"))).status, 404);
  assert.equal((await open("/plan/receipts/x", await cookieOf("9800000001"))).status, 404);
  assert.equal((await open(`/admin/receipts/${id}`, await cookieOf("", "/admin/login", admin))).type, "application/pdf");
  const numbers = (await adminPage()).payments.map((payment: any) => payment.receipt);
  assert.equal(new Set(numbers).size, 3);
  assert.ok(numbers.includes("INK-00001"));
});

test("clients find artists by city, style and name, with a photo in that style", async () => {
  const guest = app.browser();
  const find = async (query = "") => (await guest("GET", `/artists${query}`)).data;
  assert.equal((await find()).artists.length, 0); // Nobody shows work yet
  const show = async (artist: Artist, city: string, styles: string[], photos: string[]) => {
    assert.equal((await artist.send("PATCH", "/studio", { name: (await artist.send("GET", "/me")).data.studio.name, city, address: "" })).status, 200);
    await finishPage(artist, { styles }, photos);
  };
  await show(asha, "Mumbai", ["Fine line", "Realism"], ["Fine line", "Realism"]);
  await show(kabir, "mumbai ", ["Mandala"], ["Mandala"]);
  await show(meera, "Pune", ["Realism"], ["Realism"]);
  const names = (data: any) => data.artists.map((artist: any) => artist.name).sort();
  const all = await find();
  assert.equal(all.artists.length, 3);
  assert.deepEqual(all.cities.map(({ value, total }: any) => [value.toLowerCase(), total]), [["mumbai", 2], ["pune", 1]]);
  assert.deepEqual(all.styles[0], { value: "Realism", total: 2 });
  assert.deepEqual(names(await find("?city=MUMBAI")), ["Asha Ink", "Kabir Tattoo"]);
  assert.deepEqual(names(await find("?city=Mumbai&style=Realism")), ["Asha Ink"]);
  assert.deepEqual(names(await find("?words=kabir")), ["Kabir Tattoo"]);
  assert.deepEqual(names(await find("?words=100%25_'")), []);
  assert.equal((await find("?page=-5")).artists.length, 3);
  const covers = await Promise.all(["Fine line", "Realism"].map(async (style) => (await find(`?city=Mumbai&style=${encodeURIComponent(style)}`)).artists[0].coverId));
  assert.notEqual(covers[0], covers[1]);
  assert.ok(!JSON.stringify(all).includes("98000"));

  // An artist can leave the page, also when their plan is over.
  await endsIn("Asha Ink", "-9 days");
  assert.deepEqual((await asha.send("PUT", "/listing", { isListed: false })).data, { isListed: false });
  assert.equal((await find()).artists.length, 2);
  assert.equal((await guest("GET", `/book/${asha.slug}`)).status, 200);
  await asha.send("PUT", "/listing", { isListed: true });
  await owner("POST", `/admin/artists/${(await inAdmin("Kabir Tattoo")).id}`, { action: "block" });
  assert.deepEqual(names(await find("?city=mumbai")), ["Asha Ink"]);
});

test("a page is only listed when it is finished, and My page says the same", async () => {
  const guest = app.browser();
  const listed = async () => (await guest("GET", "/artists")).data.artists.some(({ slug }: any) => slug === meera.slug);
  const about = "I tattoo slowly and carefully. Every design is drawn for one person.";
  const mine = async () => {
    const { data } = await meera.send("GET", "/portfolio");
    assert.equal(isFinished(data), await listed());
    return data;
  };
  assert.ok(isFinished(await mine()));
  const save = (change: object) => finishPage({ send: async (method, path, body) => (path.endsWith("photos") ? { status: 201 } : meera.send(method, path, body)) }, change);
  for (const change of [{ startingPrice: null }, { bio: "Hi" }, { bio: "🌹".repeat(40) }, { bio: "" }]) {
    await save(change);
    assert.ok(!isFinished(await mine()));
    await save({ bio: about });
    assert.ok(isFinished(await mine()));
  }
  const [photo] = (await mine()).photos;
  await meera.send("DELETE", `/portfolio/photos/${photo.id}`);
  assert.ok(!isFinished(await mine()));
  assert.equal((await guest("GET", `/book/${meera.slug}`)).status, 200); // The link itself always works
  const { cities } = (await guest("GET", "/artists")).data;
  assert.ok(!cities.some(({ value }: any) => value === "Pune"));
});

test("the to-dos know what is missing on the page, and when the plan ends", async () => {
  const artist = await app.signUp("9800000077", "Todo Ink");
  const { data } = await artist.send("GET", "/todos");
  assert.equal(data.missing.length, 3);
  assert.equal(data.plan.state, "trial");
  await finishPage(artist);
  assert.deepEqual((await artist.send("GET", "/todos")).data.missing, []);
  assert.equal((await app.browser()("GET", "/todos")).status, 401);
});
