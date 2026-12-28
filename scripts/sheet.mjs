import { MODUL_ID, SEITEN_TYP, KATEGORIEN_JE_ART, NUR_FUER_ART, OHNE_LESER, OHNE_TEXT, STANDARD_ANCESTRY, lueckenWort } from "./konstanten.mjs";
import { luecken, htmlZuText, escapeHtml, falte } from "./syntax.mjs";
import { beschreibeLeser, grundstufe } from "./sicht.mjs";
import { spielerCharaktere, erkannteAncestries, meinCharakter, charakterVon } from "./leser.mjs";
import { LeserFenster } from "./leser-fenster.mjs";
import { markiereAuswahl } from "./markieren.mjs";
import { fuerAlleAbspielen, fuerAlleStoppen, laeuftFuerAlle, markierePlayer } from "./audio.mjs";
import { zeigenDialog } from "./zeigen.mjs";
import {
  stufeVon, gruppenTotalVon, versuchVon, zustandVon, wurfVon, zuruecksetzen, sichtFuer, istEigenerVersuch,
  grundstufeVon, istUebersetzen, wurfKey, werteVon
} from "./seite.mjs";
import {
  automatischeSeriennummer, belegteSeriennummern, kopfZeilen, pruefeWerte, traegerWerte, zufaelligeSeriennummer, STANDARD_KOPF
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
import { ask } from "./ui.mjs";
import { gmStep, playerStep, shortNames } from "./next-step.mjs";

const { JournalEntryPageHandlebarsSheet } = foundry.applications.sheets.journal;

const L = key => game.i18n.localize(key);
const F = (key, data) => game.i18n.format(key, data);

/** Text mit Foundry-Verweisen (@UUID, [[/r]] …) anreichern. */
function anreichern(html, document, secrets) {
  return foundry.applications.ux.TextEditor.implementation.enrichHTML(html ?? "", { relativeTo: document, secrets });
}

function kurz(text, max = 70) {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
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
    position: { width: 700, height: 780 }
  };

  static EDIT_PARTS = {
    header: super.EDIT_PARTS.header,
    inhalt: {
      template: `modules/${MODUL_ID}/templates/bearbeiten.hbs`,
      // „scrollable“ als Klasse: Foundry schneidet den Inhalt von Seitensheets sonst ab
      classes: ["standard-form", "scrollable"],
      scrollable: [""]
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
      readers: { aktion: "leser", icon: "fa-glasses", label: L("DATENTRAEGER.Ansicht.Leser"), tip: "" }
    };
    // Locked passages exist only on modules, Cordex only on Anthanen Discs; a second attempt needs a reset first.
    const da = ["show", "enter", "loot", "card", "readers"].filter(k =>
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
    context.lueckenHilfe = (KATEGORIEN_JE_ART[system.art] ?? []).map(lueckenWort).join(" · ");
    context.istModul = system.art === "modul";
    context.autoSeriennummer = automatischeSeriennummer(page.id);
    context.netze = context.istModul ? bekannteNetze() : [];
    context.kopfStandard = STANDARD_KOPF;
    context.wurfTitel = L(wurfKey(page, "Titel"));
    context.wurfErklaerung = L(wurfKey(page, "Erklaerung"));

    const { difficulty } = wurfVon(page);
    const grund = grundstufeVon(page) || grundstufe(null);
    const charaktere = spielerCharaktere();
    const namen = new Set(charaktere.flatMap(a => {
      const f = falte(a.name);
      return [f, f.split(" ")[0]];
    }));
    const ancestries = new Set([falte(STANDARD_ANCESTRY), ...charaktere.flatMap(a => [...erkannteAncestries(a)])]);

    context.markierungen = luecken(daten.text).map(l => ({
      nr: l.nr + 1,
      art: l.art ?? l.artRoh,
      wort: l.art ? lueckenWort(l.art) : l.artRoh,
      gueltig: l.gueltig,
      leser: OHNE_LESER.has(l.art) ? "–" : (beschreibeLeser(l, difficulty, grund).join(", ") || L("DATENTRAEGER.Bearbeiten.Niemand")),
      text: kurz(htmlZuText(l.inhalt)),
      ersatz: l.ersatz ? kurz(htmlZuText(l.ersatz)) : null,
      warnungen: this._pruefe(l, system.art, namen, ancestries)
    }));
    // Values (0.8.0): what each {{#name}} shows – or why it shows nothing.
    const leserText = L("DATENTRAEGER.Werte.Reader");
    context.werte = pruefeWerte(daten.text, { ...werteVon(page), reader: leserText }, system.art).map(w => ({
      name: `#${w.name}`,
      wert: w.wert,
      warnung: w.warnung === "nurModul" ? L("DATENTRAEGER.Warnung.WertNurModul")
        : w.warnung === "unbekannt" ? F("DATENTRAEGER.Warnung.UnbekannterWert", { name: w.name }) : null
    }));
  }

  /** Hinweise zu einer Markierung – Tippfehler fallen so vor dem Spielabend auf. */
  _pruefe(l, seitenArt, namen, ancestries) {
    const w = [];
    if (!l.gueltig) w.push(F("DATENTRAEGER.Warnung.UnbekannteArt", { art: l.artRoh }));
    if (l.ueberBlock) w.push(L("DATENTRAEGER.Warnung.UeberAbsatz"));
    if (l.gueltig && !l.inhalt && !OHNE_TEXT.has(l.art)) w.push(L("DATENTRAEGER.Warnung.LeerText"));
    if (OHNE_LESER.has(l.art) && l.leser.length) w.push(L("DATENTRAEGER.Warnung.ZerfallenOhneLeser"));
    if (l.gueltig && NUR_FUER_ART[l.art] && NUR_FUER_ART[l.art] !== seitenArt) {
      w.push(F("DATENTRAEGER.Warnung.FalscheArt", { kategorie: l.art, art: L(`DATENTRAEGER.Art.${NUR_FUER_ART[l.art]}`) }));
    }
    for (const regel of l.leser) {
      if (regel.art === "charakter" && !namen.has(falte(regel.name))) w.push(F("DATENTRAEGER.Warnung.UnbekannterCharakter", { name: regel.name }));
      if (regel.art === "ancestry" && !ancestries.has(falte(regel.name))) w.push(F("DATENTRAEGER.Warnung.UnbekannteAncestry", { name: regel.name }));
      if (regel.art === "cordex" && l.art !== "untranslated") w.push(F("DATENTRAEGER.Warnung.CordexNurUntranslated", { level: regel.level }));
    }
    return w;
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
   * Ein kleines Plugin merkt sich den Editor des Haupttexts,
   * damit der Knopf „Lücke markieren“ an die Auswahl kommt.
   * @param {Event & {plugins: Record<string, object>}} event
   */
  _editorPlugins(event) {
    const name = event.target?.getAttribute?.("name") ?? event.target?.name;
    if (name !== "system.text" || !event.plugins) return;
    const { Plugin } = foundry.prosemirror ?? globalThis.ProseMirror;
    event.plugins.datentraegerEditor = new Plugin({
      view: editorView => {
        this.#editorView = editorView;
        return {
          destroy: () => {
            if (this.#editorView === editorView) this.#editorView = null;
          }
        };
      }
    });
  }

  _aktiviereBearbeiten() {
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
      const art = this.element.querySelector("[name='system.art']")?.value || this.document.system.art;
      const grund = grundstufe(Number(this.element.querySelector("[name='system.cordex']")?.value) || this.document.system.cordex);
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
    const el = this.element;
    const page = this.document;
    return traegerWerte({
      art: el.querySelector("[name='system.art']")?.value || page.system.art,
      name: el.querySelector("input[name='name']")?.value || page.name,
      id: page.id,
      seriennummer: el.querySelector("[name='system.seriennummer']")?.value ?? page.system.seriennummer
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
