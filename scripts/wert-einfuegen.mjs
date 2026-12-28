/**
 * "Insert Value" (0.8.0, step 3): a list of every value – the carrier's own and the world values –
 * with what it shows right now. A click puts `{{#name}}` where the cursor is in the text.
 */
import { MODUL_ID } from "./konstanten.mjs";
import { escapeHtml } from "./syntax.mjs";
import { einfuegbareWerte, wertMarke } from "./werte.mjs";
import { DIALOG_CLASSES, cancelButton, dialogBody } from "./ui.mjs";

const L = key => game.i18n.localize(key);

/**
 * Pick a value.
 * @param {Record<string, string>} traeger  the carrier's own values (as the edit window has them now)
 * @param {Record<string, string>} welt     world values
 * @returns {Promise<string|null>}  the value's name, or null
 */
export async function wertDialog(traeger, welt) {
  const liste = einfuegbareWerte(traeger, welt);
  const zeile = w => `
    <button type="button" class="mb-pick is-small mdcj-value-pick" data-wert="${escapeHtml(w.name)}">
      <span class="mdcj-value-key">#${escapeHtml(w.name)}</span>
      <span class="mdcj-value-shown">${escapeHtml(w.wert) || "–"}</span>
    </button>`;
  const gruppe = (titel, werte) => (werte.length
    ? `<span class="mb-fact-label">${escapeHtml(L(titel))}</span>${werte.map(zeile).join("")}` : "");
  const content = dialogBody(`<div class="mdcj-value-picks">
      ${gruppe("DATENTRAEGER.Werte.VomTraeger", liste.filter(w => w.eingebaut))}
      ${gruppe("DATENTRAEGER.Werte.AusDerWelt", liste.filter(w => !w.eingebaut))}
    </div>`);

  let gewaehlt = null;
  const antwort = await foundry.applications.api.DialogV2.wait({
    window: { title: L("DATENTRAEGER.Werte.EinfuegenTitel"), icon: "fa-solid fa-hashtag" },
    position: { width: 420 },
    classes: DIALOG_CLASSES,
    content,
    rejectClose: false,
    render: (event, dialog) => {
      for (const knopf of dialog.element.querySelectorAll("[data-wert]")) {
        knopf.addEventListener("click", () => {
          gewaehlt = knopf.dataset.wert;
          dialog.close();
        });
      }
    },
    buttons: [
      ...(game.user.isGM ? [{ action: "verwalten", label: L("DATENTRAEGER.Werte.Verwalten"), type: "button" }] : []),
      cancelButton()
    ]
  });
  if (antwort === "verwalten") {
    const offen = foundry.applications.instances.get("datentraeger-werte");
    const menu = game.settings.menus.get(`${MODUL_ID}.werteFenster`);
    if (offen) offen.render({ force: true });
    else if (menu?.type) new menu.type().render({ force: true });
  }
  return gewaehlt;
}

/**
 * Ask for a value and put its marker at the cursor (a selection is replaced, like typing would).
 * @param {import("prosemirror-view").EditorView} view
 */
export async function fuegeWertEin(view, traeger, welt) {
  const name = await wertDialog(traeger, welt);
  if (!name || view.isDestroyed) return;
  const { from, to } = view.state.selection;
  view.dispatch(view.state.tr.insertText(wertMarke(name), from, to).scrollIntoView());
  view.focus();
}
