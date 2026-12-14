import { MODUL_ID, STANDARD_ANCESTRY, CORDEX_LEVEL } from "./konstanten.mjs";
import { falte } from "./syntax.mjs";
import { ancestryItems, erkannteAncestries, spielerCharaktere, cordexFest, cordexAuto, cordexVon, setzeCordex } from "./leser.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Übersicht für den GM (0.7.0): the Cordex level of every player character.
 * Automatic = Clanks 1, everyone else 0; a level picked here wins and only the GM can change it.
 */
export class LeserFenster extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "datentraeger-leser",
    classes: ["datentraeger-leser", "mdcj-ui", "mb-gm"],
    window: { title: "DATENTRAEGER.Leser.Titel", icon: "fa-solid fa-glasses", resizable: true },
    position: { width: 620, height: "auto" }
  };

  static PARTS = {
    liste: { template: `modules/${MODUL_ID}/templates/leser.hbs` }
  };

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const clank = falte(STANDARD_ANCESTRY);
    const besitzer = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
    context.zeilen = spielerCharaktere().map(actor => {
      const fest = cordexFest(actor);
      return {
        id: actor.id,
        name: actor.name,
        spieler: game.users.filter(u => !u.isGM && actor.testUserPermission(u, besitzer)).map(u => u.name).join(", ") || "–",
        ancestry: ancestryItems(actor).map(i => i.name).join(", ") || "–",
        erkannt: erkannteAncestries(actor).has(clank),
        cordex: cordexVon(actor),
        optionen: [
          { wert: "auto", label: game.i18n.format("DATENTRAEGER.Leser.Auto", { n: cordexAuto(actor) }), gewaehlt: fest === null },
          ...CORDEX_LEVEL.map(n => ({
            wert: String(n),
            label: n ? `Cordex ${n}` : game.i18n.localize("DATENTRAEGER.Leser.Keiner"),
            gewaehlt: fest === n
          }))
        ]
      };
    });
    return context;
  }

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    for (const select of this.element.querySelectorAll("select[data-actor-id]")) {
      select.addEventListener("change", async event => {
        const actor = game.actors.get(select.dataset.actorId);
        if (!actor) return;
        const wert = event.currentTarget.value;
        // The setting's onChange redraws this window and every open data carrier.
        await setzeCordex(actor, wert === "auto" ? null : Number(wert));
      });
    }
  }
}
