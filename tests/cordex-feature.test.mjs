import { test } from "node:test";
import assert from "node:assert/strict";
import { MODUL_ID } from "../scripts/konstanten.mjs";
import {
  CORDEX_FEATURE_IDS, CORDEX_FEATURE_LEVEL, CORDEX_BILD, cordexFeatureDaten, cordexFeatureLevel, cordexAbgleich
} from "../scripts/cordex-feature.mjs";
import { cordexDokumente } from "../tools/build-packs.mjs";

// Cordex feature (0.7.2): one compendium feature per level, the module keeps the right one on a character.

test("Compendium: three passive features, Cordex (Level 1) to (Level 3)", () => {
  const docs = cordexDokumente();
  assert.deepEqual(docs.map(d => d.name), ["Cordex (Level 1)", "Cordex (Level 2)", "Cordex (Level 3)"]);
  for (const [i, d] of docs.entries()) {
    const level = i + 1;
    assert.equal(d.type, "feature");
    assert.equal(d.system.featureForm, "passive");
    assert.equal(d.system.granter, null);
    assert.equal(d.img, CORDEX_BILD);
    assert.equal(d._key, `!items!${d._id}`);
    assert.equal(d._stats.systemId, "daggerheart");
    assert.deepEqual(d.flags, { [MODUL_ID]: { cordex: level } });
    assert.equal(cordexFeatureLevel(d), level);
  }
});

test("Compendium: fixed IDs Foundry accepts (16 letters and digits, all different)", () => {
  const ids = CORDEX_FEATURE_LEVEL.map(l => CORDEX_FEATURE_IDS[l]);
  for (const id of ids) assert.match(id, /^[A-Za-z0-9]{16}$/);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(cordexDokumente().map(d => d._id), ids);
});

test("Compendium: the text says what the level reads – one above by Translate, level 3 everything", () => {
  const text = level => cordexFeatureDaten(level).system.description;
  assert.match(text(1), /up to Cordex 1/);
  assert.match(text(1), /Cordex 2 you can translate/);
  assert.match(text(1), /Difficulty \+ 5/);
  assert.match(text(2), /Cordex 3 you can translate/);
  assert.doesNotMatch(text(3), /translate/);
  assert.match(text(3), /the highest/);
});

test("Recognising: only feature items with our flag at level 1–3 count", () => {
  const feature = cordex => ({ type: "feature", flags: { [MODUL_ID]: { cordex } } });
  assert.equal(cordexFeatureLevel(feature(2)), 2);
  assert.equal(cordexFeatureLevel(feature("3")), 3);
  assert.equal(cordexFeatureLevel(feature(0)), null);
  assert.equal(cordexFeatureLevel(feature(4)), null);
  assert.equal(cordexFeatureLevel({ type: "feature", flags: {} }), null);
  assert.equal(cordexFeatureLevel({ type: "weapon", flags: { [MODUL_ID]: { cordex: 1 } } }), null);
  assert.equal(cordexFeatureLevel(null), null);
});

test("Sync: missing feature is created, the right one stays", () => {
  assert.deepEqual(cordexAbgleich(2, []), { loeschen: [], anlegen: 2 });
  assert.deepEqual(cordexAbgleich(2, [{ id: "a", level: 2 }]), { loeschen: [], anlegen: null });
});

test("Sync: a level change swaps the feature, level 0 removes it", () => {
  assert.deepEqual(cordexAbgleich(3, [{ id: "a", level: 1 }]), { loeschen: ["a"], anlegen: 3 });
  assert.deepEqual(cordexAbgleich(0, [{ id: "a", level: 1 }]), { loeschen: ["a"], anlegen: null });
  assert.deepEqual(cordexAbgleich(0, []), { loeschen: [], anlegen: null });
});

test("Sync: doubles go, exactly one of the right level stays", () => {
  assert.deepEqual(
    cordexAbgleich(1, [{ id: "a", level: 1 }, { id: "b", level: 1 }, { id: "c", level: 2 }]),
    { loeschen: ["b", "c"], anlegen: null }
  );
});

test("Sync: an unknown level counts as 0", () => {
  assert.deepEqual(cordexAbgleich(7, [{ id: "a", level: 3 }]), { loeschen: ["a"], anlegen: null });
  assert.deepEqual(cordexAbgleich(NaN, []), { loeschen: [], anlegen: null });
});
