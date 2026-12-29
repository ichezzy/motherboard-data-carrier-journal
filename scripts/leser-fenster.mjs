import { MODUL_ID, STANDARD_ANCESTRY, CORDEX_LEVEL } from "./konstanten.mjs";
import { falte } from "./syntax.mjs";
import { cordexHtml } from "./cordex.mjs";
import { count } from "./ui.mjs";
import { ancestryItems, erkannteAncestries, spielerCharaktere, cordexFest, cordexAuto, cordexVon, setzeCordex } from "./leser.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Übersicht für den GM (0.7.0): the Cordex level of every player character, and beside it three words –
 * one per level – the way this character sees them on an Anthanen Disc.
 * Automatic = Clanks 1, everyone else 0; a level picked here wins and only the GM can change it.
 */
export class LeserFenster extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "datentraeger-leser",
    classes: ["datentraeger-leser", "mdcj-ui", "mb-gm"],
    window: { title: "DATENTRAEGER.Leser.Titel", icon: "fa-solid fa-glasses", resizable: true },
    position: { width: 746, height: "auto" }
  };

  static PARTS = {
    liste: { template: `modules/${MODUL_ID}/templates/leser.hbs`, scrollable: [".mb-gm-main"] }
  };

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const clank = falte(STANDARD_ANCESTRY);
    const besitzer = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
    const woerter = CORDEX_LEVEL.filter(Boolean).map(n => ({ n, wort: game.i18n.localize(`DATENTRAEGER.Leser.Wort${n}`) }));
    context.zeilen = spielerCharaktere().map(actor => {
      const fest = cordexFest(actor);
      const cordex = cordexVon(actor);
      return {
        id: actor.id,
        name: actor.name,
        img: actor.img,
        spieler: game.users.filter(u => !u.isGM && actor.testUserPermission(u, besitzer)).map(u => u.name).join(", "),
        ancestry: ancestryItems(actor).map(i => i.name).join(", "),
        erkannt: erkannteAncestries(actor).has(clank),
        cordex,
        probe: woerter.map(({ n, wort }) => ({ lesbar: cordex >= n, html: cordex >= n ? wort : cordexHtml(wort) })),
        optionen: [
          { wert: "auto", label: game.i18n.localize("DATENTRAEGER.Leser.Auto"), zusatz: cordexAuto(actor), gewaehlt: fest === null },
          ...CORDEX_LEVEL.map(n => ({
            wert: String(n),
            label: String(n),
            tip: n ? `Cordex ${n}` : game.i18n.localize("DATENTRAEGER.Leser.Keiner"),
            gewaehlt: fest === n
          }))
        ]
      };
    });
    context.anzahl = count("DATENTRAEGER.Leser.Anzahl", context.zeilen.length);
    return context;
  }

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    for (const tasten of this.element.querySelectorAll("[data-actor-id]")) {
      tasten.addEventListener("change", async event => {
        const actor = game.actors.get(tasten.dataset.actorId);
        if (!actor) return;
        const wert = event.target.value;
        // The setting's onChange redraws this window and every open data carrier.
        await setzeCordex(actor, wert === "auto" ? null : Number(wert));
      });
    }
  }
}
