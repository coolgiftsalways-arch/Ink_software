import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { drizzle } from "drizzle-orm/pglite";

import { finishPage, startApp, tattooRequest } from "./helpers.ts";
import { applySite, DEFAULT_SITE, site } from "../server/site.ts";
import { createSettings } from "../server/settings.ts";
import { homeMarkdown } from "../server/markdown.ts";
import { siteHtml, withSite } from "../server/share.ts";
import { saved } from "../server/site.ts";

const admin = { email: "owner@example.com", password: "a-long-password" };
const KEY = "sk-ant-secret-one";
const real = globalThis.fetch;
let app: Awaited<ReturnType<typeof startApp>>;
let owner: ReturnType<typeof app.browser>;
let asha: Awaited<ReturnType<typeof app.signUp>>;
let models: string[] = [];

before(async () => {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.includes("api.anthropic.com")) return real(input, init);
    const headers = new Headers(init?.headers);
    const key = headers.get("x-api-key") ?? headers.get("authorization")?.replace("Bearer ", "");
    models.push(url.split("/").pop()!);
    if (key !== KEY) return Response.json({ type: "error", error: { type: "authentication_error", message: "no" } }, { status: 401 });
    return Response.json({ id: "claude-haiku-5-5", type: "model", display_name: "Haiku", created_at: "2026-01-01T00:00:00Z" });
  }) as typeof fetch;
  app = await startApp({}, { admin: { ...admin } });
  owner = app.browser();
  await owner("POST", "/admin/login", admin);
  asha = await app.signUp("9800000001", "Asha Ink");
});
after(async () => {
  globalThis.fetch = real;
  applySite({});
  await app.stop();
});

const put = (name: string, body: unknown) => owner("PUT", `/admin/settings/${name}`, body);

test("only the owner can change the website", async () => {
  const nobody = app.browser();
  for (const [method, path] of [["PUT", "/admin/settings/home"], ["DELETE", "/admin/settings/ai"], ["PUT", "/admin/photos/1"], ["PUT", "/admin/login-details"], ["DELETE", "/admin/artists/x"]] as const) {
    assert.equal((await nobody(method, path, {})).status, 401);
    assert.equal((await asha.send(method, path, {})).status, 404);
  }
  assert.equal((await app.pglite.query("SELECT * FROM owner_settings")).rows.length, 0);
  assert.equal((await put("nonsense", {})).status, 404);
  assert.equal((await put("constructor", {})).status, 404);
});

test("new prices and free days count at once, everywhere", async () => {
  for (const wrong of [{ month: 0, year: 100, trialDays: 5 }, { month: 100, year: 1300, trialDays: 5 }, { month: 100, year: 900, trialDays: 0 }, { month: 9.5, year: 90, trialDays: 5 }]) {
    assert.equal((await put("prices", wrong)).status, 400);
  }
  const { data } = await put("prices", { month: "599", year: "5990", trialDays: "30" });
  assert.deepEqual(data.prices, { month: 59900, year: 599000 });
  assert.match(homeMarkdown("https://ink.test"), /free for 30 days[^]*₹599 a month or ₹5,990 a year/);
  assert.match(siteHtml("https://ink.test", "/signup", '<meta name="robots" content="noindex" />'), /Free for 30 days/);
  const meera = await app.signUp("9800000002", "Meera Ink");
  const row = (await owner("GET", "/admin")).data.artists.find((artist: { slug: string }) => artist.slug === meera.slug);
  assert.equal(Math.round((Date.parse(row.until) - Date.now()) / 86_400_000), 30);
  // Another copy of the site, or this one after a restart, reads the same.
  applySite({});
  await app.settings.load();
  assert.equal(site.prices.month, 59900);
  assert.equal((await owner("DELETE", "/admin/settings/prices")).data.prices.month, 49900);
});

test("texts are checked, and can't break out of the page", async () => {
  const contact = { ...DEFAULT_SITE.contact, phone: "98765 43210" };
  assert.equal((await put("contact", contact)).data.site.contact.phone, "+91 98765 43210");
  for (const wrong of [{ whatsapp: "javascript:alert(1)" }, { profiles: ["javascript:alert(1)//https://x.in"] }, { email: "x" }, { postcode: "12" }, { phone: "12" }]) {
    assert.equal((await put("contact", { ...contact, ...wrong })).status, 400);
  }
  for (const link of ["javascript:alert(1)", "//evil.example", "/\\evil.example", "http://x.in"]) {
    assert.equal((await put("notice", { text: "Hi", link, where: "both" })).status, 400);
  }
  assert.equal((await put("notice", { text: "</script><b>", link: "/signup", where: "site" })).status, 200);
  assert.ok(!withSite('<div id="root"></div>', saved).includes("</script><b>"));
  assert.equal((await app.browser()("GET", "/site")).data.notice.link, "/signup");
  assert.equal((await put("looks", { hidden: ["made-up"] })).status, 400);
  assert.deepEqual((await put("looks", { hidden: ["futuristic"] })).data.site.looks.hidden, ["futuristic"]);
});

test("closed sign-up keeps new artists out, and nobody else", async () => {
  await put("signUp", { isOpen: false, text: "Back on Monday." });
  await assert.rejects(app.signUp("9800000003", "Late Ink"), /Back on Monday/);
  assert.equal((await app.browser()("POST", "/auth/login", { phone: "9800000001", password: "correct-horse" })).status, 200);
  await put("signUp", { isOpen: true, text: "" });
});

test("keys are checked, encrypted and never shown", async () => {
  assert.equal((await put("ai", { apiKey: "", model: "claude-haiku-5-5" })).status, 400);
  assert.match((await put("ai", { apiKey: "wrong", model: "claude-haiku-5-5" })).data.message, /doesn’t accept/);
  const { status, data } = await put("ai", { apiKey: KEY, model: "claude-haiku-5-5" });
  assert.equal(status, 200, data.message);
  assert.equal(data.setup.ai, true);
  assert.equal((await app.browser()("GET", `/book/${asha.slug}`)).data.ai, true);
  // The model alone: the key from before stays.
  assert.equal((await put("ai", { apiKey: "", model: "claude-sonnet-5-6" })).data.connections.ai.model, "claude-sonnet-5-6");
  assert.equal(models.at(-1), "claude-sonnet-5-6");

  const names = { request_received: "hello_client" };
  assert.equal((await put("whatsapp", { apiKey: "wa-secret-key", webhookSecret: "hook-secret-key", templates: names })).status, 200);
  assert.equal((await put("otp", { authKey: "otp-secret-key", widgetId: "", widgetToken: "" })).status, 400);
  assert.equal((await put("otp", { authKey: "otp-secret-key", widgetId: "w1", widgetToken: "tok-secret-key" })).status, 200);
  const seen = JSON.stringify([(await owner("GET", "/admin")).data, (await app.browser()("GET", "/site")).data]);
  await app.pglite.exec("RESET ROLE");
  const rows = JSON.stringify((await app.pglite.query("SELECT * FROM owner_settings")).rows);
  await app.pglite.exec("SET ROLE ink_app");
  for (const secret of [KEY, "wa-secret-key", "hook-secret-key", "otp-secret-key", "tok-secret-key"]) {
    assert.ok(!seen.includes(secret));
    assert.ok(!rows.includes(secret));
  }
  assert.equal((await owner("DELETE", "/admin/settings/ai")).data.setup.ai, false);
  assert.equal((await owner("DELETE", "/admin/settings/whatsapp")).data.connections.whatsapp.isReady, true); // The host's own key again
});

test("homepage photos can be replaced and put back", async () => {
  const photo = Buffer.concat([Buffer.from("ffd8ffe0", "hex"), Buffer.alloc(200_000, 7)]);
  assert.equal((await owner("PUT", "/admin/photos/5", { data: photo.toString("base64") })).status, 404);
  assert.equal((await owner("PUT", "/admin/photos/1", { data: Buffer.from("<svg>".repeat(50)).toString("base64") })).status, 400);
  assert.ok((await owner("PUT", "/admin/photos/2", { data: photo.toString("base64") })).data.site.photos[2]);
  const shown = await real(`${app.base}/site/photos/2`);
  assert.equal(shown.headers.get("content-type"), "image/jpeg");
  assert.ok(Buffer.from(await shown.arrayBuffer()).equals(photo));
  assert.equal((await owner("DELETE", "/admin/photos/2")).data.site.photos[2], undefined);
  assert.equal((await real(`${app.base}/site/photos/2`)).status, 404);
});

test("an artist can be edited, hidden from the search and given an end date", async () => {
  await finishPage(asha);
  const find = async () => (await app.browser()("GET", "/artists")).data.artists.map((artist: { name: string }) => artist.name);
  const row = async () => (await owner("GET", "/admin")).data.artists.find((artist: { slug: string }) => artist.slug === asha.slug);
  const { id } = await row();
  assert.deepEqual(await find(), ["Asha Ink"]);
  assert.equal((await owner("POST", `/admin/artists/${id}`, { action: "edit", name: "", city: "Pune", isListed: true })).status, 400);
  await owner("POST", `/admin/artists/${id}`, { action: "edit", name: "Asha Tattoo", city: "Pune", isListed: false });
  assert.deepEqual(await find(), []);
  assert.equal((await row()).city, "Pune");
  await owner("POST", `/admin/artists/${id}`, { action: "set_until", day: "2020-01-01" });
  assert.equal((await row()).state, "over");
  const day = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
  await owner("POST", `/admin/artists/${id}`, { action: "set_until", day });
  assert.deepEqual([(await row()).state, (await row()).until], ["trial", new Date(`${day}T23:59:59+05:30`).toISOString()]);
  assert.equal((await owner("POST", `/admin/artists/${id}`, { action: "set_until", day: "2099-01-01" })).status, 400);

  // Somebody who paid can also be moved to an earlier day.
  await app.pglite.exec("RESET ROLE");
  await app.pglite.query("UPDATE studio_plans SET paid_until = now() + interval '200 days' WHERE studio_id = $1", [id]);
  await app.pglite.exec("SET ROLE ink_app");
  const soon = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  await owner("POST", `/admin/artists/${id}`, { action: "set_until", day: soon });
  assert.deepEqual([(await row()).state, (await row()).until.slice(0, 10)], ["paid", soon]);
});

test("deleting an artist needs the name, takes everything, and spares who paid", async () => {
  const gone = await app.signUp("9800000004", "Gone Ink");
  await app.browser()("POST", `/book/${gone.slug}`, tattooRequest);
  await gone.send("PATCH", "/studio", { name: "Gone Ink", city: "Goa", address: "" });
  const all = async () => (await owner("GET", "/admin")).data.artists as { id: string; slug: string; name: string }[];
  const { id } = (await all()).find((artist) => artist.slug === gone.slug)!;
  const count = async (table: string) => {
    await app.pglite.exec("RESET ROLE");
    const { rows } = await app.pglite.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE studio_id = $1`, [id]);
    await app.pglite.exec("SET ROLE ink_app");
    return rows[0]!.n;
  };
  assert.equal(await count("enquiries"), 1);
  await assert.rejects(app.pglite.query("SELECT admin_delete_studio($1)", [id]), /Only for admins/);
  assert.equal((await owner("DELETE", `/admin/artists/${id}`, { name: "gone" })).status, 400);

  await app.pglite.exec("RESET ROLE");
  await app.pglite.query("INSERT INTO payments (studio_id, order_id, amount_paise, plan, paid_at) VALUES ($1, 'o1', 49900, 'month', now())", [id]);
  await app.pglite.exec("SET ROLE ink_app");
  assert.equal((await owner("DELETE", `/admin/artists/${id}`, { name: "Gone Ink" })).status, 409);
  await app.pglite.exec("RESET ROLE");
  await app.pglite.query("DELETE FROM payments WHERE studio_id = $1", [id]);
  await app.pglite.exec("SET ROLE ink_app");

  const before = (await all()).length;
  const { status, data } = await owner("DELETE", `/admin/artists/${id}`, { name: "Gone Ink" });
  assert.equal(status, 200);
  assert.equal(data.artists.length, before - 1);
  for (const table of ["enquiries", "clients", "audit_log", "studio_plans", "sessions"]) assert.equal(await count(table), 0);
  assert.equal((await gone.send("GET", "/me")).status, 401);
  assert.equal((await app.browser()("POST", "/auth/login", { phone: "9800000004", password: "correct-horse" })).status, 401);
  await app.signUp("9800000004", "Gone Ink"); // The number is free again
});

test("the owner changes the login, and a new one at the host always wins", async () => {
  const other = app.browser();
  await other("POST", "/admin/login", admin);
  const change = (body: object) => owner("PUT", "/admin/login-details", body);
  assert.equal((await change({ current: "wrong", email: admin.email, password: "another-password" })).status, 400);
  assert.equal((await change({ current: admin.password, email: admin.email, password: "short" })).status, 400);
  assert.equal((await change({ current: admin.password, email: "Boss@Example.com", password: "another-password" })).status, 200);
  assert.equal((await owner("GET", "/admin")).status, 200); // Still in here
  assert.equal((await other("GET", "/admin")).status, 401);
  assert.equal((await other("POST", "/admin/login", admin)).status, 401);
  assert.equal((await other("POST", "/admin/login", { email: "boss@example.com", password: "another-password" })).status, 200);

  const at = async (login: typeof admin) => {
    const config = { ...structuredClone(app.config), admin: login };
    await createSettings(drizzle(app.pglite), config).load();
    return config.admin;
  };
  assert.equal((await at({ ...admin })).email, "boss@example.com"); // After a restart
  const rescue = { email: "owner@example.com", password: "a-brand-new-password" };
  assert.deepEqual(await at({ ...rescue }), rescue);
});

test("before db:setup the site works, and the panel says what to do", async () => {
  const old = await startApp({}, { admin: { ...admin } }, 31);
  try {
    const boss = old.browser();
    await boss("POST", "/admin/login", admin);
    const { status, data } = await boss("GET", "/admin");
    assert.equal(status, 200);
    assert.equal(data.canChange, false);
    assert.match((await boss("PUT", "/admin/settings/home", { headline: "h", words: "a", about: "b" })).data.message, /db:setup/);
    await old.signUp("9800000001", "Old Ink");
  } finally {
    await old.stop();
  }
});
