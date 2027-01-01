// The whole storage at a glance: the list as it was last read, what it says about the box, and what's left to do.
// Everything here is worked out once and remembered until the list or the box changes.
import { store } from './store.js';

import { storage } from './boxlogic.js';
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
  coming = (async () => { for (let go = 0; go < 4; go++) { const ev = await evalSoon(), l = listNow(), k = stamp(), c = compareNow(); if (!c) return null; const g = plan(c.fresh.filter(o => !o.iv), store.box, ev, store.settings); let r = { done: false }, t = performance.now(); while (!r.done) { r = g.next(); if (!r.done && performance.now() - t > 9) { await breathe(); if (listNow() !== l || stamp() !== k) break; t = performance.now(); } } if (r.done) { done = { of: l, k, v: r.value }; return r.value; } } return null; })();
  try { return await coming; } finally { coming = null; }
}
/* still: nothing changed that the plan depends on, so what was worked out stays valid. */
export function saveItems(items, total = listNow().total, still = false) { const v = listNow(); store.list = { ...store.list, total, n: items.length, m: pack(items) }; store.save('list'); if (still) { Object.assign(v, { items, total, n: items.length }); listNow.of = store.list; listNow.v = v; } }
/* Let go in the game: they leave the list too. Nobody else was waiting for them. */
export function dropFromList(items) { const l = listNow(), s = new Set(items), left = l.items.filter(o => !s.has(o)), c = compareNow(), ok = planReady(); saveItems(left, l.total ? l.total - (l.items.length - left.length) : null, true); c.fresh = c.fresh.filter(o => !s.has(o)); if (ok) items.forEach(o => ok.delete(o)); }
