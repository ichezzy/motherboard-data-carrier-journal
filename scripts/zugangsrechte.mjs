/**
 * Access rights of a card (0.9.0): one card, several data carriers – like a keyring.
 * The register (world setting "zugangskarten", GM-only) keeps per card id:
 *
 *   { rechte: [{ seite: "<page uuid>", level: 1–3 }, …] }
 *
 * Cards from 0.6.2–0.8 have the old form { level, seite }; they count as a card with one right.
 * Pure – no Foundry, testable in Node.
 */

export const KARTEN_LEVEL = [1, 2, 3];

const gueltig = r => Boolean(r?.seite) && KARTEN_LEVEL.includes(r.level);

/**
 * The rights of one register entry, in order (old form included). Broken rows are left out.
 * @param {object|null|undefined} eintrag
 * @returns {{seite: string, level: number}[]}
 */
export function kartenRechte(eintrag) {
  const roh = Array.isArray(eintrag?.rechte) ? eintrag.rechte : eintrag?.seite ? [{ seite: eintrag.seite, level: eintrag.level }] : [];
  return roh.filter(gueltig).map(r => ({ seite: r.seite, level: r.level }));
}

/**
 * The entry with one more right – or, if the card already opens this data carrier, with the new level
 * in the same place. Other fields of the entry stay; the old form becomes the list.
 * @param {object|null|undefined} eintrag
 * @param {{seite: string, level: number}} recht
 */
export function mitRecht(eintrag, recht) {
  if (!gueltig(recht)) throw new Error(`Invalid access right: ${JSON.stringify(recht)}`);
  const { level: _level, seite: _seite, ...rest } = eintrag ?? {};
  const rechte = kartenRechte(eintrag);
  const stelle = rechte.findIndex(r => r.seite === recht.seite);
  if (stelle >= 0) rechte[stelle] = { seite: recht.seite, level: recht.level };
  else rechte.push({ seite: recht.seite, level: recht.level });
  return { ...rest, rechte };
}

/**
 * Everything a character's cards open: one row per right of every card it carries.
 * @param {Record<string, object>} register   the world setting
 * @param {Iterable<string>} kennungen         card ids from the character's items
 * @returns {{level: number, seite: string}[]}
 */
export function rechteVonKarten(register, kennungen) {
  const rechte = [];
  for (const kennung of kennungen) {
    if (!kennung || !Object.hasOwn(register ?? {}, kennung)) continue;
    for (const r of kartenRechte(register[kennung])) rechte.push({ level: r.level, seite: r.seite });
  }
  return rechte;
}
