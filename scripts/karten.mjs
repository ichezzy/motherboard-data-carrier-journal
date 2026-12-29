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
import { DIALOG_CLASSES, cancelButton, dialogBody, keys, row } from "./ui.mjs";
import { traegerWerte } from "./werte.mjs";
import {
  KARTEN_LEVEL, istGesperrt, kartenRechte, mitRecht, mitSperre, netzName, oeffnetSeite, ohneRecht, rechteVonKarten, rechtSchluessel
} from "./zugangsrechte.mjs";

export { KARTEN_LEVEL };

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

export function kartenSymbol(level) {
  return `modules/${MODUL_ID}/assets/icons/keycard-${KARTEN_LEVEL.includes(level) ? level : 1}.webp`;
}

export function registriereKarten() {
  // Changes (new rights, a block) show at once: every client redraws its open data carriers (0.9.0).
  game.settings.register(MODUL_ID, "zugangskarten", {
    scope: "world", config: false, type: Object, default: {},
    onChange: () => Hooks.callAll(`${MODUL_ID}.karten`)
  });
}

/** Alle ausgestellten Karten: { kennung: { rechte: [{ seite, level }] } } (old form: { level, seite }) */
function register() {
  return game.settings.get(MODUL_ID, "zugangskarten") ?? {};
}

/** Every network a CTC Module in this world names (0.9.0), for the edit window's suggestions. */
export function bekannteNetze() {
  const netze = new Map();
  for (const page of game.journal.contents.flatMap(e => e.pages.contents)) {
    if (page.type !== SEITEN_TYP) continue;
    const roh = String(page.system?.netz ?? "").trim().replace(/\s+/g, " ");
    if (roh && !netze.has(netzName(roh))) netze.set(netzName(roh), roh);
  }
  return [...netze.values()].sort((a, b) => a.localeCompare(b, game.i18n.lang));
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

/**
 * Default card name: "Reminder – Access Card Level 2 · C-1425", "Cyware Technologies – Access Card Level 2",
 * "Master Access Card Level 3"; with several rights "Access Card · 3 data carriers".
 */
function kartenTitel(rechte) {
  if (!rechte.length) return L("DATENTRAEGER.Karten.NameLeer");
  if (rechte.length !== 1) return F("DATENTRAEGER.Karten.NameMehrere", { anzahl: rechte.length });
  const [r] = rechte;
  if (r.alle) return F("DATENTRAEGER.Karten.NameAlle", { level: r.level });
  if (r.netz) return F("DATENTRAEGER.Karten.Name", { level: r.level, seite: r.netz });
  const { name, serial } = seitenInfo(r.seite);
  const titel = F("DATENTRAEGER.Karten.Name", { level: r.level, seite: name });
  return serial ? `${titel} · ${serial}` : titel;
}

/** One right in words: a sentence when it is the card's only right, a list line otherwise. */
function rechtText(r, { satz }) {
  const { level } = r;
  if (r.alle) return F(satz ? "DATENTRAEGER.Karten.BeschreibungAlle" : "DATENTRAEGER.Karten.RechtAlle", { level });
  if (r.netz) return F(satz ? "DATENTRAEGER.Karten.BeschreibungNetz" : "DATENTRAEGER.Karten.RechtNetz", { level, netz: r.netz });
  const { name, serial } = seitenInfo(r.seite);
  if (satz) return F(serial ? "DATENTRAEGER.Karten.BeschreibungSerial" : "DATENTRAEGER.Karten.Beschreibung", { level, seite: name, serial });
  return F(serial ? "DATENTRAEGER.Karten.Recht" : "DATENTRAEGER.Karten.RechtOhneSerial", { seite: name, serial, level });
}

/** The card's description: one sentence for one right, a list for several. */
function kartenBeschreibung(rechte) {
  if (!rechte.length) return `<p>${escapeHtml(L("DATENTRAEGER.Karten.BeschreibungLeer"))}</p>`;
  if (rechte.length === 1) return `<p>${escapeHtml(rechtText(rechte[0], { satz: true }))}</p>`;
  const zeilen = rechte.map(r => `<li>${escapeHtml(rechtText(r, { satz: false }))}</li>`);
  return `<p>${escapeHtml(L("DATENTRAEGER.Karten.BeschreibungListe"))}</p><ul>${zeilen.join("")}</ul>`;
}

/** What a right opens, for the notification: "“Gate Control”", "Network “Cyware”", "Every CTC Module". */
function zielText(r) {
  if (r.alle) return L("DATENTRAEGER.Karten.ZielAlle");
  if (r.netz) return F("DATENTRAEGER.Karten.ZielNetz", { netz: r.netz });
  return F("DATENTRAEGER.Karten.ZielSeite", { seite: seitenInfo(r.seite).name });
}

/** The right the dialog means (0.9.0): this module, its network (if it names one) or every CTC Module. */
function rechtFuer(page, umfang, level) {
  const netz = String(page.system?.netz ?? "").trim().replace(/\s+/g, " ");
  if (umfang === "alle") return { alle: true, level };
  if (umfang === "netz" && netz) return { netz, level };
  return { seite: page.uuid, level };
}

/** The page in short, for oeffnetSeite(). */
const seiteKurz = page => ({ uuid: page.uuid, art: page.system?.art, netz: page.system?.netz });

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
 * @returns {{kennung: string, name: string, halter: string[], traeger: {name: string, img: string}[],
 *            rechte: {seite: string, level: number}[]}[]}  halter = where it lies, traeger = the characters who carry it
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
  const traeger = items => [...new Map(items.filter(i => i.parent?.documentName === "Actor")
    .map(i => [i.parent.id, { name: i.parent.name, img: i.parent.img }])).values()];
  return [...je].map(([kennung, items]) => ({
    kennung,
    traeger: traeger(items),
    name: items[0].name,
    bild: items[0].img,
    gesperrt: istGesperrt(alle[kennung]),
    halter: [...new Set(items.map(i => (i.parent?.documentName === "Actor" ? i.parent.name : L("DATENTRAEGER.Karten.Lager"))))],
    rechte: kartenRechte(alle[kennung])
  })).sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
}

/**
 * Karte ausstellen (nur GM): Eintrag im Register, Loot-Item im eingestellten Ordner.
 * @param {{level: number, name?: string, umfang?: "seite"|"netz"|"alle"}} optionen  umfang: what it opens (0.9.0)
 */
export async function zugangskarteAnlegen(page, { level, name = "", umfang = "seite" } = {}) {
  if (!game.user.isGM || page?.type !== SEITEN_TYP || !KARTEN_LEVEL.includes(level)) return null;
  const karte = foundry.utils.randomID();
  const eintrag = mitRecht(null, rechtFuer(page, umfang, level));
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
 * Write one more right onto a card (nur GM) – this data carrier, its network or every CTC Module – or give
 * a right it already has a new level. Every copy of the card gets the new description; a name or picture
 * the GM didn't change follows the card's content.
 * @returns {Promise<Item[]>}  the card's items
 */
export async function zugangHinzufuegen(kennung, page, level, umfang = "seite") {
  const alle = foundry.utils.deepClone(register());
  if (!game.user.isGM || page?.type !== SEITEN_TYP || !KARTEN_LEVEL.includes(level) || !Object.hasOwn(alle, kennung)) return [];
  const vorher = kartenRechte(alle[kennung]);
  const recht = rechtFuer(page, umfang, level);
  alle[kennung] = mitRecht(alle[kennung], recht);
  await game.settings.set(MODUL_ID, "zugangskarten", alle);

  const nachher = kartenRechte(alle[kennung]);
  const items = await karteNachziehen(kennung, vorher, nachher);
  ui.notifications.info(F("DATENTRAEGER.Karten.Hinzugefuegt", { ziel: zielText(recht), karte: items[0]?.name ?? kartenTitel(nachher), level }));
  return items;
}

/**
 * After the card's rights changed: every copy gets the new description; a name or picture the GM
 * didn't change follows the card's content.
 * @returns {Promise<Item[]>}  the card's items
 */
async function karteNachziehen(kennung, vorher, nachher) {
  const [altTitel, neuTitel] = [kartenTitel(vorher), kartenTitel(nachher)];
  const [altBild, neuBild] = [kartenSymbol(hoechstes(vorher)), kartenSymbol(hoechstes(nachher))];
  const items = kartenItems(kennung);
  for (const item of items) {
    const update = { "system.description": kartenBeschreibung(nachher) };
    if (item.name === altTitel) update.name = neuTitel;
    if (item.img === altBild) update.img = neuBild;
    await item.update(update);
  }
  return items;
}

/* -------------------------------------------- */
/*  Access Cards window (0.9.0)                 */
/* -------------------------------------------- */

/** Change one card's register entry (GM only). @returns {Promise<{vorher, nachher}|null>} its rights before and after */
async function eintragAendern(kennung, aendern) {
  const alle = foundry.utils.deepClone(register());
  if (!game.user.isGM || !Object.hasOwn(alle, kennung)) return null;
  const vorher = kartenRechte(alle[kennung]);
  alle[kennung] = aendern(alle[kennung]);
  await game.settings.set(MODUL_ID, "zugangskarten", alle);
  return { vorher, nachher: kartenRechte(alle[kennung]) };
}

/** A right of the card gets another level (key from rechtSchluessel). */
export async function rechtLevelSetzen(kennung, schluessel, level) {
  if (!KARTEN_LEVEL.includes(level)) return;
  const recht = kartenRechte(register()[kennung]).find(r => rechtSchluessel(r) === schluessel);
  if (!recht || recht.level === level) return;
  const geaendert = await eintragAendern(kennung, eintrag => mitRecht(eintrag, { ...recht, level }));
  if (geaendert) await karteNachziehen(kennung, geaendert.vorher, geaendert.nachher);
}

/** Take a right off the card. */
export async function rechtEntfernen(kennung, schluessel) {
  const geaendert = await eintragAendern(kennung, eintrag => ohneRecht(eintrag, schluessel));
  if (geaendert) await karteNachziehen(kennung, geaendert.vorher, geaendert.nachher);
}

/** Block a card – it opens nothing, everywhere, at once – or unblock it. The item stays as it is. */
export async function karteSperren(kennung, gesperrt) {
  const geaendert = await eintragAendern(kennung, eintrag => mitSperre(eintrag, gesperrt));
  if (!geaendert) return;
  const karte = kartenItems(kennung)[0]?.name ?? kartenTitel(geaendert.nachher);
  ui.notifications.info(F(gesperrt ? "DATENTRAEGER.Karten.GesperrtMeldung" : "DATENTRAEGER.Karten.EntsperrtMeldung", { karte }));
}

/** A right for the window: what it opens in words, a second line, an icon. */
function rechtAnzeige(r) {
  if (r.alle) return { text: L("DATENTRAEGER.Karten.ZielAlle"), zusatz: L("DATENTRAEGER.Karten.ArtAlle"), icon: "fa-crown" };
  if (r.netz) return { text: r.netz, zusatz: L("DATENTRAEGER.Karten.ArtNetz"), icon: "fa-network-wired" };
  const { name, serial } = seitenInfo(r.seite);
  return { text: name, zusatz: serial ?? "", icon: "fa-microchip" };
}

/**
 * The Access Cards window's cards: every card still somewhere as an item, what each right opens in words.
 * The ones somebody carries come first – those can turn up at a door.
 */
export function kartenUebersicht() {
  const karten = ausgestellteKarten().sort((a, b) => Boolean(b.traeger.length) - Boolean(a.traeger.length));
  return karten.map(k => ({
    ...k,
    level: hoechstes(k.rechte),
    rechte: k.rechte.map(r => ({ level: r.level, schluessel: rechtSchluessel(r), ...rechtAnzeige(r) }))
  }));
}

/** Open the Access Cards window (or bring it forward). */
export function oeffneKartenFenster() {
  const offen = foundry.applications.instances.get("datentraeger-karten");
  const menu = game.settings.menus.get(`${MODUL_ID}.kartenFenster`);
  if (offen) offen.render({ force: true });
  else if (menu?.type) new menu.type().render({ force: true });
}

/* -------------------------------------------- */
/*  Dialog                                      */
/* -------------------------------------------- */

/**
 * Dialog „Access Card“ for one data carrier: the card itself, as it will be – and below it a new card or
 * one the group already has, what it opens (this module, its network, every CTC Module), the level (the
 * page's highest preselected – or what the chosen card already opens) and a name for a new card.
 */
export async function kartenDialog(page) {
  if (!game.user.isGM || page?.type !== SEITEN_TYP) return;
  let vorschlag = 1;
  try {
    vorschlag = hoechstesLevel((await oeffne(page)).text) || 1;
  } catch { /* Secret Mode without the key: no suggestion, Level 1 */ }
  const karten = ausgestellteKarten();
  const istModul = page.system?.art === "modul";
  const netz = String(page.system?.netz ?? "").trim().replace(/\s+/g, " ");
  // The level a card has for exactly this right – and the highest it opens on this page in any way.
  const levelFuer = (kennung, umfang) => {
    const schluessel = rechtSchluessel(rechtFuer(page, umfang, 1));
    return karten.find(k => k.kennung === kennung)?.rechte.find(r => rechtSchluessel(r) === schluessel)?.level ?? null;
  };
  const levelHier = kennung => {
    const levels = (karten.find(k => k.kennung === kennung)?.rechte ?? []).filter(r => oeffnetSeite(r, seiteKurz(page))).map(r => r.level);
    return levels.length ? Math.max(...levels) : null;
  };

  const kartenOptionen = karten.map(k => {
    const hier = levelHier(k.kennung);
    const zusatz = [k.halter.join(", "), hier ? F("DATENTRAEGER.Karten.SchonDrauf", { level: hier }) : "",
      k.gesperrt ? L("DATENTRAEGER.Karten.GesperrtKurz") : ""].filter(Boolean).join(" · ");
    return `<option value="${escapeHtml(k.kennung)}">${escapeHtml(k.name)} (${escapeHtml(zusatz)})</option>`;
  }).join("");
  const umfaenge = istModul
    ? [{ value: "seite", label: L("DATENTRAEGER.Karten.UmfangSeite"), sub: page.name, tip: page.name, icon: "fa-microchip", checked: true },
      ...(netz ? [{ value: "netz", label: L("DATENTRAEGER.Karten.UmfangNetz"), sub: netz, tip: netz, icon: "fa-network-wired" }] : []),
      { value: "alle", label: L("DATENTRAEGER.Karten.UmfangAlle"), sub: L("DATENTRAEGER.Karten.UmfangAlleZusatz"), icon: "fa-crown" }]
    : [];
  const feld = (name, html) => `<div class="dt-feld" data-feld="${name}">${html}</div>`;
  const content = dialogBody(`
      <div class="mdcj-keycard" data-level="${vorschlag}">
        <span class="mdcj-keycard-chip" aria-hidden="true"></span>
        <div class="mb-grow" aria-live="polite">
          <p class="mdcj-keycard-name"></p>
          <p class="mdcj-keycard-opens"></p>
          <p class="mdcj-keycard-holder"></p>
        </div>
        <span class="mb-stamp is-small" hidden>${escapeHtml(L("DATENTRAEGER.Karten.GesperrtKurz"))}</span>
      </div>
      ${karten.length ? row(L("DATENTRAEGER.Karten.Karte"),
        `<select name="karte"><option value="">${escapeHtml(L("DATENTRAEGER.Karten.KarteNeu"))}</option>${kartenOptionen}</select>`,
        { classes: "stacked", hint: L("DATENTRAEGER.Karten.KarteHinweis") }) : ""}
      ${umfaenge.length ? row(L("DATENTRAEGER.Karten.Umfang"), keys("umfang", umfaenge),
        { classes: "stacked", fields: "mdcj-keys mdcj-scope-keys", hint: L(netz ? "DATENTRAEGER.Karten.UmfangHinweis" : "DATENTRAEGER.Karten.UmfangHinweisOhneNetz") }) : ""}
      ${row(L("DATENTRAEGER.Karten.Level"),
        keys("level", KARTEN_LEVEL.map(l => ({ value: String(l), label: `Level ${l}`, checked: l === vorschlag }))),
        { classes: "stacked", fields: "mdcj-keys", hint: L("DATENTRAEGER.Karten.LevelHinweis") })}
      ${feld("name", row(L("DATENTRAEGER.Karten.NameFeld"), `<input type="text" name="name">`,
        { classes: "stacked", hint: L("DATENTRAEGER.Karten.NameHinweis") }))}`);

  const lies = f => ({ level: Number(f.level.value), name: f.name.value, karte: f.karte?.value || null, umfang: f.umfang?.value ?? "seite" });
  const eingabe = await foundry.applications.api.DialogV2.wait({
    window: { title: F("DATENTRAEGER.Karten.Titel", { seite: page.name }), icon: "fa-solid fa-id-card" },
    position: { width: 500 },
    classes: DIALOG_CLASSES,
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const el = dialog.element;
      const f = el.querySelector("form")?.elements;
      const bild = el.querySelector(".mdcj-keycard");
      if (!f || !bild) return;
      // The card shows what the form says; an existing card hides the name field and changes the button.
      const anpassen = () => {
        const e = lies(f);
        const recht = rechtFuer(page, e.umfang, e.level);
        const alt = karten.find(k => k.kennung === e.karte);
        const auto = kartenTitel([recht]);
        // A card is as strong as the highest right on it once this one is written.
        bild.dataset.level = hoechstes(alt ? [...alt.rechte.filter(r => rechtSchluessel(r) !== rechtSchluessel(recht)), recht] : [recht]);
        bild.classList.toggle("is-blocked", Boolean(alt?.gesperrt));
        bild.querySelector(".mb-stamp").hidden = !alt?.gesperrt;
        bild.querySelector(".mdcj-keycard-name").textContent = (alt?.name ?? (e.name.trim() || auto)).replace(/([A-Z])-(\d)/g, "$1\u2011$2");
        bild.querySelector(".mdcj-keycard-opens").textContent = `${zielText(recht)} · ${F("DATENTRAEGER.Karten.BisLevel", { level: e.level })}`;
        bild.querySelector(".mdcj-keycard-holder").textContent = alt ? alt.halter.join(", ") : "";
        el.querySelector("[data-feld='name']").hidden = Boolean(alt);
        f.name.placeholder = auto;
        const knopf = el.querySelector("[data-action='ok'] span") ?? el.querySelector("[data-action='ok']");
        if (knopf) knopf.textContent = L(alt ? "DATENTRAEGER.Karten.OkSchreiben" : "DATENTRAEGER.Karten.Ok");
      };
      // Another card or scope: the level that card already has for it – else the page's suggestion.
      el.querySelector("form").addEventListener("input", event => {
        if (["karte", "umfang"].includes(event.target.name)) {
          f.level.value = String((f.karte?.value && levelFuer(f.karte.value, lies(f).umfang)) || vorschlag);
        }
        anpassen();
      });
      anpassen();
    },
    buttons: [
      {
        action: "ok",
        label: L("DATENTRAEGER.Karten.Ok"),
        icon: "fa-solid fa-id-card",
        default: true,
        callback: (event, button) => lies(button.form.elements)
      },
      ...(karten.length ? [{ action: "verwalten", label: L("DATENTRAEGER.Karten.Verwalten"), type: "button" }] : []),
      cancelButton()
    ]
  });
  if (eingabe === "verwalten") return oeffneKartenFenster();
  if (!eingabe || typeof eingabe !== "object") return;
  if (!eingabe.karte) return zugangskarteAnlegen(page, eingabe);
  const items = await zugangHinzufuegen(eingabe.karte, page, eingabe.level, eingabe.umfang);
  items[0]?.sheet?.render({ force: true });
  return items[0] ?? null;
}
