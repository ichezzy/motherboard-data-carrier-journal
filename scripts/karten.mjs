/**
 * Access cards (0.5.2, bound to one data carrier since 0.6.2): Level 1–3.
 * A card opens locked passages marked "Level n" on the one CTC Module it was made for,
 * up to its level – a Level 2 card opens Level 1 and 2, not Level 3. Elsewhere it opens nothing.
 * The GM creates it with the "Access Card" button in that module's GM bar.
 *
 * Fälschungsschutz: Jede Karte hat eine Kennung; Level und Seite stehen in einer
 * Welt-Einstellung, die nur der GM schreiben kann. Eine selbst gebaute Karte eines Spielers
 * (gleiches Flag, ausgedachte Kennung) zählt nicht. Cards from 0.5.2 have no data carrier
 * and open nothing.
 */
import { MODUL_ID, SEITEN_TYP } from "./konstanten.mjs";
import { escapeHtml, hoechstesLevel } from "./syntax.mjs";
import { lootTyp } from "./beute.mjs";
import { ordnerId } from "./ordner.mjs";
import { oeffne } from "./geheim.mjs";
import { DIALOG_CLASSES, cancelButton, dialogBody, row } from "./ui.mjs";
import { traegerWerte } from "./werte.mjs";

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

export const KARTEN_LEVEL = [1, 2, 3];

/** The serial number of the module a card is for (0.8.0) – CTC Modules only, else null. */
function seriennummerVon(page) {
  return traegerWerte({ art: page.system?.art, name: page.name, id: page.id, seriennummer: page.system?.seriennummer }).serial ?? null;
}

/** Default card name: "Reminder – Access Card Level 2 · C-1425". */
function kartenName(page, level) {
  const serial = seriennummerVon(page);
  const name = F("DATENTRAEGER.Karten.Name", { level, seite: page.name });
  return serial ? `${name} · ${serial}` : name;
}

export function kartenSymbol(level) {
  return `modules/${MODUL_ID}/assets/icons/keycard-${KARTEN_LEVEL.includes(level) ? level : 1}.webp`;
}

export function registriereKarten() {
  game.settings.register(MODUL_ID, "zugangskarten", { scope: "world", config: false, type: Object, default: {} });
}

/** Alle ausgestellten Karten: { kennung: { level, seite } } */
function register() {
  return game.settings.get(MODUL_ID, "zugangskarten") ?? {};
}

/**
 * Gültige Zugangskarten im Inventar eines Charakters. Es zählt, was der GM beim Ausstellen
 * eingetragen hat – nicht, was im Item steht.
 * @returns {{level: number, seite: string}[]}  seite = UUID of the data carrier page the card opens
 */
export function zugangskartenVon(actor) {
  const alle = register();
  const karten = [];
  for (const item of actor?.items ?? []) {
    const eintrag = alle[item.getFlag?.(MODUL_ID, "zugang")?.karte];
    if (eintrag?.seite && KARTEN_LEVEL.includes(eintrag.level)) karten.push({ level: eintrag.level, seite: eintrag.seite });
  }
  return karten;
}

/** Karte ausstellen (nur GM): Eintrag im Register, Loot-Item im eingestellten Ordner. */
export async function zugangskarteAnlegen(page, { level, name = "" } = {}) {
  if (!game.user.isGM || page?.type !== SEITEN_TYP || !KARTEN_LEVEL.includes(level)) return null;
  const karte = foundry.utils.randomID();
  await game.settings.set(MODUL_ID, "zugangskarten", {
    ...foundry.utils.deepClone(register()),
    [karte]: { level, seite: page.uuid }
  });

  const titel = String(name ?? "").trim() || kartenName(page, level);
  const serial = seriennummerVon(page);
  const text = serial
    ? F("DATENTRAEGER.Karten.BeschreibungSerial", { level, seite: page.name, serial })
    : F("DATENTRAEGER.Karten.Beschreibung", { level, seite: page.name });
  const item = await CONFIG.Item.documentClass.create({
    name: titel,
    type: lootTyp(),
    img: kartenSymbol(level),
    folder: ordnerId("Item"),
    system: { description: `<p>${escapeHtml(text)}</p>` },
    flags: { [MODUL_ID]: { zugang: { karte, level, seite: page.uuid } } }
  });
  item?.sheet?.render({ force: true });
  return item;
}

/** Dialog „Access Card“ for one data carrier: level (the page's highest preselected) and name. */
export async function kartenDialog(page) {
  if (!game.user.isGM || page?.type !== SEITEN_TYP) return;
  let vorschlag = 1;
  try {
    vorschlag = hoechstesLevel((await oeffne(page)).text) || 1;
  } catch { /* Secret Mode without the key: no suggestion, Level 1 */ }
  const standardName = level => kartenName(page, level);

  const content = dialogBody(`
      ${row(L("DATENTRAEGER.Karten.Level"),
        `<select name="level">${KARTEN_LEVEL.map(l => `<option value="${l}"${l === vorschlag ? " selected" : ""}>Level ${l}</option>`).join("")}</select>`,
        { hint: L("DATENTRAEGER.Karten.LevelHinweis") })}
      ${row(L("DATENTRAEGER.Karten.NameFeld"),
        `<input type="text" name="name" placeholder="${escapeHtml(standardName(vorschlag))}">`,
        { classes: "stacked", hint: L("DATENTRAEGER.Karten.NameHinweis") })}`);
  const eingabe = await foundry.applications.api.DialogV2.wait({
    window: { title: L("DATENTRAEGER.Karten.Titel"), icon: "fa-solid fa-id-card" },
    position: { width: 460 },
    classes: DIALOG_CLASSES,
    content,
    rejectClose: false,
    render: (event, dialog) => {
      // The placeholder follows the chosen level.
      const f = dialog.element.querySelector("form")?.elements;
      f?.level?.addEventListener("change", () => {
        f.name.placeholder = standardName(Number(f.level.value));
      });
    },
    buttons: [
      {
        action: "ok",
        label: L("DATENTRAEGER.Karten.Ok"),
        icon: "fa-solid fa-check",
        default: true,
        callback: (event, button) => {
          const f = button.form.elements;
          return { level: Number(f.level.value), name: f.name.value };
        }
      },
      cancelButton()
    ]
  });
  if (!eingabe || typeof eingabe !== "object") return;
  return zugangskarteAnlegen(page, eingabe);
}
