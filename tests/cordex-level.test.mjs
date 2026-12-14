import { test } from "node:test";
import assert from "node:assert/strict";
import { baueSicht, kannLesen, niemand, gmLeser, cordexStufe, cordexOeffnet, grundLesbar, beschreibeLeser, cordexImHtml } from "../scripts/sicht.mjs";
import { luecken, leseLeser, markierungsRahmen } from "../scripts/syntax.mjs";

// Cordex (0.7.0): level per character, base level per disc, Translate one level below.
const leser = (cordex, uebersetzung = null, mehr = {}) => ({ ...niemand(), cordex, uebersetzung, ...mehr });
const [stelle2] = luecken("{{untranslated | Cordex 2: Westhalde}}");
const DIFF = 12; // default DC for untranslated: 12 + 5 = 17

test("Syntax: `Cordex n` is a rule of its own and the frame writes it first", () => {
  assert.deepEqual(leseLeser("Cordex 2, DC 20"), [{ art: "cordex", level: 2 }, { art: "dc", wert: 20 }]);
  assert.deepEqual(leseLeser("cordex3"), [{ art: "cordex", level: 3 }]);
  assert.deepEqual(leseLeser("Cordex 4"), [{ art: "ancestry", name: "Cordex 4" }], "only 1–3");
  const r = markierungsRahmen({ art: "untranslated", cordex: 2, dc: 20, charaktere: ["Erinys"] });
  assert.equal(r.vor, "{{untranslated | Cordex 2, DC 20, @Erinys: ");
});

test("Level of a passage: own level, Clank = 1, otherwise one above the base level", () => {
  const [eigen, clank, ohne, zwei] = luecken(
    "{{untranslated | Cordex 3: a}} {{untranslated | Clank: b}} {{untranslated: c}} {{untranslated | Cordex 3, Cordex 2: d}}");
  assert.equal(cordexStufe(eigen, 1), 3);
  assert.equal(cordexStufe(clank, 2), 1);
  assert.equal(cordexStufe(ohne, 1), 2);
  assert.equal(cordexStufe(ohne, 2), 3);
  assert.equal(cordexStufe(ohne, 3), 3, "never above 3");
  assert.equal(cordexStufe(zwei, 1), 2, "the lowest of several");
});

test("Own level reads directly, from the passage's level up", () => {
  assert.equal(kannLesen(stelle2, leser(2), DIFF), true);
  assert.equal(kannLesen(stelle2, leser(3), DIFF), true);
  assert.equal(kannLesen(stelle2, leser(1), DIFF), false);
  assert.equal(kannLesen(stelle2, leser(0), DIFF), false);
});

test("Translate: one level below opens with a total of Difficulty + 5 – or the passage's own DC", () => {
  assert.equal(kannLesen(stelle2, leser(1, { cordex: 1, total: 17 }), DIFF), true);
  assert.equal(kannLesen(stelle2, leser(1, { cordex: 1, total: 16 }), DIFF), false);
  const [eigenerDc] = luecken("{{untranslated | Cordex 2, DC 22: Westhalde}}");
  assert.equal(kannLesen(eigenerDc, leser(1, { cordex: 1, total: 17 }), DIFF), false);
  assert.equal(kannLesen(eigenerDc, leser(1, { cordex: 1, total: 22 }), DIFF), true);
});

test("Translate: two levels below or Cordex 0 never opens, however high the total", () => {
  const [stelle3] = luecken("{{untranslated | Cordex 3: Westhalde}}");
  assert.equal(kannLesen(stelle3, leser(1, { cordex: 1, total: 40 }), DIFF), false);
  assert.equal(cordexOeffnet(1, leser(0, { cordex: 0, total: 40 }), 0), false);
});

test("A shared translation: everyone reads as the translator did", () => {
  const [stelle3] = luecken("{{untranslated | Cordex 3: Westhalde}}");
  const geteilt = { cordex: 2, total: 18 };
  assert.equal(kannLesen(stelle2, leser(0, geteilt), DIFF), true, "the translator's level reads directly");
  assert.equal(kannLesen(stelle3, leser(0, geteilt), DIFF), true, "one above with the total");
  assert.equal(kannLesen(stelle3, leser(0, { cordex: 2, total: 16 }), DIFF), false);
});

test("Clank rule only sets the level: a Clank set to Cordex 0 doesn't read it", () => {
  const [clank] = luecken("{{untranslated | Clank: Bergung}}");
  assert.equal(kannLesen(clank, leser(1, null, { ancestries: new Set(["clank"]) }), DIFF), true);
  assert.equal(kannLesen(clank, leser(0, null, { ancestries: new Set(["clank"]) }), DIFF), false);
});

test("@Name and a read level still open an untranslated passage", () => {
  const [l] = luecken("{{untranslated | Cordex 3, @Erinys, Success with Hope: Westhalde}}");
  assert.equal(kannLesen(l, leser(0, null, { namen: new Set(["erinys"]) }), DIFF), true);
  assert.equal(kannLesen(l, leser(0, null, { stufe: "Critical Success" }), DIFF), true);
  assert.equal(kannLesen(l, leser(0), DIFF), false);
});

test("The GM's tooltip names the level and the Translate DC", () => {
  assert.deepEqual(beschreibeLeser(stelle2, DIFF, 1), ["Cordex 2", "Cordex 1 + DC 17"]);
  const [eins] = luecken("{{untranslated | Cordex 1, @Erinys: x}}");
  assert.deepEqual(beschreibeLeser(eins, DIFF, 1), ["Cordex 1", "@Erinys"]);
  const [ohne] = luecken("{{untranslated: x}}");
  assert.deepEqual(beschreibeLeser(ohne, DIFF, 2), ["Cordex 3", "Cordex 2 + DC 17"]);
});

/* -------------------------------------------- */
/*  Base level: the whole disc is Cordex        */
/* -------------------------------------------- */

const DISC = "<p>MELDUNG an Station Westhalde.</p><p>Front aus drei.</p>";
const zustand = (grundstufe, mehr = {}) => ({ art: "anthanen", difficulty: DIFF, grundstufe, ...mehr });

test("Below the base level the whole text is Cordex – lines stay lines", () => {
  const { html } = baueSicht(DISC, leser(0), {}, zustand(1));
  for (const wort of ["MELDUNG", "Station", "Westhalde", "Front", "drei"]) assert.ok(!html.includes(wort), wort);
  assert.equal((html.match(/<p>/g) ?? []).length, 2);
  assert.ok(html.includes("dt-cordex-grund") && html.includes("dt-cordex-wort"));
});

test("From the base level on the text is plain", () => {
  assert.ok(baueSicht(DISC, leser(1), {}, zustand(1)).html.includes("Westhalde"));
  assert.ok(!baueSicht(DISC, leser(1), {}, zustand(2)).html.includes("Westhalde"));
  assert.ok(baueSicht(DISC, leser(2), {}, zustand(2)).html.includes("Westhalde"));
});

test("Base level one above: the translation opens it with Difficulty + 5", () => {
  assert.equal(grundLesbar(leser(1, { cordex: 1, total: 17 }), 2, DIFF), true);
  assert.equal(grundLesbar(leser(1, { cordex: 1, total: 16 }), 2, DIFF), false);
  assert.ok(baueSicht(DISC, leser(1, { cordex: 1, total: 17 }), {}, zustand(2)).html.includes("Westhalde"));
});

test("No base level (CTC Modules, old callers): nothing changes", () => {
  assert.ok(baueSicht(DISC, leser(0)).html.includes("Westhalde"));
  assert.ok(baueSicht(DISC, leser(0), {}, { art: "modul", grundstufe: 0 }).html.includes("Westhalde"));
});

test("The GM always reads plain text", () => {
  assert.ok(baueSicht(DISC, gmLeser(), {}, zustand(3)).html.includes("Westhalde"));
});

test("Below the base level, opened passages stay Cordex too and don't count as readable", () => {
  const roh = "<p>Kontostand {{redacted: 340 Kn}} und {{overwritten: Westhalde >> Osthalde}}.</p>";
  const s = baueSicht(roh, leser(0, null, { total: 30 }), {}, zustand(1));
  for (const wort of ["340", "Westhalde", "Osthalde", "Kontostand"]) assert.ok(!s.html.includes(wort), wort);
  assert.equal(s.lesbar, 0);
  const lesbar = baueSicht(roh, leser(1, null, { total: 30 }), {}, zustand(1));
  assert.ok(lesbar.html.includes("340") && lesbar.html.includes("Westhalde"));
  assert.equal(lesbar.lesbar, 2);
});

test("An untranslated passage at a lower level than the base stays readable for its level", () => {
  const roh = "<p>Text {{untranslated | Cordex 1: Bergung}}</p>";
  const s = baueSicht(roh, leser(1), {}, zustand(2));
  assert.ok(s.html.includes("Bergung") && !s.html.includes("Text "));
});

test("Archive (Findings): the base text as placeholders, no SVG and no word", () => {
  const { html } = baueSicht(DISC, leser(0), {}, zustand(1, { archiv: true }));
  assert.ok(html.includes('data-cordex="'));
  assert.ok(!html.includes("<svg") && !html.includes("Westhalde"));
});

test("Enricher syntax doesn't leak into Cordex: links keep only their label, inline rolls go", () => {
  const html = cordexImHtml("<p>Siehe @UUID[JournalEntry.abc]{Halle} und [[/r 1d6]] dort.</p>");
  assert.ok(!html.includes("UUID") && !html.includes("JournalEntry") && !html.includes("1d6") && !html.includes("[["));
  assert.ok(html.startsWith("<p>") && html.endsWith("</p>"));
});
