/**
 * Anfragen an den GM (Foundry User#query). Der Server leitet sie nur an den angefragten
 * Benutzer weiter und nennt ihm, wer fragt – ein Spieler kann sich nicht als jemand
 * anderes ausgeben. Die Antwort geht nur an den Fragenden zurück.
 *
 *  sicht          – „Wie sieht diese Seite für mich aus?“ (Geheimmodus)
 *  entschluesseln – „Hier ist mein Wurf“ – der GM prüft ihn selbst nach und trägt ein
 *  freigeben      – „Zeig allen, was ich entschlüsselt habe“
 */
import { MODUL_ID, SEITEN_TYP, QUERY, WURF_GUELTIG_MS } from "./konstanten.mjs";
import { werteWurfAus, zerfallStelle } from "./wurf.mjs";
import { oeffne, istFund } from "./geheim.mjs";
import { sichtFuer, versuchVon, zustandVon, wurfVon, istEigenerVersuch, istUebersetzen, wurfKey } from "./seite.mjs";
import { charakterVon, cordexVon } from "./leser.mjs";
import { fundeAktualisieren } from "./funde.mjs";
import { escapeHtml, luecken } from "./syntax.mjs";
import { DIALOG_CLASSES, dialogBody } from "./ui.mjs";

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

export function registriereAnfragen() {
  CONFIG.queries[QUERY.sicht] = beantworteSicht;
  CONFIG.queries[QUERY.entschluesseln] = beantworteEntschluesseln;
  CONFIG.queries[QUERY.freigeben] = beantworteFreigeben;
}

/** Der GM, der Anfragen beantwortet (oder null). */
export function antwortGM() {
  return game.users.activeGM ?? null;
}

async function seiteAus(uuid) {
  const page = await fromUuid(uuid);
  if (page?.documentName !== "JournalEntryPage" || page.type !== SEITEN_TYP || istFund(page)) {
    throw new Error(L("DATENTRAEGER.Anfrage.KeineSeite"));
  }
  return page;
}

function nurGM() {
  if (!game.user.isGM) throw new Error(L("DATENTRAEGER.Anfrage.NurGM"));
}

/* -------------------------------------------- */
/*  Beim GM                                     */
/* -------------------------------------------- */

async function beantworteSicht({ uuid, actorId = null }, { user }) {
  nurGM();
  const page = await seiteAus(uuid);
  let s;
  try {
    // actorId is only a suggestion – it counts only if the user owns that character.
    s = await sichtFuer(page, user, { actorId });
  } catch (err) {
    console.warn(`${MODUL_ID} | Could not build the view for ${user.name}`, err);
    throw new Error(L("DATENTRAEGER.Anfrage.GmOhneSchluessel"));
  }
  return { html: s.html, gesamt: s.gesamt, lesbar: s.lesbar, abgeschnitten: s.abgeschnitten, zerstoert: s.zerstoert, hinweis: s.hinweis, kopf: s.kopf ?? [] };
}

/** Den Duality-Wurf eines Spielers selbst nachprüfen – dem Spieler-Client wird nichts geglaubt. */
function pruefeWurf(messageId, user) {
  const nachricht = game.messages.get(messageId);
  if (!nachricht || nachricht.author?.id !== user.id) throw new Error(L("DATENTRAEGER.Entschluesseln.WurfFehlt"));
  if (Date.now() - (nachricht.timestamp ?? 0) > WURF_GUELTIG_MS) throw new Error(L("DATENTRAEGER.Entschluesseln.WurfAlt"));
  const DualityRoll = game.system?.api?.dice?.DualityRoll;
  const wurf = (nachricht.rolls ?? []).find(r => (DualityRoll ? r instanceof DualityRoll : "withHope" in r));
  if (!wurf?._evaluated) throw new Error(L("DATENTRAEGER.Entschluesseln.WurfFehlt"));
  const verbraucht = game.journal.contents.some(e => e.pages.some(p => p.getFlag(MODUL_ID, "versuch")?.messageId === messageId));
  if (verbraucht) throw new Error(L("DATENTRAEGER.Entschluesseln.WurfVerbraucht"));
  return wurf;
}

async function beantworteEntschluesseln({ uuid, messageId, actorId = null }, { user }) {
  nurGM();
  const page = await seiteAus(uuid);
  if (versuchVon(page)) throw new Error(L(wurfKey(page, "SchonVersucht")));
  const zustand = zustandVon(page);
  if (zustand.zerstoert) throw new Error(L("DATENTRAEGER.Entschluesseln.Zerstoert"));
  const actor = charakterVon(user, { bevorzugt: actorId });
  if (!actor) throw new Error(L("DATENTRAEGER.Entschluesseln.KeinCharakter"));

  const wurf = pruefeWurf(messageId, user);
  return versuchEintragen(page, {
    userId: user.id, actor, total: wurf.total, kritisch: wurf.isCritical, hope: wurf.withHope, messageId
  });
}

/**
 * Ergebnis eines Entschlüsselns eintragen – samt Folgen (zerstört, Zerfall, Preis).
 * Gemeinsam für den Wurf in Foundry und das Eintragen von Hand (Würfel am Tisch). Nur beim GM.
 * @param {JournalEntryPage} page
 * @param {{userId: string|null, actor: Actor, total: number, kritisch: boolean, hope: boolean,
 *          messageId?: string|null, vonHand?: boolean, geteilt?: boolean}} wurf
 */
export async function versuchEintragen(page, { userId, actor, total, kritisch, hope, messageId = null, vonHand = false, geteilt = false }) {
  nurGM();
  if (versuchVon(page)) throw new Error(L(wurfKey(page, "SchonVersucht")));
  const zustand = zustandVon(page);
  if (zustand.zerstoert) throw new Error(L("DATENTRAEGER.Entschluesseln.Zerstoert"));
  // Translate (0.7.0): only characters who read Cordex – checked here for rolls and results entered by hand.
  if (istUebersetzen(page) && cordexVon(actor) < 1) throw new Error(F("DATENTRAEGER.Uebersetzen.KeinCordexGM", { name: actor.name }));
  const { difficulty } = wurfVon(page);
  const { stufe, folge: moeglich } = werteWurfAus({ total, difficulty, kritisch, hope });

  const versuch = {
    stufe, userId, actorId: actor.id, actorName: actor.name,
    messageId, total, difficulty, zeit: Date.now(), geteilt: Boolean(geteilt), vonHand: Boolean(vonHand)
  };
  const flags = { versuch };
  let folge = null;
  const daten = await oeffne(page);

  if (moeglich === "zerstoert") {
    flags.zerstoert = true;
    folge = "zerstoert";
  } else if (moeglich === "zerfallen") {
    const nr = zerfallStelle(luecken(daten.text), stufe, zustand.zerfallen, Math.random, { total, difficulty });
    if (nr !== null) {
      flags.zerfallen = [...zustand.zerfallen, nr];
      folge = "zerfallen";
    }
  } else folge = moeglich;
  await page.update({ flags: { [MODUL_ID]: flags } });
  if (versuch.geteilt) await fundeAktualisieren(page);
  meldeGM(page, versuch, folge, daten);
  return { stufe, folge };
}

async function beantworteFreigeben({ uuid }, { user }) {
  nurGM();
  const page = await seiteAus(uuid);
  const versuch = versuchVon(page);
  if (!versuch || !istEigenerVersuch(versuch, user)) {
    throw new Error(L("DATENTRAEGER.Entschluesseln.NichtDein"));
  }
  if (!versuch.geteilt) {
    await page.setFlag(MODUL_ID, "versuch", { ...versuch, geteilt: true });
    await fundeAktualisieren(page);
  }
  return { geteilt: true };
}

/** Nur auf dem Schirm des GM: was passiert ist und – bei Success with Fear – der Preis. */
async function meldeGM(page, versuch, folge, daten) {
  if (folge === "preis") {
    const preis = daten.preis?.trim() ? daten.preis : `<p>${L(`DATENTRAEGER.Entschluesseln.Preis.${page.system.art}`)}</p>`;
    const html = await foundry.applications.ux.TextEditor.implementation.enrichHTML(preis, { relativeTo: page, secrets: true });
    const angabe = (titel, wert) => `<div><div class="mb-fact-label">${escapeHtml(titel)}</div><div class="mb-fact-value">${escapeHtml(wert)}</div></div>`;
    foundry.applications.api.DialogV2.prompt({
      window: { title: F("DATENTRAEGER.Entschluesseln.PreisTitel", { seite: page.name }), icon: "fa-solid fa-skull" },
      position: { width: 440 },
      classes: DIALOG_CLASSES,
      content: dialogBody(`<div class="mb-ticket mdcj-cost">
        <span class="mb-stamp">${escapeHtml(versuch.stufe)}</span>
        <div class="mdcj-rich">${html}</div>
        <div class="mb-facts">
          ${angabe(L("DATENTRAEGER.Entschluesseln.PreisWer"), versuch.actorName)}
          ${angabe(L("DATENTRAEGER.Entschluesseln.PreisWurf"), F("DATENTRAEGER.Entschluesseln.PreisGegen", { total: versuch.total, difficulty: versuch.difficulty }))}
        </div>
      </div>
      <p class="mb-desc"><i class="fa-solid fa-eye-slash" inert></i> ${escapeHtml(L("DATENTRAEGER.Entschluesseln.PreisNurDu"))}</p>`),
      ok: { label: L("DATENTRAEGER.Entschluesseln.Verstanden") },
      rejectClose: false
    });
    return;
  }
  const kopf = F(wurfKey(page, "GmMeldung"), { name: versuch.actorName, seite: page.name, stufe: versuch.stufe, total: versuch.total, difficulty: versuch.difficulty });
  const zusatz = folge ? ` ${L(`DATENTRAEGER.Entschluesseln.Folge.${folge}`)}` : "";
  ui.notifications.info(kopf + zusatz, { permanent: folge === "zerstoert" });
}
