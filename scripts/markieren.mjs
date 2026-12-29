import {
  KATEGORIEN, KATEGORIEN_JE_ART, MIT_ERSATZ, OHNE_TEXT, DC_AUFSCHLAG, STANDARD_ERSATZ, STUFEN, CORDEX_GRUND
} from "./konstanten.mjs";
import { escapeHtml, luecken, markierungsRahmen } from "./syntax.mjs";
import { baueSicht, beschreibeLeser, niemand } from "./sicht.mjs";
import { sichtTexte } from "./seite.mjs";
import { spielerCharaktere } from "./leser.mjs";
import { DIALOG_CLASSES, cancelButton, dialogBody, keys, pill, row, screen } from "./ui.mjs";

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

const SYMBOL = {
  corrupted: "fa-burst", overwritten: "fa-pen-to-square", redacted: "fa-marker", locked: "fa-lock", untranslated: "fa-language"
};

/** Which dialog fields each category needs (everything else is hidden). */
const FELDER = {
  corrupted: [],
  overwritten: ["ersatz", "dc"],
  redacted: ["dc"],
  locked: ["karte", "dc", "ersatz"],
  untranslated: ["cordex", "dc", "leser", "stufe"]
};

/** The marker as it goes into the text. */
const rahmenFuer = daten => markierungsRahmen({ ...daten, ersatz: MIT_ERSATZ.has(daten.art) ? daten.ersatz : "" });

/**
 * What players will see of the gap, in its sentence, and what opens it – built with the same rules as the page.
 * @returns {{html: string, regeln: string[]}}
 */
export function lueckenProbe(daten, { seitenArt, auswahl = "", vorher = "", nachher = "", difficulty = null, grund = CORDEX_GRUND, werte = {} }) {
  const rahmen = rahmenFuer(daten);
  const marke = auswahl ? rahmen.vor + auswahl + rahmen.nach : rahmen.ohneText;
  const sicht = baueSicht(`<p>${escapeHtml(vorher + marke + nachher)}</p>`, niemand(), sichtTexte(), { art: seitenArt, difficulty, werte });
  const [luecke] = luecken(escapeHtml(marke));
  return { html: sicht.html, regeln: luecke && !OHNE_TEXT.has(luecke.art) ? beschreibeLeser(luecke, difficulty, grund) : [] };
}

/**
 * Marking dialog (0.6.0): pick the category; the dialog shows only the fields it needs – and on a strip
 * of the carrier's screen what players will see.
 * untranslated (0.7.0): a Cordex level, preset one above the disc's base level.
 * @param {{seitenArt: string, auswahl: string, grund?: number, vorher?: string, nachher?: string,
 *          difficulty?: number|null, werte?: Record<string, string>}} optionen  vorher, nachher: the words around it
 * @returns {Promise<object|null>}  data for markierungsRahmen()
 */
export async function markierDialog({ seitenArt, auswahl, grund = CORDEX_GRUND, vorher = "", nachher = "", difficulty = null, werte = {} }) {
  // The type's own categories first; the others work everywhere, but are meant for the other type.
  const typisch = KATEGORIEN_JE_ART[seitenArt] ?? KATEGORIEN;
  const andere = KATEGORIEN.filter(k => !typisch.includes(k));
  const start = auswahl ? typisch[0] : "corrupted";
  const kategorien = keys("art", [...typisch, ...andere].map(k => ({
    value: k, label: k, icon: SYMBOL[k], checked: k === start,
    // Without selected text only "corrupted" makes sense.
    disabled: !auswahl && !OHNE_TEXT.has(k),
    tip: !auswahl && !OHNE_TEXT.has(k) ? L("DATENTRAEGER.Markieren.NichtLeer") : L(`DATENTRAEGER.Markieren.Hinweis.${k}`),
    classes: andere.includes(k) ? "is-other" : ""
  })));
  const charaktere = spielerCharaktere();
  const feld = (name, html) => `<div class="dt-feld" data-feld="${name}">${html}</div>`;

  // Characters who may read the passage anyway, whatever their Cordex level.
  const leser = charaktere.map(a => pill("charaktere", a.name, { value: a.name })).join("");
  const cordexVorschlag = Math.min(3, grund + 1);

  const content = dialogBody(`
      <div class="mdcj-probe">
        <span class="mb-fact-label">${escapeHtml(L("DATENTRAEGER.Markieren.SpielerSehen"))}</span>
        ${screen(seitenArt)}
        <p class="mb-desc mdcj-opens-with"></p>
      </div>
      ${row(L("DATENTRAEGER.Markieren.ArtDerLuecke"), kategorien,
        { hint: L(`DATENTRAEGER.Markieren.Hinweis.${start}`), classes: "stacked mdcj-category", fields: "mdcj-keys mdcj-category-keys" })}
      ${feld("karte", row(L("DATENTRAEGER.Markieren.Karte"), keys("kartenLevel", [
        { value: "", label: L("DATENTRAEGER.Markieren.KarteKeine"), checked: true },
        ...[1, 2, 3].map(n => ({ value: String(n), label: `Level ${n}` }))
      ]), { classes: "stacked", fields: "mdcj-keys" }))}
      ${feld("cordex", row(L("DATENTRAEGER.Markieren.Cordex"), keys("cordexLevel",
        [1, 2, 3].map(n => ({ value: String(n), label: `Cordex ${n}`, checked: n === cordexVorschlag }))
      ), { classes: "stacked", fields: "mdcj-keys" }))}
      ${feld("dc", row(L("DATENTRAEGER.Markieren.DC"), `<input type="number" name="dc" min="1" max="40" step="1">`))}
      ${feld("ersatz", row(L("DATENTRAEGER.Markieren.Ersatz"), `<input type="text" name="ersatz">`))}
      ${feld("leser", row(L("DATENTRAEGER.Markieren.Leser"), leser,
        { hint: charaktere.length ? "" : L("DATENTRAEGER.Markieren.KeineCharaktere"), classes: "stacked", fields: "mb-choice" }))}
      ${feld("stufe", row(L("DATENTRAEGER.Markieren.Stufe"), `
        <select name="stufe">
          <option value="">${L("DATENTRAEGER.Markieren.StufeKeine")}</option>
          ${STUFEN.slice().reverse().map(s => `<option value="${s}">${s}</option>`).join("")}
        </select>`))}`);

  const lies = form => {
    const f = form.elements;
    const art = f.art.value;
    const braucht = new Set(FELDER[art] ?? []);
    return {
      art,
      ersatz: braucht.has("ersatz") ? f.ersatz.value : "",
      dc: braucht.has("dc") && f.dc.value ? Math.round(Number(f.dc.value)) : null,
      zugang: braucht.has("karte") && f.kartenLevel.value ? { level: Number(f.kartenLevel.value) } : null,
      cordex: braucht.has("cordex") ? Number(f.cordexLevel.value) : null,
      charaktere: braucht.has("leser") ? Array.from(form.querySelectorAll("input[name='charaktere']:checked"), i => i.value) : [],
      stufen: braucht.has("stufe") && f.stufe.value ? [f.stufe.value] : []
    };
  };
  const kurz = auswahl.length > 120 ? `${auswahl.slice(0, 119)}…` : auswahl;

  // Show only what the chosen category needs, and what players will see of it.
  const anpassen = form => {
    const daten = lies(form);
    const sichtbar = new Set(FELDER[daten.art] ?? []);
    for (const el of form.querySelectorAll(".dt-feld")) el.hidden = !sichtbar.has(el.dataset.feld);
    // The category's rule sits behind the "?" next to the label.
    const hilfe = form.querySelector(".mdcj-category .mb-help");
    const text = L(`DATENTRAEGER.Markieren.Hinweis.${daten.art}`);
    if (hilfe) {
      hilfe.dataset.tooltip = text;
      hilfe.setAttribute("aria-label", text);
    }
    form.elements.dc.placeholder = Number.isFinite(difficulty) ? String(difficulty + (DC_AUFSCHLAG[daten.art] ?? 0))
      : L(DC_AUFSCHLAG[daten.art] ? "DATENTRAEGER.Markieren.DCLeerPlus" : "DATENTRAEGER.Markieren.DCLeer");
    form.elements.ersatz.placeholder = STANDARD_ERSATZ[daten.art] ?? L("DATENTRAEGER.Markieren.ErsatzLeer");
    const probe = lueckenProbe(daten, { seitenArt, auswahl: kurz, vorher, nachher, difficulty, grund, werte });
    form.querySelector(".mdcj-screen .dt-text").innerHTML = probe.html;
    form.querySelector(".mdcj-opens-with").hidden = !probe.regeln.length && !OHNE_TEXT.has(daten.art);
    form.querySelector(".mdcj-opens-with").textContent = OHNE_TEXT.has(daten.art) ? L("DATENTRAEGER.Markieren.OeffnetNie")
      : F("DATENTRAEGER.Markieren.OeffnetMit", {
        regeln: probe.regeln.map(r => (/^Level \d$/.test(r) ? `${L("DATENTRAEGER.Karten.NameLeer")} ${r}` : r)).join(" · ")
      });
  };

  const ergebnis = await foundry.applications.api.DialogV2.wait({
    window: { title: L("DATENTRAEGER.Markieren.Titel"), icon: "fa-solid fa-highlighter" },
    position: { width: 520 },
    classes: DIALOG_CLASSES,
    content,
    rejectClose: false,
    render: (event, dialog) => {
      const form = dialog.element.querySelector("form");
      if (!form) return;
      form.addEventListener("input", () => anpassen(form));
      anpassen(form);
    },
    buttons: [
      {
        action: "ok",
        label: L("DATENTRAEGER.Markieren.Ok"),
        icon: "fa-solid fa-highlighter",
        default: true,
        callback: (event, button) => lies(button.form)
      },
      cancelButton()
    ]
  });
  return ergebnis && typeof ergebnis === "object" ? ergebnis : null;
}

/** The words right before and after the selection, up to the next marker – enough to recognise the sentence. */
export function umgebung(sel, max = 34) {
  const davor = sel.$from.parent.textBetween(0, sel.$from.parentOffset, " ").split(/\}\}/).at(-1);
  const danach = sel.$to.parent.textBetween(sel.$to.parentOffset, sel.$to.parent.content.size, " ").split(/\{\{/)[0];
  return {
    vorher: davor.length > max ? `…${davor.slice(-max).replace(/^\S*\s/, "")}` : davor,
    nachher: danach.length > max ? `${danach.slice(0, max).replace(/\s\S*$/, "")}…` : danach
  };
}

/**
 * Die Auswahl im ProseMirror-Editor mit einer Markierung umschließen.
 * Schreibt nur Text – die Markierung bleibt im Rohtext lesbar.
 * @param {import("prosemirror-view").EditorView} view
 * @param {string} seitenArt
 * @param {{grund?: number, difficulty?: number|null, werte?: Record<string, string>}} [optionen]
 *        grund: Cordex base level of the disc (0.7.0) · difficulty, werte: for the preview
 */
export async function markiereAuswahl(view, seitenArt, { grund = CORDEX_GRUND, difficulty = null, werte = {} } = {}) {
  if (!pruefeAuswahl(view.state.selection)) return;
  const { from, to } = view.state.selection;
  const auswahl = view.state.doc.textBetween(from, to, " ");
  const daten = await markierDialog({ seitenArt, auswahl, grund, difficulty, werte, ...umgebung(view.state.selection) });
  if (!daten || view.isDestroyed) return;

  // Während der Dialog offen war, kann sich die Auswahl geändert haben – den aktuellen Stand nehmen.
  const sel = view.state.selection;
  if (!pruefeAuswahl(sel)) return;
  if (sel.empty && !OHNE_TEXT.has(daten.art)) {
    ui.notifications.warn("DATENTRAEGER.Markieren.NichtLeer", { localize: true });
    return;
  }
  const rahmen = rahmenFuer(daten);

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
