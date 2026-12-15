/**
 * Wer sieht was. Ohne Foundry – dieselbe Funktion läuft in Phase 1 im Browser des Spielers
 * und in Phase 3 beim GM, der dann nur das Ergebnis über den Socket schickt.
 */
import { zerlege, htmlZuText, escapeHtml, falte } from "./syntax.mjs";
import { cordexHtml, cordexPlatzhalter, fnv1a, zufall } from "./cordex.mjs";
import { STUFEN, STANDARD_ERSATZ, OHNE_LESER, OHNE_TEXT, STANDARD_ANCESTRY, CORDEX_GRUND, CORDEX_AUFSCHLAG, lueckenWort } from "./konstanten.mjs";
import { dcVon } from "./wurf.mjs";
import { setzeWerte } from "./werte.mjs";
import { oeffnetSeite } from "./zugangsrechte.mjs";

/**
 * @typedef {object} Leser
 * @property {boolean} gm                 Sieht alles, mit Hervorhebung
 * @property {Set<string>} ancestries     Gefaltete Ancestry-Namen, z. B. "clank"
 * @property {Set<string>} namen          Gefaltete Charakternamen (voll und Vorname)
 * @property {string|null} stufe          Gezeigtes Duality-Ergebnis (Phase 2)
 * @property {number|null} [total]        Gesamtwert des Entschlüsseln-Wurfs, der für ihn gilt (0.5.0)
 * @property {{level: number, seite: string}[]} [zugang]  Access cards of this data carrier in the inventory (0.6.2)
 * @property {number} [cordex]           Own Cordex level 0–3 (0.7.0)
 * @property {{cordex: number, total: number}|null} [uebersetzung]
 *           The Translate attempt that counts for this reader – their own or a shared one – with the
 *           translator's Cordex level (0.7.0)
 */

/**
 * The reader with only the access rights that work on this page: its own (cards are bound since 0.6.2),
 * and on CTC Modules those for its network or for every module (0.9.0).
 * @param {string|{uuid: string, art?: string, netz?: string}} seite  page uuid, or the page in short
 */
export function mitKartenFuer(leser, seite) {
  if (!leser.zugang) return leser;
  const ziel = typeof seite === "string" ? { uuid: seite } : seite;
  return { ...leser, zugang: leser.zugang.filter(k => oeffnetSeite(k, ziel)) };
}

/** Ein Leser ohne Charakter: liest keine Lücke. */
export function niemand() {
  return { gm: false, ancestries: new Set(), namen: new Set(), stufe: null, total: null, cordex: 0, uebersetzung: null };
}

export function gmLeser() {
  return { gm: true, ancestries: new Set(), namen: new Set(), stufe: null, total: null, cordex: 3, uebersetzung: null };
}

/* -------------------------------------------- */
/*  Cordex (0.7.0)                              */
/* -------------------------------------------- */

const CLANK = falte(STANDARD_ANCESTRY);

/** A base level 1–3 (anything else: the default). */
export function grundstufe(wert) {
  return [1, 2, 3].includes(wert) ? wert : CORDEX_GRUND;
}

/**
 * The Cordex level an untranslated passage asks for: its own `Cordex n` (the lowest, if several);
 * an old `Clank` rule counts as Cordex 1; without either one level above the disc's base level.
 */
export function cordexStufe(luecke, grund = CORDEX_GRUND) {
  const eigene = (luecke.leser ?? []).filter(r => r.art === "cordex").map(r => r.level);
  if (eigene.length) return Math.min(...eigene);
  if ((luecke.leser ?? []).some(r => r.art === "ancestry" && falte(r.name) === CLANK)) return 1;
  return Math.min(3, grundstufe(grund) + 1);
}

/**
 * Does Cordex open text of this level for the reader? Their own level, or the Translate attempt
 * that counts for them: up to the translator's level directly, one level above it if the
 * total reaches the DC. Cordex 0 never translates.
 */
export function cordexOeffnet(stufe, leser, dc = null) {
  if (leser.gm) return true;
  if ((leser.cordex ?? 0) >= stufe) return true;
  const u = leser.uebersetzung;
  if (!u || !(u.cordex >= 1)) return false;
  if (u.cordex >= stufe) return true;
  return u.cordex + 1 === stufe && dc !== null && Number.isFinite(u.total) && u.total >= dc;
}

/** Can the reader read the disc's unmarked text? (No base level = not an Anthanen Disc.) */
export function grundLesbar(leser, grund, difficulty = null) {
  if (!grund) return true;
  return cordexOeffnet(grund, leser, Number.isFinite(difficulty) ? difficulty + CORDEX_AUFSCHLAG : null);
}

/** Enricher syntax turns into its label (links) or disappears (inline rolls) before it becomes Cordex. */
function ohneEnricher(text) {
  return text.replace(/@\w+\[[^\]]*\](?:\{([^}]*)\})?/g, (_, label) => label ?? "").replace(/\[\[[^\]]*\]\]/g, "");
}

/** HTML in Cordex: tags stay, every word becomes a Cordex glyph (archiv: placeholders, see cordex.mjs). */
export function cordexImHtml(html, label = "Cordex", archiv = false) {
  return String(html ?? "")
    .split(/(<[^>]*>)/)
    .map((teil, i) => {
      if (i % 2 || !teil) return teil;
      const text = ohneEnricher(htmlZuText(teil));
      if (!text.trim()) return escapeHtml(text);
      const zeichen = archiv ? cordexPlatzhalter(text, label) : cordexHtml(text, label);
      return `<span class="dt-cordex dt-cordex-grund">${zeichen}</span>`;
    })
    .join("");
}

/**
 * Darf dieser Leser die Lücke im Klartext sehen? Eine passende Regel reicht.
 * @param {number|null} [difficulty]  Difficulty der Seite – Standard-DC für locked, redacted, overwritten
 * @param {number} [grund]            Cordex base level of the disc (untranslated passages, 0.7.0)
 */
export function kannLesen(luecke, leser, difficulty = null, grund = CORDEX_GRUND) {
  if (leser.gm) return true;
  if (!luecke.gueltig || OHNE_LESER.has(luecke.art)) return false;
  if (luecke.art === "untranslated") {
    // Cordex (0.7.0): the level decides; a character rule or a read level still opens it too.
    // A Clank rule only sets the level (Cordex 1) – it no longer opens the passage by itself.
    if (cordexOeffnet(cordexStufe(luecke, grund), leser, dcVon(luecke, difficulty))) return true;
    return luecke.leser.some(regel => {
      if (regel.art === "charakter") return leser.namen.has(falte(regel.name));
      if (regel.art === "stufe") return Boolean(leser.stufe) && STUFEN.indexOf(leser.stufe) >= STUFEN.indexOf(regel.wert);
      if (regel.art === "ancestry") return falte(regel.name) !== CLANK && leser.ancestries.has(falte(regel.name));
      return false;
    });
  }
  const dc = dcVon(luecke, difficulty);
  if (dc !== null && Number.isFinite(leser.total) && leser.total >= dc) return true;
  return luecke.leser.some(regel => {
    switch (regel.art) {
      case "ancestry": return leser.ancestries.has(falte(regel.name));
      case "charakter": return leser.namen.has(falte(regel.name));
      case "stufe": return Boolean(leser.stufe) && STUFEN.indexOf(leser.stufe) >= STUFEN.indexOf(regel.wert);
      case "zugang": return (leser.zugang ?? []).some(k => k.level >= regel.level);
      default: return false;
    }
  });
}

/** Eine Leser-Regel für Menschen lesbar. */
export function beschreibeRegel(regel) {
  if (regel.art === "charakter") return `@${regel.name}`;
  if (regel.art === "stufe") return regel.wert;
  if (regel.art === "dc") return `DC ${regel.wert}`;
  if (regel.art === "zugang") return `Level ${regel.level}`;
  if (regel.art === "cordex") return `Cordex ${regel.level}`;
  return regel.name;
}

const LEERE_ELEMENTE = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

/** Offene Tags am Ende schließen – nötig, wenn „abgerissen“ mitten im Absatz abschneidet. */
export function schliesseTags(html) {
  const offen = [];
  for (const [, zu, name, selbst] of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)\b[^>]*?(\/?)>/g)) {
    const n = name.toLowerCase();
    if (LEERE_ELEMENTE.has(n) || selbst) continue;
    if (zu) {
      const i = offen.lastIndexOf(n);
      if (i >= 0) offen.splice(i);
    } else offen.push(n);
  }
  return html + offen.reverse().map(n => `</${n}>`).join("");
}

/* -------------------------------------------- */
/*  Was Nicht-Leser sehen                       */
/* -------------------------------------------- */

function span(klasse, inhalt, art) {
  return `<span class="dt-luecke dt-${klasse}" data-art="${escapeHtml(art ?? "")}">${inhalt}</span>`;
}

/** Ungefähre Länge, damit Lücken so lang aussehen wie der Text dahinter. */
function laenge(text, min = 3, max = 60) {
  return Math.min(max, Math.max(min, text.trim().length));
}

/** verrauscht: Rauschen statt Buchstaben, Wortgrenzen bleiben. */
function rauschen(text, z) {
  const zeichen = "░▒▓";
  return text.replace(/\S/g, () => zeichen[Math.floor(z() * zeichen.length)]);
}

/** beschädigt: Zeichensalat. Keine Zeichen, die Foundry-Syntax bilden könnten ([ ] { } @). */
function salat(text, z) {
  const zeichen = "#%&$*!?~^/\\|=+<>§¤";
  return text.replace(/\S/g, () => zeichen[Math.floor(z() * zeichen.length)]);
}

/**
 * A lost passage, in the look of the carrier type: Anthanen discs show a dark gap,
 * CTC Modules show character garbage.
 */
function verloren(text, seitenArt, z) {
  return seitenArt === "modul"
    ? span("beschaedigt", escapeHtml(salat(text, z)), "corrupted")
    : span("zerfallen", " ".repeat(laenge(text)), "corrupted");
}

/**
 * What someone who can't read the passage sees. Same function for every type,
 * different look: e.g. redacted = noise on Anthanen discs, black bars on CTC Modules.
 */
function verdeckt(luecke, texte, archiv = false, seitenArt = "anthanen") {
  const text = htmlZuText(luecke.inhalt);
  const z = zufall(fnv1a(luecke.roh));
  const ersatz = luecke.ersatz ?? (STANDARD_ERSATZ[luecke.art] ? escapeHtml(STANDARD_ERSATZ[luecke.art]) : null);
  switch (luecke.art) {
    case "untranslated":
      return span("cordex", archiv ? cordexPlatzhalter(text, texte.cordex) : cordexHtml(text, texte.cordex), luecke.art);
    case "redacted":
      return seitenArt === "modul"
        ? span("geschwaerzt", text.replace(/\S/g, "█"), luecke.art)
        : span("rauschen", rauschen(text, z), luecke.art);
    case "locked":
      return span("gesperrt", `<i class="fa-solid fa-lock" inert></i> ${ersatz}`, luecke.art);
    case "overwritten":
      // Inconspicuous: whoever can't read it doesn't notice that something else stood here.
      return luecke.ersatz ?? "";
    case "corrupted":
      if (!luecke.inhalt) {
        // {{corrupted}} without text: everything after this is lost (baueSicht stops here).
        return span("abgerissen", escapeHtml(texte.abbruch?.[seitenArt] ?? texte.abbruch?.anthanen ?? ""), luecke.art);
      }
      return verloren(text, seitenArt, z);
    default:
      // Unknown gaps (typos) too: rather closed than open.
      return span("zerfallen", " ".repeat(laenge(text)), luecke.art ?? "corrupted");
  }
}

/* -------------------------------------------- */
/*  Was Leser und GM sehen                      */
/* -------------------------------------------- */

function gelesen(luecke, texte) {
  if (luecke.ueberBlock) return luecke.inhalt;
  // An overwritten passage that was restored says so – the readers learn they were fooled.
  const restored = luecke.art === "overwritten";
  const tip = restored ? texte.wiederhergestellt : `${texte.fuerDichLesbar} (${lueckenWort(luecke.art)})`;
  const klasse = restored ? "dt-gelesen dt-wiederhergestellt" : "dt-gelesen";
  return `<span class="${klasse}" data-art="${escapeHtml(luecke.art)}" data-tooltip="${escapeHtml(tip)}">${luecke.inhalt}</span>`;
}

/**
 * Leser-Regeln für Menschen – samt Standard-DC, wenn die Stelle keinen eigenen hat.
 * untranslated (0.7.0): "Cordex 2" and "Cordex 1 + DC 17" (translating from one level below).
 */
export function beschreibeLeser(luecke, difficulty = null, grund = CORDEX_GRUND) {
  if (luecke.art === "untranslated") {
    const stufe = cordexStufe(luecke, grund);
    const dc = dcVon(luecke, difficulty);
    const andere = luecke.leser
      .filter(r => r.art === "charakter" || r.art === "stufe" || (r.art === "ancestry" && falte(r.name) !== CLANK))
      .map(beschreibeRegel);
    return [`Cordex ${stufe}`, ...(stufe >= 2 && dc !== null ? [`Cordex ${stufe - 1} + DC ${dc}`] : []), ...andere];
  }
  const regeln = luecke.leser.map(beschreibeRegel);
  const dc = dcVon(luecke, difficulty);
  if (dc !== null && !luecke.leser.some(r => r.art === "dc")) regeln.unshift(`DC ${dc}`);
  return regeln;
}

function gmAnsicht(luecke, texte, difficulty, grund) {
  const art = luecke.art ?? "unbekannt";
  const regeln = beschreibeLeser(luecke, difficulty, grund);
  const leser = regeln.length ? regeln.join(", ") : texte.niemand;
  const info = luecke.gueltig
    ? `${lueckenWort(art)} · ${texte.lesbar}: ${OHNE_LESER.has(art) ? "–" : leser}`
    : `? “${luecke.artRoh}”`;
  const klassen = ["dt-gm", luecke.gueltig ? "" : "dt-gm-fehler"].filter(Boolean).join(" ");
  const attr = `class="${klassen}" data-art="${escapeHtml(art)}" data-tooltip="${escapeHtml(info)}"`;

  if (OHNE_TEXT.has(art) && !luecke.inhalt) {
    // {{corrupted}} without text: from here on everything is lost for the players.
    return `<span ${attr}><span class="dt-gm-marke">${escapeHtml(`✂ ${texte.abgerissen}`)}</span></span>`;
  }

  let ersatz = luecke.ersatz;
  if (ersatz == null && STANDARD_ERSATZ[art]) ersatz = escapeHtml(STANDARD_ERSATZ[art]);
  const ersatzHtml = ersatz ? `<span class="dt-gm-ersatz">${ersatz}</span>` : "";
  if (luecke.ueberBlock) return `<span ${attr}><span class="dt-gm-marke">⚠</span></span>${luecke.inhalt}${ersatzHtml}`;
  return `<span ${attr}>${luecke.inhalt}${ersatzHtml}</span>`;
}

/* -------------------------------------------- */

const STANDARD_TEXTE = {
  fuerDichLesbar: "Readable for you",
  wiederhergestellt: "Restored – this passage had been overwritten",
  lesbar: "readable",
  niemand: "GM only",
  abgerissen: "corrupted – everything after this is lost",
  cordex: "Cordex",
  zerfallenFehlschlag: "corrupted during decryption",
  abbruch: {
    anthanen: "– the light fades; nothing more can be read –",
    modul: "▌ END OF READABLE DATA"
  },
  kaputt: {
    anthanen: "The pulse breaks. Blue light devours the lines.",
    modul: "DATA CARRIER DAMAGED · UNABLE TO READ"
  }
};

/**
 * Failure with Fear: Der Träger ist kaputt – für alle Spieler ist alles unleserlich,
 * auch der Text ohne Markierung. Zeilen bleiben als Zeilen erkennbar.
 */
function kaputt(rohHtml, art, t) {
  const z = zufall(fnv1a(rohHtml));
  const zeilen = htmlZuText(String(rohHtml).replace(/<\/(p|h[1-6]|li|blockquote|div)>|<br\s*\/?>/gi, "\n"))
    .split("\n")
    .map(s => s.trim())
    .filter(Boolean);
  const klasse = art === "modul" ? "beschaedigt" : "befallen";
  const meldung = `<p class="dt-kaputt-meldung">${escapeHtml(t.kaputt?.[art] ?? t.kaputt?.modul ?? "")}</p>`;
  const rest = zeilen.map(zeile => `<p>${span(`${klasse} dt-kaputt`, escapeHtml(salat(zeile, z)), "zerstört")}</p>`).join("");
  return meldung + rest;
}

/**
 * Die Seite so bauen, wie dieser Leser sie sieht.
 * @param {string} rohHtml       Text mit Markierungen
 * @param {Leser} leser
 * @param {Partial<typeof STANDARD_TEXTE>} [texte]  Übersetzte Beschriftungen
 * @param {object} [zustand]     Was mit dem Träger passiert ist (Phase 3)
 * @param {boolean} [zustand.zerstoert]   Failure with Fear – alles unleserlich (außer für den GM)
 * @param {number[]} [zustand.zerfallen]  Failure with Hope – diese Lücken fehlen für alle
 * @param {string} [zustand.art]          Art der Seite, für die Optik von „zerstört“
 * @param {boolean} [zustand.archiv]      Für gespeicherte Seiten: Cordex als Platzhalter statt SVG
 * @param {number} [zustand.difficulty]   Difficulty der Seite (Standard-DC, 0.5.0)
 * @param {number} [zustand.grundstufe]   Cordex base level of an Anthanen Disc (0.7.0) – readers below it
 *                                        see the whole disc in Cordex. Missing or 0: no base level.
 * @param {Record<string, string>} [zustand.werte]  Values for {{#name}} markers (0.8.0, werte.mjs)
 * @returns {{html: string, gesamt: number, lesbar: number, abgeschnitten: boolean, zerstoert: boolean}}
 */
export function baueSicht(rohHtml, leser, texte = {}, zustand = {}) {
  // Values first (0.8.0): afterwards they are plain text, also inside gaps and in Cordex.
  rohHtml = setzeWerte(rohHtml, zustand.werte ?? {}, { gm: Boolean(leser.gm) });
  const t = {
    ...STANDARD_TEXTE, ...texte,
    kaputt: { ...STANDARD_TEXTE.kaputt, ...(texte.kaputt ?? {}) },
    abbruch: { ...STANDARD_TEXTE.abbruch, ...(texte.abbruch ?? {}) }
  };
  const zerfallen = new Set(zustand.zerfallen ?? []);
  const archiv = Boolean(zustand.archiv);
  const difficulty = Number.isFinite(zustand.difficulty) ? zustand.difficulty : null;
  const seitenArt = zustand.art === "modul" ? "modul" : "anthanen";
  const grund = [1, 2, 3].includes(zustand.grundstufe) ? zustand.grundstufe : 0;
  // Below the base level the disc's own language stays Cordex – the unmarked text and everything
  // a roll or rule would otherwise reveal. Untranslated passages follow their own level.
  const basis = leser.gm || grundLesbar(leser, grund, difficulty);
  const alsCordex = html => cordexImHtml(html, t.cordex, archiv);
  const stuecke = zerlege(rohHtml);
  const gesamt = stuecke.filter(s => s.typ === "luecke").length;

  if (zustand.zerstoert && !leser.gm) {
    return { html: kaputt(rohHtml, zustand.art ?? "modul", t), gesamt, lesbar: 0, abgeschnitten: false, zerstoert: true };
  }

  let html = "";
  let lesbar = 0;
  let abgeschnitten = false;

  for (const stueck of stuecke) {
    if (stueck.typ === "wert") continue;   // none left after setzeWerte – just in case
    if (stueck.typ === "text") {
      html += basis ? stueck.html : alsCordex(stueck.html);
      continue;
    }
    if (leser.gm) {
      lesbar++;
      let gm = gmAnsicht(stueck, t, difficulty, grund || CORDEX_GRUND);
      if (zerfallen.has(stueck.nr)) {
        gm = `<span class="dt-gm-zerfallen" data-tooltip="${escapeHtml(t.zerfallenFehlschlag)}">${gm}</span>`;
      }
      html += gm;
      continue;
    }
    if (zerfallen.has(stueck.nr)) {
      // Failure with Hope made this passage corrupted – lost for everyone, in the carrier's look.
      html += verloren(htmlZuText(stueck.inhalt), seitenArt, zufall(fnv1a(stueck.roh)));
      continue;
    }
    const kann = kannLesen(stueck, leser, difficulty, grund || CORDEX_GRUND);
    if (stueck.art === "corrupted" && !stueck.inhalt) {
      html += verdeckt(stueck, t, archiv, seitenArt);
      abgeschnitten = true;
      break;
    }
    if (basis || stueck.art === "untranslated") {
      if (kann) lesbar++;
      html += kann ? gelesen(stueck, t) : verdeckt(stueck, t, archiv, seitenArt);
    } else if (kann) {
      // Opened, but written in Cordex the reader can't read.
      html += span("cordex", alsCordex(stueck.inhalt), stueck.art);
    } else if (stueck.art === "overwritten") {
      html += stueck.ersatz ? alsCordex(stueck.ersatz) : "";
    } else {
      html += verdeckt(stueck, t, archiv, seitenArt);
    }
  }

  if (abgeschnitten) html = schliesseTags(html);
  return { html, gesamt, lesbar, abgeschnitten, zerstoert: Boolean(zustand.zerstoert) };
}
