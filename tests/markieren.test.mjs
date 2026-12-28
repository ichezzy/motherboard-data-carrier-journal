import test from "node:test";
import assert from "node:assert/strict";

// The dialog's module reads its words from Foundry; the preview itself is plain rules.
globalThis.game ??= {};
game.i18n = { localize: k => k, format: k => k, has: () => false, lang: "en" };
const irgendwas = new Proxy(class {}, { get: (ziel, name) => (name in ziel ? ziel[name] : irgendwas) });
globalThis.foundry ??= irgendwas;
const { lueckenProbe, umgebung } = await import("../scripts/markieren.mjs");

const leer = { ersatz: "", dc: null, zugang: null, cordex: null, charaktere: [], stufen: [] };
const modul = { seitenArt: "modul", auswahl: "Harkwell", vorher: "Crew ", nachher: " signed", difficulty: 13 };

test("preview: a locked passage shows its replacement, never the text", () => {
  const p = lueckenProbe({ ...leer, art: "locked", zugang: { level: 2 } }, modul);
  assert.match(p.html, /Crew .*Insufficient Permissions.* signed/);
  assert.doesNotMatch(p.html, /Harkwell/);
  assert.deepEqual(p.regeln, ["DC 13", "Level 2"]);
});

test("preview: an overwritten passage opens five higher; without a replacement it is simply gone", () => {
  const p = lueckenProbe({ ...leer, art: "overwritten", ersatz: "Bram & Co <b>" }, modul);
  assert.equal(p.html, "<p>Crew Bram &amp; Co &lt;b&gt; signed</p>");
  assert.deepEqual(p.regeln, ["DC 18"]);
  assert.equal(lueckenProbe({ ...leer, art: "overwritten" }, modul).html, "<p>Crew  signed</p>");
});

test("preview: a replacement belongs only to the categories that take one", () => {
  const p = lueckenProbe({ ...leer, art: "redacted", ersatz: "x" }, modul);
  assert.match(p.html, /█{8}/);
  assert.deepEqual(p.regeln, ["DC 13"]);
});

test("preview: corrupted without text cuts the page off, and nothing opens it", () => {
  const p = lueckenProbe({ ...leer, art: "corrupted" }, { ...modul, auswahl: "" });
  assert.doesNotMatch(p.html, /signed/);
  assert.deepEqual(p.regeln, []);
});

test("preview: untranslated names its Cordex level and the way one level below", () => {
  const p = lueckenProbe({ ...leer, art: "untranslated", cordex: 2 }, { ...modul, seitenArt: "anthanen", difficulty: 12, grund: 1 });
  assert.deepEqual(p.regeln, ["Cordex 2", "Cordex 1 + DC 17"]);
});

test("the words around a selection stop at the next marker and at whole words", () => {
  const sel = (text, von, bis) => {
    const parent = { textBetween: (a, b) => text.slice(a, b), content: { size: text.length } };
    return { $from: { parent, parentOffset: von }, $to: { parent, parentOffset: bis } };
  };
  const t = "The lift crew {{redacted: X}} came down with Harkwell and {{locked: Y}} left";
  const i = t.indexOf("Harkwell");
  assert.deepEqual(umgebung(sel(t, i, i + 8)), { vorher: " came down with ", nachher: " and " });
  const lang = "One two three four five six seven eight nine ten eleven twelve Harkwell";
  assert.equal(umgebung(sel(lang, 63, 71)).vorher, "…seven eight nine ten eleven twelve ".slice(0, 1) + lang.slice(63 - 34, 63).replace(/^\S*\s/, ""));
  assert.equal(umgebung(sel(lang, 63, 71)).nachher, "");
});
