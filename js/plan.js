// What's left to do with the whole storage. The list shows every Pokémon's species and CP, and that alone leaves only some IVs
// possible. So for everyone who was never appraised this works out the best and the worst they could be for each job, and with that:
// who still has to be appraised, who stays whatever their IVs are, and who can't beat what's already there.
// It never guesses: a range that could go either way means an appraisal, or it stays.
import { DB, sp, plain, name } from './db.js';
import { allPcts, allRanks, spreads } from './calc.js';
import { line, mayGo } from './boxlogic.js';
import { jobs, jobPlace, swap } from './keep.js';
import { raidTop } from './raid.js';

/* ---------- three quick searches ---------- */
/* The game can filter by IVs itself. Scrolling through the result of a search once says for everyone in the list: in it, or not.
   Attack, defense and HP go by the appraisal's steps: 0 is 0, 1 is 1–5, 2 is 6–10, 3 is 11–14, 4 is 15. */
const step = v => v === 0 ? 0 : v < 6 ? 1 : v < 11 ? 2 : v < 15 ? 3 : 4, all = Array.from({ length: 4096 }, (_, i) => [i >> 8, i >> 4 & 15, i & 15]), sum = all.map(v => v[0] + v[1] + v[2]);
export const SIFT = [
  { k: 0, s: '4*', t: 'Perfect ones', ok: i => sum[i] === 45 },
  { k: 1, s: '3*', t: 'High IVs', ok: i => sum[i] > 36 && sum[i] < 45 },
  { k: 2, s: '0-1attack&3-4defense&3-4hp', t: 'Great and Ultra League IVs', ok: i => step(all[i][0]) < 2 && step(all[i][1]) > 2 && step(all[i][2]) > 2 }
];
const BITS = Uint8Array.from(all, (_, i) => SIFT.reduce((b, f) => b | (f.ok(i) ? 1 << f.k : 0), 0));
export const inSift = (k, iv) => !!(BITS[iv[0] * 256 + iv[1] * 16 + iv[2]] >> k & 1);

/* What recordings of the search results prove. reads: what readList gave, items: the list, same: its pairs with the box. force: the search
   the trainer named. The header says which search it was and how many it found. The Pokémon with known IVs check that: the three searches
   never share one, so a wrong search can't pass. With everyone it found on the recording, whoever isn't there certainly isn't in it.
   Gives { f: Map item → its new signs, seen: [how many each search showed], q: [{ of, lo, hi, end }] how far each one got, lost: how many fit no search }. */
const named = t => /attack/.test(t) && /def/.test(t) ? 2 : /^\D?4\D?$/.test(t) ? 0 : /^\D?3\D?$/.test(t) ? 1 : null;
export function sifted(reads, items, same, force = null) {
  const key = (id, cp) => sp(id)?.dex + '|' + cp, known = new Map(), open = new Map(), at = (m, k) => m.get(k) || m.set(k, []).get(k), box = new Map(same.map(([o, e]) => [o, e.iv])); for (const o of items) if (o.id && o.cp) { const iv = box.get(o) || o.iv; iv ? at(known, key(o.id, o.cp)).push(iv) : at(open, key(o.id, o.cp)).push(o); }
  const parts = []; for (const r of reads) { let p = null, low = 0; r.items.forEach((o, i) => { const g = r.gaps.find(g => g.at === i), up = o.cp && low && o.cp > low * 1.1 + 5; if (!p || g || up) { const h = g || (p ? null : r.head); parts.push(p = { l: [], after: p, of: h?.n || null, say: named((h?.find || '').toLowerCase()) }); low = 0; } p.l.push(o); if (o.cp) low = low ? Math.min(low, o.cp) : o.cp; }); }
  const sure = o => o.id && o.cp && !o.hazy; let lost = 0;
  for (const p of parts) {
    const v = [0, 0, 0]; let n = 0; for (const o of p.l) { if (!sure(o) || open.has(key(o.id, o.cp))) continue; const K = known.get(key(o.id, o.cp)); if (!K) continue; const k = SIFT.findIndex(f => K.every(iv => inSift(f.k, iv))); n++; if (k >= 0) v[k]++; }
    const top = v.indexOf(Math.max(...v)), told = p.say ?? force; p.hi = Math.max(...p.l.map(o => o.cp || 0)); p.lo = Math.min(...p.l.map(o => o.cp || 1e5)); p.k = n >= 3 && v[top] >= n * .9 ? top : told !== null && v[told] >= n * .7 ? told : v[top] === n ? null : -1; if (p.say !== null && p.k !== null && p.say !== p.k) p.of = null; /* misread */ p.whole = p.of !== null && p.l.length === p.of;
  }
  for (const p of parts) if (p.k === null) { const b = p.after, a = parts.find(x => x.after === p); p.k = b?.k >= 0 && p.hi <= b.lo ? b.k : a?.k >= 0 && a.hi <= p.lo ? a.k : -1; } // too short to tell by itself: it goes on from its neighbour
  const sets = SIFT.map(({ k }) => {
    const P = parts.filter(p => p.k === k), n = new Map(), dim = []; for (const p of P) { const m = new Map(); p.l.forEach((o, i) => { if (sure(o)) { const q = key(o.id, o.cp); m.set(q, (m.get(q) || 0) + 1); } else { const up = p.l.slice(0, i).findLast(x => x.cp)?.cp ?? 1e5, down = p.l.slice(i + 1).find(x => x.cp)?.cp ?? 0; dim.push({ dex: o.hazy ? null : sp(o.id)?.dex || null, hi: o.cp || up, lo: o.cp || down }); } }); for (const [q, c] of m) n.set(q, Math.max(n.get(q) || 0, c)); }
    let hit = 0, miss = 0; const inside = cp => P.some(p => p.whole || (cp < p.hi && cp > p.lo)); for (const [q, K] of known) { const cp = +q.split('|')[1], want = K.filter(iv => inSift(k, iv)).length; if (!want || open.has(q) || !inside(cp)) continue; (n.get(q) || 0) >= want ? hit++ : miss++; } return { k, P, n, dim, inside, full: miss <= 1 + (hit + miss) * .03 };
  });
  for (const p of parts) if (p.k < 0) lost += p.l.length; const f = new Map();
  for (const [q, l] of open) { const [dex, cp] = q.split('|').map(Number), s = SIFT.map(() => '0'); for (const { k, n, dim, inside, full } of sets) { const mine = (n.get(q) || 0) - (known.get(q) || []).filter(iv => inSift(k, iv)).length; if (n.has(q) && mine === l.length) s[k] = '1'; else if (full && mine <= 0 && inside(cp) && !dim.some(d => cp <= d.hi && cp >= d.lo && (d.dex === null || d.dex === dex))) s[k] = '2'; } const one = s.indexOf('1'); if (one >= 0) { if (s.lastIndexOf('1') !== one) continue; s.forEach((_, i) => { if (i !== one) s[i] = '2'; }); } if (s.some(c => c !== '0')) for (const o of l) f.set(o, s.map((c, i) => c !== '0' ? c : o.f?.[i] || '0').join('')); }
  const q = sets.map(({ P }) => { if (!P.length) return null; const l = P.slice().sort((a, b) => b.hi - a.hi); let lo = l[0].lo; for (const p of l) if (p.hi >= lo * .97 - 5) lo = Math.min(lo, p.lo); return { of: Math.max(0, ...P.map(p => p.of || 0)) || null, hi: l[0].hi, lo, end: P.some(p => p.whole) }; });
  return { f, q, seen: sets.map(x => x.P.reduce((n, p) => n + p.l.length, 0)), lost };
}
/* How far each search is. was: what earlier recordings got to, from the list. */
export const siftMore = (was, now) => SIFT.map(({ k }) => { const a = was?.[k], b = now[k]; return !a || !b ? b || a || null : { of: b.of || a.of, hi: Math.max(a.hi, b.hi), lo: b.hi >= a.lo * .97 - 5 ? Math.min(a.lo, b.lo) : a.lo, end: a.end || b.end }; });
export function siftNow(items, same, q) {
  const iv = new Map(same.map(([o, e]) => [o, e.iv])); return SIFT.map(({ k }) => { const in1 = o => { const v = iv.get(o) || o.iv; return v ? inSift(k, v) : o.f?.[k] === '1'; }, have = items.filter(in1).length, low = Math.min(...items.filter(o => o.cp && in1(o)).map(o => o.cp)), x = q?.[k], of = x?.of || null; return { have, of, lo: x?.lo ?? null, done: x ? !!x.end || (of ? have >= of * .95 : x.lo <= low) /* without the game's count, the lowest one that's known to be in it has to be reached */ : items.some(o => o.f?.[k] === '1') }; });
}

/* ---------- what it could be ---------- */
const memo = new Map(), CAP = { L: 500, G: 1500, U: 2500, M: 10000 };
/* f: what the searches said about it, one sign each: 1 it was in the result, 2 it wasn't. lb: a league mark with the rank from its name. */
export function could(o) {
  const k = `${o.id}|${o.cp}|${o.f || ''}|${o.lk || 0}${o.sh === 2 ? 2 : o.lb || ''}`; if (memo.has(k)) return memo.get(k); if (memo.size > 9000) memo.clear(); let { i, l } = spreads(sp(o.id).baseStats, o.cp); const keep = ok => { const n = [], m = []; i.forEach((v, j) => { if (ok(v)) { n.push(v); m.push(l[j]); } }); if (n.length) { i = Uint16Array.from(n); l = Uint8Array.from(m); } };
  if (o.iv) keep(v => v === o.iv[0] * 256 + o.iv[1] * 16 + o.iv[2]); else {
    const min = o.lk ? 12 : o.sh === 2 ? 2 : 0; if (min) keep(v => all[v][0] >= min && all[v][1] >= min && all[v][2] >= min); // a Lucky trade gives at least 12 each, and purifying adds 2
    for (const s of SIFT) { const c = o.f?.[s.k]; if (c === '1') keep(v => BITS[v] >> s.k & 1); else if (c === '2') keep(v => !(BITS[v] >> s.k & 1)); }
    const m = /^([LGUM])([\d.]+)$/.exec(o.sh === 2 ? '' : o.lb || ''); if (m) { const ok = new Uint8Array(4096), n = +m[2]; for (const { id } of line(o.id)) for (const max of [50, 51, 40]) { const R = allRanks(sp(id).baseStats, CAP[m[1]], max); for (let v = 0; v < 4096; v++) { const q = r => Math.floor((1 - (Math.max(1, r) - 1) / 4096) * 1000 + 1e-9) / 10; if (q(R[v] + 3) <= n && q(R[v] - 3) >= n) ok[v] = 1; } } keep(v => ok[v]); }
  }
  const r = { i, l }; memo.set(k, r); return r;
}
/* Best and worst for one job, in percent of a perfect spread. Zero when it's already too strong for the league. */
function range(o, sid, cap, max) { const { i, l } = could(o), T = allPcts(sp(sid).baseStats, cap, max), free = sp(sid).mega || cap >= 10000; let hi = 0, lo = 101; for (let k = 0; k < i.length; k++) { const p = !free && l[k] > T.at[i[k]] ? 0 : T.pct[i[k]]; if (p > hi) hi = p; if (p < lo) lo = p; } return [hi, lo > 100 ? 0 : lo]; }

/* ---------- the plan ---------- */
export const WORTH = .6, ENOUGH = [98, 98, 99]; // below WORTH an IV difference isn't worth a power-up (CLEAR in keep.js). With one at ENOUGH percent of perfect, by tier, there's nothing left to look for.
const rare = id => sp(id).tags?.some(t => /^(legendary|mythical|ultrabeast)$/.test(t)), fk = id => DB.sp.get(id)?.family?.id || plain(id);
/* It might be a 96, a 98 or a perfect one. The trainer keeps those, so it's never spare before its IVs are known. */
export const high = o => could(o).i.some(v => (v >> 8) + (v >> 4 & 15) + (v & 15) >= 43);
export const treasure = o => o.sy ? 'shiny' : o.co ? 'in costume' : o.bg ? 'with a background' : o.lk ? 'Lucky' : o.mx ? 'for Max Battles' : o.bb ? 'a Best Buddy' : o.sh === 1 ? 'Shadow' : null;
/* fresh: the ones in the list but not in the box (compare in roster.js). ev: the verdicts on the box. In steps, so the screen never freezes.
   Gives a Map from each of them to { v, why, q, round, jobs, opt }: v is need, stay, spare or trade. q is the job behind it, with the best
   it could be (hi), the worst (lo) and what's there already (best, who). Shinies are a collection of their own: they always stay, and
   opt marks the ones whose IVs could matter. */
export function* plan(fresh, box, ev, { maxLv = 50, ones = true, tags = [] } = {}) {
  const loose = new Set(tags.filter(mayGo).map(t => t.n.toLowerCase())), worn = o => [...(o.tg || []), ...(o.tm || [])].find(t => !loose.has(t.toLowerCase())); // a tag that stays, or that might be its look-alike's
  const out = new Map(), fam = new Map(), at = (m, k) => m.get(k) || m.set(k, []).get(k), own = new Map(); for (const o of fresh) at(fam, fk(o.id) + (o.sh === 1 ? '|s' : '')).push(o); for (const e of box) at(own, fk(e.id) + (e.sh === 1 ? '|s' : '')).push(e); const stars = new Set([...raidTop()].flatMap(([, l]) => [...l]));
  for (const [key, G] of fam) {
    const B = own.get(key) || [], work = new Map(); // job → who could do it
    for (const o of G) { out.set(o, { v: null, jobs: [] }); for (const { id } of o.co && /_NOEVOLVE/i.test(o.co) ? line(o.id).slice(0, 1) : line(o.id)) { const sid = o.sh === 1 && DB.sp.has(id + '_shadow') ? id + '_shadow' : id; for (const s of [sid, ...(o.sh === 1 ? [] : DB.megas.get(id) || [])]) for (const j of jobs(s)) { if (j.tier < 0 || j.second || (j.cp === 500 && id !== o.id)) continue; const [hi, lo] = range(o, s, j.cp, maxLv); if (hi) at(work, j).push({ o, hi, lo }); } } }
    for (const [j, l] of work) { const h = ev.slots.get(j.sid + '|' + j.cp)?.[0]; let best = h ? h.u.pct : 0, who = h ? h.e : null; for (const x of l) if (!x.o.sy && x.lo > best) { best = x.lo; who = x.o; } l.sort((a, b) => !!a.o.sy - !!b.o.sy || b.hi - a.hi); let r = 0; for (const x of l) { const q = { j, hi: x.hi, lo: x.lo, best, who, need: x.hi > best + WORTH && best < (ENOUGH[j.tier] ?? 98) }; if (q.need) q.round = x.o.sy ? r : r++; out.get(x.o).jobs.push(q); } }
    /* Six of each strong raid attacker stay, the most powered-up ones first. */
    const six = new Set(); for (const id of new Set(G.flatMap(o => line(o.id).map(x => x.id)))) { const sid = key.endsWith('|s') ? id + '_shadow' : id; if (!stars.has(sid)) continue; [...G, ...B].filter(x => line(x.id).some(y => y.id === id)).sort((a, b) => b.cp - a.cp).slice(0, 6).forEach(x => six.add(x)); }
    const one = new Map(); for (const e of B) if (ev.res.get(e.u)?.v !== 'move') one.set(e.id, e); // somebody of each species stays
    for (const o of [...G].sort((a, b) => b.cp - a.cp)) {
      const p = out.get(o), need = p.jobs.filter(q => q.need && q.j.tier > 0).sort((a, b) => a.round - b.round || b.j.v - a.j.v)[0], holds = p.jobs.filter(q => q.who === o).sort((a, b) => b.j.v - a.j.v)[0], t = treasure(o); p.t = t;
      if (o.fus) Object.assign(p, { v: 'stay', why: 'fused' }); else if (o.sy) Object.assign(p, { v: 'stay', why: t, q: need, opt: !!need }); else if (need) Object.assign(p, { v: 'need', q: need, round: need.round }); else if (holds && holds.j.tier > 0) Object.assign(p, { v: 'stay', q: holds, why: 'job' }); else if (o.own) Object.assign(p, { v: 'stay', why: 'yours' }); else if (o.lb) Object.assign(p, { v: 'stay', why: 'mark' }); else if (t) Object.assign(p, { v: 'stay', why: t }); else if (worn(o)) Object.assign(p, { v: 'stay', why: 'tag', tag: worn(o) }); else if (six.has(o)) Object.assign(p, { v: 'stay', why: 'raids' }); else if (holds || p.jobs.some(q => q.need)) Object.assign(p, { v: 'stay', q: holds || p.jobs.find(q => q.need), why: 'cup' }); else if (!one.has(o.id)) Object.assign(p, { v: 'stay', why: 'only' }); else if (ones && high(o)) Object.assign(p, { v: 'stay', why: 'high' }); else if (!rare(o.id)) p.v = 'spare'; else if (swap(o)) p.v = 'trade'; else Object.assign(p, { v: 'stay', why: 'rare' });
      if (p.v !== 'spare' && p.v !== 'trade' && !t) one.set(o.id, o);
    }
    yield;
  }
  return out;
}
export const planNow = (...a) => { const g = plan(...a); let r; do r = g.next(); while (!r.done); return r.value; };
/* Who to appraise first: the best candidate for every job, then the second best, and real picks before the rest. Each good one that
   turns up settles many others, so it's worked out again after every recording. */
export const queue = p => [...p].filter(([, x]) => x.v === 'need').sort(([, a], [, b]) => a.round - b.round || b.q.j.v - a.q.j.v).map(([o]) => o);
/* The reason in one line, with the numbers it rests on. */
const pc = v => `${(Math.floor(v * 10 + 1e-6) / 10).toFixed(1).replace('100.0', '100')}%`, form = (o, j) => sp(j.sid).mega || plain(j.sid) !== o.id ? ` as ${name(j.sid)}` : '', whose = w => w ? `your CP ${w.cp.toLocaleString('en-US')} ${w.sh === 1 ? 'Shadow ' : ''}${name(w.id)}` : 'yours';
export function because(o, x) {
  if (x.why === 'high') return 'Could be a 96, a 98 or a perfect one. Its IVs aren’t known yet';
  const q = x.q || x.jobs.filter(q => q.j.tier > 0 && q.hi).sort((a, b) => b.j.v - a.j.v)[0] || x.jobs.filter(q => q.hi).sort((a, b) => b.hi - a.hi)[0]; if (!q) return 'No league, cup or raid needs it';
  const at = `for ${jobPlace(q.j)}${form(o, q.j)}`; if (x.v === 'need') return q.best ? `Could be ${pc(q.hi)} ${at}. ${whose(q.who)[0].toUpperCase() + whose(q.who).slice(1)} is ${pc(q.best)}` : `Could be your first ${at}`;
  return q.best > q.hi ? `At most ${pc(q.hi)} ${at}. ${whose(q.who)[0].toUpperCase() + whose(q.who).slice(1)} is ${pc(q.best)}` : `At most ${pc(q.hi)} ${at}, hardly more than ${whose(q.who)} with ${pc(q.best)}`;
}
