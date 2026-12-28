import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";

import { daytime, indiaDay } from "../server/time.ts";
import { booking, startApp, tattooRequest, WEBHOOK_SECRET } from "./helpers.ts";

let app: Awaited<ReturnType<typeof startApp>>;
let asha: Awaited<ReturnType<typeof app.signUp>>;
let kabir: Awaited<ReturnType<typeof app.signUp>>;

const NOON = new Date(`${indiaDay()}T12:00:00+05:30`);
const quote = { amount: 8000, offeredDate: "", offeredTime: "4 pm", message: "Hi Riya", followUp: "2" };

/* Stands in for WhatsApp. */
const realFetch = globalThis.fetch;
let sent: any[] = [];
let answer: () => Response | Promise<Response>;
const accepted = () => Response.json({ result: true }, { status: 201 });

before(async () => {
  globalThis.fetch = async (input, init) => {
    if (!String(input).includes("interakt")) return realFetch(input, init);
    sent.push(JSON.parse(String(init!.body)));
    return answer();
  };
  app = await startApp();
  asha = await app.signUp("9876543210", "Black Lotus Tattoo");
  kabir = await app.signUp("9123456789", "Kabir Ink");
});
beforeEach(() => {
  sent = [];
  answer = accepted;
  app.jobs.length = 0;
});
after(async () => {
  globalThis.fetch = realFetch;
  await app.stop();
});

let phone = 9820000000;
/* A new client sends a request. Returns the enquiry's address. */
async function request(change = {}) {
  phone += 1;
  const result = await app.browser()("POST", `/book/${asha.slug}`, {
    ...tattooRequest,
    phone: String(phone),
    ...change,
  });
  assert.equal(result.status, 201, result.data.message);
  const { data } = await asha.send("GET", "/enquiries");
  return `/enquiries/${data.enquiries[0].id}`;
}
async function requestAndQuote(change = {}) {
  const path = await request();
  app.jobs.length = 0;
  const result = await asha.send("POST", `${path}/quotes`, { ...quote, ...change });
  assert.equal(result.status, 201, result.data.message);
  return path;
}
const read = async (path: string) => (await asha.send("GET", path)).data.enquiry;
const run = (index = 0, isLastTry = false, now = NOON) =>
  app.liveAutomations.send(app.jobs[index]!.job, isLastTry, now);

test("a quote is saved with its price and follow-up day", async () => {
  const path = await requestAndQuote();
  const enquiry = await read(path);
  assert.equal(enquiry.status, "quoted");
  assert.equal(enquiry.quotes[0].amountPaise, 800_000);
  assert.equal(enquiry.followUpOn, indiaDay(new Date(), 2));
  assert.equal(app.jobs.length, 1);
  const list = await asha.send("GET", "/enquiries?status=quoted");
  assert.equal(list.data.enquiries[0].pricePaise, 800_000);
});

test("bad quotes are refused", async () => {
  const path = await request();
  for (const change of [
    { amount: 0 }, { amount: 99.5 }, { amount: "800" }, { amount: 2_000_000 },
    { message: " " }, { followUp: "5" }, { offeredDate: "2020-01-01" },
  ]) {
    const result = await asha.send("POST", `${path}/quotes`, { ...quote, ...change });
    assert.equal(result.status, 400, JSON.stringify(change));
  }
  assert.equal((await read(path)).status, "new");
});

test("steps can only happen in the right order", async () => {
  const path = await request();
  const go = async (status: string) => (await asha.send("PATCH", path, { status })).status;
  assert.equal(await go("booked"), 409);
  assert.equal(await go("quoted"), 409);
  await asha.send("POST", `${path}/quotes`, quote);
  assert.equal(await go("new"), 409);
  assert.equal(await go("booked"), 409); // Needs a date
  assert.equal((await asha.send("PUT", `${path}/booking`, booking())).status, 200);
  assert.equal((await asha.send("POST", `${path}/quotes`, quote)).status, 409);
  assert.equal(await go("completed"), 200);
  assert.equal(await go("quoted"), 409);
  assert.equal(await go("booked"), 200);
  assert.equal(await go("quoted"), 200);
  assert.equal(await go("declined"), 200);
  assert.equal(await go("new"), 409);
  assert.equal(await go("quoted"), 200);
});

test("another artist can't see or touch quotes, messages or settings", async () => {
  const path = await requestAndQuote();
  assert.equal((await kabir.send("POST", `${path}/quotes`, quote)).status, 404);
  assert.equal((await kabir.send("POST", `${path}/followed-up`)).status, 404);
  assert.equal((await kabir.send("PATCH", path, { status: "booked" })).status, 404);
  const { pglite } = app;
  const studios = (await pglite.query("SELECT id, slug FROM studios")).rows as any[];
  const kabirsId = studios.find((row) => row.slug === kabir.slug).id;
  for (const id of ["", kabirsId]) {
    await pglite.query("SELECT set_config('app.studio_id', $1, false)", [id]);
    for (const table of ["quotes", "messages", "automation_settings"]) {
      assert.equal((await pglite.query(`SELECT * FROM ${table}`)).rows.length, 0, table);
    }
  }
  await pglite.query("SELECT set_config('app.studio_id', '', false)");
  await assert.rejects(pglite.query("SELECT * FROM message_stops"), /permission denied/);
});

test("a due follow-up is shown until the artist deals with it", async () => {
  const path = await requestAndQuote({ followUp: "test" });
  const due = async () => (await asha.send("GET", "/enquiries?status=due")).data;
  assert.equal((await due()).dueCount, 0); // The app will do it.
  await app.automations.send(app.jobs[0]!.job, false); // Test mode: not sent
  assert.equal((await due()).dueCount, 1);
  assert.equal((await due()).enquiries.length, 1);
  await asha.send("POST", `${path}/followed-up`);
  assert.equal((await due()).dueCount, 0);
});

test("messaging the client personally cancels the automatic follow-up", async () => {
  const path = await requestAndQuote();
  await asha.send("POST", `${path}/followed-up`);
  await run();
  assert.equal(sent.length, 0);
});

test("a new request messages the client and the artist, without links", async () => {
  const path = await request({ name: "Riya www.bad.com", idea: "Fern, see https://bad.com/x now" });
  assert.equal(app.jobs.length, 2);
  await run(0);
  await run(1);
  const client = sent.find((item) => item.template.name === "received");
  const artist = sent.find((item) => item.template.name === "alert");
  assert.equal(client.phoneNumber, String(phone));
  assert.deepEqual(client.template.bodyValues, ["Riya", "Black Lotus Tattoo"]);
  assert.equal(artist.phoneNumber, "9876543210");
  assert.equal(artist.template.bodyValues[1], "Fern, see now");
  assert.deepEqual((await read(path)).messages.map((item: any) => item.status), ["sent", "sent"]);
});

test("test mode never sends anything", async () => {
  const path = await request();
  for (const { job } of app.jobs) await app.automations.send(job, false);
  assert.equal(sent.length, 0);
  assert.equal((await read(path)).messages[0].reason, "test");
});

test("a message is never sent twice", async () => {
  await requestAndQuote();
  await run();
  await run();
  assert.equal(sent.length, 1);

  // The server stopped in the middle: don't guess, don't repeat.
  const path = await requestAndQuote();
  const { studioId, messageId } = app.jobs[0]!.job;
  await app.pglite.query("SELECT set_config('app.studio_id', $1, false)", [studioId]);
  await app.pglite.query("UPDATE messages SET status = 'sending' WHERE id = $1", [messageId]);
  await app.pglite.query("SELECT set_config('app.studio_id', '', false)");
  await run();
  assert.equal(sent.length, 1);
  assert.equal((await read(path)).messages.at(-1).reason, "unconfirmed");
});

test("no follow-up after a booking, a decline or a newer quote", async () => {
  await asha.send("PATCH", await requestAndQuote(), { status: "declined" });
  await run();
  await asha.send("PUT", `${await requestAndQuote()}/booking`, booking());
  await run();
  const path = await requestAndQuote();
  await asha.send("POST", `${path}/quotes`, { ...quote, amount: 9000 });
  await run(0);
  assert.equal(sent.length, 0);
  await run(1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].template.bodyValues[2], "₹9,000");
});

test("nothing is sent at night", async () => {
  await requestAndQuote();
  await run(0, false, new Date("2027-01-08T23:30:00+05:30"));
  assert.equal(sent.length, 0);
  assert.equal(app.jobs[1]!.at.toISOString(), "2027-01-09T03:30:00.000Z"); // 9 am
  await run(1, false, new Date("2027-01-09T09:00:00+05:30"));
  assert.equal(sent.length, 1);
  const morning = new Date("2027-01-08T06:00:00+05:30");
  assert.equal(daytime(morning).toISOString(), "2027-01-08T03:30:00.000Z");
});

test("a busy WhatsApp is tried again, a refusal or timeout is not", async () => {
  let path = await requestAndQuote();
  answer = () => new Response("", { status: 429 });
  await assert.rejects(run());
  answer = accepted;
  await run();
  assert.equal((await read(path)).messages.at(-1).status, "sent");

  path = await requestAndQuote();
  answer = () => Response.json({ result: false, message: "No template" }, { status: 400 });
  await run();
  assert.equal((await read(path)).messages.at(-1).reason, "rejected");

  path = await requestAndQuote();
  answer = () => Promise.reject(new DOMException("Too slow", "TimeoutError"));
  await run();
  assert.equal((await read(path)).messages.at(-1).reason, "unconfirmed");
});

test("an artist can switch a message off", async () => {
  await requestAndQuote();
  const set = (enabled: boolean) =>
    asha.send("PATCH", "/automations", { kind: "quote_follow_up", enabled });
  const { data } = await set(false);
  assert.equal(data.automations.find((item: any) => item.kind === "quote_follow_up").enabled, false);
  await run();
  assert.equal(sent.length, 0);
  await requestAndQuote();
  assert.equal(app.jobs.length, 0);
  await set(true);
});

test("STOP and START from the client are respected", async () => {
  const webhook = (text: string, secret = WEBHOOK_SECRET) => {
    const body = JSON.stringify({
      type: "message_received",
      data: { customer: { channel_phone_number: `91${phone}` }, message: { message: text } },
    });
    const signature = createHmac("sha256", secret).update(body).digest("hex");
    return realFetch(`${app.base}/webhooks/interakt`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Interakt-Signature": `sha256=${signature}` },
      body,
    });
  };
  const path = await requestAndQuote();
  assert.equal((await webhook("STOP", "wrong")).status, 401);
  assert.equal((await webhook(" Stop ")).status, 200);
  await run();
  assert.equal(sent.length, 0);
  assert.equal((await read(path)).messages.at(-1).reason, "stopped");

  await webhook("start");
  await asha.send("POST", `${path}/quotes`, quote);
  await run(1);
  assert.equal(sent.length, 1);
});

test("a foreign number is skipped, not guessed", async () => {
  const path = await request({ phone: "+44 7700 900123" });
  await run(0);
  assert.equal((await read(path)).messages[0].reason, "foreign_number");
  assert.equal(sent.length, 0);
});

test("a flood of requests can't run up the WhatsApp bill", async () => {
  await app.pglite.exec("RESET ROLE");
  await app.pglite.query(`
    INSERT INTO messages (studio_id, enquiry_id, kind, once_key, "values", body, send_at)
    SELECT studio_id, id, 'artist_alert', 'x' || n, '[]', '', now()
    FROM (SELECT * FROM enquiries LIMIT 1) e, generate_series(1, 100) n`);
  await app.pglite.exec("SET ROLE ink_app");
  await request();
  assert.equal(app.jobs.length, 0);
});
