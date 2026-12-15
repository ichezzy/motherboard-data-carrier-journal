import { test } from "node:test";
import assert from "node:assert/strict";
import { zerlege, luecken, wertMarkeAn } from "../scripts/syntax.mjs";
import { automatischeSeriennummer, traegerWerte, setzeWerte, benutzteWerte, pruefeWerte } from "../scripts/werte.mjs";
import { baueSicht, niemand, gmLeser } from "../scripts/sicht.mjs";

// Values (0.8.0): {{#serial}}, {{#name}} – the device fills them in.
const WERTE = { serial: "C-0062", name: "CDBF · Reminder" };
const leser = mehr => ({ ...niemand(), ...mehr });

test("Syntax: a value marker is a piece of its own, not a gap", () => {
  assert.deepEqual(zerlege("Serial {{#serial}}."), [
    { typ: "text", html: "Serial " },
    { typ: "wert", name: "serial", roh: "{{#serial}}" },
    { typ: "text", html: "." }
  ]);
  assert.equal(luecken("{{#serial}} {{#Name}}").length, 0);
  assert.deepEqual(wertMarkeAn("x{{ # Cyware_2 }}", 1), { name: "cyware_2", roh: "{{ # Cyware_2 }}", laenge: 16 });
  assert.equal(wertMarkeAn("{{redacted: x}}", 0), null);
  assert.equal(wertMarkeAn("{{#}}", 0), null);
});

test("Syntax: a value inside a gap keeps the gap whole, and gap numbers don't move", () => {
  const roh = "{{#name}} {{redacted | DC 15: Serial {{#serial}}}} and {{locked | Level 2: Key}}";
  const l = luecken(roh);
  assert.deepEqual(l.map(x => [x.nr, x.art, x.inhalt]), [
    [0, "redacted", "Serial {{#serial}}"],
    [1, "locked", "Key"]
  ]);
  // Filled in first (as the view does), the gaps are the same ones with the same numbers.
  const l2 = luecken(setzeWerte(roh, WERTE));
  assert.deepEqual(l2.map(x => [x.nr, x.art]), [[0, "redacted"], [1, "locked"]]);
  assert.match(l2[0].inhalt, /C-0062/);
});

test("Serial number: C- and four digits, the same for the same page, different for another", () => {
  const a = automatischeSeriennummer("JbqT2Lw0pQ9dX1aZ");
  assert.match(a, /^C-\d{4}$/);
  assert.equal(automatischeSeriennummer("JbqT2Lw0pQ9dX1aZ"), a);
  const viele = new Set(Array.from({ length: 50 }, (_, i) => automatischeSeriennummer(`page${i}`)));
  assert.ok(viele.size > 45);
});

test("Values of a carrier: serial only on CTC Modules, the GM's own number wins", () => {
  assert.deepEqual(traegerWerte({ art: "modul", name: "Reminder", id: "abc", seriennummer: "" }),
    { name: "Reminder", serial: automatischeSeriennummer("abc") });
  assert.equal(traegerWerte({ art: "modul", name: "R", id: "abc", seriennummer: "  X-7781 " }).serial, "X-7781");
  assert.deepEqual(traegerWerte({ art: "anthanen", name: "Disc", id: "abc" }), { name: "Disc" });
});

test("Filling in: span for known values, nothing for players on unknown ones, the name for the GM", () => {
  assert.equal(setzeWerte("No. {{#serial}}", WERTE), `No. <span class="dt-wert" data-wert="serial">C-0062</span>`);
  assert.equal(setzeWerte("{{#SERIAL}}", WERTE), `<span class="dt-wert" data-wert="serial">C-0062</span>`);
  assert.equal(setzeWerte("a{{#serail}}b", WERTE), "ab");
  assert.equal(setzeWerte("{{#serail}}", WERTE, { gm: true }),
    `<span class="dt-wert dt-wert-fehlt" data-wert="serail" data-tooltip="#serail">#serail</span>`);
  assert.match(setzeWerte("{{#serial}}", WERTE, { gm: true }), /data-tooltip="#serial">C-0062</);
});

test("Filling in: a value never becomes HTML, a marker or a replacement arrow", () => {
  const html = setzeWerte("{{#x}}", { x: `<b>"{{#serial}}" >> 'y' & z</b>` });
  assert.doesNotMatch(html, /<b>|\{\{|>>/);
  assert.equal(luecken(html).length, 0);
  // Inside an overwritten gap a ">>" in the value doesn't split off a replacement.
  const [gap] = luecken(setzeWerte("{{overwritten: {{#x}} >> new}}", { x: "a >> b" }));
  assert.equal(gap.ersatz, "new");
});

test("View: the player sees the value; inside a gap only if the gap opens", () => {
  const roh = "<p>Device {{#serial}}. {{redacted | DC 15: Owner {{#name}}}}</p>";
  const zu = baueSicht(roh, leser(), {}, { art: "modul", werte: WERTE });
  assert.match(zu.html, /Device <span class="dt-wert" data-wert="serial">C-0062<\/span>/);
  assert.doesNotMatch(zu.html, /CDBF/);
  const offen = baueSicht(roh, leser({ total: 16 }), {}, { art: "modul", werte: WERTE });
  assert.match(offen.html, /Owner <span class="dt-wert" data-wert="name">CDBF · Reminder<\/span>/);
  assert.equal(offen.gesamt, 1);
});

test("View: the GM sees every value with its name; without values, nothing is left over", () => {
  const gm = baueSicht("{{#serial}} {{#nope}}", gmLeser(), {}, { art: "modul", werte: WERTE });
  assert.match(gm.html, /data-tooltip="#serial">C-0062/);
  assert.match(gm.html, /dt-wert-fehlt[^>]*>#nope/);
  const ohne = baueSicht("<p>{{#serial}}</p>", leser(), {}, { art: "modul" });
  assert.equal(ohne.html, "<p></p>");
});

test("View: on an Anthanen Disc below its base level the value is Cordex like the text around it", () => {
  const sicht = baueSicht("<p>Disc {{#name}}</p>", leser({ cordex: 0 }), {}, { art: "anthanen", grundstufe: 1, werte: { name: "Westhalde" } });
  assert.doesNotMatch(sicht.html, /Westhalde/);
  assert.match(sicht.html, /dt-wert/);
});

test("Checklist: what each value shows, serial on a disc and typos are flagged", () => {
  const text = "{{#serial}} {{#name}} {{#serial}} {{#serail}}";
  assert.deepEqual(benutzteWerte(text), ["serial", "name", "serail"]);
  assert.deepEqual(pruefeWerte(text, WERTE, "modul"), [
    { name: "serial", wert: "C-0062", warnung: null },
    { name: "name", wert: "CDBF · Reminder", warnung: null },
    { name: "serail", wert: null, warnung: "unbekannt" }
  ]);
  assert.deepEqual(pruefeWerte("{{#serial}}", { name: "Disc" }, "anthanen"), [{ name: "serial", wert: null, warnung: "nurModul" }]);
});
