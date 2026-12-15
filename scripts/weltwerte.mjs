/**
 * World values (0.8.0, step 2): values for `{{#name}}` that every data carrier shows the same –
 * the current Cyware version, say. The GM keeps them in the Values window; a change shows at once
 * in every open data carrier. Stored as rows [{name, wert}] in a world setting players can't change.
 */
import { MODUL_ID } from "./konstanten.mjs";
import { pruefeWeltwerte, weltwerteObjekt } from "./werte.mjs";

export function registriereWeltwerte() {
  game.settings.register(MODUL_ID, "werte", {
    scope: "world", config: false, type: Array, default: [],
    onChange: () => Hooks.callAll(`${MODUL_ID}.werte`)
  });
}

/** The rows as saved (name without `#`, in the GM's order). */
export function weltwertZeilen() {
  try {
    const zeilen = game.settings.get(MODUL_ID, "werte");
    return Array.isArray(zeilen) ? zeilen : [];
  } catch {
    return [];   // not registered (yet)
  }
}

/** The world values as { name: value }. */
export function weltwerte() {
  return weltwerteObjekt(weltwertZeilen());
}

/**
 * Save the Values window's rows (GM only). Rows with a mistake aren't saved.
 * @returns {Promise<ReturnType<typeof pruefeWeltwerte>>} the checked rows
 */
export async function speichereWeltwerte(zeilen) {
  const geprueft = pruefeWeltwerte(zeilen);
  if (!game.user.isGM || geprueft.some(z => z.fehler)) return geprueft;
  await game.settings.set(MODUL_ID, "werte", geprueft.map(({ name, wert }) => ({ name, wert })));
  return geprueft;
}
