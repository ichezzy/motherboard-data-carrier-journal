/**
 * Item „Datenträger“ als Beute (Phase 3): ein Daggerheart-Loot-Item, das auf seine Seite zeigt.
 * Im Item-Bogen erscheint der Knopf „Read Data Carrier“.
 *
 * Freischalten (0.5.2): Niemand bekommt das ganze Journal. Wer einen Datenträger einsteckt oder
 * liest, bekommt genau diese Seite (Observer) und das Journal nur „Limited“ – andere Seiten im
 * selben Journal bleiben zu. Der Browser des GM prüft vorher, ob der Spieler ihn wirklich hat.
 *
 * Automatic unlocking (0.6.2): as soon as a character carries the item – dragged onto the sheet,
 * picked up on the map, traded, however – its players can read the page. The first unlock moves
 * the journal into the player journal folder (setting), so it shows up where players look.
 */
import { MODUL_ID, SEITEN_TYP, QUERY } from "./konstanten.mjs";
import { geheimmodusAn, istFund } from "./geheim.mjs";
import { escapeHtml } from "./syntax.mjs";
import { ordnerId } from "./ordner.mjs";

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

/** Eigene Icons je Art (Comic-Stil; die weißen Silhouetten liegen in assets/icons/weiss/). */
const SYMBOL = {
  anthanen: `modules/${MODUL_ID}/assets/icons/anthanen.webp`,
  signal: `modules/${MODUL_ID}/assets/icons/signal.webp`,
  modul: `modules/${MODUL_ID}/assets/icons/modul.webp`
};

/** Icon der Art (für Item und Tile auf der Karte). */
export function symbolFuer(art) {
  return SYMBOL[art] ?? "icons/svg/book.svg";
}

/** Item-Typ für Beute: Daggerheart „loot“, sonst der erste, den das System kennt. */
export function lootTyp() {
  const typen = CONFIG.Item.dataModels ?? {};
  return "loot" in typen ? "loot" : Object.keys(typen)[0];
}

/** Daten für das Loot-Item, das auf die Seite zeigt – gleich für Beute-Knopf und Einstecken auf der Karte. */
export function beuteDaten(page) {
  return {
    name: page.name,
    type: lootTyp(),
    img: page.system.bild || symbolFuer(page.system.art),
    system: { description: `<p>${escapeHtml(L(`DATENTRAEGER.Beute.Beschreibung.${page.system.art}`))}</p><p>@UUID[${page.uuid}]{${escapeHtml(page.name)}}</p>` },
    flags: { [MODUL_ID]: { seite: page.uuid } }
  };
}

/** Ohne Geheimmodus kann ein Spieler den ganzen Text über die Konsole lesen – daran erinnern. */
export function warneOhneGeheimmodus() {
  if (!geheimmodusAn()) ui.notifications.warn("DATENTRAEGER.Beute.OhneGeheimmodus", { localize: true });
}

/** Unlocks run one after another, so two triggers for the same item can't race each other. */
let reihe = Promise.resolve();

/**
 * Einem Spieler genau diese Seite freischalten (nur GM): Seite „Observer“, Journal mindestens „Limited“.
 * The first unlock also moves the journal into the player journal folder, if one is set.
 * @returns {Promise<boolean>}  true, wenn sich etwas geändert hat
 */
export function freischalten(page, user) {
  const lauf = reihe.then(() => freischaltenJetzt(page, user));
  reihe = lauf.catch(() => {});
  return lauf;
}

async function freischaltenJetzt(page, user) {
  if (!game.user.isGM || !page || !user || user.isGM) return false;
  const { LIMITED, OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
  const journal = page.parent;
  const journalDaten = {};
  if (journal.getUserLevel(user) < LIMITED) journalDaten[`ownership.${user.id}`] = LIMITED;
  const seiteNeu = page.getUserLevel(user) < OBSERVER;
  if (!seiteNeu && foundry.utils.isEmpty(journalDaten)) return false;

  // Inbox: only once per journal, so the GM can move it somewhere else afterwards.
  const inbox = ordnerId("JournalEntry");
  if (inbox && !journal.getFlag(MODUL_ID, "inbox")) {
    if (journal.folder?.id !== inbox) journalDaten.folder = inbox;
    journalDaten[`flags.${MODUL_ID}.inbox`] = true;
  }

  if (!foundry.utils.isEmpty(journalDaten)) await journal.update(journalDaten);
  if (seiteNeu) await page.update({ [`ownership.${user.id}`]: OBSERVER });
  ui.notifications.info(F("DATENTRAEGER.Freischalten.Gm", { name: user.name, seite: page.name }));
  return true;
}

/** Players (not GMs) who own this actor. */
function spielerVon(actor) {
  const besitzer = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  return game.users.filter(u => !u.isGM && actor.testUserPermission(u, besitzer));
}

/** The data carrier page an item points to – or null if it is gone or no data carrier. */
async function seiteVonItem(item) {
  const uuid = item?.getFlag?.(MODUL_ID, "seite");
  if (!uuid) return null;
  const page = await fromUuid(uuid).catch(() => null);
  return page?.documentName === "JournalEntryPage" && page.type === SEITEN_TYP && !istFund(page) ? page : null;
}

/**
 * Unlock every data carrier this actor carries for all its players (0.6.2).
 * Only the active GM does this, so two GMs online don't do it twice.
 * @param {Actor} actor
 * @param {Iterable<Item>} [items]  just these items (default: the whole inventory)
 */
export async function freischaltenFuerActor(actor, items = actor?.items) {
  if (!actor || !game.users.activeGM?.isSelf) return;
  const spieler = spielerVon(actor);
  if (!spieler.length) return;
  for (const item of items ?? []) {
    const page = await seiteVonItem(item);
    if (!page) continue;
    for (const user of spieler) await freischalten(page, user);
  }
}

/** Hooks for automatic unlocking. Items received while no GM was online get unlocked at the GM's next login. */
function registriereAutomatik() {
  const fehler = err => console.error(`${MODUL_ID} | Automatic unlock failed`, err);
  Hooks.on("createItem", item => {
    if (item.parent?.documentName === "Actor") freischaltenFuerActor(item.parent, [item]).catch(fehler);
  });
  Hooks.on("updateActor", (actor, changes) => {
    if ("ownership" in changes) freischaltenFuerActor(actor).catch(fehler);
  });
  Hooks.once("ready", async () => {
    if (!game.users.activeGM?.isSelf) return;
    for (const actor of game.actors) await freischaltenFuerActor(actor).catch(fehler);
  });
}

/**
 * Seite öffnen. Fehlt dem Spieler das Recht, fragt sein Browser erst den GM (der prüft nach).
 * @param {{name: string, daten: object}|null} anfrage
 */
export async function seiteOeffnen(page, anfrage = null) {
  if (!page.testUserPermission(game.user, "OBSERVER") && anfrage) {
    const gm = game.users.activeGM;
    if (!gm) return ui.notifications.warn("DATENTRAEGER.Anfrage.KeinGM", { localize: true });
    try {
      await gm.query(anfrage.name, anfrage.daten, { timeout: 15000 });
    } catch (err) {
      return ui.notifications.error(err.message);
    }
  }
  page.parent.sheet.render({ force: true, pageId: page.id });
}

/** Beim GM: Hat ein Charakter dieses Spielers das Loot-Item zu dieser Seite? Dann freischalten. */
async function beantworteLesenBeute({ uuid }, { user }) {
  if (!game.user.isGM) throw new Error(L("DATENTRAEGER.Anfrage.NurGM"));
  const page = await fromUuid(uuid);
  if (page?.documentName !== "JournalEntryPage" || page.type !== SEITEN_TYP || istFund(page)) {
    throw new Error(L("DATENTRAEGER.Anfrage.KeineSeite"));
  }
  const besitzer = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  const hat = game.actors.some(a => a.testUserPermission(user, besitzer)
    && a.items.some(i => i.getFlag(MODUL_ID, "seite") === uuid));
  if (!hat) throw new Error(L("DATENTRAEGER.Freischalten.NichtDein"));
  await freischalten(page, user);
  return { ok: true };
}

/** The loot item in the world that points to this page – or undefined. */
export const beuteVon = page => game.items.find(i => i.getFlag(MODUL_ID, "seite") === page.uuid);

/** Legt das Beute-Item an (nur GM), im eingestellten Ordner, und öffnet es. Gibt es schon eins, öffnet es nur dieses. */
export async function beuteAnlegen(page) {
  if (!game.user.isGM) return;
  const vorhanden = beuteVon(page);
  if (vorhanden) {
    vorhanden.sheet?.render({ force: true });
    return vorhanden;
  }
  const item = await CONFIG.Item.documentClass.create({ ...beuteDaten(page), folder: ordnerId("Item") });
  warneOhneGeheimmodus();
  item?.sheet?.render({ force: true });
  return item;
}

/** Knopf „Read Data Carrier“ in Item-Bögen, deren Item auf eine Seite zeigt. */
export function registriereBeute() {
  CONFIG.queries[QUERY.lesenBeute] = beantworteLesenBeute;
  registriereAutomatik();
  Hooks.on("renderItemSheetV2", (app, element) => {
    const uuid = app.document?.getFlag?.(MODUL_ID, "seite");
    if (!uuid || element.querySelector(".dt-beute-lesen")) return;
    // The button in the Motherboard UI look: the kit's root class on a small wrapper.
    const leiste = document.createElement("div");
    leiste.className = "mdcj-ui dt-beute-lesen";
    const knopf = document.createElement("button");
    knopf.type = "button";
    knopf.className = "mb-btn is-wide";
    knopf.innerHTML = `<i class="fa-solid fa-compact-disc" inert></i> ${escapeHtml(L("DATENTRAEGER.Beute.Lesen"))}`;
    leiste.append(knopf);
    knopf.addEventListener("click", async event => {
      event.preventDefault();
      const page = await fromUuid(uuid);
      if (!page) return ui.notifications.warn("DATENTRAEGER.Beute.Fehlt", { localize: true });
      await seiteOeffnen(page, { name: QUERY.lesenBeute, daten: { uuid } });
    });
    // Below picture and name: Daggerheart's window buttons float over the top of the sheet.
    const kopf = element.querySelector(".item-sheet-header");
    if (kopf) kopf.after(leiste);
    else (element.querySelector(".window-content") ?? element).prepend(leiste);
  });
}
