import { test } from "node:test";
import assert from "node:assert/strict";
import { kartenRechte, mitRecht, rechteVonKarten } from "../scripts/zugangsrechte.mjs";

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
