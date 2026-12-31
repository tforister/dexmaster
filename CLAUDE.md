# DexMaster: maintainer notes

Static PWA on GitHub Pages. Plain ES modules, no framework, no build step. Used on an iPhone.

## Where things are
- `js/views/home.js` is the start screen: trainer photo, live leagues, a team, box, raids, events.
- `js/calc.js` CP, levels, IV ranks, costs. `js/team.js` team scoring and generation (shared with the data build). `js/boxlogic.js` import, ownership, search strings, scan solver. `js/keep.js` keep, build or transfer. `js/candy.js` what's affordable, with Rare Candy. `js/scan.js` screenshot and video reading. `js/gesture.js` the iPhone Voice Control file. `js/views/` one file per screen.
- Ask (the coach is called Dex): `js/guide.js` finds Pokémon in a question, builds the free answers, holds the AI’s read-only lookups and `preload()`, which runs the obvious ones first so most questions take one call. `js/ask.js` has the coach’s instructions, memory notes, the calls to Claude or Google’s free tier, and answer formatting. `js/views/ask.js` is the screen.
- Scanner: everything is measured from the HP bar in fractions of the image width, so it works at any size and scroll position. `readVideo` samples every 0.2 s and needs two matching frames, so a Pokémon must rest about 0.4 s. A sideways HP bar (`sliding`) or a gap between cards (`gapShown`) starts a new Pokémon; swiping back is merged by `twin`, using the catch date. CP digits hidden behind the model are settled by the CP formula. Shadow comes from the navy page, Purify, the Shadow Bonus tags or Frustration. Unsaved finds and the position are kept in `dm5_scan`. If the game's layout changes, get a fresh recording and re-measure; never commit one.
- Voice Control leaves a grey dot where each finger last was (`RESTS` in `js/gesture.js`). `undot` measures them (alpha .745, 46.7 points wide) and restores what's under them, so if a gesture's end points change, `RESTS` must too. A page keeps gliding after a flick, so attacks and candy are read from moving frames (`GLIDE`).
- `gauge` reads the level from the white dot on the arc; with IVs, HP and species that gives the CP even when it's fully covered. Forms that share a name are then settled by attacks (`settle`). `isBuddy` finds the Best Buddy ribbon. `readCandy`, `readTags` and `readTagList` read candy, tags and the game's tag screen.
- Within one recording `readVideo` alone decides what's a repeat (`twin`); `put` in `js/views/add.js` must not join two finds from the same recording unless their dates match.
- `matchScan` (`js/boxlogic.js`) ties a scan to a box entry; each entry can be claimed once. Box fields: `mv` attacks, `cd` catch date, `lk` Lucky, `sy` shiny, `bb` Best Buddy, `tg` tags, `sh` 0/1/2. Candy is per family in `dm5_candy` (`candyKey` is the dex number of the family's first Pokémon).
- `js/voice.js`: speech recognition in the browser where it really works, otherwise a recording sent to Google with the trainer's key, otherwise the keyboard's microphone. `js/views/setup.js`: the questions; each answer is a memory note with a `k`, so repeating it updates the note.
- Dex's extras are drawn by the app, not written by the AI: team links (`named`, `#battle-format~a,b,c`), clean-up search strings (`_copy`) and follow-up buttons (`[[ask: …]]`).
- Memory is `dm5_mem`: short notes the AI suggests with `[[remember: …]]` lines, shown to the user with Undo and a list in Ask settings.
- `js/keep.js`: every league, cup, Mega and raid type is a job (`data/uses.json`), for the Pokémon and everything it evolves into. The best copy you own takes each job; a different attack set for a cup is a second job, so a second copy is kept. `look` marks transfers worth a second look. The AI double-check (`judge` in `js/ask.js`) can only rescue Pokémon from the transfer list.
- `js/views/party.js` and `raidParty` in `js/raid.js`: raid teams from the box, saved in `dm5_party`. A Pokémon finished for a capped league is used as it is (`heldFor`).
- Team score: matchups against opponents weighted by real use, plus the track record of each Pokémon in PvPoke's training battles (`rec`). My Box teams are simulated again with the trainer's own IVs.
- `js/news.js`: the What's new box. Add an entry and raise `VERSION` with every release that adds something, along with `package.json` and `V` in `sw.js` (a test checks they agree).
- `data/field.json` (eggs, field research) and `about` in `data/events.json` exist so the AI needs fewer paid web searches.
- `data/guide.json` is built nightly from the game file by `scripts/build-guide.mjs` (fusions, Adventure Effects, trade limits). `data/guide-notes.json` is edited by hand: wording, trade and fusion rules, each with sources.
- `js/sim-core.js` wraps PvPoke's own engine in `vendor/pvpoke/` (unmodified except `shim.js`, which is ours). Runs in `js/worker.js` and in Node.
- `scripts/build-data.mjs` writes everything in `data/` except `data/season-rules.json`, which is edited by hand.
- `.github/workflows/update.yml` refreshes data nightly, tests, commits `data/`, and deploys. If tests fail it publishes the last good data.

## Weekly check
1. `data/meta.json`: `built` should be under 2 days old, and `unknownCups` should be empty.
2. If `unknownCups` has entries, or a new GBL season was announced, update `data/season-rules.json`: `season`, `dust4x` (start dates of 4x Stardust weeks), `formats` (cup rules) and `nameMap`. Check the rules against pokemongo.com or pokemongohub.net. Never guess a cup's rules.
3. If PvPoke changed its engine (`src/js/battle`, `src/js/pokemon` in pvpoke/pvpoke), copy the new files into `vendor/pvpoke/`, regenerate `tests/fixture.json` from its leads rankings, and make sure the ratings test passes.

4. If new regional, Mega or alternate forms were added, run `npm run art` to refresh `data/art.json` (a map only). Unmapped forms show the base picture.
5. Ask: if `data/guide.json` has entries in `gaps`, add a description for each to `effects` in `data/guide-notes.json` from an official source. Check pokemongo.com for changes to trading, fusion, Mega or Adventure Effect rules; correct the notes and their `checked` date. Drop an `extra` entry once the game file covers it.
6. Ask models (also the transcription model in `js/voice.js`): check that the IDs and prices in `MODELS` (`js/ask.js`) still match platform.claude.com/docs/en/about-claude/pricing, and that the Gemini IDs still have a free tier. Keep the cheapest capable model as the everyday one: the user wants credit spending as low as possible.

## Rules
- The API keys (`dm5_ai`) stay on the phone: never log, commit or add them to `backup()`. The Claude key goes only to api.anthropic.com, the Google key only to generativelanguage.googleapis.com. Recorded questions go only there too, and only after a tap on the microphone. A Claude subscription login must never be used here: Anthropic doesn’t allow it in other apps. Never add third-party scripts to the app. AI and web text goes through `md()` or `esc()` before it reaches the page. The AI’s lookups stay read-only; memory notes are the only thing it can add, and they stay plain text, short and visible.
- Run `npm test` before every push. Bump `V` in `sw.js` whenever any app file changes, or phones keep the old copy. New files go in `SHELL`.
- `localStorage` keys start with `dm5_`. Never rename or drop one: it is the user's only copy of their box. Add a migration instead.
- Never commit anyone's collection data or tags. Pokémon pictures load from PokeAPI at run time (`artUrl` in `js/db.js`) and are cached on the phone; never commit art. The Home photo is the user's own screenshot, kept only in `dm5_card`; never commit it.
- Label data honestly: practice-tested teams are PvPoke training battles, not ladder results; estimated cups say so.
