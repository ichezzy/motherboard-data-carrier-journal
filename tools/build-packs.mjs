/**
 * Builds the compendium with the official Foundry CLI (like Adversaries and Ferrond):
 *   packs/cordex  "Motherboard: Cordex" – the features Cordex (Level 1) to Cordex (Level 3)
 *
 *   node tools/build-packs.mjs        -> into the repo (packs/ is not in git)
 *   buildPacks(target)                -> into another module folder (release)
 *
 * The entries come from scripts/cordex-feature.mjs. Foundry's LOCK and LOG files are removed
 * afterwards – Foundry makes its own.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compilePack } from "@foundryvtt/foundryvtt-cli";
import { MODUL_ID } from "../scripts/konstanten.mjs";
import { CORDEX_PACK, CORDEX_FEATURE_LEVEL, cordexFeatureDaten } from "../scripts/cordex-feature.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STATS = Object.freeze({ coreVersion: "14.365", systemId: "daggerheart", systemVersion: "2.12.9" });

/** The compendium's documents, ready for compilePack. */
export function cordexDokumente() {
  return CORDEX_FEATURE_LEVEL.map(level => {
    const doc = cordexFeatureDaten(level);
    return { ...doc, _stats: { ...STATS }, _key: `!items!${doc._id}` };
  });
}

/** Remove LevelDB's LOCK and LOG files below a folder. */
export function packsAufraeumen(ordner) {
  if (!fs.existsSync(ordner)) return;
  for (const eintrag of fs.readdirSync(ordner, { withFileTypes: true })) {
    const voll = path.join(ordner, eintrag.name);
    if (eintrag.isDirectory()) packsAufraeumen(voll);
    else if (/^(LOCK|LOG(\.old)?)$/.test(eintrag.name)) fs.rmSync(voll);
  }
}

async function packen(dokumente, name, ziel) {
  const quelle = fs.mkdtempSync(path.join(os.tmpdir(), `${MODUL_ID}-${name}-`));
  try {
    for (const doc of dokumente) {
      const datei = `${doc.name.replace(/[^A-Za-z0-9]+/g, "_")}_${doc._id}.json`;
      fs.writeFileSync(path.join(quelle, datei), JSON.stringify(doc, null, 2) + "\n", "utf8");
    }
    const ordner = path.join(ziel, "packs", name);
    fs.rmSync(ordner, { recursive: true, force: true });
    await compilePack(quelle, ordner);
  } finally {
    fs.rmSync(quelle, { recursive: true, force: true });
  }
}

/** Build every compendium into <target>/packs. */
export async function buildPacks(ziel = ROOT) {
  await packen(cordexDokumente(), CORDEX_PACK, ziel);
  packsAufraeumen(path.join(ziel, "packs"));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildPacks();
  console.log(`Built packs/${CORDEX_PACK} (${CORDEX_FEATURE_LEVEL.length} features).`);
}
