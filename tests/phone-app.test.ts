import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startApp } from "./helpers.ts";

let app: Awaited<ReturnType<typeof startApp>>;
let asha: Awaited<ReturnType<typeof app.signUp>>;
const jpeg = Buffer.concat([Buffer.from("ffd8ffe0", "hex"), Buffer.alloc(300, 7)]).toString("base64");
const login = { phone: "9876543210", password: "correct-horse" };

before(async () => {
  app = await startApp();
  asha = await app.signUp(login.phone, "Black Lotus Tattoo");
  await app.signUp("9123456789", "Kabir Ink");
});
after(() => app.stop());

test("the phone app logs in with a token, and a browser never sees one", async () => {
  const web = await app.browser()("POST", "/auth/login", login);
  assert.equal(web.data.token, undefined);
  assert.match(web.setCookie, /HttpOnly/);

  const phone = await app.browser()("POST", "/auth/login", login, { "X-Ink-App": "Android" });
  assert.equal(phone.status, 200);
  assert.equal(phone.setCookie, "");
  const mine = { Authorization: `Bearer ${phone.data.token}` };
  const send = app.browser();
  assert.equal((await send("GET", "/me", undefined, mine)).data.studio.name, "Black Lotus Tattoo");
  const { data } = await send("GET", "/auth/devices", undefined, mine);
  assert.ok(JSON.stringify(data).includes("Ink app on Android"));

  assert.equal((await send("GET", "/me", undefined, { Authorization: "Bearer wrong" })).status, 401);
  assert.equal((await send("POST", "/auth/logout", undefined, mine)).status, 200);
  assert.equal((await send("GET", "/me", undefined, mine)).status, 401);
});

test("the app lists artists who show their work", async () => {
  const send = app.browser();
  assert.deepEqual((await send("GET", "/artists")).data, { artists: [] });
  await asha.send("POST", "/portfolio/photos", { kind: "work", width: 800, height: 800, small: jpeg, large: jpeg });
  const { data } = await send("GET", "/artists");
  assert.deepEqual(data.artists.map((artist: { slug: string }) => artist.slug), [asha.slug]);
  assert.ok(data.artists[0].coverId);
  assert.ok(!JSON.stringify(data).includes(login.phone));
});

test("while developing, Expo’s own address may use the API, others may not", async () => {
  const send = app.browser();
  for (const port of [8081, 8082]) {
    const expo = await send("POST", "/auth/login", login, { Origin: `http://localhost:${port}`, "X-Ink-App": "Browser" });
    assert.ok(expo.data.token);
  }
  assert.equal((await send("POST", "/auth/login", login, { Origin: "https://evil.example" })).status, 403);
});
