import { MODUL_ID } from "./konstanten.mjs";
import { kryptoVerfuegbar } from "./krypto.mjs";
import {
  geheimmodusAn, schluesselBereit, geheimStand, einrichten, entsperren, offeneVerschluesseln, ausschalten, vergessen
} from "./geheim.mjs";
import { escapeHtml } from "./syntax.mjs";
import { ask } from "./ui.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

/**
 * Fenster „Geheimmodus“ (Einstellungen → Motherboard: Data Carrier Journal): a key switch that says whether
 * the mode is on and what that means right now, below it the one thing to do next.
 */
export class GeheimFenster extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "datentraeger-geheim",
    classes: ["datentraeger-geheim", "mdcj-ui", "mb-gm"],
    window: { title: "DATENTRAEGER.Geheim.Name", icon: "fa-solid fa-key", resizable: true },
    position: { width: 546, height: "auto" }
  };

  static PARTS = {
    inhalt: { template: `modules/${MODUL_ID}/templates/geheim.hbs` }
  };

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const an = geheimmodusAn();
    const bereit = an && (await schluesselBereit());
    const stand = geheimStand();
    // aus = everything lies open; zu = this browser lacks the passphrase; offen = some pages slipped through
    const lage = !an ? "aus" : !bereit ? "zu" : stand.offen ? "offen" : "an";
    Object.assign(context, {
      krypto: kryptoVerfuegbar(),
      an,
      bereit,
      stand,
      lage,
      titel: L(an ? "DATENTRAEGER.Geheim.An" : "DATENTRAEGER.Geheim.Aus"),
      text: F(`DATENTRAEGER.Geheim.Lage.${lage}`, stand),
      anteil: stand.gesamt ? Math.round((stand.verschluesselt / stand.gesamt) * 100) : 0
    });
    return context;
  }

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    const el = this.element;
    const wert = name => el.querySelector(`[name='${name}']`)?.value ?? "";
    const aktion = (name, fn) => el.querySelector(`[data-dt-aktion='${name}']`)?.addEventListener("click", async event => {
      event.preventDefault();
      try {
        await fn();
      } catch (err) {
        // Below the fields, which keep what was typed – or as a notification where there are none.
        const meldung = el.querySelector("[data-dt-fehler]");
        if (!meldung) return ui.notifications.error(err.message);
        meldung.textContent = err.message;
        meldung.hidden = false;
        return;
      }
      this.render();
    });
    // Enter in a passphrase field presses the main button.
    for (const input of el.querySelectorAll("input[type='password']")) {
      input.addEventListener("keydown", event => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        el.querySelector(".mdcj-main-btn")?.click();
      });
    }

    aktion("einrichten", async () => {
      const wort = wert("wort");
      if (wort.length < 8) throw new Error(L("DATENTRAEGER.Geheim.ZuKurz"));
      if (wort !== wert("wiederholung")) throw new Error(L("DATENTRAEGER.Geheim.Ungleich"));
      await einrichten(wort);
    });
    aktion("entsperren", () => entsperren(wert("wort")));
    aktion("verschluesseln", () => offeneVerschluesseln());
    aktion("vergessen", async () => {
      const ja = await ask({
        title: L("DATENTRAEGER.Geheim.Name"),
        icon: "fa-eraser",
        question: escapeHtml(L("DATENTRAEGER.Geheim.VergessenFrage")),
        note: escapeHtml(L("DATENTRAEGER.Geheim.VergessenFolge")),
        yes: L("DATENTRAEGER.Geheim.VergessenKnopf"),
        yesIcon: "fa-eraser",
        danger: true
      });
      if (ja) await vergessen();
    });
    aktion("ausschalten", async () => {
      const ja = await ask({
        title: L("DATENTRAEGER.Geheim.Name"),
        icon: "fa-lock-open",
        question: escapeHtml(L("DATENTRAEGER.Geheim.AusschaltenFrage")),
        note: escapeHtml(L("DATENTRAEGER.Geheim.AusschaltenFolge")),
        yes: L("DATENTRAEGER.Geheim.Ausschalten"),
        yesIcon: "fa-lock-open",
        danger: true
      });
      if (ja) await ausschalten();
    });
  }
}
