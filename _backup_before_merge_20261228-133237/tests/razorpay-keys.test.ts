/* The Razorpay keys that the owner saves in the admin panel. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startApp } from "./helpers.ts";

const realFetch = globalThis.fetch;
const TEST = { keyId: "rzp_test_Abc12345", keySecret: "testSecret123456" };
const LIVE = { keyId: "rzp_live_Abc12345", keySecret: "liveSecret123456" };
const links = new Map<string, object>();
const ownerOf = new Map<string, string>(); // Which key made a link
let isDown = false;
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (!url.startsWith("https://api.razorpay.com/v1")) return realFetch(input, init);
  if (isDown) return Response.json({}, { status: 500 });
  const [id, secret] = atob(new Headers(init?.headers).get("Authorization")!.slice(6)).split(":");
  if (![TEST, LIVE].some((keys) => keys.keyId === id && keys.keySecret === secret)) {
    return Response.json({ error: { description: "Authentication failed" } }, { status: 401 });
  }
  if (new URL(url).pathname === "/v1/subscriptions") return Response.json({ error: { description: "Not enabled" } }, { status: 400 });
  const linkId = new URL(url).pathname.split("/")[3];
  if (linkId) {
    if (ownerOf.get(linkId) !== id) return Response.json({ error: { description: "The id provided does not exist" } }, { status: 400 });
    return Response.json(links.get(linkId));
  }
  if (init?.method !== "POST") return Response.json({ items: [] });
  const made = `plink_${ownerOf.size + 1}`;
  ownerOf.set(made, id!);
  links.set(made, { id: made, short_url: `https://rzp.io/i/${made}`, status: "created", currency: "INR", contact: JSON.parse(String(init.body)).customer.contact });
  return Response.json(links.get(made));
};

const admin = { email: "owner@example.com", password: "a long password" };
let app: Awaited<ReturnType<typeof startApp>>;
let asha: Awaited<ReturnType<typeof app.signUp>>;
let owner: ReturnType<typeof app.browser>;
before(async () => {
  app = await startApp({}, { admin });
  asha = await app.signUp("9800000001", "Asha Ink");
  owner = app.browser();
  await owner("POST", "/admin/login", admin);
});
after(async () => {
  globalThis.fetch = realFetch;
  await app.stop();
});

test("without keys everything is free", async () => {
  const { data } = await owner("GET", "/admin");
  assert.equal(data.setup.payments, "off");
  assert.equal(data.keys, null);
  assert.equal((await asha.send("GET", "/me")).data.plan, undefined);
  assert.equal((await asha.send("POST", "/plan/pay")).status, 404);
});

test("only the owner saves keys, and only ones that Razorpay knows", async () => {
  assert.ok((await asha.send("POST", "/admin/keys", LIVE)).status >= 400);
  assert.ok((await app.browser()("POST", "/admin/keys", LIVE)).status >= 400);
  for (const wrong of [{}, { ...LIVE, keyId: "hello" }, { ...LIVE, keySecret: "a b" }, { ...LIVE, keySecret: "wrongSecret12345" }]) {
    assert.equal((await owner("POST", "/admin/keys", wrong)).status, 400);
  }
  isDown = true;
  assert.equal((await owner("POST", "/admin/keys", LIVE)).status, 502);
  isDown = false;
  assert.equal((await owner("GET", "/admin")).data.keys, null);

  const { status, data } = await owner("POST", "/admin/keys", { keyId: ` ${TEST.keyId} `, keySecret: TEST.keySecret });
  assert.equal(status, 200);
  assert.equal(data.setup.payments, "test");
  assert.deepEqual(data.keys, { keyId: TEST.keyId, isFromPanel: true });
});

test("the secret is encrypted, and no browser gets it back", async () => {
  const seen = await owner("GET", "/admin");
  assert.ok(!JSON.stringify(seen.data).includes(TEST.keySecret));
  // Without the admin's transaction the database shows nothing at all.
  assert.equal((await app.pglite.query("SELECT * FROM razorpay_keys")).rows.length, 0);
  await app.pglite.exec("RESET ROLE");
  const { rows } = await app.pglite.query("SELECT * FROM razorpay_keys");
  await app.pglite.exec("SET ROLE ink_app");
  assert.equal(rows.length, 1);
  assert.ok(!JSON.stringify(rows).includes(TEST.keySecret));
});

test("after a switch to live keys, an old test link doesn't stop a real payment", async () => {
  const first = (await asha.send("POST", "/plan/pay")).data;
  const idOf = (page: { url: string }) => page.url.split("/").pop()!;
  assert.equal(ownerOf.get(idOf(first)), TEST.keyId);
  assert.equal((links.get(idOf(first)) as { contact: string }).contact, "+919800000001");
  assert.ok(!JSON.stringify(first).includes(TEST.keySecret));

  assert.equal((await owner("POST", "/admin/keys", LIVE)).data.setup.payments, "on");
  const { status, data } = await asha.send("POST", "/plan/pay");
  assert.equal(status, 201);
  assert.equal(ownerOf.get(idOf(data)), LIVE.keyId);
  assert.equal((await asha.send("POST", "/plan/check")).data.plan.state, "trial");

  Object.assign(links.get(idOf(data))!, { status: "paid", amount_paid: 49900, payments: [{ payment_id: "pay_1" }] });
  const checked = (await asha.send("POST", "/plan/check")).data;
  assert.equal(checked.plan.state, "paid");
  assert.equal(checked.payments.length, 1);
  assert.equal((await owner("GET", "/admin")).data.monthPaise, 49900);
});

test("removing the keys makes everything free again", async () => {
  assert.equal((await asha.send("DELETE", "/admin/keys")).status >= 400, true);
  assert.equal((await owner("DELETE", "/admin/keys")).data.setup.payments, "off");
  assert.equal((await asha.send("GET", "/me")).data.plan, undefined);
});

test("before the last db:setup nothing breaks, and nobody has to pay", async () => {
  const old = await startApp({}, { razorpay: TEST, admin }, 19);
  try {
    const artist = await old.signUp("9800000001", "Old Ink");
    const me = await artist.send("GET", "/me");
    assert.equal(me.status, 200);
    assert.equal(me.data.plan, undefined);
    assert.equal((await old.browser()("GET", "/artists")).status, 200);
    const boss = old.browser();
    await boss("POST", "/admin/login", admin);
    assert.equal((await boss("GET", "/admin")).status, 503);
  } finally {
    await old.stop();
  }
});

test("the owner can see why payments fail", async () => {
  const site = await startApp({}, { admin, razorpay: { ...LIVE, keySecret: "replacedSecret123" } });
  try {
    const artist = await site.signUp("9800000009", "Zoya Ink");
    const boss = site.browser();
    await boss("POST", "/admin/login", admin);
    const test = async () => (await boss("POST", "/admin/keys/test")).data;
    const { once } = await test();
    assert.equal(once.isOk, false);
    assert.match(once.reason, /doesn’t accept these keys/);
    assert.match((await artist.send("POST", "/plan/pay")).data.message, /aren’t set up correctly/);
    isDown = true;
    assert.match((await test()).once.reason, /problem itself/);
    isDown = false;
    await boss("POST", "/admin/keys", LIVE);
    const { once: good, automatic } = await test();
    assert.deepEqual(good, { isOk: true, reason: "" });
    assert.match(automatic.reason, /Turn on Subscriptions/);
    assert.ok((await artist.send("POST", "/admin/keys/test")).status >= 400);
  } finally {
    await site.stop();
  }
});
