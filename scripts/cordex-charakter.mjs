/**
 * Cordex feature on the characters (0.7.2): every character with a Cordex level 1–3 has the matching
 * feature from the compendium "Motherboard: Cordex" – it shows on the sheet under Features. A level
 * change swaps it, level 0 removes it, a deleted one comes back, doubles go.
 *
 * Only the active GM writes, so several open GM clients don't create it twice. The feature is
 * recognised by its flag (flags[MODUL_ID].cordex = level), not by its name.
 */
import { MODUL_ID } from "./konstanten.mjs";
import { CORDEX_PACK_ID, CORDEX_FEATURE_IDS, cordexFeatureDaten, cordexFeatureLevel, cordexAbgleich } from "./cordex-feature.mjs";
import { cordexVon } from "./leser.mjs";

/** Marks our own create/delete, so the item hooks below don't answer them. */
const EIGEN = { [MODUL_ID]: { cordex: true } };

function zustaendig() {
  return game.user.isGM && !!game.users.activeGM?.isSelf;
}

/** A character of the world itself – not one in a compendium, not an unlinked token's copy. */
function istCharakter(actor) {
  return actor?.documentName === "Actor" && actor.type === "character" && !actor.pack && game.actors.get(actor.id) === actor;
}

/** The feature to create: from the compendium (so it links back to it), else our own copy of it. */
async function featureVorlage(level) {
  const pack = game.packs.get(CORDEX_PACK_ID);
  const doc = pack ? await pack.getDocument(CORDEX_FEATURE_IDS[level]).catch(() => null) : null;
  if (doc) return game.items.fromCompendium(doc);
  const { _id, ...daten } = cordexFeatureDaten(level);
  return daten;
}

async function abgleichJetzt(actor) {
  if (!istCharakter(actor)) return;   // deleted in the meantime
  const vorhanden = [];
  for (const item of actor.items) {
    const level = cordexFeatureLevel(item);
    if (level !== null) vorhanden.push({ id: item.id, level });
  }
  const { loeschen, anlegen } = cordexAbgleich(cordexVon(actor), vorhanden);
  if (loeschen.length) await actor.deleteEmbeddedDocuments("Item", loeschen, EIGEN);
  if (anlegen) await actor.createEmbeddedDocuments("Item", [await featureVorlage(anlegen)], EIGEN);
}

// One sync per character at a time – a second one waits for the first (no doubles from quick hooks).
const laufend = new Map();

/** Bring one character's Cordex feature in line with its level. */
export function cordexFeatureAbgleichen(actor) {
  if (!zustaendig() || !istCharakter(actor)) return Promise.resolve();
  const davor = laufend.get(actor.id) ?? Promise.resolve();
  const jetzt = davor
    .then(() => abgleichJetzt(actor))
    .catch(err => console.error(`${MODUL_ID} | Cordex feature for ${actor.name} failed`, err));
  laufend.set(actor.id, jetzt);
  jetzt.finally(() => { if (laufend.get(actor.id) === jetzt) laufend.delete(actor.id); });
  return jetzt;
}

/** Every character of the world. */
export async function cordexFeaturesAbgleichen() {
  if (!zustaendig()) return;
  for (const actor of game.actors) {
    if (istCharakter(actor)) await cordexFeatureAbgleichen(actor);
  }
}

/** Items that can change what a character should have: its ancestry (Clank → level 1) and our feature. */
function betrifftCordex(item) {
  return item.type === "ancestry" || cordexFeatureLevel(item) !== null;
}

export function registriereCordexFeature() {
  // A level set in the Readers window (the setting's onChange calls this on every client).
  Hooks.on(`${MODUL_ID}.cordex`, () => { cordexFeaturesAbgleichen(); });

  Hooks.on("createActor", actor => { cordexFeatureAbgleichen(actor); });

  for (const art of ["createItem", "updateItem", "deleteItem"]) {
    Hooks.on(art, (item, ...rest) => {
      const options = art === "updateItem" ? rest[1] : rest[0];
      if (options?.[MODUL_ID]?.cordex) return;
      if (istCharakter(item.parent) && betrifftCordex(item)) cordexFeatureAbgleichen(item.parent);
    });
  }
}
