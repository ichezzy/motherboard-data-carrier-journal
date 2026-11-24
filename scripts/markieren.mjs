import {
  KATEGORIEN, KATEGORIEN_JE_ART, MIT_ERSATZ, OHNE_TEXT, DC_AUFSCHLAG, STANDARD_ANCESTRY, STANDARD_ERSATZ, STUFEN
} from "./konstanten.mjs";
import { escapeHtml, markierungsRahmen } from "./syntax.mjs";
import { spielerCharaktere } from "./leser.mjs";

const L = key => game.i18n.localize(key);

/** Which dialog fields each category needs (everything else is hidden). */
const FELDER = {
  corrupted: [],
  overwritten: ["ersatz", "dc"],
  redacted: ["dc"],
  locked: ["karte", "dc", "ersatz"],
  untranslated: ["clank", "charaktere", "stufe"]
};

/**
 * Marking dialog (0.6.0): pick the category; the dialog shows only the fields it needs.
 * @param {{seitenArt: string, auswahl: string}} optionen
 * @returns {Promise<object|null>}  data for markierungsRahmen()
 */
export async function markierDialog({ seitenArt, auswahl }) {
  // The type's own categories first, the others in a group below (they work everywhere).
  const typisch = KATEGORIEN_JE_ART[seitenArt] ?? KATEGORIEN;
  const andere = KATEGORIEN.filter(k => !typisch.includes(k));
  const start = auswahl ? typisch[0] : "corrupted";
  const option = k => `<option value="${k}" ${k === start ? "selected" : ""}>${k}</option>`;
  const optionen = typisch.map(option).join("")
    + (andere.length ? `<optgroup label="${escapeHtml(L("DATENTRAEGER.Markieren.Andere"))}">${andere.map(option).join("")}</optgroup>` : "");
  const charaktere = spielerCharaktere();
  const auswahlKurz = auswahl.length > 80 ? `${auswahl.slice(0, 79)}…` : auswahl;
  const feld = (name, html) => `<div class="dt-feld" data-feld="${name}">${html}</div>`;

  const content = `
    <div class="dt-dialog">
      ${auswahl ? `<p class="hint">${L("DATENTRAEGER.Markieren.Auswahl")}: “${escapeHtml(auswahlKurz)}”</p>` : ""}
      <div class="form-group">
        <label>${L("DATENTRAEGER.Markieren.ArtDerLuecke")}</label>
        <div class="form-fields"><select name="art">${optionen}</select></div>
      </div>
      ${KATEGORIEN.map(k => `<p class="hint dt-kategorie-hinweis" data-kategorie="${k}">${L(`DATENTRAEGER.Markieren.Hinweis.${k}`)}</p>`).join("")}
      ${feld("karte", `
        <div class="form-group">
          <label>${L("DATENTRAEGER.Markieren.Karte")}</label>
          <div class="form-fields">
            <select name="kartenLevel">
              <option value="">${L("DATENTRAEGER.Markieren.KarteKeine")}</option>
              <option value="1">Level 1</option><option value="2">Level 2</option><option value="3">Level 3</option>
            </select>
          </div>
        </div>`)}
      ${feld("dc", `
        <div class="form-group">
          <label>${L("DATENTRAEGER.Markieren.DC")}</label>
          <div class="form-fields"><input type="number" name="dc" min="1" max="40" step="1"></div>
        </div>`)}
      ${feld("ersatz", `
        <div class="form-group">
          <label>${L("DATENTRAEGER.Markieren.Ersatz")}</label>
          <div class="form-fields"><input type="text" name="ersatz"></div>
        </div>`)}
      ${feld("clank", `
        <div class="form-group">
          <label class="checkbox"><input type="checkbox" name="clank" checked> ${L("DATENTRAEGER.Markieren.ClankLiest")}</label>
        </div>`)}
      ${feld("charaktere", `
        <div class="form-group stacked">
          <label>${L("DATENTRAEGER.Markieren.Charaktere")}</label>
          <div class="dt-dialog-charaktere">
            ${charaktere.length
              ? charaktere.map(a => `<label class="checkbox"><input type="checkbox" name="charaktere" value="${escapeHtml(a.name)}"> ${escapeHtml(a.name)}</label>`).join("")
              : `<span class="hint">${L("DATENTRAEGER.Markieren.KeineCharaktere")}</span>`}
          </div>
        </div>`)}
      ${feld("stufe", `
        <div class="form-group">
          <label>${L("DATENTRAEGER.Markieren.Stufe")}</label>
          <div class="form-fields">
            <select name="stufe">
              <option value="">${L("DATENTRAEGER.Markieren.StufeKeine")}</option>
              ${STUFEN.slice().reverse().map(s => `<option value="${s}">${s}</option>`).join("")}
            </select>
          </div>
        </div>`)}
    </div>`;

  // Show only what the chosen category needs; DC and replacement get fitting placeholders.
  const anpassen = element => {
    const kategorie = element.querySelector("select[name='art']")?.value;
    const sichtbar = new Set(FELDER[kategorie] ?? []);
    for (const el of element.querySelectorAll(".dt-feld")) el.hidden = !sichtbar.has(el.dataset.feld);
    for (const el of element.querySelectorAll(".dt-kategorie-hinweis")) el.hidden = el.dataset.kategorie !== kategorie;
    const dc = element.querySelector("input[name='dc']");
    if (dc) dc.placeholder = DC_AUFSCHLAG[kategorie] ? L("DATENTRAEGER.Markieren.DCLeerPlus") : L("DATENTRAEGER.Markieren.DCLeer");
    const ersatz = element.querySelector("input[name='ersatz']");
    if (ersatz) ersatz.placeholder = STANDARD_ERSATZ[kategorie] ?? L("DATENTRAEGER.Markieren.ErsatzLeer");
  };

  const ergebnis = await foundry.applications.api.DialogV2.wait({
    window: { title: L("DATENTRAEGER.Markieren.Titel"), icon: "fa-solid fa-highlighter" },
    position: { width: 460 },
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const element = dialog.element;
      anpassen(element);
      element.querySelector("select[name='art']")?.addEventListener("change", () => anpassen(element));
    },
    buttons: [
      {
        action: "ok",
        label: L("DATENTRAEGER.Markieren.Ok"),
        icon: "fa-solid fa-check",
        default: true,
        callback: (event, button) => {
          const f = button.form.elements;
          const art = f.art.value;
          const braucht = new Set(FELDER[art] ?? []);
          return {
            art,
            ersatz: braucht.has("ersatz") ? f.ersatz.value : "",
            dc: braucht.has("dc") && f.dc.value ? Math.round(Number(f.dc.value)) : null,
            zugang: braucht.has("karte") && f.kartenLevel.value ? { level: Number(f.kartenLevel.value) } : null,
            ancestries: braucht.has("clank") && f.clank.checked ? [STANDARD_ANCESTRY] : [],
            charaktere: braucht.has("charaktere")
              ? Array.from(button.form.querySelectorAll("input[name='charaktere']:checked"), i => i.value)
              : [],
            stufen: braucht.has("stufe") && f.stufe.value ? [f.stufe.value] : []
          };
        }
      },
      { action: "abbrechen", label: L("DATENTRAEGER.Markieren.Abbrechen"), icon: "fa-solid fa-xmark" }
    ]
  });
  return ergebnis && typeof ergebnis === "object" ? ergebnis : null;
}

/**
 * Die Auswahl im ProseMirror-Editor mit einer Markierung umschließen.
 * Schreibt nur Text – die Markierung bleibt im Rohtext lesbar.
 * @param {import("prosemirror-view").EditorView} view
 * @param {string} seitenArt
 */
export async function markiereAuswahl(view, seitenArt) {
  if (!pruefeAuswahl(view.state.selection)) return;
  const { from, to } = view.state.selection;
  const auswahl = view.state.doc.textBetween(from, to, " ");
  const daten = await markierDialog({ seitenArt, auswahl });
  if (!daten || view.isDestroyed) return;

  // Während der Dialog offen war, kann sich die Auswahl geändert haben – den aktuellen Stand nehmen.
  const sel = view.state.selection;
  if (!pruefeAuswahl(sel)) return;
  if (sel.empty && !OHNE_TEXT.has(daten.art)) {
    ui.notifications.warn("DATENTRAEGER.Markieren.NichtLeer", { localize: true });
    return;
  }
  const rahmen = markierungsRahmen({ ...daten, ersatz: MIT_ERSATZ.has(daten.art) ? daten.ersatz : "" });

  // Erst hinten, dann vorne einfügen, damit die Positionen stimmen.
  let tr = view.state.tr;
  if (sel.empty) tr = tr.insertText(rahmen.ohneText, sel.from);
  else tr = tr.insertText(rahmen.nach, sel.to).insertText(rahmen.vor, sel.from);
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

/** Eine Markierung muss in einem Absatz bleiben. */
function pruefeAuswahl(sel) {
  if (sel.empty || sel.$from.sameParent(sel.$to)) return true;
  ui.notifications.warn("DATENTRAEGER.Markieren.EinAbsatz", { localize: true });
  return false;
}
