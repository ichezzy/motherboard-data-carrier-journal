import { test } from "node:test";
import assert from "node:assert/strict";
import { kartenRechte, mitRecht, rechteVonKarten, oeffnetSeite, netzName, rechtSchluessel, ohneRecht, istGesperrt, mitSperre } from "../scripts/zugangsrechte.mjs";
import { baueSicht, niemand, mitKartenFuer } from "../scripts/sicht.mjs";

// Access rights (0.9.0): one card, several data carriers.
const A = "JournalEntry.j.JournalEntryPage.a";
const B = "JournalEntry.j.JournalEntryPage.b";

test("Rights: the list form, and cards from 0.6.2–0.8 as a card with one right", () => {
  assert.deepEqual(kartenRechte({ rechte: [{ seite: A, level: 2 }, { seite: B, level: 1 }] }), [{ seite: A, level: 2 }, { seite: B, level: 1 }]);
  assert.deepEqual(kartenRechte({ level: 3, seite: A }), [{ seite: A, level: 3 }]);
  assert.deepEqual(kartenRechte({ level: 2 }), [], "0.5.2 cards (no data carrier) open nothing");
  assert.deepEqual(kartenRechte({ rechte: [{ seite: A, level: 4 }, { level: 1 }, null, { seite: B, level: 1 }] }), [{ seite: B, level: 1 }]);
  assert.deepEqual(kartenRechte(undefined), []);
});

test("Rights: writing a module onto a card adds it once; again only changes its level", () => {
  const eins = mitRecht({ level: 2, seite: A }, { seite: B, level: 1 });
  assert.deepEqual(eins, { rechte: [{ seite: A, level: 2 }, { seite: B, level: 1 }] }, "the old form becomes the list");
  assert.deepEqual(mitRecht(eins, { seite: A, level: 3 }).rechte, [{ seite: A, level: 3 }, { seite: B, level: 1 }]);
  assert.deepEqual(mitRecht(null, { seite: A, level: 1 }), { rechte: [{ seite: A, level: 1 }] });
  assert.deepEqual(mitRecht({ rechte: [], gesperrt: true }, { seite: A, level: 1 }).gesperrt, true, "other fields stay");
  assert.throws(() => mitRecht(null, { seite: A, level: 5 }));
});

test("Rights of a character: every right of every card it carries; made-up ids count for nothing", () => {
  const register = { k1: { level: 2, seite: A }, k2: { rechte: [{ seite: A, level: 1 }, { seite: B, level: 3 }] } };
  assert.deepEqual(rechteVonKarten(register, ["k1", "k2", "erfunden", null]), [
    { level: 2, seite: A }, { level: 1, seite: A }, { level: 3, seite: B }
  ]);
  assert.deepEqual(rechteVonKarten(register, ["toString"]), [], "no prototype keys");
});

// Networks and master cards (0.9.0, step 3)
test("Network names: spaces and case don't matter", () => {
  assert.equal(netzName("  Cyware   Technologies "), "cyware technologies");
  assert.equal(netzName(null), "");
  assert.equal(rechtSchluessel({ netz: "CYWARE Technologies", level: 1 }), rechtSchluessel({ netz: "cyware technologies", level: 3 }));
});

test("Rights: network and master rights are kept; the same network again only changes its level", () => {
  const eintrag = mitRecht(mitRecht({ level: 2, seite: A }, { netz: " Cyware  Technologies ", level: 1 }), { alle: true, level: 1 });
  assert.deepEqual(eintrag.rechte, [{ seite: A, level: 2 }, { netz: "Cyware Technologies", level: 1 }, { alle: true, level: 1 }]);
  assert.deepEqual(mitRecht(eintrag, { netz: "cyware technologies", level: 3 }).rechte[1], { netz: "cyware technologies", level: 3 });
  assert.deepEqual(kartenRechte({ rechte: [{ netz: "  ", level: 1 }, { alle: "yes", level: 1 }] }), [], "an empty network or a fake master right counts for nothing");
});

test("Where a right works: its page anywhere; a network or master right only on CTC Modules", () => {
  const modul = { uuid: B, art: "modul", netz: "Cyware Technologies" };
  assert.ok(oeffnetSeite({ seite: B, level: 1 }, modul));
  assert.ok(!oeffnetSeite({ seite: A, level: 1 }, modul));
  assert.ok(oeffnetSeite({ netz: "cyware  technologies", level: 1 }, modul));
  assert.ok(!oeffnetSeite({ netz: "Ferrond Port", level: 1 }, modul));
  assert.ok(!oeffnetSeite({ netz: "Cyware Technologies", level: 1 }, { ...modul, netz: "" }));
  assert.ok(oeffnetSeite({ alle: true, level: 1 }, { uuid: A, art: "modul", netz: "" }));
  assert.ok(!oeffnetSeite({ alle: true, level: 1 }, { uuid: A, art: "anthanen" }), "not on Anthanen Discs");
  assert.ok(!oeffnetSeite({ netz: "Cyware Technologies", level: 1 }, { uuid: A, art: "anthanen", netz: "Cyware Technologies" }));
  assert.ok(oeffnetSeite({ seite: A, level: 1 }, { uuid: A, art: "anthanen" }), "a card made for a disc still opens it");
});

test("In the view: a network card opens a module of its network up to its level", () => {
  const roh = "{{locked | Level 1: Lobby}} {{locked | Level 2: Vault}}";
  const leser = (...zugang) => ({ ...niemand(), zugang });
  const sieht = (l, seite, wort) => baueSicht(roh, mitKartenFuer(l, seite), {}, { difficulty: 30 }).html.includes(wort);
  const cyware = { uuid: B, art: "modul", netz: "Cyware Technologies" };
  assert.ok(sieht(leser({ netz: "Cyware Technologies", level: 1 }), cyware, "Lobby"));
  assert.ok(!sieht(leser({ netz: "Cyware Technologies", level: 1 }), cyware, "Vault"), "Level 1 doesn't open Level 2");
  assert.ok(!sieht(leser({ netz: "Ferrond Port", level: 3 }), cyware, "Lobby"));
  assert.ok(sieht(leser({ alle: true, level: 2 }), cyware, "Vault"), "master card");
  assert.ok(sieht(leser({ seite: B, level: 2 }), B, "Vault"), "page uuid alone still works");
});

// Access Cards overview (0.9.0): take a right off, block a card.
test("Rights: taking one off leaves the others and the fields; the old form becomes the list", () => {
  const karte = { rechte: [{ seite: A, level: 2 }, { netz: "Cyware", level: 1 }, { alle: true, level: 3 }], gesperrt: true };
  assert.deepEqual(ohneRecht(karte, "netz:cyware"), { rechte: [{ seite: A, level: 2 }, { alle: true, level: 3 }], gesperrt: true });
  assert.deepEqual(ohneRecht(karte, `seite:${A}`).rechte, [{ netz: "Cyware", level: 1 }, { alle: true, level: 3 }]);
  assert.deepEqual(ohneRecht({ level: 2, seite: A }, `seite:${A}`), { rechte: [] }, "the old form, its only right gone");
  assert.deepEqual(ohneRecht(karte, "seite:gibt-es-nicht").rechte.length, 3, "an unknown key changes nothing");
});

test("Blocking: the rights stay, unblocking brings them back; a level change keeps the block", () => {
  const offen = { rechte: [{ seite: A, level: 2 }] };
  const zu = mitSperre(offen, true);
  assert.equal(istGesperrt(zu), true);
  assert.deepEqual(zu, { rechte: [{ seite: A, level: 2 }], gesperrt: true });
  assert.deepEqual(mitSperre(zu, false), offen, "no leftover field");
  assert.deepEqual(mitSperre({ level: 3, seite: B }, true), { rechte: [{ seite: B, level: 3 }], gesperrt: true }, "old form");
  assert.equal(istGesperrt(mitRecht(zu, { seite: A, level: 3 })), true);
  assert.equal(istGesperrt({ gesperrt: "yes" }), false, "only true blocks");
  assert.equal(istGesperrt(undefined), false);
});

test("Blocking: a blocked card opens nothing – in the rights and in the view", () => {
  const register = { k1: { rechte: [{ seite: A, level: 2 }], gesperrt: true }, k2: { rechte: [{ netz: "Cyware", level: 1 }] } };
  assert.deepEqual(rechteVonKarten(register, ["k1", "k2"]), [{ netz: "Cyware", level: 1 }]);
  const roh = "{{locked | Level 1: Lobby}}";
  const leser = { ...niemand(), zugang: rechteVonKarten(register, ["k1"]) };
  assert.ok(!baueSicht(roh, mitKartenFuer(leser, A), {}, { difficulty: 30 }).html.includes("Lobby"));
  const wieder = { ...register, k1: mitSperre(register.k1, false) };
  const leser2 = { ...niemand(), zugang: rechteVonKarten(wieder, ["k1"]) };
  assert.ok(baueSicht(roh, mitKartenFuer(leser2, A), {}, { difficulty: 30 }).html.includes("Lobby"), "unblocked, it opens again");
});
