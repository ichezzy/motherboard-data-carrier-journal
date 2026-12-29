/**
 * The list under the main text in the edit window: every gap with what it hides and what opens it,
 * every value with what it shows – and what is wrong with them. Typos show up before the game does.
 */
import { NUR_FUER_ART, OHNE_LESER, OHNE_TEXT, lueckenWort } from "./konstanten.mjs";
import { luecken, htmlZuText, escapeHtml, falte } from "./syntax.mjs";
import { beschreibeLeser } from "./sicht.mjs";
import { pruefeWerte } from "./werte.mjs";

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

function short(text, max = 90) {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/** What is wrong with a gap (nothing: empty list). */
function gapWarnings(l, { art, names, ancestries }) {
  const w = [];
  if (!l.gueltig) w.push(F("DATENTRAEGER.Warnung.UnbekannteArt", { art: l.artRoh }));
  if (l.ueberBlock) w.push(L("DATENTRAEGER.Warnung.UeberAbsatz"));
  if (l.gueltig && !l.inhalt && !OHNE_TEXT.has(l.art)) w.push(L("DATENTRAEGER.Warnung.LeerText"));
  if (OHNE_LESER.has(l.art) && l.leser.length) w.push(L("DATENTRAEGER.Warnung.ZerfallenOhneLeser"));
  if (l.gueltig && NUR_FUER_ART[l.art] && NUR_FUER_ART[l.art] !== art) {
    w.push(F("DATENTRAEGER.Warnung.FalscheArt", { kategorie: l.art, art: L(`DATENTRAEGER.Art.${NUR_FUER_ART[l.art]}`) }));
  }
  for (const rule of l.leser) {
    if (rule.art === "charakter" && !names.has(falte(rule.name))) w.push(F("DATENTRAEGER.Warnung.UnbekannterCharakter", { name: rule.name }));
    if (rule.art === "ancestry" && !ancestries.has(falte(rule.name))) w.push(F("DATENTRAEGER.Warnung.UnbekannteAncestry", { name: rule.name }));
    if (rule.art === "cordex" && l.art !== "untranslated") w.push(F("DATENTRAEGER.Warnung.CordexNurUntranslated", { level: rule.level }));
  }
  return w;
}

/**
 * @param {string} html  the main text as the editor has it
 * @param {{art: string, difficulty: number, base: number, names: Set<string>, ancestries: Set<string>,
 *          values: Record<string, string>}} context  base = the disc's Cordex level; names, ancestries: folded (falte)
 */
export function checklist(html, context) {
  const { art, difficulty, base, values } = context;
  return {
    gaps: luecken(html).map(l => ({
      art: l.art ?? "unknown",
      word: l.art ? lueckenWort(l.art) : l.artRoh,
      raw: htmlZuText(l.roh),
      text: short(htmlZuText(l.inhalt)),
      replacement: l.ersatz ? short(htmlZuText(l.ersatz)) : "",
      cutOff: OHNE_TEXT.has(l.art) && !l.inhalt,
      opens: OHNE_LESER.has(l.art) ? L("DATENTRAEGER.Bearbeiten.Nichts")
        : beschreibeLeser(l, difficulty, base).join(", ") || L("DATENTRAEGER.Bearbeiten.Niemand"),
      warnings: gapWarnings(l, context)
    })),
    values: pruefeWerte(html, values, art).map(w => ({
      name: w.name,
      shows: w.wert,
      warning: w.warnung === "nurModul" ? L("DATENTRAEGER.Warnung.WertNurModul")
        : w.warnung === "unbekannt" ? F("DATENTRAEGER.Warnung.UnbekannterWert", { name: w.name }) : ""
    }))
  };
}

const warningHtml = text => `<span class="mdcj-gap-warning"><i class="fa-solid fa-triangle-exclamation" inert></i> ${escapeHtml(text)}</span>`;

/** The list as HTML: a row per gap (press it: the text jumps there), the values below. */
export function checklistHtml({ gaps, values }) {
  if (!gaps.length && !values.length) return `<p class="mb-hint">${escapeHtml(L("DATENTRAEGER.Bearbeiten.KeineMarkierungen"))}</p>`;
  const jump = escapeHtml(L("DATENTRAEGER.Bearbeiten.Hinspringen"));
  const gapRow = (g, i) => `<li class="mdcj-gap${g.warnings.length ? " is-wrong" : ""}" data-art="${escapeHtml(g.art)}">
      <button type="button" class="mdcj-gap-row" data-dt-gap="${i}" data-tooltip="${jump}">
        <span class="mdcj-gap-word">${escapeHtml(g.word)}</span>
        <span class="mdcj-gap-text">${g.cutOff ? `<em>${escapeHtml(L("DATENTRAEGER.Bearbeiten.AbHier"))}</em>` : `“${escapeHtml(g.text)}”`}${g.replacement ? ` <em>→ “${escapeHtml(g.replacement)}”</em>` : ""}</span>
        <span class="mdcj-gap-opens">${escapeHtml(g.opens)}</span>
      </button>${g.warnings.map(warningHtml).join("")}
    </li>`;
  const valueRow = v => `<li class="mdcj-gap${v.warning ? " is-wrong" : ""}" data-art="${v.warning ? "unknown" : "value"}">
      <button type="button" class="mdcj-gap-row" data-dt-value="${escapeHtml(v.name)}" data-tooltip="${jump}">
        <span class="mdcj-gap-word">#${escapeHtml(v.name)}</span>
        <span class="mdcj-gap-text">${escapeHtml(v.warning ? "" : v.shows)}</span>
      </button>${v.warning ? warningHtml(v.warning) : ""}
    </li>`;
  return `<div class="mdcj-gaps-head">
      <span class="mb-caps">${escapeHtml(L("DATENTRAEGER.Bearbeiten.Markierungen"))} <span class="mb-count">${gaps.length}</span></span>
      ${gaps.length ? `<span class="mb-caps">${escapeHtml(L("DATENTRAEGER.Bearbeiten.OeffnetMit"))}</span>` : ""}
    </div>
    <ol>${gaps.map(gapRow).join("")}${values.map(valueRow).join("")}</ol>`;
}
