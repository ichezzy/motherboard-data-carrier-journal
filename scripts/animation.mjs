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
const KEINE_FARBE = /^(transparent|rgba\(0, 0, 0, 0\))$/;

/** Appears whole when the typing gets there? Then how long that takes, otherwise null. */
function ganzKosten(el) {
  const tag = el.tagName.toUpperCase();
  if (!GANZ.has(tag)) return null;
  return BILD.has(tag) ? TIPPEN.bild : TIPPEN.zeichen;
}

/**
 * The paint of an inline element: redacted bars, the locked box, the GM's highlights, links.
 * It has to grow with the typing, so the element itself stays hidden until it is typed through
 * and its typed parts carry the paint meanwhile – only what doesn't change the layout.
 */
function farbeVon(s) {
  if (s.display !== "inline") return null;
  const linie = seite => s[`border${seite}Style`] !== "none" && parseFloat(s[`border${seite}Width`]) > 0;
  const flaeche = s.backgroundImage !== "none" || !KEINE_FARBE.test(s.backgroundColor);
  const rand = s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0;
  if (!flaeche && !rand && s.boxShadow === "none" && !["Top", "Right", "Bottom", "Left"].some(linie)) return null;
  const strich = seite => (linie(seite) ? `${s[`border${seite}Width`]} ${s[`border${seite}Style`]} ${s[`border${seite}Color`]}` : "");
  const css = paare => paare.filter(([, wert]) => wert).map(([name, wert]) => `${name}: ${wert}`).join("; ");
  // As CSS text for setAttribute: Chrome leaves style="" behind after el.style.x = … and removeAttribute.
  return {
    flaeche: css([
      ["background-color", s.backgroundColor], ["background-image", s.backgroundImage], ["border-radius", s.borderRadius],
      ["outline", rand ? `${s.outlineWidth} ${s.outlineStyle} ${s.outlineColor}` : ""], ["outline-offset", rand ? s.outlineOffset : ""],
      ["box-shadow", s.boxShadow]
    ]),
    // top and bottom borders don't move anything on inline boxes, left and right ones would
    linien: css([["border-top", strich("Top")], ["border-bottom", strich("Bottom")]])
  };
}

/**
 * The steps in reading order. Every text node becomes <span class="dt-t"> with the typed part
 * (<span class="dt-g">) and the rest (<span class="dt-rest">, hidden but in place – the screen
 * doesn't change size while typing). The paint comes later (leseFarben).
 */
function tippSchritte(text) {
  const schritte = [];
  const besuche = (knoten, eltern) => {
    for (const k of Array.from(knoten.childNodes)) {
      if (k.nodeType === Node.TEXT_NODE) {
        if (!k.nodeValue.trim()) continue;
        const zeichen = Array.from(k.nodeValue);
        const huelle = document.createElement("span");
        huelle.className = "dt-t";
        const getippt = document.createElement("span");
        getippt.className = "dt-g dt-da";
        const rest = document.createElement("span");
        rest.className = "dt-rest";
        rest.textContent = k.nodeValue;
        huelle.append(getippt, rest);
        k.replaceWith(huelle);
        schritte.push({ art: "text", huelle, getippt, rest, zeichen, kosten: zeichen.length, eltern });
      } else if (k.nodeType === Node.ELEMENT_NODE) {
        const ganz = ganzKosten(k);
        if (ganz !== null) {
          schritte.push({ art: "ganz", el: k, kosten: ganz, eltern, inline: false });
          continue;
        }
        const schritt = {
          art: "element", el: k, kosten: BLOCK.has(k.tagName.toUpperCase()) ? TIPPEN.zeile : 0,
          eltern, farbe: null, inline: false, blatt: !k.textContent.trim(), bemalt: []
        };
        schritte.push(schritt);
        besuche(k, schritt);
        schritt.ende = schritte.length;   // the steps up to here are inside it
      }
    }
  };
  besuche(text, null);
  return schritte;
}

/**
 * Read the paint of every element and who paints which step (the nearest painted element around it).
 * Only once the text is in the document: Foundry renders a page before it puts it into the window,
 * and until then every computed style is empty – the bars would appear whole.
 */
function leseFarben(schritte) {
  for (const s of schritte) {
    if (s.art === "element") {
      const stil = getComputedStyle(s.el);
      s.farbe = farbeVon(stil);
      s.inline = stil.display === "inline";
    }
    const e = s.eltern;
    s.maler = e ? (e.farbe ? e : e.maler) : null;   // parents come before their children
  }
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
  let warten = 0;       // frames spent waiting for the page to reach the window
  const offen = [];     // painted elements being typed, innermost last

  /** Give a typed part the paint of the element it is in (until that element shows itself). */
  const male = (s, ziel, inline) => {
    const m = s.maler;
    if (!m || s.gemalt) return;
    s.gemalt = true;
    const alt = ziel.getAttribute("style");
    m.bemalt.push([ziel, alt]);
    ziel.setAttribute("style", [alt, m.farbe.flaeche, inline ? m.farbe.linien : ""].filter(Boolean).join("; "));
  };
  const entmale = m => {
    for (const [ziel, alt] of m.bemalt) {
      if (!alt) ziel.removeAttribute("style");
      else ziel.setAttribute("style", alt);
    }
    m.bemalt.length = 0;
  };

  const zeige = s => {
    if (s.art === "text") {
      s.getippt.textContent = s.zeichen.join("");
      s.rest.remove();
      male(s, s.getippt, true);
      s.huelle.append(cursor);
    } else if (s.art === "ganz") {
      s.el.classList.add("dt-da-ganz");
      male(s, s.el, false);
      if (IM_TEXT.has(s.el.tagName.toUpperCase())) s.el.after(cursor);
    } else if (s.farbe) {
      offen.push(s);   // shows itself once typed through
    } else {
      s.el.classList.add("dt-da");
      if (s.blatt) male(s, s.el, s.inline);   // e.g. the lock icon in the locked box
    }
  };

  const aufraeumen = () => {
    cancelAnimationFrame(frame);
    laeufe.delete(ansicht);
    cursor.remove();
    for (const s of schritte) {
      if (s.bemalt) entmale(s);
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
    if (!ansicht.isConnected || !text.isConnected) {
      // Not in the window yet (Foundry renders the page first): wait for it, but not forever.
      if (beginn === null && !ansicht.isConnected && ansicht.contains(text)) {
        if (warten++ >= 120) return aufraeumen();   // never got there: put the text back
        frame = requestAnimationFrame(takt);
        return;
      }
      // Re-rendered or closed: the new text was never touched – only the class must go if the frame stayed.
      laeufe.delete(ansicht);
      ansicht.classList.remove("dt-tippt");
      return;
    }
    if (beginn === null) leseFarben(schritte);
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
        // A painted element typed through: now it shows itself, its parts give the paint back.
        while (offen.length && offen.at(-1).ende <= i) {
          const m = offen.pop();
          m.el.classList.add("dt-da");
          entmale(m);
        }
      }
      const jetzt = schritte[i];
      const n = Math.floor(fortschritt - verbraucht);
      if (jetzt?.art === "text" && n > 0) {
        jetzt.getippt.textContent = jetzt.zeichen.slice(0, n).join("");
        jetzt.rest.textContent = jetzt.zeichen.slice(n).join("");
        male(jetzt, jetzt.getippt, true);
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
