import { MODUL_ID, SEITEN_TYP } from "./konstanten.mjs";
import { DatentraegerDaten } from "./datenmodell.mjs";
import { DatentraegerSheet, oeffneLeserFenster, ansichtenNeuZeichnen } from "./sheet.mjs";
import { registriereEinstellungen, wendeBewegungAn } from "./einstellungen.mjs";
import { registriereSocket, fuerAlleAbspielen, fuerAlleStoppen } from "./audio.mjs";
import { registriereFenster } from "./fenster.mjs";
import { letzterDualityWurf, zeigenDialog } from "./zeigen.mjs";
import { registriereGeheimEinstellungen, ladeSchluessel, geheimStand } from "./geheim.mjs";
import { GeheimFenster } from "./geheim-fenster.mjs";
import { registriereAnfragen } from "./anfragen.mjs";
import { registriereFundeEinstellung, fundeAktualisieren } from "./funde.mjs";
import { registriereBeute, beuteAnlegen } from "./beute.mjs";
import { registriereKarte, traegerHinlegen, gegenstandHinlegen } from "./karte.mjs";
import { registriereKarten, zugangskarteAnlegen, kartenDialog, oeffneKartenFenster } from "./karten.mjs";
import { registriereOrdnerEinstellungen } from "./ordner.mjs";
import * as syntax from "./syntax.mjs";
import * as sicht from "./sicht.mjs";
import * as leser from "./leser.mjs";
import { cordexText, cordexHtml } from "./cordex.mjs";
import { zieheAlteDatenUm } from "./umzug.mjs";
import { registriereCordex, cordexUmzug, cordexVon, setzeCordex } from "./leser.mjs";
import { registriereCordexFeature, cordexFeaturesAbgleichen } from "./cordex-charakter.mjs";
import { registriereWeltwerte } from "./weltwerte.mjs";

Hooks.once("init", () => {
  CONFIG.JournalEntryPage.dataModels[SEITEN_TYP] = DatentraegerDaten;

  foundry.applications.apps.DocumentSheetConfig.registerSheet(
    foundry.documents.JournalEntryPage,
    MODUL_ID,
    DatentraegerSheet,
    { types: [SEITEN_TYP], makeDefault: true, label: "DATENTRAEGER.Sheet" }
  );

  registriereEinstellungen();
  registriereGeheimEinstellungen(GeheimFenster);
  registriereFundeEinstellung();
  registriereAnfragen();
  registriereFenster();
  registriereOrdnerEinstellungen();
  registriereBeute();
  registriereKarte();
  registriereKarten();
  registriereCordex();
  registriereCordexFeature();
  registriereWeltwerte();

  // Für Makros und zum Nachsehen in der Konsole: game.modules.get("motherboard-data-carrier-journal").api
  game.modules.get(MODUL_ID).api = {
    syntax, sicht, leser, cordexText, cordexHtml,
    oeffneLeserFenster, fuerAlleAbspielen, fuerAlleStoppen, letzterDualityWurf, zeigenDialog,
    geheimStand, fundeAktualisieren, beuteAnlegen, traegerHinlegen, gegenstandHinlegen,
    zugangskarteAnlegen, kartenDialog, oeffneKartenFenster, cordexVon, setzeCordex, cordexFeaturesAbgleichen
  };
});

Hooks.once("ready", async () => {
  registriereSocket();
  wendeBewegungAn();
  if (game.user.isGM) {
    await ladeSchluessel();
    ansichtenNeuZeichnen();
  }
  // Old pages and checkmarks first, then the checkmark "reads like Clank" becomes a Cordex level (0.7.0),
  // then every character gets the feature of its level (0.7.2).
  zieheAlteDatenUm().then(cordexUmzug).catch(err => console.error(`${MODUL_ID} | Migration failed`, err))
    .then(cordexFeaturesAbgleichen);
});

// A Cordex level changed (0.7.0): every open data carrier and the Readers window show it at once.
Hooks.on(`${MODUL_ID}.cordex`, () => {
  ansichtenNeuZeichnen();
  foundry.applications.instances.get("datentraeger-leser")?.render();
});

// World values changed (0.8.0): every open data carrier shows the new ones, the Values window too.
Hooks.on(`${MODUL_ID}.werte`, () => {
  ansichtenNeuZeichnen();
  foundry.applications.instances.get("datentraeger-werte")?.neuLaden();
});

// Access cards changed (0.9.0 – a new access, a level, a block): every open data carrier shows it at once,
// the Access Cards window too.
Hooks.on(`${MODUL_ID}.karten`, () => {
  ansichtenNeuZeichnen();
  foundry.applications.instances.get("datentraeger-karten")?.render();
});

// A card item came, went or changed hands: the Access Cards window shows the holders again.
for (const hook of ["createItem", "updateItem", "deleteItem"]) {
  Hooks.on(hook, item => {
    if (item.getFlag?.(MODUL_ID, "zugang")?.karte) foundry.applications.instances.get("datentraeger-karten")?.render();
  });
}

// Kommt der GM online (oder geht), holen wartende Spieler ihre Sicht neu.
Hooks.on("userConnected", user => {
  if (user.isGM) ansichtenNeuZeichnen();
});
