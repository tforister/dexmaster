# DexMaster

A phone-first PvP team lab and collection manager for Pokémon GO. No account, no server: your box stays in your browser. If you turn on AI answers, your questions, the coach's notes and the Pokémon they look up go to Anthropic or Google, whichever you pick.

- **Home**: your own trainer screenshot as the start screen, with this week's leagues, a team, raids and events
- **Battle**: what's live this week, meta teams to try, teams from your own box, starred teams with win/loss records
- **Meta**: rankings for every live and upcoming format
- **Add**: scan appraisal screenshots or a screen recording, check IVs, import Poké Genie once
- **Ask**: Dex, a coach that knows the game, your box and what you've told it. Runs on your own Claude API key (cheapest model by default) or Google's free tier. Without a key it answers from the app's own data
- **Box**: every Pokémon valued for every league, safe transfer searches, what to build next
- **Tools**: battle simulator, raids and counters, events, Rocket lineups, search strings, battle log, backup

Rankings, moves, schedule, events and raids refresh every night through GitHub Actions.

## Turn it on

Settings → Pages → Source → **GitHub Actions**, then Actions → *Update data and publish* → *Run workflow*.

## Work on it

`npm start` serves the app at `localhost:8123`. `npm test` runs the checks. `npm run data` refreshes the data. There is no build step.

## Credits

Rankings, game data and the battle engine: [PvPoke](https://pvpoke.com) (MIT, see `vendor/pvpoke/LICENSE`). Events, raids and Rocket lineups: [LeekDuck](https://leekduck.com) through [ScrapedDuck](https://github.com/bigfoott/ScrapedDuck). Evolution costs and raid move data: [PokeMiners](https://github.com/PokeMiners/game_masters). Pokémon pictures: loaded from [PokeAPI](https://github.com/PokeAPI/sprites), © The Pokémon Company, not stored here. Text recognition: [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache 2.0). Font: Barlow (OFL).

A fan-made tool. Not affiliated with Niantic, Scopely, Nintendo or The Pokémon Company.
