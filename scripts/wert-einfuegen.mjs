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
      <span class="mb-pick-text">
        <span class="mb-name">#${escapeHtml(w.name)}</span>
        <span class="mb-sub-line">${escapeHtml(w.wert) || "–"}</span>
      </span>
      ${w.eingebaut ? `<i class="fa-solid fa-lock" inert></i>` : ""}
    </button>`;
  const verwalten = game.user.isGM
    ? `<button type="button" class="mb-btn is-ghost is-small mdcj-value-manage" data-dt-aktion="verwalten">
         <i class="fa-solid fa-hashtag" inert></i> ${escapeHtml(L("DATENTRAEGER.Werte.Verwalten"))}</button>`
    : "";
  const content = dialogBody(`<div class="mdcj-value-picks">${liste.map(zeile).join("")}</div>${verwalten}`);

  let gewaehlt = null;
  await foundry.applications.api.DialogV2.wait({
    window: { title: L("DATENTRAEGER.Werte.EinfuegenTitel"), icon: "fa-solid fa-hashtag" },
    position: { width: 400 },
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
      dialog.element.querySelector("[data-dt-aktion='verwalten']")?.addEventListener("click", () => {
        const offen = foundry.applications.instances.get("datentraeger-werte");
        const menu = game.settings.menus.get(`${MODUL_ID}.werteFenster`);
        if (offen) offen.render({ force: true });
        else if (menu?.type) new menu.type().render({ force: true });
        dialog.close();
      });
    },
    buttons: [cancelButton()]
  });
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
