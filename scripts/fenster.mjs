/**
 * Das Journalfenster als Lesegerät.
 *
 * Liegt in einem Journal mindestens ein Datenträger, sieht sein Fenster aus wie die anderen Fenster der
 * Motherboard-Module (Klassen „mdcj-ui mdcj-deck“): Kopfplatte mit dem Namen, beleuchtete Tasten für die Seiten,
 * die Werkbank mit dem Gerät. Foundrys Aufbau und Knöpfe bleiben unberührt, die Anordnung macht das Stylesheet.
 * Einstellung „Journalfenster“:
 *   art    – Lesegerät; Licht in der Luft („mdcj-holo“) nur bei Anthanen, heutige Technik zeigt auf Schirmen
 *   holo   – Lesegerät mit Licht bei allen Datenträgern
 *   normal – Foundrys eigenes Fenster
 */
import { MODUL_ID, SEITEN_TYP } from "./konstanten.mjs";

/** Welche Seite das Journal gerade zeigt (oder null, wenn es keine Datenträger-Seite ist). */
function gezeigteSeite(app) {
  const pages = app.document?.pages;
  if (!pages?.size) return null;
  if (app.isMultiple) {
    // Mehrere Seiten untereinander: nur, wenn alle Datenträger sind.
    const alle = pages.contents.sort((a, b) => a.sort - b.sort);
    return alle.every(p => p.type === SEITEN_TYP) ? alle[0] : null;
  }
  const seite = pages.get(app.pageId);
  return seite?.type === SEITEN_TYP ? seite : null;
}

function stil() {
  try {
    return game.settings.get(MODUL_ID, "fenster");
  } catch {
    return "art";
  }
}

/** Die Seitenliste: jeder Datenträger mit dem Bild seiner Art; zurück kommt, welche Seiten zu sehen sind. */
function seitenliste(app, element, deck) {
  const zeilen = [...element.querySelectorAll(".toc li[data-page-id]")];
  const seiten = zeilen.map(li => app.document?.pages?.get(li.dataset.pageId)).filter(Boolean);
  const geraet = deck && seiten.some(p => p.type === SEITEN_TYP);
  for (const li of zeilen) {
    li.querySelector(".mdcj-toc-bild")?.remove();
    const seite = app.document?.pages?.get(li.dataset.pageId);
    if (!geraet || seite?.type !== SEITEN_TYP) continue;
    const bild = document.createElement("img");
    bild.className = "mdcj-toc-bild";
    bild.src = `modules/${MODUL_ID}/assets/icons/${seite.system.art}.webp`;
    bild.alt = "";
    li.querySelector(".page-title")?.before(bild);
  }
  return { geraet, seiten };
}

/** Fensterklassen setzen oder entfernen. */
export function markiereJournalFenster(app) {
  const element = app?.element;
  if (!element?.classList) return;
  const modus = stil();
  const { geraet, seiten } = seitenliste(app, element, modus !== "normal");
  const seite = gezeigteSeite(app);
  const art = seite?.system?.art ?? null;
  const holo = geraet && Boolean(seite) && (modus === "holo" || art === "anthanen");
  element.classList.toggle("mdcj-ui", geraet);
  element.classList.toggle("mdcj-deck", geraet);
  element.classList.toggle("mdcj-holo", holo);
  // Eine einzige Seite und nichts zu verwalten: Die Liste fällt weg. Heißt sie wie das Journal, steht der Name nur im Kopf.
  element.classList.toggle("is-single", geraet && seiten.length === 1 && !app.isEditable);
  element.classList.toggle("is-same-name", geraet && seiten.length === 1 && seiten[0].name === app.document.name);
  // Dunkles Gerät, helle Schrift – auch wenn jemand Foundrys helles Farbschema nutzt
  if (geraet && element.classList.contains("theme-light")) {
    element.classList.replace("theme-light", "theme-dark");
    element.dataset.mdcjHell = "";
  } else if (!geraet && "mdcjHell" in element.dataset) {
    element.classList.replace("theme-dark", "theme-light");
    delete element.dataset.mdcjHell;
  }
  if (art) element.dataset.mdcjArt = art;
  else delete element.dataset.mdcjArt;
}

export function aktualisiereOffeneJournale() {
  for (const app of foundry.applications.instances.values()) {
    if (app.document?.documentName === "JournalEntry") markiereJournalFenster(app);
  }
}

export function registriereFenster() {
  Hooks.on("renderJournalEntrySheet", app => markiereJournalFenster(app));
  // Art einer Seite geändert → offene Journale anpassen
  Hooks.on("updateJournalEntryPage", page => {
    if (page.type === SEITEN_TYP) aktualisiereOffeneJournale();
  });
}
