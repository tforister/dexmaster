# DexMaster

A phone-first PvP team lab and collection manager for Pokémon GO. No account, no server: your box stays in your browser. If you turn on AI answers, your questions, the coach's notes and the Pokémon they look up go to Anthropic or Google, whichever you pick. If you use the microphone, your browser's speech service or Google writes your question down.

- **Home**: your own trainer screenshot as the start screen, with this week's leagues, a team, raids and events
- **Battle**: what's live this week, meta teams to try, teams from your own box, starred teams with win/loss records. Raid teams from your own Pokémon
- **Meta**: rankings for every live and upcoming format
- **Add**: scan a screen recording or screenshots (species, CP, HP, IVs, level, attacks, candy, tags, catch date, Lucky, Best Buddy and Shadow), check IVs, import Poké Genie once. Makes an iPhone Voice Control file that does the swiping
- **Ask**: Dex, a coach that knows the game, your box and what you've told it. Type or talk. Runs on your own Claude API key (cheapest model by default) or Google's free tier. Without a key it answers from the app's own data
- **Box**: every Pokémon and everything it evolves into, rated for every league (rank, percentage, cost) and checked against every league, cup and raid type, with the proof shown. Exports as a table. Safe transfer searches, what to build next with your Stardust, Candy and Rare Candy, a power-up tester, and updates from new screenshots
- **Tools**: battle simulator, raids and counters, events, Rocket lineups, search strings, battle log, and backups: by itself to your own private GitHub repo, or one tap to a file. Events can go in your iPhone calendar

Rankings, moves, schedule, events and raids refresh every night through GitHub Actions.

## Turn it on

Settings → Pages → Source → **GitHub Actions**, then Actions → *Update data and publish* → *Run workflow*.

## Work on it

`npm start` serves the app at `localhost:8123`. `npm test` runs the checks. `npm run data` refreshes the data. There is no build step.

## Credits

Rankings, game data and the battle engine: [PvPoke](https://pvpoke.com) (MIT, see `vendor/pvpoke/LICENSE`). Events, raids and Rocket lineups: [LeekDuck](https://leekduck.com) through [ScrapedDuck](https://github.com/bigfoott/ScrapedDuck). Evolution costs and raid move data: [PokeMiners](https://github.com/PokeMiners/game_masters). Pokémon pictures: loaded from [PokeAPI](https://github.com/PokeAPI/sprites), © The Pokémon Company, not stored here. Text recognition: [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache 2.0). Fonts: Barlow (OFL), and the digit shapes of Lato (OFL) for reading the CP.

A fan-made tool. Not affiliated with Niantic, Scopely, Nintendo or The Pokémon Company.
