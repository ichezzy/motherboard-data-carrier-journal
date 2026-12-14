/**
 * The Cordex feature (0.7.2): the compendium "Motherboard: Cordex" holds one Daggerheart feature
 * per level – "Cordex (Level 1)" to "Cordex (Level 3)", passive, display only. The module puts the
 * one that matches a character's Cordex level on the character (cordex-charakter.mjs).
 *
 * Only data and pure logic here, no Foundry: tools/build-packs.mjs builds the compendium from it,
 * and the tests check it.
 */
import { MODUL_ID, CORDEX_LEVEL } from "./konstanten.mjs";

export const CORDEX_PACK = "cordex";
export const CORDEX_PACK_ID = `${MODUL_ID}.${CORDEX_PACK}`;
export const CORDEX_BILD = `modules/${MODUL_ID}/assets/icons/cordex.webp`;

/** Fixed IDs (16 letters and digits), so links and the module find the same entry after every build. */
export const CORDEX_FEATURE_IDS = Object.freeze({ 1: "mdcjCordexLevel1", 2: "mdcjCordexLevel2", 3: "mdcjCordexLevel3" });

/** Levels that have a feature: 1–3 (level 0 reads no Cordex and has none). */
export const CORDEX_FEATURE_LEVEL = CORDEX_LEVEL.filter(level => level > 0);
const HOECHSTES = Math.max(...CORDEX_FEATURE_LEVEL);

export function cordexFeatureName(level) {
  return `Cordex (Level ${level})`;
}

/** What the level reads – the same rules as on the screen (sicht.mjs): own level and below
 *  directly, one level above by a Translate roll (Difficulty + 5), the rest stays unreadable. */
export function cordexFeatureText(level) {
  if (level >= HOECHSTES) {
    return `<p>You read <strong>Cordex</strong> up to level ${level}, the highest. On Anthanen Discs, every passage in Cordex is plain text to you.</p>`;
  }
  return `<p>You read <strong>Cordex</strong> up to level ${level}. On Anthanen Discs, every passage up to Cordex ${level} is plain text to you.</p>`
    + `<p>Cordex ${level + 1} you can translate with a roll against the disc's Difficulty + 5. Anything higher stays unreadable.</p>`;
}

/** The compendium entry of a level (without the build's _key and _stats). */
export function cordexFeatureDaten(level) {
  return {
    _id: CORDEX_FEATURE_IDS[level],
    name: cordexFeatureName(level),
    type: "feature",
    img: CORDEX_BILD,
    system: {
      description: cordexFeatureText(level),
      resource: null,
      actions: {},
      attribution: { source: "Motherboard: Data Carrier Journal", page: null, artist: "" },
      gmNotes: "",
      featureForm: "passive",
      granter: null,
      actorResources: []
    },
    effects: [],
    folder: null,
    sort: level * 100000,
    ownership: { default: 0 },
    // Marks the feature as the module's – also when someone drags it from the compendium.
    flags: { [MODUL_ID]: { cordex: level } }
  };
}

/** The Cordex level a feature item stands for, or null if it isn't one of ours. */
export function cordexFeatureLevel(item) {
  if (item?.type !== "feature") return null;
  const level = Number(item.flags?.[MODUL_ID]?.cordex);
  return CORDEX_FEATURE_LEVEL.includes(level) ? level : null;
}

/**
 * What has to change on a character: keep exactly one feature of its level (none at level 0),
 * delete every other Cordex feature, create one if it's missing.
 * @param {number} level                        the character's Cordex level 0–3
 * @param {{id: string, level: number}[]} vorhanden  the Cordex features it has
 * @returns {{loeschen: string[], anlegen: number|null}}
 */
export function cordexAbgleich(level, vorhanden) {
  const soll = CORDEX_FEATURE_LEVEL.includes(level) ? level : 0;
  const behalten = soll ? vorhanden.find(v => v.level === soll) ?? null : null;
  return {
    loeschen: vorhanden.filter(v => v !== behalten).map(v => v.id),
    anlegen: soll && !behalten ? soll : null
  };
}
