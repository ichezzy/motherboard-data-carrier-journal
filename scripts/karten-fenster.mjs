import { MODUL_ID } from "./konstanten.mjs";
import { KARTEN_LEVEL, karteSperren, kartenUebersicht, rechtEntfernen, rechtLevelSetzen } from "./karten.mjs";
import { escapeHtml } from "./syntax.mjs";
import { ask, count } from "./ui.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

/**
 * Window "Access Cards" (0.9.0, Configure Settings → Motherboard: Data Carrier Journal, or "Manage Cards"
 * in the Access Card dialog): every card still in the world as the card it is, beside it who carries it and
 * what it opens. A level or an access is changed here at once; a blocked card opens nothing until it is
 * unblocked. New accesses come from the Access Card button of a module.
 */
export class KartenFenster extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "datentraeger-karten",
    classes: ["datentraeger-karten", "mdcj-ui", "mb-gm"],
    window: { title: "DATENTRAEGER.Karten.Uebersicht.Titel", icon: "fa-solid fa-id-card", resizable: true },
    position: { width: 720, height: "auto" }
  };

  static PARTS = {
    liste: { template: `modules/${MODUL_ID}/templates/karten.hbs`, scrollable: [".mb-gm-main"] }
  };

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const karten = kartenUebersicht().map(k => ({
      ...k,
      // "C-3171" stays in one piece
      titel: k.name.replace(/([A-Z])-(\d)/g, "$1\u2011$2"),
      rechte: k.rechte.map((r, i) => ({
        ...r,
        gruppe: `mdcj-${k.kennung}-${i}`,
        levels: KARTEN_LEVEL.map(level => ({ level, gewaehlt: level === r.level }))
      }))
    }));
    const gesperrt = karten.filter(k => k.gesperrt).length;
    Object.assign(context, {
      karten,
      anzahl: [count("DATENTRAEGER.Karten.Uebersicht.Anzahl", karten.length),
        gesperrt ? F("DATENTRAEGER.Karten.Uebersicht.Gesperrt", { n: gesperrt }) : ""].filter(Boolean).join(" · ")
    });
    return context;
  }

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    const el = this.element;
    // Each change goes to the register at once; the setting's hook draws this window again.
    for (const taste of el.querySelectorAll("input[data-dt-level]")) {
      taste.addEventListener("change", () => {
        const { kennung, schluessel } = taste.closest("[data-schluessel]").dataset;
        rechtLevelSetzen(kennung, schluessel, Number(taste.value));
      });
    }
    for (const knopf of el.querySelectorAll("[data-dt-aktion='weg']")) {
      knopf.addEventListener("click", async event => {
        event.preventDefault();
        const { kennung, schluessel } = knopf.closest("[data-schluessel]").dataset;
        const karte = context.karten.find(k => k.kennung === kennung);
        const recht = karte?.rechte.find(r => r.schluessel === schluessel);
        if (!recht) return;
        const ja = await ask({
          title: L("DATENTRAEGER.Karten.Uebersicht.Titel"),
          icon: "fa-id-card",
          img: karte.bild,
          question: F("DATENTRAEGER.Karten.EntfernenFrage", { ziel: escapeHtml(recht.text) }),
          note: F("DATENTRAEGER.Karten.EntfernenFolge", { karte: escapeHtml(karte.titel) }),
          yes: L("DATENTRAEGER.Karten.EntfernenKnopf"),
          yesIcon: "fa-trash",
          danger: true
        });
        if (ja) rechtEntfernen(kennung, schluessel);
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
