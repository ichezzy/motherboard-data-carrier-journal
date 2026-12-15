// 0.6.0: two carrier types, five gap categories – same function everywhere, different look per type.
import { test } from "node:test";
import assert from "node:assert/strict";
import { luecken } from "../scripts/syntax.mjs";
import { baueSicht, niemand, gmLeser } from "../scripts/sicht.mjs";
import { dcVon, zerfallStelle } from "../scripts/wurf.mjs";

const leser = (total = null) => ({ ...niemand(), total, ancestries: new Set(["clank"]) });
const ansicht = (roh, art, total = null, extra = {}) =>
  baueSicht(roh, leser(total), {}, { art, difficulty: 12, ...extra });

test("redacted: Rauschen auf Anthanen-Disks, Balken auf CTC-Modulen", () => {
  const roh = "<p>{{redacted: Rook schuldet}}</p>";
  const disc = ansicht(roh, "anthanen").html;
  const modul = ansicht(roh, "modul").html;
  assert.ok(/[░▒▓]/.test(disc) && !disc.includes("█"), disc);
  assert.ok(modul.includes("█") && !/[░▒▓]/.test(modul), modul);
  for (const html of [disc, modul]) assert.ok(!html.includes("Rook"));
});

test("redacted öffnet ab der Difficulty, locked ebenso, overwritten erst ab Difficulty + 5", () => {
  const [r, l, o] = luecken("{{redacted: a}} {{locked: b}} {{overwritten: c}}");
  assert.equal(dcVon(r, 12), 12);
  assert.equal(dcVon(l, 12), 12);
  assert.equal(dcVon(o, 12), 17);
  assert.equal(dcVon(luecken("{{overwritten | DC 14: c}}")[0], 12), 14, "eigener DC gewinnt");
});

test("corrupted mit Text: verloren für alle – Lücke auf der Disk, Zeichensalat im Modul", () => {
  const roh = "<p>{{corrupted | Clank, DC 5: Westhalde}}</p>";
  const disc = ansicht(roh, "anthanen", 30).html;
  const modul = ansicht(roh, "modul", 30).html;
  assert.ok(!disc.includes("Westhalde") && disc.includes("dt-zerfallen"), "Disk: dunkle Lücke, auch mit Clank und hohem Wurf");
  assert.ok(!modul.includes("Westhalde") && modul.includes("dt-beschaedigt"), "Modul: Zeichensalat");
  assert.equal(dcVon(luecken(roh)[0], 12), null, "corrupted hat keinen DC");
});

test("{{corrupted}} ohne Text: ab hier ist alles verloren, mit Meldung je Art", () => {
  const roh = "<p>Melder unterwegs. Antwort erb{{corrupted}}eten.</p><p>Geheimer Rest</p>";
  for (const art of ["anthanen", "modul"]) {
    const s = ansicht(roh, art, 30);
    assert.equal(s.abgeschnitten, true, art);
    assert.ok(!s.html.includes("eten") && !s.html.includes("Geheimer Rest"), art);
    assert.ok(s.html.endsWith("</p>"), art);
  }
  assert.ok(ansicht(roh, "modul").html.includes("END OF READABLE DATA"));
  assert.ok(ansicht(roh, "anthanen").html.includes("the light fades"));
});

test("overwritten: man merkt nichts – bis ein starker Wurf das Original wiederherstellt", () => {
  const roh = "<p>Die Schuld ist {{overwritten: offen >> beglichen}}.</p>";
  const ohne = ansicht(roh, "modul").html;
  assert.ok(ohne.includes("beglichen") && !ohne.includes("offen") && !ohne.includes("dt-luecke"), "unauffällig ersetzt");
  assert.ok(!ansicht(roh, "modul", 16).html.includes("offen"), "Difficulty + 4 reicht nicht");
  const mit = ansicht(roh, "modul", 17).html;
  assert.ok(mit.includes("offen") && mit.includes("dt-wiederhergestellt") && mit.includes("Restored"), "ab Difficulty + 5 wiederhergestellt");
  assert.ok(!ansicht("<p>{{overwritten: weg}}</p>", "anthanen").html.includes("weg"), "ohne Ersatz: einfach weg");
});

test("locked: Meldung im Kasten, Standardtext „Insufficient Permissions“", () => {
  const html = ansicht("{{locked: Kontostand}}", "modul").html;
  assert.ok(html.includes("dt-gesperrt") && html.includes("Insufficient Permissions") && !html.includes("Kontostand"));
});

test("Failure with Hope: die zerfallene Stelle sieht aus wie corrupted der jeweiligen Art", () => {
  const roh = "<p>{{redacted: Westhalde}}</p>";
  assert.ok(ansicht(roh, "modul", 30, { zerfallen: [0] }).html.includes("dt-beschaedigt"));
  assert.ok(ansicht(roh, "anthanen", 30, { zerfallen: [0] }).html.includes("dt-zerfallen"));
  assert.ok(!ansicht(roh, "anthanen", 30, { zerfallen: [0] }).html.includes("Westhalde"));
});

test("zerfallStelle wählt nie eine corrupted-Stelle", () => {
  const ls = luecken("{{corrupted: a}} {{corrupted}} {{redacted: b}}");
  for (let i = 0; i < 10; i++) assert.equal(zerfallStelle(ls, "Failure with Hope", [], () => i / 10), 2);
});

test("GM sieht alles, dazu die Kategorie und den geltenden DC", () => {
  const { html } = baueSicht("{{overwritten: offen >> beglichen}} {{corrupted}} Rest", gmLeser(), {}, { art: "modul", difficulty: 12 });
  assert.ok(html.includes("offen") && html.includes("beglichen") && html.includes("Rest"));
  assert.ok(html.includes("overwritten · readable: DC 17"), html);
  assert.ok(html.includes("everything after this is lost"), html);
});

test("Unbekannte Art einer Seite (alt: signal) wird wie eine Anthanen-Disk gezeigt", () => {
  const html = baueSicht("{{redacted: a}}", niemand(), {}, { art: "signal" }).html;
  assert.ok(/[░▒▓]/.test(html));
});
