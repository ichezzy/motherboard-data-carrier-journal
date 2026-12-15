/**
 * Feste Werte des Moduls. Diese Datei hängt nicht von Foundry ab,
 * damit Parser und Sicht auch in Node getestet werden können.
 */

export const MODUL_ID = "motherboard-data-carrier-journal";

/** Arbeitstitel bis 19.11.2026 – Seiten und Flags von damals zieht umzug.mjs um. */
export const ALTE_MODUL_ID = "datentraeger";

/** Unter-Typ der Journal-Seite: Module bekommen ihre ID als Präfix. */
export const SEITEN_TYP = `${MODUL_ID}.datentraeger`;

/** Kanal für den Modul-Socket (braucht "socket": true in module.json). */
export const SOCKET = `module.${MODUL_ID}`;

/**
 * The two data carrier types (0.6.0). Pages of the old type "signal" load as "anthanen"
 * (DatentraegerDaten.migrateData) – their audio stays.
 */
export const ARTEN = ["anthanen", "modul"];

/**
 * The five gap categories (0.6.0) – the same for every type; only the look differs.
 *  corrupted    – lost for everyone; without text everything after the marker is lost
 *  overwritten  – silently replaced; a strong roll restores the original
 *  redacted     – visibly blacked out (noise on Anthanen discs); opens by roll
 *  locked       – CTC Modules: opens with an access card or by roll
 *  untranslated – Anthanen Discs: Cordex above the disc's base level (0.7.0)
 */
export const KATEGORIEN = ["corrupted", "overwritten", "redacted", "locked", "untranslated"];

/** Which categories the marking dialog offers per type (order = dialog order). */
export const KATEGORIEN_JE_ART = {
  anthanen: ["untranslated", "redacted", "overwritten", "corrupted"],
  modul: ["locked", "redacted", "overwritten", "corrupted"]
};

/** Categories meant for one type only – the checklist warns elsewhere, rendering still works. */
export const NUR_FUER_ART = { locked: "modul", untranslated: "anthanen" };

/** Older words (German and pre-0.6.0 English) → category. The parser understands all of them. */
export const ALTE_WOERTER = {
  "unübersetzt": "untranslated", fremd: "untranslated", foreign: "untranslated",
  gesperrt: "locked",
  "geschwärzt": "redacted", verrauscht: "redacted", static: "redacted",
  "überschrieben": "overwritten", "übersprochen": "overwritten", crosstalk: "overwritten",
  "beschädigt": "corrupted", korrumpiert: "corrupted", zerfallen: "corrupted", decayed: "corrupted",
  abgerissen: "corrupted", cutoff: "corrupted", befallen: "corrupted", infested: "corrupted"
};

/** Display word of a category (the category key is already the English word). */
export function lueckenWort(art) {
  return art;
}

/** Categories that take a replacement text after `>>`. */
export const MIT_ERSATZ = new Set(["overwritten", "locked"]);

/**
 * Categories a decryption roll opens without a rule of their own:
 * default DC = page Difficulty + this surcharge. A passage's own `DC n` always wins.
 * untranslated: only a Translate roll one Cordex level below opens it (0.7.0).
 */
export const DC_AUFSCHLAG = { redacted: 0, locked: 0, overwritten: 5, untranslated: 5 };

/**
 * Cordex (0.7.0): every character has a level 0–3 (set by the GM, Clanks 1 by default),
 * every Anthanen Disc a base level 1–3 for its unmarked text. Reading: own level ≥ level of the
 * text; one level below only by a Translate roll (DC = Difficulty + CORDEX_AUFSCHLAG); else glyphs.
 */
export const CORDEX_LEVEL = [0, 1, 2, 3];
export const CORDEX_GRUND = 1;
export const CORDEX_AUFSCHLAG = DC_AUFSCHLAG.untranslated;

/** Categories that are lost for everyone – reader rules are ignored. */
export const OHNE_LESER = new Set(["corrupted"]);

/** Categories that make sense without marked text: `{{corrupted}}` = everything after is lost. */
export const OHNE_TEXT = new Set(["corrupted"]);

/** Replacement text when none is given. */
export const STANDARD_ERSATZ = {
  locked: "Insufficient Permissions"
};

/**
 * Die fünf Ergebnisse eines Duality-Wurfs, aufsteigend.
 * Eine Stelle mit Lesestufe ist sichtbar, wenn das gezeigte Ergebnis mindestens so gut ist (Phase 2).
 */
export const STUFEN = [
  "Failure with Fear",
  "Failure with Hope",
  "Success with Fear",
  "Success with Hope",
  "Critical Success"
];

/** Vorbelegung im Markier-Dialog. */
export const STANDARD_ANCESTRY = "Clank";

/** Die Ancestry Clank im SRD-Kompendium von Daggerheart 2.12.9 (Foundryborne). */
export const CLANK_UUID = "Compendium.daggerheart.ancestries.Item.ed8BoLR4SHOpeV00";

/* -------------------------------------------- */
/*  Phase 3: Geheimmodus und Entschlüsseln      */
/* -------------------------------------------- */

/** Anfragen an den GM (Foundry User#query – der Server leitet sie nur an ihn weiter). */
export const QUERY = {
  sicht: `${MODUL_ID}.sicht`,
  entschluesseln: `${MODUL_ID}.entschluesseln`,
  freigeben: `${MODUL_ID}.freigeben`,
  einstecken: `${MODUL_ID}.einstecken`,
  lesenKarte: `${MODUL_ID}.lesenKarte`,
  lesenBeute: `${MODUL_ID}.lesenBeute`
};

/** Daggerheart-Traits (Schlüssel wie im System). */
export const TRAITS = ["agility", "strength", "finesse", "instinct", "presence", "knowledge"];

/** Welcher Trait zum Entschlüsseln passt, wenn die Seite nichts anderes sagt. */
export const STANDARD_TRAIT = { anthanen: "knowledge", modul: "finesse" };

export const STANDARD_DIFFICULTY = 12;

/** Wie lange ein Wurf im Chat für das Entschlüsseln gilt. */
export const WURF_GUELTIG_MS = 10 * 60 * 1000;
