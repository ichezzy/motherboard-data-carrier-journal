import { MODUL_ID, SEITEN_TYP, ARTEN, STANDARD_ANCESTRY, STANDARD_TRAIT, TRAITS } from "./konstanten.mjs";
import { escapeHtml, falte } from "./syntax.mjs";
import { grundstufe } from "./sicht.mjs";
import { spielerCharaktere, erkannteAncestries, meinCharakter, charakterVon } from "./leser.mjs";
import { LeserFenster } from "./leser-fenster.mjs";
import { markiereAuswahl } from "./markieren.mjs";
import { checklist, checklistHtml } from "./checklist.mjs";
import { MarkerColors, markersIn } from "./marker-colors.mjs";
import { fuerAlleAbspielen, fuerAlleStoppen, laeuftFuerAlle, markierePlayer } from "./audio.mjs";
import { zeigenDialog } from "./zeigen.mjs";
import {
  stufeVon, gruppenTotalVon, versuchVon, zustandVon, wurfVon, zuruecksetzen, sichtFuer, istEigenerVersuch,
  grundstufeVon, istUebersetzen, wurfKey, werteVon
} from "./seite.mjs";
import {
  automatischeSeriennummer, belegteSeriennummern, kopfZeilen, traegerWerte, zufaelligeSeriennummer, STANDARD_KOPF
} from "./werte.mjs";
import { weltwerte } from "./weltwerte.mjs";
import { fuegeWertEin } from "./wert-einfuegen.mjs";
import { starteAufbau } from "./animation.mjs";
import { starteRauschen, setzeRauschStaerke, stoppeRauschen } from "./rauschen.mjs";
import { fnv1a, cordexAufloesen } from "./cordex.mjs";
import { GEHEIME_FELDER } from "./datenmodell.mjs";
import { oeffne, istVerschluesselt, istFund, geheimmodusAn, schluesselBereit, speicherWerte } from "./geheim.mjs";
import { entschluesseln, entschluesselnSperre, freigeben, sichtVomGM } from "./entschluesseln.mjs";
import { beuteAnlegen, beuteVon } from "./beute.mjs";
import { kartenDialog, bekannteNetze } from "./karten.mjs";
import { vonHandDialog } from "./vonhand.mjs";
import { ask, keys } from "./ui.mjs";
import { gmStep, playerStep, shortNames } from "./next-step.mjs";

const { JournalEntryPageHandlebarsSheet } = foundry.applications.sheets.journal;

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

/** Text mit Foundry-Verweisen (@UUID, [[/r]] …) anreichern. */
function anreichern(html, document, secrets) {
  return foundry.applications.ux.TextEditor.implementation.enrichHTML(html ?? "", { relativeTo: document, secrets });
}

/** Öffnet das Fenster „Leser“ (nur eins gleichzeitig). */
export function oeffneLeserFenster() {
  const offen = foundry.applications.instances.get("datentraeger-leser");
  if (offen) return offen.render({ force: true });
  return new LeserFenster().render({ force: true });
}

/** Alle offenen Ansichten neu zeichnen (z. B. wenn der GM online kommt). */
export function ansichtenNeuZeichnen() {
  for (const app of foundry.applications.instances.values()) {
    if (app instanceof DatentraegerSheet && app.isView && app.rendered) app.render();
  }
}

/**
 * Ein Sheet, zwei Modi – wie bei Foundrys eigenen Seiten:
 * Ansicht direkt im Journal, Bearbeiten im eigenen Fenster.
 */
export class DatentraegerSheet extends JournalEntryPageHandlebarsSheet {
  static DEFAULT_OPTIONS = {
    classes: ["datentraeger"],
    window: { icon: "fa-solid fa-compact-disc" },
    position: { width: 1106, height: 866 }
  };

  static EDIT_PARTS = {
    header: super.EDIT_PARTS.header,
    inhalt: {
      template: `modules/${MODUL_ID}/templates/bearbeiten.hbs`,
      // „scrollable“ als Klasse: Foundry schneidet den Inhalt von Seitensheets sonst ab
      classes: ["standard-form", "scrollable"],
      scrollable: ["", ".mdcj-side", ".mdcj-gaps"]
    },
    footer: super.EDIT_PARTS.footer
  };

  /**
   * Kein `root: true`: Damit übernimmt Foundry nur die Kinder des Templates und das
   * <article class="datentraeger-ansicht"> (an dem Skin und Animation hängen) fiele weg.
   */
  static VIEW_PARTS = {
    content: {
      template: `modules/${MODUL_ID}/templates/ansicht.hbs`
    }
  };

  /**
   * The edit window is a GM form in the Motherboard UI look. The view stays as it is:
   * it lives inside the journal window, and its screen has its own in-world styles.
   * @inheritDoc
   */
  _initializeApplicationOptions(options) {
    options = super._initializeApplicationOptions(options);
    if (options.mode !== "view") options.classes.push("mdcj-ui", "mb-gm", "mb-page-sheet");
    return options;
  }

  /** GM: Ansicht als dieser Benutzer (leer = GM sieht alles). */
  #ansichtAls = "";

  /** Der ProseMirror-Editor des Haupttexts (nur im Bearbeiten-Modus). */
  #editorView = null;

  /** Edit window: which sheet lies on top – the text or one of the GM's papers. */
  #sheet = "text";

  /** Edit window: the markers' colours in the main text. */
  #colors = new MarkerColors();

  /** Edit window: where the main text was scrolled to (a changed setting redraws the form). */
  #textScroll = 0;

  /** Stand beim letzten Aufbau – nur bei Änderung neu animieren. */
  #aufbauSchluessel = null;

  /* -------------------------------------------- */
  /*  Kontext                                     */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const system = this.document.system;
    Object.assign(context, {
      system,
      systemFields: system.schema.fields,
      istGM: game.user.isGM,
      artLabel: L(`DATENTRAEGER.Art.${system.art}`),
      ueberschrift: Math.min(Math.max(Number(this.document.title?.level) || 1, 1), 6),
      // Audio only on Anthanen discs (0.6.0); a CTC Module keeps its file but doesn't play it.
      audio: system.art === "anthanen" ? (system.audio || null) : null,
      mitAudio: system.art === "anthanen",
      bild: system.bild || null
    });
    if (this.isView) await this._bereiteAnsicht(context);
    else await this._bereiteBearbeiten(context);
    return context;
  }

  /** Kontext für die Ansicht im Journal: jeder sieht die Seite so, wie sein Charakter sie lesen kann. */
  async _bereiteAnsicht(context) {
    const page = this.document;
    const istGM = game.user.isGM;

    // Seiten im Journal „Funde“: gespeicherte Sicht der Gruppe, ohne Markierungen.
    if (istFund(page)) {
      context.fund = true;
      context.ansicht = await anreichern(page.system.text, page, false);
      if (page.system.art === "modul") {
        context.artLabel = "";
        context.kopfZeilen = page.system.kopfAn !== false ? kopfZeilen(page.system.kopf, { ...werteVon(page), reader: "" }) : [];
      }
      return;
    }

    const alsUser = istGM && this.#ansichtAls ? game.users.get(this.#ansichtAls) : null;
    let sicht = null;
    try {
      if (istGM) sicht = await sichtFuer(page, alsUser ?? game.user);
      else if (istVerschluesselt(page)) sicht = await sichtVomGM(page); // Geheimmodus: nur der GM kennt den Text
      else sicht = await sichtFuer(page, game.user, { actorId: meinCharakter()?.id ?? null });
    } catch (err) {
      context.fehler = err.message;
    }
    if (sicht) {
      context.ansicht = await anreichern(sicht.html, page, istGM && !alsUser && page.isOwner);
      context.hinweis = sicht.hinweis ? await anreichern(sicht.hinweis, page, false) : null;
    }
    // Modules (0.9.0) show their header lines instead of the type name.
    if (page.system.art === "modul") {
      context.artLabel = "";
      context.kopfZeilen = sicht?.kopf ?? [];
    }

    const versuch = versuchVon(page);
    const zustand = zustandVon(page);
    const { trait, difficulty } = wurfVon(page);
    context.zerstoert = zustand.zerstoert;
    context.wurf = { trait: L(`DATENTRAEGER.Trait.${trait}`), difficulty };
    // Anthanen Discs: Translate (0.7.0), CTC Modules: Decrypt.
    context.wurfKnopf = L(wurfKey(page, "Knopf"));
    context.wurfIcon = istUebersetzen(page) ? "fa-language" : "fa-unlock-keyhole";

    if (!istGM) {
      this._bereiteSpieler(context, { versuch, zustand });
      return;
    }

    // Nur GM
    let daten = null;
    try {
      daten = await oeffne(page);
    } catch { /* kein Schlüssel – Hinweis steht schon in context.fehler */ }
    if (!alsUser) context.gmNotiz = daten?.gmNotiz ? await anreichern(daten.gmNotiz, page, true) : null;
    await this._bereiteGM(context, { versuch, zustand, daten });
    if (sicht?.gesamt) {
      context.lesestand = `${alsUser ? F("DATENTRAEGER.Ansicht.SoSiehtEs", { name: alsUser.name }) + " · " : ""}`
        + `${sicht.lesbar}/${sicht.gesamt} ${L("DATENTRAEGER.Ansicht.Lesbar")}`;
    }
  }

  /** A player's part of the device: the one key (roll, then share) or the line that says where things stand. */
  _bereiteSpieler(context, { versuch, zustand }) {
    const page = this.document;
    const { key, line, result } = playerStep({
      attempt: versuch,
      own: istEigenerVersuch(versuch, game.user),
      destroyed: zustand.zerstoert,
      block: entschluesselnSperre(page)
    });
    context.taste = key;
    if (result) context.ergebnis = `${versuch.stufe} · ${versuch.total}`;
    context.standText = {
      destroyed: () => L("DATENTRAEGER.Entschluesseln.Zerstoert"),
      onlyYou: () => L("DATENTRAEGER.Entschluesseln.NurDu"),
      shared: () => L("DATENTRAEGER.Entschluesseln.Freigegeben2"),
      by: () => F(wurfKey(page, "StatusVon"), { name: versuch.actorName }),
      other: () => F(wurfKey(page, "StatusFremd"), { name: versuch.actorName }),
      noCordex: () => L("DATENTRAEGER.Uebersetzen.NurCordex")
    }[line]?.() ?? null;
    context.bedienung = Boolean(key || context.standText);
  }

  /** The GM's tag: who can open the data carrier, what the roll did, and the next click. */
  async _bereiteGM(context, { versuch, zustand, daten }) {
    const page = this.document;
    const stufe = stufeVon(page);
    const { trait, difficulty } = wurfVon(page);
    const spieler = game.users.filter(u => !u.isGM).map(u => ({
      id: u.id,
      name: charakterVon(u)?.name ?? u.name,
      offen: page.testUserPermission(u, "OBSERVER"),
      tip: F(page.testUserPermission(u, "OBSERVER") ? "DATENTRAEGER.Stand.SpielerKann" : "DATENTRAEGER.Stand.SpielerKannNicht", { spieler: charakterVon(u) ? `${charakterVon(u).name} (${u.name})` : u.name }),
      gewaehlt: u.id === this.#ansichtAls
    }));
    shortNames(spieler.map(s => s.name)).forEach((kurzname, i) => (spieler[i].name = kurzname));
    const leser = spieler.filter(s => s.offen).map(s => s.name);
    const { state, key } = gmStep({ attempt: versuch, destroyed: zustand.zerstoert, readers: leser, shown: stufe });

    const beute = Boolean(beuteVon(page));
    const wurf = versuch ? F("DATENTRAEGER.Stand.Wurf", { name: versuch.actorName, total: versuch.total, difficulty: versuch.difficulty }) : "";
    const kopf = {
      destroyed: () => [L("DATENTRAEGER.Stand.Zerstoert"), versuch ? `${versuch.stufe} · ${wurf}` : ""],
      rolled: () => [versuch.stufe, [wurf, versuch.geteilt ? L("DATENTRAEGER.Entschluesseln.Geteilt") : F("DATENTRAEGER.Stand.NurEr", { name: versuch.actorName })].join(" · ")],
      shown: () => [stufe, L("DATENTRAEGER.Stand.FuerAlle") + (gruppenTotalVon(page) === null ? "" : ` · ${L("DATENTRAEGER.Stufe.Total")} ${gruppenTotalVon(page)}`)],
      waiting: () => [
        leser.length === spieler.length && leser.length > 1 ? L("DATENTRAEGER.Stand.Alle") : F("DATENTRAEGER.Stand.OffenFuer", { namen: leser.join(", ") }),
        F("DATENTRAEGER.Stand.Wartet", { trait: L(`DATENTRAEGER.Trait.${trait}`), difficulty })
      ],
      unseen: () => [L("DATENTRAEGER.Stand.Niemand"), beute ? L("DATENTRAEGER.Stand.BeuteDa") : ""]
    }[state]();
    // What the result left behind stays readable here, not only in the message right after the roll.
    let folge = null;
    if (versuch?.stufe === "Success with Fear") {
      folge = { titel: L("DATENTRAEGER.Stand.Preis"), html: daten?.preis?.trim() || `<p>${L(`DATENTRAEGER.Entschluesseln.Preis.${page.system.art}`)}</p>` };
    } else if (versuch?.stufe === "Failure with Hope" && daten?.hinweis?.trim()) {
      folge = { titel: L("DATENTRAEGER.Stand.Hinweis"), html: daten.hinweis };
    }
    if (folge) folge.html = await anreichern(folge.html, page, true);

    // The filled button first, on its own; the others in a row below it.
    const istModul = page.system.art === "modul";
    const knoepfe = {
      loot: { aktion: "beute", icon: "fa-sack", label: L(beute ? "DATENTRAEGER.Beute.Oeffnen" : "DATENTRAEGER.Beute.Knopf"), tip: beute ? "" : L("DATENTRAEGER.Beute.Tip") },
      show: { aktion: "zeigen", icon: "fa-eye", label: L("DATENTRAEGER.Stufe.ZeigenKnopf"), tip: L("DATENTRAEGER.Stufe.ZeigenTip") },
      enter: { aktion: "von-hand", icon: "fa-hand", label: L("DATENTRAEGER.VonHand.Knopf"), tip: L("DATENTRAEGER.VonHand.Tip") },
      card: { aktion: "karte", icon: "fa-id-card", label: L("DATENTRAEGER.Karten.Knopf"), tip: L("DATENTRAEGER.Karten.Tip") },
      readers: { aktion: "leser", icon: "fa-glasses", label: L("DATENTRAEGER.Ansicht.Leser"), tip: "" },
      edit: { aktion: "bearbeiten", icon: "fa-pen", label: L("DATENTRAEGER.Ansicht.Bearbeiten"), tip: "" }
    };
    // Locked passages exist only on modules, Cordex only on Anthanen Discs; a second attempt needs a reset first.
    const da = ["show", "enter", "loot", "card", "readers", "edit"].filter(k =>
      k !== key && !(k === "enter" && (versuch || zustand.zerstoert)) && !(k === "card" && !istModul) && !(k === "readers" && istModul));
    context.gm = {
      zustand: state,
      titel: kopf[0],
      text: kopf[1] + (versuch?.vonHand ? ` · ${L("DATENTRAEGER.VonHand.Marke")}` : ""),
      hilfe: state === "unseen" ? L("DATENTRAEGER.Stand.NiemandTip") : "",
      haupt: key ? knoepfe[key] : null,
      knoepfe: da.map(k => knoepfe[k]),
      folge,
      spieler,
      alles: !this.#ansichtAls,
      zuruecksetzbar: Boolean(versuch || zustand.zerstoert || zustand.zerfallen.length || stufe),
      schloss: istVerschluesselt(page) ? "fa-lock" : "fa-lock-open",
      schlossTip: L(istVerschluesselt(page) ? "DATENTRAEGER.Geheim.SeiteZu" : "DATENTRAEGER.Geheim.SeiteOffen")
    };
  }

  /** Kontext für das Bearbeiten-Fenster: Inhalt (entschlüsselt), Hilfe, Prüfliste. */
  async _bereiteBearbeiten(context) {
    const page = this.document;
    const system = page.system;
    let daten;
    try {
      daten = await oeffne(page);
    } catch (err) {
      context.geheimFehlt = err.message;
      daten = Object.fromEntries(GEHEIME_FELDER.map(f => [f, ""]));
    }
    context.edit = daten;
    context.geheimAn = geheimmodusAn();
    context.istModul = system.art === "modul";
    context.autoSeriennummer = automatischeSeriennummer(page.id);
    context.netze = context.istModul ? bekannteNetze() : [];
    context.kopfStandard = STANDARD_KOPF;
    context.wurfTitel = L(wurfKey(page, "Titel"));
    context.wurfErklaerung = L(wurfKey(page, "Erklaerung"));

    // Everything that decides something is a row of keys; the picture says which type it is.
    context.artTasten = keys("system.art", ARTEN.map(art => ({
      value: art, label: L(`DATENTRAEGER.Art.${art}`), img: `modules/${MODUL_ID}/assets/icons/${art}.webp`, checked: art === system.art
    })));
    context.cordexTasten = context.istModul ? "" : keys("system.cordex", [1, 2, 3].map(n => ({
      value: String(n), label: String(n), checked: n === system.cordex
    })));
    const standardTrait = L(`DATENTRAEGER.Trait.${STANDARD_TRAIT[system.art]}`);
    context.traits = ["", ...TRAITS].map(t => ({
      wert: t,
      name: t ? L(`DATENTRAEGER.Trait.${t}`) : F("DATENTRAEGER.Bearbeiten.TraitStandard", { trait: standardTrait }),
      gewaehlt: t === system.entschluesseln.trait
    }));

    // The sheets on the left: the text on the carrier's screen, everything only the GM reads on paper.
    const voll = html => Boolean(html?.replace(/<[^>]*>/g, "").trim());
    const felder = system.schema.fields;
    context.papiere = [
      { id: "preis", icon: "fa-skull", titel: L("DATENTRAEGER.Stand.Preis"), stempel: "Success with Fear", hilfe: felder.preis.hint,
        notiz: F("DATENTRAEGER.Bearbeiten.LeerHeisst", { text: L(`DATENTRAEGER.Entschluesseln.Preis.${system.art}`) }) },
      { id: "hinweis", icon: "fa-lightbulb", titel: L("DATENTRAEGER.Stand.Hinweis"), stempel: "Failure with Hope", hilfe: felder.hinweis.hint },
      { id: "gmNotiz", icon: "fa-user-secret", titel: felder.gmNotiz.label, stempel: L("DATENTRAEGER.Bearbeiten.Niemand"), hilfe: felder.gmNotiz.hint }
    ].map(p => ({ ...p, name: `system.${p.id}`, wert: daten[p.id], voll: voll(daten[p.id]), oben: this.#sheet === p.id }));
    context.textOben = this.#sheet === "text";
    context.liste = checklistHtml(this._pruefliste(daten.text, { saved: true }));
  }

  /** The list of gaps and values for a text, by the settings as the form has them now – or as saved. */
  _pruefliste(html, { saved = false } = {}) {
    const page = this.document;
    const { difficulty } = wurfVon(page);
    const field = name => (saved ? null : this._feldwert(name));
    const characters = spielerCharaktere();
    return checklist(html, {
      art: field("system.art") || page.system.art,
      difficulty: Number(field("system.entschluesseln.difficulty")) || difficulty,
      base: Number(field("system.cordex")) || grundstufeVon(page) || grundstufe(null),
      names: new Set(characters.flatMap(a => {
        const f = falte(a.name);
        return [f, f.split(" ")[0]];
      })),
      ancestries: new Set([falte(STANDARD_ANCESTRY), ...characters.flatMap(a => [...erkannteAncestries(a)])]),
      values: { ...werteVon(page), ...(saved ? {} : this._formularWerte()), reader: L("DATENTRAEGER.Werte.Reader") }
    });
  }

  /* -------------------------------------------- */
  /*  Speichern                                   */
  /* -------------------------------------------- */

  /**
   * Im Geheimmodus nie Klartext speichern: text, gmNotiz, preis und hinweis werden vor dem
   * Update verschlüsselt. Ohne Schlüssel bleiben sie unangetastet (nichts wird überschrieben).
   * @inheritDoc
   */
  async _processSubmitData(event, form, submitData, options) {
    const sys = submitData.system;
    const page = this.document;
    if (sys && GEHEIME_FELDER.some(f => f in sys) && (geheimmodusAn() || istVerschluesselt(page))) {
      if (!(await schluesselBereit())) {
        for (const f of GEHEIME_FELDER) delete sys[f];
        ui.notifications.error("DATENTRAEGER.Geheim.KeinSchluessel", { localize: true });
      } else {
        const alt = await oeffne(page);
        const neu = Object.fromEntries(GEHEIME_FELDER.map(f => [f, f in sys ? sys[f] : alt[f]]));
        Object.assign(sys, await speicherWerte(neu));
      }
    }
    return super._processSubmitData(event, form, submitData, options);
  }

  /* -------------------------------------------- */
  /*  Rendern und Bedienung                       */
  /* -------------------------------------------- */

  /**
   * Eigene Listener statt `actions`: In der Ansicht steckt das Sheet im Journal,
   * nicht in einem eigenen Fenster – so funktionieren die Knöpfe in beiden Modi gleich.
   * @inheritDoc
   */
  async _onRender(context, options) {
    await super._onRender(context, options);
    if (this.isView) this._aktiviereAnsicht();
    else this._aktiviereBearbeiten();
  }

  /**
   * Jeder <prose-mirror> feuert „plugins“, bevor sein Editor entsteht. In 14.365 hört das
   * Basis-Fenster nicht darauf – Foundrys eigenes Text-Sheet hängt den Listener selbst an.
   * Wir auch, unter eigenem Namen, damit es in späteren Versionen nicht doppelt läuft.
   * @inheritDoc
   */
  _attachFrameListeners() {
    super._attachFrameListeners();
    this.element.addEventListener("plugins", event => this._editorPlugins(event));
  }

  /**
   * Ein kleines Plugin merkt sich den Editor des Haupttexts, damit die Knöpfe an die Auswahl kommen,
   * färbt die Markierungen und hält die Liste darunter aktuell.
   * @param {Event & {plugins: Record<string, object>}} event
   */
  _editorPlugins(event) {
    const name = event.target?.getAttribute?.("name") ?? event.target?.name;
    if (!event.plugins || !name?.startsWith("system.")) return;
    const { Plugin } = foundry.prosemirror ?? globalThis.ProseMirror;
    if (name !== "system.text") {
      // A paper with something on it shows a lit lamp on its tab.
      const lamp = view => this.element?.querySelector(`[data-dt-sheet='${name.slice(7)}']`)
        ?.classList.toggle("has-text", Boolean(view.state.doc.textContent.trim()));
      event.plugins.datentraegerEditor = new Plugin({ view: () => ({ update: lamp }) });
      return;
    }
    const refresh = foundry.utils.debounce(() => this._zeigePruefliste(), 200);
    event.plugins.datentraegerEditor = new Plugin({
      view: editorView => {
        this.#editorView = editorView;
        const { dom } = editorView;
        requestAnimationFrame(() => {
          if (editorView.isDestroyed || this.#editorView !== editorView) return;
          dom.scrollTop = this.#textScroll;
          dom.addEventListener("scroll", () => (this.#textScroll = dom.scrollTop), { passive: true });
          this.#colors.paint(editorView);
        });
        return {
          update: (view, before) => {
            if (before.doc.eq(view.state.doc)) return;
            this.#colors.paint(view);
            refresh();
          },
          destroy: () => {
            if (this.#editorView !== editorView) return;
            this.#editorView = null;
            this.#colors.clear();
          }
        };
      }
    });
  }

  /** Draw the list of gaps again from the text as it is in the editor now. */
  _zeigePruefliste() {
    const list = this.element?.querySelector(".mdcj-gaps");
    const text = this.element?.querySelector("prose-mirror[name='system.text']");
    if (list && text) list.innerHTML = checklistHtml(this._pruefliste(text.value));
  }

  /** A press on a row of the list: select that marker in the text. */
  _springeZu(row) {
    const view = this.#editorView;
    if (!view || view.isDestroyed) return;
    const markers = markersIn(view.state.doc);
    let marker;
    if (row.dataset.dtValue) {
      marker = markers.find(m => m.kind === "value" && m.text.toLowerCase().includes(row.dataset.dtValue));
    } else {
      // The same marker can stand in the text twice: count along.
      const flat = s => s.replace(/\s+/g, " ");
      const { gaps } = this._pruefliste(this.element.querySelector("prose-mirror[name='system.text']").value);
      const n = Number(row.dataset.dtGap);
      const raw = gaps[n] && flat(gaps[n].raw);
      const nth = gaps.slice(0, n).filter(g => flat(g.raw) === raw).length;
      marker = markers.filter(m => m.kind === "gap" && flat(m.text) === raw)[nth];
    }
    if (marker) {
      const { TextSelection } = foundry.prosemirror ?? globalThis.ProseMirror;
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, marker.from, marker.to)).scrollIntoView());
    }
    view.focus();
  }

  /** A form field's value as it is now; of radio keys the pressed one. */
  _feldwert(name) {
    const el = this.element;
    return (el?.querySelector(`input[name='${name}']:checked`) ?? el?.querySelector(`[name='${name}']:not([type='radio'])`))?.value;
  }

  /** Lay one of the sheets on top: the text or a paper. */
  _zeigeBlatt(id) {
    this.#sheet = id;
    for (const tab of this.element.querySelectorAll("[data-dt-sheet]")) {
      const active = tab.dataset.dtSheet === id;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    }
    for (const sheet of this.element.querySelectorAll("[data-dt-sheet-body]")) sheet.hidden = sheet.dataset.dtSheetBody !== id;
  }

  _aktiviereBearbeiten() {
    for (const tab of this.element.querySelectorAll("[data-dt-sheet]")) {
      tab.addEventListener("click", () => this._zeigeBlatt(tab.dataset.dtSheet));
    }
    this.element.querySelector(".mdcj-gaps")?.addEventListener("click", event => {
      const row = event.target.closest(".mdcj-gap-row");
      if (row) this._springeZu(row);
    });
    this._aktiviereWertKnopf();
    this._aktiviereSerialWuerfel();
    const knopf = this.element.querySelector("[data-dt-aktion='markieren']");
    if (!knopf) return;
    // Mousedown nicht weitergeben, damit der Editor seine Auswahl behält.
    knopf.addEventListener("mousedown", event => event.preventDefault());
    knopf.addEventListener("click", event => {
      event.preventDefault();
      if (!this.#editorView || this.#editorView.isDestroyed) {
        ui.notifications.warn("DATENTRAEGER.Markieren.KeinEditor", { localize: true });
        return;
      }
      const art = this._feldwert("system.art") || this.document.system.art;
      const grund = grundstufe(Number(this._feldwert("system.cordex")) || this.document.system.cordex);
      const { difficulty } = wurfVon(this.document);
      const feld = this.element.querySelector("[name='system.entschluesseln.difficulty']")?.value;
      markiereAuswahl(this.#editorView, art, { grund, difficulty: feld ? Number(feld) : difficulty, werte: { ...weltwerte(), ...this._formularWerte() } });
    });
  }

  /**
   * The dice next to the serial number: a random one no other module in the world shows.
   * It only fills the field – Save Changes keeps it.
   */
  _aktiviereSerialWuerfel() {
    const knopf = this.element.querySelector("[data-dt-aktion='seriennummer']");
    const feld = this.element.querySelector("[name='system.seriennummer']");
    if (!knopf || !feld) return;
    knopf.addEventListener("click", event => {
      event.preventDefault();
      const andere = game.journal.contents.flatMap(eintrag => eintrag.pages.contents)
        .filter(p => p.type === SEITEN_TYP && p.id !== this.document.id)
        .map(p => ({ art: p.system.art, id: p.id, seriennummer: p.system.seriennummer }));
      const neu = zufaelligeSeriennummer(belegteSeriennummern(andere));
      if (!neu) return;
      feld.value = neu;
      feld.dispatchEvent(new Event("input", { bubbles: true }));
      feld.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  /** "Insert Value" (0.8.0): the carrier's values as the form has them now, plus the world values. */
  _aktiviereWertKnopf() {
    const knopf = this.element.querySelector("[data-dt-aktion='wert']");
    if (!knopf) return;
    knopf.addEventListener("mousedown", event => event.preventDefault());
    knopf.addEventListener("click", event => {
      event.preventDefault();
      if (!this.#editorView || this.#editorView.isDestroyed) {
        ui.notifications.warn("DATENTRAEGER.Markieren.KeinEditor", { localize: true });
        return;
      }
      fuegeWertEin(this.#editorView, { ...this._formularWerte(), reader: L("DATENTRAEGER.Werte.Reader") }, weltwerte());
    });
  }

  /** The carrier's own values as the form has them now, saved or not. */
  _formularWerte() {
    const page = this.document;
    return traegerWerte({
      art: this._feldwert("system.art") || page.system.art,
      name: this._feldwert("name") || page.name,
      id: page.id,
      seriennummer: this._feldwert("system.seriennummer") ?? page.system.seriennummer
    });
  }

  _aktiviereAnsicht() {
    const el = this.element;
    const page = this.document;
    const klick = (aktion, fn) => el.querySelector(`[data-dt-aktion='${aktion}']`)?.addEventListener("click", event => {
      event.preventDefault();
      fn(event);
    });

    cordexAufloesen(el, L("DATENTRAEGER.Ansicht.Cordex"));

    for (const knopf of el.querySelectorAll("[data-dt-als]")) {
      knopf.addEventListener("click", event => {
        event.preventDefault();
        this.#ansichtAls = knopf.dataset.dtAls;
        this.render();
      });
    }
    klick("leser", () => oeffneLeserFenster());
    // As Foundry's own edit button does it: in the journal's window, also when that one was popped out
    klick("bearbeiten", () => {
      const journal = page.parent?.sheet;
      if (journal?.rendered && journal.renderChild) journal.renderChild(page.sheet);
      else page.sheet.render({ force: true });
    });
    klick("zeigen", () => zeigenDialog(page));
    klick("von-hand", () => vonHandDialog(page));
    klick("entschluesseln", () => entschluesseln(page));
    klick("freigeben", () => freigeben(page));
    klick("beute", async () => {
      const neu = !beuteVon(page);
      await beuteAnlegen(page);
      if (neu) this.render();   // the button now opens the item
    });
    klick("karte", () => kartenDialog(page));
    klick("zuruecksetzen", async () => {
      const versuch = versuchVon(page);
      const ja = await ask({
        title: L("DATENTRAEGER.Entschluesseln.Zuruecksetzen"),
        icon: "fa-rotate-left",
        img: `modules/${MODUL_ID}/assets/icons/${page.system.art}.webp`,
        question: F("DATENTRAEGER.Entschluesseln.ZuruecksetzenFrage", { seite: `<strong>${escapeHtml(page.name)}</strong>` }),
        note: (versuch ? `${escapeHtml(F("DATENTRAEGER.Entschluesseln.ZuruecksetzenWurf", { name: versuch.actorName, stufe: versuch.stufe, total: versuch.total }))} ` : "")
          + escapeHtml(L(wurfKey(page, "ZuruecksetzenFolge"))),
        yes: L("DATENTRAEGER.Entschluesseln.Zuruecksetzen"),
        yesIcon: "fa-rotate-left",
        danger: true
      });
      if (ja) zuruecksetzen(page);
    });

    // Rauschteppich: Regler gilt nur für diesen Client, Startwert kommt von der Seite.
    const regler = el.querySelector("input[data-dt-rauschen]");
    const audio = el.querySelector(".dt-audio audio");
    const staerke = () => Number(regler?.value ?? page.system.rauschen) || 0;
    const art = page.system.art;
    regler?.addEventListener("input", () => setzeRauschStaerke(staerke()));
    // Der Player stoppt nur das Rauschen, das er selbst gestartet hat – nicht das von „Für alle“.
    let vomPlayer = false;
    markierePlayer(el.querySelector(".dt-audio"));
    if (audio) {
      audio.addEventListener("play", () => {
        // Während der GM für alle abspielt, bleibt der eigene Player stumm.
        if (laeuftFuerAlle()) {
          audio.pause();
          return;
        }
        vomPlayer = true;
        starteRauschen(staerke(), art);
      });
      const ende = () => {
        if (!vomPlayer) return;
        vomPlayer = false;
        stoppeRauschen();
      };
      audio.addEventListener("pause", ende);
      audio.addEventListener("ended", ende);
    }
    klick("fuer-alle", () => {
      if (!page.system.audio) return ui.notifications.warn("DATENTRAEGER.Audio.KeineDatei", { localize: true });
      vomPlayer = false;
      if (audio && !audio.paused) audio.pause();
      fuerAlleAbspielen(page.system.audio, { rauschen: staerke(), art });
    });
    klick("stopp-alle", () => fuerAlleStoppen());

    const ansicht = el.querySelector(".datentraeger-ansicht") ?? el;
    klick("neu", () => starteAufbau(ansicht));

    // Aufbau beim ersten Anzeigen und wenn sich Text, Ergebnis oder Zustand ändern –
    // nicht, wenn der GM nur die Ansicht umschaltet.
    const versuch = versuchVon(page);
    const zustand = zustandVon(page);
    const schluessel = [
      fnv1a(page.system.geheim || page.system.text || ""), stufeVon(page) ?? "", gruppenTotalVon(page) ?? "",
      versuch?.stufe ?? "", versuch?.geteilt ?? "", zustand.zerstoert, zustand.zerfallen.length
    ].join("|");
    if (schluessel !== this.#aufbauSchluessel) {
      this.#aufbauSchluessel = schluessel;
      starteAufbau(ansicht);
    }
  }
}
