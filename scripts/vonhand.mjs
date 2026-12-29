/**
 * Ergebnis von Hand eintragen (0.5.1): für Würfel am Tisch. Der GM wählt den Charakter, trägt
 * Gesamtwert und Hope/Fear ein – das Modul behandelt es wie einen Entschlüsseln-Wurf in Foundry,
 * mit denselben Folgen (zerstört, Zerfall, Preis) und demselben „Für alle freigeben“.
 */
import { spielerCharaktere, cordexVon } from "./leser.mjs";
import { versuchEintragen } from "./anfragen.mjs";
import { versuchVon, zustandVon, wurfVon, istUebersetzen, vorhersage } from "./seite.mjs";
import { escapeHtml } from "./syntax.mjs";
import { werteWurfAus } from "./wurf.mjs";
import { shortNames } from "./next-step.mjs";
import { DIALOG_CLASSES, cancelButton, dialogBody, keys, pill, row, screen } from "./ui.mjs";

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
  const gegen = F("DATENTRAEGER.VonHand.Wurf", { trait: L(`DATENTRAEGER.Trait.${trait}`), difficulty });
  const rechne = await vorhersage(page);
  // Whoever can open the page has most likely rolled.
  const vorwahl = charaktere.find(a => {
    const spieler = spielerVon(a);
    return spieler && page.testUserPermission(spieler, "OBSERVER");
  }) ?? charaktere[0];
  const kurz = shortNames(charaktere.map(a => a.name));
  const wer = keys("actor", charaktere.map((a, i) => ({
    value: a.id, label: kurz[i], img: a.img, checked: a === vorwahl,
    sub: uebersetzen ? `Cordex ${cordexVon(a)}` : "",
    tip: [a.name, spielerVon(a)?.name].filter(Boolean).join(" · ")
  })));
  const wuerfel = keys("ausgang", [
    { value: "hope", label: L("DATENTRAEGER.VonHand.MitHope"), checked: true },
    { value: "fear", label: L("DATENTRAEGER.VonHand.MitFear") },
    { value: "kritisch", label: L("DATENTRAEGER.VonHand.Kritisch") }
  ]);

  const content = dialogBody(`
      ${row(L("DATENTRAEGER.VonHand.Charakter"), wer,
        { hint: L("DATENTRAEGER.VonHand.Hinweis"), classes: "stacked", fields: "mdcj-keys mdcj-who-keys" })}
      <div class="mdcj-roll">
        ${row(L("DATENTRAEGER.VonHand.Total"), `<input type="number" name="total" min="1" max="60" step="1" required autofocus>`,
          { classes: "stacked mdcj-total" })}
        ${row(L("DATENTRAEGER.VonHand.Ausgang"), wuerfel,
          { hint: L("DATENTRAEGER.VonHand.AusgangHinweis"), classes: "stacked", fields: "mdcj-keys" })}
      </div>
      ${screen(page.system.art)}
      <div class="form-fields mb-choice">${pill("geteilt", L("DATENTRAEGER.VonHand.Teilen"))}</div>`);

  const lies = f => ({
    actorId: f.actor.value,
    total: Math.round(Number(f.total.value)),
    ausgang: f.ausgang.value,
    geteilt: f.geteilt.checked
  });
  const gueltig = e => Number.isFinite(e.total) && e.total >= 1;
  /** The screen says what this roll does – before anyone enters it. */
  const anzeige = e => {
    if (!gueltig(e)) return `<p>${escapeHtml(gegen)}</p><p class="mdcj-screen-big">${escapeHtml(L("DATENTRAEGER.VonHand.Warten"))}</p>`;
    const actor = game.actors.get(e.actorId);
    const { stufe, folge } = werteWurfAus({ total: e.total, difficulty, kritisch: e.ausgang === "kritisch", hope: e.ausgang !== "fear" });
    const v = rechne?.({ stufe, total: e.total, actor });
    const name = kurz[charaktere.indexOf(actor)] ?? "";
    const text = key => L(`DATENTRAEGER.VonHand.Folge.${key}`);
    const saetze = folge === "zerstoert" ? [text("zerstoert")] : [
      v?.gesamt ? F("DATENTRAEGER.VonHand.Folge.liest", { name, lesbar: v.lesbar, gesamt: v.gesamt }) : "",
      folge === "zerfallen" && v?.verliert ? text("zerfallen") : "",
      folge === "zerfallen" && v?.hinweis ? F("DATENTRAEGER.VonHand.Folge.hinweis", { name }) : "",
      folge === "preis" ? text("preis") : ""
    ];
    return `<p>${e.total} · ${escapeHtml(gegen)}</p><p class="mdcj-screen-big${folge === "zerstoert" ? " is-lost" : ""}">${escapeHtml(stufe)}</p><p>${escapeHtml(saetze.filter(Boolean).join(" "))}</p>`;
  };

  const eingabe = await foundry.applications.api.DialogV2.wait({
    window: { title: F("DATENTRAEGER.VonHand.Titel", { seite: page.name }), icon: "fa-solid fa-hand" },
    position: { width: 500 },
    classes: DIALOG_CLASSES,
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const form = dialog.element.querySelector("form");
      const ok = form?.querySelector("[data-action='ok']");
      const schirm = form?.querySelector(".mdcj-screen .dt-text");
      if (!ok || !schirm) return;
      const zeichne = () => {
        const e = lies(form.elements);
        schirm.innerHTML = anzeige(e);
        ok.disabled = !gueltig(e);
      };
      form.addEventListener("input", zeichne);
      zeichne();
    },
    buttons: [
      {
        action: "ok",
        label: L("DATENTRAEGER.VonHand.Ok"),
        icon: "fa-solid fa-check",
        default: true,
        callback: (event, button) => lies(button.form.elements)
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
