/* Paying through the owner's Razorpay link, without API keys. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startApp } from "./helpers.ts";

const LINK = "https://razorpay.me/@inkconvention";
let app: Awaited<ReturnType<typeof startApp>>;
let asha: Awaited<ReturnType<typeof app.signUp>>;
let kabir: Awaited<ReturnType<typeof app.signUp>>;
let owner: ReturnType<typeof app.browser>;
let ashaId: string;
let kabirId: string;
before(async () => {
  app = await startApp({}, { admin: { email: "owner@example.com", password: "a long password" } });
  asha = await app.signUp("9800000001", "Asha Ink");
  kabir = await app.signUp("9800000002", "Kabir Tattoo");
  owner = app.browser();
  await owner("POST", "/admin/login", { email: "owner@example.com", password: "a long password" });
  const { artists } = (await owner("GET", "/admin")).data;
  const idOf = (name: string) => artists.find((artist: { name: string }) => artist.name === name).id;
  ashaId = idOf("Asha Ink");
  kabirId = idOf("Kabir Tattoo");
});
after(() => app.stop());

const days = (iso: string) => (Date.parse(iso) - Date.now()) / 86_400_000;
const save = (link: unknown) => owner("POST", "/admin/pay-link", { link });

test("without a link everything is free, and nobody can say they paid", async () => {
  assert.equal((await owner("GET", "/admin")).data.setup.payments, "off");
  assert.equal((await asha.send("GET", "/me")).data.plan, undefined);
  assert.equal((await asha.send("POST", "/plan/claim", { reference: "" })).status, 404);
});

test("only the owner saves a link, and only one of Razorpay", async () => {
  assert.ok((await asha.send("POST", "/admin/pay-link", { link: LINK })).status >= 400);
  for (const wrong of [
    "https://evil.example/pay", "javascript:alert(1)", "http://razorpay.me/@a", "https://razorpay.me", "https://razorpay.me.evil.example/a",
    "https://razorpay.me@evil.example/a", "https://dashboard.razorpay.com/app", "hello", 5, undefined,
  ]) assert.equal((await save(wrong)).status, 400, String(wrong));
  const { status, data } = await save(" razorpay.me/@inkconvention ");
  assert.equal(status, 200);
  assert.equal(data.payLink, LINK);
  assert.equal(data.setup.payments, "link");
  // The database refuses it too, whatever the code does.
  await assert.rejects(app.pglite.query("INSERT INTO site_settings (id, pay_link) VALUES (1, 'x') ON CONFLICT (id) DO UPDATE SET pay_link = 'x'"));
});

test("saying 'I have paid' gives nothing until the owner confirms it", async () => {
  await app.pglite.exec(`UPDATE studio_plans SET trial_ends_at = now() - interval '1 day' WHERE studio_id = '${ashaId}'`);
  const page = (await asha.send("GET", "/plan")).data;
  assert.equal(page.link, LINK);
  assert.equal(page.plan.state, "over");
  assert.equal((await asha.send("POST", "/plan/pay")).status, 409);
  assert.equal((await asha.send("POST", "/plan/claim", { reference: "<b>" })).status, 400);
  const said = await asha.send("POST", "/plan/claim", { reference: "pay_Asha1" });
  assert.equal(said.status, 201);
  assert.ok(said.data.claim);
  assert.equal(said.data.plan.state, "over");
  assert.equal(said.data.payments.length, 0);
  assert.equal((await kabir.send("GET", "/plan")).data.claim, null);
  assert.ok((await asha.send("POST", `/admin/claims/${ashaId}`, { isPaid: true })).status >= 400);

  const { data } = await owner("GET", "/admin");
  assert.deepEqual(data.claims.map((claim: any) => [claim.studioName, claim.reference]), [["Asha Ink", "pay_Asha1"]]);
  assert.equal(data.totalPaise, 0);
});

test("two clicks on 'Received' add one month", async () => {
  const both = await Promise.all([1, 2].map(() => owner("POST", `/admin/claims/${ashaId}`, { isPaid: true })));
  assert.deepEqual(both.map(({ status }) => status).sort(), [200, 409]);
  const { plan, payments, claim } = (await asha.send("GET", "/plan")).data;
  assert.equal(plan.state, "paid");
  assert.ok(days(plan.until) > 27 && days(plan.until) < 32);
  assert.equal(payments.length, 1);
  assert.equal(claim, null);
  const { data } = await owner("GET", "/admin");
  assert.equal(data.monthPaise, 49900);
  assert.equal(data.payments[0].paymentId, "pay_Asha1");
});

test("the same payment ID doesn't pay twice, and 'Not received' adds nothing", async () => {
  await kabir.send("POST", "/plan/claim", { reference: "pay_Asha1" });
  assert.equal((await owner("POST", `/admin/claims/${kabirId}`, { isPaid: true })).status, 409);
  assert.equal((await owner("GET", "/admin")).data.claims.length, 1); // Still waiting for an answer
  assert.equal((await owner("POST", `/admin/claims/${kabirId}`, { isPaid: false })).status, 200);
  const { plan, claim } = (await kabir.send("GET", "/plan")).data;
  assert.equal(plan.state, "trial");
  assert.equal(claim, null);
  // Without an ID, twice, and the free days are not lost.
  for (const month of [1, 2]) {
    assert.equal((await kabir.send("POST", "/plan/claim", { reference: "" })).status, 201);
    assert.equal((await owner("POST", `/admin/claims/${kabirId}`, { isPaid: true })).status, 200, String(month));
  }
  assert.ok(days((await kabir.send("GET", "/plan")).data.plan.until) > 70);
});

test("taking the link away makes everything free again", async () => {
  assert.equal((await save("")).data.setup.payments, "off");
  assert.equal((await asha.send("GET", "/me")).data.plan, undefined);
});

test("before the last db:setup, the admin panel and payments still work", async () => {
  const old = await startApp({}, { razorpay: { keyId: "rzp_test_1", keySecret: "secret" }, admin: { email: "owner@example.com", password: "a long password" } }, 17);
  try {
    const artist = await old.signUp("9800000001", "Old Ink");
    assert.equal((await artist.send("GET", "/plan")).data.link, "");
    const admin = old.browser();
    await admin("POST", "/admin/login", { email: "owner@example.com", password: "a long password" });
    assert.equal((await admin("GET", "/admin")).data.payLink, "");
    assert.equal((await admin("POST", "/admin/pay-link", { link: LINK })).status, 503);
  } finally {
    await old.stop();
  }
});
