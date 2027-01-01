// The rulebook behind Ask: finds Pokémon in a question, answers what the app's own data can settle,
// and gives the AI read-only lookups. Nothing here needs the network beyond the app's data files.
import { DB, load, sp, name, full, plain, megaBase, bare, mvName, isElite, format, formatFor, rotationsNow, fname, find, jarOf } from './db.js';
import { LEAGUES, topIvs, eff, TYPES } from './calc.js';
import { specId, line, evoCost, teamOwn, costTo, safeBatches, own } from './boxlogic.js';
import { counters, raidParty } from './raid.js';
import { heldFor, markText, withMega } from './keep.js';
import { cover, coverText, rareOf } from './candy.js';
import { maxOf, canMax, maxParty, maxMove, maxBosses, strongest, tankScore, KIND } from './max.js';
import { gymRank, gymWord, gymTag, defenders } from './gym.js';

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
const COMMON = new Set('therian incarnate origin altered crowned about adventure after again against already another anyone attack battle battles beautiful because become before being best better between bottom candy catch caught changed charged chance change choose compare could counter counters distance distant doing does down effect effects elite every everyone evolve evolved evolution evolving example fighting finish first forever found friend friends from fusion fuse fused getting going great have having hello help here iron keep know known league learn legacy legend legendary level levels little long lucky machine master mega might mine more most move moves moveset movesets much mythic need needs never number other people perfect person place please point pokemon power powered purified question raid raids ranking rare really regular remote right rocket score second shadow shield shiny should shundo since small some something special spend stardust start still strong teach team teams than thanks that their them then there these they thing things think this those through time today together tomorrow tonight trade traded trading trainer transfer trying type types ultra under understand unlock until upgrade using value wanting weak weather week what when where which while will with without wondering worth would wrong your'.split(' '));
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
    let r = v || id; const said = near.split(' '), form = !v && [...(DB.byDex.get(sp(id).dex) || [])].map(x => [x, (sp(x).speciesName.match(/\((.*?)\)/)?.[1] || '').toLowerCase().split(' ')]).filter(([x, f]) => f[0] && !/^(shadow|mega|primal|male|female|alolan|galarian|hisuian|paldean)$/.test(f[0]) && !/_shadow$/.test(x) && !sp(x).dup && f.every(q => said.includes(q))).sort(([, a], [, b]) => (said.slice(1, 3).includes(b[0]) - said.slice(1, 3).includes(a[0])) || (said[1] === b[0]) - (said[1] === a[0]))[0]; if (form) r = form[0]; if (/\b(mega|primal)\b/.test([w[i - 1], w[i + n]].join(' '))) { const m = DB.megas.get(plain(r)) || [], y = m.find(x => w[i + n] && x.endsWith('_' + w[i + n])); r = y || m[0] || r; } else if (/\bshadow\b/.test([w[i - 1], w[i + n]].join(' ')) && DB.sp.has(r + '_shadow')) r += '_shadow';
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
/* The one Pokémon a question points at: “my Garchomp, CP 4105”. here is the copy whose page it was asked from, in case two share a CP. */
export const meant = (q, id, box, here) => { const cp = +(String(q).match(/\bcp\s*([\d,]{2,6})/i)?.[1] || '').replace(/,/g, ''), l = cp && id ? mineOf(id, box).filter(e => e.cp === cp) : []; return l.find(e => e.u === here) || l[0] || null; };
export const mineOf = (id, box) => box.filter(e => line(e.id).some(l => kin(l.id, id))).sort((a, b) => kin(b.id, id) - kin(a.id, id) || b.cp - a.cp);
const entry = (e, ev) => { const r = ev?.res.get(e.u); return { pokemon: full(specId(e)), cp: e.cp, ivs_atk_def_hp: e.iv.join('/'), level: e.lv, ...(e.sh === 2 ? { purified: true } : {}), ...(e.lk ? { lucky: true } : {}), ...(e.bb ? { best_buddy: true } : {}), ...(e.mv?.some(Boolean) ? { moves: e.mv.filter(Boolean).map(mvName) } : {}), ...(r?.max ? { max_battles: { kind: KIND[r.max.kind], max_attack: r.max.move ? `${r.max.move.name} (${r.max.move.type})` : 'unknown', ...(e.xm ? { levels: Object.fromEntries(['attack', 'guard', 'spirit'].map((k, i) => [k, e.xm[i] === null ? 'unknown' : e.xm[i] === 3 ? '3 (max)' : e.xm[i] || 'locked'])) } : {}), ...(r.max.lead ? { part: `${['', 'best', 'second-best', 'third-best'][r.max.lead.nth]} ${r.max.lead.role === 'tank' ? 'tank' : r.max.lead.type + ' attacker'}` } : {}), ...(r.max.todo.length ? { next: r.max.todo } : {}) } } : {}), ...(e.cd ? { caught: e.cd } : {}), ...(e.tg?.length ? { tags: e.tg } : {}), ...(r?.mark ? { they_marked_it_for: markText(r.mark) } : {}), ...(r ? { app_verdict: { ready: r.max?.kind < 4 ? 'ready for Max Battles' : r.raidReady ? 'ready for raids' : 'ready to battle', build: 'worth building', keep: 'Bench: keep it, nothing to do now', look: 'their call: probably spare, but see why', move: 'fine to transfer' }[r.v], why: r.why, ...(r.job ? { attacks_it_should_have: r.job.mv.map(m => mvName(m) + (withMega(m) ? ' (comes with Mega Evolving, can’t be taught)' : '')) } : {}) } : {}) }; };

/* A move named in the question, spelling forgiven: “moonguist beam” is Moongeist Beam. */
export function spotMove(text, list) {
  const w = norm(text).replace(/[^a-z0-9 -]/g, ' ').split(/\s+/).filter(Boolean); let best = null;
  for (const id of list) { const n = norm(mvName(id)), k = n.split(' ').length; for (let i = 0; i + k <= w.length; i++) { const d = dist(w.slice(i, i + k).join(' '), n, 3); if (d < 4 && (!best || d < best.d)) best = { id, d }; } } return best?.id || null;
}
const MAXQ = /\bdynamax|\bgigantamax|\bg-?max\b|\bd-?max\b|max (battle|move|attack|guard|spirit|monday|particle|pokemon)|power spot|\bd ?& ?g\b/;
/* Everyday wordings for the same question. */
export const ASKS = { dust: /stardust|\bdust\b|power(ing|ed)?[ -]?up|level(l?ing|led)?[ -]?up|max(ing|ed)?[ -](out|up)|\bbuild|invest|upgrad|work(ing)? on\b|focus on/, clean: /transfer|clean|declutter|storage|\bspace\b|get rid|\btoss\b|delete|release (them|some|my)|search (string|list|term)/, team: /\bteams?\b|line ?up|\btrio\b/, odd: /uniqu|unusual|off.?meta|spic|different|surpris|weird|creative|\bfun\b|original|nobody|not meta/, ideas: /(what|which|any|some|good|best).{0,40}\bquestions?\b|what (can|should|could) (i|you) (ask|do for me|help)/ };
/* Things a transfer search should always step around: shinies, costumes, backgrounds, favorites and the trainer's own keep tags. */
const WORDS = new Set(['shiny', 'costume', 'background', 'favorite', 'lucky', 'shadow', 'purified', 'legendary', 'mythical']);
export const guardStr = settings => '&!dynamax&!gigantamax&!4*&!@special' + (settings?.shiny === false ? '' : '&!shiny&!costume&!background&!favorite' + (settings?.tags || []).filter(t => t.keep && /^[\p{L}\p{N} ]+$/u.test(t.n) && !WORDS.has(t.n.toLowerCase())).map(t => `&!#${t.n}`).join('')); // a Max Pokémon that was never scanned can look just like its normal twin. 4* is a perfect one, @special knows an attack that takes an Elite TM
/* What the clean-up tool would hand over: counts, reasons and safe search strings. */
export function cleanUp(box, ev, settings, max = 4) {
  const l = box.filter(e => ev?.res.get(e.u)?.v === 'move').sort((a, b) => sp(a.id).dex - sp(b.id).dex); if (!l.length) return { n: 0, copy: [], more: 0 }; const { batches, twins } = safeBatches(l, box), x = guardStr(settings);
  return { n: l.length, copy: batches.slice(0, max).map(b => ({ n: b.n, s: b.s + x })), more: Math.max(0, batches.length - max), batches: batches.length, twins: twins.length, list: l };
}
const holder = ev => e => heldFor(e, ev?.res.get(e.u));
export const IDEAS = box => [box.length ? 'What should I power up first?' : 'How do I start in Battle League?', 'Which team should I run this week?', box.length ? 'What can I clean out of my storage?' : 'What are the best Pokémon to raid for now?', 'Who do I bring to this week’s raids?', 'What events are coming up?'];

/* Best use of Stardust over the next five rotations: how strong it gets, how often it's usable, how cheap it is. */
export async function buildPlan(box, settings, n = 25) {
  const { cur, next } = rotationsNow(), w = new Map(), got = new Map(); [cur, ...next].filter(Boolean).slice(0, 5).forEach((r, i) => r.formats.forEach(f => { if (DB.formats.has(f)) w.set(f, (w.get(f) || 0) + 1 / (i + 1)); }));
  for (const [f, k] of w) { const F = await format(f).catch(() => null); if (!F) continue; for (const r of F.rank.slice(0, 70)) { const o = own(box, r.id, F.info, settings.maxLv); if (o.st !== 'build' || o.busy || o.rk.pct < 94) continue; /* never power up one that's finished for a smaller league */ const key = o.e.u + r.id + F.info.cp, g = got.get(key) || got.set(key, { o, r, fs: [], v: 0 }).get(key); g.fs.push(F.info.name); g.v += k * (r.v - 72) * (1 + (71 - r.r) / 90); } }
  /* Candy you don't have is as real a cost as dust. When the count is known, falling short moves it down the list, and so does spending Rare Candy. */
  const rare = rareOf(settings); return [...got.values()].map(g => { const v = cover(g.o.e.id, g.o.cost, rare), gap = v ? v.shortC / 60 + v.shortX / 40 + v.useC / 400 + v.useX / 200 : 0; return { ...g, jar: jarOf(g.o.e.id), cov: v, s: g.v / (1 + (g.o.cost.dust + g.o.cost.xl * 900) / 90000) / (1 + gap) }; }).sort((a, b) => b.s - a.s).slice(0, n);
}

/* ---------- answers that need no AI ---------- */
export async function facts(q, box, ev, teams, settings, odd, here) {
  await loadGuide(); const t = norm(q), ids = spot(q, 2), hit = spotMove(q, [...G.fuse, ...G.crown].map(f => f.got)), out = [], has = r => r.test(t), kv = (k, v) => [k, v], it = meant(q, ids[0], box, here);
  if (it) { const r = ev?.res.get(it.u); out.push({ t: `Your ${full(specId(it))}, CP ${n0(it.cp)}`, lead: r?.why || '', rows: [kv('IVs and level', `${it.iv.join('/')}, level ${it.lv}`), ...(it.mv?.some(Boolean) ? [kv('Attacks', it.mv.filter(Boolean).map(mvName).join(', '))] : []), ...(r?.job ? [kv('Best attacks', r.job.mv.map(mvName).join(', '))] : [])], src: [] }); }
  for (const id of ids) {
    const fu = fuseFor(id), cr = crownFor(id), fm = formFor(id), fx = fxFor(id), ask = has(/fus|merge|combin|adventure|effect|form|crown|unbound|origin|sky|black|white|dusk|dawn/) || (fu.length && has(/move|tm/));
    const wish = [...fu, ...cr].filter(f => f.got === hit), pickF = wish.length ? wish : [...fu, ...cr]; // they named the move they want
    if (ask) for (const f of pickF) { const x = G.fx.find(y => y.move === f.got); out.push({ id: f.to, t: full(f.to), lead: f.need ? `${name(f.from)} needs ${mvName(f.need)} first. It turns into ${mvName(f.got)}.` : wish.length ? `No move needed first. Fuse with ${name(f.with)} and it gets ${mvName(f.got)}.` : `Any moveset works. Fusing gives it ${mvName(f.got)}.`, rows: [f.with ? kv('Fuse', `${name(f.from)} + ${name(f.with)}`) : kv('Change', `${name(f.from)}`), kv('Cost', `${n0(f.energy)} ${f.with ? 'Fusion' : 'Crowned'} Energy, ${f.candy} ${candyOf(f.from)} Candy${f.withCandy ? `, ${f.withCandy} ${candyOf(f.with)} Candy` : ''}`), kv('You get', mvName(f.got)), ...(x ? [kv('What it does', N.effects[f.got] || ''), kv('To use it', fxCost(x))] : [])], src: f.with ? N.fuse.src : N.effectSrc }); }
    if (ask && !wish.length) for (const f of fm) out.push({ id: f.to, t: `${name(f.from)} to ${name(f.to)}`, lead: `${f.candy} ${candyOf(f.from)} Candy${f.dust ? ` and ${n0(f.dust)} Stardust` : ''}`, rows: [], src: [] });
    if (ask && !wish.length) for (const x of fx.filter(x => !fu.some(f => f.got === x.move) && !cr.some(f => f.got === x.move))) out.push({ id: x.ids[0], t: `${name(x.ids[0])}: ${mvName(x.move)}`, lead: x.how, rows: [kv('What it does', N.effects[x.move] || ''), kv('To use it', fxCost(x))], src: N.effectSrc });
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
    if (has(MAXQ)) { const l = maxParty(id, box), g = strongest(), top = Object.entries(g).filter(([x]) => eff(x, sp(id).types) > 1).sort((a, b) => b[1].v - a[1].v).slice(0, 4); out.push({ id, t: `Max Battle against ${full(id)}`, lead: '', rows: [kv('Weak to', TYPES.filter(x => eff(x, sp(id).types) > 1).join(', ')), ...l.map(x => kv(x.role === 'tank' ? 'Tank' : 'Attacker', `${x.k < 3 ? KIND[x.k] + ' ' : ''}${full(x.id)} CP ${n0(x.e.cp)}${x.role === 'atk' ? `, ${x.move.name}` : ''}`)), kv('Best overall', top.map(([x, v]) => `${v.k < 3 ? KIND[v.k] + ' ' : ''}${full(v.id)}`).join(', '))], link: ['#raids-max~' + id, 'Open the team'], src: N.max.src }); }
    else if (has(/raid|counter|beat|weak|solo|duo/)) { const m = raidParty(id, box, { specId, elite: isElite, hold: holder(ev) }), c = counters(id, 6); out.push({ id, t: `Against ${full(id)}`, lead: '', ...(m.length ? { raids: [id], keepRows: 1 } : {}), rows: [kv('Weak to', TYPES.filter(x => eff(x, sp(id).types) > 1).join(', ')), ...(m.length ? [kv('Your best', m.map(x => `${full(x.id)} CP ${x.e.cp}`).join(', '))] : []), kv('Best overall', c.map(x => full(x.id)).join(', '))], src: [] }); }
    if (!out.some(o => o.id && kin(o.id, id)) || has(/pvp|league|battle/)) { const L = await leagueLines(id); if (L.length) out.push({ id, t: `${full(id)} in battle`, lead: '', rows: L.map(x => kv(`${x.league}, #${x.rank}`, x.moves.join(', '))), src: [] }); }
    const m = mineOf(id, box); if (box.length) out.push({ id, t: `Your ${name(root(id))}`, lead: m.length ? `${m.length} in your box, best CP ${n0(m[0].cp)}` : 'None in your box yet', rows: m.slice(0, 5).map(e => kv(`${full(specId(e))}, CP ${n0(e.cp)}`, `${e.iv.join('/')}, level ${e.lv}${e.lk ? ', Lucky' : ''}`)), src: [] });
  }
  if (!ids.length && has(MAXQ)) { const M = maxBosses(await load('events.json').catch(() => [])), mine = box.filter(canMax); out.push({ t: 'Max Battles', lead: mine.length ? `${mine.length} of yours can go in` : 'None of yours can go in yet', rows: M.slice(0, 5).map(b => kv(b.when, `${KIND[b.kind]} ${name(b.id)}`)), list: N.max.rules.slice(0, 5), link: ['#raids-max', 'Max Battle teams'], src: N.max.src }); }
  if (!ids.length && has(/\bgyms?\b|defend/)) { const l = defenders(box, { max: 8, each: 2, free: e => !ev || (maxOf(e) === 0 && ['keep', 'look'].includes(ev.res.get(e.u)?.v)) }); /* one in a Gym can't battle anywhere else */ out.push({ t: 'Gym defenders', lead: l.length ? 'Your bulkiest with nothing else to do' : 'None to spare yet', rows: l.map(e => kv(`${full(specId(e))}, CP ${n0(e.cp)}`, `#${gymRank(e.id)} for bulk`)), list: N.gym.rules, link: ['#box-tags', 'Tag helper'], src: N.gym.src }); }
  if (!ids.length && has(/\btags?\b|tagging|organi[sz]/)) out.push({ t: 'Tags for your whole box', lead: 'The tag helper sorts your box into groups such as Raids, Gym and Max Battles. It gives you a search for each, so you can tag them in the game all at once.', rows: [], link: ['#box-tags', 'Open the tag helper'], src: [] });
  if (!ids.length && has(ASKS.ideas)) out.push({ t: 'Good ones to ask', lead: '', asks: IDEAS(box), src: [] });
  else if (!ids.length && has(ASKS.team)) {
    const { cur, next } = rotationsNow(), live = ((cur || next[0])?.formats || []).filter(f => DB.formats.has(f)), cp = has(/great/) ? 1500 : has(/ultra/) ? 2500 : has(/master/) ? 10000 : 0, id = live.find(f => !cp || DB.formats.get(f).cp === cp) || (cp ? formatFor(cp) : 'all-1500'), F = await format(id);
    const od = has(ASKS.odd) && odd?.(F), l = (od?.length ? od : teams?.(F) || F.teams).slice(0, 4); out.push({ t: od?.length ? `Something different for ${fname(id)}` : fname(id), lead: '', teams: l.map(t => ({ f: id, ids: t.m.map(m => m.id) })), rows: l.map(t => { const o = box.length ? teamOwn(box, t.m.map(m => m.id), F.info, settings?.maxLv || 50) : null; return kv(t.m.map(m => full(m.id)).join(', '), !o ? '' : o.missing ? `${o.missing} missing` : o.ready === 3 ? 'Ready' : `${n0(o.dust)} dust`); }), src: [] });
  }
  if (!ids.length && ev && has(ASKS.clean)) {
    const c = cleanUp(box, ev, settings); out.push({ t: 'Clean up your box', lead: c.n ? `${n0(c.n)} look fine to transfer` : 'Nothing to clear out right now', copy: c.copy, rows: [], list: c.n ? ['Look at each one before you transfer. A Pokémon you haven’t scanned into the app can match too, and a transfer can’t be undone.'] : [], link: c.n ? ['#box-clean', c.more ? `See all ${c.batches} searches` : 'Open the clean-up tool'] : null, src: [] });
  }
  if (!ids.length && ev && has(ASKS.dust) && !(has(ASKS.clean) && !has(/dust|power|level/))) {
    const l = await buildPlan(box, settings || { maxLv: 50 }, 6), D = settings?.dust;
    if (l.length) out.push({ t: 'Worth powering up next', lead: `Best gains for the dust in the coming leagues${D != null ? `. You have ${n0(D)}` : ''}`, rows: l.map(g => kv(`${full(g.o.e.id === g.r.id.replace(/_shadow$/, '') ? g.r.id : specId(g.o.e))}, CP ${n0(g.o.e.cp)}`, `${g.o.steps ? `to ${name(g.r.id)}, ` : ''}${n0(g.o.cost.dust)} dust, ${g.o.cost.candy} candy${g.o.cost.xl ? `, ${g.o.cost.xl} XL` : ''}${g.cov && !g.cov.plain ? `. ${coverText(g.cov)}` : ''}`)), link: ['#box-plan', 'See the full list'], src: [] });
  }
  if (!ids.length && box.length && has(/\braids?\b|counter/)) { const R = (await load('raids.json').catch(() => [])).filter(r => r.id && /5|6|Mega|Elite/.test(r.tier)).slice(0, 5); if (R.length) out.push({ t: 'Raid teams from your box', lead: 'Your best six for each big boss this week', raids: R.map(r => r.id), rows: R.map(r => kv(r.name, raidParty(r.id, box, { specId, elite: isElite, n: 3, hold: holder(ev) }).map(x => full(x.id)).join(', '))), src: [] }); }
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
  l.push('MAX BATTLES (Dynamax and Gigantamax)'); N.max.rules.forEach(x => l.push('- ' + x)); l.push('GYMS'); N.gym.rules.forEach(x => l.push('- ' + x));
  l.push('TRADING'); N.trade.rules.forEach(x => l.push('- ' + x)); l.push('- Stardust discount by friendship: ' + G.friends.map(f => `${f.n} ${Math.round(f.off * 100)}%`).join(', ') + '.'); l.push('- Shadow Pokémon and most Mythicals can’t be traded. The pokemon lookup says yes or no for each one.');
  return l.join('\n');
}

/* ---------- read-only lookups the AI can call ---------- */
export const TOOLS = [
  { name: 'pokemon', description: 'Everything the app knows about one Pokémon: types, stats, every move, league ranks and best moves, best IVs, evolution, fusion and form changes, Adventure Effects, whether it can be traded, and the copies this trainer owns. Use it before saying anything about a specific Pokémon.', input_schema: { type: 'object', properties: { name: { type: 'string', description: 'Name in English, with form words if they matter, such as "Shadow Mewtwo", "Alolan Ninetales" or "Mega Charizard Y"' } }, required: ['name'] } },
  { name: 'my_box', description: 'Search the Pokémon this trainer owns. Leave name out to sort the whole box.', input_schema: { type: 'object', properties: { name: { type: 'string' }, sort: { type: 'string', enum: ['cp', 'iv', 'great', 'ultra', 'master', 'gym'], description: 'great, ultra and master sort by how useful each one is in that league, gym by how well it defends a Gym' }, only: { type: 'string', enum: ['dynamax', 'gigantamax', 'max_battles', 'shadow', 'purified', 'lucky', 'best_buddy', 'perfect', 'ready', 'build', 'transfer'] }, limit: { type: 'integer', description: 'Up to 30. Default 12.' } } } },
  { name: 'battle_league', description: 'GO Battle League: what is live now, what comes next, and for one format the top-ranked Pokémon plus the best teams this trainer can field.', input_schema: { type: 'object', properties: { unusual: { type: 'boolean', description: 'true adds strong teams built without the usual picks, for a trainer who wants something unique' }, format: { type: 'string', description: 'A format id from an earlier call, or great, ultra or master. Leave out for whatever is live.' } } } },
  { name: 'power_up_next', description: 'The best places to spend Stardust now: Pokémon this trainer owns that gain the most in the coming Battle League rotations for what they cost, best first, with exact Stardust, Candy and XL Candy.', input_schema: { type: 'object', properties: {} } },
  { name: 'clean_up', description: 'What this trainer can transfer to free storage: how many, why, and examples. The app shows in-game search strings for them under your answer by itself.', input_schema: { type: 'object', properties: {} } },
  { name: 'raids', description: 'Raid bosses that are up now. Also the best six from this trainer’s own box for each big boss, or for one boss if you name it, with attacks to change first.', input_schema: { type: 'object', properties: { boss: { type: 'string' } } } },
  { name: 'max_battle', description: 'Max Battles at Power Spots: the bosses coming up, and the best three from this trainer’s own Dynamax and Gigantamax Pokémon against one boss, with what to change or level up first. Normal Pokémon can’t enter these, so never use the raids lookup for them.', input_schema: { type: 'object', properties: { boss: { type: 'string', description: 'The boss, without the word Dynamax or Gigantamax. Leave out for what is coming up.' } } } },
  { name: 'whats_on', description: 'What is happening in the game: events with bonuses, featured Pokémon and codes; what hatches from eggs now; field research tasks and rewards; Team GO Rocket line-ups; or recent move changes and releases.', input_schema: { type: 'object', properties: { topic: { type: 'string', enum: ['events', 'eggs', 'research', 'rocket', 'changes'] } }, required: ['topic'] } }
];
const same = s => norm(s).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').sort().join(' ');
const one = n => { const w = same(n), hit = [...DB.sp.values()].find(p => !p.dup && (same(p.speciesName) === w || same(name(p.speciesId)) === w)); if (hit) return hit.speciesId; const s = spot(n, 1)[0]; if (s) return s; return find(n, 1, { mega: true })[0]; };
/* Most questions name what they need. Fetching it first saves a paid round trip. */
export async function preload(q, ctx) {
  const t = norm(q), has = r => r.test(t), ids = spot(q, 2), want = [], out = [];
  const it = ids.length ? meant(q, ids[0], ctx.box, ctx.here) : null; if (it) out.push({ tool: 'my_box', input: { name: full(specId(it)), cp: it.cp }, ids: [specId(it)], more: {}, out: JSON.stringify({ the_one_they_mean: entry(it, ctx.ev) }) });
  const big = !it && has(MAXQ), raid = !it && !big && has(/raid|counter|beat|solo|duo/); if (big) want.push(['max_battle', ids.length ? { boss: full(ids[0]) } : {}]); if (!ids.length && has(/\bgyms?\b|defend/)) want.push(['my_box', { sort: 'gym', limit: 12 }]); for (const id of ids) if (!big) want.push(raid ? ['raids', { boss: full(id) }] : ['pokemon', { name: full(id) }]);
  if (raid && !ids.length) want.push(['raids', {}]);
  if (has(/\begg|hatch/)) want.push(['whats_on', { topic: 'eggs' }]); if (has(/research|\btask/)) want.push(['whats_on', { topic: 'research' }]); if (has(/rocket|grunt|giovanni|sierra|cliff|arlo/)) want.push(['whats_on', { topic: 'rocket' }]);
  if (has(/event|community day|spotlight|raid hour|what.?s on|happening|this week|weekend|today|tonight|tomorrow/)) want.push(['whats_on', { topic: 'events' }]);
  if (has(ASKS.team) || has(/league|\bgbl\b|\bcup\b/)) want.push(['battle_league', { ...(has(/great/) ? { format: 'great' } : has(/ultra/) ? { format: 'ultra' } : has(/master/) ? { format: 'master' } : {}), ...(has(ASKS.odd) ? { unusual: true } : {}) }]);
  if (!ids.length && has(ASKS.clean)) want.push(['clean_up', {}]); if (!ids.length && (has(ASKS.dust) || has(/candy/) || has(ASKS.ideas))) want.push(['power_up_next', {}]);
  for (const [tool, input] of want.slice(0, 4)) { const { _ids, _teams, _copy, _raids, ...r } = await lookup(tool, input, ctx).catch(() => ({ error: 1 })); if (!r.error) out.push({ tool, input, ids: _ids || [], more: { _teams, _copy, _raids }, out: JSON.stringify(r) }); }
  return out;
}
export async function lookup(tool, a, { box, ev, settings, teams, odd, starred = [] }) {
  await loadGuide(); a = a && typeof a === 'object' ? a : {};
  if (tool === 'pokemon') {
    const id = one(String(a.name || '')); if (!id) return { error: `No Pokémon called "${String(a.name).slice(0, 60)}" in the app’s data.` }; const p = sp(id), mv = m => { const x = DB.mv.get(m); return x ? `${x.name} (${x.type}${isElite(id, m) ? ', needs an Elite TM or an event' : ''})` : m; };
    return { pokemon: full(id), dex: p.dex, types: p.types, released: !!p.released, can_be_traded: tradable(id), attack_defense_hp: [p.baseStats.atk, p.baseStats.def, p.baseStats.hp], buddy_km: p.buddyDistance, second_charged_move_dust: p.thirdMoveCost || null, fast_moves: p.fastMoves.map(mv), charged_moves: [...p.chargedMoves, ...(p.extraChargedMoves || [])].map(mv), weak_to: TYPES.filter(x => eff(x, p.types) > 1), leagues: await leagueLines(id), best_ivs: LEAGUES.filter(l => l.cp >= 1500).map(l => { const t = topIvs(p.baseStats, l.cp, 1, settings.maxLv)[0]; return `${l.name}: ${t.iv.join('/')} at level ${t.level}`; }), evolves_into: line(plain(id)).slice(1).map(x => { const c = evoCost(plain(id), x.path); return { to: name(x.id), candy: c.known ? c.candy : 'unknown', needs: c.notes }; }), shadow_exists: DB.sp.has(plain(id) + '_shadow'), megas: (DB.megas.get(plain(id)) || []).map(x => ({ form: name(x), released: !!sp(x).released })), fusion: fuseFor(id).map(f => ({ from: name(f.from), with: name(f.with), makes: full(f.to), move_needed_first: f.need ? mvName(f.need) : 'none', gains: mvName(f.got) })), adventure_effects: fxFor(id).map(x => ({ on: full(x.ids[0]), move: mvName(x.move), effect: N.effects[x.move], how: x.how, cost: fxCost(x) })), owned_by_trainer: mineOf(id, box).slice(0, 10).map(e => entry(e, ev)), owned_count: mineOf(id, box).length, ...(jarOf(id) ? { candy_they_have: jarOf(id).c, xl_candy_they_have: jarOf(id).x } : {}), _ids: [id] };
  }
  if (tool === 'my_box') {
    let l = box.slice(); const id = a.name && one(String(a.name)); if (a.name) l = id ? mineOf(id, box) : []; const V = { ready: 'ready', build: 'build', transfer: 'move' };
    if (a.only) l = l.filter(e => a.only === 'dynamax' ? maxOf(e) === 1 || maxOf(e) === 3 : a.only === 'gigantamax' ? maxOf(e) === 2 || maxOf(e) === 3 : a.only === 'max_battles' ? canMax(e) : a.only === 'shadow' ? e.sh === 1 : a.only === 'purified' ? e.sh === 2 : a.only === 'lucky' ? e.lk : a.only === 'best_buddy' ? e.bb : a.only === 'perfect' ? e.iv.every(x => x === 15) : ev?.res.get(e.u)?.v === V[a.only]);
    const cp = { great: 1500, ultra: 2500, master: 10000 }[a.sort], use = e => ev?.res.get(e.u)?.us?.filter(u => u.cp === cp && !u.over).sort((x, y) => y.meta - x.meta)[0], v = cp ? e => { const u = use(e); return u ? u.meta + u.pct / 100 : 0; } : a.sort === 'gym' ? e => gymRank(e.id) ? 1e4 - gymRank(e.id) + e.iv[1] / 100 : 0 : a.sort === 'iv' ? e => e.iv[0] + e.iv[1] + e.iv[2] : e => e.cp;
    if (a.sort || !a.name) l = l.map(e => [v(e), e]).sort((x, y) => y[0] - x[0]).map(x => x[1]); const k = Math.max(1, Math.min(30, a.limit | 0 || 12));
    return { matches: l.length, box_size: box.length, showing: l.slice(0, k).map(e => ({ ...entry(e, ev), ...(cp && use(e) ? { [`${a.sort}_league`]: `as ${full(use(e).sid)}, meta rank ${use(e).metaRank}, IV rank ${use(e).rank}` } : {}), ...(a.sort === 'gym' ? { as_gym_defender: gymRank(e.id) ? `#${gymRank(e.id)} for bulk, ${gymWord(gymRank(e.id))}` : 'can’t defend' } : {}) })), _ids: [...new Set(l.slice(0, 5).map(specId))] };
  }
  if (tool === 'battle_league') {
    const { cur, next } = rotationsNow(), capOf = { great: 1500, ultra: 2500, master: 10000 }[a.format], id = (capOf && ((cur || next[0])?.formats.find(f => DB.formats.get(f)?.cp === capOf) || `all-${capOf}`)) || (DB.formats.has(a.format) ? a.format : (cur || next[0])?.formats.find(f => DB.formats.has(f))) || 'all-1500', F = await format(id);
    const L = (teams?.(F) || F.teams).slice(0, 6), O = a.unusual ? (odd?.(F) || []).slice(0, 4) : [], show = t => { const o = box.length ? teamOwn(box, t.m.map(m => m.id), F.info, settings.maxLv) : null; return { team: t.m.map(m => full(m.id)), handles_common_opponents: t.s, ...(o ? { missing: t.m.filter((_, i) => o.m[i].st === 'none').map(m => full(m.id)), ready: o.ready, stardust_to_finish: o.dust } : {}) }; }, mine = starred.filter(t => t.f === id);
    return { live_now: cur ? { ends: cur.end, formats: cur.formats.map(f => ({ id: f, name: fname(f) })) } : null, coming: next.slice(0, 5).map(r => ({ starts: r.start, formats: r.formats.map(f => ({ id: f, name: fname(f) })) })), shown_format: { id, name: F.info.name, cp_cap: F.info.cp === 10000 ? 'none' : F.info.cp, rules: F.info.text || '' }, top_20: F.rank.slice(0, 20).map(r => `${r.r}. ${full(r.id)}: ${r.mv.map(mvName).join(', ')}`), teams_for_this_trainer: L.map(show), ...(a.unusual ? { unusual_teams: O.map(show) } : {}), ...(mine.length ? { teams_they_starred: mine.slice(0, 6).map(t => ({ team: t.m.map(m => full(m.id)), won: t.w || 0, lost: t.l || 0 })) } : {}), _ids: [], _teams: [...O, ...L, ...mine].map(t => ({ f: id, ids: t.m.map(m => m.id) })) };
  }
  if (tool === 'power_up_next') {
    if (!box.length) return { error: 'Their box in the app is empty.' }; const l = await buildPlan(box, settings, 10); let left = settings.dust;
    return { stardust_they_have: settings.dust ?? 'unknown, they can set it with the slider', best_first: l.map(g => { const fits = left == null ? undefined : g.o.cost.dust <= left; if (fits) left -= g.o.cost.dust; return { power_up: `${full(specId(g.o.e))} CP ${g.o.e.cp}, ${g.o.e.iv.join('/')}`, becomes: `${full(g.r.id)} CP ${g.o.rk.cp}`, attacks: g.r.mv.map(mvName).join(', '), ...(g.cov ? { candy_they_have: g.cov.have.c, xl_candy_they_have: g.cov.seenX ? g.cov.have.x : 'not scanned', ...(g.cov.plain ? {} : { candy_plan: coverText(g.cov), affordable: g.cov.ok }) } : { candy_they_have: 'not scanned' }), ...(g.o.steps ? { evolve_first: g.o.ev.notes.length ? g.o.ev.notes.join(', ') : true } : {}), for: g.fs.slice(0, 3), meta_rank: g.r.r, iv_rank: g.o.rk.rank, stardust: g.o.cost.dust, candy: g.o.cost.candy, xl_candy: g.o.cost.xl, ...(fits === undefined ? {} : { affordable: fits }) }; }), note: 'Battle League only. For raids, use the raids lookup. If candy_plan is there, say it: it tells them when to use Rare Candy or that they are short.', _ids: [...new Set(l.slice(0, 5).map(g => g.r.id))] };
  }
  if (tool === 'clean_up') {
    if (!box.length) return { error: 'Their box in the app is empty.' }; const c = cleanUp(box, ev, settings); const calls = box.filter(e => ev.res.get(e.u).v === 'look'), none = (c.list || []).filter(e => !ev.res.get(e.u).covers.length).length;
    return { fine_to_transfer: c.n, box_size: box.length, reasons: [`${c.n - none}: a copy they keep is at least as good for every league, cup and evolution`, `${none}: no league uses it or anything it evolves into`], their_call: calls.length, their_call_note: 'Probably spare, but with a reason to think twice. Listed separately in Clean up and not in the search.', examples: (c.list || []).slice(0, 8).map(e => `${full(specId(e))} CP ${e.cp}: ${ev.res.get(e.u).why}`), protected: 'The best copy for every league, the best copy for each league mark, Legendary, Mythical, Lucky, Best Buddy, perfect, the best shiny and best Shadow of each species and the best six raid attackers of each type are never on this list.', search_strings_shown_by_app: c.copy.length, more_in_clean_up_tool: c.more, better_traded: calls.filter(e => ev.res.get(e.u).swap).length, better_traded_note: 'Spare Legendaries and Ultra Beasts are never on the transfer list. They are worth a trade.', warning: 'A Pokémon that was never scanned into the app can also match a search, unless the whole storage list was read. They should look at each one before transferring.', _copy: c.copy, _ids: [] };
  }
  if (tool === 'raids') {
    const R = await load('raids.json').catch(() => []), id = a.boss && one(String(a.boss)), up = R.filter(r => r.id), big = up.filter(r => /5|6|Mega|Elite/.test(r.tier)), out = { up_now: R.map(r => `${r.name} (${r.tier}${r.shiny ? ', can be shiny' : ''}), perfect IV catch is CP ${r.cp?.max}, ${r.wb?.max} with weather boost`), _ids: id ? [id] : [] };
    const team = (b, n) => raidParty(b, box, { specId, elite: isElite, n, hold: holder(ev) }).map(x => ({ pokemon: `${full(x.id)} CP ${x.e.cp}`, use: `${mvName(x.f)} and ${mvName(x.c)}`, ...(x.change.length ? { change_first: x.change.map(mvName), damage_gain: x.gain + '%' } : x.known ? { attacks: 'already right' } : { attacks: 'not scanned' }), ...(x.mega ? { mega_evolve: true } : {}), ...(x.held ? { KEEP_AS_IS: `finished for ${x.held}, so don't power it up or change its attacks` } : {}) }));
    if (a.boss && !id) out.error = 'No Pokémon by that name in the app’s data.';
    if (id) Object.assign(out, { boss: full(id), weak_to: TYPES.filter(x => eff(x, sp(id).types) > 1), their_raid_team: box.length ? team(id, 6) : 'Their box is empty.', best_overall_level_40: counters(id, 6).map(x => `${full(x.id)} with ${mvName(x.f)} and ${mvName(x.c)}`), _raids: box.length ? [id] : [] });
    else if (box.length) { out.their_raid_team_for = big.slice(0, 5).map(r => ({ boss: r.name, weak_to: TYPES.filter(x => eff(x, sp(r.id).types) > 1), team: team(r.id, 6) })); out._raids = big.slice(0, 5).map(r => r.id); } return out;
  }
  if (tool === 'max_battle') {
    const id = a.boss && one(String(a.boss).replace(/\b(dynamax|gigantamax|g-?max|d-?max)\b/gi, '').trim()), up = maxBosses(await load('events.json').catch(() => [])).map(b => ({ when: b.when, boss: `${KIND[b.kind]} ${full(b.id)}` })), mine = box.filter(canMax), say = x => ({ pokemon: `${x.k < 3 ? KIND[x.k] + ' ' : ''}${full(x.id)} CP ${x.e.cp}`, part: x.role === 'tank' ? 'tank' : 'attacker', ...(x.role === 'atk' ? { max_attack: `${x.move.name}${x.lvl ? `, level ${x.lvl} of 3` : ', level unknown'}` } : { hits_it_survives: Math.round(x.hits * 10) / 10 }), ...(x.change ? { change_first: mvName(x.change) } : {}), ...(x.role === 'tank' && x.faster ? { better_fast_attack: mvName(x.faster) } : {}) });
    if (a.boss && !id) return { error: 'No Pokémon by that name in the app’s data.' }; const l = id ? maxParty(id, box) : [];
    return { coming_up: up, they_own: mine.length, ...(id ? { boss: full(id), weak_to: TYPES.filter(x => eff(x, sp(id).types) > 1), their_team: l.length ? l.map(say) : 'They own no Pokémon that can enter.', other_attackers: (l.spare || []).map(say) } : { their_max_pokemon: mine.slice(0, 20).map(e => { const r = ev?.res.get(e.u)?.max; return `${r?.kind < 3 ? KIND[r.kind] + ' ' : ''}${full(specId(e))} CP ${e.cp}${r?.lead ? `: ${r.lead.role === 'tank' ? 'tank' : r.lead.type + ' attacker'}` : ''}${r?.todo.length ? `, next: ${r.todo.join(', then ')}` : ''}`; }) }), _ids: id ? [id] : [] };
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
