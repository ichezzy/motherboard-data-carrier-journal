import { MODUL_ID } from "./konstanten.mjs";
import { weltwertZeilen, speichereWeltwerte } from "./weltwerte.mjs";
import { weltwertName } from "./werte.mjs";
import { ask, count } from "./ui.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

const FEHLER = {
  leer: () => L("DATENTRAEGER.Werte.Fehler.Leer"),
  zeichen: () => L("DATENTRAEGER.Werte.Fehler.Zeichen"),
  eingebaut: name => F("DATENTRAEGER.Werte.Fehler.Eingebaut", { name }),
  doppelt: name => F("DATENTRAEGER.Werte.Fehler.Doppelt", { name })
};

/**
 * Window "Values" (0.8.0, Configure Settings → Motherboard: Data Carrier Journal): the world values
 * for `{{#name}}`, each a label with the display it feeds. Rows are edited here and saved together; a row
 * with a mistake stops the save and says why. Closing with unsaved changes asks first. The built-in
 * values are listed below, read-only.
 */
export class WerteFenster extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "datentraeger-werte",
    classes: ["datentraeger-werte", "mdcj-ui", "mb-gm"],
    window: { title: "DATENTRAEGER.Werte.Titel", icon: "fa-solid fa-hashtag", resizable: true },
    position: { width: 606, height: "auto" }
  };

  static PARTS = {
    liste: { template: `modules/${MODUL_ID}/templates/werte.hbs`, scrollable: [".mb-gm-main"] }
  };

  /** Rows being edited; null = as saved. */
  #zeilen = null;

  /** Closing: the question about unsaved changes is open, or the window is on its way out. */
  #schliesst = false;

  /** Show the saved values again (after a save, or when they change elsewhere). */
  neuLaden() {
    this.#zeilen = null;
    if (this.rendered && !this.#schliesst) this.render();
  }

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const zeilen = this.#zeilen ?? weltwertZeilen().map(z => ({ name: z.name, wert: z.wert, fehler: null }));
    if (!zeilen.length) zeilen.push({ name: "", wert: "", fehler: null });
    Object.assign(context, {
      anzahl: count("DATENTRAEGER.Werte.Anzahl", weltwertZeilen().length),
      eingebaut: [
        { name: "#serial", text: L("DATENTRAEGER.Werte.Serial") },
        { name: "#name", text: L("DATENTRAEGER.Werte.Name") },
        { name: "#reader", text: L("DATENTRAEGER.Werte.Reader") }
      ],
      zeilen: zeilen.map((z, index) => ({
        index, name: z.name, wert: z.wert,
        fehler: z.fehler ? FEHLER[z.fehler](z.name) : null
      }))
    });
    return context;
  }

  /** The rows as they stand in the window right now. */
  #leseZeilen() {
    const zeilen = [];
    for (const tr of this.element.querySelectorAll(".mdcj-value[data-index]")) {
      zeilen.push({
        name: tr.querySelector("[data-feld='name']")?.value ?? "",
        wert: tr.querySelector("[data-feld='wert']")?.value ?? "",
        fehler: null
      });
    }
    return zeilen;
  }

  /** Do the rows in the window differ from the saved ones? Empty rows don't count. */
  #geaendert() {
    const kurz = zeilen => JSON.stringify(zeilen.map(z => [weltwertName(z.name), String(z.wert ?? "").trim()]).filter(([n, w]) => n || w));
    return kurz(this.#leseZeilen()) !== kurz(weltwertZeilen());
  }

  /** Save lights up as soon as there is something to save. */
  #zeigeStand() {
    const knopf = this.element?.querySelector("[data-dt-aktion='speichern']");
    if (knopf) knopf.disabled = !this.#geaendert();
  }

  /** @returns {Promise<boolean>}  false when a row has a mistake: nothing is saved, the row says why */
  async #speichern() {
    const geprueft = await speichereWeltwerte(this.#leseZeilen());
    if (geprueft.some(z => z.fehler)) {
      this.#zeilen = geprueft;
      await this.render();
      return false;
    }
    ui.notifications.info("DATENTRAEGER.Werte.Gespeichert", { localize: true });
    return true;
  }

  /** @inheritDoc */
  async close(options = {}) {
    if (this.#schliesst) return this;
    this.#schliesst = true;
    if (this.rendered && this.#geaendert()) {
      const ja = await ask({
        title: L("DATENTRAEGER.Werte.Titel"),
        icon: "fa-hashtag",
        question: L("DATENTRAEGER.Werte.SchliessenFrage"),
        note: L("DATENTRAEGER.Werte.SchliessenFolge"),
        yes: L("DATENTRAEGER.Werte.Speichern"),
        yesIcon: "fa-floppy-disk",
        no: L("DATENTRAEGER.Werte.Verwerfen")
      });
      if (ja === null || (ja && !(await this.#speichern()))) {
        this.#schliesst = false;
        return this;
      }
    }
    this.#zeilen = null;
    await super.close(options);
    this.#schliesst = false;
    return this;
  }

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    const el = this.element;
    el.querySelector("[data-dt-aktion='neu']")?.addEventListener("click", event => {
      event.preventDefault();
      this.#zeilen = [...this.#leseZeilen(), { name: "", wert: "", fehler: null }];
      this.render().then(() => [...this.element.querySelectorAll("[data-feld='name']")].at(-1)?.focus());
    });
    for (const knopf of el.querySelectorAll("[data-dt-aktion='weg']")) {
      knopf.addEventListener("click", event => {
        event.preventDefault();
        const zeilen = this.#leseZeilen();
        zeilen.splice(Number(knopf.dataset.index), 1);
        this.#zeilen = zeilen;
        this.render();
      });
    }
    el.querySelector("[data-dt-aktion='speichern']")?.addEventListener("click", event => {
      event.preventDefault();
      this.#speichern().then(ok => { if (ok) this.neuLaden(); });
    });
    this.#zeigeStand();
    // Enter in a field saves, like a form would.
    for (const input of el.querySelectorAll("input[data-feld]")) {
      input.addEventListener("input", () => this.#zeigeStand());
      input.addEventListener("keydown", event => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        el.querySelector("[data-dt-aktion='speichern']")?.click();
      });
    }
  }
}
