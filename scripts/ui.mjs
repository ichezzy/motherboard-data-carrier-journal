/**
 * Helpers for the Motherboard UI frame (styles/motherboard-ui.css, root class .mdcj-ui):
 * dialogs, GM windows and bars. The in-world reading screen keeps its own styles.
 */
import { escapeHtml } from "./syntax.mjs";

/** Every dialog of the module: the kit's root class plus its Foundry form styles. */
export const DIALOG_CLASSES = ["mdcj-ui", "mb-gm"];

/** "?" with the rule as its tooltip – instead of a hint line under the field. */
export function help(text) {
  if (!text) return "";
  const t = escapeHtml(text);
  return `<span class="mb-help" data-tooltip="${t}" aria-label="${t}">?</span>`;
}

/**
 * A form row: the label (with "?" when there is a hint), then the field.
 * @param {string} label   plain text
 * @param {string} input   HTML of the field
 * @param {{hint?: string, classes?: string, fields?: string}} [options]  classes of the row, of its field box
 */
export function row(label, input, { hint = "", classes = "", fields = "" } = {}) {
  return `<div class="form-group ${classes}">
    <label>${escapeHtml(label)} ${help(hint)}</label>
    <div class="form-fields ${fields}">${input}</div>
  </div>`;
}

/** A checkbox as a pill (the kit's mb-choice). */
export function pill(name, label, { value = "", checked = false } = {}) {
  const wert = value ? ` value="${escapeHtml(value)}"` : "";
  return `<label><input type="checkbox" name="${name}"${wert}${checked ? " checked" : ""}> ${escapeHtml(label)}</label>`;
}

/** Dialog content in the kit's main block. */
export function dialogBody(html) {
  return `<div class="mb-gm-main mdcj-dialog">${html}</div>`;
}

/** A short text in a dialog (a question, a description). */
export function desc(html) {
  return `<p class="mb-desc">${html}</p>`;
}

/** A thing on the ground in the beam of a flashlight, with a stamp across it once it is taken. */
export function spotlight(img, stamp = "") {
  return `<div class="mdcj-spotlight">
    ${img ? `<img src="${escapeHtml(img)}" alt="">` : ""}
    ${stamp ? `<span class="mb-stamp">${escapeHtml(stamp)}</span>` : ""}
  </div>`;
}

/** The cancel button of a dialog: a plain button, not the filled main one. */
export function cancelButton(label = game.i18n.localize("DATENTRAEGER.Markieren.Abbrechen")) {
  return { action: "abbrechen", label, icon: "fa-solid fa-xmark", type: "button" };
}
