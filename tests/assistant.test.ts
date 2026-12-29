import assert from "node:assert/strict";
import { test } from "node:test";

import { answers, findDay, findOption, isYes, PLAN, planSteps, reply, type Plan } from "../web/src/assistant.ts";
import { BUDGETS, PLACES, SIZES } from "../web/src/options.ts";

const artist = {
  name: "Asha", city: "Mumbai", address: "", photos: [], bio: "I love calm tattoos. Every design is drawn for you.", startedYear: 2018, styles: ["Mandala", "Fine line", "Neo-traditional"],
  startingPricePaise: 499_900, instagram: "asha.ink", hours: "",
  questions: [{ question: "Do I pay a deposit?", answer: "Yes, 20 percent." }],
};
const ask = (text: string, plan?: Partial<Plan>) => reply(artist, text, plan, true);

test("the assistant finds the right answer in normal sentences", () => {
  for (const [text, expected] of [
    ["what's the price of a small tattoo", /₹4,999/], ["tattoo kitna ka hai", /₹4,999/], ["Is it very painful?", /scratching/],
    ["will it hurt on my hand and how much", /scratching/], ["how long until my tattoo is healed", /2 to 4 weeks/],
    ["can I drink alcohol before", /Sleep well/], ["where are you located, what's the address", /In Mumbai/],
    ["I am 17 can I come", /18 or older/], ["what kind of tattoos do you do", /Mandala, Fine line and Neo-traditional/],
    ["how can I book an appointment", /Send your idea/], ["is there any deposit", /20 percent/], ["Do I pay a deposit?", /20 percent/],
    ["whats the name of the tattoo artist", /^Asha, a tattoo artist in Mumbai\.\nI love calm tattoos\.$/],
    ["What's your name?", /^Asha/], ["who is she", /^Asha/], ["tell me about yourself", /^Asha/], ["who will do my tattoo", /^Asha/],
    ["how many years of experience do you have", /since 2018/], ["how long have you been tattooing", /since 2018/],
    ["what is your phone number", /WhatsApp[\s\S]*asha\.ink/], ["do you have insta", /asha\.ink/], ["can I see some photos", /hasn’t added/],
    ["I want to cover my old tattoo", /old tattoo/], ["how much time does it take", /hour or two/], ["how long does a tattoo take", /hour or two/],
    ["how long does it take to heal", /2 to 4 weeks/], ["are the needles clean", /sterile/], ["are you a robot", /automatic/],
    ["how much does the artist charge", /₹4,999/], ["where is the artist", /In Mumbai/], ["how does this work", /Send your idea/],
    ["can i negotiate?", /Only Asha can decide/], ["any discount on the price", /Only Asha can decide/], ["thoda price kam karo", /Only Asha can decide/],
    ["hello", /^Hi!/], ["who won the cricket match", /Asha will answer you/], ["who is the prime minister", /Asha will answer you/],
    ["can you tattoo my name", /Asha will answer you/], ["who is the tattoo artist", /^Asha/], ["tell me the artist's name", /^Asha/],
  ] as const) {
    assert.match(ask(text).answer, expected, text);
  }
});

test("saying that you want a tattoo starts the plan", () => {
  for (const text of [PLAN, "help me plan my tattoo", "fill in the form for me", "I want a tattoo", "I want to get a mandala tattoo", "I want to book a tattoo", "I want a tattoo from this artist"]) {
    assert.deepEqual(ask(text).plan, {}, text);
  }
  assert.equal(ask("I want to know the price of a tattoo").plan, undefined);
  assert.equal(reply(artist, "I want a tattoo", undefined, false).plan, undefined);
});

const TODAY = "2026-12-24"; // A Thursday
function fill(texts: string[], form: Partial<Plan> = {}) {
  let last = reply(artist, PLAN, undefined, true, form, TODAY);
  for (const text of texts) {
    assert.ok(last.plan, `before "${text}": ${last.answer}`);
    last = reply(artist, text, last.plan, true, {}, TODAY);
  }
  return last;
}

test("the assistant asks every question of the form", () => {
  assert.deepEqual(
    fill(["a small lotus with dots", "on my neck", "about seven centimetres", "around 6 thousand", "next saturday", "my name is riya sharma", "98200 11122", "yes"]).done,
    { idea: "a small lotus with dots", placement: "Neck", size: SIZES[1], budget: BUDGETS[2], preferredDate: "2026-12-26", name: "Riya Sharma", phone: "9820011122", adult: "yes" },
  );
});

test("nothing is sent without a clear yes", () => {
  const { answer, aloud } = fill(["lotus", "wrist", "5 cm", "5000", "2027-01-25", "Riya", "9820011122", "yes"]);
  assert.match(answer, /Idea: lotus\nPlace: Wrist[\s\S]*25 January[\s\S]*9820011122[\s\S]*isn’t sent yet/);
  assert.ok(!aloud!.includes("98200"), "the number isn't read aloud");
  for (const yes of ["yes", "Yes, send it", "send", "ok please send my request"]) assert.ok(isYes(yes), yes);
  for (const no of ["", "yes but change the size", "no", "send me photos", "okay how much"]) assert.ok(!isYes(no), no);
});

test("one sentence can answer several questions", () => {
  const { plan, answer } = fill(["A lotus on my left wrist, 5 cm, for 5,000 rupees"]);
  assert.deepEqual(plan, { idea: "A lotus on my left wrist, 5 cm, for 5,000 rupees", placement: "Left wrist", size: SIZES[1], budget: BUDGETS[2] });
  assert.match(answer, /^Which day/);
  // Numbers and words that mean something else are left alone.
  for (const idea of ["5 birds flying back to my home", "the date 25 12 2020 for my mother", "3 roses"]) assert.deepEqual(fill([idea]).plan, { idea });
});

test("what is already in the form is not asked again", () => {
  const form = { idea: "Fern", placement: "Leg", size: SIZES[0], budget: BUDGETS[0], name: "Riya", phone: "9820011122" };
  assert.deepEqual(fill(["any day", "I am 25"], form).done, { ...form, preferredDate: "", adult: "yes" });
  assert.ok(fill([], { ...form, preferredDate: "2027-01-02", adult: "yes" }).done);
});

test("somebody without an idea chooses a style", () => {
  assert.match(fill(["not sure yet"]).answer, /Which style/);
  assert.equal(fill(["no idea", "something neo traditional please"]).plan?.style, "Neo-traditional");
});

test("wrong answers are asked again, and nobody under 18 gets through", () => {
  const until = ["lotus", "wrist", "5 cm", "5000", "any day", "Riya"];
  assert.match(fill([...until, "12345"]).answer, /10 digits/);
  assert.equal(fill([...until, "nine eight two double zero triple one double two"]).plan?.phone, "9820011122");
  assert.equal(fill([...until, "+44 7700 900123"]).plan?.phone, "+447700900123");
  for (const no of ["No", "I am 17", "I am not", "under 18"]) {
    const result = fill([...until, "9820011122", no]);
    assert.match(result.answer, /only tattoos people of 18/, no);
    assert.ok(!result.done && !result.plan);
  }
  assert.equal(fill([...until, "9820011122", "banana"]).plan?.adult, undefined);
});

test("days are understood in words and numbers", () => {
  for (const [text, day] of [
    ["tomorrow", "2026-12-25"], ["day after tomorrow", "2026-12-26"], ["Sunday", "2026-12-27"], ["next thursday", "2026-12-31"],
    ["25 January", "2027-01-25"], ["january 25th", "2027-01-25"], ["the twenty fifth of January", "2027-01-25"], ["first of feb", "2027-02-01"], ["seventeenth march", "2027-03-17"], ["maybe Saturday", "2026-12-26"], ["30th december", "2026-12-30"], ["25/1/2027", "2027-01-25"], ["2027-01-25", "2027-01-25"],
    ["5 jan 2020", undefined], ["31 february", undefined], ["Any day", ""], ["not sure", ""], ["banana", undefined],
  ] as const) assert.equal(findDay(text, TODAY), day, text);
});

test("a question while filling in the form is answered, then it continues", () => {
  const plan = { idea: "Lotus" };
  const question = ask("does it hurt on the wrist", plan);
  assert.match(question.answer, /scratching[\s\S]*Where on your body\?$/);
  assert.deepEqual(question.plan, plan);
  assert.match(ask("purple", { ...plan, placement: "Leg" }).answer, /didn’t get that[\s\S]*How big/);
  assert.equal(ask("stop", plan).plan, undefined);
  assert.equal(ask("can I bring a friend", {}).ai, true);
  assert.equal(ask("can you draw a lotus", {}).plan?.idea, "can you draw a lotus");
  // The name and phone number never go to the real AI.
  const all = { ...plan, placement: "Leg", size: SIZES[0]!, budget: BUDGETS[0]!, preferredDate: "" };
  for (const text of ["can I bring a friend", "what is the price"]) {
    assert.ok(!ask(text, all).ai);
    assert.ok(!ask(text, { ...all, name: "Riya" }).ai);
  }
});

test("sizes and budgets are understood in words and numbers", () => {
  const cases: [keyof Plan, string[], string, string | undefined][] = [
    ["size", SIZES, "5 to 10", SIZES[1]], ["size", SIZES, "under 5 cm", SIZES[0]], ["size", SIZES, "3 inches", SIZES[1]],
    ["size", SIZES, "larger than 20", SIZES[3]], ["size", SIZES, "quite big", SIZES[2]], ["size", SIZES, "I don't know", SIZES[4]],
    ["budget", BUDGETS, "₹4,000", BUDGETS[1]], ["budget", BUDGETS, "5k", BUDGETS[2]], ["budget", BUDGETS, "2000 rupees", BUDGETS[0]],
    ["budget", BUDGETS, "10 to 20 thousand", BUDGETS[3]], ["budget", BUDGETS, "more than 20000", BUDGETS[4]],
    ["budget", BUDGETS, "twenty five thousand", BUDGETS[4]], ["budget", BUDGETS, "fifteen hundred", BUDGETS[0]], ["budget", BUDGETS, "one lakh", BUDGETS[4]], ["budget", BUDGETS, "blue", undefined],
    ["placement", PLACES, "my upper arm", "Upper arm"], ["placement", PLACES, "left forearm", "Forearm"],
  ];
  for (const [key, options, text, expected] of cases) assert.equal(findOption(key, options, text), expected, text);
  // Every button must work as an answer too.
  for (const { key, options } of planSteps(artist.styles, { idea: "Not sure yet" }).filter(({ key }) => !["preferredDate", "adult"].includes(key))) {
    for (const option of options) assert.equal(findOption(key, options, option), option);
  }
});

test("only free sentences go to the real AI", () => {
  for (const text of ["can you draw my dog", "what's the price of a small tattoo", "hi, do you also do piercings"]) {
    assert.equal(ask(text).ai, true, text);
  }
  for (const text of ["How much does it cost?", "Do I pay a deposit?", "hello", "thank you", "I want a tattoo"]) {
    assert.ok(!ask(text).ai, text);
  }
  assert.equal(ask("can I bring a friend", { idea: "Mandala" }).ai, true);
  assert.ok(!ask("wrist", { idea: "Mandala" }).ai);
});

test("the artist's own answer replaces ours to the same question", () => {
  const own = { ...artist, questions: [{ question: "Does it hurt?", answer: "Ask me on the day." }] };
  const same = answers(own).filter(({ question }) => question === "Does it hurt?");
  assert.deepEqual(same.map(({ answer }) => answer), ["Ask me on the day."]);
});
