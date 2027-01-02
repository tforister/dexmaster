// What the storage list says about the box: who's new, who was powered up or evolved, and who's gone. Nothing here changes the box.
// The list itself is kept in dm5_list: one short line per Pokémon, plus which stretches of it were seen without a gap.
import { DB, sp, plain, bare } from './db.js';
import { hpAt, levelsFor, allRanks } from './calc.js';
import { line, later, markFromName, role } from './boxlogic.js';
import { jobs } from './keep.js';
import { raidTop } from './raid.js';

/* ---------- IVs from the name ---------- */
/* Poké Genie's numbers leave only a few IV spreads, and the CP has to be possible with them. Only when exactly one is left is it
   taken: { iv, lv }. n says how many were left otherwise. A purified Pokémon may still carry the name from before, when its IVs were
   lower, so there only “100” or all three IVs count. */
const spreads = new Map(), by = pct => { if (!spreads.size) for (let i = 0; i < 4096; i++) { const iv = [i >> 8, i >> 4 & 15, i & 15], p = Math.round((iv[0] + iv[1] + iv[2]) / 45 * 100); (spreads.get(p) || spreads.set(p, []).get(p)).push(iv); } return spreads.get(pct) || []; };
/* A name shows the rank as the share of 4,096 it beats, cut to one decimal. Equal spreads can sit a few places apart, so a little slack
   keeps the right one in: a missing one would leave a wrong one looking certain. */
const TIES = 3, shown = r => (Math.floor((1 - (Math.max(1, r) - 1) / 4096) * 1000 + 1e-9) / 10).toFixed(1).replace('100.0', '100');
const tables = new Map(), ranked = (id, cap, max) => { const k = id + cap + max; if (!tables.has(k)) { if (tables.size > 60) tables.clear(); const m = new Map(), R = allRanks(sp(id).baseStats, cap, max); for (let i = 0; i < 4096; i++) { const iv = [i >> 8, i >> 4 & 15, i & 15], r = R[i]; for (const n of new Set([r - TIES, r, r + TIES].map(shown))) (m.get(n) || m.set(n, []).get(n)).push(iv); } tables.set(k, m); } return tables.get(k); };
export function fromName(o) {
  const nm = o.nm; if (!nm || !o.id || !o.cp) return null; const b = sp(o.id).baseStats, lv = iv => levelsFor(b, iv, o.cp, null), keep = l => { const s = new Map(); for (const iv of l) { const v = lv(iv); if (v.length) s.set(iv.join(), { iv, lv: v[0] }); } return [...s.values()]; }; let l = null;
  if (nm.iv) { const c = [], top = nm.iv.map(z => z.slice(0, 3)); for (const [a, p] of top[0]) for (const [d, q] of top[1]) for (const [h, r] of top[2]) if (a < 16 && d < 16 && h < 16 && (nm.pct === null || Math.round((a + d + h) / 45 * 100) === nm.pct)) c.push([p + q + r, [a, d, h]]); c.sort((x, y) => x[0] - y[0]); l = keep(c.map(x => x[1])); const w = x => c.find(y => y[1].join() === x.iv.join())[0]; if (l.length > 1 && w(l[0]) < w(l[1]) * .6) l = [l[0]]; }
  else if (nm.pct !== null && (o.sh !== 2 || nm.pct === 100)) l = keep(by(nm.pct));
  else if (nm.rank?.n != null && nm.rank.l && o.sh !== 2) { const caps = [{ L: 500, G: 1500, U: 2500, M: 10000 }[nm.rank.l]], t = nm.rank.n === 100 ? '100' : nm.rank.n.toFixed(1), c = []; for (const cap of caps) for (const { id } of line(o.id)) for (const max of [50, 51, 40]) c.push(...(ranked(id, cap, max).get(t) || [])); l = keep(c); }
  return !l ? null : l.length === 1 ? { ...l[0], n: 1 } : { n: l.length };
}
/* The league someone wrote in its name, as the box keeps it. */
/* “?” is a league mark whose letter wasn't clear. It still is one: nobody who has it may be let go on the strength of the list alone. */
const markIn = o => o.nm?.rank ? (o.nm.rank.l || '?') + (o.nm.rank.n ?? '') : null, markFor = (o, iv) => { const m = /^([LGUM?])([\d.]*)$/.exec(o.lb || ''), l = m?.[1] === '?' ? null : m?.[1]; return m ? markFromName({ id: o.id, iv }, { l, n: m[2] ? +m[2] : null, nm: bare(o.id) }) || (l ? [l] : null) : null; };

/* ---------- keeping the list ---------- */
const F = ['sy', 'lk', 'sh', 'mx', 'bb', 'bg', 'hazy', 'own', 'tag', 'two', 'od', 'free', 'fus']; // one digit each. own: the trainer said it stays, two: there might be a second one just like it, od: it was in the list before, just like this, free: seen in the search for everyone without a tag, fus: part of a fusion right now
/* p: the key of what was seen, see js/seen.js. */
/* names: the tags the list knows. tg: the ones it has, tm: the ones that might be a look-alike's instead. */
const idx = (l, names) => (l || []).map(t => names.indexOf(t)).filter(i => i >= 0).map(i => i.toString(36)).join('.');
export const pack = (l, names = []) => l.map(o => [o.id || '', o.cp || (o.near ? '~' + o.near.join('-') : ''), F.map(f => o[f] || 0).join(''), o.co || '', o.iv ? o.iv.map(v => v.toString(16)).join('') + o.lv : '', o.lb || '', o.f || '', idx(o.tg, names) + (o.tm?.length ? '!' + idx(o.tm, names) : ''), o.p || ''].join('|').replace(/\|+$/, ''));
export const unpack = (l, names = []) => l.map((t, i) => { const [id, cp, f = '', co, iv, lb, q, tg, p] = t.split('|'), o = { i, id: id || null, cp: +cp || null }; if (cp?.[0] === '~') o.near = cp.slice(1).split('-').map(Number); F.forEach((k, n) => { if (+f[n]) o[k] = +f[n]; }); if (co) o.co = co; if (iv) { o.iv = [...iv.slice(0, 3)].map(c => parseInt(c, 16)); o.lv = +iv.slice(3); } if (lb) o.lb = lb; if (p) o.p = p; if (q) o.f = q; if (tg) { const [a, b] = tg.split('!').map(x => x.split('.').filter(Boolean).map(i => names[parseInt(i, 36)]).filter(Boolean)); if (a.length) o.tg = a; if (b?.length) o.tm = b; } return o; }).filter(o => !o.id || sp(o.id));
/* One recording becomes a part: the Pokémon and the stretches it covers, from a high CP to a low one. Whenever the list can't be followed
   a new stretch starts, and it may show some of the same Pokémon again: after a jump, or when the list is flicked back to the top at the
   end, when rows flash by all the way up. weave counts those once. st: the stretches as they were recorded. */
export function asPart(r) {
  const items = r.items.map(o => { const x = fromName(o), { nm, s, lead, t, hazy, ...q } = o; if (x?.iv) { q.iv = x.iv; q.lv = x.lv; } const lb = markIn(o); if (lb) q.lb = lb; if (hazy) q.hazy = 1; return q; }), cuts = [0, ...r.gaps.map(g => g.at), items.length], st = []; /* near: a hidden CP still lies between its neighbors' */
  for (let i = 1; i < cuts.length; i++) { const l = items.slice(cuts[i - 1], cuts[i]), c = l.filter(o => o.cp && !o.fus).map(o => o.cp); /* fused ones stand at the end, whatever their CP */ if (!l.length) continue; let down = 0; for (let k = 1; k < c.length; k++) if (c[k] > c[k - 1]) down++; if (down <= c.length * .02) l.forEach((o, k) => { if (!o.cp) o.near = [l.slice(0, k).findLast(x => x.cp && !x.fus)?.cp ?? 99999, l.slice(k + 1).find(x => x.cp && !x.fus)?.cp ?? 0]; }); const n = c.length, low = n > 3 && c[n - 1] < c[n - 2] * .6 && c[n - 2] > 50 ? c[n - 2] : c[n - 1]; /* a last CP that lost a digit would stretch it over everything below */ st.push({ items: l, n, span: n && down <= n * .02 ? [c[0], low] : null, inner: n > 7 && down <= n * .02 ? [c[3], c[n - 4]] : null }); }
  return { ...weave(st, r.total), st, total: r.total, ...(r.foot ? { foot: 1 } : {}) };
}
const keyOf = o => o.id + '|' + o.cp, within1 = (S, cp) => S.some(([a, b]) => cp < a && cp > b);
/* Stretches of one list, put together. The longest count first. Inside what they cover everyone has been seen, so a shorter one adds nobody there, not
   even when a blurred CP makes someone look new. At the edges the same species and CP counts once, and real twins as often as the stretch that shows most of them.
   When the game says there are more, someone only the shorter one could see is let in after all. */
function weave(st, total) {
  const S = st.slice().sort((a, b) => b.n - a.n), out = [], inner = [], have = new Map(), maybe = [], one = S.length < 2;
  for (const s of S) {
    const now = new Map(), c = s.items.map(o => o.cp); s.items.forEach((o, i) => {
      if (one) { out.push(o); return; } if (!o.cp) { const up = c.slice(0, i).findLast(Boolean), dn = c.slice(i + 1).find(Boolean); if (!inner.length || ![up, dn].some(v => v && inner.some(([a, b]) => v <= a && v >= b))) out.push(o); return; }
      const k = keyOf(o), n = (now.get(k) || 0) + 1; now.set(k, n); if (n <= (have.get(k) || 0)) return; if (within1(inner, o.cp)) { if (!o.hazy && s.n > 40) maybe.push(o); return; } out.push(o);
    }); for (const [k, n] of now) if (n > (have.get(k) || 0)) have.set(k, n); if (s.inner) inner.push(s.inner);
  }
  if (total && maybe.length && maybe.length <= total - out.length) out.push(...maybe);
  const spans = []; for (const [a, b] of st.map(s => s.span).filter(Boolean).sort((x, y) => y[0] - x[0])) { const s = spans[spans.length - 1]; if (s && a >= s[1]) s[1] = Math.min(s[1], b); else spans.push([a, b]); }
  return { items: one ? out : out.sort((a, b) => (b.cp || 0) - (a.cp || 0)), spans, sorted: st.every(s => s.span || !s.n) };
}
/* Several recordings of one list. The newest one that shows everybody is enough by itself. old: what was read earlier today, already without the CPs the recordings cover. */
export function merge(parts, old = null) {
  const total = parts.map(p => p.total).filter(Boolean).pop() || null, all = parts.findLast(p => p.sorted && p.total && p.items.length >= p.total * .998 && p.items.length <= p.total), P = all ? [all] : parts, w = weave(P.flatMap(p => p.st || [{ items: p.items, n: p.items.filter(o => o.cp).length, span: p.spans?.[0] || null, inner: null }]), total);
  if (old) { const have = new Map(); w.items.forEach(o => have.set(keyOf(o), (have.get(keyOf(o)) || 0) + 1)); for (const o of old.items) { const k = keyOf(o), n = have.get(k) || 0; if (n) have.set(k, n - 1); else w.items.push(o); } const s = []; for (const [a, b] of [...w.spans, ...old.spans].sort((x, y) => y[0] - x[0])) { const z = s[s.length - 1]; if (z && a >= z[1]) z[1] = Math.min(z[1], b); else s.push([a, b]); } w.spans = s; w.sorted &&= old.sorted; }
  return { ...w, items: w.items.sort((a, b) => (b.cp || 0) - (a.cp || 0)), total: total || old?.total || null };
}
/* A list that was saved with more Pokémon than the game has: until 6.7 the rows that flashed by on the way back up were counted again. Rows are three
   Pokémon that follow each other, so their doubles do too. Real look-alikes stand alone, are both in the box, or the quick searches have signs for both. Never takes out more than
   there are too many. The one that's left remembers that there might be two (`two`). */
export function undouble(items, total, box = []) {
  let many = total ? items.length - total : 0; if (many <= 0 || many > total * .1) return { items, cut: 0 }; const g = new Map(); for (const o of items) if (o.id && o.cp) { const k = keyOf(o); (g.get(k) || g.set(k, []).get(k)).push(o); }
  const mine = new Map(); for (const e of box) { const k = `${sp(e.id)?.dex}|${e.cp}`; mine.set(k, (mine.get(k) || 0) + 1); } const K = [...g].map(([k, l]) => ({ l, dbl: l.length > 1 && !l.every(o => o.f) && (mine.get(`${sp(l[0].id)?.dex}|${l[0].cp}`) || 0) < l.length })), runs = []; let run = null; for (const x of K) { if (x.dbl) run ? run.push(x) : runs.push(run = [x]); else run = null; }
  const know = o => !!o.iv * 4 + !!o.f * 2 + !!o.co + !!o.lb + !!o.tag + !!o.sy + !!o.lk + !!o.sh - !!o.hazy * 3, gone = new Set(); for (const r of runs.sort((a, b) => b.length - a.length)) { if (r.length < 2 || !many) break; for (const { l } of r) { if (!many) break; const s = l.slice().sort((a, b) => know(a) - know(b)); gone.add(s[0]); s[1].two = 1; many--; } }
  return { items: items.filter(o => !gone.has(o)), cut: gone.size };
}

/* ---------- comparing ---------- */
/* Was this stretch of the list seen? Only then does “it isn't there” mean it's gone. */
export const whole = l => !!l?.full || !!(l?.total && l.sorted && (l.items?.length ?? l.n) >= l.total * .995 && (l.items?.length ?? l.n) <= l.total); // everyone but a few that something covered
export const covered = (list, cp) => !!(list.total && list.items.length >= list.total) || whole(list) || (list.sorted && list.spans.some(([a, b]) => cp < a && cp > b));
const looksOff = (o, e) => ((o.sh === 1) !== (e.sh === 1) ? 4 : 0) + (o.sy && !e.sy ? .5 : !o.sy && e.sy ? 3 : 0) + (!o.lk && e.lk ? 3 : o.lk && !e.lk ? .5 : 0) + (!o.bb && e.bb ? 2 : 0) + (o.mx && e.mx === 0 ? 3 : !o.mx && e.mx > 0 && e.mx < 3 ? 3 : 0) + (o.iv && o.iv.join() !== e.iv.join() ? 2 : 0);
/* Two of the same species and CP: the one whose tags fit better comes first. An IV tag that contradicts the IVs counts most. Only ever decides between look-alikes. */
const SUMS = { 96: 43, 98: 44 }, tagsOff = (o, e) => { if (!o.tg && !o.free) return 0; const a = (o.tg || []).map(t => t.toLowerCase()), b = (e.tg || []).map(t => t.toLowerCase()), s = e.iv[0] + e.iv[1] + e.iv[2], both = a.filter(t => b.includes(t)).length, all = a.length + b.length - both; return (all ? 1 - both / all : 0) + a.reduce((n, t) => { const want = /^4 ?\*$/.test(t) ? 45 : SUMS[role(t)]; return n + (want ? want === s ? -1 : 1.5 : 0); }, 0); };
/* Could the box entry have become this one? Its IVs are known, so the CP formula proves it. Purifying adds 2 to each IV. */
export function grown(o, e) {
  const calm = e.bb && o.id === e.id && o.cp < e.cp; /* a Best Buddy is one level higher only while it's your buddy */ if (!o.id || !o.cp || (!calm && o.cp <= (o.id === e.id ? e.cp : 0)) || (o.sy ? 0 : e.sy) || (e.lk && !o.lk) || (o.mx && e.mx === 0)) return null; if (o.id !== e.id && !line(e.id).some(x => x.id === o.id) && !later(e.id).some(x => x.id === o.id)) return null;
  const pure = e.sh === 1 && o.sh === 2, iv = pure ? e.iv.map(v => Math.min(15, v + 2)) : e.iv; if (!pure && (o.sh === 1) !== (e.sh === 1)) return null; if (o.iv && o.iv.join() !== iv.join()) return null; const l = levelsFor(sp(o.id).baseStats, iv, o.cp, null).filter(v => calm ? v === e.lv - 1 : v >= (pure ? Math.min(e.lv, 25) : e.lv)); return l.length ? { iv, lv: l[0] } : null;
}
/* same: [[o, e]]. up: [{ o, e, iv, lv }], only where the formula leaves one answer. fresh: [o], odd: [o] couldn't be read for sure.
   gone: [e] not in a part of the list that was seen from end to end. unsure: [e] can't be told.
   later: [e] scanned in after the list was read, so it can't be in there.
   twice: [e] the same as another one in every number, but the list shows fewer of them: read twice, or one of two equal ones is gone. */
export function compare(list, box) {
  const out = { same: [], up: [], gone: [], unsure: [], twice: [], later: [], fresh: [], odd: [] }, free = new Map(), used = new Set(), done = new Set(), at = (m, k) => m.get(k) || m.set(k, []).get(k), dex = id => sp(id)?.dex; for (const e of box) at(free, `${dex(e.id)}|${e.cp}`).push(e);
  const pairs = []; for (const o of list.items) if (o.id && o.cp) for (const e of free.get(`${dex(o.id)}|${o.cp}`) || []) pairs.push([looksOff(o, e) + (e.id === o.id ? 0 : 3), o, e, list.t ? tagsOff(o, e) : 0]); const told = e => !!e.kg + !!e.mv?.some(Boolean) * 2 + !!e.cd + !e.ni * 2; pairs.sort((a, b) => a[0] - b[0] || a[3] - b[3] || told(b[2]) - told(a[2])); /* of two equal ones, the one that's known better stays */ for (const [w, o, e] of pairs) { if (w >= 6 || done.has(o) || used.has(e.u)) continue; done.add(o); used.add(e.u); out.same.push([o, e]); }
  /* Scanned again since then with a new CP: `was` still says what the list shows. And someone whose name was covered is known by now if exactly one in the box has that CP. */
  const claim = (o, e) => { done.add(o); used.add(e.u); out.same.push([o, e]); }, moved = box.filter(e => e.was && !used.has(e.u)); if (moved.length) for (const e of moved) { const o = list.items.find(o => !done.has(o) && o.id && o.cp === e.was[1] && dex(o.id) === dex(e.was[0]) && looksOff(o, e) < 6); if (o) claim(o, e); }
  for (const o of list.items) if (!done.has(o) && o.cp && (!o.id || o.hazy)) { const l = box.filter(e => e.cp === o.cp && !used.has(e.u)); if (l.length === 1 && (l[0].nw || l[0].kg) && (!o.sh || l[0].sh === o.sh)) claim(o, l[0]); }
  const open = []; for (const o of list.items) if (!done.has(o)) (o.id && o.cp && !o.hazy ? open : out.odd).push(o);
  /* What's left on both sides, by family: powered up, evolved or purified. Two that would fit equally well are never guessed. */
  const fam = new Map(), fk = id => DB.sp.get(id)?.family?.id || plain(id), left = box.filter(e => !used.has(e.u) && !e.nw), steps = [], twin = (a, b) => a.id === b.id && a.iv.join() === b.iv.join() && a.cp === b.cp; for (const e of left) if (covered(list, e.cp)) at(fam, fk(e.id)).push(e); /* only someone who's certainly not at the old CP anymore can have moved */ const chance = new Map(); for (const o of open) for (const e of o.od ? [] : fam.get(fk(o.id)) || []) { /* one that was there before, with this CP, isn't someone else powered up */ if (o.cp > e.cp || o.id !== e.id) chance.set(e.u, (chance.get(e.u) || 0) + 1); const g = grown(o, e); if (g) steps.push({ o, e, ...g, w: g.lv - e.lv + (o.id !== e.id ? 3 : 0) + looksOff(o, e) }); } steps.sort((a, b) => a.w - b.w); const torn = new Set();
  for (const s of steps) { if (done.has(s.o) || used.has(s.e.u)) continue; const rival = steps.some(x => x !== s && ((x.o === s.o && !used.has(x.e.u) && !twin(x.e, s.e)) || (x.e === s.e && !done.has(x.o) && !(x.o.cp === s.o.cp && x.o.id === s.o.id)))); if (rival || (!s.o.iv && chance.get(s.e.u) > 2)) { torn.add(s.e.u); continue; } /* any CP fits some level about once in 20 tries, so with many candidates one match proves nothing */ done.add(s.o); used.add(s.e.u); out.up.push(s); }
  for (const o of open) if (!done.has(o)) out.fresh.push(o); /* One of two look-alikes with the same CP is gone, and the list can't say which. */ const face = (e, iv) => `${e.id}|${e.cp}|${e.sh === 1}|${!!e.sy}|${!!e.lk}|${iv ? iv.join() : ''}`, alike = new Set(out.same.filter(([o]) => !o.iv || list.full).map(([o, e]) => face(e, o.iv))) /* put together from tags, two equal ones may have become one even with their IVs known */, blur = o => e => (o.cp ? o.cp === e.cp : o.near ? e.cp <= o.near[0] && e.cp >= o.near[1] : !whole(list) || (o.id && !o.hazy)) && (!o.id || o.hazy || dex(o.id) === dex(e.id)), maybe = [...out.odd.map(blur), ...(list.b || []).map(([hi, lo, d]) => e => e.cp <= hi && e.cp >= lo && (!d || d === dex(e.id)))], copy = e => [e.id, e.cp, e.hp, e.lv, e.iv.join(), e.sh === 1, !!e.sy].join('|'), here = new Map(out.same.map(([, e]) => [copy(e), e])), twinOf = e => { const t = here.get(copy(e)); return !t.cd || !e.cd || t.cd === e.cd || t.ni || e.ni; }; for (const e of box) if (!used.has(e.u)) (e.nw ? out.later : covered(list, e.cp) && here.has(copy(e)) && twinOf(e) && !list.full && !out.odd.some(o => o.cp ? o.cp === e.cp : dex(o.id) === dex(e.id)) ? out.twice : covered(list, e.cp) && !torn.has(e.u) && !alike.has(face(e)) && !(list.full && alike.has(face(e, e.iv))) && !maybe.some(f => f(e)) ? out.gone : out.unsure).push(e); return out;
}
/* What the list adds to an entry that's already known: only things it shows, nothing is ever cleared. */
const LOOKS = ['sy', 'lk', 'bb', 'mx', 'co', 'bg'];
function learn(e, o) { let n = 0; for (const k of LOOKS) if (o[k] && e[k] !== o[k] && !(k === 'co' && e.co)) { e[k] = o[k]; n = 1; } if (o.sh && !e.sh) { e.sh = o.sh; n = 1; } return learnMark(e, o) || n; }
/* A league mark nobody could make sense of (`lq`) still means: this one is for battles. */
export function learnMark(e, o) { if (!o.lb || e.lb || e.lq) return 0; const m = markFor(o, e.iv); if (m) e.lb = m; else e.lq = 1; return 1; }
/* What protects someone counts the moment the list is read, without waiting for a tap: a costume, a background, shiny, Lucky, Best Buddy, Max, a league mark. */
export function shield(e, o) { let n = learnMark(e, o); for (const k of LOOKS) if (o[k] && !e[k]) { e[k] = o[k]; n = 1; } return n; }
export const learns = (o, e) => !!learn({ ...e }, o);
/* What the recordings say about the tags of one Pokémon in the box. o: the same one in the list, done: tags that were seen in full. Those count either way; of the others only what was seen. */
export function tagsFrom(o, e, done) { const k = t => t.toLowerCase(), has = new Set((o.tg || []).map(k)), may = new Set((o.tm || []).map(k)), D = new Set(done.map(k)), out = (e.tg || []).filter(t => has.has(k(t)) || may.has(k(t)) || !D.has(k(t))); for (const t of o.tg || []) if (!out.some(x => k(x) === k(t))) out.push(t); return out; }
const retag = (e, o, done) => { if (!done || (!o.tg && !o.tm && !o.free)) return; const l = tagsFrom(o, e, done); if (l.length) e.tg = l; else delete e.tg; };
/* Writes the sure things into the box: new looks, new CPs, and new Pokémon whose IVs the name gave away. Returns what it did and the
   entries as they were. Nobody is removed here. */
export function apply(c, box, uid, at, done = null) { // done: the tags the list knows in full
  const was = [], add = []; let looks = 0; for (const [o, e] of c.same) { const old = { ...e }; if (learn(e, o)) { was.push(old); looks++; } }
  for (const { o, e, iv, lv } of c.up) { was.push({ ...e }); const moved = o.id !== e.id; Object.assign(e, { id: o.id, cp: o.cp, iv, lv, hp: hpAt(sp(o.id).baseStats, iv, lv) }); if (o.sh === 2) e.sh = 2; if (moved) delete e.kg; learn(e, o); retag(e, o, done); }
  for (const o of c.fresh) if (o.iv) { const lb = o.lb && markFor(o, o.iv), e = { u: uid(), id: o.id, cp: o.cp, hp: hpAt(sp(o.id).baseStats, o.iv, o.lv), iv: o.iv, lv: o.lv, sh: o.sh || 0, ni: 1, at }; for (const k of LOOKS) if (o[k]) e[k] = o[k]; if (lb) e.lb = lb; else if (o.lb) e.lq = 1; retag(e, o, done); add.push(e); }
  const gone = new Set((c.twice || []).map(e => e.u)); return { was, add, looks, cut: c.twice || [], box: [...add, ...box.filter(e => !gone.has(e.u))] };
}

/* ---------- whose IVs matter ---------- */
let stars = null;
/* 2: a real pick somewhere, 1: playable, 0: no league or raid wants it. Judged at its CP now, as everything it can still become. */
export function worth(o) {
  const memo = worth.m ||= new Map(), k = `${o.id}|${o.sh === 1}|${o.mx || 0}|${o.cp}`; if (memo.has(k)) return memo.get(k); stars ||= new Set([...raidTop()].flatMap(([, l]) => [...l])); if (o.mx || o.lb) return 2; let best = 0; const b0 = sp(o.id).baseStats, t = b => (b.atk + 13) * Math.sqrt((b.def + 13) * (b.hp + 13));
  for (const { id } of line(o.id)) { const sid = o.sh === 1 && DB.sp.has(id + '_shadow') ? id + '_shadow' : id, cp = o.cp * t(sp(id).baseStats) / t(b0); for (const j of jobs(sid)) if (j.tier > best && (j.cp === 10000 ? cp > 1500 || o.lk : cp <= j.cp * 1.02)) best = j.tier; if (stars.has(sid) || stars.has(id)) best = 2; for (const m of DB.megas.get(id) || []) for (const j of jobs(m)) if (j.tier > best && j.cp === 10000) best = j.tier; } memo.set(k, best); return best;
}
/* Searches that bring up exactly these in the game, as many at a time as one spoken phrase swipes through. */
export function finds(l, max = 100) { const out = []; for (let i = 0; i < l.length; i += max) { const p = l.slice(i, i + max); out.push({ n: p.length, s: `${[...new Set(p.map(o => sp(o.id).dex))].join(',')}&${[...new Set(p.map(o => 'cp' + o.cp))].join(',')}` }); } return out; }
/* The next ones to appraise, as one search that brings up nobody else. The game combines every species with every CP in a search, so one
   that would pull in someone who doesn't need it waits for a later search. wanted: in order, items: the whole list. n is what the game finds. */
export function pickBatch(wanted, items, max = 100) {
  const by = new Map(), want = new Set(wanted), dx = o => sp(o.id).dex, D = new Set(), C = new Set(), hits = new Set(), extra = new Set(); for (const o of items) if (o.id && o.cp) { const m = by.get(dx(o)) || by.set(dx(o), new Map()).get(dx(o)); (m.get(o.cp) || m.set(o.cp, []).get(o.cp)).push(o); }
  const pull = o => { const d = dx(o), out = new Set(), at = (x, c) => by.get(x)?.get(c)?.forEach(z => { if (!hits.has(z) && !extra.has(z)) out.add(z); }); at(d, o.cp); if (!D.has(d)) for (const c of C) at(d, c); if (!C.has(o.cp)) for (const x of D) at(x, o.cp); return out; };
  for (const strict of [1, 0]) for (const o of wanted) { if (hits.size + extra.size >= max || (!strict && hits.size > Math.min(max, wanted.length) * .6)) break; if (hits.has(o)) continue; const add = pull(o), bad = [...add].filter(z => !want.has(z)), own = bad.every(z => dx(z) === dx(o) && z.cp === o.cp); /* a twin with the same CP can't be left out */ if ((strict && !own) || hits.size + extra.size + add.size > max) continue; add.forEach(z => (want.has(z) ? hits : extra).add(z)); D.add(dx(o)); C.add(o.cp); }
  return { l: wanted.filter(o => hits.has(o)), n: hits.size + extra.size, extra: extra.size, s: `${[...D].join(',')}&${[...C].map(c => 'cp' + c).join(',')}` };
}
