# DexMaster: maintainer notes

Static PWA on GitHub Pages. Plain ES modules, no framework, no build step. Used on an iPhone.

## Where things are
- `js/calc.js` CP, levels, IV ranks, costs. `js/team.js` team scoring and generation (shared with the data build). `js/boxlogic.js` import, verdicts, ownership, search strings, scan solver. `js/scan.js` screenshot and video reading. `js/views/` one file per screen.
- `js/sim-core.js` wraps PvPoke's own engine in `vendor/pvpoke/` (unmodified except `shim.js`, which is ours). Runs in `js/worker.js` and in Node.
- `scripts/build-data.mjs` writes everything in `data/` except `data/season-rules.json`, which is edited by hand.
- `.github/workflows/update.yml` refreshes data nightly, tests, commits `data/`, and deploys. If tests fail it publishes the last good data.

## Weekly check
1. `data/meta.json`: `built` should be under 2 days old, and `unknownCups` should be empty.
2. If `unknownCups` has entries, or a new GBL season was announced, update `data/season-rules.json`: `season`, `dust4x` (start dates of 4x Stardust weeks), `formats` (cup rules) and `nameMap`. Check the rules against pokemongo.com or pokemongohub.net. Never guess a cup's rules.
3. If PvPoke changed its engine (`src/js/battle`, `src/js/pokemon` in pvpoke/pvpoke), copy the new files into `vendor/pvpoke/`, regenerate `tests/fixture.json` from its leads rankings, and make sure the ratings test passes.

## Rules
- Run `npm test` before every push. Bump `V` in `sw.js` whenever any app file changes, or phones keep the old copy. New files go in `SHELL`.
- `localStorage` keys start with `dm5_`. Never rename or drop one: it is the user's only copy of their box. Add a migration instead.
- Never commit anyone's collection data. No official art or logos; Pokémon are shown as type-coloured tiles.
- Label data honestly: practice-tested teams are PvPoke training battles, not ladder results; estimated cups say so.
