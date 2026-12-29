import { test } from "node:test";
import assert from "node:assert/strict";

// The list takes its words from Foundry; keys and data are enough here.
globalThis.game ??= {};
game.i18n = { localize: k => k, format: (k, d) => `${k} ${JSON.stringify(d)}` };

const { markerSpans, luecken } = await import("../scripts/syntax.mjs");
const { checklist, checklistHtml } = await import("../scripts/checklist.mjs");
const { markersIn } = await import("../scripts/marker-colors.mjs");

const context = {
  art: "modul", difficulty: 13, base: 1, names: new Set(["erinys"]), ancestries: new Set(["clank"]),
  values: { serial: "C-0062", name: "Gate Control", reader: "Reader" }
};

test("spans: the whole marker and the passage in it, without the blanks around", () => {
  const text = "Crew {{redacted: Harkwell}} left. {{overwritten | DC 9: a order >> a check}}";
  const [a, b] = markerSpans(text);
  assert.equal(text.slice(a.from, a.to), "{{redacted: Harkwell}}");
  assert.equal(text.slice(a.textFrom, a.textTo), "Harkwell");
  assert.equal(a.art, "redacted");
  assert.equal(text.slice(b.textFrom, b.textTo), "a order");
  assert.equal(b.to, text.length);
});

test("spans: values, unknown words, a gap without text, half a marker", () => {
  const text = "{{#serial}} {{lokced: x}} {{corrupted}} {{redacted: open";
  const spans = markerSpans(text);
  assert.deepEqual(spans.map(s => [s.kind, s.art, text.slice(s.from, s.to)]), [
    ["value", null, "{{#serial}}"], ["gap", null, "{{lokced: x}}"], ["gap", "corrupted", "{{corrupted}}"]
  ]);
  assert.equal(spans[2].textFrom, spans[2].textTo);
});

test("spans: < and & in the text don't shift anything", () => {
  const text = "a < b & c {{locked | Level 2: x > y & z}} end";
  const [s] = markerSpans(text);
  assert.equal(text.slice(s.textFrom, s.textTo), "x > y & z");
  assert.equal(s.art, "locked");
});

test("spans find the same gaps as the page's own parser", () => {
  const text = "{{locked | Level 1: a {{#name}} b}} then {{untranslated | Cordex 2: c}} and {{redacted: @UUID[x]{Hall}}}";
  assert.deepEqual(markerSpans(text).filter(s => s.kind === "gap").map(s => s.text), luecken(text).map(l => l.roh));
});

test("markers get their place in the editor's document, paragraph by paragraph", () => {
  const block = text => ({ isTextblock: true, content: { size: text.length }, textBetween: () => text });
  const blocks = [["First {{#name}}", 0], ["Second {{redacted: x}}", 17]];
  const doc = { descendants: fn => blocks.forEach(([t, pos]) => fn(block(t), pos)) };
  assert.deepEqual(markersIn(doc).map(m => [m.kind, m.from, m.to, m.textFrom]), [["value", 7, 16, 7], ["gap", 25, 40, 37]]);
});

test("list: what a gap hides and what opens it", () => {
  const { gaps } = checklist("<p>{{locked | Level 2: Shaft}} {{overwritten: order &gt;&gt; check}} {{corrupted}}</p>", context);
  assert.deepEqual(gaps.map(g => [g.word, g.text, g.replacement, g.opens, g.cutOff]), [
    ["locked", "Shaft", "", "DC 13, Level 2", false],
    ["overwritten", "order", "check", "DC 18", false],
    ["corrupted", "", "", "DATENTRAEGER.Bearbeiten.Nichts", true]
  ]);
  assert.ok(gaps.every(g => !g.warnings.length));
});

test("list: warns about typos, the wrong type and unknown people", () => {
  const { gaps, values } = checklist("<p>{{lokced: a}} {{untranslated | @Nobody: b}} {{redacted | @Erinys:}} {{#seriel}} {{#serial}}</p>", context);
  assert.match(gaps[0].warnings[0], /UnbekannteArt/);
  assert.deepEqual(gaps[1].warnings.map(w => /Warnung\.(\w+)/.exec(w)[1]), ["FalscheArt", "UnbekannterCharakter"]);
  assert.deepEqual(gaps[2].warnings, ["DATENTRAEGER.Warnung.LeerText"]);
  assert.match(values.find(v => v.name === "seriel").warning, /UnbekannterWert/);
  assert.equal(values.find(v => v.name === "serial").shows, "C-0062");
});

test("list as HTML: names from the text are escaped, an empty page says so", () => {
  const html = checklistHtml(checklist("<p>{{redacted: &lt;img src=x&gt;}} {{&lt;b&gt;: y}}</p>", context));
  assert.doesNotMatch(html, /<img|<b>/);
  assert.match(html, /data-dt-gap="0"/);
  assert.match(checklistHtml(checklist("<p>plain</p>", context)), /KeineMarkierungen/);
});
