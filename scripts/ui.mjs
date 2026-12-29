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

/**
 * One of several choices as a row of keys (radio buttons): everything in view, one press.
 * @param {string} name
 * @param {{value: string, label: string, sub?: string, icon?: string, img?: string, tip?: string,
 *          checked?: boolean, disabled?: boolean, classes?: string}[]} options  plain text, escaped here
 */
export function keys(name, options) {
  return options.map(o => `<label class="${o.classes ?? ""}"${o.tip ? ` data-tooltip="${escapeHtml(o.tip)}"` : ""}>
      <input type="radio" name="${name}" value="${escapeHtml(o.value)}"${o.checked ? " checked" : ""}${o.disabled ? " disabled" : ""}>
      ${o.img ? `<img src="${escapeHtml(o.img)}" alt="">` : ""}${o.icon ? `<i class="fa-solid ${o.icon}" inert></i>` : ""}
      <span>${escapeHtml(o.label)}${o.sub ? `<small>${escapeHtml(o.sub)}</small>` : ""}</span>
    </label>`).join("");
}

/** A strip of the carrier's own screen inside a dialog: amber on modules, light on Anthanen Discs. */
export function screen(art, html = "") {
  return `<div class="datentraeger-ansicht mdcj-screen" data-art="${escapeHtml(art)}">
    <div class="dt-schirm"><div class="dt-text" aria-live="polite">${html}</div></div>
  </div>`;
}

/**
 * A question: what will happen in large type, the consequence below it, a main button that names the action.
 * question, note: HTML – escape names before. danger (something is lost): Enter leaves things as they are.
 * no: another word for "Cancel", when the second button does something of its own.
 * @returns {Promise<boolean|null>}  true for the main button, false for the other, null when closed without either
 */
export async function ask({ title, icon, img = "", question, note = "", yes, yesIcon = "fa-check", no = "", danger = false }) {
  const antwort = await foundry.applications.api.DialogV2.confirm({
    window: { title, icon: `fa-solid ${icon}` },
    classes: DIALOG_CLASSES,
    position: { width: 460 },
    content: dialogBody(`<div class="mdcj-ask">
      ${img ? `<img src="${escapeHtml(img)}" alt="">` : ""}
      <div><p class="mdcj-ask-question">${question}</p>${note ? `<p class="mb-desc">${note}</p>` : ""}</div>
    </div>`),
    yes: { label: yes, icon: `fa-solid ${yesIcon}`, default: !danger },
    no: { label: no || game.i18n.localize("DATENTRAEGER.Markieren.Abbrechen"), default: danger },
    rejectClose: false
  });
  return typeof antwort === "boolean" ? antwort : null;
}

/** "1 card" or "3 cards": the text `key`, or `keyEins` for exactly one. */
export function count(key, n, data = {}) {
  return game.i18n.format(n === 1 ? `${key}Eins` : key, { n, ...data });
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
