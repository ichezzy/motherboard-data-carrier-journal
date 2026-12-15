/**
 * Wer liest was – die Brücke zwischen Foundry (User, Actor, Items) und sicht.mjs.
 *
 * Clank detection (either is enough):
 *   1. Name der Ancestry enthält „Clank“ – auch bei Mixed Ancestry („Clank/Elf“)
 *   2. Die Ancestry stammt vom SRD-Clank im Kompendium (hält auch nach Umbenennen)
 *
 * Cordex level (0.7.0): 0–3 per character, set only by the GM in the Readers window and kept in a
 * world setting players can't change. Without a level of its own: Clanks 1, everyone else 0.
 * The old checkmark "reads like Clank" (actor flag) is taken over once (ja → 1, nein → 0).
 */
import { MODUL_ID, CLANK_UUID, STANDARD_ANCESTRY, CORDEX_LEVEL } from "./konstanten.mjs";
import { falte } from "./syntax.mjs";
import { niemand, gmLeser } from "./sicht.mjs";
import { zugangskartenVon } from "./karten.mjs";

const CLANK = falte(STANDARD_ANCESTRY);

/** Ancestry-Items eines Charakters (Daggerheart: eingebettete Items vom Typ „ancestry“). */
export function ancestryItems(actor) {
  return actor?.items?.filter(i => i.type === "ancestry") ?? [];
}

/** Ancestries, die das Modul ohne Häkchen erkennt (gefaltete Namen). */
export function erkannteAncestries(actor) {
  const set = new Set();
  for (const item of ancestryItems(actor)) {
    for (const teil of item.name.split("/")) if (teil.trim()) set.add(falte(teil));
    const quelle = item._stats?.compendiumSource ?? item.flags?.core?.sourceId;
    if (quelle === CLANK_UUID) set.add(CLANK);
  }
  return set;
}

/** Alle Ancestries, mit denen dieser Charakter liest (für Ancestry-Regeln wie `Clank`). */
export function ancestriesVon(actor) {
  return erkannteAncestries(actor);
}

/* -------------------------------------------- */
/*  Cordex level (0.7.0)                        */
/* -------------------------------------------- */

export function registriereCordex() {
  // { [actorId]: 0–3 } – only levels the GM set; missing = automatic.
  game.settings.register(MODUL_ID, "cordex", {
    scope: "world", config: false, type: Object, default: {},
    onChange: () => Hooks.callAll(`${MODUL_ID}.cordex`)
  });
  game.settings.register(MODUL_ID, "cordexUmzug", { scope: "world", config: false, type: Boolean, default: false });
}

/** The level the GM set for this character, or null (automatic). */
export function cordexFest(actor) {
  const wert = actor ? game.settings.get(MODUL_ID, "cordex")?.[actor.id] : undefined;
  return CORDEX_LEVEL.includes(wert) ? wert : null;
}

/** Automatic level: Clanks 1, everyone else 0. */
export function cordexAuto(actor) {
  return erkannteAncestries(actor).has(CLANK) ? 1 : 0;
}

/** The character's Cordex level 0–3. */
export function cordexVon(actor) {
  if (!actor) return 0;
  return cordexFest(actor) ?? cordexAuto(actor);
}

/** Set a level (GM only) – anything but 0–3 means automatic again. */
export async function setzeCordex(actor, wert) {
  if (!game.user.isGM || !actor) return;
  const alle = { ...(game.settings.get(MODUL_ID, "cordex") ?? {}) };
  if (CORDEX_LEVEL.includes(wert)) alle[actor.id] = wert;
  else delete alle[actor.id];
  await game.settings.set(MODUL_ID, "cordex", alle);
}

/** Once per world: the old checkmark "reads like Clank" becomes a level (ja → 1, nein → 0). */
export async function cordexUmzug() {
  if (!game.user.isGM || !game.users.activeGM?.isSelf) return;
  if (game.settings.get(MODUL_ID, "cordexUmzug")) return;
  const alle = { ...(game.settings.get(MODUL_ID, "cordex") ?? {}) };
  let geaendert = false;
  for (const actor of game.actors) {
    const flag = actor.getFlag(MODUL_ID, "clank");
    if ((flag === "ja" || flag === "nein") && !(actor.id in alle)) {
      alle[actor.id] = flag === "ja" ? 1 : 0;
      geaendert = true;
    }
  }
  if (geaendert) await game.settings.set(MODUL_ID, "cordex", alle);
  await game.settings.set(MODUL_ID, "cordexUmzug", true);
}

/** Leser für einen Charakter. `@Erinys` passt auf „Erinys“ und auf „Erinys Vael“. */
export function leserFuerActor(actor) {
  if (!actor) return niemand();
  const voll = falte(actor.name);
  return {
    gm: false,
    name: actor.name,
    ancestries: ancestriesVon(actor),
    namen: new Set([voll, voll.split(" ")[0]]),
    stufe: null,
    total: null,
    zugang: zugangskartenVon(actor),
    cordex: cordexVon(actor),
    uebersetzung: null
  };
}

/**
 * A user's character (0.6.0): a preferred owned character (e.g. the selected token) if given,
 * else the assigned one, else the first owned character by name. Accounts without an assigned
 * character (like a spectator account) still work this way.
 * @param {User} user
 * @param {{bevorzugt?: string|null}} [optionen]  actor id the client suggests – used only if the user owns it
 */
export function charakterVon(user, { bevorzugt = null } = {}) {
  if (!user || user.isGM) return null;
  const besitzer = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  const eigene = game.actors
    .filter(a => a.type === "character" && a.testUserPermission(user, besitzer))
    .sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
  if (bevorzugt) {
    const gewaehlt = eigene.find(a => a.id === bevorzugt);
    if (gewaehlt) return gewaehlt;
  }
  return user.character ?? eigene[0] ?? null;
}

/** This client's own character: the selected token's character counts first, then charakterVon(). */
export function meinCharakter() {
  const token = globalThis.canvas?.tokens?.controlled?.find(t => t.actor?.type === "character" && t.actor.isOwner);
  return charakterVon(game.user, { bevorzugt: token?.actor?.id ?? null });
}

/** Leser für einen Benutzer: GM sieht alles, Spieler lesen mit ihrem Charakter (siehe charakterVon). */
export function leserFuerUser(user, { actorId = null } = {}) {
  if (!user) return niemand();
  if (user.isGM) return gmLeser();
  return leserFuerActor(charakterVon(user, { bevorzugt: actorId }));
}

/** Spielercharaktere der Welt (für Dialog, Prüfliste und Fenster „Leser“). */
export function spielerCharaktere() {
  return game.actors
    .filter(a => a.type === "character")
    .sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
}
