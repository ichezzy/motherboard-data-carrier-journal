import { MODUL_ID } from "./konstanten.mjs";
import { KARTEN_LEVEL, karteSperren, kartenUebersicht, rechtEntfernen, rechtLevelSetzen } from "./karten.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

/**
 * Window "Access Cards" (0.9.0, Configure Settings → Motherboard: Data Carrier Journal, or "Manage Cards"
 * in the Access Card dialog): every card still in the world, who carries it and what it opens. A level
 * or an access is changed here at once; a blocked card opens nothing until it is unblocked. New accesses
 * come from the Access Card button of a module.
 */
export class KartenFenster extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "datentraeger-karten",
    classes: ["datentraeger-karten", "mdcj-ui", "mb-gm"],
    window: { title: "DATENTRAEGER.Karten.Uebersicht.Titel", icon: "fa-solid fa-id-card", resizable: true },
    position: { width: 640, height: "auto" }
  };

  static PARTS = {
    liste: { template: `modules/${MODUL_ID}/templates/karten.hbs`, scrollable: [".mb-gm-main"] }
  };

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const karten = kartenUebersicht().map(k => ({
      ...k,
      halterText: k.halter.join(", "),
      rechte: k.rechte.map(r => ({
        ...r,
        levels: KARTEN_LEVEL.map(level => ({ level, gewaehlt: level === r.level }))
      }))
    }));
    const gesperrt = karten.filter(k => k.gesperrt).length;
    Object.assign(context, {
      karten,
      anzahl: gesperrt
        ? F("DATENTRAEGER.Karten.Uebersicht.AnzahlGesperrt", { n: karten.length, gesperrt })
        : F("DATENTRAEGER.Karten.Uebersicht.Anzahl", { n: karten.length })
    });
    return context;
  }

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    const el = this.element;
    // Each change goes to the register at once; the setting's hook draws this window again.
    for (const select of el.querySelectorAll("select[data-dt-level]")) {
      select.addEventListener("change", () => {
        const { kennung, schluessel } = select.closest("[data-schluessel]").dataset;
        rechtLevelSetzen(kennung, schluessel, Number(select.value));
      });
    }
    for (const knopf of el.querySelectorAll("[data-dt-aktion='weg']")) {
      knopf.addEventListener("click", event => {
        event.preventDefault();
        const { kennung, schluessel } = knopf.closest("[data-schluessel]").dataset;
        rechtEntfernen(kennung, schluessel);
      });
    }
    for (const knopf of el.querySelectorAll("[data-dt-aktion='sperren']")) {
      knopf.addEventListener("click", event => {
        event.preventDefault();
        karteSperren(knopf.dataset.kennung, knopf.dataset.gesperrt !== "true");
      });
    }
  }
}
