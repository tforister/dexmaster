// What's new, shown once after an update. Newest first. go: the screen that has it.
export const VERSION = '6.10';
export const NEWS = [
  { v: '6.10', items: [
    ['Report a problem', 'One file that shows what the app knew when something was off. It’s on every suggestion, every Pokémon’s page and after each recording. Send it in your chat with Claude. Nothing leaves your phone by itself.', '#more', 'Tools'],
    ['See what the app saw', 'From your next recording on, each Pokémon has its own little picture from it, right next to what the app made of it. A mix-up shows at a glance.', '#box-audit', 'Box, Tag audit'],
    ['Who is it?', 'If the app took one Pokémon for another, tell it who it really is. Its tags stay.', '#add-list', 'Add, Whole list']
  ] },
  { v: '6.9', items: [
    ['Match your account, tag by tag', 'Record each tag once, then the ones without a tag. The app checks every number against your Tags tab, and afterward it knows everyone you own and who has which tag.', '#add-list', 'Add, Whole list'],
    ['Tag audit', 'Searches that find everyone whose tag doesn’t fit, then Pokémon by Pokémon what the app would add or take off, and why.', '#box-audit', 'Box, Tag audit'],
    ['Sort later', 'Who in there beats what you already have, with both percentages side by side. Who can go, and who still needs an appraisal.', '#box-sort', 'Box, Sort later'],
    ['Once a month', 'Home reminds you to check all your tags again, for strays that got one by accident.', '#home', 'Home']
  ] },
  { v: '6.8', items: [
    ['A new recording is the truth', 'Record your whole list after a transfer and tap “Make my box match”. Everyone who’s gone leaves the app in one go, and it shows you if someone went that it wanted to keep.', '#add-list', 'Add, Whole list'],
    ['Tags that got in the way', 'A tag called Shiny or 96 takes over that word in the game’s search. The app finds tags like that and uses their new names.', '#box-clean', 'Box, Clean up'],
    ['Your own rules', 'One 96, 98, XXL and costume per family, the largest. Shadows stay when they’re useful. Of each Legendary your top six stay, and two to trade. For Master League you decide every time.', '#box-clean', 'Box, Clean up'],
    ['Great League first', 'What to power up now starts with the leagues you play. Change them under Tools, Settings.', '#more', 'Tools']
  ] },
  { v: '6.7', items: [
    ['Record your list once more', 'The app missed some of the league marks in your names, so a few battle Pokémon got into the transfer search. It reads them all now, but it needs one new recording of your whole list.', '#add-list', 'Add, Whole list'],
    ['Battle Pokémon stay', 'Anyone with a league mark or a battle tag stays until a copy that’s at least as good is powered up for the same league. Only then does it show up, unticked, for you to decide.', '#box-clean', 'Box, Clean up'],
    ['Everyone in one search', 'No more 50 at a time. Record what the game found before you transfer, and the app checks every single one.', '#box-clean', 'Box, Clean up'],
    ['Your tags, 96, 98 and XXL', 'Anyone with a tag stays, except tags you allow. The heaviest 96 and 98 of each Pokémon stay, and XXL ones never show up in the search.', '#box-clean', 'Box, Clean up']
  ] },
  { v: '6.6', items: [
    ['One Transfer list', 'It now includes the spares you never had to appraise, each with the reason it can go. Transfer, tap the button, and the next searches appear.', '#box-clean', 'Box, Clean up'],
    ['No tag means new', 'Save the search you use for untagged Pokémon. Record those after a day out, and the app sorts them: who can go, who stays and what for, then one tag for the rest.', '#add-scan', 'Add, Scan'],
    ['Your list stays up to date', 'Transfers, new catches and power-ups no longer leave strangers behind in your list.', '#add-list', 'Add, Whole list'],
    ['Only one phrase works?', 'Commands that were imported twice most likely get in each other’s way. The new gesture file avoids that.', '#add-guide', 'Add, Scan your whole box']
  ] },
  { v: '6.5', items: [
    ['What’s next, to the end', 'After you read your list, the app says who still needs an appraisal, one search of 100 at a time, and settles the rest by itself: who stays, who’s spare, who’s better traded.', '#add-list', 'Add, Whole list'],
    ['Let the game sort for you', 'Scroll through three quick searches once, about 4 minutes, and roughly a quarter of the appraisals fall away.', '#add-list', 'Add, Whole list'],
    ['Which form is it?', 'Your list now answers most of those questions. For the rest you see a picture of each form, and “Ask Dex” looks at the page for you.', '#add-scan', 'Add, Scan'],
    ['Safer clean-up', 'Spare Legendaries go under “Better traded”, costumes and backgrounds always stay, and no search can catch someone you haven’t scanned, a perfect one or a rare attack.', '#box-clean', 'Box, Clean up']
  ] },
  { v: '6.4', items: [
    ['Scan your whole list', 'Scroll through your storage once. The app reads everyone’s CP, shiny, Shadow, Lucky and costume, and tells you who’s new, who changed and who’s gone.', '#add-list', 'Add, Whole list'],
    ['IVs without an appraisal', 'If Poké Genie named a Pokémon, the name and its CP often prove the IVs. Those go into your box in one tap.', '#add-list', 'Add, Whole list'],
    ['Costumes look right', 'Each one shows its own picture and event, never lands on the transfer list, and counts as unable to evolve where that’s so.', '#box', 'Box, search “costume”'],
    ['“List max”', 'New hands-free phrases that scroll your list for you: List small, List large and List max.', '#add-guide', 'Add, Scan your whole box']
  ] },
  { v: '6.3', items: [
    ['Meet Dex', 'Your coach has a face: a robot made from an old field guide. He’s on Ask, and wherever there’s nothing to show yet.', '#ask', 'Ask'],
    ['A new icon', 'One copy and one paste bring your box to the new icon. The old one stays until you delete it.', '#more-move', 'Tools, New icon'],
    ['Do this today', 'Up to five things worth doing now: today’s events, a raid you’re ready for, a TM, a power-up you can afford. Tick them off.', '#home', 'Home'],
    ['One page for raids', 'Bosses, catch CPs, your best six, saved teams and Max Battles, all in one place.', '#raids', 'Battle, Raids']
  ] },
  { v: '6.2', items: [
    ['Your box backs up by itself', 'Free, to a private GitHub repo only you can open. Set it up once in about two minutes, and go back to any older copy.', '#more-settings', 'Tools, Settings and backup'],
    ['One tap to iCloud Drive', 'Save a backup file whenever you like. Home reminds you when it’s been a while.', '#more-settings', 'Tools, Settings and backup'],
    ['No more freezing', 'Home, Box and Tag helper stay smooth, even with thousands of Pokémon.', '#box', 'Box'],
    ['Events in your iPhone calendar', 'Subscribe once to Community Days, Raid Hours and more, with an alert before each one.', '#more-events', 'Tools, Events']
  ] },
  { v: '6.1', items: [
    ['A gesture for Max Moves', '“Max small” scrolls three times, down to the Max Moves, then swipes on. You can import just the new phrases next to your old ones.', '#add-guide', 'Add, Scan your whole box'],
    ['Pictures that match yours', 'Shinies show their real colors, Shadows burn purple and Luckies glitter gold, everywhere your own Pokémon appear.', '#box', 'Box']
  ] },
  { v: '6.0', items: [
    ['Dynamax and Gigantamax', 'They’re now a group of their own, judged for Max Battles. A normal one never stands in for them, and they’re never on the transfer list.', '#box-max', 'Box, Max Battles'],
    ['The scanner reads the badge', 'Dynamax or Gigantamax, and the level of all three Max Moves when you scroll down to them. Already tagged D&G? That works too.', '#add-scan', 'Add, Scan'],
    ['Max Battle teams', 'The best three you own for each boss coming up: who attacks, who tanks and what to raise first.', '#raids-max', 'Battle, Raids'],
    ['Tag helper', 'Sorts your whole box into Raids, leagues, Gyms, Max Battles and more, with a search to tag each group in the game at once.', '#box-tags', 'Box, Tag helper']
  ] },
  { v: '5.9', items: [
    ['Finished means Ready', 'Anything powered up that knows its attacks is Ready, for raids too. Before, only top league picks could be.', '#box-ready', 'Box, Ready'],
    ['Keep is now Bench', 'Bench stays in your box with nothing to do right now. One attack away from finished moves to Build.', '#box-keep', 'Box, Bench'],
    ['Clearer about Megas', 'It says which normal Pokémon to Mega Evolve and for which league. Raid attackers now list the attacks they need.', '#box', 'Box, any Pokémon']
  ] },
  { v: '5.8', items: [
    ['Ask about the one you’re looking at', 'Open any Pokémon in your box and tap Ask. Dex gets that exact copy, with its IVs, attacks and verdict.', '#box', 'Box, any Pokémon'],
    ['Finished Megas are Ready', 'A maxed Pokémon whose best job is as a Mega no longer sits under Build.', '#box-ready', 'Box, Ready']
  ] },
  { v: '5.7', items: [
    ['Scans save themselves', 'Whatever is certain goes straight into your box. You’re only asked about the few it can’t settle, each with one tap. Undo takes a whole scan back out.', '#add-scan', 'Add, Scan'],
    ['Covered CPs are read', 'It reads the parts of the CP that show, even through the phrase Voice Control leaves on screen. Turn off Show Confirmation in Voice Control and that label is gone.', '#add-guide', 'Add, Scan your whole box'],
    ['Weight tells twins apart', 'Two Pokémon almost never weigh the same, so look-alikes stay two, and scanning one again updates it.', '#add-scan', 'Add, Scan'],
    ['Built for thousands', 'Pick several recordings at once, check each search against the number the game shows, and read attacks only for the Pokémon worth it.', '#add-guide', 'Add, Scan your whole box'],
    ['Gyms, faint and look-alike forms', 'One in a Gym is listed for later, fainted ones are read, and type icons settle Alolan, Galarian and other forms.', '#add-scan', 'Add, Scan'],
    ['Start over properly', 'Empty only your box, or delete everything. Before, some of it stayed behind.', '#more-settings', 'Tools, Settings']
  ] },
  { v: '5.6', items: [
    ['Clean up, rebuilt', 'A Pokémon is only listed when a copy you’re keeping is at least as good for every league, cup and evolution. Tap one to see the proof.', '#box-clean', 'Box, Clean up'],
    ['Your league marks count', 'A mark such as “Typhlosion for Great League” is a job to fill. The best copy stays until something better comes along. Load your Poké Genie file once more to add them.', '#add-import', 'Add, Import'],
    ['Every Pokémon rated like Poké Genie', 'The percentage, rank and cost for every league and evolution, worked out from each scan. Export it all as a table.', '#box', 'Box, Export table'],
    ['Names are read too', 'Scans pick up the league and number in names like TyphlosⒼ94.5. You can also set a mark yourself in Edit.', '#add-scan', 'Add, Scan'],
    ['Shinies and Shadows are their own collections', 'They’re only compared with each other, and the best of each species stays.', '#more-settings', 'Tools, Settings']
  ] },
  { v: '5.5', items: [
    ['Raid teams from your own Pokémon', 'Your best six for any boss, what to change first, and a search to find them in the game.', '#raids', 'Battle, Raids'],
    ['Smarter keep or transfer', 'Checks every league, cup and raid type, and keeps a second copy when it needs different attacks.', '#box-clean', 'Box, Clean up'],
    ['Dex can double-check your transfers', 'A second opinion that can only save Pokémon, never add them to the list.', '#box-clean', 'Box, Clean up'],
    ['Update a Pokémon from new screenshots', 'After you power up or change attacks, open it and tap Update from screenshots.', '#box', 'Box, any Pokémon'],
    ['Candy, Rare Candy and Rare XL Candy', 'Candy is read while you scan. Add your Rare Candy next to your Stardust, and power-up advice says when to use it.', '#box-plan', 'Box, What to build next'],
    ['Power-up tester', 'Pick a level or evolution to see the CP, HP, dust and candy it takes. Every evolution’s best league is listed there too.', '#box', 'Box, any Pokémon'],
    ['A sharper scanner', 'Big Pokémon can’t hide their CP any more: the level comes from the arc behind them. Best Buddy is read too.', '#add-scan', 'Add, Scan'],
    ['Your tags', 'Add them from screenshots. Scans read them, and tagged keepers are never suggested for transfer.', '#ask-setup~tags', 'Ask settings, Tell Dex how you play'],
    ['Combo gesture', 'Scans IVs and attacks in one go. If you don’t have it yet, save a new gesture file.', '#add-guide', 'Add, How to scan your whole box'],
    ['Teams checked with your real IVs', 'Teams from your box are simulated with your own Pokémon, not perfect ones.', '#battle-box', 'Battle, From my box']
  ] }
];
