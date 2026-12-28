import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { drizzle } from "drizzle-orm/pglite";

import { publicPage } from "../server/portfolio.ts";
import { artistHtml } from "../server/share.ts";
import { THEME_IDS } from "../server/themes.ts";
import { contrast, lookOf, THEMES, themeStyle } from "../web/src/themes.ts";
import { startApp, tattooRequest } from "./helpers.ts";

let app: Awaited<ReturnType<typeof startApp>>;
let asha: Awaited<ReturnType<typeof app.signUp>>;
let kabir: Awaited<ReturnType<typeof app.signUp>>;

/* Starts like a JPEG, which is what the server checks. */
const jpeg = (size = 500, fill = 1) =>
  Buffer.concat([Buffer.from("ffd8ff", "hex"), Buffer.alloc(size, fill)]).toString("base64");
const photo = (change = {}) => ({
  kind: "work", title: "Fern", style: "Fine line", width: 800, height: 1000,
  small: jpeg(), large: jpeg(300_000, 2), ...change,
});
const details = {
  bio: "I love fine lines.", startedYear: 2018, styles: ["Fine line"], startingPrice: 3000,
  instagram: "https://www.instagram.com/black.lotus/?hl=en", hours: "Tue to Sun", showAddress: false,
};

before(async () => {
  app = await startApp();
  asha = await app.signUp("9876543210", "Black Lotus Tattoo");
  kabir = await app.signUp("9123456789", "Kabir Ink");
});
after(() => app.stop());

const page = async (slug: string) => (await app.browser()("GET", `/book/${slug}`)).data;
const upload = async (change = {}, artist = asha) => {
  const { status, data } = await artist.send("POST", "/portfolio/photos", photo(change));
  assert.equal(status, 201, data.message);
  return data;
};

test("a new artist's page works before anything is filled in", async () => {
  const { name, photos, bio, startingPricePaise } = await page(asha.slug);
  assert.deepEqual([name, photos, bio, startingPricePaise], ["Black Lotus Tattoo", [], "", null]);
});

test("details appear on the public page, the address only if chosen", async () => {
  await asha.send("PATCH", "/studio", { name: "Black Lotus Tattoo", city: "Mumbai", address: "12 Hill Road" });
  assert.equal((await asha.send("PUT", "/portfolio", details)).status, 200);
  let shown = await page(asha.slug);
  assert.equal(shown.instagram, "black.lotus");
  assert.equal(shown.startingPricePaise, 300_000);
  assert.equal(shown.address, "");
  assert.ok(!("id" in shown) && !JSON.stringify(shown).includes("9876543210"));
  await asha.send("PUT", "/portfolio", { ...details, showAddress: true });
  shown = await page(asha.slug);
  assert.equal(shown.address, "12 Hill Road");
});

test("wrong details are refused", async () => {
  for (const change of [
    { bio: "x".repeat(1300) }, { startedYear: 2099 }, { styles: ["Nonsense"] },
    { startingPrice: -5 }, { instagram: "bad name!" }, { instagram: "javascript:alert(1)" },
  ]) {
    const result = await asha.send("PUT", "/portfolio", { ...details, ...change });
    assert.equal(result.status, 400, JSON.stringify(change));
  }
});

test("the artist's own chat questions appear on the page", async () => {
  const questions = [{ question: "Do I pay a deposit?", answer: "Yes, 20 percent." }];
  assert.equal((await asha.send("PUT", "/portfolio", { ...details, questions })).status, 200);
  assert.deepEqual((await page(asha.slug)).questions, questions);
  assert.deepEqual((await page(kabir.slug)).questions, []);
  for (const wrong of [
    [{ question: "Deposit?", answer: " " }], [questions[0], questions[0]], [{ question: "x".repeat(81), answer: "Yes" }],
    Array.from({ length: 7 }, (_, index) => ({ question: `Question ${index}`, answer: "Yes" })),
  ]) {
    assert.equal((await asha.send("PUT", "/portfolio", { ...details, questions: wrong })).status, 400);
  }
});

test("a photo is stored, shown to everybody and cached", async () => {
  const { photos } = await upload();
  const response = await fetch(`${app.base}/book/${asha.slug}/photos/${photos[0].id}/large.jpg`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/jpeg");
  assert.match(response.headers.get("cache-control")!, /immutable/);
  assert.equal((await response.arrayBuffer()).byteLength, 300_003);
  // Through another artist's address it doesn't exist.
  const wrong = await fetch(`${app.base}/book/${kabir.slug}/photos/${photos[0].id}/large.jpg`);
  assert.equal(wrong.status, 404);
});

test("only real, small enough photos from somebody logged in", async () => {
  const text = Buffer.from("<svg onload=alert(1)>".repeat(20)).toString("base64");
  for (const change of [
    { small: text }, { large: jpeg(800_000) }, { small: jpeg(210_000) }, { width: 0 }, { style: "x" },
  ]) {
    const result = await asha.send("POST", "/portfolio/photos", photo(change));
    assert.equal(result.status, 400);
  }
  assert.equal((await asha.send("POST", "/portfolio/photos", photo({ large: jpeg(2_000_000) }))).status, 413);
  assert.equal((await app.browser()("POST", "/portfolio/photos", photo())).status, 401);
});

test("photos can be renamed, moved and deleted, but not by another artist", async () => {
  await upload({ title: "Second" });
  const { photos } = await upload({ title: "Third" });
  assert.equal(photos[0].title, "Third"); // Newest first
  const [third, second, first] = photos.map((item: any) => item.id);

  const theirs = await kabir.send("PATCH", `/portfolio/photos/${first}`, { title: "Mine", style: "" });
  assert.equal(theirs.status, 404);
  await kabir.send("DELETE", `/portfolio/photos/${first}`);
  await kabir.send("PUT", "/portfolio/photos/order", { ids: [first] });

  await asha.send("PUT", "/portfolio/photos/order", { ids: [first, second, third] });
  await asha.send("PATCH", `/portfolio/photos/${second}`, { title: "Moon", style: "" });
  assert.deepEqual((await page(asha.slug)).photos.map((item: any) => item.title), ["Fern", "Moon", "Third"]);

  await asha.send("DELETE", `/portfolio/photos/${third}`);
  assert.equal((await page(asha.slug)).photos.length, 2);
  const gone = await fetch(`${app.base}/book/${asha.slug}/photos/${third}/small.jpg`);
  assert.equal(gone.status, 404);
});

test("a new profile photo replaces the old one", async () => {
  const one = await upload({ kind: "profile" });
  const two = await upload({ kind: "profile" });
  assert.notEqual(one.profilePhotoId, two.profilePhotoId);
  assert.equal(two.photos.length, 2);
  assert.equal((await page(asha.slug)).profilePhotoId, two.profilePhotoId);
});

test("a client can point at a photo, but only of this artist", async () => {
  const [mine] = (await page(asha.slug)).photos;
  const other = (await upload({}, kabir)).photos[0];
  const ask = async (photoId: string) => {
    const sent = await app.browser()("POST", `/book/${asha.slug}`, { ...tattooRequest, photoId });
    assert.equal(sent.status, 201, sent.data.message);
    const list = await asha.send("GET", "/enquiries");
    return (await asha.send("GET", `/enquiries/${list.data.enquiries[0].id}`)).data.enquiry;
  };
  const enquiry = await ask(mine.id);
  assert.equal(enquiry.photoId, mine.id);
  assert.equal(enquiry.photoTitle, "Fern");
  assert.equal((await ask(other.id)).photoId, null);
  // The enquiry stays when the photo is deleted.
  await asha.send("DELETE", `/portfolio/photos/${mine.id}`);
  assert.equal((await asha.send("GET", `/enquiries/${enquiry.id}`)).data.enquiry.photoId, null);
});

test("there is a limit to the number of photos", async () => {
  for (let index = 1; index < 40; index += 1) await upload({ large: jpeg() }, kabir);
  const { status } = await kabir.send("POST", "/portfolio/photos", photo());
  assert.equal(status, 400);
});

test("the shared link shows the artist, and names can't add code", async () => {
  await asha.send("PATCH", "/studio", { name: `Lotus "><script>x</script> $&`, city: "Mumbai", address: "" });
  const html = '<meta name="robots" content="noindex" /><title>Ink Studio</title>';
  const db = drizzle(app.pglite);
  const result = artistHtml(await publicPage(db, asha.slug), "https://ink.test", html);
  assert.ok(!result.includes("<script>") && !result.includes("noindex"));
  assert.match(result, /<title>Lotus .*tattoo artist in Mumbai<\/title>/);
  assert.match(result, /og:image" content="https:\/\/ink\.test\/api\/book\//);
});

test("the artist chooses the look of the page", async () => {
  const theme = async (slug: string) => (await app.browser()("GET", `/book/${slug}`)).data.theme;
  assert.equal(await theme(asha.slug), "awwads-wing");
  const saved = await asha.send("PUT", "/studio/theme", { theme: "dark-luxury" });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.studio.theme, "dark-luxury");
  assert.equal(await theme(asha.slug), "dark-luxury");
  assert.equal(await theme(kabir.slug), "awwads-wing"); // Only their own
  for (const wrong of ["pink", "", 3, null]) {
    assert.equal((await asha.send("PUT", "/studio/theme", { theme: wrong })).status, 400);
  }
  assert.equal((await app.browser()("PUT", "/studio/theme", { theme: "raw-studio" })).status, 401);
  // Saving something else keeps it.
  const { data } = await asha.send("PATCH", "/studio", { name: "Black Lotus Tattoo", city: "Pune" });
  assert.equal(data.studio.theme, "dark-luxury");
});

test("every look has its own name and readable text", () => {
  assert.deepEqual(THEMES.map((look) => look.id), [...THEME_IDS]);
  for (const look of THEMES) {
    assert.ok(contrast(look.bg, look.ink) >= 4.5, look.id);
    const onAccent = (themeStyle(look) as Record<string, string>)["--t-on-accent"]!;
    assert.ok(contrast(look.accent, onAccent) >= 4.5, look.id);
  }
  assert.equal(lookOf("ink-split-left").id, "awwads-wing");
});
