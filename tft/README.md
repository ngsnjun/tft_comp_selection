# TFT Comp Finder

Pick the units you hit and the augments you took; the site suggests comps that fit them, shows the current
TFT Academy tier for each, op.gg stats, and item builds.

## Put it on GitHub (auto-updating)

1. Create a new repository on GitHub and upload/push everything in this folder (including `.github/`).
2. Repo **Settings → Pages**: Source = "Deploy from a branch", branch = `main`, folder = `/ (root)`. Save.
   The site appears at `https://<your-user>.github.io/<repo>/` after a minute.
3. Repo **Settings → Actions → General → Workflow permissions**: choose "Read and write permissions". Save.
4. Repo **Actions** tab → "Update meta data" → **Run workflow** once to check it works.

After that the workflow runs every 3 hours: it runs `tools/update.pl`, and if the TFT Academy tier list or
op.gg stats changed it commits a new `live.js`, which GitHub Pages republishes. If one site fails to load,
the previous data for it is kept (the run shows a warning); if both fail the run fails and nothing changes.
Note: GitHub pauses scheduled workflows after 60 days without repo activity; the Actions tab has a button to re-enable.

## Run it locally

```
powershell -ExecutionPolicy Bypass -File tools/serve.ps1
```

Then open http://localhost:8080. To refresh the live data locally: `perl tools/update.pl 19 > live.js`

## What you see

- **Nothing picked:** the current TFT Academy tier list (S → C, X = needs a specific augment), each comp with
  its op.gg tier, average placement, top-4 / win / pick rate, board, and items.
- **Units / augments picked:**
  - *Meta comps that fit you* — TFT Academy comps ranked by how many of your units they use, whether your
    augments fit, and their tier.
  - *Synergy builds from your picks* — boards generated from trait math (below), each tagged with the closest
    TFT Academy comp and its tier.

## Unit stats, augment tiers, flex units, early boards

- **Under every unit** (picker): op.gg average placement (green = strong, red = weak) and play rate
  (red = contested, top ~20%; blue = rarely played). Sort by best placement / least contested / most played.
  Play rate is an estimate: op.gg gives games per unit but no total board count, so it is games ÷
  (all unit games ÷ average board size). Hover a unit for exact games, win and top-4 rate.
- **Beside every augment:** op.gg's augment tier (OP, S–D) and rarity (silver/gold/prismatic). Riot's match
  data has no augments this set, so nobody publishes augment win/pick rates; op.gg's tier is what exists.
- **Flex units** on each comp: TFT Academy's "add on level up" and "late game" units (plus op.gg flex picks);
  synergy builds suggest units that share the comp's main traits.
- **Early game (before level 7)** on each comp: TFT Academy's early board for meta comps; synergy builds get a
  generated level-6 board of 1–3 cost units (plus 4-costs you hold) that leads into the final comp.

## Unlockable units and collapsible sections

- Units that must be unlocked show a 🔒 (picker, boards, flex, early game). Each comp has a **How to unlock**
  section listing its unlockable units with the requirement and minimum level (e.g. "Level 7+"), from op.gg,
  in English and Chinese. Hover / tap a unit for the same text.
- Every comp section (items, early game, flex units, how to unlock, augments, notes) folds: click its heading
  to close, click again to reopen. The last choice per section type is remembered for new results.

## Language (English / 中文)

The button in the top-right switches between English and Simplified Chinese (remembered per browser;
Chinese is the default for browsers set to Chinese). Unit, trait, item and augment names use Riot's official
zh_CN names (Data Dragon); ability text comes from op.gg's Chinese page; interface text lives in `i18n.js`.
TFT Academy guide tips and some comp nicknames stay in English because the source only publishes English.

## How synergy builds work

- Every real trait is tried as a "direction"; a beam search builds the best level 7/8/9 board for it.
- Boards score points for active trait breakpoints, unit cost value for the chosen level, units you picked,
  traits linked to your augments, and a sane frontline/carry split.
- Similar boards are merged; the top 8 are shown with a fit %, carry, tank, early core and leveling plan.
- Click 🔒 on a picked unit to force it into every comp.

## Items

Item builds come from real boards: op.gg comp builds (weighted by games played) and TFT Academy guides.
Units with no live data fall back to role-based lists (`BUILDS` in `app.js`).

## Data files

| File | What | Updated by |
|---|---|---|
| `live.js` | TFT Academy tier list, op.gg comps/stats/items, fresh unit costs/abilities/trait breakpoints | GitHub Action (`tools/update.pl`) |
| `data.js` | Units, traits, augments, item icons for Sets 19/17/18 | manually, `tools/extract.pl` |

Rebuild `data.js` (needs Perl, which comes with Git for Windows):

```
curl -L -o en_us.json https://raw.communitydragon.org/latest/cdragon/tft/en_us.json
perl tools/extract.pl en_us.json "19.1" tools/set19/ddragon > data.js
```

Set 19 unit → trait membership lives in `tools/set19/units.txt` (from tft.ninja); `tools/set19/ddragon/` holds
Riot Data Dragon files for names/icons/augments. Older sets come from Community Dragon (`@MODES` in `tools/extract.pl`).

`tools/update.pl` reads TFT Academy's public tier-list API and the data embedded in op.gg's comps page. If either
site changes its format, the updater keeps the last good data and the Action shows a warning — the parser is the
part to fix. This project is not affiliated with Riot Games, TFT Academy or op.gg; check their terms before
relying on it publicly.
