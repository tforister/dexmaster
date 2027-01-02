// The whole storage at a glance: the list as it was last read, what it says about the box, and what's left to do.
// Everything here is worked out once and remembered until the list or the box changes.
import { store } from './store.js';
import { sp, isElite, bare } from './db.js';

import { storage, allowed, tagGuard, plainTag, role, BATTLE, renameTags } from './boxlogic.js';
import { unpack, pack, compare, undouble } from './roster.js';
import { plan, could } from './plan.js';
import { apart } from './account.js';

/* Reader 2 took small, pale Pokémon such as Klefki for a Pheromosa, which covers next to nothing of its picture either. Unless the box or a league mark confirms one, it isn't clear who it is. */
export function faint(items, box) { let n = 0; for (const o of items) if (o.id === 'pheromosa' && !o.hazy && !o.lb && !box.some(e => e.id === o.id && e.cp === o.cp)) { o.hazy = 1; n++; } return n; }
export const listNow = () => { const l = store.list; if (!l) return null; if (listNow.of !== l) { listNow.of = l; listNow.v = { ...l, items: unpack(l.m, l.t) }; if (l.total && l.m.length > l.total && !l.u) { const r = undouble(listNow.v.items, l.total, store.box); store.list = listNow.of = { ...l, u: 1, n: r.items.length, m: pack(r.items, l.t) }; listNow.v = { ...store.list, items: r.items }; store.save('list'); } /* saved by 6.7 or earlier, with rows counted twice */ const v = listNow.v; if (l.full) { const two = apart(v.items, l.total); if (two !== v.items) { store.list = listNow.of = { ...store.list, n: two.length, m: pack(two, l.t) }; listNow.v = { ...store.list, items: two }; store.save('list'); } } /* before 6.9.3: a 96 and a 98 with the same CP counted as one */ if (l.r === 2) { faint(listNow.v.items, store.box); store.list = listNow.of = { ...store.list, r: READER, m: pack(listNow.v.items, l.t) }; listNow.v = { ...store.list, items: listNow.v.items }; store.save('list'); } } return listNow.v; };
const stamp = () => store.box.length + '|' + (store.rev || 0) + '|' + store.box.reduce((n, e) => (n * 31 + e.cp + (e.sh || 0) + (e.sy || 0) * 3) | 0, 7);
/* Lists read before 6.7 lost some of the league marks in names without a word, so nobody is let go on the strength of one. */
export const LIST = 2, READER = 3, stale = () => !!store.list && !(store.list.r >= LIST), listed = () => stale() ? 0 : store.list?.s || 0; // listed: how many can go that were only seen in the list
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
/* The keys of what was seen (js/seen.js) of everyone who's still in the list or in the round through the tags. */
export const keysNow = () => [...(store.list?.m || []), ...(store.acct?.v || []).flatMap(v => v.l)].map(t => t.split('|')[8]).filter(Boolean);
/* still: nothing changed that the plan depends on, so what was worked out stays valid. */
export function saveItems(items, total = listNow().total, still = false) { const v = listNow(); store.list = { ...store.list, total, n: items.length, m: pack(items, store.list.t) }; store.save('list'); if (still) { Object.assign(v, { items, total, n: items.length }); listNow.of = store.list; listNow.v = v; } }
/* A tag put on or taken off in the game, noted here too. xs: entries and ones that are only in the list. */
export function setTag(xs, t, on) { const l = listNow(), mine = new Set(xs), flip = x => { const r = (x.tg || []).filter(y => y.toLowerCase() !== t.toLowerCase()); if (on) r.push(t); if (r.length) x.tg = r; else delete x.tg; if (x.tm) x.tm = x.tm.filter(y => y.toLowerCase() !== t.toLowerCase()); }; for (const x of xs) flip(x); if (l) { for (const [o, e] of compareNow()?.same || []) if (mine.has(e) && (o.tg || o.tm || o.free)) flip(o); if (on && l.t && !l.t.includes(t)) store.list.t = l.t = [...l.t, t]; saveItems(l.items, l.total, true); } }
/* Remembers the tags of these, here and in the list. Calling what it returns puts them back. */
export function keepTags(xs) { const mine = new Set(xs), l = [...mine, ...(compareNow()?.same || []).filter(([, e]) => mine.has(e)).map(([o]) => o)].map(x => [x, x.tg, x.tm]); return () => { for (const [x, a, b] of l) { if (a) x.tg = a; else delete x.tg; if (b) x.tm = b; else delete x.tm; } const n = listNow(); if (n) saveItems(n.items, n.total, true); store.save('box'); }; }
/* The same tags under a new name, everywhere they're kept. */
export function rename(map) { store.settings.tags = renameTags(map, store.settings.tags, store.box); const to = new Map(Object.entries(map).map(([a, b]) => [a.toLowerCase(), b])), l = store.list; for (const k of ['t', 'd']) if (l?.[k]) store.list = { ...store.list, [k]: l[k].map(t => to.get(t.toLowerCase()) || t) }; if (to.has((store.settings.newTag || '').toLowerCase())) store.settings.newTag = to.get(store.settings.newTag.toLowerCase()); store.save('settings', 'box', 'list'); }
/* Let go in the game: they leave the list too. Nobody else was waiting for them. */
export function dropFromList(items) { const l = listNow(), s = new Set(items), left = l.items.filter(o => !s.has(o)), c = compareNow(), ok = planReady(); saveItems(left, l.total ? l.total - (l.items.length - left.length) : null, true); c.fresh = c.fresh.filter(o => !s.has(o)); if (ok) { items.forEach(o => ok.delete(o)); store.list.s = spares(ok).spare.length; store.save('list'); } }
/* Transferred: out of the box (by u) and out of the list, where they'd otherwise come back as unknown. items: some that were only in the list. */
export function letGo(us, items = []) {
  const s = new Set(us), go = new Set(items), c = compareNow(); if (c && s.size) for (const [o, e] of c.same) if (s.has(e.u)) go.add(o); if (go.size) dropFromList([...go]);
  if (s.size) { store.box = store.box.filter(e => !s.has(e.u)); store.rev = (store.rev || 0) + 1; store.save('box'); } return s.size + items.length;
}
/* Everyone who can go without an appraisal, and who'd be better traded: [[item, why]…], or null while the plan isn't ready. */
export function spares(p = planReady()) { if (!p) return null; if (stale()) return { spare: [], trade: [] }; const of = v => [...p].filter(([o, x]) => x.v === v && !o.own).sort((a, b) => sp(a[0].id).dex - sp(b[0].id).dex || a[0].cp - b[0].cp); return { spare: of('spare'), trade: of('trade') }; }
/* Spare Legendaries and Ultra Beasts, by the trainer's rule: of each, the six with the highest CP stay and two more to trade, the ones caught first because they turn Lucky
   more easily. So does every one with 96% or more. R: an entry's verdict, T: spare ones that were only seen in the list. { stay: how many that are, extra: [entries and items] } */
export function legends(box, R, T = [], six = 6, two = 2) {
  const by = new Map(); for (const x of [...box, ...T]) if (rare(x) && x.sh !== 1) (by.get(x.id) || by.set(x.id, []).get(x.id)).push(x); const only = new Set(T), fine = x => x.iv && x.iv[0] + x.iv[1] + x.iv[2] > 42, spare = x => only.has(x) || !!R(x)?.swap, extra = []; let stay = 0;
  for (const g of by.values()) { const top = new Set(g.slice().sort((a, b) => b.cp - a.cp).slice(0, six)), left = g.filter(x => spare(x) && !top.has(x) && !fine(x)).sort((a, b) => (a.cd || '9') < (b.cd || '9') ? -1 : (a.cd || '9') > (b.cd || '9') ? 1 : b.cp - a.cp); stay += g.filter(x => spare(x) && (top.has(x) || fine(x))).length + Math.min(two, left.length); extra.push(...left.slice(two)); }
  return { stay, extra };
}
/* A changed CP or species, or a new entry, after the list was read: the entry remembers it until the list is read again. */
export const since = (e, was) => { if (!store.list) return; if (!was) e.nw = 1; else if ((was[0] !== e.id || was[1] !== e.cp) && !e.was && !e.nw) e.was = was; };
export const settleAll = () => { let n = 0; for (const e of store.box) if (e.nw || e.was) { delete e.nw; delete e.was; n++; } if (n) store.save('box'); };
/* ---------- one search for everyone who goes ---------- */
/* In the game “,” (or) comes before “&” (and), so a search is a list of conditions that all have to hold. “If it's a Pidgey, its CP is
   one of these” is the condition !16,cp52,cp310. One of those per species, and the species themselves at the end, find exactly the ones
   that go and nobody else, however many there are. END matches nobody. It's there to be seen: the game's search bar shows the end of
   what was pasted, so if END isn't there, part of the search is missing and it would find far too many.
   l: entries of the box that go, P: items that were only in the list, stay: everyone else, as { id, cp, hp }, without id when it isn't clear. */
export const END = '000'; // a number nobody has. Even cut short it finds nobody, unlike a letter: “z” alone would bring up every Zubat
const dexOf = o => sp(o.id).dex, tops = o => { const a = [...o.iv].sort((x, y) => x - y); return a[0] > 10 && a[2] === 15; };
/* What the game itself keeps out of every transfer search, whatever the app believes: one of a kind, and anything with a tag that wasn't allowed to go. */
export const SAFE = '&!dynamax&!gigantamax&!4*&!@special&!xxl&!shiny&!costume&!background&!specialbackground&!locationbackground&!favorite&!lucky&!legendary&!mythical&!ultrabeasts&0-2attack,0-2defense,0-2hp,!4attack&0-2attack,0-2defense,0-2hp,!4defense&0-2attack,0-2defense,0-2hp,!4hp'; // the last three: nobody who could be a 96, a 98 or perfect, all with 11 or more in everything and a 15 somewhere
/* Why the big search would pass over an entry of the box. A tag that wasn't allowed to go protects it. The others get an exact search of their own, one that knows their HP too. @special also covers Frustration and Return, so Shadow and purified ones belong there. */
const rare = o => sp(o.id).tags?.some(t => /^(legendary|mythical|ultrabeast)$/.test(t)), war = x => !!(x.lb || x.lq || (x.tg || []).some(t => BATTLE.test(t))), held = (e, ok) => war(e) ? 'own' : (e.tg || []).some(t => !ok.has(t.toLowerCase()) && !(e.sh === 1 && role(t) === 'shadow')) ? 'tag' : tops(e) || e.nw || e.sh || e.sy || e.lk || e.co || e.bg || e.lb || e.lq || e.bb || rare(e) || (e.mv || []).some(m => m && isElite(e.id, m)) ? 'own' : null;
/* The conditions, one or more per species. others: 'species|CP' → { hp: of those who stay, any: someone's HP isn't known }, blind: CPs of Pokémon nobody could make out. */
function conditions(l, others, blind) {
  const D = new Map(), S = [], twins = []; for (const x of l) { const d = dexOf(x), m = D.get(d) || D.set(d, new Map()).get(d); (m.get(x.cp) || m.set(x.cp, []).get(x.cp)).push(x); }
  for (const [d, m] of D) { const cps = [], hps = [], who = []; for (const [cp, g] of m) { const s = others.get(d + '|' + cp); if (blind.has(cp) || s?.any) { twins.push(...g); continue; } const can = s ? g.filter(x => x.hp && !s.hp.has(x.hp)) : g; if (can.length < g.length) twins.push(...g.filter(x => !can.includes(x))); if (!can.length) continue; cps.push(cp); who.push(...can); if (s) hps.push(`!${d},!cp${cp},${[...new Set(can.map(x => 'hp' + x.hp))].join(',')}`); } if (who.length) S.push({ d, who, s: [`!${d},${cps.sort((a, b) => b - a).map(c => 'cp' + c).join(',')}`, ...hps] }); }
  return { S: S.sort((a, b) => a.d - b.d), twins };
}
/* A species cut short, 13 from 133, would bring up another one, so those are ruled out first. */
const write = (S, guard) => { const ds = S.map(x => x.d), has = new Set(ds), cut = [...new Set(ds.flatMap(d => [...String(d)].slice(0, -1).map((_, i) => +String(d).slice(0, i + 1))))].filter(d => !has.has(d)); return `${S.flatMap(x => x.s).join('&')}${cut.map(d => '&!' + d).join('')}${guard}&${ds.join(',')},${END}`; };
/* parts: into how many searches to split it, in case the game doesn't take it whole. late: days since the list was read. Nobody caught after that is known, so
   nobody caught after that may be found. Returns { all: [{ n, s, us, items, own }…], twins: same numbers as someone who stays, tagged: protected by a tag, tag: how many may be }. */
export function goSearch(l, P, box, c, settings = {}, parts = 1, late = 0) {
  const set = new Set(l), pick = new Set(P), ok = new Set(allowed(settings).map(t => t.toLowerCase())), stay = new Map(), blind = new Set(), note = (m, o, hp) => { if (!o.cp) return; if (!o.id || o.hazy) { blind.add(o.cp); return; } const k = dexOf(o) + '|' + o.cp, s = m.get(k) || m.set(k, { hp: new Set(), any: false }).get(k); hp ? s.hp.add(hp) : s.any = true; };
  for (const e of box) if (!set.has(e)) note(stay, e, e.hp); for (const o of [...(c?.odd || []), ...(c?.fresh || [])]) if (!pick.has(o)) note(stay, o); for (const o of [...(c?.same || []).map(x => x[0]), ...P]) if (o.two) note(stay, o); // perhaps two of them: then the number wouldn't be right
  const why = new Map(l.map(e => [e, held(e, ok)])), tagged = l.filter(e => why.get(e) === 'tag'), tagNo = new Set((settings.tags || []).filter(t => /^\d+$/.test(t.n.trim())).map(t => +t.n)), num = x => tagNo.has(dexOf(x)) /* the game would look for the tag with that number */, lost = [...l.filter(e => why.get(e) !== 'tag'), ...P].filter(num), own = [...l.filter(e => why.get(e) === 'own'), ...P.filter(rare)].filter(x => !num(x)), main = [...l.filter(e => !why.get(e)), ...P.filter(o => !rare(o))].filter(x => !num(x)); for (const x of [...tagged, ...lost]) note(stay, x, x.hp);
  const copy = () => new Map([...stay].map(([k, s]) => [k, { hp: new Set(s.hp), any: s.any }])), set1 = own.filter(x => !war(x)), set2 = own.filter(war), A = copy(), B = copy(), C = copy(); for (const x of own) note(A, x, x.hp); for (const x of [...main, ...set2]) note(B, x, x.hp); for (const x of [...main, ...set1]) note(C, x, x.hp);
  const a = conditions(main, A, blind), b = conditions(set1, B, blind), d = conditions(set2, C, blind), N = a.S.reduce((n, x) => n + x.who.length, 0), lists = []; for (const x of a.S) { const t = lists[lists.length - 1]; if (t && (lists.length >= parts || t.n + x.who.length / 2 <= N / parts)) { t.l.push(x); t.n += x.who.length; } else lists.push({ l: [x], n: x.who.length }); }
  const tg = tagGuard(settings), guard = `${SAFE}${tg}${late > 0 ? `&!age0${late > 1 ? '-' + (late - 1) : ''}` : ''}`, one = (S, g, own) => { const who = S.flatMap(x => x.who); return { n: who.length, s: write(S, g), us: who.filter(x => set.has(x)), items: who.filter(x => !set.has(x)), own }; };
  const exact = S => S.map(x => ({ ...x, s: [`!${x.d},${[...new Set(x.who.map(e => 'cp' + e.cp))].join(',')}`, ...[...new Set(x.who.map(e => e.cp))].flatMap(cp => { const g = x.who.filter(e => e.cp === cp); return g.every(e => e.hp) ? [`!${x.d},!cp${cp},${[...new Set(g.map(e => 'hp' + e.hp))].join(',')}`] : []; })] }));
  return { all: [...lists.map(g => one(g.l, guard, null)), ...(b.S.length ? [one(exact(b.S), tagGuard(settings, set1.some(x => x.sh === 1) ? (settings.tags || []).filter(t => role(t.n) === 'shadow' && plainTag(t.n)).map(t => t.n) : []), 'own')] : []), ...(d.S.length ? [one(exact(d.S), '', 'war')] : [])], twins: [...a.twins, ...b.twins, ...d.twins], lost, tagged, tag: P.filter(o => o.tag).length };
}
/* One search for exactly these and nobody else: entries, and ones that are only in the list. more: anything to add, such as “&!#BIG”. twins can't be told apart from someone else by species and CP.
   rival: whether somebody else would show up in spite of more, when that's known. */
export function exactly(xs, box, c, more = '', rival = () => true) {
  const set = new Set(xs), stay = new Map(), blind = new Set(), note = (o, hp) => { if (!o.cp) return; if (!o.id || o.hazy) { blind.add(o.cp); return; } const k = dexOf(o) + '|' + o.cp, s = stay.get(k) || stay.set(k, { hp: new Set(), any: false }).get(k); hp ? s.hp.add(hp) : s.any = true; };
  for (const e of box) if (!set.has(e) && rival(e)) note(e, e.hp); for (const o of [...(c?.odd || []), ...(c?.fresh || [])]) if (!set.has(o) && (!o.id || rival(o))) note(o); const r = conditions(xs.filter(x => x.id && x.cp), stay, blind); return { s: r.S.length ? write(r.S, more) : '', n: r.S.reduce((n, x) => n + x.who.length, 0), twins: r.twins };
}
/* A search for just this one, short enough to read: number, CP and, when it's known, HP. all: everyone else with the same number and CP. A word more only where somebody else would show up too.
   tag: one it has, as the game asks for it, so that nobody without it is found. has: who has that tag, as far as the app knows. Gives { s, n: how many the game should find, like: the ones that can't be told apart }. */
const STEP = v => v > 14 ? 4 : Math.ceil(v / 5 - .01), TELL = [[x => !!x.sy, 'shiny'], [x => !!x.lk, 'lucky'], [x => x.sh === 1, 'shadow'], [x => x.sh === 2, 'purified'], [x => !!x.co, 'costume'], [x => x.mx === 1, 'dynamax'], [x => x.mx === 2, 'gigantamax']];
export function seek(x, all, tags = [], tag = null, has = () => true) {
  const d = dexOf(x), T = o => sp(o.id).types, out = [tags.some(t => t.n.trim() === String(d)) ? bare(x.id).toLowerCase() : d, 'cp' + x.cp]; if (x.hp) out.push('hp' + x.hp); let l = all.filter(y => y !== x && y.id && y.cp === x.cp && dexOf(y) === d && !(x.hp && y.hp && x.hp !== y.hp) && (!tag || has(y))); const add = (w, f) => { const r = l.filter(f); if (r.length < l.length) { out.push(w); l = r; } };
  for (const t of T(x)) add(t, y => T(y).includes(t)); for (const t of new Set(l.flatMap(T))) if (!T(x).includes(t)) add('!' + t, y => !T(y).includes(t)); for (const [f, w] of TELL) add(f(x) ? w : '!' + w, y => f(y) === f(x));
  if (x.iv) ['attack', 'defense', 'hp'].forEach((w, k) => add(STEP(x.iv[k]) + w, y => !y.iv || STEP(y.iv[k]) === STEP(x.iv[k]))); if (tag) out.push(tag); return { s: out.join('&'), n: l.length + 1, like: l };
}
/* What a recording of the search's result shows, compared with who was meant to be in it. ok: entries and items that were seen and may go,
   bad: [what the recording shows, why it should stay, who it was taken for]. */
export function checkFound(r, b) {
  const want = new Map(); for (const x of [...b.us, ...b.items]) { const k = dexOf(x) + '|' + x.cp; (want.get(k) || want.set(k, []).get(k)).push(x); } const ok = [], bad = [], dim = [], us = new Set(b.us);
  for (const o of r.items) { if (!o.cp) { dim.push(o); continue; } const g = o.id && !o.hazy && want.get(dexOf(o) + '|' + o.cp); if (!g?.length) { dim.push(o); continue; } const x = g.find(x => !!x.sy === !!o.sy && !!x.lk === !!o.lk) || g[0], e = us.has(x); g.splice(g.indexOf(x), 1); const why = o.lb && !(e && (x.lb || x.lq)) ? 'has a league mark in its name' : o.sy && !x.sy ? 'is shiny' : o.lk && !x.lk ? 'is Lucky' : o.bb ? 'is a Best Buddy' : o.co && !x.co ? 'wears a costume' : o.bg && !x.bg ? 'has a special background' : o.mx ? 'is a Max Pokémon' : o.iv && !e && o.iv[0] + o.iv[1] + o.iv[2] >= 43 ? 'has IVs worth keeping in its name' : null; why ? bad.push([o, why, x]) : ok.push(x); }
  /* covered names: the one that's left with that CP is who it is */
  const lost = []; for (const o of dim) { const g = o.cp && (!o.id || o.hazy) ? [...want.values()].filter(l => l.some(x => x.cp === o.cp)) : []; if (g.length === 1 && g[0].filter(x => x.cp === o.cp).length === 1 && !o.lb) ok.push(g[0].splice(0, 1)[0]); else lost.push(o); }
  const total = r.head?.n || r.total || null, seen = r.items.length; return { ok, bad, lost, seen, total, whole: total !== null && total === b.n && !bad.length };
}
