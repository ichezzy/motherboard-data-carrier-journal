import {
  KATEGORIEN, KATEGORIEN_JE_ART, MIT_ERSATZ, OHNE_TEXT, DC_AUFSCHLAG, STANDARD_ERSATZ, STUFEN, CORDEX_GRUND
} from "./konstanten.mjs";
import { escapeHtml, markierungsRahmen } from "./syntax.mjs";
import { spielerCharaktere } from "./leser.mjs";
import { DIALOG_CLASSES, cancelButton, dialogBody, help, pill, row } from "./ui.mjs";

const L = key => game.i18n.localize(key);

/** Which dialog fields each category needs (everything else is hidden). */
const FELDER = {
  corrupted: [],
  overwritten: ["ersatz", "dc"],
  redacted: ["dc"],
  locked: ["karte", "dc", "ersatz"],
  untranslated: ["cordex", "dc", "leser", "stufe"]
};

/**
 * Marking dialog (0.6.0): pick the category; the dialog shows only the fields it needs.
 * untranslated (0.7.0): a Cordex level, preset one above the disc's base level.
 * @param {{seitenArt: string, auswahl: string, grund?: number}} optionen
 * @returns {Promise<object|null>}  data for markierungsRahmen()
 */
export async function markierDialog({ seitenArt, auswahl, grund = CORDEX_GRUND }) {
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

  // Characters who may read the passage anyway, whatever their Cordex level.
  const leser = charaktere.map(a => pill("charaktere", a.name, { value: a.name })).join("");
  const cordexVorschlag = Math.min(3, grund + 1);

  const content = dialogBody(`
      ${auswahl ? `<p class="mb-hint">${L("DATENTRAEGER.Markieren.Auswahl")}: “${escapeHtml(auswahlKurz)}”</p>` : ""}
      ${row(L("DATENTRAEGER.Markieren.ArtDerLuecke"), `<select name="art">${optionen}</select>`,
        { hint: L(`DATENTRAEGER.Markieren.Hinweis.${start}`), classes: "mdcj-category" })}
      ${feld("karte", row(L("DATENTRAEGER.Markieren.Karte"), `
        <select name="kartenLevel">
          <option value="">${L("DATENTRAEGER.Markieren.KarteKeine")}</option>
          <option value="1">Level 1</option><option value="2">Level 2</option><option value="3">Level 3</option>
        </select>`))}
      ${feld("cordex", row(L("DATENTRAEGER.Markieren.Cordex"), `
        <select name="cordexLevel">
          ${[1, 2, 3].map(n => `<option value="${n}" ${n === cordexVorschlag ? "selected" : ""}>Cordex ${n}</option>`).join("")}
        </select>`))}
      ${feld("dc", row(L("DATENTRAEGER.Markieren.DC"), `<input type="number" name="dc" min="1" max="40" step="1">`))}
      ${feld("ersatz", row(L("DATENTRAEGER.Markieren.Ersatz"), `<input type="text" name="ersatz">`))}
      ${feld("leser", row(L("DATENTRAEGER.Markieren.Leser"), leser,
        { hint: charaktere.length ? "" : L("DATENTRAEGER.Markieren.KeineCharaktere"), classes: "stacked", fields: "mb-choice mdcj-pills" }))}
      ${feld("stufe", row(L("DATENTRAEGER.Markieren.Stufe"), `
        <select name="stufe">
          <option value="">${L("DATENTRAEGER.Markieren.StufeKeine")}</option>
          ${STUFEN.slice().reverse().map(s => `<option value="${s}">${s}</option>`).join("")}
        </select>`))}`);

  // Show only what the chosen category needs; DC and replacement get fitting placeholders.
  const anpassen = element => {
    const kategorie = element.querySelector("select[name='art']")?.value;
    const sichtbar = new Set(FELDER[kategorie] ?? []);
    for (const el of element.querySelectorAll(".dt-feld")) el.hidden = !sichtbar.has(el.dataset.feld);
    // The category's rule sits behind the "?" next to the select.
    const hilfe = element.querySelector(".mdcj-category .mb-help");
    if (hilfe && kategorie) {
      const text = L(`DATENTRAEGER.Markieren.Hinweis.${kategorie}`);
      hilfe.dataset.tooltip = text;
      hilfe.setAttribute("aria-label", text);
    }
    const dc = element.querySelector("input[name='dc']");
    if (dc) dc.placeholder = DC_AUFSCHLAG[kategorie] ? L("DATENTRAEGER.Markieren.DCLeerPlus") : L("DATENTRAEGER.Markieren.DCLeer");
    const ersatz = element.querySelector("input[name='ersatz']");
    if (ersatz) ersatz.placeholder = STANDARD_ERSATZ[kategorie] ?? L("DATENTRAEGER.Markieren.ErsatzLeer");
  };

  const ergebnis = await foundry.applications.api.DialogV2.wait({
    window: { title: L("DATENTRAEGER.Markieren.Titel"), icon: "fa-solid fa-highlighter" },
    position: { width: 460 },
    classes: DIALOG_CLASSES,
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
            cordex: braucht.has("cordex") ? Number(f.cordexLevel.value) : null,
            charaktere: braucht.has("leser")
              ? Array.from(button.form.querySelectorAll("input[name='charaktere']:checked"), i => i.value)
              : [],
            stufen: braucht.has("stufe") && f.stufe.value ? [f.stufe.value] : []
          };
        }
      },
      cancelButton()
    ]
  });
  return ergebnis && typeof ergebnis === "object" ? ergebnis : null;
}

/**
 * Die Auswahl im ProseMirror-Editor mit einer Markierung umschließen.
 * Schreibt nur Text – die Markierung bleibt im Rohtext lesbar.
 * @param {import("prosemirror-view").EditorView} view
 * @param {string} seitenArt
 * @param {number} [grund]  Cordex base level of the disc (0.7.0)
 */
export async function markiereAuswahl(view, seitenArt, grund = CORDEX_GRUND) {
  if (!pruefeAuswahl(view.state.selection)) return;
  const { from, to } = view.state.selection;
  const auswahl = view.state.doc.textBetween(from, to, " ");
  const daten = await markierDialog({ seitenArt, auswahl, grund });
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
