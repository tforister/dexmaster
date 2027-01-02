// The tag audit: who wears a tag that doesn't fit, who lacks one, and who in the sorting pile beats what's already there.
// Three parts. checks: searches the game answers by itself, exact and without any recording. audit: what only the app can tell, Pokémon by Pokémon.
// upgrades: the pile tagged “Sort later” against everyone else. Nothing here changes anything.
import { DB, sp, name, bare, candyKey, mvName, coName } from './db.js';
import { beats, cut, nickname } from './calc.js';
import { line, role, mayGo, plainTag, clashes, ivSum } from './boxlogic.js';
import { shinyOf } from './keep.js';
import { canMax, maxTag } from './max.js';
import { gymTag } from './gym.js';
import { could, WORTH } from './plan.js';
import { SYSTEM } from './account.js';

/* ---------- what each tag means ---------- */
const KINDS = [['perfect', /^(4 ?\*|100 ?%?|hundos?|perfect)$/i], ['buddy', /^best ?budd(y|ies)$/i], ['future', /^future.*bud/i], ['maxed', /^max(ed)?( out)?$/i], ['maxmega', /^max ?mega$/i], ['mega', /^mega ?evolve$/i], ['work', /^work ?on$/i], ['year', /^20(1[6-9]|[2-9]\d)$/], ['trade', /^remote trade$/i], ['battle', /^(battle|pvp|gbl)$/i]];
export const kindOf = n => { const t = String(n).trim(), r = role(t); if (r) return { 96: 'iv96', 98: 'iv98', xxl: 'big' }[r] || r; return KINDS.find(([, rx]) => rx.test(t))?.[0] || (maxTag(t) ? 'max' : gymTag(t) ? 'gym' : SYSTEM.test(t) ? 'favorite' : null); };
const SUM = { perfect: 45, iv98: 44, iv96: 43 }, PCT = { 45: '100%', 44: '98%', 43: '96%' };

/* ---------- checks in the game ---------- */
/* The game finds a tag by how its name starts, so a name that another one starts with too can't be asked for. One with “&” in it is asked for up to there. */
export function askFor(n, tags) { if (SYSTEM.test(n)) return /^fav/i.test(n) ? 'favorite' : null; /* the game's own two: one has a word, the other can't be searched for */ const s = n.split(/[&,|;:]/)[0].trim(); if (!s || (!plainTag(s) && !/^\d\*$/.test(s))) return null; return tags.some(t => t.n !== n && t.n.trim().toLowerCase().startsWith(s.toLowerCase())) ? null : '#' + s; }
/* The game's own word for it, and what it means when someone with the tag doesn't fit. */
const WORD = { shiny: ['shiny', 'not shiny'], shadow: ['shadow', 'not a Shadow, or purified since'], costume: ['costume', 'no costume or event form'], background: ['background', 'no special background'], big: ['xxl', 'not XXL'], buddy: ['buddy5', 'not a Best Buddy'] };
/* Most Megas stop at level 3. Only those with an extra attack (“Outrage+”) have a fourth one, since February 2026, so a Garchomp is done at 3 and a Mewtwo at 4. */
export const fourth = () => [...new Set([...DB.megas].filter(([, l]) => l.some(m => sp(m)?.chargedMoves?.concat(sp(m).extraChargedMoves || []).some(x => /_PLUS$/.test(x)))).map(([id]) => sp(id).dex))].sort((a, b) => a - b);
const TIGHT = { perfect: ['0-3attack,0-3defense,0-3hp'], iv98: ['0-3attack,0-3defense,0-2hp', '0-3attack,0-2defense,0-3hp', '0-2attack,0-3defense,0-3hp'], iv96: ['0-3attack,0-2defense,0-2hp', '0-2attack,0-3defense,0-2hp', '0-2attack,0-2defense,0-3hp'] }; // one appraisal step covers 11 to 14, so these two only catch the ones that are wrong for certain
export function checks(tags) {
  const taken = new Set(clashes(tags).map(t => t.n)), out = []; for (const t of tags) {
    const k = kindOf(t.n), a = askFor(t.n, tags); if (!k || !a || taken.has(t.n)) continue; const not = '!' + a, w = k === 'year' ? ['year' + t.n.trim(), `not caught in ${t.n.trim()}`] : WORD[k];
    if (w) out.push({ t: t.n, k, bad: { s: `${a}&!${w[0]}`, d: w[1] }, miss: { s: `${w[0]}&${not}` }, pair: [a, '!' + w[0]] });
    else if (k === 'maxmega') { const F = fourth(); out.push({ t: t.n, k, bad: { s: `${a}&!mega3&!mega4`, d: 'Mega level below 3' }, miss: { s: `mega3,mega4${F.map(d => `&mega4,!${d}`).join('')}&${not}` }, more: F.length ? { s: `${a}&!mega4&${F.join(',')}`, d: 'These can reach level 4 now' } : null, pair: [a, '!mega3', '!mega4'] }); }
    else if (TIGHT[k]) out.push({ t: t.n, k, bad: { s: [a, ...TIGHT[k]].join('&'), d: k === 'perfect' ? 'not perfect' : `certainly not ${PCT[SUM[k]]}` }, miss: k === 'perfect' ? { s: `4attack&4defense&4hp&${not}` } : null });
    else if (k === 'max') out.push({ t: t.n, k, bad: { s: `${a}&!dynamax&!gigantamax&!888&!889&!890`, d: 'not Dynamax or Gigantamax' }, miss: { s: `dynamax,gigantamax&${not}` } });
    else if (k === 'future') out.push({ t: t.n, k, bad: { s: `${a}&buddy5`, d: 'your Best Buddy already' }, miss: null, pair: [a, 'buddy5'] });
  } return out;
}
/* A 96 can't be a 98 too. Whoever has both tags shows up here. The app itself can't say: to it, two look-alikes with one tag each look the same as one with both. */
export function paired(tags) { const l = tags.filter(t => [43, 44].includes(ivSum(t.n))).map(t => [t.n, askFor(t.n, tags)]), a = l.find(([n, q]) => q && ivSum(n) === 43), b = l.find(([n, q]) => q && ivSum(n) === 44); return a && b ? { t: `${a[0]} and ${b[0]}`, why: [[`${a[0]} and ${b[0]}`, 'both on the same Pokémon']], s: `${a[1]}&${b[1]}` } : null; }
/* Everyone with a tag that doesn't fit, in as few searches as possible. “Tagged A but not a, or tagged B but not b” has to be written as a list of conditions: one for
   every way to pick one term from each. That doubles with each tag, so four go into one search. why: what each tag in it is checked for. */
export function strays(list, each = 4) { const P = list.filter(c => c.pair), out = []; for (let i = 0; i < P.length; i += each) { const g = P.slice(i, i + each); out.push({ t: g.map(c => c.t), why: g.map(c => [c.t, c.bad.d]), s: g.reduce((l, c) => l.flatMap(x => c.pair.map(t => [...x, t])), [[]]).map(x => x.join(',')).join('&') }); } return out; }

/* ---------- Pokémon by Pokémon ---------- */
const n0 = n => Math.round(n).toLocaleString('en-US'), same = (a, b) => a.toLowerCase() === b.toLowerCase(), who = e => `CP ${n0(e.cp)} ${e.sh === 1 ? 'Shadow ' : ''}${name(e.id)}`, first = t => t.split(/(?<=[.!?]) /)[0];
const tribe = e => candyKey(e.id) + (/_(alolan|galarian|hisuian|paldean)/.exec(e.id)?.[0] || '') + (e.sh === 1 ? '*' : '') + (shinyOf(e) ? 's' : ''), rel = e => e.kg && DB.size?.[e.id] ? e.kg / DB.size[e.id][0] : 0;
/* Every IV sum somebody with this number and CP can have, whatever form it is, also while it's Mega Evolved. The app can take one form for another, and a CP that
   makes no sense for a tag is the first sign of that: the trainer's 96% Galarian Corsola in its event look was read as a normal one, which can't be a 96 at that CP. */
const memo = new Map(); function sumsOf(x) { const k = sp(x.id).dex + '|' + x.cp; if (memo.has(k)) return memo.get(k); if (memo.size > 5000) memo.clear(); const S = new Set(), own = DB.byDex.get(sp(x.id).dex) || [x.id]; for (const id of new Set([x.id, ...own, ...own.flatMap(i => DB.megas.get(i) || [])])) for (const v of could({ id, cp: x.cp }).i) S.add((v >> 8) + (v >> 4 & 15) + (v & 15)); memo.set(k, S); return S; }
export const keyFor = x => x.u || `${x.id}|${x.cp}`;
/* look: a Map from an entry to what the list shows of it, only: the ones that are only in the list, builds: who to power up next, as entries' u → why.
   Gives [{ x, tg, add: [{ t, k, why }], cut: […], nick, free }]. free: no tag at all, so that's a new catch and not part of the audit of his tags. Only what the numbers or the picture prove. What the app can't see, such as XXL, is left to checks. */
export function audit({ box, look = new Map(), only = [], settings, ev, builds = new Map() }) {
  const tags = settings.tags || [], T = {}, years = {}; for (const t of tags) { const k = kindOf(t.n); if (k === 'year') years[t.n.trim()] = t.n; else if (k && !T[k]) T[k] = t.n; } const ok = settings.tagOk || {}, out = [], has = (x, n) => !!n && (x.tg || []).some(t => same(t, n));
  const like = new Set(settings.play?.length ? settings.play : [1500]), mx = box.filter(e => has(e, T.maxed) && e.lv), full = mx.length > 3 && mx.filter(e => e.lv >= 50).length >= mx.length * .7; // “Maxed” is the trainer's own word, so it only counts as level 50 if that's how it's used
  const best = new Map(); for (const k of ['iv96', 'iv98', 'big']) for (const e of box) if (has(e, T[k])) { const q = tribe(e) + k, l = best.get(q) || best.set(q, []).get(q); l.push(e); } for (const l of best.values()) l.sort((a, b) => rel(b) - rel(a));
  /* One of each costume per family, so one of them gets the tag: nobody if one has it already, else the one known to be the largest, or the strongest. */
  const dress = (x, o) => (x.co || o?.co || '').replace(/\.g2$/, ''), worn = new Map(); for (const [x, o] of [...box.map(e => [e, look.get(e)]), ...only.map(o => [o, o])]) { const co = dress(x, o); if (co) { const q = tribe({ ...x, sh: x.sh || o?.sh || 0, sy: x.sy || o?.sy }) + co; (worn.get(q) || worn.set(q, []).get(q)).push(x); } } const pick1 = new Set(); for (const l of worn.values()) if (!l.some(x => has(x, T.costume) || (x.tm || []).some(t => same(t, T.costume || '')))) pick1.add(l.slice().sort((a, b) => !!(b.tg || []).length - !!(a.tg || []).length || rel(b) - rel(a) || (b.cp || 0) - (a.cp || 0))[0]);
  const todo = (x, e, o) => {
    const add = [], cut1 = [], tg = x.tg || [], plus = (k, why, n = T[k]) => { if (n && !has(x, n) && !(x.tm || []).some(t => same(t, n))) add.push({ t: n, k, why }); }, minus = (k, why, n = T[k]) => { if (has(x, n) && !cut1.some(c => same(c.t, n))) cut1.push({ t: n, k, why }); }, r = e && ev.res.get(e.u), iv = x.iv, s = iv && iv[0] + iv[1] + iv[2], clear = o && o.id && o.cp && !o.hazy;
    /* IVs */
    const on = Object.keys(SUM).filter(k => has(x, T[k])), S = on.length && x.cp && x.id ? sumsOf(x) : null, two = S && on.filter(k => S.has(SUM[k])).length > 1; // two of these tags that both fit: most likely two look-alikes counted as one, so that's for the game to answer (paired)
    if (iv) { if (!two) for (const k in SUM) if (SUM[k] !== s) minus(k, `It’s ${iv.join('/')}, which is ${Math.round(s / 45 * 100)}%`); const k = Object.keys(SUM).find(k => SUM[k] === s); if (k === 'perfect') plus(k, 'Perfect: 15/15/15'); else if (k && e && !best.get(tribe(e) + k)?.length) plus(k, `${iv.join('/')}, and no other one in its family has this tag`); }
    else if (clear && S?.size) for (const k of on) if (!S.has(SUM[k])) minus(k, `No ${PCT[SUM[k]]} ${bare(x.id)} can have CP ${n0(x.cp)}, in any form`);
    /* looks, from the list or the scan */
    const sy = !!(o?.sy || e?.sy), sh = o && clear ? o.sh || 0 : e?.sh || 0; if (sy) plus('shiny', 'It’s shiny'); else if (clear) minus('shiny', 'It isn’t shiny in your list'); if (sh === 1) plus('shadow', 'It’s a Shadow'); else if (clear || e?.kg) minus('shadow', sh === 2 ? 'It’s purified now' : 'It isn’t a Shadow'); if (o?.mx || (e && canMax({ ...e, tg: [] }))) plus('max', o?.mx === 2 || e?.mx === 2 ? 'It’s a Gigantamax one' : 'It’s ready for Max Battles'); else if (clear && !canMax({ ...x, tg: [], mx: 0 })) minus('max', 'It has no Dynamax or Gigantamax badge in your list'); if (pick1.has(x)) plus('costume', `${/^f?COPY/.test(dress(x, o)) ? 'A clone' : 'Event look'}: ${coName(dress(x, o))}. You keep one of each${worn.size && [...worn.values()].find(l => l.includes(x)).length > 1 ? `, and none of your ${[...worn.values()].find(l => l.includes(x)).length} has the tag` : ''}`); if (o?.bg || e?.bg) plus('background', 'It has a special background'); if (o?.bb || e?.bb) { plus('buddy', 'It’s your Best Buddy'); minus('future', 'It’s your Best Buddy already'); }
    if (e) {
      const lead = r?.lead, real = lead?.job?.tier > 0 && ['ready', 'build'].includes(r.v), busy = real || r?.raid || r?.raidReady;
      for (const k of ['iv96', 'iv98', 'big']) { const l = best.get(tribe(e) + k); if (has(e, T[k]) && r?.v === 'look' && l?.length > 1 && l[0] !== e && rel(e) && rel(l[0]) > rel(e)) minus(k, `Your ${who(l[0])} is the larger one, so this one could go`); }
      /* battles */
      if (!has(e, T.battle)) { if (e.lb || e.lq) plus('battle', 'It has a league mark in its name'); else if (real && !lead.mega && !lead.path.length && like.has(lead.cp) && beats(lead.rank) >= 85) plus('battle', `${r.v === 'ready' ? 'Ready' : 'Worth building'} for ${r.job?.where || lead.where}`); }
      else if (r?.old) minus('battle', first(r.why.replace(/^You marked it for .*?\. |^You tagged it .*?\. /, ''))); else if (!e.lb && !e.lq && !busy && !(lead?.job?.tier > 0) && !r?.mine?.some(u => u.can && u.job.tier > 0)) minus('battle', 'No league, cup or raid needs it');
      if (builds.has(e.u)) plus('work', builds.get(e.u)); else if (has(e, T.work) && (e.lv >= 50 || (r?.v === 'ready' && !r.maxTwin))) minus('work', e.lv >= 50 ? `It’s at level ${e.lv}, as far as it goes` : `It’s ready for ${r.job?.where || 'raids'}, so there’s nothing left to power up`);
      if (full) { if (e.lv >= 50) plus('maxed', `It’s at level ${e.lv}`); else minus('maxed', `It’s at level ${e.lv}`); }
      const mv = (e.mv || []).filter(Boolean); if (sh !== 1) minus('tm', 'It isn’t a Shadow'); else if (mv.length > 1 && !mv.includes('FRUSTRATION')) minus('tm', `Frustration is gone: it knows ${mv.slice(1).map(mvName).join(' and ')}`); else if (mv.includes('FRUSTRATION') && busy) plus('tm', 'A good Shadow that still knows Frustration');
      const y = years[(e.cd || '').slice(0, 4)]; if (y) plus('year', `Caught on ${e.cd}`, y);
      if (has(e, T.trade)) { const why = e.bb ? 'It’s your Best Buddy' : has(e, T.maxed) ? 'You’ve maxed it out' : has(e, T.maxmega) ? 'Its Mega level would be gone' : r?.v === 'ready' && (real || r.raidReady) ? `It’s ready for ${r.job?.where || (r.raid ? `${r.raid} raids` : 'raids')}, and the best you have` : null; if (why) minus('trade', why); }
    }
    if (has(x, T.mega) || has(x, T.maxmega)) { const none = !line(x.id).some(l => DB.megas.get(l.id)?.length); if (none) { minus('mega', `${name(x.id)} has no Mega`); minus('maxmega', `${name(x.id)} has no Mega`); } else if (has(x, T.maxmega)) minus('mega', `It has ${T.maxmega} too, so that’s done`); }
    const skip = ok[keyFor(x)] || [], A = add.filter(c => !skip.includes('+' + c.t)), C = cut1.filter(c => !skip.includes('-' + c.t)); if (!A.length && !C.length) return; const free = !tg.length && !(x.tm || []).length, u = e && r?.lead, nick = A.some(c => c.k === 'battle') && u && !e.lb && !u.mega ? nickname(bare(u.id), u.cp, beats(u.rank)) : null; out.push({ x, e: e || null, tg, add: A, cut: C, ...(free ? { free: 1 } : {}), ...(nick ? { nick } : {}) });
  };
  for (const e of box) todo(e, e, look.get(e) || null); for (const o of only) todo(o, null, o); return out.sort((a, b) => sp(a.x.id).dex - sp(b.x.id).dex || (b.x.cp || 0) - (a.x.cp || 0));
}
/* By change: { '+IV98': [rows], '-Battle': […] }, the biggest first. */
export function byChange(rows) { const m = new Map(); for (const r of rows) for (const [s, l] of [['-', r.cut], ['+', r.add]]) for (const c of l) (m.get(s + c.t) || m.set(s + c.t, []).get(s + c.t)).push(r); return [...m].sort((a, b) => b[1].length - a[1].length); }

/* ---------- the sorting pile ---------- */
/* pool: the entries still to be sorted. For each: does it beat everyone who isn't in the pile, at a job that counts? Only the best of the pile gets the job.
   Gives Map u → { kind: 'better' | 'first' | 'raid', u, by: { e, u } | null, pc, was }. pc and was are Poké Genie's percentages, as in the names. */
export function upgrades(pool, ev, { play = [1500] } = {}) {
  const P = new Set(pool.map(e => e.u)), out = new Map(), like = new Set(play?.length ? play : [1500]); for (const e of pool) {
    const r = ev.res.get(e.u); if (!r?.mine && !r?.raid) continue; let best = null;
    for (const u of r.mine || []) { if (!u.can || u.job.second || !(u.job.tier > 0)) continue; const l = ev.slots.get((shinyOf(e) ? 'shiny ' : '') + u.sid + '|' + u.cp) || ev.slots.get(u.sid + '|' + u.cp) || [], top = l.filter(x => P.has(x.e.u)).sort((a, b) => b.u.pct - a.u.pct)[0]; if (top && top.e !== e && top.u.pct > u.pct) continue; const by = l.filter(x => !P.has(x.e.u)).sort((a, b) => b.u.pct - a.u.pct)[0] || null, good = u.pct >= (u.cp === 10000 ? 95 : 94); if (!good || (by && u.pct < by.u.pct + WORTH)) continue; const q = beats(u.rank); if (!by && q < 80) continue; /* the first of its kind, but a weak one */ const v = u.job.v * (like.has(u.cp) ? 1.5 : 1) * (/^(all|mega|little)-/.test(u.job.best.id || 'all-') ? 1 : .6) * (.5 + q / 200); if (!best || v > best.v) best = { kind: by ? 'better' : 'first', u, by, v, pc: cut(beats(u.rank)), was: by ? cut(beats(by.u.rank)) : null }; }
    if (best) out.set(e.u, best); else if (r.raid && r.v !== 'move') out.set(e.u, { kind: 'raid', u: null, by: null, type: r.raid });
  } return out;
}
/* Which entries wait to be sorted: the ones in a tag such as “Sort later”. */
export const pile = (box, tags) => { const P = new Set(tags.filter(mayGo).map(t => t.n.toLowerCase())); return box.filter(e => (e.tg || []).some(t => P.has(t.toLowerCase()))); };
