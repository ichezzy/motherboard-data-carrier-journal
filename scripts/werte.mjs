/**
 * Values (0.8.0): placeholders the device fills in itself. The text says `{{#serial}}`, the screen
 * shows `C-0062` – in every module its own number, so one text (a CTC manual, say) fits many modules.
 *
 *   {{#serial}}  serial number – CTC Modules only: the GM's own, or one worked out from the page
 *   {{#name}}    the page's name
 *   {{#reader}}  the reading character's name (0.9.0) – the player's name without a character
 *
 * The markers are replaced before the gaps are read, so a value works inside a gap too. Pure – no
 * Foundry, testable in Node.
 */
import { WERT_MARKEN, escapeHtml } from "./syntax.mjs";
import { fnv1a } from "./cordex.mjs";

/** Values every data carrier knows by itself (world values come on top later). */
export const EINGEBAUTE_WERTE = ["serial", "name", "reader"];

/**
 * {{#reader}} (0.9.0): who reads – the character's name, else the player's. The GM sees a placeholder.
 * @param {{gm?: boolean, name?: string|null}} leser
 * @param {{gmText?: string, benutzer?: string|null}} [optionen]  benutzer = the player's name
 */
export function leserWert(leser, { gmText = "", benutzer = "" } = {}) {
  if (leser?.gm) return gmText;
  return String(leser?.name || benutzer || "");
}

/** Serial number from the page's id: `C-` and four digits, the same every time. */
export function automatischeSeriennummer(id) {
  return `C-${String(fnv1a(String(id ?? "")) % 10000).padStart(4, "0")}`;
}

/** A serial number for comparing: no spaces around it, upper case. */
const serialSchluessel = s => String(s ?? "").trim().toUpperCase();

/**
 * Every serial number the given modules show: the GM's own, else the one from the page's id.
 * @param {Iterable<{art: string, id?: string, seriennummer?: string}>} traeger
 * @returns {Set<string>}  upper case
 */
export function belegteSeriennummern(traeger) {
  const belegt = new Set();
  for (const t of traeger) {
    if (t?.art !== "modul") continue;
    belegt.add(serialSchluessel(traegerWerte(t).serial));
  }
  return belegt;
}

/**
 * A random serial number (`C-` and four digits) that is not taken yet.
 * @param {Set<string>} belegt        taken numbers, upper case (belegteSeriennummern)
 * @param {() => number} [zufall]     0 ≤ n < 1, Math.random by default
 * @returns {string|null}             null only when all 10,000 are taken
 */
export function zufaelligeSeriennummer(belegt = new Set(), zufall = Math.random) {
  const nummer = n => `C-${String(n).padStart(4, "0")}`;
  const start = Math.floor(zufall() * 10000) % 10000;
  // From a random start onward to the first free number: always ends, even when nearly all are taken.
  for (let i = 0; i < 10000; i++) {
    const kandidat = nummer((start + i) % 10000);
    if (!belegt.has(kandidat)) return kandidat;
  }
  return null;
}

/**
 * The values of one data carrier.
 * @param {{art: string, name?: string, id?: string, seriennummer?: string}} traeger
 * @returns {Record<string, string>}
 */
export function traegerWerte({ art, name = "", id = "", seriennummer = "" }) {
  const werte = { name: String(name ?? "") };
  if (art === "modul") werte.serial = String(seriennummer ?? "").trim() || automatischeSeriennummer(id);
  return werte;
}

/** A value as HTML text: escaped, and braces and `>` as entities so it never forms a marker or `>>`. */
function alsHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&#62;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/\{/g, "&#123;")
    .replace(/\}/g, "&#125;");
}

/**
 * Put the values into the text. Known: `<span class="dt-wert">value</span>` (the GM also gets the
 * name as a tooltip). Unknown: nothing for players; for the GM the name, marked as missing.
 * @param {string} html
 * @param {Record<string, string>} werte   names in lower case
 * @param {{gm?: boolean}} [optionen]
 */
export function setzeWerte(html, werte = {}, { gm = false } = {}) {
  return String(html ?? "").replace(WERT_MARKEN, (roh, name) => {
    const n = name.toLowerCase();
    const tip = gm ? ` data-tooltip="#${alsHtml(n)}"` : "";
    if (Object.hasOwn(werte, n)) return `<span class="dt-wert" data-wert="${alsHtml(n)}"${tip}>${alsHtml(werte[n])}</span>`;
    return gm ? `<span class="dt-wert dt-wert-fehlt" data-wert="${alsHtml(n)}"${tip}>#${alsHtml(n)}</span>` : "";
  });
}

/** Every value name the text uses, in order of first use. */
export function benutzteWerte(html) {
  return [...new Set([...String(html ?? "").matchAll(WERT_MARKEN)].map(m => m[1].toLowerCase()))];
}

/**
 * The checklist for values: what each one shows, or why it shows nothing.
 * @returns {{name: string, wert: string|null, warnung: "nurModul"|"unbekannt"|null}[]}
 */
export function pruefeWerte(html, werte, seitenArt) {
  return benutzteWerte(html).map(name => {
    if (Object.hasOwn(werte, name)) return { name, wert: werte[name], warnung: null };
    if (name === "serial" && seitenArt !== "modul") return { name, wert: null, warnung: "nurModul" };
    return { name, wert: null, warnung: "unbekannt" };
  });
}

/* -------------------------------------------- */
/*  World values (0.8.0, step 2)                */
/* -------------------------------------------- */

const NAME = /^[\p{L}\p{N}_-]+$/u;

/** A name as typed in the Values window: without the `#`, trimmed, lower case. */
export function weltwertName(roh) {
  return String(roh ?? "").trim().replace(/^#\s*/, "").toLowerCase();
}

/**
 * Check the rows of the Values window. Rows without name and value are dropped.
 * @param {{name: string, wert: string}[]} zeilen
 * @returns {{name: string, wert: string, fehler: "leer"|"zeichen"|"eingebaut"|"doppelt"|null}[]}
 */
export function pruefeWeltwerte(zeilen) {
  const gesehen = new Set();
  return (zeilen ?? [])
    .map(z => ({ name: weltwertName(z?.name), wert: String(z?.wert ?? "").trim() }))
    .filter(z => z.name || z.wert)
    .map(z => {
      let fehler = null;
      if (!z.name) fehler = "leer";
      else if (!NAME.test(z.name)) fehler = "zeichen";
      else if (EINGEBAUTE_WERTE.includes(z.name)) fehler = "eingebaut";
      else if (gesehen.has(z.name)) fehler = "doppelt";
      gesehen.add(z.name);
      return { ...z, fehler };
    });
}

/** The world values as { name: value } – only rows without a mistake. */
export function weltwerteObjekt(zeilen) {
  const werte = {};
  for (const z of pruefeWeltwerte(zeilen)) if (!z.fehler) werte[z.name] = z.wert;
  return werte;
}

/* -------------------------------------------- */
/*  Insert Value (0.8.0, step 3)                */
/* -------------------------------------------- */

/**
 * The values the "Insert Value" dialog offers: the carrier's own first (serial, name), then the
 * world values in the GM's order.
 * @param {Record<string, string>} traeger  traegerWerte()
 * @param {Record<string, string>} welt     weltwerteObjekt()
 * @returns {{name: string, wert: string, eingebaut: boolean}[]}
 */
export function einfuegbareWerte(traeger, welt) {
  const eigene = EINGEBAUTE_WERTE.filter(n => Object.hasOwn(traeger, n)).map(n => ({ name: n, wert: traeger[n], eingebaut: true }));
  const andere = Object.entries(welt).filter(([n]) => !EINGEBAUTE_WERTE.includes(n)).map(([name, wert]) => ({ name, wert, eingebaut: false }));
  return [...eigene, ...andere];
}

/* -------------------------------------------- */
/*  Header lines (0.9.0)                        */
/* -------------------------------------------- */

/** The header a module shows when the GM wrote none (the same in every language – it is the device's own). */
export const STANDARD_KOPF = "Serial Number: {{#serial}}\nCyware: Cyware {{#cyware}}";

/**
 * The lines at the top of a module's screen: the GM's own text (one line each, values allowed) or the
 * default. Plain text – the GM's HTML is escaped, only values become markup.
 * @param {string} roh                  system.kopf
 * @param {Record<string, string>} werte
 * @param {{gm?: boolean}} [optionen]
 * @returns {string[]}  HTML per line
 */
export function kopfZeilen(roh, werte, { gm = false } = {}) {
  const text = String(roh ?? "").trim() ? String(roh) : STANDARD_KOPF;
  return text.split(/\r?\n/).map(z => z.trim()).filter(Boolean).map(z => setzeWerte(escapeHtml(z), werte, { gm }));
}

/** The marker for a value, as it goes into the text. */
export function wertMarke(name) {
  return `{{#${name}}}`;
}
