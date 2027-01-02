// The whole account, tag by tag: what the Tags tab says, who was seen in which tag, and everyone put together into one list.
// Recordings come in pieces. Each opened tag is a visit: { g, of, at, l } with the tag's name, how many the game says it has, the day and the Pokémon.
// g is '' for the search that finds everyone without a tag, '*' for the whole list, and null when it isn't clear which tag it was.
import { sp } from './db.js';
import { ivSum } from './boxlogic.js';
import { could } from './plan.js';
import { asPart, pack, unpack } from './roster.js';

/* Two tags the game has by itself. They protect whoever is in them, but nobody can rename them or search for them by name. */
export const SYSTEM = /^(favorites?|remote trade)$/i;
const key = t => t.toLowerCase().replace(/[^a-z0-9*&]/g, ''), digits = t => t.replace(/\D/g, '');
function alike(a, b) { if (a === b) return 1; const g = s => { const o = new Map(); for (let i = 0; i < s.length - 1; i++) o.set(s.slice(i, i + 2), (o.get(s.slice(i, i + 2)) || 0) + 1); return o; }, A = g(a), B = g(b); let c = 0; A.forEach((n, k) => { c += Math.min(n, B.get(k) || 0); }); return 2 * c / (a.length + b.length - 2 || 1); }
/* Which of the trainer's tags a piece of text is. A name with a number in it has to fit exactly: IV96 and IV98 are one blurred stroke apart. One wrong sign is fine only when
   no other tag is as close. */
const star = t => t.trim().replace(/^4 ?[*%"'°•´`’”]$/, '4*'), off = (a, b) => a.length !== b.length ? 9 : [...a].filter((c, i) => c !== b[i]).length;
export function tagIn(t, known) {
  const k = key(star(t)); if (!k) return null; const x = known.find(n => key(n) === k); if (x) return x; if (k.length < 4) return null; const near = known.filter(n => digits(n) && off(key(n), k) === 1); if (near.length) return near.length === 1 ? near[0] : null; if (/\d/.test(k)) return null;
  let best = null; for (const n of known) { const q = key(n); if (q.length < 4 || digits(q)) continue; const s = alike(k, q); if (s >= .72 && (!best || s > best.s)) best = { n, s }; } return best?.n || null;
}
/* A name the tab shows that the app has never seen. Something that's one sign away from a tag it knows is that tag, read badly. */
export const newTag = (t, known) => { const n = star(t), k = key(n); return k.length > 1 && !tagIn(n, known) && !known.some(x => off(key(x), k) === 1) ? n : null; };
const most = l => { const m = new Map(); for (const x of l) m.set(x, (m.get(x) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; };

/* Which tag was open? texts: what stood above the Pokémon, n: how many were seen, counts: { tag: how many the tab says }.
   The name decides, then the number in the header, then how many there were, if only one tag has that many. */
export function whichTag(texts, n, counts, known, seen = new Set(), guess = true) { // guess: may the number alone decide?
  const names = [...new Set([...Object.keys(counts), ...known])], hits = [], nums = []; let free = 0, weak = 0, all = null;
  for (const raw of texts) {
    const t = raw.trim(), whole = /(\d{2,5})\s*\/\s*(\d{3,5})/.exec(t); if (whole && +whole[1] <= +whole[2]) { all = +whole[1]; continue; } const m = /\((\d{1,4})\)/.exec(t); if (m) { nums.push(+m[1]); continue; }
    /* “!#” is too little for the text reader, which makes “wu” or nothing of it. In a round through the tags nobody searches for anything else that short. */
    const bar = t[0] === '⌕'; if (bar && !t.includes('#') && t.length > 1 && t.replace(/[^\p{L}\p{N}*]/gu, '').length < 4 && !/\d/.test(t) && !tagIn(t, names)) { weak++; continue; }
    const at = t.indexOf('#'); if (at >= 0) { const rest = t.slice(at + 1).trim(); if (!rest || /^[&,]/.test(rest)) free++; else { const g = tagIn(rest.split(/[&,]/)[0], names); if (g) hits.push(g, g); } continue; }
    if (/^(tags?|pok.mon|eggs?|search|show evolution.*|\d+\s*\/\s*\d+)$/i.test(t)) continue; const g = tagIn(t, names); if (g) hits.push(g); else if (/^\d{1,4}$/.test(t)) nums.push(+t);
  }
  const g = most(hits), of = most(nums); if (free && free >= hits.length / 2) return { g: '', of, how: 'name' }; if (g) return { g, of: of ?? counts[g] ?? null, how: 'name' }; if (weak > 1 && of !== null && !Object.values(counts).includes(of)) return { g: '', of, how: 'name' };
  if (!guess) return { g: all && n > 60 ? '*' : null, of: all && n > 60 ? all : of, how: null }; const fits = v => Object.keys(counts).filter(k => counts[k] === v && !seen.has(k)), a = of === null ? [] : fits(of), b = n > 1 ? fits(n) : []; if (a.length === 1) return { g: a[0], of, how: 'count' }; if (of === null && b.length === 1) return { g: b[0], of: n, how: 'count' };
  if (all && n > 60) return { g: '*', of: all, how: 'name' }; return { g: null, of, how: null };
}

/* One recording, cut into visits. Stretches that only broke off because the list moved too fast belong together, and so do two in a row that carry on downward under the
   same header. Nothing is thrown away: what can't be named comes back with g null and asks the trainer. */
export function visits(r, counts, known, at, seen = new Set()) {
  const cuts = [{ at: 0, ...(r.head || {}), off: 1 }, ...r.gaps.filter(g => g.at > 0)], out = []; let v = null;
  cuts.forEach((c, i) => { const to = cuts[i + 1]?.at ?? r.items.length, items = r.items.slice(c.at, to); if (!items.length) return; const cp = items.find(o => o.cp)?.cp || 0, texts = c.texts || [], on = v && !c.tab && (!c.off || (cp && cp <= v.low * 1.02 && !texts.some(t => /\(\d+\)|#/.test(t)))); if (!on) out.push(v = { items: [], gaps: [], texts: [], low: 1e9 }); else v.gaps.push({ at: v.items.length }); v.items.push(...items); v.texts.push(...texts); v.low = Math.min(v.low, ...items.map(o => o.cp || 1e9)); });
  /* The names first. Only then may a number decide, among the tags that are still missing. */
  const first = out.map(v => whichTag(v.texts, v.items.length, counts, known, seen, false)); first.forEach(w => { if (w.g !== null) seen.add(w.g); });
  return out.map((v, i) => { let w = first[i]; if (w.g === null) { w = whichTag(v.texts, v.items.length, counts, known, seen); if (w.g !== null) seen.add(w.g); } const p = asPart({ items: v.items, gaps: v.gaps, total: w.of }); return { ...w, at, l: pack(p.items) }; });
}

/* ---------- putting it together ---------- */
const sure = o => o.id && o.cp && !o.hazy, kin = o => o.id + '|' + o.cp, mark = o => /^[LGUM]/.exec(o.lb || '')?.[0];
/* Could these two readings be the same Pokémon? Shiny, Shadow, Lucky and Max never change from one tag to the next, and neither do its IVs. */
const clash = (a, b) => !!a.sy !== !!b.sy || (a.sh || 0) !== (b.sh || 0) || !!a.lk !== !!b.lk || !!a.mx !== !!b.mx || (a.iv && b.iv && a.iv.join() !== b.iv.join()) || (mark(a) && mark(b) && mark(a) !== mark(b)) || (a.co && b.co && a.co !== b.co);
/* Two that are alike in everything, one tagged IV96 and one IV98, are two Pokémon and not one with both tags, as long as both can have that CP. Two Cherubi with CP 403 were counted as one
   before 6.9.3, and the audit wanted a tag off each of them. */
const sums = o => new Set(Array.from(could({ id: o.id, cp: o.cp, lk: o.lk, sh: o.sh }).i, v => (v >> 8) + (v >> 4 & 15) + (v & 15)));
const twoOf = (o, tg, g) => { const n = ivSum(g || ''); if (!n || !sure(o)) return false; const l = tg.map(ivSum).filter(v => v && v !== n); if (!l.length) return false; const S = sums(o); return S.has(n) && l.some(v => S.has(v)); };
/* The same for a list that was put together before that: whoever has two such tags becomes two, as long as the game says there are more. What else they're tagged with could belong to either one. */
export function apart(items, total) { let n = items.length; if (!total || n >= total) return items; const out = []; for (const o of items) { const iv = (o.tg || []).filter(ivSum), S = iv.length > 1 && sure(o) ? sums(o) : null, can = S ? iv.filter(t => S.has(ivSum(t))) : []; if (can.length < 2 || n + can.length - 1 > total) { out.push(o); continue; } const rest = o.tg.filter(t => !can.includes(t)), tm = [...new Set([...(o.tm || []), ...rest])]; for (const t of can) { const x = { ...o, tg: [t] }; if (tm.length) x.tm = tm; else delete x.tm; out.push(x); } n += can.length - 1; } if (n === items.length) return items; out.forEach((o, i) => { o.i = i; }); return out; }
const fill = (a, b) => { for (const k of ['co', 'bg', 'bb', 'iv', 'lv', 'lb']) if (b[k] && (!a[k] || (k === 'lb' && a.lb[0] === '?'))) a[k] = b[k]; };
/* The same tag recorded twice: whoever either one shows, as often as the one that shows more. */
export function both(a, b) { const have = new Map(), out = a.slice(); for (const o of a) have.set(kin(o), (have.get(kin(o)) || 0) + 1); const n = new Map(); for (const o of b) { const k = kin(o); n.set(k, (n.get(k) || 0) + 1); if (sure(o) && n.get(k) > (have.get(k) || 0)) out.push(o); } return out.sort((x, y) => (y.cp || 0) - (x.cp || 0)); }

/* Everyone in all the visits, once each, with the tags they were seen in (tg). Two look-alikes with the same CP can't always be told apart: a tag that might be the other
   one's is noted on both (tm), so it protects both. Someone without a tag is never someone with one. total: what the game says there are. */
export function unite(V, total = null) {
  const by = new Map(), dim = [], list = V.filter(v => v.g !== null).map(v => ({ g: v.g, l: v.items })); for (const [i, v] of list.entries()) for (const o of v.l) { if (!sure(o)) { dim.push({ i, o }); continue; } const k = kin(o), m = by.get(k) || by.set(k, new Map()).get(k); (m.get(i) || m.set(i, []).get(i)).push(o); }
  const out = [], slots = new Map(); for (const [k, m] of by) {
    const S = []; slots.set(k, S); for (const [i, l] of [...m].sort((a, b) => (list[b[0]].g === '*') - (list[a[0]].g === '*') || b[1].length - a[1].length || a[0] - b[0])) {
      const g = list[i].g, used = new Set(), fits = o => S.filter(s => !used.has(s) && !clash(s.o, o) && !twoOf(s.o, s.tg, g) && !(g === '' ? s.tg.length : g !== '*' && s.free)), rest = new Set(l.flatMap(fits));
      for (const o of l) { const can = fits(o); let s = can.find(s => s.o.lb && s.o.lb === o.lb) || can[0]; if (!s) { s = { o: { ...o }, tg: [], tm: [], free: false, at: new Set() }; S.push(s); } used.add(s); s.at.add(i); fill(s.o, o); if (g === '') { s.free = true; s.tm = []; } else if (g !== '*') s.tg.push(g); }
      if (g && g !== '*') for (const s of rest) if (!used.has(s) && !s.free) s.tm.push(g); // it might be this one that has the tag
    } out.push(...S); }
  /* Too many: the same one was read differently in two tags. Those never stand side by side in one. */
  let many = total ? out.length - total : 0; if (many > 0) for (const last of [false, true]) for (const S of slots.values()) for (let a = 0; a < S.length && many > 0; a++) for (let b = S.length - 1; b > a && many > 0; b--) { const x = S[a], y = S[b]; if (y.gone || [...y.at].some(i => x.at.has(i)) || x.gone || x.free !== y.free || x.o.sh !== y.o.sh || (!last && y.tg.some(t => twoOf(x.o, x.tg, t)))) continue; x.tg.push(...y.tg); x.tm.push(...y.tm); y.at.forEach(i => x.at.add(i)); fill(x.o, y.o); if (y.o.sy) x.o.sy = 1; if (y.o.lk) x.o.lk = 1; y.gone = 1; many--; }
  const all = out.filter(s => !s.gone), lost = new Map(); /* Covered by a button in this tag, but clear in another one: if only one fits, that's who it is. */
  const odd = [], late = [], fit = g => g && g !== '*' ? [g] : []; for (const { i, o } of dim) {
    const g = list[i].g, [hi, lo] = o.cp ? [o.cp, o.cp] : o.near || [99999, 0], c = all.filter(s => s.o.cp <= hi && s.o.cp >= lo && !s.at.has(i) && !twoOf(s.o, s.tg, g) && !(g === '' ? s.tg.length : g !== '*' && s.free)), kind = o.id ? c.filter(s => sp(s.o.id).dex === sp(o.id).dex) : [], one = kind.length === 1 ? kind[0] : !o.id && c.length === 1 ? c[0] : null;
    if (one) { one.at.add(i); one.tg.push(...fit(g)); if (g === '') one.free = true; continue; } const same = odd.find(s => !s.at.has(i) && (o.cp ? s.o.cp === o.cp && (s.o.id === o.id || !o.id || !s.o.id) : o.id && s.o.id === o.id && !s.o.cp && s.o.near && !clash(s.o, o) && hi - lo < hi * .05 && s.o.near[0] > lo && s.o.near[1] < hi)); if (same) { same.at.add(i); same.tg.push(...fit(g)); continue; }
    const n = { o: { ...o, hazy: 1 }, tg: fit(g), tm: [], free: g === '', at: new Set([i]) }; if (!c.length) odd.push(n); else { lost.set(g, (lost.get(g) || 0) + 1); if (c.length < 6) (kind.length ? kind : c).forEach(s => s.tm.push(...fit(g))); if (!kind.length) late.push(n); } }
  for (const n of late) if (total && all.length + odd.length < total) odd.push(n); // somebody nobody else accounts for, as long as the game says there are more
  const items = [...all, ...odd].map(s => ({ ...s.o, ...(s.tg.length ? { tg: [...new Set(s.tg)], tag: 1 } : {}), ...(s.tm.some(t => !s.tg.includes(t)) ? { tm: [...new Set(s.tm.filter(t => !s.tg.includes(t)))] } : {}), ...(s.free && !s.tg.length ? { free: 1 } : {}) })); /* blur: where somebody was covered. Anyone in the box who could be that one isn't gone. */ const blur = [...new Set(dim.map(({ o }) => [o.cp || o.near?.[0] || 99999, o.cp || o.near?.[1] || 0, o.id && !o.hazy ? sp(o.id).dex : 0].join()))].map(t => t.split(',').map(Number)); return { items: items.sort((a, b) => (b.cp || 0) - (a.cp || 0)), lost, blur };
}

/* ---------- how far it is ---------- */
export const blank = () => ({ at: null, total: null, c: {}, v: [] });
export const seenIn = (acct, g) => acct.v.find(v => v.g === g) || null;
/* A new visit replaces an older one of the same tag when it shows as many or the tag has changed since. Otherwise the two are put together. */
export function addVisit(acct, v) { const i = acct.v.findIndex(x => x.g !== null && x.g === v.g); if (i < 0) { acct.v.push(v); return; } const was = acct.v[i]; if (was.how === 'count' && v.how === 'name') { was.g = null; was.how = null; acct.v.push(v); return; } /* that one was only guessed from its number */ const of = v.of ?? acct.c[v.g] ?? null; acct.v[i] = v.l.length >= was.l.length || was.at !== v.at || (was.of && of && was.of !== of) || (of && v.l.length >= of) ? v : { ...v, of: of ?? was.of, l: pack(both(unpack(v.l), unpack(was.l))) }; }
/* One line per tag: n: its name, of: how many the game has, got: how many were seen, ok: all of them. Tags nobody is in need no recording. */
export function progress(acct) {
  const names = [...new Set([...Object.keys(acct.c), ...acct.v.map(v => v.g).filter(g => g && g !== '*')])], rows = names.map(n => { const v = seenIn(acct, n), of = acct.c[n] ?? v?.of ?? null, got = v?.l.length || 0; return { n, of, got, ok: of === 0 || (!!v && (of === null ? true : Math.abs(got - of) <= (of > 60 ? Math.round(of * .01) : 0))), far: of !== null && got > of }; }), f = seenIn(acct, ''), all = seenIn(acct, '*');
  const ask = acct.v.filter(v => v.g === null), u = unite(acct.v.map(v => ({ g: v.g, items: unpack(v.l) })), acct.total), n = u.items.length, tags = rows.filter(r => r.ok).length, free = { got: f?.l.length || 0, of: f?.of ?? null, ok: !!f && (f.of === null || f.l.length >= f.of - Math.round(f.of * .01)) };
  return { rows, free, all: all ? { got: all.l.length, of: all.of } : null, tags, n, total: acct.total, items: u.items, lost: u.lost, blur: u.blur, ask, done: (free.ok || (!!all && all.l.length >= (all.of || 1e9) * .99)) && rows.length > 0 && (acct.total ? n >= acct.total * (rows.every(r => r.ok) && !ask.length ? .985 : .995) : rows.every(r => r.ok) && !ask.length), left: rows.filter(r => !r.ok) }; // a few look-alikes are counted as one, hence not quite all
}
/* What's left over. When every tag has been seen and one recording nobody could name holds just as many as are still missing, with hardly anyone who's in a tag, those are the ones without a tag.
   The same recording added twice counts once. Returns whether anything changed. */
export function guessRest(acct) {
  const ks = v => new Set(unpack(v.l).filter(sure).map(kin)), same = (a, b) => { let n = 0; for (const k of a) if (b.has(k)) n++; return n; }; let changed = false;
  const open = () => acct.v.filter(v => v.g === null), drop = v => { acct.v.splice(acct.v.indexOf(v), 1); changed = true; };
  if (!seenIn(acct, '') && acct.total && open().length) { const T = acct.v.filter(v => v.g && v.g !== '*'), n = unite(T.map(v => ({ g: v.g, items: unpack(v.l) })), null).items.length, tagged = new Set(T.flatMap(v => [...ks(v)])); for (const v of open()) { const mine = ks(v), ok = Math.abs(n + v.l.length - acct.total) <= Math.max(2, acct.total * .015); if (v.l.length && ok && same(mine, tagged) <= mine.size * .3 && (v.of === null || Math.abs(v.of - v.l.length) <= Math.max(1, v.of * .01))) { v.g = ''; v.how = 'rest'; changed = true; break; } } }
  for (const v of open()) { const mine = ks(v); if (mine.size > 1 && acct.v.some(w => w !== v && (w.g !== null || acct.v.indexOf(w) < acct.v.indexOf(v)) && w.g !== '*' && Math.abs(w.l.length - v.l.length) <= Math.max(1, v.l.length * .03) && same(mine, ks(w)) >= mine.size * .97)) drop(v); } return changed;
}
/* Everyone seen, as the storage list keeps them. full: each tag and the ones without a tag were seen from end to end, so that's everybody, even if two look-alikes were counted as one.
   d: the tags that were seen in full, gone: the ones the game doesn't have anymore. A handful too many is a misread CP, never a new Pokémon, so the ones that stand in no tag for sure go last. */
export function asList(p, at, r, gone = []) { let items = p.items.map(o => o.tg || o.tm || o.free ? o : { ...o, tm: ['?'] }); /* seen in the whole list, but in no tag for sure and not among those without one */ if (p.total && items.length > p.total) { const extra = items.length - p.total, weak = new Set(items.filter(o => !sure(o)).slice(-extra)); items = items.filter(o => !weak.has(o)); } const names = [...new Set(items.flatMap(o => [...(o.tg || []), ...(o.tm || [])]))], top = items.find(o => o.cp)?.cp || 0; return { at, r, total: p.total, n: items.length, sorted: true, spans: [[top + 1, 0]], t: names, d: [...p.rows.filter(r => r.ok).map(r => r.n), ...gone], full: 1, ...(p.blur?.length ? { b: p.blur } : {}), m: pack(items, names) }; }
