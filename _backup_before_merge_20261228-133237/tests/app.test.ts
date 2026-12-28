import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { createTicket } from "../server/secrets.ts";
import { startApp, tattooRequest } from "./helpers.ts";

let app: Awaited<ReturnType<typeof startApp>>;
let asha: Awaited<ReturnType<typeof app.signUp>>;
let kabir: Awaited<ReturnType<typeof app.signUp>>;
let ashasEnquiry: string;

before(async () => {
  app = await startApp();
  asha = await app.signUp("9876543210", "Black Lotus Tattoo");
  kabir = await app.signUp("9123456789", "Black Lotus Tattoo");
  await app.browser()("POST", `/book/${asha.slug}`, tattooRequest);
  const list = await asha.send("GET", "/enquiries");
  ashasEnquiry = list.data.enquiries[0].id;
});
after(() => app.stop());

test("a request from the booking link reaches the right artist", async () => {
  const { data } = await asha.send("GET", `/enquiries/${ashasEnquiry}`);
  assert.equal(data.enquiry.clientName, "Riya Sharma");
  assert.equal(data.enquiry.clientPhone, "919820011122");
  assert.equal(data.enquiry.status, "new");
  assert.equal(data.enquiry.events.length, 1);
});

test("two studios with the same name get different links", () => {
  assert.equal(asha.slug, "black-lotus-tattoo");
  assert.equal(kabir.slug, "black-lotus-tattoo-2");
});

test("an artist cannot see or change another artist's data", async () => {
  const list = await kabir.send("GET", "/enquiries");
  assert.deepEqual(list.data.enquiries, []);
  assert.deepEqual(list.data.counts, {});
  const path = `/enquiries/${ashasEnquiry}`;
  assert.equal((await kabir.send("GET", path)).status, 404);
  const change = await kabir.send("PATCH", path, { status: "declined" });
  assert.equal(change.status, 404);
  assert.equal((await asha.send("GET", path)).data.enquiry.status, "new");
});

test("the database itself keeps studios apart, even with a bug in our code", async () => {
  const { pglite } = app;
  const all = async (table: string) =>
    (await pglite.query(`SELECT * FROM ${table}`)).rows as any[];
  const tables = ["clients", "enquiries", "enquiry_events", "audit_log"];

  // Nobody logged in: nothing.
  for (const table of tables) assert.equal((await all(table)).length, 0, table);

  const studios = await all("studios");
  const ashasId = studios.find((row) => row.slug === asha.slug).id;
  const kabirsId = studios.find((row) => row.slug === kabir.slug).id;
  const as = (id: string) =>
    pglite.query("SELECT set_config('app.studio_id', $1, false)", [id]);

  await as(ashasId);
  assert.equal((await all("clients")).length, 1);
  const [client] = await all("clients");

  await as(kabirsId);
  for (const table of ["clients", "enquiries", "enquiry_events"]) {
    assert.equal((await all(table)).length, 0, table);
  }
  const stolen = await pglite.query("UPDATE enquiries SET status = 'declined'");
  assert.equal(stolen.affectedRows, 0);
  // Writing into another studio, or linking to its client, is refused.
  await assert.rejects(
    pglite.query("INSERT INTO clients (studio_id, name, phone) VALUES ($1, 'x', '1')", [ashasId]),
    /row-level security/,
  );
  await assert.rejects(
    pglite.query(
      `INSERT INTO enquiries (studio_id, client_id, source, idea, placement, size, budget, adult_confirmed)
       VALUES ($1, $2, 'x', 'x', 'x', 'x', 'x', true)`,
      [kabirsId, client.id],
    ),
    /foreign key/,
  );
  // History can't be rewritten, and the rules can't be switched off.
  await assert.rejects(pglite.query("DELETE FROM audit_log"), /permission denied/);
  await assert.rejects(pglite.query("UPDATE enquiry_events SET to_status = 'new'"), /permission denied/);
  await assert.rejects(pglite.query("ALTER TABLE clients DISABLE ROW LEVEL SECURITY"), /must be owner/);
  await as("");
});

test("every table with a studio_id has row-level security on", async () => {
  const { rows } = await app.pglite.query(
    `SELECT relname FROM pg_class
     WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace AND NOT relrowsecurity`,
  );
  assert.deepEqual(rows, []);
});

test("pages with data need a login", async () => {
  for (const path of ["/me", "/enquiries", `/enquiries/${ashasEnquiry}`, "/auth/devices"]) {
    assert.equal((await app.browser()("GET", path)).status, 401, path);
  }
  const forged = await app.browser()("GET", "/me", undefined, {
    cookie: "ink_session=made-up",
  });
  assert.equal(forged.status, 401);
});

test("the session cookie is hidden from scripts, and only its hash is saved", async () => {
  const { setCookie } = await app.browser()("POST", "/auth/login", {
    phone: "9876543210",
    password: "correct-horse",
  });
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Lax/);
  const token = setCookie.split(";")[0]!.split("=")[1]!;
  const { rows } = await app.pglite.query("SELECT token_hash FROM sessions");
  assert.ok(!JSON.stringify(rows).includes(token));
});

test("an expired login stops working", async () => {
  const visitor = await app.signUp("9000000001", "Old Login");
  await app.pglite.query(
    `UPDATE sessions SET expires_at = now() - interval '1 minute'
     WHERE user_id = (SELECT id FROM users WHERE phone = '919000000001')`,
  );
  assert.equal((await visitor.send("GET", "/me")).status, 401);
});

test("wrong OTPs and fake or old phone tickets are refused", async () => {
  const send = app.browser();
  const wrong = await send("POST", "/auth/verify-phone", {
    phone: "9000000002",
    proof: "000000",
  });
  assert.equal(wrong.status, 400);

  const signUp = (ticket: string) =>
    send("POST", "/auth/signup", {
      ticket,
      name: "Fake",
      city: "Pune",
      password: "correct-horse",
    });
  assert.equal((await signUp("919000000002.9999999999999.abc")).status, 401);
  const real = createTicket("919000000002", "test-secret");
  assert.equal((await signUp(real.replace("919000000002", "919876543210"))).status, 401);
  assert.equal((await signUp(createTicket("919000000002", "other-secret"))).status, 401);
});

test("a number can only have one account", async () => {
  await assert.rejects(app.signUp("9876543210", "Copy"), /already has an account/);
});

test("guessing a password is blocked", async () => {
  await app.signUp("9000000003", "Guess Me");
  const send = app.browser();
  const login = (password: string) =>
    send("POST", "/auth/login", { phone: "9000000003", password });
  for (let i = 0; i < 8; i += 1) assert.equal((await login("wrong-one")).status, 401);
  assert.equal((await login("correct-horse")).status, 429);
});

test("resetting the password logs out every device", async () => {
  const phone = "9000000004";
  const old = await app.signUp(phone, "Reset Me");
  const send = app.browser();
  const { data } = await send("POST", "/auth/verify-phone", { phone, proof: "123456" });
  assert.equal(data.hasAccount, true);
  await send("POST", "/auth/reset-password", { ticket: data.ticket, password: "brand-new-one" });
  assert.equal((await old.send("GET", "/me")).status, 401);
  assert.equal((await send("GET", "/me")).status, 200);
  const oldPassword = await app.browser()("POST", "/auth/login", { phone, password: "correct-horse" });
  assert.equal(oldPassword.status, 401);
});

test("an artist changes the password with the old one", async () => {
  const phone = "9000000014";
  const mine = await app.signUp(phone, "New Password");
  const other = app.browser();
  await other("POST", "/auth/login", { phone, password: "correct-horse" });
  const change = (current: string, password: string) => mine.send("POST", "/auth/change-password", { current, password });
  assert.equal((await change("wrong-one", "brand-new-one")).status, 400);
  assert.equal((await change("correct-horse", "short")).status, 400);
  assert.equal((await other("GET", "/me")).status, 200);
  assert.equal((await change("correct-horse", "brand-new-one")).status, 200);
  const me = await mine.send("GET", "/me");
  assert.equal(me.data.account.phone, `91${phone}`);
  assert.ok(!Number.isNaN(Date.parse(me.data.account.since)));
  assert.equal((await other("GET", "/me")).status, 401);
  assert.equal((await other("POST", "/auth/login", { phone, password: "correct-horse" })).status, 401);
  assert.equal((await other("POST", "/auth/login", { phone, password: "brand-new-one" })).status, 200);
  assert.equal((await app.browser()("POST", "/auth/change-password", { current: "brand-new-one", password: "correct-horse" })).status, 401);
  // Guessing it on a phone that is still logged in has a limit too.
  for (let i = 0; i < 6; i += 1) await change("wrong-one", "brand-new-one");
  assert.equal((await change("brand-new-one", "correct-horse")).status, 429);
});

test("an artist can log out a lost phone", async () => {
  const phone = "9000000005";
  const lost = await app.signUp(phone, "Lost Phone");
  const laptop = app.browser();
  await laptop("POST", "/auth/login", { phone, password: "correct-horse" });
  assert.equal((await laptop("GET", "/auth/devices")).data.devices.length, 2);
  await laptop("POST", "/auth/logout-others");
  assert.equal((await lost.send("GET", "/me")).status, 401);
  assert.equal((await laptop("GET", "/me")).status, 200);
  await laptop("POST", "/auth/logout");
  assert.equal((await laptop("GET", "/me")).status, 401);
});

test("the booking form refuses bad answers", async () => {
  const send = app.browser();
  const bad = [
    { idea: " " },
    { phone: "12345" },
    { adult: false },
    { preferredDate: "2020-01-01" },
    { preferredDate: "soon" },
    { name: "x".repeat(200) },
    { idea: { $ne: null } },
  ];
  for (const change of bad) {
    const { status } = await send("POST", `/book/${kabir.slug}`, { ...tattooRequest, ...change });
    assert.equal(status, 400, JSON.stringify(change));
  }
  assert.equal((await send("POST", "/book/nobody", tattooRequest)).status, 404);
  assert.deepEqual((await kabir.send("GET", "/enquiries")).data.enquiries, []);
});

test("bots and floods don't fill the enquiry list", async () => {
  const { send, slug } = await app.signUp("9000000006", "Flooded");
  const guest = app.browser();
  await guest("POST", `/book/${slug}`, { ...tattooRequest, website: "spam.com" });
  assert.equal((await send("GET", "/enquiries")).data.enquiries.length, 0);

  const results = await Promise.all(
    Array.from({ length: 7 }, () => guest("POST", `/book/${slug}`, tattooRequest)),
  );
  assert.equal(results.filter((result) => result.status === 201).length, 5);
  assert.equal(results.filter((result) => result.status === 429).length, 2);
});

test("a stranger cannot rename an existing client", async () => {
  await app.browser()("POST", `/book/${asha.slug}`, { ...tattooRequest, name: "Someone Else" });
  const { data } = await asha.send("GET", "/enquiries");
  assert.deepEqual(new Set(data.enquiries.map((row: any) => row.clientName)), new Set(["Riya Sharma"]));
});

test("changes from another website are refused", async () => {
  const { status } = await asha.send("PATCH", "/studio", { name: "Hacked", city: "X1" }, {
    origin: "https://evil.example",
  });
  assert.equal(status, 403);
});

test("declining and restoring an enquiry is recorded", async () => {
  const path = `/enquiries/${ashasEnquiry}`;
  await asha.send("PATCH", path, { status: "declined" });
  await asha.send("PATCH", path, { status: "declined" }); // A double tap
  const { data } = await asha.send("PATCH", path, { status: "new" });
  assert.deepEqual(
    data.enquiry.events.map((event: any) => event.toStatus),
    ["new", "declined", "new"],
  );
  assert.equal((await asha.send("PATCH", path, { status: "booked" })).status, 409);
});
