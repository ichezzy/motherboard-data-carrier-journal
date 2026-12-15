/**
 * Access rights of a card (0.9.0): one card, several data carriers – like a keyring – and cards for a
 * whole network or for every CTC Module (master cards). The register (world setting "zugangskarten",
 * GM-only) keeps per card id:
 *
 *   { rechte: [ { seite: "<page uuid>", level },        this data carrier
 *               { netz: "Cyware Technologies", level }, every CTC Module of that network
 *               { alle: true, level } ] }               every CTC Module
 *
 * Cards from 0.6.2–0.8 have the old form { level, seite }; they count as a card with one right.
 * A blocked card (`gesperrt: true`, 0.9.0) keeps its rights but opens nothing.
 * Pure – no Foundry, testable in Node.
 */

export const KARTEN_LEVEL = [1, 2, 3];

/** A network name for comparing: trimmed, single spaces, lower case ("cyware technologies"). */
export function netzName(netz) {
  return String(netz ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

/** What a right is for: "alle", "netz", "seite" – or null. */
function artVon(r) {
  if (r?.alle === true) return "alle";
  if (netzName(r?.netz)) return "netz";
  if (r?.seite) return "seite";
  return null;
}

/** A clean copy of a right – or null if it is broken. */
function sauber(r) {
  if (!KARTEN_LEVEL.includes(r?.level)) return null;
  switch (artVon(r)) {
    case "alle": return { alle: true, level: r.level };
    case "netz": return { netz: String(r.netz).trim().replace(/\s+/g, " "), level: r.level };
    case "seite": return { seite: r.seite, level: r.level };
    default: return null;
  }
}

/** Two rights are "the same" when they open the same thing (the level aside). */
export function rechtSchluessel(r) {
  const art = artVon(r);
  if (art === "alle") return "alle";
  if (art === "netz") return `netz:${netzName(r.netz)}`;
  return art === "seite" ? `seite:${r.seite}` : null;
}

/**
 * The rights of one register entry, in order (old form included). Broken rows are left out.
 * @param {object|null|undefined} eintrag
 * @returns {({seite: string}|{netz: string}|{alle: true}) & {level: number}}[]}
 */
export function kartenRechte(eintrag) {
  const roh = Array.isArray(eintrag?.rechte) ? eintrag.rechte : eintrag?.seite ? [{ seite: eintrag.seite, level: eintrag.level }] : [];
  return roh.map(sauber).filter(Boolean);
}

/**
 * The entry with one more right – or, if the card already opens the same thing, with the new level
 * in the same place. Other fields of the entry stay; the old form becomes the list.
 * @param {object|null|undefined} eintrag
 * @param {object} recht
 */
export function mitRecht(eintrag, recht) {
  const neu = sauber(recht);
  if (!neu) throw new Error(`Invalid access right: ${JSON.stringify(recht)}`);
  const { level: _level, seite: _seite, ...rest } = eintrag ?? {};
  const rechte = kartenRechte(eintrag);
  const stelle = rechte.findIndex(r => rechtSchluessel(r) === rechtSchluessel(neu));
  if (stelle >= 0) rechte[stelle] = neu;
  else rechte.push(neu);
  return { ...rest, rechte };
}

/**
 * The entry without the right that opens this (key from rechtSchluessel) – the other rights and
 * fields stay; the old form becomes the list.
 * @param {object|null|undefined} eintrag
 * @param {string} schluessel
 */
export function ohneRecht(eintrag, schluessel) {
  const { level: _level, seite: _seite, ...rest } = eintrag ?? {};
  return { ...rest, rechte: kartenRechte(eintrag).filter(r => rechtSchluessel(r) !== schluessel) };
}

/** Is the card blocked (0.9.0)? A blocked card opens nothing until the GM unblocks it. */
export function istGesperrt(eintrag) {
  return eintrag?.gesperrt === true;
}

/**
 * The entry blocked or unblocked; its rights stay as they are (the old form becomes the list).
 * @param {object|null|undefined} eintrag
 * @param {boolean} gesperrt
 */
export function mitSperre(eintrag, gesperrt) {
  const { level: _level, seite: _seite, gesperrt: _gesperrt, ...rest } = eintrag ?? {};
  const neu = { ...rest, rechte: kartenRechte(eintrag) };
  if (gesperrt) neu.gesperrt = true;
  return neu;
}

/**
 * Everything a character's cards open: one row per right of every card it carries.
 * Blocked cards open nothing.
 * @param {Record<string, object>} register   the world setting
 * @param {Iterable<string>} kennungen         card ids from the character's items
 */
export function rechteVonKarten(register, kennungen) {
  const rechte = [];
  for (const kennung of kennungen) {
    if (!kennung || !Object.hasOwn(register ?? {}, kennung) || istGesperrt(register[kennung])) continue;
    rechte.push(...kartenRechte(register[kennung]));
  }
  return rechte;
}

/**
 * Does this right work on this data carrier? Its own page always; a network or master right only
 * on CTC Modules – of that network, or all of them.
 * @param {object} recht
 * @param {{uuid: string, art?: string, netz?: string}} seite
 */
export function oeffnetSeite(recht, seite) {
  switch (artVon(recht)) {
    case "seite": return recht.seite === seite?.uuid;
    case "alle": return seite?.art === "modul";
    case "netz": return seite?.art === "modul" && netzName(seite.netz) !== "" && netzName(seite.netz) === netzName(recht.netz);
    default: return false;
  }
}
