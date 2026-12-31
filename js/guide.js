// The rulebook behind Ask: finds Pokémon in a question, answers what the app's own data can settle,
// and gives the AI read-only lookups. Nothing here needs the network beyond the app's data files.
import { DB, load, sp, name, full, plain, megaBase, bare, mvName, isElite, format, formatFor, rotationsNow, fname, find } from './db.js';
import { LEAGUES, topIvs, eff, TYPES } from './calc.js';
import { specId, line, evoCost, teamOwn, costTo } from './boxlogic.js';
import { counters, myCounters } from './raid.js';

export let G = null, N = null;
export async function loadGuide() { if (!G) [G, N] = await Promise.all([load('guide.json'), load('guide-notes.json')]); return G; }
export const setGuide = (g, n) => { G = g; N = n; };

/* ---------- which Pokémon is this about? Forgives spelling. ---------- */
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’.:]/g, '').replace(/♀/g, ' f').replace(/♂/g, ' m');
function dist(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return 9; let p = [...Array(b.length + 1).keys()], pp;
  for (let i = 1; i <= a.length; i++) { const c = [i]; let lo = i; for (let j = 1; j <= b.length; j++) { c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); if (pp && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], pp[j - 2] + 1); lo = Math.min(lo, c[j]); } if (lo > max) return 9; pp = p; p = c; }
  return p[b.length];
}
const COMMON = new Set('about adventure after again against already another anyone attack battle battles beautiful because become before being best better between bottom candy catch caught changed charged chance change choose compare could counter counters distance distant doing does down effect effects elite every everyone evolve evolved evolution evolving example fighting finish first forever found friend friends from fusion fuse fused getting going great have having hello help here iron keep know known league learn legacy legend legendary level levels little long lucky machine master mega might mine more most move moves moveset movesets much mythic need needs never number other people perfect person place please point pokemon power powered purified question raid raids ranking rare really regular remote right rocket score second shadow shield shiny should shundo since small some something special spend stardust start still strong teach team teams than thanks that their them then there these they thing things think this those through time today together tomorrow tonight trade traded trading trainer transfer trying type types ultra under understand unlock until upgrade using value wanting weak weather week what when where which while will with without wondering worth would wrong your'.split(' '));
let names;
export function spot(text, max = 3) {
  if (!names) { names = new Map(); for (const x of DB.search) if (!x.mega) { const b = norm(bare(x.id)); if (!names.has(b) || (x.rel && !DB.sp.get(names.get(b)).released)) names.set(b, x.id); const c = b.replace(/ (female|male|f|m)$/, ''); if (!names.has(c)) names.set(c, x.id); } }
  const w = norm(text).replace(/[^a-z0-9 -]/g, ' ').split(/\s+/).filter(Boolean), out = [], add = (id, at) => { if (id && !out.some(o => o.id === id)) out.push({ id, at }); };
  for (let i = 0; i < w.length; i++) {
    const two = w[i + 1] ? w[i] + ' ' + w[i + 1] : ''; let id = names.get(two), n = 1; if (id) n = 2;
    if (!id && !(COMMON.has(w[i]))) id = names.get(w[i]) || (w[i].endsWith('s') && names.get(w[i].slice(0, -1)));
    if (!id && w[i].length > 4 && !COMMON.has(w[i]) && !COMMON.has(w[i].replace(/s$/, ''))) {
      const lim = w[i].length < 7 ? 1 : w[i].length < 9 ? 2 : 3; let b = lim + 1;
      for (const [k, v] of names) if (k[0] === w[i][0] && k.length > 4) { const d = dist(w[i], k, lim); if (d < b || (d === b && b <= lim && k.slice(0, 4) === w[i].slice(0, 4))) { b = d; id = v; } }
    }
    if (!id) continue;
    const near = [w[i - 2], w[i - 1], w[i + n], w[i + n + 1]].join(' '), reg = (near.match(/alola|galar|hisui|paldea/) || [])[0], v = reg && [...(DB.byDex.get(sp(id).dex) || [])].find(x => x.includes('_' + reg));
    let r = v || id; if (/\b(mega|primal)\b/.test([w[i - 1], w[i + n]].join(' '))) { const m = DB.megas.get(plain(r)) || [], y = m.find(x => w[i + n] && x.endsWith('_' + w[i + n])); r = y || m[0] || r; } else if (/\bshadow\b/.test([w[i - 1], w[i + n]].join(' ')) && DB.sp.has(r + '_shadow')) r += '_shadow';
    add(r, i); i += n - 1;
  }
  return out.slice(0, max).map(o => o.id);
}

/* ---------- small facts ---------- */
const n0 = n => Math.round(n).toLocaleString('en-US');
export const candyOf = id => { let p = sp(plain(megaBase(id))); for (let i = 0; i < 4 && p?.family?.parent && sp(p.family.parent); i++) p = sp(p.family.parent); return bare(p?.speciesId || id); };
const root = id => id.replace(/_(shadow|dusk_mane|dawn_wings|ultra|black|white|hero|crowned_sword|crowned_shield|origin|altered|mega(_[xyz])?|primal|confined|unbound|land|sky)$/, '');
const kin = (a, b) => root(plain(a)) === root(plain(b));
const fxCost = x => `${x.dust ? n0(x.dust) + ' Stardust' : n0(x.energy) + ' Mega Energy'} and ${x.candy} ${candyOf(x.ids[0])} Candy for ${x.min} minutes`;
export const fxFor = id => G.fx.filter(x => x.ids.some(i => kin(i, id)));
const fuseFor = id => G.fuse.filter(f => kin(f.from, id) || f.with === plain(id)), crownFor = id => G.crown.filter(f => kin(f.from, id)), formFor = id => G.forms.filter(f => kin(f.from, id));
export const tradable = id => !G.noTrade.includes(plain(id)) && !/_shadow$/.test(id);
export const mineOf = (id, box) => box.filter(e => line(e.id).some(l => kin(l.id, id))).sort((a, b) => kin(b.id, id) - kin(a.id, id) || b.cp - a.cp);
const entry = (e, ev) => { const r = ev?.res.get(e.u); return { pokemon: full(specId(e)), cp: e.cp, ivs_atk_def_hp: e.iv.join('/'), level: e.lv, ...(e.sh === 2 ? { purified: true } : {}), ...(e.lk ? { lucky: true } : {}), ...(e.mv?.some(Boolean) ? { moves: e.mv.filter(Boolean).map(mvName) } : {}), ...(e.cd ? { caught: e.cd } : {}), ...(r ? { app_verdict: { ready: 'ready to battle', build: 'worth building', keep: 'keep', move: 'fine to transfer' }[r.v], why: r.why } : {}) }; };

/* ---------- answers that need no AI ---------- */
export async function facts(q, box, ev, teams) {
  await loadGuide(); const t = norm(q), ids = spot(q, 2), out = [], has = r => r.test(t), kv = (k, v) => [k, v];
  for (const id of ids) {
    const fu = fuseFor(id), cr = crownFor(id), fm = formFor(id), fx = fxFor(id), ask = has(/fus|merge|combin|adventure|effect|form|crown|unbound|origin|sky|black|white|dusk|dawn/) || (fu.length && has(/move|tm/));
    if (ask) for (const f of [...fu, ...cr]) { const x = G.fx.find(y => y.move === f.got); out.push({ id: f.to, t: full(f.to), lead: f.need ? `Put ${mvName(f.need)} on it first` : 'Any moveset works. It learns the move by fusing.', rows: [f.with ? kv('Fuse', `${name(f.from)} + ${name(f.with)}`) : kv('Change', `${name(f.from)}`), kv('Cost', `${n0(f.energy)} ${f.with ? 'Fusion' : 'Crowned'} Energy, ${f.candy} ${candyOf(f.from)} Candy${f.withCandy ? `, ${f.withCandy} ${candyOf(f.with)} Candy` : ''}`), kv('You get', mvName(f.got)), ...(x ? [kv('What it does', N.effects[f.got] || ''), kv('To use it', fxCost(x))] : [])], src: f.with ? N.fuse.src : N.effectSrc }); }
    if (ask) for (const f of fm) out.push({ id: f.to, t: `${name(f.from)} to ${name(f.to)}`, lead: `${f.candy} ${candyOf(f.from)} Candy${f.dust ? ` and ${n0(f.dust)} Stardust` : ''}`, rows: [], src: [] });
    if (ask) for (const x of fx.filter(x => !fu.some(f => f.got === x.move) && !cr.some(f => f.got === x.move))) out.push({ id: x.ids[0], t: `${name(x.ids[0])}: ${mvName(x.move)}`, lead: x.how, rows: [kv('What it does', N.effects[x.move] || ''), kv('To use it', fxCost(x))], src: N.effectSrc });
    if (fu.length && ask) out.push({ t: 'Before you fuse', lead: `Shiny, Lucky and IVs carry over from ${name(fu[0].from)}`, list: N.fuse.rules, src: [] });
  }
  if (!ids.length && has(/adventure|effect/)) out.push({ t: 'Adventure Effects', lead: '', rows: G.fx.map(x => kv(`${mvName(x.move)}, ${name(x.ids[0])}`, N.effects[x.move] || '')), src: N.effectSrc });
  if (has(/trad|lucky|remote|distan|forever/)) {
    const far = has(/remote|distan|forever|far|lucky/), no = ids.filter(i => !tradable(i)), id = ids.find(tradable), r = G.remote;
    if (far) out.push({ t: 'Trading at a distance', lead: no.length ? `${full(no[0])} can’t be traded` : id && fuseFor(id).length ? `Trade ${name(root(id))} before you fuse it` : id ? `${full(id)} can be traded` : `One a day, caught over ${r.days} days ago`, rows: [kv('Caught', `More than ${r.days} days ago, both Pokémon`), kv('Limit', `${r.perDay} a day`), kv('Time', `${r.hours} hours for each step`)], list: N.remote.rules, src: N.remote.src });
    if (!far || !has(/remote|distan/)) out.push({ t: 'Trading in person', lead: '', list: N.trade.rules, src: N.trade.src });
  }
  for (const id of ids) {
    if (has(/evol/) && !out.length) { const l = line(plain(id)).slice(1); if (l.length) out.push({ id, t: `Evolving ${name(id)}`, lead: '', rows: l.map(x => { const c = evoCost(plain(id), x.path); return kv(name(x.id), `${c.known ? c.candy + ' Candy' : 'Cost unknown'}${c.notes.length ? ', ' + c.notes.join(', ') : ''}`); }), src: [] }); }
    if (has(/raid|counter|beat|weak|solo|duo/)) { const m = myCounters(id, box, specId, 6), c = counters(id, 6); out.push({ id, t: `Against ${full(id)}`, lead: '', rows: [kv('Weak to', TYPES.filter(x => eff(x, sp(id).types) > 1).join(', ')), ...(m.length ? [kv('Your best', m.map(x => `${full(x.id)} CP ${x.e.cp}`).join(', '))] : []), kv('Best overall', c.map(x => full(x.id)).join(', '))], src: [] }); }
    if (!out.some(o => o.id && kin(o.id, id)) || has(/pvp|league|battle/)) { const L = await leagueLines(id); if (L.length) out.push({ id, t: `${full(id)} in battle`, lead: '', rows: L.map(x => kv(`${x.league}, #${x.rank}`, x.moves.join(', '))), src: [] }); }
    const m = mineOf(id, box); if (box.length) out.push({ id, t: `Your ${name(root(id))}`, lead: m.length ? `${m.length} in your box, best CP ${n0(m[0].cp)}` : 'None in your box yet', rows: m.slice(0, 5).map(e => kv(`${full(specId(e))}, CP ${n0(e.cp)}`, `${e.iv.join('/')}, level ${e.lv}${e.lk ? ', Lucky' : ''}`)), src: [] });
  }
  if (!ids.length && has(/\bteams?\b/)) {
    const { cur, next } = rotationsNow(), live = ((cur || next[0])?.formats || []).filter(f => DB.formats.has(f)), cp = has(/great/) ? 1500 : has(/ultra/) ? 2500 : has(/master/) ? 10000 : 0, id = live.find(f => !cp || DB.formats.get(f).cp === cp) || (cp ? formatFor(cp) : 'all-1500'), F = await format(id);
    out.push({ t: fname(id), lead: '', rows: (teams?.(F) || F.teams).slice(0, 4).map(t => { const o = box.length ? teamOwn(box, t.m.map(m => m.id), F.info, 50) : null; return kv(t.m.map(m => full(m.id)).join(', '), !o ? `Score ${t.s}` : o.missing ? `${o.missing} missing` : o.ready === 3 ? 'Ready' : `${n0(o.dust)} dust`); }), src: [] });
  }
  if (!ids.length && ev && has(/stardust|\bdust\b|power up|build next|invest|upgrade/)) {
    const l = box.map(e => [e, ev.res.get(e.u)]).filter(([, r]) => r?.v === 'build' && r.lead).sort((a, b) => b[1].lead.meta - a[1].lead.meta).slice(0, 6);
    if (l.length) out.push({ t: 'Worth building next', lead: 'Your best unfinished Pokémon by league rank', rows: l.map(([e, r]) => { const c = costTo(e, r.lead); return kv(`${full(specId(e))}, CP ${n0(e.cp)}`, `${r.lead.id === e.id ? '' : `as ${name(r.lead.id)}, `}#${r.lead.metaRank} ${r.lead.L.name}, ${n0(c.dust)} dust`); }), src: [] });
  }
  if (!ids.length && has(/event|community day|spotlight|raid hour|raid day|what.?s on|happening/)) {
    const T = Date.now(), l = (await load('events.json').catch(() => [])).filter(e => !/battle-league|season|pass|research$/.test(e.type) && Date.parse(e.end) > T).sort((a, b) => Date.parse(a.start) - Date.parse(b.start)).slice(0, 6);
    if (l.length) out.push({ t: 'Events', lead: '', rows: l.map(e => kv(e.name, Date.parse(e.start) <= T ? `Now, until ${day(e.end)}` : day(e.start))), src: [['LeekDuck events', 'https://leekduck.com/events/']] });
  }
  if (!ids.length && has(/\begg|hatch|research|\btask/)) {
    const F = await load('field.json').catch(() => null);
    if (F && has(/\begg|hatch/)) out.push({ t: 'Hatching now', lead: '', rows: Object.entries(F.eggs).filter(([k]) => { const m = t.match(/(\d+) ?km/); return !m || k.startsWith(m[1] + ' '); }).map(([k, v]) => kv(k, v.map(x => x[0]).join(', '))), src: [['LeekDuck eggs', 'https://leekduck.com/eggs/']] });
    if (F && has(/research|\btask/)) out.push({ t: 'Field research', lead: '', rows: F.research.map(([k, v]) => kv(k, v.join(', '))), src: [['LeekDuck research', 'https://leekduck.com/research/']] });
  }
  if (!out.length && has(/league|gbl|schedule|cup|season/)) { const { cur, next } = rotationsNow(); out.push({ t: 'Battle League', lead: cur ? `Now: ${cur.formats.map(fname).join(', ')}` : '', rows: next.slice(0, 4).map(r => kv(day(r.start), r.formats.map(fname).join(', '))), src: [] }); }
  return out;
}
const day = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
async function leagueLines(id) {
  const out = []; for (const L of LEAGUES) { if (L.cp === 500 || !DB.ranks[L.cp]?.[id]) continue; const r = (await format(formatFor(L.cp)).catch(() => null))?.byId.get(id); if (r) out.push({ league: L.name, rank: r.r, score: Math.round(r.v), moves: r.mv.map(m => mvName(m) + (isElite(id, m) ? '★' : '')) }); } return out;
}

/* ---------- the rulebook as text, for the AI ---------- */
export function guideText() {
  const l = [];
  l.push('FUSION'); for (const f of G.fuse) l.push(`- ${name(f.from)} + ${name(f.with)} = ${full(f.to)}: ${f.energy} Fusion Energy, ${f.candy} ${candyOf(f.from)} Candy, ${f.withCandy} ${candyOf(f.with)} Candy. ${f.need ? `${name(f.from)} must know ${mvName(f.need)} before fusing; it becomes ${mvName(f.got)}. Without ${mvName(f.need)} you do not get it.` : `No move is required first: any moveset works, and fusing gives it ${mvName(f.got)}.`}`); N.fuse.rules.forEach(x => l.push('- ' + x));
  l.push('CROWNED FORMS'); for (const f of G.crown) l.push(`- ${name(f.from)} to ${full(f.to)}: ${f.energy} Crowned Energy, ${f.candy} Candy. ${mvName(f.need)} becomes ${mvName(f.got)}, so it must know ${mvName(f.need)} first.`);
  l.push('OTHER FORM CHANGES'); for (const f of G.forms) l.push(`- ${full(f.from)} to ${full(f.to)}: ${f.candy} Candy${f.dust ? `, ${n0(f.dust)} Stardust` : ''}.`);
  l.push('ADVENTURE EFFECTS (every one the app knows)'); for (const x of G.fx) l.push(`- ${mvName(x.move)}, ${x.ids.map(full).join('/')}: ${N.effects[x.move] || ''} Costs ${fxCost(x)}. How to get the move: ${x.how}`);
  l.push('REMOTE TRADES (what people call distance or long-distance trades)'); const r = G.remote; l.push(`- Both Pokémon must have been caught more than ${r.days} days ago. ${r.perDay} Remote Trade a day. Each step has ${r.hours} hours. Each trainer lists up to ${r.picks} of the other’s tagged Pokémon.`); N.remote.rules.forEach(x => l.push('- ' + x));
  l.push('TRADING'); N.trade.rules.forEach(x => l.push('- ' + x)); l.push('- Stardust discount by friendship: ' + G.friends.map(f => `${f.n} ${Math.round(f.off * 100)}%`).join(', ') + '.'); l.push('- Shadow Pokémon and most Mythicals can’t be traded. The pokemon lookup says yes or no for each one.');
  return l.join('\n');
}

/* ---------- read-only lookups the AI can call ---------- */
export const TOOLS = [
  { name: 'pokemon', description: 'Everything the app knows about one Pokémon: types, stats, every move, league ranks and best moves, best IVs, evolution, fusion and form changes, Adventure Effects, whether it can be traded, and the copies this trainer owns. Use it before saying anything about a specific Pokémon.', input_schema: { type: 'object', properties: { name: { type: 'string', description: 'Name in English, with form words if they matter, such as "Shadow Mewtwo", "Alolan Ninetales" or "Mega Charizard Y"' } }, required: ['name'] } },
  { name: 'my_box', description: 'Search the Pokémon this trainer owns. Leave name out to sort the whole box.', input_schema: { type: 'object', properties: { name: { type: 'string' }, sort: { type: 'string', enum: ['cp', 'iv', 'great', 'ultra', 'master'], description: 'great, ultra and master sort by how useful each one is in that league' }, only: { type: 'string', enum: ['shadow', 'purified', 'lucky', 'perfect', 'ready', 'build', 'transfer'] }, limit: { type: 'integer', description: 'Up to 30. Default 12.' } } } },
  { name: 'battle_league', description: 'GO Battle League: what is live now, what comes next, and for one format the top-ranked Pokémon plus the best teams this trainer can field.', input_schema: { type: 'object', properties: { format: { type: 'string', description: 'A format id from an earlier call, or great, ultra or master. Leave out for whatever is live.' } } } },
  { name: 'raids', description: 'Raid bosses that are up now. With a boss name, also the best counters overall and the best ones this trainer owns.', input_schema: { type: 'object', properties: { boss: { type: 'string' } } } },
  { name: 'whats_on', description: 'What is happening in the game: events with bonuses, featured Pokémon and codes; what hatches from eggs now; field research tasks and rewards; Team GO Rocket line-ups; or recent move changes and releases.', input_schema: { type: 'object', properties: { topic: { type: 'string', enum: ['events', 'eggs', 'research', 'rocket', 'changes'] } }, required: ['topic'] } }
];
const one = n => { const s = spot(n, 1)[0]; if (s) return s; return find(n, 1, { mega: true })[0]; };
/* Most questions name what they need. Fetching it first saves a paid round trip. */
export async function preload(q, ctx) {
  const t = norm(q), has = r => r.test(t), ids = spot(q, 2), want = [], out = [];
  const raid = has(/raid|counter|beat|solo|duo/); for (const id of ids) want.push(raid ? ['raids', { boss: full(id) }] : ['pokemon', { name: full(id) }]);
  if (raid && !ids.length) want.push(['raids', {}]);
  if (has(/\begg|hatch/)) want.push(['whats_on', { topic: 'eggs' }]); if (has(/research|\btask/)) want.push(['whats_on', { topic: 'research' }]); if (has(/rocket|grunt|giovanni|sierra|cliff|arlo/)) want.push(['whats_on', { topic: 'rocket' }]);
  if (has(/event|community day|spotlight|raid hour|what.?s on|happening|this week|weekend|today|tonight|tomorrow/)) want.push(['whats_on', { topic: 'events' }]);
  if (has(/\bteams?\b|league|\bgbl\b|\bcup\b/)) want.push(['battle_league', has(/great/) ? { format: 'great' } : has(/ultra/) ? { format: 'ultra' } : has(/master/) ? { format: 'master' } : {}]);
  if (!ids.length && has(/stardust|\bdust\b|power up|build|invest|upgrade|candy/)) want.push(['my_box', { only: 'build', limit: 10 }]); if (!ids.length && has(/transfer|clean|storage|space/)) want.push(['my_box', { only: 'transfer', limit: 10 }]);
  for (const [tool, input] of want.slice(0, 3)) { const { _ids, ...r } = await lookup(tool, input, ctx).catch(() => ({ error: 1 })); if (!r.error) out.push({ tool, input, ids: _ids || [], out: JSON.stringify(r) }); }
  return out;
}
export async function lookup(tool, a, { box, ev, settings, teams }) {
  await loadGuide(); a = a && typeof a === 'object' ? a : {};
  if (tool === 'pokemon') {
    const id = one(String(a.name || '')); if (!id) return { error: `No Pokémon called "${String(a.name).slice(0, 60)}" in the app’s data.` }; const p = sp(id), mv = m => { const x = DB.mv.get(m); return x ? `${x.name} (${x.type}${isElite(id, m) ? ', needs an Elite TM or an event' : ''})` : m; };
    return { pokemon: full(id), dex: p.dex, types: p.types, released: !!p.released, can_be_traded: tradable(id), attack_defense_hp: [p.baseStats.atk, p.baseStats.def, p.baseStats.hp], buddy_km: p.buddyDistance, second_charged_move_dust: p.thirdMoveCost || null, fast_moves: p.fastMoves.map(mv), charged_moves: [...p.chargedMoves, ...(p.extraChargedMoves || [])].map(mv), weak_to: TYPES.filter(x => eff(x, p.types) > 1), leagues: await leagueLines(id), best_ivs: LEAGUES.filter(l => l.cp >= 1500).map(l => { const t = topIvs(p.baseStats, l.cp, 1, settings.maxLv)[0]; return `${l.name}: ${t.iv.join('/')} at level ${t.level}`; }), evolves_into: line(plain(id)).slice(1).map(x => { const c = evoCost(plain(id), x.path); return { to: name(x.id), candy: c.known ? c.candy : 'unknown', needs: c.notes }; }), shadow_exists: DB.sp.has(plain(id) + '_shadow'), megas: (DB.megas.get(plain(id)) || []).map(x => ({ form: name(x), released: !!sp(x).released })), fusion: fuseFor(id).map(f => ({ from: name(f.from), with: name(f.with), makes: full(f.to), move_needed_first: f.need ? mvName(f.need) : 'none', gains: mvName(f.got) })), adventure_effects: fxFor(id).map(x => ({ on: full(x.ids[0]), move: mvName(x.move), effect: N.effects[x.move], how: x.how, cost: fxCost(x) })), owned_by_trainer: mineOf(id, box).slice(0, 10).map(e => entry(e, ev)), owned_count: mineOf(id, box).length, _ids: [id] };
  }
  if (tool === 'my_box') {
    let l = box.slice(); const id = a.name && one(String(a.name)); if (a.name) l = id ? mineOf(id, box) : []; const V = { ready: 'ready', build: 'build', transfer: 'move' };
    if (a.only) l = l.filter(e => a.only === 'shadow' ? e.sh === 1 : a.only === 'purified' ? e.sh === 2 : a.only === 'lucky' ? e.lk : a.only === 'perfect' ? e.iv.every(x => x === 15) : ev?.res.get(e.u)?.v === V[a.only]);
    const cp = { great: 1500, ultra: 2500, master: 10000 }[a.sort], use = e => ev?.res.get(e.u)?.us?.filter(u => u.cp === cp && !u.over).sort((x, y) => y.meta - x.meta)[0], v = cp ? e => { const u = use(e); return u ? u.meta + u.pct / 100 : 0; } : a.sort === 'iv' ? e => e.iv[0] + e.iv[1] + e.iv[2] : e => e.cp;
    if (a.sort || !a.name) l = l.map(e => [v(e), e]).sort((x, y) => y[0] - x[0]).map(x => x[1]); const k = Math.max(1, Math.min(30, a.limit | 0 || 12));
    return { matches: l.length, box_size: box.length, showing: l.slice(0, k).map(e => ({ ...entry(e, ev), ...(cp && use(e) ? { [`${a.sort}_league`]: `as ${full(use(e).sid)}, meta rank ${use(e).metaRank}, IV rank ${use(e).rank}` } : {}) })), _ids: [...new Set(l.slice(0, 5).map(specId))] };
  }
  if (tool === 'battle_league') {
    const { cur, next } = rotationsNow(), id = { great: 'all-1500', ultra: 'all-2500', master: 'all-10000' }[a.format] || (DB.formats.has(a.format) ? a.format : (cur || next[0])?.formats.find(f => DB.formats.has(f))) || 'all-1500', F = await format(id);
    return { live_now: cur ? { ends: cur.end, formats: cur.formats.map(f => ({ id: f, name: fname(f) })) } : null, coming: next.slice(0, 5).map(r => ({ starts: r.start, formats: r.formats.map(f => ({ id: f, name: fname(f) })) })), shown_format: { id, name: F.info.name, cp_cap: F.info.cp === 10000 ? 'none' : F.info.cp, rules: F.info.text || '' }, top_20: F.rank.slice(0, 20).map(r => `${r.r}. ${full(r.id)}: ${r.mv.map(mvName).join(', ')}`), teams_for_this_trainer: (teams?.(F) || F.teams).slice(0, 6).map(t => { const o = box.length ? teamOwn(box, t.m.map(m => m.id), F.info, settings.maxLv) : null; return { team: t.m.map(m => full(m.id)), coverage_score: t.s, ...(o ? { missing: t.m.filter((_, i) => o.m[i].st === 'none').map(m => full(m.id)), ready: o.ready, stardust_to_finish: o.dust } : {}) }; }), _ids: [] };
  }
  if (tool === 'raids') {
    const R = await load('raids.json').catch(() => []), id = a.boss && one(String(a.boss)), out = { up_now: R.map(r => `${r.name} (${r.tier}${r.shiny ? ', can be shiny' : ''}), perfect IV catch is CP ${r.cp?.max}, ${r.wb?.max} with weather boost`), _ids: id ? [id] : [] };
    if (a.boss && !id) out.error = 'No Pokémon by that name in the app’s data.'; if (id) Object.assign(out, { boss: full(id), weak_to: TYPES.filter(x => eff(x, sp(id).types) > 1), best_overall_level_40: counters(id, 10).map(x => `${full(x.id)} with ${mvName(x.f)} and ${mvName(x.c)}`), best_owned: myCounters(id, box, specId, 8).map(x => `${full(x.id)} CP ${x.e.cp}, best with ${mvName(x.f)} and ${mvName(x.c)}`) }); return out;
  }
  if (tool === 'whats_on') {
    const T = Date.now(), topic = a.topic || 'events', hm = iso => new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    if (topic === 'eggs' || topic === 'research') { const F = await load('field.json').catch(() => null); if (!F) return { error: 'No list in the app right now.' }; return topic === 'eggs' ? { hatching_now: Object.fromEntries(Object.entries(F.eggs).map(([k, v]) => [k, v.map(x => x[0]).join(', ')])), cant_be_shiny_yet: Object.values(F.eggs).flat().filter(x => !x[1]).map(x => x[0]) } : { tasks: F.research.map(([t, r]) => `${t}: ${r.join(', ')}`) }; }
    if (topic === 'rocket') return { line_ups: (await load('rocket.json').catch(() => [])).map(k => `${k.name}${k.type ? ` (${k.type})` : ''}: ${k.slots.map(s => s.map(x => x.name + (x.catch ? '*' : '')).join(' or ')).join(' / ')}`), star_means: 'you can catch that one' };
    if (topic === 'changes') return { recent: (DB.changes || []).slice(0, 3).map(c => ({ date: c.date, released: (c.released || []).map(full), moves: (c.moves || []).map(([m, d]) => `${mvName(m)}: ${Object.entries(d).map(([k, [x, y]]) => `${k} ${x} to ${y}`).join(', ')}`) })) };
    return { events: (await load('events.json').catch(() => [])).filter(e => !/battle-league|season$/.test(e.type) && Date.parse(e.end) > T && Date.parse(e.start) < T + 21 * 864e5).slice(0, 24).map(e => `${e.name}: ${Date.parse(e.start) <= T ? 'on now' : hm(e.start)} until ${hm(e.end)}${e.about ? `. ${e.about}` : ''}`), times: 'local time' };
  }
  return { error: 'Unknown lookup.' };
}
