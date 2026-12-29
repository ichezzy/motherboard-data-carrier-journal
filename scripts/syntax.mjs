/**
 * Die Markierungs-Syntax – ohne Foundry, damit sie in Node testbar ist
 * und später auch ein Obsidian-Plugin sie nutzen kann.
 *
 *   {{Art: Text}}
 *   {{Art | Leser, Leser: Text}}
 *   {{Art | Leser: Text >> Ersatz}}
 *   {{abgerissen}}  {{abgerissen | Leser}}
 *   {{#serial}}  – a value the device fills in (0.8.0, werte.mjs); not a gap, also inside one
 *
 * Leser: `Clank` = Ancestry · `@Erinys` = Charakter · `Success with Hope` = Lesestufe (Phase 2)
 *        · `DC 18` · `Level 2` = access card (0.6.2) · `Cordex 2` = Cordex level (0.7.0).
 */
import { KATEGORIEN, ALTE_WOERTER, MIT_ERSATZ, STUFEN, OHNE_TEXT, lueckenWort } from "./konstanten.mjs";

/**
 * @typedef {{art: "ancestry", name: string} | {art: "charakter", name: string} | {art: "stufe", wert: string}
 *   | {art: "dc", wert: number} | {art: "zugang", level: number} | {art: "cordex", level: number}} LeserRegel
 *
 * @typedef {object} Luecke
 * @property {"luecke"} typ
 * @property {number} nr            Laufende Nummer in der Seite (ab 0)
 * @property {string|null} art      Erkannte Lücke, z. B. "unübersetzt"; null = unbekannt
 * @property {string} artRoh        Wie die Art im Text steht
 * @property {LeserRegel[]} leser
 * @property {string} inhalt        HTML des markierten Texts
 * @property {string|null} ersatz   HTML hinter `>>`, falls die Lücke Ersatz kennt
 * @property {string} roh           Die ganze Markierung, wie sie im Text steht
 * @property {boolean} ueberBlock   Geht über eine Absatzgrenze
 * @property {boolean} gueltig
 *
 * @typedef {{typ: "text", html: string}} TextStueck
 * @typedef {{typ: "wert", name: string, roh: string}} WertStueck   Value marker (0.8.0)
 */

/** Für Vergleiche: klein, Umlaute als ae/oe/ue, ß als ss, Leerraum vereinheitlicht. */
export function falte(s) {
  return String(s ?? "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .replace(/\s+/g, " ")
    .trim();
}

// The five categories plus every older word (German, pre-0.6.0 English) that maps onto them.
const LUECKE_NACH_FALTE = new Map([
  ...KATEGORIEN.map(k => [falte(k), k]),
  ...Object.entries(ALTE_WOERTER).map(([wort, kategorie]) => [falte(wort), kategorie])
]);
const STUFE_NACH_FALTE = new Map(STUFEN.map(s => [falte(s), s]));

/** "Redacted", "geschwärzt" or "static" → "redacted"; unknown → null. */
export function erkenneLuecke(wort) {
  return LUECKE_NACH_FALTE.get(falte(wort)) ?? null;
}

/** HTML-Tags entfernen und die üblichen Entities auflösen. */
export function htmlZuText(html) {
  return String(html ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

export function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const BLOCK_TAG = /<\/?(p|h[1-6]|li|ul|ol|div|blockquote|table|thead|tbody|tr|td|th|section|aside|article|pre|hr|figure|details|summary)\b/i;

/** Position von `nadel` in `s`, aber nicht innerhalb eines HTML-Tags. */
function findeAusserhalbTags(s, nadel) {
  let inTag = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inTag) {
      if (c === ">") inTag = false;
      continue;
    }
    if (c === "<") { inTag = true; continue; }
    if (s.startsWith(nadel, i)) return i;
  }
  return -1;
}

// Value marker (0.8.0): `{{#serial}}`, `{{# Cyware }}` – a name of letters, digits, - and _.
const WERT_MARKE = /\{\{\s*#\s*([\p{L}\p{N}_-]+)\s*\}\}/uy;
export const WERT_MARKEN = /\{\{\s*#\s*([\p{L}\p{N}_-]+)\s*\}\}/gu;

/** The value marker that starts at position i, or null. Names are compared in lower case. */
export function wertMarkeAn(s, i) {
  WERT_MARKE.lastIndex = i;
  const m = WERT_MARKE.exec(s);
  return m ? { name: m[1].toLowerCase(), roh: m[0], laenge: m[0].length } : null;
}

/**
 * Ende einer Markierung finden: das erste `}}`, das nicht zu einem inneren `{…}` gehört
 * (z. B. `@UUID[…]{Halle}` im markierten Text). Ein neues `{{` davor macht die Markierung ungültig –
 * except a value marker, which may sit inside a gap (0.8.0).
 */
function findeEnde(s, ab) {
  let tiefe = 0;
  for (let i = ab; i < s.length; i++) {
    const c = s[i];
    if (c === "{") {
      if (tiefe === 0 && s[i + 1] === "{") {
        const wert = wertMarkeAn(s, i);
        if (!wert) return -1;
        i += wert.laenge - 1;
        continue;
      }
      tiefe++;
    } else if (c === "}") {
      if (tiefe > 0) tiefe--;
      else if (s[i + 1] === "}") return i;
    }
  }
  return -1;
}

/** Führenden und abschließenden Leerraum (auch &nbsp;) entfernen. */
function trimHtml(html) {
  return html.replace(/^(?:\s|&nbsp;|&#160;)+/, "").replace(/(?:\s|&nbsp;|&#160;)+$/, "");
}

/** Die Leser-Liste hinter `|` lesen. */
export function leseLeser(text) {
  return String(text ?? "")
    .split(",")
    .map(t => t.trim())
    .filter(Boolean)
    .map(t => {
      if (t.startsWith("@")) return { art: "charakter", name: t.slice(1).trim() };
      const dc = /^dc\s*(\d{1,2})$/i.exec(t);
      if (dc) return { art: "dc", wert: Number(dc[1]) };
      // Access card: "Level 2" = a card of this data carrier with level 2 or more (0.6.2).
      // An issuer in front ("CTC Level 2", up to 0.6.1) is still understood and ignored.
      // Cordex level of an untranslated passage (0.7.0) – checked before "Level n".
      const cordex = /^cordex\s*([1-3])$/i.exec(t);
      if (cordex) return { art: "cordex", level: Number(cordex[1]) };
      const karte = /^(?:(.+?)\s+)?level\s*([1-3])$/i.exec(t);
      if (karte) return { art: "zugang", level: Number(karte[2]) };
      const stufe = STUFE_NACH_FALTE.get(falte(t));
      if (stufe) return { art: "stufe", wert: stufe };
      return { art: "ancestry", name: t };
    })
    .filter(r => r.art === "stufe" || r.art === "dc" || r.art === "zugang" || r.art === "cordex" || r.name);
}

/** Inneres einer Markierung (zwischen `{{` und `}}`) lesen. */
function leseMarkierung(innen, roh, nr) {
  const doppelpunkt = findeAusserhalbTags(innen, ":");
  const kopf = htmlZuText(doppelpunkt < 0 ? innen : innen.slice(0, doppelpunkt));
  let inhalt = doppelpunkt < 0 ? "" : innen.slice(doppelpunkt + 1);

  const strich = kopf.indexOf("|");
  const artRoh = (strich < 0 ? kopf : kopf.slice(0, strich)).trim();
  const art = erkenneLuecke(artRoh);
  const leser = strich < 0 ? [] : leseLeser(kopf.slice(strich + 1));

  let ersatz = null;
  if (art && MIT_ERSATZ.has(art)) {
    let pfeil = findeAusserhalbTags(inhalt, "&gt;&gt;");
    let laenge = 8;
    if (pfeil < 0) { pfeil = findeAusserhalbTags(inhalt, ">>"); laenge = 2; }
    if (pfeil >= 0) {
      ersatz = trimHtml(inhalt.slice(pfeil + laenge)) || null;
      inhalt = inhalt.slice(0, pfeil);
    }
  }

  return {
    typ: "luecke",
    nr,
    art,
    artRoh,
    leser,
    inhalt: trimHtml(inhalt),
    ersatz,
    roh,
    ueberBlock: BLOCK_TAG.test(innen),
    gueltig: Boolean(art)
  };
}

/**
 * Den Rohtext (HTML aus dem Editor) in Text- und Lücken-Stücke zerlegen.
 * Eine Markierung mit unbekannter Art bleibt eine (ungültige) Lücke: Spieler sehen dort nichts.
 * Value markers become pieces of their own and don't count as gaps (0.8.0).
 * @param {string} html
 * @returns {Array<TextStueck|Luecke|WertStueck>}
 */
export function zerlege(html) {
  const quelle = String(html ?? "");
  const stuecke = [];
  let pos = 0;
  let textStart = 0;
  let nr = 0;
  while (pos < quelle.length) {
    const start = quelle.indexOf("{{", pos);
    if (start < 0) break;
    const wert = wertMarkeAn(quelle, start);
    if (wert) {
      if (start > textStart) stuecke.push({ typ: "text", html: quelle.slice(textStart, start) });
      stuecke.push({ typ: "wert", name: wert.name, roh: wert.roh });
      textStart = pos = start + wert.laenge;
      continue;
    }
    const ende = findeEnde(quelle, start + 2);
    if (ende < 0) { pos = start + 2; continue; }
    if (start > textStart) stuecke.push({ typ: "text", html: quelle.slice(textStart, start) });
    stuecke.push(leseMarkierung(quelle.slice(start + 2, ende), quelle.slice(start, ende + 2), nr++));
    textStart = pos = ende + 2;
  }
  if (textStart < quelle.length) stuecke.push({ typ: "text", html: quelle.slice(textStart) });
  return stuecke;
}

/** Nur die Lücken einer Seite. */
export function luecken(html) {
  return zerlege(html).filter(s => s.typ === "luecke");
}

/**
 * Where the markers stand in one paragraph of the editor (plain text, not HTML) – for colouring them
 * while the GM writes. from–to is the whole marker, textFrom–textTo the passage it hides.
 * @param {string} text
 * @returns {{kind: "gap"|"value", art: string|null, text: string, from: number, to: number, textFrom: number, textTo: number}[]}
 */
export function markerSpans(text) {
  const spans = [];
  let pos = 0;
  for (const s of zerlege(text)) {
    const from = pos;
    pos += s.typ === "text" ? s.html.length : s.roh.length;
    if (s.typ === "text") continue;
    if (s.typ === "wert") {
      spans.push({ kind: "value", art: null, text: s.roh, from, to: pos, textFrom: from, textTo: pos });
      continue;
    }
    const colon = s.roh.indexOf(":");
    const arrow = s.art && MIT_ERSATZ.has(s.art) && colon >= 0 ? s.roh.indexOf(">>", colon) : -1;
    let textFrom = colon < 0 ? pos - 2 : from + colon + 1;
    let textTo = arrow < 0 ? pos - 2 : from + arrow;
    while (textFrom < textTo && /\s/.test(text[textFrom])) textFrom++;
    while (textTo > textFrom && /\s/.test(text[textTo - 1])) textTo--;
    spans.push({ kind: "gap", art: s.art, text: s.roh, from, to: pos, textFrom, textTo });
  }
  return spans;
}

/** The highest access card level a passage in this text asks for – 0 if none does (0.6.2). */
export function hoechstesLevel(html) {
  return Math.max(0, ...luecken(html ?? "").flatMap(l => l.leser.filter(r => r.art === "zugang").map(r => r.level)));
}

/**
 * Text, der vor und hinter die Auswahl kommt (für den Markier-Knopf).
 * @param {{art: string, ancestries?: string[], charaktere?: string[], stufen?: string[], ersatz?: string,
 *          dc?: number|null, zugang?: {level: number}|null, cordex?: number|null}} daten
 * @returns {{vor: string, nach: string, ohneText: string}}
 */
export function markierungsRahmen({ art, ancestries = [], charaktere = [], stufen = [], ersatz = "", dc = null, zugang = null, cordex = null }) {
  const karte = [1, 2, 3].includes(zugang?.level) ? [`Level ${zugang.level}`] : [];
  const leser = [
    ...([1, 2, 3].includes(cordex) ? [`Cordex ${cordex}`] : []),
    ...(Number.isInteger(dc) && dc > 0 ? [`DC ${dc}`] : []),
    ...karte,
    ...ancestries.map(a => a.trim()).filter(Boolean),
    ...charaktere.map(c => c.trim()).filter(Boolean).map(c => `@${c}`),
    ...stufen
  ];
  const kopf = lueckenWort(art) + (leser.length ? ` | ${leser.join(", ")}` : "");
  const e = MIT_ERSATZ.has(art) && ersatz?.trim() ? ` >> ${ersatz.trim()}` : "";
  return {
    vor: `{{${kopf}: `,
    nach: `${e}}}`,
    ohneText: OHNE_TEXT.has(art) ? `{{${kopf}}}` : `{{${kopf}:${e}}}`
  };
}
