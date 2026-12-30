# Motherboard: Data Carrier Journal

A Foundry VTT module for the *White Signal* campaign (Daggerheart by Foundryborne). It adds a journal page type, **Data Carrier**: text with gaps that each character reads differently, optional audio, decryption rolls with consequences, and data carriers players can find on the map.

- Foundry **v14** (checked against the 14.365 client code), Daggerheart **2.12.9**
- Plain ES modules, no build step. Tests: `node --test`
- Module ID `motherboard-data-carrier-journal`, page type `motherboard-data-carrier-journal.datentraeger`

> **Work in progress.** 0.6 simplified the gap system (two carrier types, the same five gap categories), moved the frame to the shared Motherboard UI look and made unlocking automatic. 0.7.0 makes Anthanen Discs Cordex with a level per character, 0.7.1 lets CTC Modules type their text, 0.7.2 puts the Cordex level on the character sheet as a feature. 0.8 adds values the device fills in itself, like its serial number. 0.9 adds network and master cards with a window that manages them. 0.10 rebuilds every window: one button for the next step, and the look of a device put together in Ferrond. See *Roadmap*.

## Installation

In Foundry: **Add-on Modules → Install Module →** paste this manifest URL:

```
https://github.com/ichezzy/motherboard-data-carrier-journal/releases/latest/download/module.json
```

Then enable *Motherboard: Data Carrier Journal* in your world.

## Using it

**Create a page:** In a journal, *Add Page* → type **Data Carrier**. Choose the type – **Anthanen Disc** (ancient, written in Cordex, can carry audio) or **Data Carrier (modern)** – a module, no audio – then write. In the edit window the text lies on the left, on the carrier's own screen; *Cost*, *Hint* and *GM Note* are papers behind it (a lit lamp on the tab: something is written there). The settings are on the right: type, roll, serial number, network, header, image – or audio and noise bed. An Anthanen Disc also gets a **Cordex Level** (1–3, default 1). Pages of the old type *Signal* load as Anthanen Discs.

**Mark a gap:** Select text → **Mark Gap** → pick the category; the dialog shows only the fields it needs (DC, replacement, access level, Cordex level, readers) and, on a strip of the carrier's screen, what players will see in that sentence and what opens it. The module writes the marker as plain text around the selection. In the editor every gap has its category's colour, the same as in the GM's view. The list under the text follows while you write: what each gap hides, what opens it, and warnings about typos and categories that don't fit the type. A click on a row selects that gap in the text.

**View:** Each player sees the page the way their character can read it. The GM sees everything highlighted (tooltip: gap and readers) and gets a tag above the screen. It says where things stand (who can open the page, what the roll did, its cost or hint) and has one filled button for the next click: **Create Loot Item** while nobody can open the page, then **Enter Result…** for a roll at the table. Below it: *View as* a player (an open eye can open the page), **Show to Players…** (a ladder of the five results with how many passages each opens, suggested from the last Duality roll in chat; **Only Set Result** changes the result without opening the page), **Access Card…** on modules, **Readers** on Anthanen Discs, **Reset**.

**Look:** Each type has its own animated skin – a module types its text character by character, in bursts like incoming data; a journal with data carriers opens as a reading device with a lit key per page, Anthanen Discs as a hologram. The setting *Journal Window* brings Foundry's own window back. *Motion* turns animations off.

**Audio (Anthanen Discs):** Everyone can play it in the window, with a quiet noise bed underneath. The GM can *Play for Everyone*.

## Marker syntax

```
{{untranslated | Cordex 2: Salvage on demand.}}
{{redacted | DC 18: Name of the client}}
{{overwritten: The debt is open >> The debt is settled}}
{{locked | Level 2: Balance 12 Kn >> Version 3.0 required}}
{{corrupted: Westhalde}}
{{corrupted}}
```

- `{{ category | readers : text >> replacement }}` – only category and text are required; `{{corrupted}}` needs no text.
- **Readers** (one rule is enough): `@Erinys` = character · `Success with Hope` = readable from this roll result on · `DC 18` = readable from this decryption total on · `Level 2` = readable with an access card of level 2+ made for this data carrier · `Cordex 2` = the Cordex level of an untranslated passage · any other word = ancestry (e.g. `Clank`; on untranslated passages `Clank` counts as `Cordex 1`).
- `>> replacement` for overwritten and locked (default *Insufficient Permissions*).
- Older words still work and map onto the five categories: decayed, cutoff, infested → corrupted · static → redacted · crosstalk → overwritten · foreign → untranslated, plus the German words. Case doesn't matter. A marker stays inside one paragraph. Foundry syntax (`[[/r …]]`, `@UUID[…]{…}`) may appear inside.

| Category | Anthanen Disc shows | Module shows | Opens |
|---|---|---|---|
| corrupted | dark gap | character garbage | never – lost for everyone; without text everything after it is lost |
| overwritten | the replacement (or nothing) – nobody notices | same | decryption total ≥ page Difficulty + 5 (or own DC); then marked as *restored* |
| redacted | noise ░▒▓ | black bars | decryption total ≥ page Difficulty (or own DC) |
| locked | the message box | same | access card of the level, or by roll (page Difficulty or own DC) – meant for modules |
| untranslated | Cordex glyphs | same | Cordex level of the passage (default: one above the disc's), or by Translate from one level below – meant for Anthanen Discs |

**Cordex glyphs:** an own script built from parts (40 glyphs), drawn as SVG with a circuit trace under each word. A whole word becomes 2–5 glyphs, so it can't be decoded letter by letter.

## Cordex

Anthanen Discs are written in Cordex, the language of the Anthanen.

- **Level per character (0–3):** set only by the GM in the **Readers** window (*Configure Settings* or the GM's tag on an Anthanen Disc). *Auto*: Clanks read Cordex 1, everyone else 0. Beside each character the window shows three words, one per level, the way that character sees them on a disc. The levels live in a world setting players can't change. Old *reads like Clank* checkmarks were taken over once (yes → 1, no → 0).
- **Base level per disc (1–3):** the level needed for the disc's unmarked text. Below it, the whole disc is Cordex glyphs – including passages a roll would otherwise open.
- **Harder passages:** `{{untranslated | Cordex 2: …}}`. Without a level a passage sits one above the disc's base level.
- **Reading:** own level ≥ the text's level → readable. Exactly one level below → only by **Translate**, if the total reaches the DC (page Difficulty + 5, or the passage's own `DC n`). Further below, or Cordex 0 → glyphs only.
- **Translate** is the roll on Anthanen Discs (modules keep **Decrypt**): only characters with Cordex 1 or higher, once per disc, same consequences. Shared with everyone, the whole group reads what the translator read.
- **On the character sheet:** every character with Cordex 1–3 has the passive feature *Cordex (Level n)* under Features (Sleek sheet: *Extra*), from the compendium **Motherboard: Cordex** (pack folder *Motherboard*). The module keeps it in line: a new level swaps it, level 0 removes it, a deleted one comes back. Only the active GM's client writes it.

## Values

Placeholders the device fills in itself – one text fits many data carriers, each shows its own values.

- `{{#serial}}` – the serial number (modules only). Every module has its own, e.g. `C-0062`, worked out from the page and always the same; type your own in *Serial Number* in the edit window to override it, or roll one with the dice next to the field (a number no other module has; Save Changes keeps it).
- `{{#name}}` – the page's name.
- `{{#reader}}` – the reading character's name (a player without a character: the player's name). The GM sees *Reader*.
- **World values** – your own, the same in every data carrier: *Configure Settings → Values*, e.g. `cyware` = `2.179` for `{{#cyware}}`. Change one there, press **Save**, and every open data carrier shows the new one at once; closing the window with unsaved changes asks first. Names are letters, digits, `-` and `_`; `serial` and `name` are taken.
- **Insert Value** next to *Mark Gap* lists every value with what it shows right now; a click puts the marker where the cursor is.
- **Header:** a module shows `Serial Number: {{#serial}}` and `Cyware: Cyware {{#cyware}}` at the top of its screen. *Header* in the edit window takes your own lines (values work, e.g. a cracked `Cyware: NullWare 0.3`); the *Show* switch beside it turns it off.
- On a module a value shows in hotter phosphor; on an Anthanen Disc it looks like the text around it (Cordex included). It works inside a gap too: `{{redacted | DC 15: Serial {{#serial}}}}`.
- The list under the text shows what each value stands for and flags unknown names. Players see nothing for an unknown value, the GM sees its name in red.

## Decrypting

Each page has a **Trait** and a **Difficulty**. A player presses the big key under the screen, **Decrypt** (on Anthanen Discs: **Translate**, see *Cordex*), with their character – the assigned one, or else a character they own (the selected token's, if several) → the normal Daggerheart roll dialog → the GM's client checks the roll in the chat message itself and records the result. **Once per data carrier.** At first only the roller sees the result; the key turns into **Share with Everyone**. The roll total is compared against every passage's DC.

| Result | Consequence for the data carrier |
|---|---|
| Critical Success / Success with Hope | none |
| Success with Fear | **Cost** – only the GM sees the text from the *Cost* field |
| Failure with Hope | one passage becomes corrupted for everyone; the roller gets the *Hint* |
| Failure with Fear | destroyed – unreadable for everyone |

**Dice at the table:** **Enter Result…** lets the GM record a physical roll (character, total, Hope/Fear/Critical) with the same consequences – the dialog's screen says what the roll will do before you enter it; the character's players get the result as a whisper. A result counts as *their own* for every player who owns the character.

## Findings, loot, the map

- **Findings journal:** gets one page per data carrier with what the whole group has seen (after *Show to Players…* or *Share with Everyone*). It is found by its ID – move or rename it freely.
- **Create Loot Item:** makes a loot item pointing to the page (icon by type). If there already is one in the Items sidebar, the button opens it. The item sheet gets a wide **Read Data Carrier** button under picture and name.
- **On the map:** drag a data carrier page or its loot item onto a scene → a tile, hidden at first (right-click → eye reveals it). Players double-click it within *Very Close* range and press **Pick Up** (then **Read Data Carrier** right away or later from the inventory) or **Read It Here**; the GM's client checks token, range and visibility.
- **Unlocking:** as soon as a character carries the loot item – dragged onto the sheet, picked up on the map, traded – every player who owns that character gets exactly that page (*Observer*, journal *Limited*); other pages in the same journal stay closed. Reading a data carrier on the map unlocks it for that player only. Items received while no GM was online are unlocked at the GM's next login.
- **Player journal folder:** the first unlock moves the journal into this folder (setting), once – move it anywhere afterwards. The Findings journal is created there too. Tip: one data carrier per journal.
- **Access cards:** the **Access Card…** button on a module's GM tag creates a card for that module, level 1–3 (the page's highest locked level is preselected; the dialog shows the card as it will be) – or writes the module onto a card the group already has, so one card opens many modules, each up to its own level (*Card* in the dialog; choosing the same module again changes its level). *Opens* picks what a right is for: this module, every CTC Module of its **network** (give modules a *Network* in the edit window, e.g. `Cyware Technologies` – modules you add to it later open too), or every module (a **master card**). A Level 2 right opens `Level 1` and `Level 2` passages of that module (or of the network), nowhere else. Every copy of the card (in the Items sidebar, in inventories) gets the new description listing its modules with their serial numbers; a name or picture you didn't change follows. Cards are registered in a GM-only setting, so self-made cards don't count; cards from 0.5.2 (not bound to a module) open nothing.
- **Access Cards window** (*Configure Settings → Access Cards*, or *Manage Cards* in the Access Card dialog): every card still in the world, drawn as the card it is, with who carries it and what it opens; the ones somebody carries come first. Change a level or take an access off – at once, on every copy. **Block Card** for a stolen or reported card: it opens nothing anywhere from that moment on, while it stays with its holder and looks the same; **Unblock Card** brings it back.
- **Settings:** folder for created items, player journal folder, size on the map, Readers (Cordex levels), Values, Access Cards.

## Secrecy – honestly

Foundry v14 sends **every** user all journals, all settings and all compendium contents – permissions only hide things in the interface (checked in the server code).

**Secret Mode** (*Configure Settings → Motherboard: Data Carrier Journal → Secret Mode*): text, GM note, cost and hint are stored **encrypted** in the world (AES-GCM, key derived from your passphrase with PBKDF2). The passphrase stays in your browser and never reaches the server. Players ask your client via `User#query` – the server forwards the request only to you, with the real sender – and get only their own view back. **The GM has to be online** and have entered the passphrase.

- Write the passphrase down – without it, encrypted pages can't be opened again.
- Name, type, image and audio of a page are not encrypted.
- Without Secret Mode, filtering happens in the player's browser and is readable via the developer console.

## Development

```
node --test                        # parser, view, Cordex, rolls, map geometry, access cards
node tools/cordex-vorschau.mjs     # all Cordex glyphs as HTML
```

- **Compendium:** `npm install` once, then `node tools/build-packs.mjs` builds `packs/cordex` from `scripts/cordex-feature.mjs` with the official Foundry CLI. `packs/` is not in git; deploy and publish build it themselves.
- **Publish a release:** double-click `Modul veröffentlichen.bat` – runs the tests, checks for uncommitted changes, shows what's new since the last release, asks, then builds the compendium, packages the module (`tools/zip.mjs`) and creates a GitHub release with `module.json` and the ZIP. The version comes from `module.json`.
- **Copy to your own server for testing:** `tools/deploy.ps1` (target in `tools/ziel.txt`, not in git, e.g. `myserver:/path/to/foundry/Data/modules/motherboard-data-carrier-journal`). While a world runs it leaves the compendium on the server alone (Foundry keeps it open; replacing it would break it) – to update it, *Return to Setup* and run it again.
- `tools/vorschau.html` previews the skins without Foundry; with `?compare=1` it draws without animation, and `styleSnapshot()` in the console lists the computed styles – for checking that a CSS change leaves the reading screen alone.
- **The look:** windows, dialogs, bars and buttons use the shared *Motherboard UI* kit (root class `.mdcj-ui`, GM windows also `.mb-gm`, phosphor accent). `styles/motherboard-ui.css` is generated – don't edit it; change the kit and run `node tools/kit.mjs <kit bundle.css> <kit tokens.json>`. The module's own frame parts sit at the end of `styles/datentraeger.css`. The in-world reading screen (hologram, skins, gaps, Cordex) has its own styles and doesn't use the kit.
- Code layout: pure, testable logic in `scripts/syntax.mjs`, `sicht.mjs`, `cordex.mjs`, `cordex-feature.mjs`, `werte.mjs`, `zugangsrechte.mjs`, `wurf.mjs`, `karte-logik.mjs`, `konstanten.mjs`; Foundry glue in the rest (`sheet.mjs` for the page sheet, `anfragen.mjs` for GM queries, `geheim.mjs` + `krypto.mjs` for Secret Mode). Console API: `game.modules.get("motherboard-data-carrier-journal").api`

## Roadmap

1. ✔ Page type, markers, per-reader view, Clank rule, audio
2. ✔ Skins, hologram window, Cordex glyphs, noise bed, read levels from the Duality result
3. ✔ Secret Mode, decryption roll with consequences, Findings, loot, map, DC per passage, manual results, access cards (0.5.2)
4. ✔ **0.6.0 – simplification:** two types (*Anthanen Disc* with audio · *CTC Module* without audio; Signal pages become Anthanen Discs), the same five categories for both, overwritten restorable by roll, characters by ownership, whispered manual results
   **0.6.1:** windows, dialogs and bars in the shared Motherboard UI look (the reading screen stays as it is)
   **0.6.2:** automatic unlocking when a character receives the item, a player journal folder, access cards bound to one module
5. ✔ **0.7 – Cordex:** ✔ **0.7.0:** Anthanen Discs always in Cordex with a base level; Cordex level 0–3 per character (set by the GM, Clanks start at 1); Translate roll from one level below
   ✔ **0.7.1:** CTC Modules type their text character by character
   ✔ **0.7.2:** compendium *Motherboard: Cordex* with the feature Cordex (Level 1–3), kept on every character automatically; frame on the extended Motherboard UI kit
6. ✔ **0.8 – Values:** ✔ **0.8.0:** `{{#serial}}` and `{{#name}}`, a serial number per CTC Module, world values in the *Values* window, an *Insert Value* button, the serial number on access cards
7. ✔ **0.9 – Access cards 2:** ✔ **0.9.0:** `{{#reader}}`, the text editor keeps its height, one card for several modules, network cards and master cards, a header with serial number and Cyware on modules, *Insufficient Permissions* as the locked default, the kit's round 2 (buttons keep their look next to Carolingian UI), the *Access Cards* window with blocking · ✔ **0.9.1:** the kit's round 2b (form rows, file picker and text weight hold up next to Carolingian UI) · ✔ **0.9.2:** a dice next to *Serial Number* rolls one no other module has · ✔ **0.9.3:** the module's styles load without a cascade layer, so windows, buttons and fields really keep their look next to Carolingian UI
8. ✔ **0.10 – Windows:** ✔ **0.10.0:** one key for players under the screen, a tag that shows the GM the next click, picking a carrier up first and reading it later, dialogs that show what will happen, writing on the carrier's own screen with gaps in colour, cards drawn as the cards they are, the journal as a reading device; sheet metal, keys, lamps and dark paper from the kit's rounds 3 to 5
9. Later: text from audio (forced alignment), gaps in the audio per listener
