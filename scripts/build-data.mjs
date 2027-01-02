// Nightly data build. Pulls PvPoke (MIT), LeekDuck via ScrapedDuck (credited, free use) and the game's data file
// (alexelgt's copy or PokeMiners', whichever holds more), checks them, and writes the compact files the app reads from /data.
//   node scripts/build-data.mjs            fetch from the web
//   node scripts/build-data.mjs --local D  read pvpoke/src/data, sd/ and gm.json from folder D
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
import { loadEngine } from './engine-node.mjs';
import { generate, scoreTeam, assignRoles, legalTeam, eligible, baseId, isMega } from '../js/team.js';
import { buildGuide } from './build-guide.mjs';
import { buildMax } from './build-max.mjs'; import { buildSize } from './build-size.mjs'; import { buildLooks, formsOf, stuckOf } from './build-looks.mjs'; import { feeds } from './calendar.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = path.join(ROOT, 'data');
const li = process.argv.indexOf('--local'), LOCAL = li > 0 ? process.argv[li + 1] : null, FORCE = process.argv.includes('--force');
const ENGINE_REV = 'e5'; // bump when scoring or matrix logic changes, to force a rebuild
const RAW = 'https://raw.githubusercontent.com/';
async function get(rel, optional) {
  const [src, ...rest] = rel.split(':'), f = rest.join(':');
  try {
    if (LOCAL) return fs.readFileSync(path.join(LOCAL, { pvpoke: 'pvpoke/src/data', duck: 'sd', gm: '.', gm2: '.' }[src], f), 'utf8');
    const url = { pvpoke: RAW + 'pvpoke/pvpoke/master/src/data/', duck: RAW + 'bigfoott/ScrapedDuck/data/', gm: RAW + 'PokeMiners/game_masters/master/latest/latest.json', gm2: RAW + 'alexelgt/game_masters/master/GAME_MASTER.json' }[src] + (src[0] === 'g' ? '' : f);
    for (let t = 0; ; t++) {
      const r = await fetch(url);
      if (r.ok) return await r.text();
      if (r.status === 404 || t > 2) throw new Error(`${r.status} for ${url}`);
      await new Promise(z => setTimeout(z, 2000 * (t + 1)));
    }
  } catch (e) { if (optional) return null; throw e; }
}
const J = async (r, o) => { const t = await get(r, o); return t ? JSON.parse(t.replace(/^\uFEFF/, "")) : null; };
const read = f => { try { return JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')); } catch { return null; } };
const write = (f, d, lines) => { const p = path.join(OUT, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, lines ? '[\n' + d.map(x => JSON.stringify(x)).join(',\n') + '\n]\n' : JSON.stringify(d)); };
const today = new Date().toISOString().slice(0, 10);

/* ---------- 1. core: species, moves, evolutions ---------- */
const gm = await J('pvpoke:gamemaster.json');
if (!(gm.pokemon?.length > 1200 && gm.moves?.length > 250)) throw new Error('PvPoke gamemaster looks incomplete; keeping the old data');
const P = new Map(gm.pokemon.map(p => [p.speciesId, p])), dexOf = id => P.get(id)?.dex;
const prev = read('core.json');

function idFrom(name, form) {
  const n = name.toLowerCase(); let f = (form || '').toLowerCase().replace(n + '_', '');
  f = { alola: 'alolan', galarian: 'galarian', hisuian: 'hisuian', paldea: 'paldean', normal: '', '': '' }[f] ?? f;
  const reg = f.match(/^(alola|galarian|hisuian|paldea)(?=_|$)/)?.[1], full = { alola: 'alolan', galarian: 'galarian', hisuian: 'hisuian', paldea: 'paldean' }[reg]; // a costume on a regional form is still that regional form
  return [f ? `${n}_${f}` : n, ...(reg ? [`${n}_${f.replace(reg, full)}`, `${n}_${full}`] : []), n].find(x => P.has(x));
}
let evo = prev?.evo || {}, pve = prev?.pve || {}, gameFile = null;
try {
  /* Two copies of the game file. Either can fall months behind, so the fuller one wins. */
  const raw = (await Promise.all([J('gm2:gm.json', true).catch(() => null), LOCAL ? null : J('gm:gm.json', true).catch(() => null)])).filter(r => Array.isArray(r) && r.length > 9000).sort((a, b) => b.length - a.length)[0]; if (!raw) throw new Error('no game file'); evo = {}; pve = {}; gameFile = raw;
  try { write('max.json', buildMax(raw, { idFrom, P })); } catch (e) { console.warn('Keeping the previous Max Battle data:', e.message); }
  try { write('size.json', buildSize(raw, { idFrom, P })); } catch (e) { console.warn('Keeping the previous sizes:', e.message); }
  try { write('guide.json', buildGuide(raw, { idFrom, P, notes: JSON.parse(fs.readFileSync(path.join(OUT, 'guide-notes.json'), 'utf8')) })); } catch (e) { console.warn('Keeping the previous guide:', e.message); }
  const T = { ITEM_TROY_DISK_MOSSY: 'Mossy Lure', ITEM_TROY_DISK_GLACIAL: 'Glacial Lure', ITEM_TROY_DISK_MAGNETIC: 'Magnetic Lure', ITEM_TROY_DISK_RAINY: 'Rainy Lure', ITEM_TROY_DISK_SPARKLY: 'Golden Lure' };
  const nice = s => s.replace(/^ITEM_/, '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  for (const { data: d } of raw) {
    const m = d.moveSettings;
    if (m && typeof m.movementId === 'string' && !/^(VN_BM|TEMP_EVOLUTION)_/.test(m.movementId)) pve[m.movementId.replace(/_FAST$/, '')] = [m.power || 0, m.durationMs || 0, m.energyDelta || 0];
    const s = d.pokemonSettings; if (!s?.evolutionBranch) continue;
    const from = idFrom(s.pokemonId, typeof s.form === 'string' ? s.form : ''); if (!from) continue;
    for (const b of s.evolutionBranch) {
      if (!b.evolution) continue;
      const to = idFrom(b.evolution, typeof b.form === 'string' ? b.form : ''); if (!to || to === from) continue;
      const note = [b.evolutionItemRequirement && nice(b.evolutionItemRequirement), b.lureItemRequirement && (T[b.lureItemRequirement] || 'Lure'), b.mustBeBuddy && 'as buddy', b.onlyDaytime && 'daytime', b.onlyNighttime && 'night', b.kmBuddyDistanceRequirement && `walk ${b.kmBuddyDistanceRequirement} km`, b.genderRequirement && b.genderRequirement.toLowerCase() + ' only', !b.kmBuddyDistanceRequirement && b.questDisplay && 'special task'].filter(Boolean).join(', ');
      const e = (evo[from] ||= {}); if (!e[to]) e[to] = note ? [b.candyCost || 0, note] : [b.candyCost || 0];
    }
  }
} catch (e) { console.warn('Game data unavailable, keeping previous evolution costs:', e.message); }
const keep = ['speciesId', 'dex', 'speciesName', 'baseStats', 'types', 'fastMoves', 'chargedMoves', 'extraChargedMoves', 'eliteMoves', 'legacyMoves', 'tags', 'family', 'defaultIVs', 'level25CP', 'released', 'thirdMoveCost', 'buddyDistance', 'formChange', 'originalFormId', 'nativeStatBuffs', 'aliasId', 'levelCap', 'levelFloor', 'nicknames'];
const slim = p => Object.fromEntries(keep.filter(k => p[k] !== undefined).map(k => [k, p[k]]));
const core = { settings: gm.settings, pokemon: gm.pokemon.map(slim), moves: gm.moves, evo, pve, stuck: gameFile ? stuckOf(gameFile) : prev?.stuck || [] };

/* ---------- 2. what changed since last time ---------- */
let changes = read('changes.json') || [];
if (prev) {
  const op = new Map(prev.pokemon.map(p => [p.speciesId, p])), om = new Map(prev.moves.map(m => [m.moveId, m])), nm = new Map(gm.moves.map(m => [m.moveId, m]));
  const released = [], added = [], moves = [], learn = [];
  for (const p of gm.pokemon) {
    const o = op.get(p.speciesId); if ((p.tags || []).some(t => /^duplicate/.test(t))) continue;
    if (p.released && (!o || !o.released)) released.push(p.speciesId); else if (!o) added.push(p.speciesId);
    if (o && !/_shadow$/.test(p.speciesId)) { const n = [...p.fastMoves, ...p.chargedMoves, ...(p.extraChargedMoves || [])].filter(x => ![...o.fastMoves, ...o.chargedMoves, ...(o.extraChargedMoves || [])].includes(x)); if (n.length) learn.push([p.speciesId, n]); }
  }
  for (const m of gm.moves) { const o = om.get(m.moveId); if (!o) continue; const d = {}; for (const k of ['power', 'energy', 'energyGain', 'turns', 'buffApplyChance']) if (String(o[k]) !== String(m[k])) d[k] = [o[k], m[k]]; if (JSON.stringify(o.buffs) !== JSON.stringify(m.buffs)) d.buffs = [o.buffs || null, m.buffs || null]; if (Object.keys(d).length) moves.push([m.moveId, d]); }
  if (released.length || added.length || moves.length || learn.length) changes = [{ date: process.env.CHANGE_DATE || today, released, added, moves, learn }, ...changes].slice(0, 30);
}
write('core.json', core); write('changes.json', changes);

/* ---------- 3. season, events, raids, rockets ---------- */
const R = JSON.parse(fs.readFileSync(path.join(OUT, 'season-rules.json'), 'utf8'));
const norm = s => s.toLowerCase().replace(/[^a-z0-9: ]/g, '');
const cupFormat = name => R.nameMap.find(([k]) => norm(name).includes(k))?.[1];
const old = read('season.json'), rot = new Map([...(old?.rotations || []), ...R.past].map(r => [r.start, r]));
const unknown = [];
const events = await J('duck:events.json', true), z = s => /Z$/.test(s) ? s.replace('.000Z', 'Z') : s.replace('.000', '');
if (events) {
  for (const e of events.filter(e => e.eventType === 'go-battle-league' && e.start && e.end)) {
    const names = e.name.split('|')[0].split(/,\s*and\s+|,\s*|\s+and\s+/).map(s => s.trim()).filter(Boolean), formats = [];
    for (const n of names) {
      let f = cupFormat(n);
      if (!f) { const g = gm.formats.find(g => norm(n).includes(norm(g.title))); if (g) f = `${g.cup}-${g.cp}`; }
      if (f) formats.push(f); else { unknown.push(n); formats.push('?' + n); }
    }
    rot.set(z(e.start), { start: z(e.start), end: z(e.end), formats: [...new Set(formats)] });
  }
}
const rotations = [...rot.values()].sort((a, b) => a.start < b.start ? -1 : 1).filter(r => Date.parse(r.end) > Date.now() - 60 * 864e5).map(r => ({ ...r, dust4x: R.dust4x.includes(r.start.slice(0, 10)) }));
if (unknown.length) console.warn('::warning::Unrecognised cups in the schedule, add them to data/season-rules.json:', [...new Set(unknown)].join('; '));

const names = gm.pokemon.filter(p => !(p.tags || []).includes('shadow')).map(p => [p.speciesId, p.speciesName.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).sort((a, b) => b.length - a.length)]).sort((a, b) => b[1].length - a[1].length || b[1].join('').length - a[1].join('').length);
function toId(n) { const w = n.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\bforme?s?\b/g, ' ').split(/\s+/), sh = w.includes('shadow'); const hit = names.find(([, t]) => t.every(x => w.includes(x))); return hit ? (sh && P.has(hit[0] + '_shadow') ? hit[0] + '_shadow' : hit[0]) : null; }
/* One line per event for Ask: bonuses, bosses, spawns, codes. */
function about(e) {
  const x = e.extraData || {}, l = [], shiny = a => a.map(p => p.name + (p.canBeShiny ? ' (can be shiny)' : '')).join(', ');
  if (x.spotlight) l.push(`Featured: ${shiny(x.spotlight.list?.length ? x.spotlight.list : [x.spotlight])}`, `Bonus: ${x.spotlight.bonus}`);
  if (x.communityday) l.push(`Featured: ${(x.communityday.spawns || []).map(p => p.name).join(', ')}`, `Bonuses: ${(x.communityday.bonuses || []).map(b => b.text.replace(/\*+$/, '')).join(', ')}`);
  if (x.raidbattles?.bosses?.length) l.push(`Bosses: ${shiny(x.raidbattles.bosses)}`);
  if (x.promocodes?.length) l.push(`Codes: ${x.promocodes.join(', ')}`);
  return l.join('. ').slice(0, 420);
}
/* Eggs and field research. The research list doesn't mark Shinies reliably, so that flag is left out. */
const eggs = await J('duck:eggs.json', true), tasks = await J('duck:research.json', true);
if (eggs?.length || tasks?.length) {
  const old = read('field.json') || {}, E = {}; for (const e of eggs || []) (E[e.eggType + (e.isAdventureSync ? ' (Adventure Sync)' : '') + (e.isGiftExchange ? ' (from gifts)' : '')] ||= []).push([e.name + (e.isRegional ? ' (regional)' : ''), e.canBeShiny ? 1 : 0]);
  write('field.json', { eggs: eggs?.length ? E : old.eggs || {}, research: tasks?.length ? tasks.map(t => [t.text.replace(/<[^>]+>/g, '').trim(), (t.rewards || []).map(r => r.name)]).filter(t => t[1].length) : old.research || [] });
}
const raids = (await J('duck:raids.json', true))?.map(r => ({ name: r.name, id: toId(r.name), tier: r.tier.replace(/ Raids?$/, ''), shiny: r.canBeShiny, types: r.types.map(t => t.name), cp: r.combatPower.normal, wb: r.combatPower.boosted, weather: r.boostedWeather.map(b => b.name) }));
const rocket = (await J('duck:rocketLineups.json', true))?.map(r => ({ name: r.name, title: r.title, type: r.type, slots: [r.firstPokemon, r.secondPokemon, r.thirdPokemon].map(s => (s || []).map(p => ({ name: p.name, id: toId(p.name), types: p.types, catch: p.isEncounter }))) }));
if (events) write('events.json', events.filter(e => e.start && e.end && Date.parse(e.end) > Date.now() - 864e5).map(e => ({ name: e.name.split('|')[0].trim(), type: e.eventType, heading: e.heading, start: z(e.start), end: z(e.end), link: e.link, ...(about(e) ? { about: about(e) } : {}) })), true);
for (const [f, t] of Object.entries(feeds(read('events.json') || []))) fs.writeFileSync(path.join(OUT, f), t); // what iPhones subscribe to
if (raids?.length) write('raids.json', raids, true);
if (rocket?.length) write('rocket.json', rocket, true);

/* ---------- 4. formats: rankings, matchup matrix, teams ---------- */
const S = loadEngine(gm);
const cupRules = async c => {
  const cup = gm.cups.find(x => x.name === c); if (!cup) return null;
  const r = { mega: !cup.exclude?.some(f => f.filterType === 'tag' && f.values.includes('mega')), include: [], exclude: [], ids: [], ban: [], banTags: [] };
  for (const f of cup.include || []) { if (f.filterType === 'type') r.include.push(...f.values); if (f.filterType === 'id') r.ids.push(...f.values); }
  for (const f of cup.exclude || []) { if (f.filterType === 'type') r.exclude.push(...f.values); if (f.filterType === 'id') r.ban.push(...f.values); if (f.filterType === 'tag') r.banTags.push(...f.values.filter(t => t !== 'mega')); }
  return r;
};
const wanted = new Map(Object.entries(R.formats));
for (const r of rotations) for (const f of r.formats) if (f[0] !== '?' && !wanted.has(f)) { const g = gm.formats.find(g => `${g.cup}-${g.cp}` === f); if (g) wanted.set(f, { name: g.title, cp: g.cp, cup: g.cup, rules: await cupRules(g.cup), text: (g.rules || []).join(' ') }); }
const live = new Set(rotations.filter(r => Date.parse(r.end) > Date.now()).flatMap(r => r.formats));
const index = [];

/* "jellicent H/S/SB" -> species + move ids, using PvPoke's own abbreviations */
const mv = new Map(gm.moves.map(m => [m.moveId, m]));
const abbr = m => m.abbreviation || m.moveId.split('_').map(s => s[0]).join('');
function parseTested(str) {
  const [id, mo] = str.split(' '), p = P.get(id); if (!p) return null;
  const [f, ...c] = mo.split('/'), pool = [...p.chargedMoves, ...(p.extraChargedMoves || []), 'RETURN', 'FRUSTRATION'];
  const fast = p.fastMoves.find(x => abbr(mv.get(x)) === f), ch = c.map(a => pool.find(x => mv.get(x) && abbr(mv.get(x)) === a)).filter(Boolean);
  return { id, moves: fast ? [fast, ...ch] : null };
}

for (const [id, F] of wanted) {
  const t0 = Date.now(), srcCup = F.from ? F.from.split('-')[0] : F.cup;
  let rk = F.from ? await J(`pvpoke:rankings/${F.cup}/overall/rankings-${F.cp}.json`, true) : null, estimated = false;
  const rules = { ...F.rules };
  if (!rk) { rk = await J(`pvpoke:rankings/${srcCup}/overall/rankings-${F.cp}.json`, true); estimated = !!F.from; }
  if (rules.idsFromArchive) { const a = await J(`pvpoke:gamemaster/cups/${rules.idsFromArchive}.json`, true) || await J(`pvpoke:gamemaster/cups/archive/${rules.idsFromArchive}.json`, true); rules.ids = a?.include.find(f => f.filterType === 'id')?.values || []; delete rules.idsFromArchive; }
  if (!rk) { const o = read(`formats/${id}.json`); if (o) index.push(o.info); console.warn('No rankings for', id); continue; }
  if (estimated) rk = rk.filter(r => P.has(r.speciesId) && eligible(P.get(r.speciesId), rules, F.cp));
  rk = rk.filter(r => P.has(r.speciesId)).map(r => ({ ...r, moveset: r.moveset.filter(m => m && m !== 'none') }));
  const g = gm.formats.find(g => g.cup === srcCup && g.cp === F.cp);
  const groupName = { 'all-1500': 'great', 'all-2500': 'ultra', 'all-10000': 'master' }[`${srcCup}-${F.cp}`] || g?.meta;
  let group = groupName && !estimated ? await J(`pvpoke:groups/${groupName}.json`, true) : null;
  const an = !estimated ? await J(`pvpoke:training/analysis/${srcCup}/${F.cp}.json`, true) : null;
  const tm = !estimated ? await J(`pvpoke:training/teams/${srcCup}/${F.cp}.json`, true) : null;
  const sig = crypto.createHash('sha1').update(ENGINE_REV + JSON.stringify([rk.map(r => [r.speciesId, r.score, r.moveset]), group, an, tm, rules, F.text])).digest('hex').slice(0, 12);
  const before = read(`formats/${id}.json`);
  if (before?.info.sig === sig && !FORCE) { index.push(before.info); console.log(id, 'unchanged'); continue; }

  const by = new Map(rk.map(r => [r.speciesId, r]));
  const metaIds = [...new Set([...(group || []).map(x => x.speciesId), ...rk.slice(0, 24).map(r => r.speciesId)])].filter(i => by.has(i)).sort((a, b) => by.get(b).score - by.get(a).score).slice(0, 48);
  const gmv = new Map((group || []).map(x => [x.speciesId, [x.fastMove, ...x.chargedMoves]]));
  const usage = new Map((an?.performers || []).map(x => [x.pokemon.split(' ')[0], x.games]));
  const maxU = Math.max(1, ...usage.values());
  /* Opponents count for how often people really bring them. Checked 2026-12-31 against PvPoke's recorded battles: a Pokémon's
     average result against what people use tracked its real results (r .43 Great, .51 Master); its ranking position didn't (-.09, .12). */
  const meta = metaIds.map(i => ({ id: i, w: +(.2 + Math.max(0, (by.get(i).score - 70) / 25) * .3 + .9 * Math.sqrt((usage.get(i) || 0) / maxU)).toFixed(2) }));
  /* Track record: how teams with this Pokémon did in those battles, pulled toward average when there are few games. */
  const acc = new Map(); for (const x of an?.performers || []) { const i = x.pokemon.split(' ')[0], a = acc.get(i) || [0, 0]; acc.set(i, [a[0] + x.games, a[1] + x.games * x.teamScore]); }
  const allG = [...acc.values()].reduce((s, a) => s + a[0], 0), base = allG ? [...acc.values()].reduce((s, a) => s + a[1], 0) / allG : 500, rec = Object.fromEntries([...acc].filter(([i]) => by.has(i)).map(([i, [g, t]]) => [i, +((t / g - base) * g / (g + 150)).toFixed(1)]));
  const presets = (tm?.presets || []).map(t => t.pokemon.map(p => ({ id: p.speciesId, moves: [p.fastMove, ...p.chargedMoves].filter(m => m && m !== 'none') })));
  const tested = (an?.teams || []).map(t => ({ m: t.team.split('|').map(parseTested), games: t.games, ts: t.teamScore })).filter(t => t.m.every(Boolean));
  const rowIds = [...new Set([...rk.slice(0, 260).map(r => r.speciesId), ...metaIds, ...presets.flat().map(p => p.id), ...tested.flatMap(t => t.m.map(x => x.id))])].filter(i => by.has(i));
  const spec = i => ({ id: i, moves: by.get(i).moveset }), cols = metaIds.map(i => ({ id: i, moves: gmv.get(i)?.length > 2 && !isMega(i) ? gmv.get(i) : by.get(i).moveset }));
  const mats = [0, 1, 2].map(s => S.matrix(F.cp, rowIds.map(spec), cols, s));
  const rows = {}; rowIds.forEach((i, r) => rows[i] = metaIds.map((_, c) => Math.round((mats[0][r][c] + 2 * mats[1][r][c] + mats[2][r][c]) / 40)));
  const fmt = { meta, rows, rec, byId: new Map(rk.map(r => [r.speciesId, { s: r.scores }])) };

  const pool = rk.filter(r => r.score >= 60).slice(0, 80).map(r => r.speciesId);
  let q = 12345; const rnd = n => (q = q * 48271 % 2147483647) % n, raws = [];
  for (let k = 0; k < 6000 && raws.length < 2500; k++) { const t = [pool[rnd(pool.length)], pool[rnd(pool.length)], pool[rnd(pool.length)]]; if (legalTeam(t, dexOf)) raws.push(scoreTeam(fmt, t).raw); }
  const mu = raws.reduce((a, b) => a + b, 0) / raws.length, top = Math.max(...generate(fmt, pool, dexOf, { count: 6 }).map(t => scoreTeam(fmt, t).raw));
  fmt.scale = [+mu.toFixed(2), +top.toFixed(2)];
  const prior = i => (by.get(i).score - 80) * .04;
  const fair = t => (t.ts - 500) * t.games / (t.games + 60); // 17 lucky games shouldn't beat 200 good ones
  const teams = [], seen = new Set();
  const add = (ms, extra) => {
    const ids = ms.map(m => m.id), k = [...ids].sort().join('|');
    if (seen.has(k) || !legalTeam(ids, dexOf) || ids.some(i => !by.has(i) || !eligible(P.get(i), rules, F.cp))) return;
    const s = scoreTeam(fmt, ids); if (!s) return;
    seen.add(k); teams.push({ m: ms.map(m => ({ id: m.id, mv: m.moves?.length > 1 ? m.moves : by.get(m.id).moveset })), s: s.score, ...extra });
  };
  tested.sort((a, b) => fair(b) - fair(a)).forEach(t => add(t.m, { src: 'tested', games: t.games, ts: Math.round(t.ts) }));
  presets.forEach(t => add(t, { src: 'curated' }));
  for (let sd = 1; sd < 4; sd++) generate(fmt, pool, dexOf, { count: 14, seed: sd * 77, avoid: seen, perSpecies: 3, prior }).forEach(t => add(t.map(i => ({ id: i })), { src: 'solver' }));

  const info = { id, name: F.name, cp: F.cp, cup: F.cup, text: F.text, warn: F.warn, rules, estimated, from: estimated ? F.from : undefined, n: rk.length, teams: teams.length, sig, updated: today, testedOn: an?.properties?.lastUpdated?.replace(/\s+/g, ' ') };
  write(`formats/${id}.json`, { info, scale: fmt.scale, meta, rec, rows, teams, rank: rk.map(r => ({ id: r.speciesId, v: r.score, s: r.scores.map(Math.round), mv: r.moveset, w: r.matchups?.map(m => [m.opponent, m.rating]), l: r.counters?.map(m => [m.opponent, m.rating]), note: r.editorNotes || undefined })) });
  index.push(info);
  console.log(id, `${rk.length} ranked, ${rowIds.length}×${metaIds.length} matrix, ${teams.length} teams, ${((Date.now() - t0) / 1000).toFixed(0)}s${estimated ? ' (estimated)' : ''}`);
}
const ranks = {}; // compact rank lookup for the box: cap -> species -> [rank, score]
for (const [k, f] of [['500', 'little-500'], ['1500', 'all-1500'], ['2500', 'all-2500'], ['10000', 'all-10000'], ['m1500', 'mega-1500'], ['m2500', 'mega-2500'], ['m10000', 'mega-10000']]) { const d = read(`formats/${f}.json`); if (d) ranks[k] = Object.fromEntries(d.rank.map((r, i) => [r.id, [i + 1, r.v]])); }
write('ranks.json', ranks);
/* Every use the app knows, for deciding what to keep: each format's ranking with its best attacks, and the best of each type per CP cap,
   because themed cups come and go and usually limit types. */
{
  const F = [], M = [], U = {}, T = {}, mi = m => { let i = M.indexOf(m); if (i < 0) i = M.push(m) - 1; return i; };
  for (const i of index) {
    const d = read(`formats/${i.id}.json`); if (!d) continue; const k = F.push({ id: i.id, name: i.name, cp: i.cp, est: i.estimated ? 1 : 0 }) - 1, n = d.rank.length;
    d.rank.forEach((r, j) => { if (r.v >= 78 || j < Math.min(40, n * .12)) (U[r.id] ||= []).push([k, j + 1, Math.round(r.v), r.mv.map(mi)]); });
  }
  for (const [cp, f] of [[500, 'little-500'], [1500, 'all-1500'], [2500, 'all-2500'], [10000, 'all-10000']]) { const d = read(`formats/${f}.json`), n = {}; if (d) for (const r of d.rank) { if (r.v < 72) break; for (const t of P.get(r.id)?.types || []) if (t !== 'none' && (n[t] = (n[t] || 0) + 1) <= 6) (T[r.id] ||= []).push([cp, t, n[t], Math.round(r.v), r.mv.map(mi)]); } }
  write('uses.json', { formats: F, moves: M, uses: U, types: T });
}
index.forEach(i => i.live = live.has(i.id));
write('season.json', { season: R.season, checked: R.checked, rotations, formats: index });
/* Fingerprints of the storage pictures: only new or changed ones are read. Without them yesterday's do. */
if (!LOCAL) try { const l = await buildLooks(read('core.json'), null, formsOf(gameFile || [], read('core.json'))); if (l) console.log('looks', JSON.stringify(l)); } catch (e) { console.warn('Keeping the previous fingerprints:', e.message); }
let commit = null; try { if (LOCAL) commit = null; else commit = (await (await fetch('https://api.github.com/repos/pvpoke/pvpoke/commits/master')).json())?.commit?.committer?.date; } catch { }
write('meta.json', { built: new Date().toISOString(), pvpoke: commit, species: gm.pokemon.filter(p => p.released).length, moves: gm.moves.length, unknownCups: [...new Set(unknown)] });
console.log('done');
