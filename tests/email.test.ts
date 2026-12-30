import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startApp } from "./helpers.ts";

const mail = { host: "smtp.hostinger.com", user: "main@ink.test", password: "right", from: "noreply@ink.test" };
let app: Awaited<ReturnType<typeof startApp>>;
before(async () => {
  app = await startApp({}, { isDev: false, mail, adminPhones: ["919000000001"] });
});
after(() => app.stop());

const codeIn = (to: string) => app.mails.filter((one) => one.to === to).at(-1)!.text.match(/\b\d{6}\b/)![0];
const other = (code: string) => (code === "111111" ? "222222" : "111111");

async function prove(purpose: "signup" | "reset", phone: string, email: string) {
  const send = app.browser();
  const { data, status } = await send("POST", "/auth/email-code", { purpose, phone, email });
  assert.equal(status, 200, data.message);
  await new Promise((resolve) => setTimeout(resolve, 20));
  const proof = await send("POST", "/auth/verify-email", { id: data.id, code: codeIn(email) });
  assert.equal(proof.status, 200, proof.data.message);
  return { send, ...proof.data } as { send: typeof send; ticket: string; hasAccount: boolean };
}
const details = { name: "Asha Ink", city: "Pune", password: "correct-horse" };

test("an artist signs up with a code by email", async () => {
  const settings = await app.browser()("GET", "/auth/otp-settings");
  assert.deepEqual([settings.data.email, settings.data.sms, settings.data.testMode], [true, false, false]);
  const { send, ticket, hasAccount } = await prove("signup", "9000000001", " Asha@Example.com".trim().toLowerCase());
  assert.equal(hasAccount, false);
  assert.match(app.mails.at(-1)!.text, /\+91 90000 00001/);
  // The button opens the page with the code filled in.
  const id = app.mails.at(-1)!.text.match(/https:\/\/ink\.test\/signup#id=([\da-f-]{36})&code=\d{6}\n/)![1]!;
  assert.ok(app.mails.at(-1)!.html!.includes(`https://ink.test/signup#id=${id}&amp;code=`));
  assert.equal((await send("POST", "/auth/signup", { ticket, ...details })).status, 201);
  const me = (await send("GET", "/me")).data;
  assert.equal(me.account.email, "asha@example.com");
  // Her number is in ADMIN_PHONES, but nobody proved it.
  assert.equal(me.isAdmin, false);
  assert.notEqual((await send("GET", "/admin")).status, 200);
  assert.equal((await app.browser()("POST", "/auth/login", { phone: "9000000001", password: details.password })).status, 200);
});

test("a code works once, five tries at most, and only for its own purpose", async () => {
  const send = app.browser();
  const ask = async (email: string) => (await send("POST", "/auth/email-code", { purpose: "signup", phone: "9000000002", email })).data.id;
  const check = (id: string, code: string) => send("POST", "/auth/verify-email", { id, code }).then((answer) => answer.status);

  const once = await ask("once@example.com");
  assert.equal(await check(once, other(codeIn("once@example.com"))), 400);
  assert.equal(await check(once, codeIn("once@example.com")), 200);
  assert.equal(await check(once, codeIn("once@example.com")), 400);

  const guessed = await ask("guess@example.com");
  for (let n = 0; n < 5; n += 1) assert.equal(await check(guessed, other(codeIn("guess@example.com"))), 400);
  assert.equal(await check(guessed, codeIn("guess@example.com")), 400);

  const late = await ask("late@example.com");
  await app.pglite.exec("RESET ROLE; UPDATE email_codes SET expires_at = now() - interval '1 second'; SET ROLE ink_app");
  assert.equal(await check(late, codeIn("late@example.com")), 400);
  assert.equal((await send("POST", "/auth/verify-email", { id: "x", code: "123456" })).status, 400);
  assert.equal((await send("POST", "/auth/email-code", { purpose: "signup", phone: "9000000002", email: "no-address" })).status, 400);
});

test("somebody else’s email never opens an account", async () => {
  // The thief types Asha's number and an own email.
  const thief = await prove("signup", "9000000001", "thief@example.com");
  assert.equal(thief.hasAccount, true);
  assert.equal((await thief.send("POST", "/auth/reset-password", { ticket: thief.ticket, password: "stolen-now" })).status, 401);
  assert.equal((await thief.send("POST", "/auth/signup", { ticket: thief.ticket, ...details })).status, 409);
  // Changed tickets don't count either.
  const [kind, payload, signature] = thief.ticket.split(".");
  const read = JSON.parse(Buffer.from(payload!, "base64url").toString());
  const fake = Buffer.from(JSON.stringify({ ...read, purpose: "reset", email: "asha@example.com" })).toString("base64url");
  for (const ticket of [`${kind}.${fake}.${signature}`, `email.${payload}.é${signature!.slice(1)}`, "email", ""]) {
    assert.equal((await thief.send("POST", "/auth/reset-password", { ticket, password: "stolen-now" })).status, 401);
  }
  // A second free trial with the same email.
  const again = await prove("signup", "9000000003", "asha@example.com");
  assert.equal(again.hasAccount, true);
  assert.equal((await again.send("POST", "/auth/signup", { ticket: again.ticket, ...details })).status, 409);
});

test("a forgotten password goes only to the account’s own email", async () => {
  const before = app.mails.length;
  const send = app.browser();
  const unknown = await send("POST", "/auth/email-code", { purpose: "reset", phone: "9000000009", email: "thief@example.com" });
  assert.deepEqual([unknown.status, Object.keys(unknown.data)], [200, ["id", "isTest"]]);
  assert.equal(app.mails.length, before);
  assert.equal((await send("POST", "/auth/verify-email", { id: unknown.data.id, code: "000000" })).status, 400);

  const { data } = await send("POST", "/auth/email-code", { purpose: "reset", phone: "9000000001", email: "thief@example.com" });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(app.mails.slice(before).map(({ to }) => to), ["asha@example.com"]);
  const { ticket } = (await send("POST", "/auth/verify-email", { id: data.id, code: codeIn("asha@example.com") })).data;
  assert.equal((await send("POST", "/auth/signup", { ticket, ...details })).status, 401);
  assert.equal((await send("POST", "/auth/reset-password", { ticket, password: "new-password" })).status, 200);
  assert.equal((await app.browser()("POST", "/auth/login", { phone: "9000000001", password: details.password })).status, 401);
});

test("an artist changes the email with the password, and the old one hears about it", async () => {
  const send = app.browser();
  await send("POST", "/auth/login", { phone: "9000000001", password: "new-password" });
  assert.equal((await send("POST", "/auth/email", { email: "new@example.com", password: "wrong" })).status, 400);
  const { data } = await send("POST", "/auth/email", { email: "new@example.com", password: "new-password" });
  // This code is not one for logging in.
  assert.equal((await app.browser()("POST", "/auth/verify-email", { id: data.id, code: codeIn("new@example.com") })).status, 400);
  const saved = await send("POST", "/auth/email/confirm", { id: data.id, code: codeIn("new@example.com") });
  assert.deepEqual([saved.status, saved.data.email], [200, "new@example.com"]);
  assert.equal(app.mails.at(-1)!.to, "asha@example.com");
  assert.equal((await send("GET", "/me")).data.account.email, "new@example.com");
  assert.equal((await app.browser()("POST", "/auth/email", { email: "a@b.co", password: "x" })).status, 401);
});

test("an SMS takes a number back from whoever used it first", async () => {
  const dev = await startApp({}, { adminPhones: ["919000000005"] }); // Every code is 123456
  const thief = dev.browser();
  const { id } = (await thief("POST", "/auth/email-code", { purpose: "signup", phone: "9000000005", email: "thief@example.com" })).data;
  const { ticket } = (await thief("POST", "/auth/verify-email", { id, code: "123456" })).data;
  assert.equal((await thief("POST", "/auth/signup", { ticket, ...details })).status, 201);
  const real = dev.browser();
  const proven = (await real("POST", "/auth/verify-phone", { phone: "9000000005", proof: "123456" })).data;
  assert.equal((await real("POST", "/auth/reset-password", { ticket: proven.ticket, password: "mine-again" })).status, 200);
  const me = (await real("GET", "/me")).data;
  assert.deepEqual([me.account.email, me.isAdmin], [null, true]);
  assert.equal((await thief("GET", "/me")).status, 401);
  await dev.stop();
});

test("before db:setup nothing breaks, and SMS works as it did", async () => {
  const old = await startApp({}, {}, 33);
  const { send } = await old.signUp("9000000007", "Old Database");
  assert.equal((await send("GET", "/me")).data.account.email, null);
  const settings = (await send("GET", "/auth/otp-settings")).data;
  assert.deepEqual([settings.email, settings.sms], [false, true]);
  assert.equal((await send("POST", "/auth/email-code", { purpose: "signup", phone: "9000000008", email: "a@example.com" })).status, 503);
  const { ticket } = (await send("POST", "/auth/verify-phone", { phone: "9000000007", proof: "123456" })).data;
  assert.equal((await send("POST", "/auth/reset-password", { ticket, password: "other-password" })).status, 200);
  await old.stop();
});

test("on localhost a mailbox sends real codes, and without one nothing is sent", async () => {
  const ask = { purpose: "signup", phone: "9000000006", email: "dev@example.com" };
  const real = await startApp({}, { mail });
  const answer = (await real.browser()("POST", "/auth/email-code", ask)).data;
  assert.equal(answer.isTest, false);
  assert.equal(real.mails.length, 1);
  await real.stop();
  const plain = await startApp();
  assert.equal((await plain.browser()("POST", "/auth/email-code", ask)).data.isTest, true);
  assert.equal(plain.mails.length, 0);
  await plain.stop();
});

test("the admin sees that sign-up works, and never the mailbox", async () => {
  const login = { email: "owner@example.com", password: "a long password" };
  const panel = await startApp({}, { isDev: false, mail, admin: login });
  const owner = panel.browser();
  await owner("POST", "/admin/login", login);
  const { data } = await owner("GET", "/admin");
  assert.equal(data.setup.otp, true);
  assert.ok(!JSON.stringify(data).includes(mail.user));
  assert.equal((await owner("PUT", "/admin/settings/mail", mail)).status, 404);
  await panel.stop();
});

test("a mailbox that refuses says so without details", async () => {
  const broken = await startApp({}, { mail: { ...mail, password: "wrong" } });
  const answer = await broken.browser()("POST", "/auth/email-code", { purpose: "signup", phone: "9000000006", email: "dev@example.com" });
  assert.deepEqual([answer.status, answer.data.message], [502, "The email couldn’t be sent. Check the address and try again."]);
  await broken.stop();
});
