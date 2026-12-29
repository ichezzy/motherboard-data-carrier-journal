import test from "node:test";
import assert from "node:assert/strict";

// A small world: a card register, items in the sidebar and in two characters' bags.
const M = "motherboard-data-carrier-journal";
const item = (karte, name, parent = null) => ({ name, img: `${name}.webp`, parent, getFlag: (m, k) => (m === M && k === "zugang" ? { karte } : null) });
const figur = (id, name) => ({ id, name, img: `${id}.webp`, documentName: "Actor", items: [] });
const [erinys, vanya] = [figur("e", "Erinys"), figur("v", "Vanya")];
const register = {
  lager: { rechte: [{ alle: true, level: 3 }] },
  tasche: { rechte: [{ netz: "Cyware Technologies", level: 1 }, { alle: true, level: 2 }], gesperrt: true },
  weg: { rechte: [{ alle: true, level: 1 }] }
};
erinys.items.push(item("tasche", "Zinc Card", erinys), item("tasche", "Zinc Card", erinys), item("gebastelt", "Fake", erinys));
vanya.items.push(item("tasche", "Zinc Card", vanya));

globalThis.game = {
  i18n: { localize: k => k, format: (k, d) => `${k} ${JSON.stringify(d)}`, has: () => false, lang: "en" },
  settings: { get: (m, k) => (k === "zugangskarten" ? register : null) },
  items: [item("lager", "Admin Card"), item("tasche", "Zinc Card")],
  actors: { contents: [erinys, vanya] }
};
const irgendwas = new Proxy(class {}, { get: (ziel, name) => (name in ziel ? ziel[name] : irgendwas) });
let antwort = true;
let gefragt = null;
globalThis.foundry = { applications: { api: { DialogV2: { confirm: async o => { gefragt = o; return antwort; } }, ApplicationV2: class {}, HandlebarsApplicationMixin: B => B } }, utils: irgendwas, abstract: irgendwas, data: irgendwas };

const { kartenUebersicht } = await import("../scripts/karten.mjs");
const { ask, count } = await import("../scripts/ui.mjs");

test("Access Cards: carried ones first, each holder once, the register decides", () => {
  const karten = kartenUebersicht();
  assert.deepEqual(karten.map(k => k.name), ["Zinc Card", "Admin Card"]);
  assert.deepEqual(karten[0].traeger, [{ name: "Erinys", img: "e.webp" }, { name: "Vanya", img: "v.webp" }]);
  assert.equal(karten[0].gesperrt, true);
  assert.deepEqual(karten[1].traeger, []);
});

test("Access Cards: the band shows the highest level on the card", () => {
  assert.deepEqual(kartenUebersicht().map(k => [k.level, k.rechte.map(r => r.level)]), [[2, [1, 2]], [3, [3]]]);
});

test("ask: yes, no and closed without an answer are three things", async () => {
  const frage = { title: "t", icon: "fa-x", question: "q", yes: "Save", no: "Discard" };
  for (const [von, zu] of [[true, true], [false, false], [null, null], [undefined, null], ["close", null]]) {
    antwort = von;
    assert.equal(await ask(frage), zu);
  }
  assert.equal(gefragt.no.label, "Discard");
  await ask({ ...frage, no: "" });
  assert.equal(gefragt.no.label, "DATENTRAEGER.Markieren.Abbrechen");
});

test("ask: when something is lost, Enter leaves things as they are", async () => {
  await ask({ title: "t", icon: "fa-x", question: "q", yes: "Forget", danger: true });
  assert.deepEqual([gefragt.yes.default, gefragt.no.default], [false, true]);
});

test("count: one has its own words", () => {
  assert.equal(count("X.Anzahl", 1), 'X.AnzahlEins {"n":1}');
  assert.equal(count("X.Anzahl", 0), 'X.Anzahl {"n":0}');
  assert.equal(count("X.Anzahl", 3), 'X.Anzahl {"n":3}');
});
