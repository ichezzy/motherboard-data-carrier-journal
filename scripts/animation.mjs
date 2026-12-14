/**
 * Aufbau-Animationen der drei Skins. Das CSS macht die Bewegung,
 * hier werden nur Zeilen und Wörter nummeriert und die Klasse gesetzt.
 * CTC Modules (0.7.1): the text is typed character by character – that one runs here in JS.
 */
import { MODUL_ID } from "./konstanten.mjs";

const MAX_WOERTER = 400;

/** Typing on CTC Modules. Costs are in characters: a new line and a picture take a moment, too. */
export const TIPPEN = {
  proSekunde: 40,   // normal speed, faster than a person types
  hoechstens: 8,    // seconds for the whole text, long texts type faster
  start: 0.4,       // seconds of blinking cursor before the first character
  zeile: 3,         // a new paragraph, list item or line break
  bild: 8,          // picture, video, frame
  kasten: 6,        // the box of a locked passage
  zeichen: 3        // a Cordex glyph or another small inline graphic
};

/** Characters per second for a text of this many characters: 40, more if it would take longer than ~8 s. */
export function tippTempo(einheiten) {
  const zeit = TIPPEN.hoechstens - TIPPEN.start;
  return Math.max(TIPPEN.proSekunde, (Number(einheiten) || 0) / zeit);
}

/** Bewegung an? Einstellung „Bewegung“ und prefers-reduced-motion. */
export function bewegungErlaubt() {
  let wert = "system";
  try {
    wert = game.settings.get(MODUL_ID, "bewegung");
  } catch { /* Einstellung noch nicht registriert */ }
  if (wert === "an") return true;
  if (wert === "aus") return false;
  return !globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Signal: jedes Wort in ein <span class="dt-wort">, damit es einzeln aus dem Rauschen steigen kann. */
function woerterEinwickeln(text) {
  if (text.dataset.dtWoerter) return Number(text.dataset.dtWoerter);
  const knoten = [];
  const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT, {
    acceptNode: n => (n.parentElement?.closest("svg, .dt-wort") || !n.nodeValue.trim())
      ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
  });
  while (walker.nextNode()) knoten.push(walker.currentNode);

  let nr = 0;
  for (const k of knoten) {
    if (nr >= MAX_WOERTER) break;
    const teile = k.nodeValue.split(/(\s+)/);
    const fragment = document.createDocumentFragment();
    for (const teil of teile) {
      if (!teil) continue;
      if (/^\s+$/.test(teil) || nr >= MAX_WOERTER) {
        fragment.append(teil);
        continue;
      }
      const span = document.createElement("span");
      span.className = "dt-wort";
      span.style.setProperty("--dt-w", String(nr++));
      span.textContent = teil;
      fragment.append(span);
    }
    k.replaceWith(fragment);
  }
  // Cordex-Wörter (SVG) steigen mit auf
  for (const svg of text.querySelectorAll("svg.dt-cordex-wort")) {
    if (svg.parentElement?.classList.contains("dt-wort")) continue;
    const span = document.createElement("span");
    span.className = "dt-wort";
    span.style.setProperty("--dt-w", String(Math.min(nr++, MAX_WOERTER)));
    svg.replaceWith(span);
    span.append(svg);
  }
  text.dataset.dtWoerter = String(nr);
  return nr;
}

/**
 * Animation (neu) starten.
 * @param {HTMLElement} ansicht  Das <article class="datentraeger-ansicht">
 */
export function starteAufbau(ansicht) {
  if (!ansicht) return;
  laeufe.get(ansicht)?.();   // still typing: stop that run and put the text back
  ansicht.classList.remove("dt-animiert");
  if (!bewegungErlaubt()) return;

  const art = ansicht.dataset.art;
  const text = ansicht.querySelector(".dt-text");
  if (art === "modul") {
    if (text) tippen(ansicht, text);
    return;
  }
  if (text) {
    const zeilen = Array.from(text.children);
    zeilen.forEach((z, i) => z.style.setProperty("--dt-i", String(i)));
    // Lange Texte schneller aufbauen: höchstens etwa 5 Sekunden.
    ansicht.style.setProperty("--dt-schritt", `${Math.min(0.35, 5 / Math.max(zeilen.length, 1)).toFixed(3)}s`);
    if (art === "signal") {
      const woerter = woerterEinwickeln(text);
      ansicht.style.setProperty("--dt-wschritt", `${Math.min(0.07, 6 / Math.max(woerter, 1)).toFixed(3)}s`);
    }
  }
  ansicht.querySelectorAll(".dt-baender i").forEach((band, n) => band.style.setProperty("--n", String(n)));

  void ansicht.offsetWidth; // Reflow, damit die Animation neu beginnt
  ansicht.classList.add("dt-animiert");
}

/* ---------- CTC Modules: typed character by character ---------- */

/** Running typing runs: view → function that stops the run and puts the text back. */
const laeufe = new WeakMap();

const BLOCK = new Set(["P", "LI", "H1", "H2", "H3", "H4", "H5", "H6", "TR", "PRE", "DT", "DD", "BR"]);
const BILD = new Set(["IMG", "VIDEO", "IFRAME", "CANVAS", "AUDIO", "OBJECT", "EMBED"]);
const GANZ = new Set([...BILD, "SVG", "HR", "INPUT", "SELECT", "TEXTAREA", "BUTTON"]);
const IM_TEXT = new Set(["IMG", "SVG"]);   // after these the cursor can stand without starting a new line

/** Appears whole when the typing gets there? Then how long that takes, otherwise null. */
function ganzKosten(el) {
  if (el.classList?.contains("dt-gesperrt")) return TIPPEN.kasten;
  const tag = el.tagName.toUpperCase();
  if (!GANZ.has(tag)) return null;
  return BILD.has(tag) ? TIPPEN.bild : TIPPEN.zeichen;
}

/**
 * The steps in reading order. Every text node goes into a <span class="dt-t">: the typed part shows,
 * the rest keeps its place (hidden, not removed – the screen doesn't change size while typing).
 */
function tippSchritte(text) {
  const schritte = [];
  const besuche = knoten => {
    for (const k of Array.from(knoten.childNodes)) {
      if (k.nodeType === Node.TEXT_NODE) {
        if (!k.nodeValue.trim()) continue;
        const zeichen = Array.from(k.nodeValue);
        const huelle = document.createElement("span");
        huelle.className = "dt-t";
        const getippt = document.createTextNode("");
        const rest = document.createElement("span");
        rest.className = "dt-rest";
        rest.textContent = k.nodeValue;
        huelle.append(getippt, rest);
        k.replaceWith(huelle);
        schritte.push({ art: "text", huelle, getippt, rest, zeichen, kosten: zeichen.length });
      } else if (k.nodeType === Node.ELEMENT_NODE) {
        const ganz = ganzKosten(k);
        if (ganz !== null) {
          schritte.push({ art: "ganz", el: k, kosten: ganz });
          continue;
        }
        schritte.push({ art: "element", el: k, kosten: BLOCK.has(k.tagName.toUpperCase()) ? TIPPEN.zeile : 0 });
        besuche(k);
      }
    }
  };
  besuche(text);
  return schritte;
}

/** Type the text of a CTC Module: a block cursor writes it, in uneven bursts like data coming in. */
function tippen(ansicht, text) {
  const schritte = tippSchritte(text);
  const tempo = tippTempo(schritte.reduce((summe, s) => summe + s.kosten, 0));
  const cursor = document.createElement("span");
  cursor.className = "dt-tipp-cursor";
  cursor.setAttribute("aria-hidden", "true");
  schritte.find(s => s.art === "text")?.huelle.prepend(cursor);
  ansicht.classList.add("dt-tippt");

  let i = 0;            // the first step not yet complete
  let verbraucht = 0;   // characters of all steps before i
  let fortschritt = 0;  // characters typed so far (fractional)
  let faktor = 1;
  let wechsel = 0;
  let beginn = null;
  let letzte = null;
  let frame = 0;

  const zeige = s => {
    if (s.art === "text") {
      s.getippt.nodeValue = s.zeichen.join("");
      s.rest.remove();
      s.huelle.classList.add("dt-da");
      s.huelle.append(cursor);
    } else if (s.art === "ganz") {
      s.el.classList.add("dt-da-ganz");
      if (IM_TEXT.has(s.el.tagName.toUpperCase()) || s.el.classList.contains("dt-gesperrt")) s.el.after(cursor);
    } else {
      s.el.classList.add("dt-da");
    }
  };

  const aufraeumen = () => {
    cancelAnimationFrame(frame);
    laeufe.delete(ansicht);
    cursor.remove();
    for (const s of schritte) {
      if (s.art === "text") s.huelle.replaceWith(document.createTextNode(s.zeichen.join("")));
      else {
        s.el.classList.remove("dt-da", "dt-da-ganz");
        if (!s.el.classList.length) s.el.removeAttribute("class");
      }
    }
    text.normalize();
    ansicht.classList.remove("dt-tippt");
  };

  const takt = zeit => {
    // Re-rendered or closed: the new text was never touched – only the class must go if the frame stayed.
    if (!ansicht.isConnected || !text.isConnected) {
      laeufe.delete(ansicht);
      ansicht.classList.remove("dt-tippt");
      return;
    }
    beginn ??= zeit;
    if ((zeit - beginn) / 1000 > TIPPEN.start) {
      // Data comes in bursts: the speed changes every 80–240 ms, on average it stays the same.
      if (zeit >= wechsel) {
        faktor = 0.35 + Math.random() * 1.3;
        wechsel = zeit + 80 + Math.random() * 160;
      }
      fortschritt += Math.min(0.25, (zeit - (letzte ?? zeit)) / 1000) * tempo * faktor;
      while (i < schritte.length && verbraucht + schritte[i].kosten <= fortschritt) {
        zeige(schritte[i]);
        verbraucht += schritte[i].kosten;
        i++;
      }
      const jetzt = schritte[i];
      const n = Math.floor(fortschritt - verbraucht);
      if (jetzt?.art === "text" && n > 0) {
        jetzt.huelle.classList.add("dt-da");
        jetzt.getippt.nodeValue = jetzt.zeichen.slice(0, n).join("");
        jetzt.rest.textContent = jetzt.zeichen.slice(n).join("");
        jetzt.huelle.insertBefore(cursor, jetzt.rest);
      }
      if (i >= schritte.length) return aufraeumen();
    }
    letzte = zeit;
    frame = requestAnimationFrame(takt);
  };

  laeufe.set(ansicht, aufraeumen);
  frame = requestAnimationFrame(takt);
}
