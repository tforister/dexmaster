// The whole storage at a glance: the list as it was last read, what it says about the box, and what's left to do.
// Everything here is worked out once and remembered until the list or the box changes.
import { store } from './store.js';
import { sp } from './db.js';

import { storage, safeBatches, listBatches } from './boxlogic.js';
import { unpack, pack, compare } from './roster.js';
import { plan, could } from './plan.js';

export const listNow = () => { const l = store.list; if (!l) return null; if (listNow.of !== l) { listNow.of = l; listNow.v = { ...l, items: unpack(l.m) }; } return listNow.v; };
const stamp = () => store.box.length + '|' + (store.rev || 0) + '|' + store.box.reduce((n, e) => (n * 31 + e.cp + (e.sh || 0) + (e.sy || 0) * 3) | 0, 7);
let seen = { of: null, k: '' };
export function compareNow() { const l = listNow(); if (!l) return null; const k = stamp(); if (seen.of !== l || seen.k !== k) seen = { of: l, k, v: compare(l, store.box) }; return seen.v; }
/* Only numbers that leave one answer count as known: the name, the quick searches, or the CP alone. */
export const settle1 = o => { if (o.iv || !o.f) return !!o.iv; const { i, l } = could(o); if (i.length !== 1) return false; o.iv = [i[0] >> 8, i[0] >> 4 & 15, i[0] & 15]; o.lv = l[0] / 2 + 1; return true; };
storage.rest = () => { const c = compareNow(); return c ? [...c.fresh, ...c.odd] : []; };

/* The plan, in slices of a few milliseconds. ev: the verdicts on the box. null when something changed meanwhile: ask again. */
let done = { of: null, k: '' }, coming = null; const breathe = () => new Promise(ok => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); });
export const planReady = () => done.of === listNow() && done.k === stamp() ? done.v : null;
export async function planSoon(evalSoon) {
  if (planReady()) return done.v; if (coming) { await coming.catch(() => { }); if (planReady()) return done.v; }
  coming = (async () => { for (let go = 0; go < 4; go++) { const ev = await evalSoon(), l = listNow(), k = stamp(), c = compareNow(); if (!c) return null; const g = plan(c.fresh.filter(o => !o.iv), store.box, ev, store.settings); let r = { done: false }, t = performance.now(); while (!r.done) { r = g.next(); if (!r.done && performance.now() - t > 9) { await breathe(); if (listNow() !== l || stamp() !== k) break; t = performance.now(); } } if (r.done) { done = { of: l, k, v: r.value }; const n = spares(r.value).spare.length; if (store.list.s !== n) { store.list.s = n; store.save('list'); } /* Home shows it without working it all out again */ return r.value; } } return null; })();
  try { return await coming; } finally { coming = null; }
}
/* still: nothing changed that the plan depends on, so what was worked out stays valid. */
export function saveItems(items, total = listNow().total, still = false) { const v = listNow(); store.list = { ...store.list, total, n: items.length, m: pack(items) }; store.save('list'); if (still) { Object.assign(v, { items, total, n: items.length }); listNow.of = store.list; listNow.v = v; } }
/* Let go in the game: they leave the list too. Nobody else was waiting for them. */
export function dropFromList(items) { const l = listNow(), s = new Set(items), left = l.items.filter(o => !s.has(o)), c = compareNow(), ok = planReady(); saveItems(left, l.total ? l.total - (l.items.length - left.length) : null, true); c.fresh = c.fresh.filter(o => !s.has(o)); if (ok) { items.forEach(o => ok.delete(o)); store.list.s = spares(ok).spare.length; store.save('list'); } }
/* Transferred: out of the box (by u) and out of the list, where they'd otherwise come back as unknown. items: some that were only in the list. */
export function letGo(us, items = []) {
  const s = new Set(us), go = new Set(items), c = compareNow(); if (c && s.size) for (const [o, e] of c.same) if (s.has(e.u)) go.add(o); if (go.size) dropFromList([...go]);
  if (s.size) { store.box = store.box.filter(e => !s.has(e.u)); store.rev = (store.rev || 0) + 1; store.save('box'); } return s.size + items.length;
}
/* Everyone who can go without an appraisal, and who'd be better traded: [[item, why]…], or null while the plan isn't ready. */
export function spares(p = planReady()) { if (!p) return null; const of = v => [...p].filter(([o, x]) => x.v === v && !o.own).sort((a, b) => sp(a[0].id).dex - sp(b[0].id).dex || a[0].cp - b[0].cp); return { spare: of('spare'), trade: of('trade') }; }
/* A changed CP or species, or a new entry, after the list was read: the entry remembers it until the list is read again. */
export const since = (e, was) => { if (!store.list) return; if (!was) e.nw = 1; else if ((was[0] !== e.id || was[1] !== e.cp) && !e.was && !e.nw) e.was = was; };
export const settleAll = () => { let n = 0; for (const e of store.box) if (e.nw || e.was) { delete e.nw; delete e.was; n++; } if (n) store.save('box'); };
/* The searches for everyone who goes. l: entries of the box, P: items that were only in the list, c: compareNow().
   Each search can find at most n Pokémon, all of them leaving: { n, s, items, us }. left: how many share their numbers with someone who stays.
   Those without IVs come first. Their HP isn't known, so their search may also bring up entries of the box that go anyway. */
export function goBatches(l, P, box, c) {
  const set = new Set(l), pick = new Set(P), with1 = new Set(), B1 = listBatches(P, [...box.filter(e => !set.has(e)), ...(c?.odd || []), ...(c?.fresh || []).filter(o => !pick.has(o))]), parts = s => s.split('&').map(x => new Set(x.split(','))), count = s => { const [d, q, h] = parts(s), f = o => d.has(String(sp(o.id).dex)) && q.has('cp' + o.cp) && (!h || !o.hp || h.has('hp' + o.hp)); return P.filter(f).length + l.filter(f).length; }; // one search may also find someone of a later one
  const all = B1.batches.map(b => { const [d, q] = parts(b.s), us = l.filter(e => !with1.has(e) && d.has(String(sp(e.id).dex)) && q.has('cp' + e.cp)); us.forEach(e => with1.add(e)); return { n: count(b.s), s: b.s, items: b.l, us }; });
  const A = safeBatches(l.filter(e => !with1.has(e)), box, 30, c ? [...c.fresh, ...c.odd] : []), out = new Set(A.twins); for (const b of A.batches) { const [d, q, h] = parts(b.s), us = l.filter(e => !with1.has(e) && !out.has(e) && d.has(String(sp(e.id).dex)) && q.has('cp' + e.cp) && h.has('hp' + e.hp)); us.forEach(e => with1.add(e)); all.push({ n: count(b.s), s: b.s, items: [], us }); }
  return { all, left: B1.twins.length + A.twins.length };
}
