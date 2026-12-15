/**
 * Access cards (0.5.2, bound to one data carrier since 0.6.2, several since 0.9.0): Level 1–3.
 * A card opens locked passages marked "Level n" on the CTC Modules written onto it, each up to its
 * level – a Level 2 right opens Level 1 and 2, not Level 3. Elsewhere it opens nothing.
 * The GM creates a card – or writes one more module onto a card the group already has – with the
 * "Access Card" button in that module's GM bar.
 *
 * Fälschungsschutz: Jede Karte hat eine Kennung; ihre Rechte stehen in einer Welt-Einstellung,
 * die nur der GM schreiben kann (zugangsrechte.mjs). Eine selbst gebaute Karte eines Spielers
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
import { KARTEN_LEVEL, kartenRechte, mitRecht, rechteVonKarten } from "./zugangsrechte.mjs";

export { KARTEN_LEVEL };

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

export function kartenSymbol(level) {
  return `modules/${MODUL_ID}/assets/icons/keycard-${KARTEN_LEVEL.includes(level) ? level : 1}.webp`;
}

export function registriereKarten() {
  game.settings.register(MODUL_ID, "zugangskarten", { scope: "world", config: false, type: Object, default: {} });
}

/** Alle ausgestellten Karten: { kennung: { rechte: [{ seite, level }] } } (old form: { level, seite }) */
function register() {
  return game.settings.get(MODUL_ID, "zugangskarten") ?? {};
}

/** The card id an item carries – or null. */
function kennungVon(item) {
  return item?.getFlag?.(MODUL_ID, "zugang")?.karte ?? null;
}

/**
 * Gültige Zugangsrechte im Inventar eines Charakters. Es zählt, was der GM im Register
 * eingetragen hat – nicht, was im Item steht.
 * @returns {{level: number, seite: string}[]}  seite = UUID of a data carrier page the cards open
 */
export function zugangskartenVon(actor) {
  return rechteVonKarten(register(), Array.from(actor?.items ?? [], kennungVon));
}

/* -------------------------------------------- */
/*  Name and description                        */
/* -------------------------------------------- */

/** Name and serial number of the data carrier behind a right (a deleted one gets a placeholder). */
function seitenInfo(uuid) {
  let page = null;
  try { page = fromUuidSync(uuid); } catch { /* gone */ }
  if (page?.type !== SEITEN_TYP) return { name: L("DATENTRAEGER.Karten.Unbekannt"), serial: null };
  const serial = traegerWerte({ art: page.system?.art, name: page.name, id: page.id, seriennummer: page.system?.seriennummer }).serial;
  return { name: page.name, serial: serial ?? null };
}

/** Default card name: "Reminder – Access Card Level 2 · C-1425"; with several data carriers "Access Card · 3 data carriers". */
function kartenTitel(rechte) {
  if (rechte.length !== 1) return F("DATENTRAEGER.Karten.NameMehrere", { anzahl: rechte.length });
  const [{ seite, level }] = rechte;
  const { name, serial } = seitenInfo(seite);
  const titel = F("DATENTRAEGER.Karten.Name", { level, seite: name });
  return serial ? `${titel} · ${serial}` : titel;
}

/** The card's description: one sentence for one data carrier, a list for several. */
function kartenBeschreibung(rechte) {
  if (rechte.length === 1) {
    const [{ level }] = rechte;
    const { name, serial } = seitenInfo(rechte[0].seite);
    const text = serial
      ? F("DATENTRAEGER.Karten.BeschreibungSerial", { level, seite: name, serial })
      : F("DATENTRAEGER.Karten.Beschreibung", { level, seite: name });
    return `<p>${escapeHtml(text)}</p>`;
  }
  const zeilen = rechte.map(({ seite, level }) => {
    const { name, serial } = seitenInfo(seite);
    const text = F(serial ? "DATENTRAEGER.Karten.Recht" : "DATENTRAEGER.Karten.RechtOhneSerial", { seite: name, serial, level });
    return `<li>${escapeHtml(text)}</li>`;
  });
  return `<p>${escapeHtml(L("DATENTRAEGER.Karten.BeschreibungListe"))}</p><ul>${zeilen.join("")}</ul>`;
}

const hoechstes = rechte => Math.max(1, ...rechte.map(r => r.level));

/* -------------------------------------------- */
/*  Issuing (GM)                                */
/* -------------------------------------------- */

/** Every item that is this card: the one in the Items sidebar and each copy a character carries. */
function kartenItems(kennung) {
  const items = [...game.items, ...game.actors.contents.flatMap(a => Array.from(a.items))];
  return items.filter(i => kennungVon(i) === kennung);
}

/**
 * The cards the GM can write onto: issued, and still somewhere as an item.
 * @returns {{kennung: string, name: string, halter: string[], rechte: {seite: string, level: number}[]}[]}
 */
export function ausgestellteKarten() {
  const alle = register();
  const je = new Map();
  for (const item of [...game.items, ...game.actors.contents.flatMap(a => Array.from(a.items))]) {
    const kennung = kennungVon(item);
    if (!kennung || !Object.hasOwn(alle, kennung)) continue;
    if (!je.has(kennung)) je.set(kennung, []);
    je.get(kennung).push(item);
  }
  return [...je].map(([kennung, items]) => ({
    kennung,
    name: items[0].name,
    halter: [...new Set(items.map(i => (i.parent?.documentName === "Actor" ? i.parent.name : L("DATENTRAEGER.Karten.Lager"))))],
    rechte: kartenRechte(alle[kennung])
  })).sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
}

/** Karte ausstellen (nur GM): Eintrag im Register, Loot-Item im eingestellten Ordner. */
export async function zugangskarteAnlegen(page, { level, name = "" } = {}) {
  if (!game.user.isGM || page?.type !== SEITEN_TYP || !KARTEN_LEVEL.includes(level)) return null;
  const karte = foundry.utils.randomID();
  const eintrag = mitRecht(null, { seite: page.uuid, level });
  await game.settings.set(MODUL_ID, "zugangskarten", { ...foundry.utils.deepClone(register()), [karte]: eintrag });

  const rechte = kartenRechte(eintrag);
  const item = await CONFIG.Item.documentClass.create({
    name: String(name ?? "").trim() || kartenTitel(rechte),
    type: lootTyp(),
    img: kartenSymbol(level),
    folder: ordnerId("Item"),
    system: { description: kartenBeschreibung(rechte) },
    flags: { [MODUL_ID]: { zugang: { karte, level, seite: page.uuid } } }
  });
  item?.sheet?.render({ force: true });
  return item;
}

/**
 * Write one more data carrier onto a card (nur GM) – or give it a new level there. Every copy of the
 * card gets the new description; a name or picture the GM didn't change follows the card's content.
 * @returns {Promise<Item[]>}  the card's items
 */
export async function zugangHinzufuegen(kennung, page, level) {
  const alle = foundry.utils.deepClone(register());
  if (!game.user.isGM || page?.type !== SEITEN_TYP || !KARTEN_LEVEL.includes(level) || !Object.hasOwn(alle, kennung)) return [];
  const vorher = kartenRechte(alle[kennung]);
  alle[kennung] = mitRecht(alle[kennung], { seite: page.uuid, level });
  await game.settings.set(MODUL_ID, "zugangskarten", alle);

  const nachher = kartenRechte(alle[kennung]);
  const [altTitel, neuTitel] = [kartenTitel(vorher), kartenTitel(nachher)];
  const [altBild, neuBild] = [kartenSymbol(hoechstes(vorher)), kartenSymbol(hoechstes(nachher))];
  const items = kartenItems(kennung);
  for (const item of items) {
    const update = { "system.description": kartenBeschreibung(nachher) };
    if (item.name === altTitel) update.name = neuTitel;
    if (item.img === altBild) update.img = neuBild;
    await item.update(update);
  }
  ui.notifications.info(F("DATENTRAEGER.Karten.Hinzugefuegt", { seite: page.name, karte: items[0]?.name ?? neuTitel, level }));
  return items;
}

/* -------------------------------------------- */
/*  Dialog                                      */
/* -------------------------------------------- */

/**
 * Dialog „Access Card“ for one data carrier: a new card or one the group already has, the level
 * (the page's highest preselected – or what the chosen card already opens here) and a name for a new card.
 */
export async function kartenDialog(page) {
  if (!game.user.isGM || page?.type !== SEITEN_TYP) return;
  let vorschlag = 1;
  try {
    vorschlag = hoechstesLevel((await oeffne(page)).text) || 1;
  } catch { /* Secret Mode without the key: no suggestion, Level 1 */ }
  const standardName = level => kartenTitel([{ seite: page.uuid, level }]);
  const karten = ausgestellteKarten();
  const levelHier = kennung => karten.find(k => k.kennung === kennung)?.rechte.find(r => r.seite === page.uuid)?.level ?? null;

  const kartenOptionen = karten.map(k => {
    const hier = levelHier(k.kennung);
    const zusatz = [k.halter.join(", "), hier ? F("DATENTRAEGER.Karten.SchonDrauf", { level: hier }) : ""].filter(Boolean).join(" · ");
    return `<option value="${escapeHtml(k.kennung)}">${escapeHtml(k.name)} (${escapeHtml(zusatz)})</option>`;
  }).join("");
  const feld = (name, html) => `<div class="dt-feld" data-feld="${name}">${html}</div>`;
  const content = dialogBody(`
      ${karten.length ? row(L("DATENTRAEGER.Karten.Karte"),
        `<select name="karte"><option value="">${escapeHtml(L("DATENTRAEGER.Karten.KarteNeu"))}</option>${kartenOptionen}</select>`,
        { classes: "stacked", hint: L("DATENTRAEGER.Karten.KarteHinweis") }) : ""}
      ${row(L("DATENTRAEGER.Karten.Level"),
        `<select name="level">${KARTEN_LEVEL.map(l => `<option value="${l}"${l === vorschlag ? " selected" : ""}>Level ${l}</option>`).join("")}</select>`,
        { hint: L("DATENTRAEGER.Karten.LevelHinweis") })}
      ${feld("name", row(L("DATENTRAEGER.Karten.NameFeld"),
        `<input type="text" name="name" placeholder="${escapeHtml(standardName(vorschlag))}">`,
        { classes: "stacked", hint: L("DATENTRAEGER.Karten.NameHinweis") }))}`);

  const eingabe = await foundry.applications.api.DialogV2.wait({
    window: { title: L("DATENTRAEGER.Karten.Titel"), icon: "fa-solid fa-id-card" },
    position: { width: 480 },
    classes: DIALOG_CLASSES,
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const el = dialog.element;
      const f = el.querySelector("form")?.elements;
      if (!f) return;
      // The name placeholder follows the level; an existing card hides the name and changes the button.
      const anpassen = () => {
        const vorhanden = Boolean(f.karte?.value);
        el.querySelector("[data-feld='name']").hidden = vorhanden;
        f.name.placeholder = standardName(Number(f.level.value));
        const knopf = el.querySelector("[data-action='ok'] span") ?? el.querySelector("[data-action='ok']");
        if (knopf) knopf.textContent = L(vorhanden ? "DATENTRAEGER.Karten.OkSchreiben" : "DATENTRAEGER.Karten.Ok");
      };
      f.level.addEventListener("change", anpassen);
      f.karte?.addEventListener("change", () => {
        const hier = levelHier(f.karte.value);
        f.level.value = String(hier ?? vorschlag);
        anpassen();
      });
      anpassen();
    },
    buttons: [
      {
        action: "ok",
        label: L("DATENTRAEGER.Karten.Ok"),
        icon: "fa-solid fa-check",
        default: true,
        callback: (event, button) => {
          const f = button.form.elements;
          return { level: Number(f.level.value), name: f.name.value, karte: f.karte?.value || null };
        }
      },
      cancelButton()
    ]
  });
  if (!eingabe || typeof eingabe !== "object") return;
  if (!eingabe.karte) return zugangskarteAnlegen(page, eingabe);
  const items = await zugangHinzufuegen(eingabe.karte, page, eingabe.level);
  items[0]?.sheet?.render({ force: true });
  return items[0] ?? null;
}
