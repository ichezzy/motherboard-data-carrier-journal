import { test } from "node:test";
import assert from "node:assert/strict";
import { zerlege, luecken, wertMarkeAn } from "../scripts/syntax.mjs";
import {
  automatischeSeriennummer, traegerWerte, setzeWerte, benutzteWerte, pruefeWerte, weltwertName, pruefeWeltwerte, weltwerteObjekt,
  einfuegbareWerte, wertMarke, leserWert, kopfZeilen, STANDARD_KOPF, belegteSeriennummern, zufaelligeSeriennummer
} from "../scripts/werte.mjs";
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

// World values (0.8.0, step 2): the GM keeps them in the Values window.
test("World values: names without #, in lower case; empty rows go", () => {
  assert.equal(weltwertName("  # Cyware "), "cyware");
  assert.deepEqual(pruefeWeltwerte([{ name: "#Cyware", wert: " 2.179 " }, { name: "", wert: "" }, { name: " ", wert: " " }]),
    [{ name: "cyware", wert: "2.179", fehler: null }]);
});

test("World values: missing name, wrong characters, built-in names and doubles are mistakes", () => {
  const zeilen = pruefeWeltwerte([
    { name: "device", wert: "Cyreader" }, { name: "", wert: "orphan" }, { name: "cy ware", wert: "1" },
    { name: "serial", wert: "x" }, { name: "Name", wert: "y" }, { name: "DEVICE", wert: "again" }, { name: "gerät_2-b", wert: "ok" }
  ]);
  assert.deepEqual(zeilen.map(z => z.fehler), [null, "leer", "zeichen", "eingebaut", "eingebaut", "doppelt", null]);
  assert.deepEqual(weltwerteObjekt(zeilen), { device: "Cyreader", "gerät_2-b": "ok" });
});

test("World values in the view: every carrier shows them; the carrier's own values come first", () => {
  const welt = weltwerteObjekt([{ name: "cyware", wert: "2.179" }]);
  const werte = { ...welt, ...traegerWerte({ art: "modul", name: "Manual", id: "abc" }) };
  const sicht = baueSicht("<p>Cyware {{#cyware}} on {{#serial}}</p>", leser(), {}, { art: "modul", werte });
  assert.match(sicht.html, /Cyware <span class="dt-wert" data-wert="cyware">2\.179<\/span> on <span class="dt-wert" data-wert="serial">C-\d{4}<\/span>/);
  assert.deepEqual(pruefeWerte("{{#cyware}}", werte, "anthanen"), [{ name: "cyware", wert: "2.179", warnung: null }]);
});

// Insert Value (0.8.0, step 3)
test("Insert Value: the carrier's own values first (serial, name), then the world values in order", () => {
  const welt = weltwerteObjekt([{ name: "cyware", wert: "2.179" }, { name: "device", wert: "Cyreader" }]);
  assert.deepEqual(einfuegbareWerte(traegerWerte({ art: "modul", name: "Manual", id: "abc", seriennummer: "C-0062" }), welt), [
    { name: "serial", wert: "C-0062", eingebaut: true },
    { name: "name", wert: "Manual", eingebaut: true },
    { name: "cyware", wert: "2.179", eingebaut: false },
    { name: "device", wert: "Cyreader", eingebaut: false }
  ]);
  assert.deepEqual(einfuegbareWerte(traegerWerte({ art: "anthanen", name: "Disc" }), {}).map(w => w.name), ["name"]);
});

test("Insert Value: the marker it writes is read back as that value", () => {
  assert.equal(wertMarke("cyware"), "{{#cyware}}");
  assert.equal(setzeWerte(`v${wertMarke("cyware")}`, { cyware: "2.179" }), `v<span class="dt-wert" data-wert="cyware">2.179</span>`);
});

// {{#reader}} (0.9.0, step 1)
test("Reader value: the character's name, else the player's; the GM gets a placeholder", () => {
  assert.equal(leserWert({ gm: false, name: "Erinys Vael" }, { benutzer: "Kim" }), "Erinys Vael");
  assert.equal(leserWert({ gm: false, name: null }, { benutzer: "Kim" }), "Kim");
  assert.equal(leserWert({ gm: true }, { gmText: "Reader", benutzer: "Chezzy" }), "Reader");
  assert.equal(leserWert({ gm: false }), "");
});

test("Reader value in the view and in the checks: built in, not a world value", () => {
  const werte = { ...traegerWerte({ art: "modul", name: "Manual", id: "abc" }), reader: "Erinys Vael" };
  const sicht = baueSicht("<p>Dear {{#reader}},</p>", leser(), {}, { art: "modul", werte });
  assert.match(sicht.html, /Dear <span class="dt-wert" data-wert="reader">Erinys Vael<\/span>,/);
  assert.equal(pruefeWeltwerte([{ name: "Reader", wert: "x" }])[0].fehler, "eingebaut");
  assert.deepEqual(einfuegbareWerte({ name: "Manual", reader: "the reading character's name" }, { cyware: "2.179" }).map(w => w.name),
    ["name", "reader", "cyware"]);
});

// Header lines on modules (0.9.0)
test("Header: empty means serial number and Cyware, filled in like the text", () => {
  assert.equal(STANDARD_KOPF, "Serial Number: {{#serial}}\nCyware: Cyware {{#cyware}}");
  assert.deepEqual(kopfZeilen("", { serial: "C-1425", cyware: "2.179" }), [
    `Serial Number: <span class="dt-wert" data-wert="serial">C-1425</span>`,
    `Cyware: Cyware <span class="dt-wert" data-wert="cyware">2.179</span>`
  ]);
  assert.deepEqual(kopfZeilen("   ", { serial: "C-1", cyware: "1" }).length, 2, "blank counts as empty");
});

test("Header: the GM's own lines – one per line, HTML stays text, unknown values like in the text", () => {
  assert.deepEqual(kopfZeilen("Cyware: <b>NullWare</b> 0.3 (cracked)\r\n\n  ", {}), ["Cyware: &lt;b&gt;NullWare&lt;/b&gt; 0.3 (cracked)"]);
  assert.deepEqual(kopfZeilen("Owner: {{#reader}}", {}), ["Owner: "], "players see nothing for an unknown value");
  assert.match(kopfZeilen("Owner: {{#reader}}", {}, { gm: true })[0], /dt-wert-fehlt/);
  assert.deepEqual(kopfZeilen("Owner: {{#reader}}", { reader: "Erinys Vael" }), [`Owner: <span class="dt-wert" data-wert="reader">Erinys Vael</span>`]);
});

// Random serial number (after 0.9.1): the dice next to the field rolls one no other module has.
test("Serial dice: taken are the GM's own numbers and the ones from the page id, modules only", () => {
  const belegt = belegteSeriennummern([
    { art: "modul", id: "a", seriennummer: " c-5414 " },
    { art: "modul", id: "JbqT2Lw0pQ9dX1aZ", seriennummer: "" },
    { art: "anthanen", id: "x", seriennummer: "C-0001" }
  ]);
  assert.deepEqual([...belegt].sort(), [automatischeSeriennummer("JbqT2Lw0pQ9dX1aZ"), "C-5414"].sort());
});

test("Serial dice: C- and four digits, never a taken one, null only when all are taken", () => {
  assert.equal(zufaelligeSeriennummer(new Set(), () => 0.4321), "C-4321");
  assert.equal(zufaelligeSeriennummer(new Set(), () => 0), "C-0000");
  assert.equal(zufaelligeSeriennummer(new Set(), () => 0.99999), "C-9999");
  assert.equal(zufaelligeSeriennummer(new Set(["C-4321", "C-4322"]), () => 0.4321), "C-4323", "taken: the next free one");
  assert.equal(zufaelligeSeriennummer(new Set(["C-9999"]), () => 0.99999), "C-0000", "wraps around");
  for (let i = 0; i < 200; i++) assert.match(zufaelligeSeriennummer(), /^C-\d{4}$/);
  const alle = new Set(Array.from({ length: 10000 }, (_, n) => `C-${String(n).padStart(4, "0")}`));
  assert.equal(zufaelligeSeriennummer(alle), null);
  alle.delete("C-0815");
  assert.equal(zufaelligeSeriennummer(alle, () => 0.5), "C-0815");
});
