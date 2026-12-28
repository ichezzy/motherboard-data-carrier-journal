/**
 * Zustand einer Datenträger-Seite (Flags) und die Sicht für einen Benutzer.
 * Läuft beim GM (für sich, für „Ansicht als …“ und als Antwort auf Anfragen)
 * und bei Spielern für offene Seiten (ohne Geheimmodus).
 */
import { MODUL_ID, STUFEN, STANDARD_TRAIT } from "./konstanten.mjs";
import { baueSicht, mitKartenFuer, grundstufe } from "./sicht.mjs";
import { luecken } from "./syntax.mjs";
import { wirksameStufe, wirksamerTotal, istErfolg, zerfallStelle } from "./wurf.mjs";
import { leserFuerActor, leserFuerUser, cordexVon } from "./leser.mjs";
import { oeffne } from "./geheim.mjs";
import { kopfZeilen, leserWert, traegerWerte } from "./werte.mjs";
import { weltwerte } from "./weltwerte.mjs";

const L = key => game.i18n.localize(key);

/** Übersetzte Beschriftungen für sicht.mjs. */
export function sichtTexte() {
  return {
    fuerDichLesbar: L("DATENTRAEGER.Ansicht.FuerDichLesbar"),
    wiederhergestellt: L("DATENTRAEGER.Ansicht.Wiederhergestellt"),
    lesbar: L("DATENTRAEGER.Ansicht.Lesbar"),
    niemand: L("DATENTRAEGER.Bearbeiten.Niemand"),
    abgerissen: L("DATENTRAEGER.Ansicht.Abgerissen"),
    cordex: L("DATENTRAEGER.Ansicht.Cordex"),
    zerfallenFehlschlag: L("DATENTRAEGER.Entschluesseln.ZerfallenTip"),
    abbruch: {
      anthanen: L("DATENTRAEGER.Ansicht.Abbruch.anthanen"),
      modul: L("DATENTRAEGER.Ansicht.Abbruch.modul")
    },
    kaputt: {
      anthanen: L("DATENTRAEGER.Entschluesseln.Kaputt.anthanen"),
      modul: L("DATENTRAEGER.Entschluesseln.Kaputt.modul")
    }
  };
}

/* -------------------------------------------- */
/*  Flags                                       */
/* -------------------------------------------- */

/** Vom GM gewähltes Ergebnis („Ergebnis“ / „Zeigen…“), gilt für alle. */
export function stufeVon(page) {
  const wert = page?.getFlag?.(MODUL_ID, "stufe");
  return STUFEN.includes(wert) ? wert : null;
}

/** Vom GM beim Zeigen gesetzter Wurf-Gesamtwert (für Stellen mit DC), gilt für alle. */
export function gruppenTotalVon(page) {
  const wert = page?.getFlag?.(MODUL_ID, "gruppenTotal");
  return Number.isFinite(wert) ? wert : null;
}

/**
 * Ergebnis (und optional Gesamtwert) für alle setzen. Ohne Gesamtwert gilt bei einem Erfolg
 * die Difficulty der Seite – so öffnen sich locked, redacted, static und crosstalk ohne eigenen DC.
 */
export async function setzeStufe(page, stufe, total = null) {
  const weg = globalThis._del ?? new foundry.data.operators.ForcedDeletion();
  await page.update({ flags: { [MODUL_ID]: {
    stufe: STUFEN.includes(stufe) ? stufe : weg,
    gruppenTotal: STUFEN.includes(stufe) && Number.isFinite(total) ? total : weg
  } } });
}

/** Der eine Entschlüsseln-Versuch an diesem Träger (oder null). */
export function versuchVon(page) {
  const v = page?.getFlag?.(MODUL_ID, "versuch");
  return v && STUFEN.includes(v.stufe) ? v : null;
}

/** Was mit dem Träger passiert ist: zerstört (Failure with Fear), zerfallene Stellen (Failure with Hope). */
export function zustandVon(page) {
  return {
    zerstoert: Boolean(page?.getFlag?.(MODUL_ID, "zerstoert")),
    zerfallen: page?.getFlag?.(MODUL_ID, "zerfallen") ?? [],
    art: page?.system?.art ?? "modul"
  };
}

/** Anthanen Discs are always Cordex (0.7.0): their base level 1–3. CTC Modules: 0 (none). */
export function grundstufeVon(page) {
  return page?.system?.art === "anthanen" ? grundstufe(page.system.cordex) : 0;
}

/** On Anthanen Discs the roll is Translate (0.7.0), on CTC Modules Decrypt. */
export function istUebersetzen(page) {
  return page?.system?.art === "anthanen";
}

/**
 * Language key for the roll: the Translate wording on Anthanen Discs where one exists,
 * otherwise the Decrypt wording.
 */
export function wurfKey(page, key) {
  const uebersetzen = `DATENTRAEGER.Uebersetzen.${key}`;
  return istUebersetzen(page) && game.i18n.has(uebersetzen) ? uebersetzen : `DATENTRAEGER.Entschluesseln.${key}`;
}

/** Trait und Difficulty fürs Entschlüsseln. */
export function wurfVon(page) {
  const e = page?.system?.entschluesseln ?? {};
  return {
    trait: e.trait || STANDARD_TRAIT[page?.system?.art] || "knowledge",
    difficulty: e.difficulty ?? 12
  };
}

/** Alles zurück auf Anfang (nur GM): Ergebnis, Versuch, Schäden. */
export async function zuruecksetzen(page) {
  // v14: Löschen mit ForcedDeletion (das alte "-="-Präfix ist veraltet) – so wie unsetFlag es macht.
  const weg = globalThis._del ?? new foundry.data.operators.ForcedDeletion();
  await page.update({ flags: { [MODUL_ID]: { stufe: weg, gruppenTotal: weg, versuch: weg, zerstoert: weg, zerfallen: weg } } });
}

/* -------------------------------------------- */
/*  Sicht                                       */
/* -------------------------------------------- */

/**
 * Is this decryption attempt the user's own? Yes if the user made it, or owns the character
 * it was made for (0.6.0 – also covers results the GM entered by hand and shared accounts).
 */
export function istEigenerVersuch(versuch, user) {
  if (!versuch || !user || user.isGM) return false;
  if (versuch.userId && versuch.userId === user.id) return true;
  const actor = versuch.actorId ? game.actors?.get(versuch.actorId) : null;
  return Boolean(actor?.testUserPermission(user, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER));
}

/** Values for {{#serial}}, {{#name}} … of this data carrier, on top of the world values (0.8.0). */
export function werteVon(page) {
  return {
    ...weltwerte(),
    ...traegerWerte({ art: page.system.art, name: page.name, id: page.id, seriennummer: page.system.seriennummer })
  };
}

/** The page in short, for the access cards that work on it (0.6.2, networks 0.9.0). */
const kartenZiel = page => ({ uuid: page.uuid, art: page.system.art, netz: page.system.netz });

/**
 * What this reader gets from the result set for everyone and from the attempt that counts for them
 * (their own, or a shared one).
 */
function mitErgebnis(l, page, { gruppe, gruppenTotal, versuch, ids }) {
  const { difficulty } = wurfVon(page);
  l.stufe = wirksameStufe({ gruppe, versuch }, ids);
  l.total = wirksamerTotal({ gruppe: gruppenTotal ?? (istErfolg(gruppe) ? difficulty : null), versuch }, ids);
  // Translate (0.7.0): the attempt that counts for this reader, with the translator's current level.
  l.uebersetzung = grundstufeVon(page) && versuch && (versuch.geteilt || ids.eigener) && Number.isFinite(versuch.total)
    ? { cordex: cordexVon(game.actors?.get(versuch.actorId) ?? null), total: versuch.total }
    : null;
  return l;
}

/**
 * What a result would do, before anyone enters it (GM): how many passages it opens – for one character,
 * or without one for everyone by the result alone –, whether a passage would be lost, whether there is a hint.
 * @returns {Promise<((wurf: {stufe: string|null, total?: number|null, actor?: Actor|null}) =>
 *   {lesbar: number, gesamt: number, verliert: boolean, hinweis: boolean})|null>}
 *   null: this browser can't read the page (Secret Mode without the key)
 */
export async function vorhersage(page) {
  let daten;
  try {
    daten = await oeffne(page);
  } catch {
    return null;
  }
  const zustand = zustandVon(page);
  const { difficulty } = wurfVon(page);
  const marken = luecken(daten.text);
  return ({ stufe, total = null, actor = null }) => {
    const ergebnis = actor
      ? { gruppe: stufeVon(page), gruppenTotal: gruppenTotalVon(page), versuch: { stufe, total, actorId: actor.id, geteilt: true } }
      : { gruppe: stufe, gruppenTotal: total, versuch: versuchVon(page) };
    const l = mitErgebnis(mitKartenFuer(leserFuerActor(actor), kartenZiel(page)), page, { ...ergebnis, ids: { eigener: false } });
    const { lesbar, gesamt } = baueSicht(daten.text, l, {}, { ...zustand, difficulty, grundstufe: grundstufeVon(page) });
    return {
      lesbar, gesamt,
      verliert: zerfallStelle(marken, stufe, zustand.zerfallen, () => 0, { total, difficulty }) !== null,
      hinweis: Boolean(daten.hinweis?.trim())
    };
  };
}

/**
 * Die Seite so, wie dieser Benutzer sie sieht – samt Hinweis nach Failure with Hope.
 * @param {JournalEntryPage} page
 * @param {User} user
 * @param {{archiv?: boolean, leser?: object, actorId?: string|null}} [optionen]
 *        leser: fertiger Leser statt aus dem Benutzer · actorId: Charakter, den der Client vorschlägt
 */
export async function sichtFuer(page, user, { archiv = false, leser = null, actorId = null } = {}) {
  const daten = await oeffne(page);
  // Access cards are bound to the data carrier they were made for (0.6.2).
  const l = mitKartenFuer(leser ?? leserFuerUser(user, { actorId }), kartenZiel(page));
  const versuch = versuchVon(page);
  const { difficulty } = wurfVon(page);
  const eigener = istEigenerVersuch(versuch, user);
  const grund = grundstufeVon(page);
  if (!l.gm) {
    mitErgebnis(l, page, {
      gruppe: stufeVon(page), gruppenTotal: gruppenTotalVon(page), versuch,
      ids: { userId: user?.id ?? null, actorId: null, eigener }
    });
  }
  const werte = { ...werteVon(page), reader: leserWert(l, { gmText: L("DATENTRAEGER.Werte.ReaderGm"), benutzer: user?.name }) };
  const sicht = baueSicht(daten.text, l, sichtTexte(), { ...zustandVon(page), archiv, difficulty, grundstufe: grund, werte });
  // Header lines (0.9.0): modules only, built per reader like the text (values, #reader included).
  sicht.kopf = page.system.art === "modul" && page.system.kopfAn !== false ? kopfZeilen(page.system.kopf, werte, { gm: Boolean(l.gm) }) : [];
  sicht.hinweis = !l.gm && versuch?.stufe === "Failure with Hope" && (versuch.geteilt || eigener) && daten.hinweis
    ? daten.hinweis
    : null;
  return sicht;
}
