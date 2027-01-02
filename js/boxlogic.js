// Collection logic: identify species, value every Pokémon, match teams to what you own, build safe search strings.
import { DB, sp, plain, megaBase, name, bare, stuck } from './db.js';
import { cpAt, hpAt, levelsFor, ivRank, powerCost, LEAGUES, beats, cut } from './calc.js';

export const specId = e => e.sh === 1 && DB.sp.has(e.id + '_shadow') ? e.id + '_shadow' : e.id;
const kind = e => ['normal', 'shadow', 'purified'][e.sh || 0];

/* This species and everything it can evolve into (released only). */
const lines = new Map();
/* Some evolutions are listed under a form that has no entry of its own: Toxel's Toxtricity (Amped) is filed as Toxtricity. */
const real = k => { const b = plain(k); if (sp(b)?.released) return b; const c = b.split('_')[0]; return sp(c)?.released && !sp(c).family?.evolutions?.length && c !== b ? c : sp(b) ? b : null; };
/* Evolutions that are in the data but not in the game's rankings yet. A good base Pokémon could be wanted once they arrive. */
export function later(id) { const out = []; for (const { id: i, path } of line(id)) for (const k of new Set([...(sp(i).family?.evolutions || []), ...Object.keys(DB.evo[i] || {})])) { const b = plain(k); if (sp(b) && !sp(b).released && !sp(b).mega && !sp(b).dup && real(k) === b && !out.some(o => o.id === b)) out.push({ id: b, path: [...path, b] }); } return out; }
export function line(id) {
  if (lines.has(id)) return lines.get(id);
  const out = [], walk = (i, path) => {
    if (!sp(i) || out.some(o => o.id === i)) return;
    if (i === id || sp(i).released) out.push({ id: i, path });
    const kids = new Set([...(sp(i).family?.evolutions || []), ...Object.keys(DB.evo[i] || {})]);
    for (const k of kids) { const b = real(k); if (b && !sp(b).mega) walk(b, [...path, b]); }
  };
  walk(id, []); lines.set(id, out); return out;
}
export function evoCost(from, path) {
  let candy = 0; const notes = []; let cur = from, known = true;
  for (const n of path) { const e = DB.evo[cur]?.[n]; if (e) { candy += e[0]; if (e[1]) notes.push(e[1]); } else known = false; cur = n; }
  return { candy, notes, known };
}

/* ---------- Poké Genie import ---------- */
export function parseCSV(t) {
  t = t.replace(/^\uFEFF/, ''); const rows = []; let r = [], c = '', q = false;
  for (let i = 0; i < t.length; i++) { const x = t[i]; if (q) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; } else if (x === '"') q = true; else if (x === ',') { r.push(c); c = ''; } else if (x === '\n') { r.push(c); rows.push(r); r = []; c = ''; } else if (x !== '\r') c += x; }
  if (c || r.length) { r.push(c); rows.push(r); }
  const h = (rows.shift() || []).map(s => s.trim());
  return rows.filter(x => x.length > 2).map(x => Object.fromEntries(h.map((k, i) => [k, (x[i] || '').trim()])));
}
const REG = { alola: 'alolan', galar: 'galarian', hisui: 'hisuian', paldea: 'paldean', alolan: 'alolan', galarian: 'galarian', hisuian: 'hisuian', paldean: 'paldean' };
export function identify(dex, nm, form, iv, cp, hp) {
  let c = (DB.byDex.get(dex) || []).slice();
  if (!c.length && nm) c = DB.search.filter(x => !x.mega && x.n === nm.toLowerCase()).map(x => x.id);
  if (!c.length) return null;
  const f = (form || '').toLowerCase().replace(/%/g, '').replace(/[^a-z0-9]+/g, ' ').trim(), want = f && f !== 'normal' ? f.split(' ').map(w => REG[w] || w) : [];
  const regional = Object.values(REG);
  const fit = id => iv && cp ? levelsFor(sp(id).baseStats, iv, cp, hp).length > 0 : false;
  const score = id => { const w = id.split('_').slice(1), l = sp(id).speciesName.toLowerCase(); let s = 0; for (const x of want) s += w.includes(x) || l.includes('(' + x) || l.includes(x + ')') ? 6 : -1; if (!want.length) s -= w.length; else s -= w.filter(x => !want.includes(x)).length; if (!want.some(x => regional.includes(x)) && w.some(x => regional.includes(x))) s -= 8; if (fit(id)) s += 3; if (sp(id).released) s += .5; return s; };
  return c.sort((a, b) => score(b) - score(a) || a.length - b.length)[0];
}
const moveIds = new Map();
export function moveByName(n) {
  if (!moveIds.size) for (const m of DB.mv.values()) moveIds.set(m.name.toLowerCase(), m.moveId);
  return moveIds.get((n || '').toLowerCase()) || undefined;
}
export function fromPokeGenie(rows) {
  const out = [], bad = [];
  for (const r of rows) {
    const iv = [+r['Atk IV'], +r['Def IV'], +r['Sta IV']], cp = +r.CP, hp = +r.HP, dex = +r['Pokemon Number'];
    const id = identify(dex, r.Name, r.Form, iv.every(n => n >= 0 && n <= 15) ? iv : null, cp, hp);
    if (!id || !cp || iv.some(n => !(n >= 0 && n <= 15))) { bad.push(r.Name || '(blank row)'); continue; }
    const lv = levelsFor(sp(id).baseStats, iv, cp, hp), d = (r['Catch Date'] || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/), iso = (r['Catch Date'] || '').match(/\d{4}-\d{2}-\d{2}/);
    const e = { id, cp, hp, iv, lv: lv[0] ?? (parseFloat(r['Level Min']) || guessLevel(id, iv, cp)), sh: +r['Shadow/Purified'] || 0 };
    if (!lv.length) e.odd = 1;
    if (r.Lucky === '1') e.lk = 1;
    if (iso) e.cd = iso[0]; else if (d) e.cd = `${d[3].length === 2 ? '20' + d[3] : d[3]}-${d[1].padStart(2, '0')}-${d[2].padStart(2, '0')}`;
    const mv = [moveByName(r['Quick Move']), moveByName(r['Charge Move']), moveByName(r['Charge Move 2'])]; if (mv[0] || mv[1]) e.mv = mv;
    const kg = parseFloat(r.Weight); if (kg > 0) e.kg = kg;
    if (r.Favorite && r.Favorite !== '0') e.fav = r.Favorite;
    /* The league this one is marked for, and what it should become there. */
    const L = (r['Marked for PvP use'] || '').trim()[0]; if (/^[LGUM]$/.test(L)) { const f = markForm(e, r[`Name (${L})`] || r.Name, r[`Form (${L})`], r.Gender === '♀'); e.lb = f ? [L, f] : [L]; }
    out.push(e);
  }
  return { out, bad };
}
const plainName = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'.:]/g, '').replace(/♀/g, 'f').replace(/♂/g, 'm').replace(/[^a-z0-9]/g, '');
/* Which of its evolutions carries this name and form? */
export function markForm(e, nm, form, girl) {
  const w = plainName(nm).replace(/^nidoranf$/, 'nidoranfemale').replace(/^nidoranm$/, 'nidoranmale'); if (!w) return null; const l = [...line(e.id), ...later(e.id)].map(x => x.id).filter(i => plainName(bare(i)) === w || plainName(sp(i).speciesName) === w), f = (form || '').toLowerCase().split(/[^a-z0-9]+/).filter(x => x && x !== 'normal').map(x => REG[x] || x);
  const she = i => /_female$/.test(i) === !!girl; return l.sort((a, b) => f.filter(x => b.includes(x)).length - f.filter(x => a.includes(x)).length || she(b) - she(a) || a.length - b.length)[0] || null;
}
/* The same mark read from its name in the game: { l, n, nm } is the letter, the number after it and the letters before it.
   Poké Genie's number is how many of the 4,096 IV spreads it beats; this app's is the share of the best stat product. */
export function markFromName(e, k) {
  if (!k) return null; const w = plainName(k.nm), l = line(e.id).flatMap(({ id }) => { const n = plainName(bare(id)), nm = w.length > 2 && (n.startsWith(w) || w.startsWith(n.slice(0, Math.max(4, w.length - 1)))); return Object.entries({ L: 500, G: 1500, U: 2500, M: 10000 }).map(([L, cp]) => { const r = ivRank(sp(id).baseStats, e.iv, cp, 51); return { id, L, nm, off: k.n == null ? 9 : Math.min(k.n % 1 ? Math.abs(+cut(beats(r.rank)) - k.n) : 9, Math.abs(beats(r.rank) - k.n), Math.abs(r.pct - k.n)) }; }); }).sort((a, b) => a.off - b.off);
  const own = l.filter(x => x.L === k.l), sure = l.filter(x => x.off < .11 && x.nm), c = own.find(x => x.nm && x.off < .6) || (sure.length && new Set(sure.map(x => x.L)).size === 1 ? sure[0] : null) || own.find(x => x.nm) || own.find(x => x.off < .1); return c ? [c.L, c.id] : k.l ? [k.l] : null;
}
/* Who holds which job right now, filled in by evaluate(): entry id -> { cp, sid, where, built }. Keeps a Pokémon that's
   finished for one league from being offered as the one to power up for another. */
export const onDuty = new Map();
export function guessLevel(id, iv, cp) { let b = 1, d = 1e9; for (let l = 1; l <= 51; l += .5) { const x = Math.abs(cpAt(sp(id).baseStats, iv, l) - cp); if (x < d) { d = x; b = l; } } return b; }
export const sameMon = (a, b) => a.id === b.id && (a.sh || 0) === (b.sh || 0) && a.iv.join() === b.iv.join();

/* ---------- valuing the box ---------- */
/* Every league use for one Pokémon, across its evolutions. */
export function uses(e, maxLv = 50) {
  const out = [];
  for (const { id, path } of line(e.id)) {
    if (path.length && stuck(e)) continue; // this costume can't evolve
    const p = sp(id), sid = e.sh === 1 && DB.sp.has(id + '_shadow') ? id + '_shadow' : id;
    for (const L of LEAGUES) {
      if (L.cp === 500 && (path.length || !p.family?.evolutions || p.family.parent)) continue;
      const r = ivRank(p.baseStats, e.iv, L.cp, maxLv), k = DB.ranks[L.cp]?.[sid];
      const over = r.level < e.lv;
      out.push({ id, sid, path, ...r, at: r.cp, cp: L.cp, L, over, metaRank: k?.[0] ?? null, meta: k?.[1] ?? 0 });
    }
  }
  return out;
}
export function costTo(e, u) {
  const c = powerCost(e.lv, Math.min(50, Math.max(e.lv, u.level)), kind(e), !!e.lk), ev = evoCost(e.id, u.path);
  return { ...c, candy: c.candy + ev.candy, evo: ev, steps: u.path.length };
}
export { evaluate } from './keep.js';

/* ---------- do I own this team member? ---------- */
export function own(box, sid, fmt, maxLv = 50) {
  const p = sp(sid); if (!p) return { st: 'none' };
  const mega = p.mega, target = mega ? megaBase(sid) : plain(sid), wantSh = /_shadow$/.test(sid), cp = fmt.cp, r = fmt.rules || {};
  let best = null, elsewhere = null;
  for (const e of box) {
    if ((e.sh === 1) !== wantSh) continue;
    const l = line(e.id).find(x => x.id === target); if (!l) continue;
    if (r.caughtFrom && e.cd && (e.cd < r.caughtFrom || e.cd > r.caughtTo)) { elsewhere = e; continue; }
    const base = sp(target).baseStats, rk = ivRank(mega ? p.baseStats : base, e.iv, cp, maxLv), steps = l.path.length;
    if (!mega && rk.level < e.lv) { elsewhere ||= e; continue; }
    const duty = onDuty.get(e.u), away = duty && duty.cp !== cp ? duty : null, lvl = mega ? Math.min(e.lv, rk.level) : e.lv, short = Math.max(0, rk.level - lvl), cost = powerCost(e.lv, Math.min(50, Math.max(e.lv, rk.level)), kind(e), !!e.lk), ev = evoCost(e.id, l.path);
    const ready = !steps && short <= 1, q = (ready ? 1000 : 0) - (ready ? 0 : cost.dust / 4000) + rk.pct * 3 - steps * 4 + (duty && !away && duty.sid === sid ? 40 : 0) - (away ? (away.built ? 900 : 60) : 0);
    if (!best || q > best.q) best = { q, st: ready ? 'ready' : 'build', e, rk, cost: { ...cost, candy: cost.candy + ev.candy }, steps, ev, unknownDate: !!(r.caughtFrom && !e.cd), busy: away?.built && !(ready) ? away.where : null };
  }
  return best || { st: 'none', over: elsewhere };
}
export const teamOwn = (box, ids, fmt, maxLv) => { const m = ids.map(i => own(box, i, fmt, maxLv)); return { m, missing: m.filter(x => x.st === 'none').length, ready: m.filter(x => x.st === 'ready').length, dust: m.reduce((s, x) => s + (x.st === 'build' ? x.cost.dust : 0), 0) }; };

/* ---------- what a tag says ---------- */
/* A tag with the same name as a word of the game's search takes that word over: with a tag called “xxl”, xxl and !xxl ask for the tag, not the size, and a tag
   called 96 does it to Pokédex number 96. So tags like that need another name, and RENAME suggests one. role says what a tag stands for, under either name. */
const ROLE = { shiny: /^(shiny|sparkling)$/i, shadow: /^(shadow|shade)$/i, costume: /^(costume|getup)$/i, background: /^(background|backdrop)$/i, xxl: /^(xxl|big)$/i, 96: /^(iv ?)?96 ?%?$/i, 98: /^(iv ?)?98 ?%?$/i, tm: /^charged? ?tm$/i };
export const role = n => Object.keys(ROLE).find(k => ROLE[k].test(String(n).trim())) || null;
/* The IV sum a tag stands for: 43 is a 96, 44 a 98, 45 a perfect one. 0 for every other tag. One Pokémon can only have one of them. */
export const ivSum = n => ({ 96: 43, 98: 44 })[role(n)] || (/^(4 ?\*|100 ?%?|hundos?|perfect)$/i.test(String(n).trim()) ? 45 : 0);
/* s: one of the game's own, Favorites and Remote Trade. Whoever is in those stays, and there's no search for them by name.
   One choice per tag, and it starts out safe: everyone wearing it stays, unless it's a pile to sort out (later, sort, transfer…) or the trainer said it may go (`go`).
   Tags whose meaning the app knows (autoTag: shiny, Shadow, costume, sizes, battles, Max) follow the keep rules by themselves and have no switch. */
export const BATTLE = /battle|pvp|gbl|great|ultra(?! ?beast)|master|little|league/i, autoTag = n => (!!role(n) && role(n) !== 'tm') || BATTLE.test(n) || /^(d&g|dynamax|gigantamax|lucky)$/i.test(n.trim());
export const mayGo = t => !t.s && !autoTag(t.n) && role(t.n) !== 'tm' && !!(t.go ?? /\b(later|sort|transfer|trash|delete|dupes?)\b/i.test(t.n)), protects = t => !autoTag(t.n) && !mayGo(t);
/* A small letter next to a big one is easily read twice: IV98 became “IvV98”. */
export const tagName = n => n.trim().replace(/^[il1|][vy]{1,2} ?(9[68])$/i, 'IV$1');
export const RENAME = { shiny: 'Sparkling', shadow: 'Shade', costume: 'Getup', background: 'Backdrop', xxl: 'BIG', 96: 'IV96', 98: 'IV98' };
const WORDS = new Set('shiny,shadow,purified,lucky,legendary,mythical,ultrabeasts,costume,background,specialbackground,locationbackground,favorite,xxl,xl,xs,xxs,dynamax,gigantamax,hatched,traded,evolve,evolvenew,tradeevolve,megaevolve,mega0,mega1,mega2,mega3,defender,raid,remoteraid,megaraid,exraid,rocket,gbl,research,party,candyxl,item,fusion,eggsonly,male,female,genderunknown,buddy,count,normal,fire,water,grass,electric,ice,fighting,poison,ground,flying,psychic,bug,rock,ghost,dragon,dark,steel,fairy,kanto,johto,hoenn,sinnoh,unova,kalos,alola,galar,hisui,paldea'.split(','));
export const clashes = tags => (tags || []).filter(t => WORDS.has(t.n.trim().toLowerCase()) || (/^\d{1,4}$/.test(t.n.trim()) && DB.byDex.has(+t.n)));
/* The same tags under a new name, in the settings and on every Pokémon. map: { old: new }. */
export function renameTags(map, tags, box) { const to = new Map(Object.entries(map).map(([a, b]) => [a.toLowerCase(), b])); for (const t of tags) t.n = to.get(t.n.toLowerCase()) || t.n; for (const e of box) if (e.tg?.some(t => to.has(t.toLowerCase()))) e.tg = [...new Set(e.tg.map(t => to.get(t.toLowerCase()) || t))]; return tags.filter((t, i) => tags.findIndex(x => x.n.toLowerCase() === t.n.toLowerCase()) === i); }

/* ---------- in-game search strings ---------- */
/* The trainer tags everyone who stays, so a transfer search only ever shows Pokémon without a tag, or with one that may go, such as “Sort later”.
   That way tags the app has never heard of protect too. extra: tags of the ones this search is for. */
export const plainTag = n => /^[\p{L}\p{N} ]+$/u.test(n), allowed = s => (s?.tags || []).filter(mayGo).map(t => t.n).filter(plainTag);
export const tagGuard = (s, extra = []) => { const ok = [...new Set([...allowed(s), ...extra])]; return `&${['!#', ...ok.map(n => '#' + n)].join(',')}${ok.length ? (s?.tags || []).filter(t => !t.s && plainTag(t.n) && !ok.includes(t.n)).map(t => `&!#${t.n}`).join('') : ''}`; };
export const oneStr = e => `${sp(e.id).dex}&cp${e.cp}&hp${e.hp}`;
const str = l => { const u = f => [...new Set(l.map(f))].join(','); return `${u(e => sp(e.id).dex)}&${u(e => 'cp' + e.cp)}&${u(e => 'hp' + e.hp)}`; };
/* "1,2&cp10,cp20" matches any mix of those numbers, so a big string can also catch a Pokémon you want to
   keep. This splits the list so that no batch matches anything else in the box. */
export const storage = { rest: () => [] }; // who's in the storage list but not in the box. js/storage.js fills this in
export function safeBatches(list, box, max = 30, more = storage.rest()) { // more: their HP isn't known, so any HP could be theirs
  const pick = new Set(list.map(e => e.u)), others = [...box.filter(e => !pick.has(e.u)), ...more.filter(o => o.id && o.cp && !o.hazy)], blind = new Set(more.filter(o => o.cp && (!o.id || o.hazy)).map(o => o.cp)) /* species not certain: it could be any */, out = [];
  const by = new Map(); for (const o of others) { const d = sp(o.id).dex; if (!by.has(d)) by.set(d, []); by.get(d).push(o); } // only the same species can be found by mistake
  const mk = () => ({ l: [], d: new Set(), c: new Set(), h: new Set() }), none = mk(), twins = [];
  const clash = (g, e) => { const dx = sp(e.id).dex, c = v => v === e.cp || g.c.has(v), h = v => v === e.hp || g.h.has(v), any = d => by.get(d)?.some(o => c(o.cp) && (!o.hp || h(o.hp))); if (blind.has(e.cp) || any(dx)) return true; for (const d of g.d) if (d !== dx && any(d)) return true; return false; };
  for (const e of list) {
    if (clash(none, e)) { twins.push(e); continue; }
    let g = out.find(g => g.l.length < max && !clash(g, e)); if (!g) out.push(g = mk()); g.l.push(e); g.d.add(sp(e.id).dex); g.c.add(e.cp); g.h.add(e.hp);
  }
  return { batches: out.map(({ l }) => ({ n: l.length, s: str(l), l })), twins };
}
/* ---------- matching a scan to the box ---------- */
const within = (a, b) => { a = String(a); b = String(b); let i = 0; for (const c of b) if (c === a[i]) i++; return i === a.length; };
/* A CP read without the bars can be missing a digit that the Pokémon was standing in front of. */
export const cpFits = (a, b) => !a || !b || a === b || (String(a).length < String(b).length && String(a).length > 1 && within(a, b));
const canHave = (id, mv) => { const p = sp(id), all = [...p.fastMoves, ...p.chargedMoves, ...(p.extraChargedMoves || []), 'FRUSTRATION', 'RETURN']; return mv.filter(Boolean).every(m => all.includes(m)); };
/* Which Pokémon in the box is this? taken holds the ones other scans have already claimed, so twins stay apart. */
export function matchScan(f, box, taken = new Set()) {
  const sh = e => f.sh === undefined || (e.sh === 1) === (f.sh === 1), all = f.iv?.join(), names = new Set((f.cand || []).filter(c => c.name > .6).map(c => c.id)), same = e => e.id === f.id && e.cp === f.cp && e.hp === f.hp;
  /* Its weight never changes while it stays the same species, so the same weight is the same Pokémon. */
  if (f.kg) { const l = box.filter(e => e.kg === f.kg && (f.iv ? e.id === f.id && e.iv.join() === all : (e.id === f.id || names.has(e.id)) && e.hp === f.hp)); if (l.length === 1) return { e: l[0], same: !!f.iv && same(l[0]) };
    /* The name wasn't readable: the same weight to the gram, the same HP and attacks it can have still mean just one. */
    if (!f.iv && !names.size && f.hp && f.mv?.filter(Boolean).length > 1) { const m = box.filter(e => e.kg === f.kg && e.hp === f.hp && sh(e) && !(f.mx && e.mx != null && e.mx !== f.mx) && (!f.cp || cpFits(f.cp, e.cp)) && canHave(e.id, f.mv)); if (m.length === 1) return { e: m[0], same: false }; } }
  const free = box.filter(e => !taken.has(e.u) && !(e.lk && !f.lk && f.hp) /* every page of a Lucky one says so */ && !(f.mx && e.mx != null && e.mx !== f.mx) /* a Dynamax one is never its normal twin */ && !(f.kg && e.kg && e.id === f.id && !kgLike(f.kg, e.kg))), when = l => { const same = f.cd ? l.filter(e => e.cd === f.cd) : []; return same.length ? same : l.filter(e => !f.cd || !e.cd); };
  if (f.iv) {
    if (!f.id) return {}; const l = free.filter(e => e.iv.join() === all && sh(e) && (e.id === f.id ? !f.cp || f.cp >= e.cp : line(e.id).some(x => x.id === f.id))), c = when(l).sort((a, b) => (b.cp === f.cp) - (a.cp === f.cp) || (b.id === f.id) - (a.id === f.id) || b.cp - a.cp)[0];
    if (c) return { e: c, same: same(c) }; const by = free.filter(e => e.ni && e.id === f.id && e.cp === f.cp && sh(e)); if (by.length === 1) return { e: by[0], same: false }; // its IVs only came from its name, so the appraisal knows better
    const like = l.find(same); return like ? { like } : {};
  }
  /* No bars: a page scrolled to its moves. Name, HP, CP and date have to point at exactly one Pokémon. */
  if (!f.hp) return {}; const l = free.filter(e => e.hp === f.hp && sh(e) && !(f.kg && e.kg && names.has(e.id) && !kgLike(f.kg, e.kg)) && (names.has(e.id) ? cpFits(f.cp, e.cp) : f.cp > 99 && f.cp === e.cp && f.cd && e.cd === f.cd)), c = when(l), p = c.length ? c : l.filter(e => e.cp === f.cp); // a traded Pokémon shows its trade date there
  return p.length === 1 ? { e: p[0] } : p.length ? { many: p } : {};
}
/* One digit of a weight is easily misread, so only a bigger difference counts as another Pokémon. */
export function kgLike(a, b) { a = String(a); b = String(b); if (a === b) return true; if (a.length === b.length) return [...a].filter((c, i) => c !== b[i]).length < 2; const [s, l] = a.length < b.length ? [a, b] : [b, a]; if (l.length - s.length > 1) return false; for (let i = 0; i < l.length; i++) if (l.slice(0, i) + l.slice(i + 1) === s) return true; return false; }
/* Screenshot solver: which species could show exactly this CP, HP and IVs? */
export function solve({ cp, hp, iv, text }) {
  const t = (text || '').toLowerCase().replace(/[^a-z]/g, ''), res = [];
  const sim = n => { const a = n.replace(/[^a-z]/g, ''); if (!t || !a) return 0; if (a === t) return 1; let k = 0; while (k < a.length && a[k] === t[k]) k++; const bi = s => { const o = new Set(); for (let i = 0; i < s.length - 1; i++) o.add(s.slice(i, i + 2)); return o; }, A = bi(a), B = bi(t); let c = 0; A.forEach(x => B.has(x) && c++); return Math.max(k >= 4 ? .55 + .4 * k / a.length : 0, 2 * c / (A.size + B.size || 1) * .95); };
  for (const x of DB.search) {
    if (x.mega || !x.rel) continue;
    const p = sp(x.id); let s = sim(bare(x.id).toLowerCase()); if (s < .9) for (const l of line(x.id).slice(1)) s = Math.max(s, sim(bare(l.id).toLowerCase()) * .97); let lv = [], exact = false;
    if (iv && cp) { lv = levelsFor(p.baseStats, iv, cp, hp); exact = lv.length > 0; }
    if (!exact && s < .5) continue;
    let alt = null;
    if (!exact && iv && hp && s >= .6) { alt = []; for (let l = 1; l <= 51; l += .5) if (hpAt(p.baseStats, iv, l) === hp) alt.push([l, cpAt(p.baseStats, iv, l)]); }
    res.push({ id: x.id, score: s + (exact ? 1.2 : 0), name: s, exact, lv: lv[0], alt });
  }
  return res.sort((a, b) => b.score - a.score || a.id.length - b.id.length).slice(0, 6);
}

/* Which level cap was the export made with? Compares its ranks with ours. */
export function detectMaxLevel(rows, list) {
  let best = 50, bs = -1;
  for (const mx of [50, 51, 40]) {
    let ok = 0, n = 0;
    for (let i = 0; i < rows.length && n < 1200; i++) { const r = rows[i], e = list[i]; if (!e || !e.lb?.[1]) continue; const L = e.lb[0], want = +r[`Rank # (${L})`]; if (!want) continue; n++; if (Math.abs(ivRank(sp(e.lb[1]).baseStats, e.iv, { L: 500, G: 1500, U: 2500, M: 10000 }[L], mx).rank - want) < 2) ok++; }
    if (n > 5 && ok > bs) { bs = ok; best = mx; }
  }
  return best;
}
