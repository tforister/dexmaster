# DexMaster: maintainer notes

Static PWA on GitHub Pages. Plain ES modules, no framework, no build step. Used on an iPhone.

## Where things are
- `js/views/home.js` is the start screen: trainer photo, live leagues, a team, box, raids, events.
- `js/calc.js` CP, levels, IV ranks, costs. `js/team.js` team scoring and generation (shared with the data build). `js/boxlogic.js` import, verdicts, ownership, search strings, scan solver. `js/scan.js` screenshot and video reading. `js/views/` one file per screen.
- `js/sim-core.js` wraps PvPoke's own engine in `vendor/pvpoke/` (unmodified except `shim.js`, which is ours). Runs in `js/worker.js` and in Node.
- `scripts/build-data.mjs` writes everything in `data/` except `data/season-rules.json`, which is edited by hand.
- `.github/workflows/update.yml` refreshes data nightly, tests, commits `data/`, and deploys. If tests fail it publishes the last good data.

## Weekly check
1. `data/meta.json`: `built` should be under 2 days old, and `unknownCups` should be empty.
2. If `unknownCups` has entries, or a new GBL season was announced, update `data/season-rules.json`: `season`, `dust4x` (start dates of 4x Stardust weeks), `formats` (cup rules) and `nameMap`. Check the rules against pokemongo.com or pokemongohub.net. Never guess a cup's rules.
3. If PvPoke changed its engine (`src/js/battle`, `src/js/pokemon` in pvpoke/pvpoke), copy the new files into `vendor/pvpoke/`, regenerate `tests/fixture.json` from its leads rankings, and make sure the ratings test passes.

4. If new regional, Mega or alternate forms were added, run `npm run art` to refresh `data/art.json` (a map only). Unmapped forms show the base picture.

## Rules
- Run `npm test` before every push. Bump `V` in `sw.js` whenever any app file changes, or phones keep the old copy. New files go in `SHELL`.
- `localStorage` keys start with `dm5_`. Never rename or drop one: it is the user's only copy of their box. Add a migration instead.
- Never commit anyone's collection data. Pokémon pictures load from PokeAPI at run time (`artUrl` in `js/db.js`) and are cached on the phone; never commit art. The Home photo is the user's own screenshot, kept only in `dm5_card`; never commit it.
- Label data honestly: practice-tested teams are PvPoke training battles, not ladder results; estimated cups say so.
