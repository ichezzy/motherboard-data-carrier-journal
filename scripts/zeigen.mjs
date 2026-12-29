/**
 * Lesestufe (Phase 2): Beim Zeigen wählt der GM das Ergebnis des Wurfs.
 * Stellen mit einer Lesestufe werden ab diesem Ergebnis für alle lesbar.
 * Das Ergebnis steht als Flag an der Seite, damit jeder Client es kennt.
 */
import { STUFEN } from "./konstanten.mjs";
import { stufeAusWurf } from "./wurf.mjs";
import { escapeHtml } from "./syntax.mjs";
import { stufeVon, setzeStufe, gruppenTotalVon, vorhersage } from "./seite.mjs";
import { fundeAktualisieren } from "./funde.mjs";
import { DIALOG_CLASSES, cancelButton, dialogBody, help, row } from "./ui.mjs";

export { stufeVon, setzeStufe };

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

/**
 * Der letzte Duality-Wurf im Chat (Daggerheart von Foundryborne).
 * @returns {{stufe: string, sicher: boolean, wer: string, total: number}|null}
 */
export function letzterDualityWurf(maxNachrichten = 50) {
  const DualityRoll = game.system?.api?.dice?.DualityRoll;
  const nachrichten = game.messages.contents;
  for (let i = nachrichten.length - 1, n = 0; i >= 0 && n < maxNachrichten; i--, n++) {
    const nachricht = nachrichten[i];
    const wurf = (nachricht.rolls ?? []).find(r =>
      DualityRoll ? r instanceof DualityRoll : ("withHope" in r && "isCritical" in r));
    if (!wurf?._evaluated) continue;
    const optionen = wurf.options?.roll ?? {};
    let erfolg = optionen.success;
    if (typeof erfolg !== "boolean" && Number.isFinite(optionen.difficulty)) {
      erfolg = wurf.isCritical || wurf.total >= optionen.difficulty;
    }
    return {
      ...stufeAusWurf({ kritisch: wurf.isCritical, erfolg, hope: wurf.withHope }),
      wer: nachricht.speaker?.alias ?? nachricht.author?.name ?? "?",
      total: wurf.total
    };
  }
  return null;
}

/**
 * Dialog „Show to Players“: a ladder of the five results, each with how much of the page it opens for
 * everyone (the last Duality roll in the chat is preselected). Then show the page – or only set the result.
 */
export async function zeigenDialog(page) {
  const vorschlag = letzterDualityWurf();
  const gewaehlt = vorschlag?.stufe ?? stufeVon(page) ?? "";
  const total = vorschlag ? vorschlag.total : gruppenTotalVon(page);
  const rechne = await vorhersage(page);
  const mitStellen = Boolean(rechne?.({ stufe: null }).gesamt);

  const wurf = vorschlag
    ? `<span class="mb-chip" data-tooltip="${escapeHtml(L("DATENTRAEGER.Stufe.LetzterWurf"))}"><i class="fa-solid fa-dice" inert></i> ${escapeHtml(vorschlag.wer)} · ${vorschlag.total}</span>`
    : "";
  // Best result first, as on a ladder; the lowest rung opens nothing.
  const sprossen = [...STUFEN.slice().reverse(), ""].map(s => `
    <label class="mdcj-rung" data-stufe="${escapeHtml(s)}">
      <input type="radio" name="stufe" value="${escapeHtml(s)}"${s === gewaehlt ? " checked" : ""}>
      <span class="mdcj-rung-name">${escapeHtml(s || L("DATENTRAEGER.Stufe.Keins"))}</span>
      ${vorschlag?.stufe === s ? wurf : ""}
      ${mitStellen ? `<span class="mdcj-cells" aria-hidden="true"><i></i></span><span class="mdcj-rung-count"></span>` : ""}
    </label>`).join("");

  const content = dialogBody(`
      <div class="mdcj-ladder">
        <div class="mdcj-ladder-head">
          <span class="mb-fact-label">${escapeHtml(L("DATENTRAEGER.Stufe.Label"))} ${help(L("DATENTRAEGER.Stufe.ZeigenHinweis"))}</span>
          ${mitStellen ? `<span class="mb-fact-label">${escapeHtml(L("DATENTRAEGER.Stufe.Oeffnet"))}</span>` : ""}
        </div>
        ${sprossen}
      </div>
      ${vorschlag && !vorschlag.sicher ? `<p class="mb-desc">${escapeHtml(L("DATENTRAEGER.Stufe.OhneDifficulty"))}</p>` : ""}
      ${row(L("DATENTRAEGER.Stufe.Total"),
        `<input type="number" name="total" min="1" max="60" step="1" value="${total ?? ""}">`,
        { hint: L("DATENTRAEGER.Stufe.TotalHinweis"), classes: "mdcj-short" })}`);

  const lies = f => ({ stufe: f.stufe.value, total: f.total.value ? Math.round(Number(f.total.value)) : null });
  const ergebnis = await foundry.applications.api.DialogV2.wait({
    window: { title: F("DATENTRAEGER.Stufe.ZeigenTitel", { seite: page.name }), icon: "fa-solid fa-eye" },
    position: { width: 500 },
    classes: DIALOG_CLASSES,
    content,
    rejectClose: false,
    // How much each result opens follows the total.
    render: (event, dialog) => {
      const form = dialog.element.querySelector("form");
      const zeichne = () => {
        const { total: t } = lies(form.elements);
        for (const sprosse of form.querySelectorAll(".mdcj-rung")) {
          const stufe = sprosse.dataset.stufe || null;
          const { lesbar, gesamt } = rechne({ stufe, total: stufe ? t : null });
          sprosse.querySelector(".mdcj-cells").style.setProperty("--part", `${(100 * lesbar) / gesamt}%`);
          sprosse.querySelector(".mdcj-rung-count").textContent = `${lesbar}/${gesamt}`;
        }
      };
      if (!mitStellen || !form) return;
      form.elements.total.addEventListener("input", zeichne);
      zeichne();
    },
    buttons: [
      {
        action: "ok", label: L("DATENTRAEGER.Stufe.Zeigen"), icon: "fa-solid fa-eye", default: true,
        callback: (event, button) => ({ ...lies(button.form.elements), anAlle: true })
      },
      {
        action: "setzen", label: L("DATENTRAEGER.Stufe.Setzen"), type: "button",
        callback: (event, button) => ({ ...lies(button.form.elements), anAlle: false })
      },
      cancelButton()
    ]
  });
  if (!ergebnis || typeof ergebnis !== "object") return;

  await setzeStufe(page, ergebnis.stufe, ergebnis.total);
  if (ergebnis.anAlle) {
    const Journal = foundry.documents.collections?.Journal ?? globalThis.Journal;
    await Journal.show(page, { force: true });
    // Was alle gesehen haben, kommt ins Journal „Funde“.
    await fundeAktualisieren(page);
  }
}
