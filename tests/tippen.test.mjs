import { test } from "node:test";
import assert from "node:assert/strict";
import { tippTempo, TIPPEN } from "../scripts/animation.mjs";

test("CTC typing: 40 characters per second for normal texts", () => {
  assert.equal(tippTempo(0), TIPPEN.proSekunde);
  assert.equal(tippTempo(120), 40);
  assert.equal(tippTempo(296), 40);
});

test("CTC typing: long texts type faster and finish in about 8 seconds", () => {
  const zeit = n => TIPPEN.start + n / tippTempo(n);
  assert.ok(zeit(300) <= TIPPEN.hoechstens + 0.01);
  assert.ok(Math.abs(zeit(5000) - TIPPEN.hoechstens) < 0.01);
  assert.ok(tippTempo(5000) > 600);
});

test("CTC typing: faster than a person types, never slower than 40", () => {
  for (const n of [1, 50, 500, 20000]) assert.ok(tippTempo(n) >= 40);
  assert.equal(tippTempo("x"), 40);
});
