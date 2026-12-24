import assert from "node:assert/strict";
import { test } from "node:test";

import { findOption, planSteps, reply, type Plan } from "../web/src/assistant.ts";
import { BUDGETS, PLACES, SIZES } from "../web/src/options.ts";

const artist = {
  name: "Asha", city: "Mumbai", address: "", bio: "", startedYear: 2018, styles: ["Mandala", "Fine line", "Neo-traditional"],
  startingPricePaise: 499_900, instagram: "", hours: "",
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
    ["hello", /^Hi!/], ["who won the cricket match", /Asha will answer you/],
  ] as const) {
    assert.match(ask(text).answer, expected, text);
  }
});

test("saying that you want a tattoo starts the plan", () => {
  for (const text of ["Help me plan my tattoo", "I want a tattoo", "I want to get a mandala tattoo", "I want to book a tattoo"]) {
    assert.deepEqual(ask(text).plan, {}, text);
  }
  assert.equal(ask("I want to know the price of a tattoo").plan, undefined);
  assert.equal(reply(artist, "I want a tattoo", undefined, false).plan, undefined);
});

test("the plan understands spoken answers", () => {
  let plan: Partial<Plan> | undefined = {};
  for (const text of ["something neo traditional please", "on my neck", "about seven centimetres", "around 6 thousand"]) {
    const result = ask(text, plan);
    assert.ok(result.plan, `${text}: ${result.answer}`);
    plan = result.plan;
  }
  assert.deepEqual(ask("A small lotus with dots", plan).done, {
    style: "Neo-traditional", placement: "Neck", size: SIZES[1], budget: BUDGETS[2], idea: "A small lotus with dots",
  });
});

test("a question in the middle of the plan is answered, then it continues", () => {
  const question = ask("does it hurt on the wrist", { style: "Mandala" });
  assert.match(question.answer, /scratching[\s\S]*Where on your body\?$/);
  assert.deepEqual(question.plan, { style: "Mandala" });
  assert.match(ask("banana", {}).answer, /didn’t get that[\s\S]*Which style/);
  assert.equal(ask("stop", { style: "Mandala" }).plan, undefined);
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
  for (const { key, options } of planSteps(artist.styles)) {
    for (const option of options) assert.equal(findOption(key, options, option), option);
  }
});
