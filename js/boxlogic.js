// Collection logic: identify species, value every Pokémon, match teams to what you own, build safe search strings.
import { DB, sp, plain, megaBase, name, bare } from './db.js';
import { cpAt, hpAt, levelsFor, ivRank, powerCost, LEAGUES } from './calc.js';
import { raidSquad } from './raid.js';

export const specId = e => e.sh === 1 && DB.sp.has(e.id + '_shadow') ? e.id + '_shadow' : e.id;
const kind = e => ['normal', 'shadow', 'purified'][e.sh || 0];

/* This species and everything it can evolve into (released only). */
const lines = new Map();
export function line(id) {
  if (lines.has(id)) return lines.get(id);
  const out = [], walk = (i, path) => {
    if (!sp(i) || out.some(o => o.id === i)) return;
    if (i === id || sp(i).released) out.push({ id: i, path });
    const kids = new Set([...(sp(i).family?.evolutions || []), ...Object.keys(DB.evo[i] || {})]);
    for (const k of kids) { const b = plain(k); if (sp(b) && !sp(b).mega) walk(b, [...path, b]); }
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
    if (r.Favorite && r.Favorite !== '0') e.fav = r.Favorite;
    out.push(e);
  }
  return { out, bad };
}
export function guessLevel(id, iv, cp) { let b = 1, d = 1e9; for (let l = 1; l <= 51; l += .5) { const x = Math.abs(cpAt(sp(id).baseStats, iv, l) - cp); if (x < d) { d = x; b = l; } } return b; }
export const sameMon = (a, b) => a.id === b.id && (a.sh || 0) === (b.sh || 0) && a.iv.join() === b.iv.join();

/* ---------- valuing the box ---------- */
export const THRESH = { meta: 86, ok: 70, master: 80, pct: 95 };
const isTop = u => u.meta >= (u.cp === 10000 ? THRESH.master : THRESH.meta);
/* Every league use for one Pokémon, across its evolutions. */
export function uses(e, maxLv = 50) {
  const out = [];
  for (const { id, path } of line(e.id)) {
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
export function evaluate(box, { maxLv = 50, protect = true } = {}) {
  const slots = new Map(), U = new Map();
  for (const e of box) {
    const us = uses(e, maxLv); U.set(e.u, us);
    for (const u of us) {
      if (u.over) continue;
      const k = u.sid + '|' + u.cp, s = slots.get(k) || slots.set(k, []).get(k);
      s.push({ e, u, q: u.pct + (e.id === u.id ? .15 : 0) + (e.lv >= u.level - 1 ? .35 : 0) });
    }
  }
  for (const s of slots.values()) s.sort((a, b) => b.q - a.q);
  const squad = protect ? raidSquad(box, line) : new Map(), res = new Map(), copies = {}; for (const e of box) copies[specId(e)] = (copies[specId(e)] || 0) + 1;
  for (const e of box) {
    const us = U.get(e.u), best = us.filter(u => !u.over && slots.get(u.sid + '|' + u.cp)[0].e === e && (u.cp === 10000 ? u.pct >= 96 : true)).sort((a, b) => b.meta - a.meta);
    const isReady = u => u.id === e.id && e.lv >= u.level - 1, top = best.filter(u => isTop(u) && (u.pct >= THRESH.pct || isReady(u))), mid = best.filter(u => u.meta >= THRESH.ok && !top.includes(u));
    const p = sp(e.id), special = p.tags?.some(t => ['legendary', 'mythical', 'ultrabeast'].includes(t)), sum = e.iv[0] + e.iv[1] + e.iv[2];
    let v, why = [];
    const lead = top[0] || mid[0];
    if (top.length) {
      const rd = top.find(isReady);
      v = rd ? 'ready' : 'build'; const u = rd || top[0];
      why.push(`Best ${name(u.id)} you own for ${u.L.name} League: IV rank ${u.rank}, #${u.metaRank} in the meta.`);
    } else if (sum === 45) { v = 'keep'; why.push('Perfect 15/15/15.'); }
    else if (mid.length) { v = 'keep'; const u = mid[0]; why.push(`Your best ${name(u.id)} for ${u.L.name} League, #${u.metaRank} in the meta, IV rank ${u.rank}.`); }
    else if (e.keep) { v = 'keep'; why.push('You marked this as a keeper.'); }
    else if (squad.has(e.u)) { v = 'keep'; why.push(`One of your six best ${squad.get(e.u)[0].toUpperCase() + squad.get(e.u).slice(1)} attackers for raids.`); }
    else if (e.sy) { v = 'keep'; why.push('Shiny.'); }
    else if (protect && (e.lk || special || copies[specId(e)] === 1)) { v = 'keep'; why.push(e.lk ? 'Lucky.' : special ? 'Legendary, Mythical or Ultra Beast.' : `The only ${name(e.id)}${e.sh === 1 ? ' (Shadow)' : ''} in your box. No strong league use.`); }
    else {
      v = 'move';
      const b = us.filter(u => u.meta >= THRESH.ok).sort((a, b) => b.meta - a.meta)[0];
      if (b) { const h = slots.get(b.sid + '|' + b.cp)?.[0]; why.push(b.over ? `Already over the CP cap as ${name(b.id)} for ${b.L.name} League.` : h && h.e !== e ? `Your CP ${h.e.cp} ${name(h.e.id)} is better for ${b.L.name} League (IV rank ${h.u.rank} against ${b.rank}).` : 'Its IVs are too low for Master League.'); }
      else why.push('No league use that ranks well.');
    }
    res.set(e.u, { v, why: why[0], lead, best: [...top, ...mid], us });
  }
  return { res, slots };
}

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
    const lvl = mega ? Math.min(e.lv, rk.level) : e.lv, short = Math.max(0, rk.level - lvl), cost = powerCost(e.lv, Math.min(50, Math.max(e.lv, rk.level)), kind(e), !!e.lk), ev = evoCost(e.id, l.path);
    const ready = !steps && short <= 1, q = (ready ? 1000 : 0) - (ready ? 0 : cost.dust / 4000) + rk.pct * 3 - steps * 4;
    if (!best || q > best.q) best = { q, st: ready ? 'ready' : 'build', e, rk, cost: { ...cost, candy: cost.candy + ev.candy }, steps, ev, unknownDate: !!(r.caughtFrom && !e.cd) };
  }
  return best || { st: 'none', over: elsewhere };
}
export const teamOwn = (box, ids, fmt, maxLv) => { const m = ids.map(i => own(box, i, fmt, maxLv)); return { m, missing: m.filter(x => x.st === 'none').length, ready: m.filter(x => x.st === 'ready').length, dust: m.reduce((s, x) => s + (x.st === 'build' ? x.cost.dust : 0), 0) }; };

/* ---------- in-game search strings ---------- */
export const oneStr = e => `${sp(e.id).dex}&cp${e.cp}&hp${e.hp}`;
const str = l => { const u = f => [...new Set(l.map(f))].join(','); return `${u(e => sp(e.id).dex)}&${u(e => 'cp' + e.cp)}&${u(e => 'hp' + e.hp)}`; };
/* "1,2&cp10,cp20" matches any mix of those numbers, so a big string can also catch a Pokémon you want to
   keep. This splits the list so that no batch matches anything else in the box. */
export function safeBatches(list, box, max = 30) {
  const pick = new Set(list.map(e => e.u)), others = box.filter(e => !pick.has(e.u)), out = [];
  const hits = b => { const d = new Set(b.map(e => sp(e.id).dex)), c = new Set(b.map(e => e.cp)), h = new Set(b.map(e => e.hp)); return others.some(o => d.has(sp(o.id).dex) && c.has(o.cp) && h.has(o.hp)); };
  const twins = [];
  for (const e of list) {
    if (hits([e])) { twins.push(e); continue; }
    const b = out.find(b => b.length < max && !hits([...b, e])); if (b) b.push(e); else out.push([e]);
  }
  return { batches: out.map(b => ({ n: b.length, s: str(b) })), twins };
}
/* ---------- matching a scan to the box ---------- */
const within = (a, b) => { a = String(a); b = String(b); let i = 0; for (const c of b) if (c === a[i]) i++; return i === a.length; };
/* A CP read without the bars can be missing a digit that the Pokémon was standing in front of. */
export const cpFits = (a, b) => !a || !b || a === b || (String(a).length < String(b).length && String(a).length > 1 && within(a, b));
/* Which Pokémon in the box is this? taken holds the ones other scans have already claimed, so twins stay apart. */
export function matchScan(f, box, taken = new Set()) {
  const free = box.filter(e => !taken.has(e.u)), sh = e => f.sh === undefined || (e.sh === 1) === (f.sh === 1), when = l => { const same = f.cd ? l.filter(e => e.cd === f.cd) : []; return same.length ? same : l.filter(e => !f.cd || !e.cd); };
  if (f.iv) {
    if (!f.id) return {}; const iv = f.iv.join(), l = free.filter(e => e.iv.join() === iv && sh(e) && (e.id === f.id ? !f.cp || f.cp >= e.cp : line(e.id).some(x => x.id === f.id))), c = when(l).sort((a, b) => (b.cp === f.cp) - (a.cp === f.cp) || (b.id === f.id) - (a.id === f.id) || b.cp - a.cp)[0];
    if (c) return { e: c, same: c.id === f.id && c.cp === f.cp && c.hp === f.hp }; const like = l.find(e => e.id === f.id && e.cp === f.cp && e.hp === f.hp); return like ? { like } : {};
  }
  /* No bars: a page scrolled to its moves. Name, HP, CP and date have to point at exactly one Pokémon. */
  if (!f.hp) return {}; const names = new Set((f.cand || []).filter(c => c.name > .6).map(c => c.id)), l = free.filter(e => e.hp === f.hp && sh(e) && (names.has(e.id) ? cpFits(f.cp, e.cp) : f.cp > 99 && f.cp === e.cp && f.cd && e.cd === f.cd)), c = when(l), p = c.length ? c : l.filter(e => e.cp === f.cp); // a traded Pokémon shows its trade date there
  return p.length === 1 ? { e: p[0] } : p.length ? { many: p } : {};
}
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
    for (let i = 0; i < rows.length && n < 250; i++) { const r = rows[i], e = list[i]; if (!e || r['Name (G)'] !== r.Name || !+r['Rank # (G)']) continue; n++; if (ivRank(sp(e.id).baseStats, e.iv, 1500, mx).rank === +r['Rank # (G)']) ok++; }
    if (n > 5 && ok > bs) { bs = ok; best = mx; }
  }
  return best;
}
