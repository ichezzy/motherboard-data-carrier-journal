import test from "node:test";
import assert from "node:assert/strict";
import { gmStep, playerStep, shortNames } from "../scripts/next-step.mjs";

test("player: before the roll the key rolls", () => {
  assert.deepEqual(playerStep({}), { key: "roll", line: null, result: false });
});

test("player: own result, not shared yet – the key shares it", () => {
  assert.deepEqual(playerStep({ attempt: { geteilt: false }, own: true, block: "versucht" }), { key: "share", line: "onlyYou", result: true });
});

test("player: shared – nothing left to press", () => {
  assert.deepEqual(playerStep({ attempt: { geteilt: true }, own: true, block: "versucht" }), { key: null, line: "shared", result: true });
  assert.deepEqual(playerStep({ attempt: { geteilt: true }, own: false, block: "versucht" }), { key: null, line: "by", result: true });
});

test("player: someone else's unshared result is never named", () => {
  const s = playerStep({ attempt: { geteilt: false }, own: false, block: "versucht" });
  assert.deepEqual(s, { key: null, line: "other", result: false });
  assert.equal(playerStep({ attempt: { geteilt: false }, own: false, destroyed: true, block: "zerstoert" }).result, false);
});

test("player: a destroyed carrier has no key, not even for an unshared result", () => {
  assert.deepEqual(playerStep({ attempt: { geteilt: false }, own: true, destroyed: true, block: "zerstoert" }), { key: null, line: "destroyed", result: true });
});

test("player: no Cordex – says so; any other block stays quiet", () => {
  assert.equal(playerStep({ block: "keinCordex" }).line, "noCordex");
  assert.deepEqual(playerStep({ block: "keinCharakter" }), { key: null, line: null, result: false });
});

test("GM: from the loot item to the roll to nothing left to do", () => {
  assert.deepEqual(gmStep({}), { state: "unseen", key: "loot" });
  assert.deepEqual(gmStep({ readers: ["Erinys"] }), { state: "waiting", key: "enter" });
  assert.deepEqual(gmStep({ readers: ["Erinys"], shown: "Success with Hope" }), { state: "shown", key: "enter" });
  assert.deepEqual(gmStep({ readers: ["Erinys"], attempt: {} }), { state: "rolled", key: null });
  assert.deepEqual(gmStep({ attempt: {}, destroyed: true }), { state: "destroyed", key: null });
});

test("short names: first word unless it says too little", () => {
  assert.deepEqual(shortNames(["Kasimir Coppertail", "Erinys", "The Rat"]), ["Kasimir", "Erinys", "The Rat"]);
  assert.deepEqual(shortNames(["Vanya Orr", "Vanya Holt"]), ["Vanya Orr", "Vanya Holt"]);
  assert.deepEqual(shortNames([]), []);
});
