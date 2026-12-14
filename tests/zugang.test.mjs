import { test } from "node:test";
import assert from "node:assert/strict";
import { leseLeser, luecken, markierungsRahmen, hoechstesLevel } from "../scripts/syntax.mjs";
import { baueSicht, niemand, gmLeser, mitKartenFuer } from "../scripts/sicht.mjs";

const SEITE = "JournalEntry.a.JournalEntryPage.b";
const ANDERE = "JournalEntry.a.JournalEntryPage.c";
const mitKarten = (...karten) => ({ ...niemand(), zugang: karten });
const karte = (level, seite = SEITE) => ({ level, seite });

test("„Level n“ is a reader rule; an issuer in front (up to 0.6.1) is ignored", () => {
  assert.deepEqual(leseLeser("Level 2"), [{ art: "zugang", level: 2 }]);
  assert.deepEqual(leseLeser("CTC Level 3, DC 20"), [{ art: "zugang", level: 3 }, { art: "dc", wert: 20 }]);
  assert.deepEqual(leseLeser("Netz Pfeiler level1"), [{ art: "zugang", level: 1 }]);
  assert.deepEqual(leseLeser("Level 4"), [{ art: "ancestry", name: "Level 4" }], "nur Level 1–3");
});

test("Markier-Knopf schreibt die Karte, ohne Aussteller", () => {
  assert.equal(markierungsRahmen({ art: "locked", zugang: { level: 2 } }).vor, "{{locked | Level 2: ");
  assert.equal(markierungsRahmen({ art: "locked", dc: 18, zugang: { level: 1 } }).vor, "{{locked | DC 18, Level 1: ");
  assert.equal(markierungsRahmen({ art: "locked", zugang: null }).vor, "{{locked: ");
});

test("Karte öffnet ab ihrem Level", () => {
  const roh = "<p>{{locked | Level 2: Lager}} · {{locked | CTC Level 3: Vorstand}} · {{redacted | Level 1: Kantine}}</p>";
  const zustand = { difficulty: 30 }; // Wurf hilft hier nicht
  const sieht = (leser, wort) => baueSicht(roh, leser, {}, zustand).html.includes(wort);
  assert.ok(!sieht(mitKarten(), "Lager"), "ohne Karte zu");
  assert.ok(!sieht(mitKarten(karte(1)), "Lager"), "Level 1 reicht nicht für Level 2");
  assert.ok(sieht(mitKarten(karte(2)), "Lager"));
  assert.ok(!sieht(mitKarten(karte(2)), "Vorstand"), "Level 2 öffnet Level 3 nicht");
  assert.ok(sieht(mitKarten(karte(3)), "Vorstand"), "old „CTC Level 3“ markers still open with a Level 3 card");
  assert.ok(sieht(mitKarten(karte(3)), "Kantine"), "höheres Level öffnet niedrigere Stellen");
});

test("Cards are bound to their data carrier", () => {
  const roh = "{{locked | Level 1: Tresor}}";
  const sieht = leser => baueSicht(roh, mitKartenFuer(leser, SEITE), {}, { difficulty: 30 }).html.includes("Tresor");
  assert.ok(sieht(mitKarten(karte(3))), "card of this page");
  assert.ok(!sieht(mitKarten(karte(3, ANDERE))), "card of another page opens nothing here");
  assert.ok(sieht(mitKarten(karte(3, ANDERE), karte(1))), "one fitting card is enough");
  assert.ok(!sieht(mitKarten({ level: 3 })), "0.5.2 card without a page opens nothing");
  assert.equal(mitKartenFuer(gmLeser(), SEITE).gm, true, "GM untouched");
});

test("Karte und Wurf: eine Regel reicht", () => {
  const roh = "{{locked | DC 20, Level 2: Tresor}}";
  assert.ok(baueSicht(roh, { ...mitKarten(), total: 20 }, {}, {}).html.includes("Tresor"), "per Wurf");
  assert.ok(baueSicht(roh, mitKarten(karte(2)), {}, {}).html.includes("Tresor"), "per Karte");
});

test("GM sieht die Karten-Regel im Tooltip", () => {
  const { html } = baueSicht("{{locked | Level 2: a}}", gmLeser(), {}, { difficulty: 12 });
  assert.ok(html.includes("Level 2"), html);
  const [l] = luecken("{{locked | Level 2: a}}");
  assert.equal(l.leser[0].art, "zugang");
});

test("Access Card dialog suggests the page's highest level", () => {
  assert.equal(hoechstesLevel("<p>{{locked | Level 1: a}} {{locked | DC 15, Level 3: b}} {{locked: c}}</p>"), 3);
  assert.equal(hoechstesLevel("<p>{{locked: c}} {{redacted: d}}</p>"), 0);
  assert.equal(hoechstesLevel(""), 0);
});
