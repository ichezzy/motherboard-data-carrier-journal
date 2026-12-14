/**
 * Ergebnis von Hand eintragen (0.5.1): für Würfel am Tisch. Der GM wählt den Charakter, trägt
 * Gesamtwert und Hope/Fear ein – das Modul behandelt es wie einen Entschlüsseln-Wurf in Foundry,
 * mit denselben Folgen (zerstört, Zerfall, Preis) und demselben „Für alle freigeben“.
 */
import { spielerCharaktere, cordexVon } from "./leser.mjs";
import { versuchEintragen } from "./anfragen.mjs";
import { versuchVon, zustandVon, wurfVon, istUebersetzen } from "./seite.mjs";
import { escapeHtml } from "./syntax.mjs";
import { DIALOG_CLASSES, cancelButton, dialogBody, help, pill, row } from "./ui.mjs";

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

/** Zu welchem Spieler gehört dieser Charakter? (für „nur er sieht es, bis er freigibt“) */
function spielerVon(actor) {
  return game.users.find(u => !u.isGM && u.character?.id === actor.id) ?? null;
}

export async function vonHandDialog(page) {
  if (!game.user.isGM) return;
  if (versuchVon(page)) return ui.notifications.warn("DATENTRAEGER.VonHand.SchonVersucht", { localize: true });
  if (zustandVon(page).zerstoert) return ui.notifications.warn("DATENTRAEGER.Entschluesseln.Zerstoert", { localize: true });
  // Translate (0.7.0): only characters who read Cordex.
  const uebersetzen = istUebersetzen(page);
  const charaktere = spielerCharaktere().filter(a => !uebersetzen || cordexVon(a) >= 1);
  if (!charaktere.length) {
    return ui.notifications.warn(uebersetzen ? "DATENTRAEGER.Uebersetzen.KeinUebersetzer" : "DATENTRAEGER.Markieren.KeineCharaktere", { localize: true });
  }

  const { trait, difficulty } = wurfVon(page);
  const optionen = charaktere.map(a => {
    const spieler = spielerVon(a);
    const cordex = uebersetzen ? ` · Cordex ${cordexVon(a)}` : "";
    return `<option value="${a.id}">${escapeHtml(a.name)}${spieler ? ` (${escapeHtml(spieler.name)})` : ""}${cordex}</option>`;
  }).join("");

  const content = dialogBody(`
      <p class="mb-desc mdcj-lead">${escapeHtml(F("DATENTRAEGER.VonHand.Wurf", { trait: L(`DATENTRAEGER.Trait.${trait}`), difficulty }))}
        ${help(L("DATENTRAEGER.VonHand.Hinweis"))}</p>
      ${row(L("DATENTRAEGER.VonHand.Charakter"), `<select name="actor">${optionen}</select>`)}
      ${row(L("DATENTRAEGER.VonHand.Total"), `<input type="number" name="total" min="1" max="60" step="1" required autofocus>`)}
      ${row(L("DATENTRAEGER.VonHand.Ausgang"), `
        <select name="ausgang">
          <option value="hope">${L("DATENTRAEGER.VonHand.MitHope")}</option>
          <option value="fear">${L("DATENTRAEGER.VonHand.MitFear")}</option>
          <option value="kritisch">${L("DATENTRAEGER.VonHand.Kritisch")}</option>
        </select>`, { hint: L("DATENTRAEGER.VonHand.AusgangHinweis") })}
      <div class="form-fields mb-choice mdcj-pills">${pill("geteilt", L("DATENTRAEGER.VonHand.Teilen"))}</div>`);

  const eingabe = await foundry.applications.api.DialogV2.wait({
    window: { title: L("DATENTRAEGER.VonHand.Titel"), icon: "fa-solid fa-hand" },
    position: { width: 440 },
    classes: DIALOG_CLASSES,
    content,
    rejectClose: false,
    buttons: [
      {
        action: "ok",
        label: L("DATENTRAEGER.VonHand.Ok"),
        icon: "fa-solid fa-check",
        default: true,
        callback: (event, button) => {
          const f = button.form.elements;
          return {
            actorId: f.actor.value,
            total: Math.round(Number(f.total.value)),
            ausgang: f.ausgang.value,
            geteilt: f.geteilt.checked
          };
        }
      },
      cancelButton()
    ]
  });
  if (!eingabe || typeof eingabe !== "object") return;
  if (!Number.isFinite(eingabe.total) || eingabe.total < 1) {
    return ui.notifications.warn("DATENTRAEGER.VonHand.KeinTotal", { localize: true });
  }
  const actor = game.actors.get(eingabe.actorId);
  if (!actor) return;

  let ergebnis;
  try {
    // Die Meldung (bzw. der Preis-Dialog) kommt aus versuchEintragen – wie beim Wurf in Foundry.
    ergebnis = await versuchEintragen(page, {
      userId: spielerVon(actor)?.id ?? null,
      actor,
      total: eingabe.total,
      kritisch: eingabe.ausgang === "kritisch",
      hope: eingabe.ausgang !== "fear",
      vonHand: true,
      geteilt: eingabe.geteilt
    });
  } catch (err) {
    return ui.notifications.error(err.message);
  }
  await ergebnisFluestern(page, actor, eingabe.total, ergebnis);
}

/**
 * The players who own the character learn their result: a whisper to them (and the GMs),
 * so a result entered by hand doesn't go unnoticed (0.6.0).
 */
async function ergebnisFluestern(page, actor, total, { stufe, folge }) {
  const besitzer = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  const empfaenger = game.users.filter(u => u.isGM || actor.testUserPermission(u, besitzer)).map(u => u.id);
  const { difficulty } = wurfVon(page);
  const zeile = F("DATENTRAEGER.VonHand.Chat", { name: actor.name, seite: page.name, stufe, total, difficulty });
  // Same consequence line a player sees after a roll in Foundry (the cost itself stays with the GM).
  const folgeText = folge ? F(`DATENTRAEGER.Entschluesseln.Ergebnis.${folge}`, { stufe }) : "";
  const ChatMessage = foundry.documents.ChatMessage?.implementation ?? globalThis.ChatMessage;
  try {
    await ChatMessage.create({
      content: `<p>${escapeHtml(zeile)}</p>${folgeText ? `<p>${escapeHtml(folgeText)}</p>` : ""}`,
      whisper: empfaenger,
      speaker: ChatMessage.getSpeaker({ actor })
    });
  } catch (err) {
    console.warn("motherboard-data-carrier-journal | Could not whisper the result", err);
  }
}
