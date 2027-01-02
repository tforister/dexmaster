// Keep or transfer. Every Pokémon is checked against every job it could do: each league and cup, as itself, as everything it
// evolves into and as a Mega, plus the league the trainer marked it for. Each job goes to the best copy, worked out for the
// whole family at once, so one Pokémon is never counted twice and one that's finished for a league is never borrowed for another.
// A Pokémon is only a transfer when, for every single job it could do, a copy you're keeping does that job at least as well.
// Anything short of that is “your call”, with the reason. proof() lists the evidence.
// Shinies and Shadows are collections of their own: they're only ever compared with each other, the best of each species stays,
// and one of them never makes a regular one spare.
// Dynamax and Gigantamax Pokémon are a fourth collection, judged for Max Battles in max.js. They can do a normal one's work but not
// the other way round, so neither side ever makes the other spare, and a Max one is never a transfer.
import { DB, sp, name, mvName, isElite, fname, candyKey, megaBase, stuck, coName, firstOf } from './db.js';
import { ivRank, leagueByCp, LEAGUES } from './calc.js';
import { line, later, uses, onDuty, role, protects, BATTLE } from './boxlogic.js';
import { raidSquad, raidTop, raidFit } from './raid.js';
import { isMax, canMax, maxOf, judgeMax, KIND } from './max.js';
import { gymRank, gymTag, gymWord, gymNote } from './gym.js';

const setKey = mv => mv[0] + '>' + mv.slice(1).filter(Boolean).sort().join('+'), OPEN = /^(all|mega|little)-/;
export const MARKS = { L: 500, G: 1500, U: 2500, M: 10000 };
const memo = new Map(); let memoFor = null;
/* The jobs one species (or its Shadow or Mega) can do. tier: 2 a real pick, 1 playable, 0 one of the best of its type,
   -1 rarely used, but someone could want it there one day. */
export function jobs(sid) {
  if (memoFor !== DB.uses) { memo.clear(); memoFor = DB.uses; } if (memo.has(sid)) return memo.get(sid); const D = DB.uses, out = []; memo.set(sid, out); if (!D) return out;
  const L = (D.uses[sid] || []).map(([k, r, v, mv]) => ({ ...D.formats[k], rank: r, score: v, mv: mv.map(i => D.moves[i]) })), caps = [...new Set(L.map(f => f.cp))];
  for (const cp of caps) {
    const l = L.filter(f => f.cp === cp), main = l.find(f => f.id.startsWith('all-')) || l.find(f => OPEN.test(f.id)) || l[0], g = new Map([[setKey(main.mv), { sid, cp, mv: main.mv, fm: [] }]]);
    for (const f of l) { const k = setKey(f.mv), cup = !OPEN.test(f.id), strong = f.score >= 84 && f.rank <= 40; if (g.has(k)) g.get(k).fm.push(f); else if (cup && strong) g.set(k, { sid, cp, mv: f.mv, fm: [f], second: main.mv }); else g.get(setKey(main.mv)).fm.push(f); }
    for (const j of g.values()) { j.fm.sort((a, b) => a.rank - b.rank); const t = f => cp === 10000 ? (f.score >= 80 ? 2 : f.score >= 72 ? 1 : 0) : OPEN.test(f.id) ? (f.rank <= 100 && f.score >= 83 ? 2 : f.rank <= 220 && f.score >= 81 ? 1 : 0) : (f.rank <= 30 && f.score >= 83 ? 2 : f.rank <= 70 && f.score >= 80 ? 1 : 0); const tier = Math.max(0, ...j.fm.map(t)); if (!tier) continue; const top = j.fm.filter(f => t(f) === tier); j.best = top.find(f => OPEN.test(f.id)) || top[0]; j.fm.sort((a, b) => (b === j.best) - (a === j.best)); /* name the league that's always on first */ j.tier = tier; j.v = tier * 100 + j.best.score - j.best.rank / 200 - (cp === 500 ? 40 : 0) - (j.second ? 5 : 0); out.push(j); }
    const m = out.find(j => j.cp === cp && !j.second); if (m) for (const j of out) if (j.cp === cp && j.second && m.tier >= j.tier) j.v = Math.min(j.v, m.v - 1); // the main set gets the better copy
  }
  for (const [cp, t, place, score, mv] of D.types[sid] || []) if (place <= 4 && !out.some(j => j.cp === cp)) out.push({ sid, cp, mv: mv.map(i => D.moves[i]), fm: [], tier: 0, type: t, place, best: { rank: null, score }, v: 60 + score / 5 - place - (cp === 500 ? 10 : 0) });
  for (const cp of [500, 1500, 2500, 10000]) { if (out.some(j => j.cp === cp)) continue; const j = rare(sid, cp); if (j) out.push(j); }
  return out;
}
/* Outside the usual picks, but close enough that the best copy shouldn't go without a look. */
const EDGE = { 500: 250, 1500: 500, 2500: 350, 10000: 160 };
function rare(sid, cp, any) {
  const o = DB.ranks[cp]?.[sid] || DB.ranks['m' + cp]?.[sid], l = (DB.uses?.uses[sid] || []).map(([k, r, v, mv]) => ({ ...DB.uses.formats[k], rank: r, score: v, mv: mv.map(i => DB.uses.moves[i]) })).filter(f => f.cp === cp).sort((a, b) => a.rank - b.rank), cup = l.find(f => !OPEN.test(f.id) && f.rank <= 150); if (!any && !(o && o[0] <= EDGE[cp]) && !cup) return null;
  const best = o && (any || o[0] <= EDGE[cp]) ? { rank: o[0], score: o[1] } : cup ? { rank: cup.rank, score: cup.score, id: cup.id } : { rank: null, score: 0 }; return { sid, cp, mv: l[0]?.mv || [], fm: cup && !(o && o[0] <= EDGE[cp]) ? [cup] : [], tier: -1, best, v: 12 + best.score / 10 };
}
const T = s => s[0].toUpperCase() + s.slice(1), ord = n => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th'), n0 = n => Math.round(n).toLocaleString('en-US');
const list = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`;
const called = e => `${e.sh === 1 ? 'Shadow ' : ''}${name(e.id)}`; // name() leaves Shadow out
const lgName = cp => `${leagueByCp(cp).name} League`;
export const jobPlace = j => j.fm.length ? fname(j.best.id) : j.cp === 500 ? 'Little Cup' : lgName(j.cp);
/* A Super Mega's extra attack, such as Outrage+. It comes with Mega Evolving and can't be taught. */
export const withMega = m => /_PLUS$/.test(m);
/* Which of the wanted attacks does it still lack? null when its attacks were never scanned. */
export const lacks = (e, mv) => { const has = (e.mv || []).filter(Boolean); return has.length < 2 || !mv.length ? null : mv.filter(Boolean).filter(m => !has.includes(m) && !withMega(m)); };
/* How to get an attack: some need an Elite TM, and only a purified Pokémon can know Return. */
export const mvHow = (e, id, m) => mvName(m) + (m === 'RETURN' && e.sh !== 2 ? ' (purified ones only)' : isElite(id, m) ? ' (Elite TM)' : '');
/* What the trainer marked it for: { cp, id }. The mark comes from Poké Genie, from its name in the game, or by hand. */
export function markOf(e) { const cp = MARKS[e.lb?.[0]]; if (!cp) return null; const l = line(e.id).map(x => x.id); if (e.lb[1] && later(e.id).some(x => x.id === e.lb[1])) return { cp, id: e.lb[1], later: true }; return { cp, id: l.includes(e.lb[1]) ? e.lb[1] : l.slice().sort((a, b) => (DB.ranks[cp]?.[a]?.[0] ?? 9e3) - (DB.ranks[cp]?.[b]?.[0] ?? 9e3))[0] }; }
export const markText = m => `${m.cp === 500 ? 'Little Cup' : lgName(m.cp)} as ${name(m.id)}${m.later ? ', which isn’t in the rankings yet' : ''}`;

/* Best way to share jobs (rows) among copies (columns): the total worth is as high as it can be. w[i][k] > 0 or it's not allowed. */
export function share(w, cols) {
  const n = w.length, m = cols + n, BIG = 1e6, a = w.map((r, i) => Array.from({ length: m }, (_, k) => k < cols ? (r[k] > 0 ? BIG - r[k] : BIG * 2) : k - cols === i ? BIG : BIG * 2)), u = Array(n + 1).fill(0), v = Array(m + 1).fill(0), p = Array(m + 1).fill(0), way = Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) { p[0] = i; let j0 = 0; const min = Array(m + 1).fill(Infinity), used = Array(m + 1).fill(false); do { used[j0] = true; const i0 = p[j0]; let d = Infinity, j1 = 0; for (let j = 1; j <= m; j++) if (!used[j]) { const c = a[i0 - 1][j - 1] - u[i0] - v[j]; if (c < min[j]) { min[j] = c; way[j] = j0; } if (min[j] < d) { d = min[j]; j1 = j; } } for (let j = 0; j <= m; j++) if (used[j]) { u[p[j]] += d; v[j] -= d; } else min[j] -= d; j0 = j1; } while (p[j0]); do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0); }
  const out = Array(n).fill(-1); for (let j = 1; j <= cols; j++) if (p[j] && w[p[j] - 1][j - 1] > 0) out[p[j] - 1] = j - 1; return out;
}

export const shinyOf = e => !!e.sy || (e.tg || []).some(t => role(t) === 'shiny');
export const ONES = t => ['xxl', '96', '98'].includes(role(t)); // tags for one of each
const SAME = .02, CLEAR = .6; // IV quality is a percentage of the best possible; under .02 is a tie, .6 is worth upgrading for
/* All at once, or in small steps so the screen never freezes (evalSoon in js/views/box.js). Same code, same answer. */
export function evaluate(...a) { const g = steps(...a); let r; do r = g.next(); while (!r.done); return r.value; }
export function* steps(whole, { maxLv = 50, protect = true, keepOnly = true, apart = true, shiny = true, tags = [], ones = true } = {}) {
  const box = whole.filter(e => !isMax(e));
  const res = new Map(), slots = new Map(), copies = {}, tagOf = n => tags.find(t => t.n.toLowerCase() === n.toLowerCase()), guard = new Set(tags.filter(protects).map(t => t.n.toLowerCase())), set = e => (e.sh === 1 ? 'Shadow' : '') + (shinyOf(e) ? 'Shiny' : ''), kind = e => e.id + (apart ? set(e) : e.sh === 1 ? '*' : ''); onDuty.clear();
  /* One 96 (15/15/13 or 15/14/14) and one 98 (15/15/14) of each family stay, so does one with each tag for a size or a number (xxl under any of its names), and one of each costume.
     Of several the largest: by weight, and between a Charmander and a Charizard by how heavy each is for its kind. Regional forms are families of their own here. */
  const star3 = e => { const s = e.iv[0] + e.iv[1] + e.iv[2]; return s === 43 ? 96 : s === 44 ? 98 : 0; }, tribe = e => candyKey(e.id) + (/_(alolan|galarian|hisuian|paldean)/.exec(e.id)?.[0] || '') + (apart ? set(e) : e.sh === 1 ? '*' : ''), rel = e => e.kg && DB.size?.[e.id] ? e.kg / DB.size[e.id][0] : 0, known = (a, b) => a.id === b.id ? a.kg && b.kg : rel(a) && rel(b), heavy = (a, b) => (a.id === b.id ? (b.kg || 0) - (a.kg || 0) : rel(b) - rel(a)) || b.lv - a.lv || (a.u < b.u ? -1 : 1), group = f => { const m = new Map(); for (const e of box) for (const k of f(e)) (m.get(k) || m.set(k, []).get(k)).push(e); for (const l of m.values()) l.sort(heavy); return m; }, more = (a, b) => a.id === b.id ? `${a.kg} kg against ${b.kg} kg` : `${Math.round(rel(a) * 100)}% of the usual weight for its kind, against ${Math.round(rel(b) * 100)}%`, coKey = e => `${tribe(e)}|${e.co.replace(/\.g2$/, '')}`;
  const special1 = e => sp(e.id).tags?.some(t => /^(legendary|mythical|ultrabeast)$/.test(t));
  const ivSets = ones ? group(e => star3(e) ? [`${tribe(e)}|${star3(e)}`] : []) : new Map(), tagSets = ones ? group(e => (e.tg || []).filter(t => ONES(t)).map(t => `${tribe(e)}|${role(t)}`)) : new Map(), coSets = ones ? group(e => e.co ? [coKey(e)] : []) : new Map(), lighter = (e, t) => { const l = tagSets.get(`${tribe(e)}|${role(t)}`); return l && l[0] !== e && known(l[0], e) ? l[0] : null; };
  for (const e of box) copies[kind(e)] = (copies[kind(e)] || 0) + 1; const unmarked = box.some(e => e.fav && !e.lb) && !box.some(e => e.lb);
  const kinds = apart ? [box.filter(e => e.sh !== 1), box.filter(e => e.sh === 1)] : [box], wide = new Map(kinds.flatMap(b => [...raidSquad(b, line, 12)])), six = new Map(kinds.flatMap(b => [...raidSquad(b, line, 6, true)])), squad = new Map([...six].map(([u, t]) => [u, t[0]])), stars = new Map(); for (const [t, l] of raidTop()) for (const id of l) stars.set(id, t);
  const prize = new Map(), good = e => e.iv[0] * 1.1 + e.iv[1] + e.iv[2] + e.lv / 60; if (apart) for (const e of box) { const c = set(e); if (!c) continue; const k = e.id + c, p = prize.get(k); if (!p || good(e) > good(p)) prize.set(k, e); }
  const fam = new Map(), main = new Map(); for (const e of box) { const k = candyKey(e.id) + (apart ? set(e) : ''); (fam.get(k) || fam.set(k, []).get(k)).push(e); }
  for (const G of [...fam.values()].sort((a, b) => shinyOf(a[0]) - shinyOf(b[0]))) { family([...G].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)); yield; } // by species, so the IV tables can be reused and then dropped
  /* Never clear out a whole species: if every copy came out spare, the best one stays. */
  if (keepOnly) { const left = new Map(); for (const e of box) { const k = kind(e), g = left.get(k) || left.set(k, []).get(k); g.push(e); } for (const g of left.values()) if (g.length > 1 && g.every(e => res.get(e.u).v === 'move')) { const e = g.reduce((a, b) => good(b) > good(a) ? b : a), x = res.get(e.u); Object.assign(x, { v: 'keep', why: `The best ${called(e)} you own. Nothing needs it for battles, but you’d have none left.` }); } }
  /* 4. the ones caught as Dynamax or Gigantamax, and the three that may join Max Battles as they are */
  const party = whole.filter(canMax); if (party.length) for (const [u, m] of judgeMax(party, { guard, shiny: shinyOf })) {
    const e = party.find(x => x.u === u); if (m.kind === 4) { const r = res.get(u); r.max = m; if (m.lead) r.why += ` It may also join Max Battles, where it’s your ${['', '', 'second-', 'third-'][m.lead.nth]}best ${m.lead.role === 'tank' ? 'tank' : `${T(m.lead.type)} attacker`}${m.todo.length ? `. Next there: ${m.todo.join(', then ')}` : ''}.`; continue; }
    const mk = markOf(e), us = uses(e, maxLv), held = m.v === 'ready' && m.kind === 1 && m.lead.f; let { v, why } = m; if (mk) why += ` You marked it for ${markText(mk)}.`; else { const g = us.filter(x => !x.over && !x.path.length && x.metaRank && x.metaRank <= 60 && x.pct >= 94 && e.lv >= Math.min(x.level, 50) - 1).sort((a, b) => a.metaRank - b.metaRank)[0]; if (g) why += ` Outside Max Battles it’s a normal ${name(e.id)}, #${g.metaRank} in ${lgName(g.cp)}.`; }
    onDuty.set(u, { cp: 0, sid: e.id, where: 'Max Battles', built: m.v === 'ready' }); // normal ones go first when a team needs this species
    res.set(u, { v, why, look: v === 'look', job: null, raid: null, atk: null, raidReady: false, lead: null, best: [], us, mark: mk || null, covers: [], mine: null, fin: held ? { where: 'Max Battles', mv: e.mv || [], cp: 0 } : null, max: m });
    /* A better copy for a league job may be a Max one. Say so, and leave the choice to the trainer. */
    for (const o of box) { const r = res.get(o.u), w = r.lead; if (!w || r.v === 'move' || candyKey(o.id) !== candyKey(e.id) || !(w.job?.tier > 0) || w.mega) continue; const x = us.find(x => x.sid === w.sid && x.cp === w.cp && !x.over); if (x && x.pct >= w.pct + CLEAR && !r.maxTwin) { r.maxTwin = u; r.why += ` Your ${KIND[maxOf(e)]} CP ${n0(e.cp)} ${name(e.id)} has better IVs for this and can go too, but it’s kept for Max Battles.`; } }
  }
  return { res, slots };

  function family(G) {
    /* 1. what could each of them do? */
    const wanted = new Map(), marks = new Map(); for (const e of G) { const m = markOf(e); if (!m) continue; const sid = e.sh === 1 && DB.sp.has(m.id + '_shadow') ? m.id + '_shadow' : m.id; marks.set(e.u, { ...m, sid }); const k = sid + '|' + m.cp; if (!wanted.has(k)) wanted.set(k, jobs(sid).find(j => j.cp === m.cp && !j.second) || rare(sid, m.cp, true)); }
    const want = new Set(wanted.values()), roles = new Map(), all = new Map(), US = new Map(), fin = new Map();
    for (const e of G) {
      const mine = [], mk = marks.get(e.u); all.set(e.u, mine); US.set(e.u, uses(e, maxLv));
      for (const { id, path } of stuck(e) ? line(e.id).slice(0, 1) : [...line(e.id), ...later(e.id).filter(x => wanted.has(x.id + '|1500') || wanted.has(x.id + '|2500') || wanted.has(x.id + '|10000') || wanted.has(x.id + '|500'))]) for (const sid of [e.sh === 1 && DB.sp.has(id + '_shadow') ? id + '_shadow' : id, ...(e.sh === 1 ? [] : (DB.megas.get(id) || []).filter(m => sp(m).released))]) {
        const js = jobs(sid), add = [...wanted].filter(([k, j]) => k.startsWith(sid + '|') && !js.includes(j)).map(x => x[1]);
        for (const j of [...js, ...add]) {
          const p = sp(sid), mega = p.mega; if (j.cp === 500 && (path.length || !sp(id).family?.evolutions || sp(id).family.parent) && !(mk?.cp === 500 && mk.sid === sid)) continue;
          const r = ivRank(p.baseStats, e.iv, j.cp, maxLv), u = { id: mega ? sid : id, sid, path, ...r, at: r.cp, cp: j.cp, L: leagueByCp(j.cp), over: !mega && r.level < e.lv, meta: Math.round(j.best.score), metaRank: j.best.rank, where: jobPlace(j), job: j, mega };
          u.built = !path.length && !mega && !u.over && e.lv >= Math.min(r.level, 50) - 1; u.set = !path.length && !u.over && e.lv >= Math.min(r.level, 50) - 1; mine.push(u); // set: nothing left to power up. A Mega can be set too, but it never ties the Pokémon to one league the way built does
        }
      }
      /* Finished for a capped league: more CP would ruin it there, so it isn't available for a bigger one. */
      const done = new Set(mine.filter(u => u.built && u.cp < 10000 && u.pct >= 88 && (u.job.tier > 0 || (mk?.cp === u.cp && mk.sid === u.sid))).map(u => u.cp)); if (done.size && e.lv >= 49) done.add(10000); fin.set(e.u, done);
      for (const u of mine) { u.can = !u.over && (!done.size || done.has(u.cp)); if (u.can) roles.set(u.job, true); }
    }
    /* The best base for an evolution that isn't out yet, in case it's good when it arrives. */
    const soon = new Map(); for (const x of new Map(G.flatMap(e => later(e.id)).map(x => [x.id, x])).values()) for (const cp of [1500, 2500]) { const b = G.filter(e => later(e.id).some(y => y.id === x.id)).map(e => ({ e, r: ivRank(sp(x.id).baseStats, e.iv, cp, maxLv) })).filter(y => y.r.level >= y.e.lv).sort((a, b) => b.r.pct - a.r.pct)[0]; if (b && !soon.has(b.e.u)) soon.set(b.e.u, { id: x.id, cp }); }
    /* 2. share the jobs out, best fit first for the family as a whole */
    const R = [...roles.keys()], fit = (e, u) => { if (!u?.can) return 0; const j = u.job, mk = marks.get(e.u), miss = u.path.length || u.mega ? null : lacks(e, j.mv), hard = miss?.some(m => isElite(u.id, m)) || (j.mv.includes('RETURN') && e.sh !== 2); if (j.tier < 0 && !want.has(j) && u.pct < 85) return 0;
      /* A job the trainer asked for is filled first, then the strongest picks. The more a job matters, the more its IVs count. */
      const w = want.has(j) ? 3 : j.tier === 2 ? 2 : j.tier === 1 ? 1.2 : j.tier === 0 ? .8 : .5, own = mk?.cp === u.cp && mk.sid === u.sid; return Math.max(.01, (want.has(j) ? 300 + j.v / 10 : j.v) + w * ((u.pct - 90) * (u.cp === 10000 ? .8 : 1) + (u.built ? 2.5 : 0) + (own ? .5 : 0) + (miss && !miss.length ? 1 : 0) - (hard ? 1.5 : 0) - (u.path.length ? .15 : 0))); };
    const at = G.map(e => new Map(all.get(e.u).map(u => [u.job, u]))), got = share(R.map(j => G.map((e, k) => fit(e, at[k].get(j)))), G.length), holder = new Map(), kept = new Map(), extra = new Map();
    R.forEach((j, i) => { if (got[i] >= 0) { const e = G[got[i]], u = at[got[i]].get(j); holder.set(j, { e, u }); kept.set(e.u, u); if (!shinyOf(e)) main.set(j, { e, u }); } });
    for (const j of R) { const h = holder.get(j), s = G.map((e, k) => ({ e, u: at[k].get(j) })).filter(x => x.u?.can).sort((a, b) => (b.e === h?.e) - (a.e === h?.e) || b.u.pct - a.u.pct); slots.set((apart && shinyOf(G[0]) ? 'shiny ' : '') + j.sid + '|' + j.cp + (j.second ? '|' + setKey(j.mv) : ''), s); }
    for (const [u0, u] of kept) if (!(apart && shinyOf(G[0]) && main.has(u.job)) && u.job.tier > 0 || want.has(u.job)) onDuty.set(u0, { cp: u.cp, sid: u.sid, where: u.where, built: u.built });
    /* Second round, for those without a real job: the best of the rest for the rarely used ones, and one upgrade for each
       finished copy that has clearly worse IVs. Shared out the same way, so nobody is counted twice. */
    const firm = x => x.job.tier >= 0 || want.has(x.job); for (const [id, x] of kept) if (!firm(x)) { kept.delete(id); holder.delete(x.job); }
    const F = G.map((e, k) => k).filter(k => !kept.has(G[k].u)), R2 = [...R.filter(j => j.tier < 0 && !want.has(j)).map(j => ({ j })), ...R.filter(j => (j.tier > 0 || want.has(j)) && holder.get(j)?.u.built).map(j => ({ j, h: holder.get(j).u }))];
    share(R2.map(({ j, h }) => F.map(k => { const u = at[k].get(j); return !h ? fit(G[k], u) : u?.can && u.pct >= h.pct + CLEAR ? 60 + (u.pct - h.pct) * 12 : 0; })), F.length).forEach((f, i) => { if (f < 0) return; const { j, h } = R2[i], e = G[F[f]], x = { e, u: at[F[f]].get(j) }; if (h) extra.set(j, x); else { holder.set(j, x); kept.set(e.u, x.u); } });
    const twice = u => !!u.job.second && [...kept.values()].some(o => o !== u && o.sid === u.sid && o.cp === u.cp && !o.job.second);
    /* 3. those with a job first, then the rest from the best IVs down, so a spare can lean on one that's already staying */
    const top = e => Math.max(0, ...all.get(e.u).filter(u => u.can && u.job.tier > 0).map(u => u.pct)); for (const e of [...G].sort((a, b) => kept.has(b.u) - kept.has(a.u) || top(b) - top(a))) judge(e);

    function judge(e) {
      const mine = all.get(e.u), u = kept.get(e.u), mk = marks.get(e.u), p = sp(e.id), special = p.tags?.some(t => ['legendary', 'mythical', 'ultrabeast'].includes(t)), sum = e.iv[0] + e.iv[1] + e.iv[2], raids = (six.get(e.u) || []).map(t => raidFit(e, t, line, isElite)).filter(Boolean), atk = raids.find(x => x.ok) || raids.find(x => x.type === squad.get(e.u)) || null, sq = atk?.type || squad.get(e.u), tag = (e.tg || []).find(t => (guard.has(t.toLowerCase()) || (ones && ONES(t)) || (role(t) === 'costume' && !e.co) || (role(t) === 'background' && !e.bg)) /* which costume or background isn't known, so it can't be an extra one */ && !lighter(e, t)), s3 = ones ? star3(e) : 0, same3 = s3 ? ivSets.get(`${tribe(e)}|${s3}`) : null, co1 = e.co && coSets.get(coKey(e)), coMore = co1 && co1[0] !== e ? co1[0] : null, gloom = e.sh === 1 && !shinyOf(e) && !special1(e), /* a Shadow stays for what it can do, not because it's the only one */ only = copies[kind(e)] === 1, star1 = prize.get(e.id + set(e)) === e, mine1 = apart && shinyOf(e), reg = mine1 && u && main.get(u.job), real = u && (u.job.tier >= 0 || want.has(u.job)), mkd = mk ? `You marked it for ${markText(mk)}.` : '';
      let v, why, was = false, job = null, spare = false, lead = u && real ? u : null; const say = [], covers = [];
      if (real) {
        const j = u.job, fitIv = u.pct >= (u.cp === 10000 ? 95 : 94), miss = !u.path.length ? lacks(e, j.mv) : null, who = `${e.sh === 1 ? 'Shadow ' : ''}${name(u.sid)}`, second = twice(u), yours = mk && mk.cp === u.cp && mk.sid === u.sid; job = { mv: j.mv, miss, where: u.where, second, more: j.fm.slice(1, 5).map(f => fname(f.id)), type: j.type };
        const rank = u.metaRank ? `#${n0(u.metaRank)} there` : 'unranked there', iv = `IV rank ${n0(u.rank)}`, best = at => u.mega ? `Your best ${name(megaBase(u.id))} to ${/_primal$/.test(u.sid) ? 'turn Primal' : 'Mega Evolve'} for ${at}. As ${who} it’s ${rank}, ${iv}.` : `Your best ${who} for ${at}: ${rank}, ${iv}.`;
        if (second) { v = fitIv || u.set ? (u.set && !miss?.length ? 'ready' : 'build') : 'keep'; why = `A second ${who} for ${u.where} (#${u.metaRank}), with different attacks from your main one.${fitIv ? '' : ` Its IVs are only rank ${n0(u.rank)}, so swap it when a better one turns up.`}`; }
        else if (j.tier === 2) { v = fitIv || u.set ? (u.set && !miss?.length ? 'ready' : 'build') : 'keep'; why = fitIv || u.set ? best(u.where) : `Your best ${who} for ${u.where} (#${u.metaRank}), but its IVs are only rank ${n0(u.rank)}. Swap it when a better one turns up.`; }
        else if (j.tier === 1) { v = 'keep'; why = best(j.fm.slice(0, 3).map(f => fname(f.id)).join(', ') || u.where); }
        else if (want.has(j)) { v = 'keep'; why = `Your best ${who} for ${u.where}${yours ? ', as you marked it' : ''}: ${iv}. ${u.metaRank ? `${who} is #${n0(u.metaRank)} there` : `${who} isn’t ranked there`}.`; }
        else { v = 'keep'; why = `${ord(j.place)}-best ${T(j.type)} type at the ${u.cp === 10000 ? 'Master' : n0(u.cp) + ' CP'} level. Cups that limit types can make it useful.`; }
        /* a shiny for a job your regular one already does better: part of the collection, nothing to build */
        if (reg && reg.u.pct >= u.pct && v !== 'ready') { v = 'keep'; spare = true; why = `Your best shiny ${who} for ${u.where} (IV rank ${n0(u.rank)}). Your regular CP ${reg.e.cp} ${called(reg.e)} does that job, so there’s nothing you need to build here.`; }
        if (mk && !yours) { const h = holder.get(wanted.get(mk.sid + '|' + mk.cp)); say.push(h ? `${mkd} Your CP ${h.e.cp} ${called(h.e)} is better for that (IV rank ${n0(h.u.rank)}).` : mkd); }
        const open = yours && mine.filter(x => x.can && x.job.tier === 2 && x.job !== j && x.cp !== u.cp && !holder.has(x.job) && x.pct >= 95).sort((a, b) => b.job.v - a.job.v)[0]; if (open) say.push(`It could do more in ${open.where}${open.path.length || open.mega ? ` as ${name(open.sid)}` : ''}: #${n0(open.metaRank)} there, IV rank ${n0(open.rank)}, and you have nothing for that yet.`);
      }
      const cup = real && u.job.tier === 0 && !want.has(u.job), miss = real && !u.path.length ? lacks(e, u.job.mv) : null, easy = l => l?.length === 1 && !l.some(m => isElite(e.id, m) || (m === 'RETURN' && e.sh !== 2)), need = (l, id = e.id) => list(l.map(m => mvHow(e, id, m)));
      if (sq) { if (!v || (v === 'keep' && cup)) { v = 'keep'; why = `One of your six best ${T(sq)} attackers for raids.`; } else if (!atk?.miss?.length) say.push(`Also one of your six best ${T(sq)} raid attackers.`); }
      /* Finished is finished, however often the job comes up: nothing left to power up, and it knows the attacks. */
      const solo = !real || cup; let raidReady = false;
      if (v === 'keep' && real && u.set && miss?.length === 0) v = 'ready';
      else if (v === 'keep' && atk?.ok && !(u && want.has(u.job))) {
        v = 'ready'; raidReady = true; const old = why, i = say.findIndex(x => x.startsWith('Also one of your six')); if (i > -1) say.splice(i, 1); why = `Ready for raids: one of your six best ${T(sq)} attackers, with the right attacks.`;
        if (cup) job = lead = null; else if (real) { why += ' ' + old; if (miss?.length) say.push(`For ${u.where} it would need ${need(miss, u.id)}.`); }
      }
      /* One ordinary TM away from finished is worth doing. An Elite TM for a lesser job isn't, so that stays on the bench. */
      else if (v === 'keep' && !solo && !spare && u.set && u.pct >= (u.cp === 10000 ? 95 : 94) && easy(miss)) v = 'build';
      else if (v === 'keep' && solo && atk?.set && easy(atk.miss)) { v = 'build'; if (cup) job = lead = null; }
      if (real && !raidReady && miss?.length && job) say.push(v === 'build' ? `Change its attacks: it needs ${need(miss, u.id)}.` : `If you use it for that, it needs ${need(miss, u.id)}.`);
      if ((v === 'keep' || v === 'build') && solo && atk && atk.id === e.id) { if (atk.miss?.length) say.push(`For raids it needs ${need(atk.miss)}.`); if (!atk.set) say.push('From level 40 it counts as finished for raids.'); }
      if (v === 'keep' && !spare && !e.mv?.some(Boolean) && ((real && u.set) || (solo && atk?.set))) say.push('It’s powered up. Scan its attacks to see if it’s finished.');
      if (real && u.mega && !raidReady && (v === 'ready' || v === 'build')) say.push(`It stays a normal ${name(megaBase(u.id))} until you ${/_primal$/.test(u.sid) ? 'turn it Primal' : 'Mega Evolve it'}, and only one of yours can be Mega or Primal at a time.`);
      /* The proof: every job it could do, and who does it instead. */
      for (const x of mine.filter(x => x.can && fit(e, x) > 0).sort((a, b) => b.job.v - a.job.v)) { const h = holder.get(x.job), up = extra.get(x.job), by = h?.e === e ? null : up && up.e !== e && up.u.pct >= x.pct - SAME && h.u.pct < x.pct - SAME ? up : h; covers.push({ u: x, by, want: want.has(x.job), self: h?.e === e, ok: !!by && by.u.pct >= x.pct - SAME }); }
      const gaps = real ? [] : covers.filter(c => !c.ok);
      if (!v) {
        const w = covers.find(c => c.u.built && (c.u.job.tier > 0 || want.has(c.u.job)) && c.by && !c.by.u.built); // a better copy exists but isn't built yet
        const up = gaps.filter(c => c.by && extra.get(c.u.job)?.e === e).sort((a, b) => b.u.job.v - a.u.job.v)[0];
        if (w) { v = 'keep'; lead = w.u; job = { mv: w.u.job.mv, miss: lacks(e, w.u.job.mv), where: w.u.where, second: false, more: [] }; why = `Already built for ${w.u.where}. Keep it until your CP ${w.by.e.cp} ${called(w.by.e)} (IV rank ${n0(w.by.u.rank)} against ${n0(w.u.rank)}) is powered up.`; }
        else if (up) { v = 'keep'; lead = up.u; job = { mv: up.u.job.mv, miss: up.u.path.length ? null : lacks(e, up.u.job.mv), where: up.u.where, second: false, more: [] }; why = `Better IVs than your CP ${up.by.e.cp} ${called(up.by.e)}, which is ${up.by.u.built ? 'already built' : 'lined up'} for ${up.u.where}: rank ${n0(up.u.rank)} against ${n0(up.by.u.rank)}. Keep it as the upgrade.`; }
      }
      const rareOne = shinyOf(e) ? 'shiny' : e.co ? 'in costume' : e.bg ? 'one with a special background' : (e.tg || []).map(t => role(t) || t.toLowerCase()).find(t => /^(shiny|costume|background|lucky)$/.test(t));
      if (!v) {
        if (sum === 45) { v = 'keep'; why = `Perfect 15/15/15. ${covers.some(c => c.ok && c.by && c.by.e !== e) ? 'Another of yours does its job better, so it only stays for its IVs.' : 'No league or raid needs it right now, so there’s nothing to finish.'}`; } else if (sum === 0) { v = 'keep'; why = 'A rare 0/0/0.'; } else if (e.keep) { v = 'keep'; why = 'You marked this as a keeper.'; } else if (tag) { v = 'keep'; why = gymTag(tag) && gymRank(e.id) ? `Your Gym defender, as you tagged it. For bulk it’s #${gymRank(e.id)}: ${gymWord(gymRank(e.id))}${gymNote(e.id) ? `, though ${gymNote(e.id)}` : ''}.` : /^favorites?$/i.test(tag) ? 'It’s one of your favorites in the game.' : /^remote trade$/i.test(tag) ? 'It’s in Remote Trade, where your friends can see it.' : `You tagged it ${tag}.`; } else if (e.bb) { v = 'keep'; why = 'Your Best Buddy.'; } else if (same3?.[0] === e) { v = 'keep'; why = same3.length > 1 && e.kg ? `Your largest ${s3}% in the ${name(firstOf(e.id))} family: ${e.kg} kg.` : `Your ${same3.length > 1 ? 'best' : 'only'} ${s3}% in this family. You keep one of each.`; } else if (star1 && !gloom) { v = 'keep'; why = `The best ${e.sh === 1 ? 'Shadow ' : ''}${mine1 ? 'shiny ' : ''}${name(e.id)} in your collection.`; } else if (e.sy && !apart) { v = 'keep'; why = 'Shiny.'; }
        else if ((protect || shiny) && e.co && !coMore) { v = 'keep'; why = `It wears a costume (${coName(e.co)}).${stuck(e) ? ' This one can’t evolve.' : ''} You may not get another.`; } else if ((protect || shiny) && e.bg) { v = 'keep'; why = e.bg === 2 ? 'It has a location background. You can’t get that one again.' : 'It has a special background. You may not get another.'; }
        else if ((protect && (e.lk || special)) || (keepOnly && only && !gloom)) { v = 'keep'; why = e.lk ? 'Lucky.' : special ? 'Legendary, Mythical or Ultra Beast.' : `The only ${name(e.id)}${e.sh === 1 ? ' (Shadow)' : ''} in your box.`; }
        if (v && mkd) say.push(mkd);
      }
      if (!v) {
        const isMark = c => mk && c.u.cp === mk.cp && c.u.sid === mk.sid, lost = covers.filter(c => c.ok).sort((a, b) => isMark(b) - isMark(a)), told = c => `${c.u.where}${c.u.path.length || c.u.mega ? ` as ${name(c.u.sid)}` : ''}: your ${c.by.e.cp === e.cp && c.by.e.id === e.id ? 'other ' : ''}CP ${c.by.e.cp} ${called(c.by.e)} ${c.by.u.pct > c.u.pct + SAME ? 'is better' : 'is just as good'} (IV rank ${n0(c.by.u.rank)} against ${n0(c.u.rank)}).`;
        v = 'move'; why = [mkd, lost.length ? lost.slice(0, 3).map(told).join(' ') + (lost.length > 3 ? ` ${lost.length - 3} more job${lost.length > 4 ? 's' : ''} covered too.` : '') : nowhere(e, mine)].filter(Boolean).join(' ');
        /* A battle Pokémon stays until the one that replaces it is finished for the same league. */
        const fights = mk || e.lq || (e.tg || []).some(t => BATTLE.test(t)); let old = null, ask = false;
        if (fights) {
          const o = mk && mine.find(x => x.sid === mk.sid && x.cp === mk.cp), h = mk && holder.get(wanted.get(mk.sid + '|' + mk.cp)), R1 = mk ? (h && h.e !== e && o ? [{ u: o, by: h }] : []) : covers.filter(c => c.by && c.u.job.tier > 0), done = u => G.map((k, i) => ({ e: k, u: at[i].get(u.job) })).filter(x => x.e !== e && x.u?.set && x.u.can && (u.over || x.u.pct >= u.pct - SAME)).sort((a, b) => b.u.pct - a.u.pct)[0], R3 = (R1.some(c => c.u.set) ? R1.filter(c => c.u.set) : R1).map(c => ({ u: c.u, by: done(c.u) || c.by })), less = c => !c.u.over && c.by.u.pct < c.u.pct - SAME, open = R3.find(c => !c.by.u.set || less(c)), c = open || R3[0], start = `${mkd || (e.lq ? 'It has a league mark in its name.' : `You tagged it ${(e.tg || []).find(t => BATTLE.test(t))}.`)} `;
          /* For Master League the trainer decides every time. */
          if (c && mk?.cp === 10000) old = `${start}${less(c) ? `Your CP ${c.by.e.cp} ${called(c.by.e)} does that, but this one’s IVs are better (rank ${n0(c.u.rank)} against ${n0(c.by.u.rank)})` : `Your CP ${c.by.e.cp} ${called(c.by.e)} is better (IV rank ${n0(c.by.u.rank)} against ${n0(c.u.rank)}) and at level ${c.by.e.lv}`}. You decide when it’s ready to take over.`, ask = true;
          else if (!c || open) { v = 'keep'; lead = o || c?.u || null; if (lead) job = { mv: lead.job.mv, miss: lead.path.length || lead.mega ? null : lacks(e, lead.job.mv), where: lead.where, second: false, more: [] }; why = c ? less(c) ? `${start}Its IVs are better than those of your CP ${c.by.e.cp} ${called(c.by.e)} (rank ${n0(c.u.rank)} against ${n0(c.by.u.rank)}), so it stays as the upgrade.` : `${start}Your CP ${c.by.e.cp} ${called(c.by.e)} is ${c.u.over || c.by.u.pct > c.u.pct + SAME ? 'better' : 'just as good'}${c.u.over ? '' : ` (IV rank ${n0(c.by.u.rank)} against ${n0(c.u.rank)})`}, but it isn’t powered up for ${c.u.where} yet. This one stays until it is.` : `${start}Nothing finished replaces it, so it stays.`; }
          else old = `${start}${c.u.over ? `It’s over the CP cap for ${c.u.where} now. ` : ''}Your CP ${c.by.e.cp} ${called(c.by.e)} does that: powered up, IV rank ${n0(c.by.u.rank)}${c.u.over ? '' : ` against ${n0(c.u.rank)}`}.`;
        }
        if (v === 'move') {
        /* anything short of certain is the trainer's call */
        const doubt = old ? [old] : [], self = gaps.find(c => c.self), near = gaps.find(c => c.by), gem = (e.mv || []).filter(Boolean).find(m => isElite(e.id, m) && (mine.some(x => x.job.mv.includes(m)) || stars.has(e.id))), star = line(e.id).map(l => stars.get(e.sh === 1 && DB.sp.has(l.id + '_shadow') ? l.id + '_shadow' : l.id)).find(Boolean), elite = !e.mv?.some(Boolean) && [...new Set(mine.filter(x => !x.path.length && !x.mega && x.job.tier >= 0).flatMap(x => x.job.mv.filter(m => isElite(e.id, m))))];
        if (self) doubt.push(`It’s your best for ${self.u.where}${self.u.path.length || self.u.mega ? ` as ${name(self.u.sid)}` : ''}, but that’s rarely used there${self.u.metaRank ? ` (#${n0(self.u.metaRank)})` : ''}.`);
        if (near) doubt.push(`Its IVs are slightly better than your CP ${near.by.e.cp} ${called(near.by.e)} for ${near.u.where} (rank ${n0(near.u.rank)} against ${n0(near.by.u.rank)}), which is the one you’ve ${near.by.u.built ? 'built' : 'got lined up'}.`);
        if (special) doubt.push(swap(e) ? `You have better ones, so it’s a spare to trade, not to transfer. A ${kindOf(p)} is worth a lot to someone else, and it can turn Lucky in the trade.` : `You have better ones, but ${e.sh === 1 ? 'a Shadow' : 'this one'} can’t be traded, and a ${kindOf(p)} is hard to get again.`);
        const extra1 = (what, a) => known(a, e) ? `${what}. You keep the larger one: CP ${a.cp} ${called(a)}, ${more(a, e)}.` : `${what}. Your CP ${a.cp} ${called(a)} stays, but ${a.kg ? 'this one’s' : 'its'} weight isn’t known, so it might not be the larger one.`; if (same3) doubt.push(extra1(`Another ${s3}% in this family`, same3[0])); if (coMore) doubt.push(extra1(`Another one in this costume (${coName(e.co)})`, coMore)); for (const t of e.tg || []) { const b = ONES(t) && lighter(e, t); if (b && !(same3 && role(t) !== 'xxl')) doubt.push(`Tagged ${t}, but your CP ${b.cp} ${called(b)} is larger: ${more(b, e)}.`); }
        if (gloom && (star1 || only)) doubt.push(`${only ? 'Your only' : 'The best'} Shadow ${name(e.id)}${only ? '' : ' you have'}, but no league, cup or raid needs it.`);
        if (rareOne && !(coMore && rareOne === 'in costume')) doubt.push(`It’s ${rareOne === 'shiny' || rareOne === 'lucky' || / /.test(rareOne) ? rareOne : 'tagged ' + rareOne}, so you may not get another${mine1 ? `. Your best shiny ${name(e.id)} is CP ${prize.get(e.id + set(e)).cp}` : ''}.`);
        if (gem) doubt.push(`It knows ${mvName(gem)}, which takes an Elite TM to get back.`); else if (elite?.length) doubt.push(`Its attacks haven’t been scanned. Keep it if it knows ${elite.map(mvName).join(' or ')}.`);
        const sn = soon.get(e.u); if (sn) doubt.push(`${name(sn.id)} isn’t in the rankings yet, and this is your best base for it in ${lgName(sn.cp)}.`);
        if (e.lv >= 35) doubt.push(`You’ve already powered it up to level ${e.lv}.`);
        if (star && wide.has(e.u) && e.iv[0] >= 13) doubt.push(`It’s just outside your six best ${T(star)} raid attackers.`);
        if (unmarked && e.fav) doubt.push('Its Poké Genie league mark isn’t in the app yet. Load your file again under Add, Import.');
        if (doubt.length) { v = 'look'; why = [old ? '' : mkd, ...doubt, ...(self || old ? [] : lost.slice(0, 1).map(told))].filter(Boolean).join(' '); was = !!old && !ask && doubt.length === 1; }
        }
      }
      if (!real && !sq && (v === 'keep' || v === 'look') && e.cp >= 1500 && gymRank(e.id) <= 45 && gymRank(e.id) && !(e.tg || []).some(gymTag)) say.push(`It would do well in Gyms: #${gymRank(e.id)} for bulk, ${gymWord(gymRank(e.id))}.`);
      const best = mine.filter(x => !x.over && x.job.tier >= 0).sort((a, b) => b.job.v - a.job.v), f = mine.find(x => x.built && fin.get(e.u).has(x.cp) && x.cp < 10000 && (x.job.tier > 0 || want.has(x.job)));
      res.set(e.u, { v, why: [why, ...say].join(' '), look: v === 'look', old: was, shade: v === 'look' && gloom && (star1 || only), job, raid: sq || null, atk, raidReady, lead, best, us: US.get(e.u), mark: mk || null, swap: v === 'look' && special && swap(e), covers, mine, fin: f ? { where: f.where, mv: f.job.mv, cp: f.cp } : null });
    }
  }
}
/* Who may be traded: no Shadows, and no Mythicals apart from Meltan and Melmetal. */
const kindOf = p => p.tags.includes('mythical') ? 'Mythical' : p.tags.includes('ultrabeast') ? 'Ultra Beast' : 'Legendary'; export const swap = e => e.sh !== 1 && (!sp(e.id).tags?.includes('mythical') || /^mel(tan|metal)/.test(e.id));
/* No job at all: say how close it gets. */
const SIZE = new WeakMap(), howMany = cp => { const o = DB.ranks[cp]; if (!SIZE.has(o)) SIZE.set(o, Object.keys(o).length); return SIZE.get(o); };
function nowhere(e, mine) {
  const l = line(e.id).flatMap(x => [500, 1500, 2500, 10000].map(cp => { const sid = e.sh === 1 && DB.sp.has(x.id + '_shadow') ? x.id + '_shadow' : x.id, r = DB.ranks[cp]?.[sid]; return r && !(cp === 500 && x.path.length) ? { sid, cp, r: r[0], of: howMany(cp) } : null; })).filter(Boolean).sort((a, b) => a.r / a.of - b.r / b.of)[0], over = mine.filter(x => x.over && x.job.tier > 0)[0];
  if (over && !mine.some(x => x.can)) return `Already over the CP cap for ${over.where}, and no other league uses it.`;
  return `No league uses ${line(e.id).length > 1 ? 'it or anything it evolves into' : 'it'}.${l ? ` The closest is ${name(l.sid)} in ${l.cp === 500 ? 'Little Cup' : lgName(l.cp)}, #${n0(l.r)} of ${n0(l.of)}.` : ''}`;
}
/* Everything the verdict rests on, one line per form and league, for the “Why” list. */
export function proof(e, r) {
  const rows = []; for (const { id, path } of line(e.id)) for (const L of LEAGUES) {
    const sid = e.sh === 1 && DB.sp.has(id + '_shadow') ? id + '_shadow' : id, rank = DB.ranks[L.cp]?.[sid]; if (L.cp === 500 && (path.length || !sp(id).family?.evolutions || sp(id).family.parent)) continue;
    const u = r.mine.filter(x => x.sid === sid && x.cp === L.cp).sort((a, b) => b.job.v - a.job.v)[0], iv = u || r.us.find(x => x.id === id && x.cp === L.cp), c = r.covers.find(x => x.u === u); if (!iv) continue;
    rows.push({ form: name(sid), league: L.cp === 500 ? 'Little Cup' : lgName(L.cp), cp: L.cp, meta: rank?.[0] ?? null, iv: iv.rank, over: iv.over, used: !!c || (!!u && u.job.tier > -1), by: c?.by ? { cp: c.by.e.cp, name: name(c.by.e.id), rank: c.by.u.rank, u: c.by.e.u } : null, ok: !c || c.ok || c.self, self: !!c?.self || (r.lead && r.lead.sid === sid && r.lead.cp === L.cp), busy: !!u && !u.over && !u.can });
  }
  return rows.sort((a, b) => b.used - a.used || a.cp - b.cp);
}
/* Which capped league is this one finished for? Raising its CP or changing its attacks would spoil it there. */
export const heldFor = (e, r) => r?.fin || null;
