// Raid counters: damage per second and bulk against a boss, from the game's raid move data.
import { DB, sp, megaBase, plain, stuck } from './db.js';
import { cpmAt, eff } from './calc.js';
const PV = id => DB.pve[id];
export function rate(id, lv, iv, bossTypes, bossDef = 190, only, known) {
  const p = sp(id), m = cpmAt(Math.min(lv, 51)), sh = p.shadow, atk = (p.baseStats.atk + iv[0]) * m * (sh ? 1.2 : 1), def = (p.baseStats.def + iv[1]) * m * (sh ? .8333 : 1), hp = Math.floor((p.baseStats.hp + iv[2]) * m), dD = bossDef * .79;
  const hits = typeof bossTypes === 'function' ? bossTypes : x => eff(x, bossTypes), dmg = (mv, pw) => Math.floor(.5 * pw * atk / dD * (p.types.includes(DB.mv.get(mv)?.type) ? 1.2 : 1) * hits(DB.mv.get(mv)?.type)) + 1;
  let best = null;
  for (const f of known?.fast || p.fastMoves) for (const c of known?.charged || [...p.chargedMoves, ...(p.extraChargedMoves || [])]) {
    const F = PV(f), C = PV(c); if (!F || !C || !F[1] || !C[1] || !C[2] || !F[2]) continue; if (only && !only.includes(f) && !only.includes(c)) continue;
    const fd = dmg(f, F[0]), cd = dmg(c, C[0]), n = Math.abs(C[2]) / F[2], fdps = fd / (F[1] / 1000), dps = Math.max(fdps, (n * fd + cd) / ((n * F[1] + C[1]) / 1000));
    if (!best || dps > best.dps) best = { dps, f, c };
  }
  if (!best) return null;
  const tdo = best.dps * hp / (900 / def); // steady incoming damage, scaled by bulk
  return { ...best, tdo, er: Math.pow(best.dps ** 3 * tdo, .25) };
}
export function counters(boss, n = 12) {
  const b = sp(boss), out = [];
  for (const p of DB.sp.values()) { if (!p.released || p.dup || p.baseStats.atk < 150) continue; const r = rate(p.speciesId, 40, [15, 15, 15], b.types, b.baseStats.def); if (r) out.push({ id: p.speciesId, ...r }); }
  return out.sort((a, b) => b.er - a.er).slice(0, n);
}
/* ---------- who is worth keeping for raids ---------- */
let top; const CLOSE = .94;
const typed = (id, lv, iv, t) => { const p = sp(id), all = [...p.chargedMoves, ...(p.extraChargedMoves || [])].filter(c => DB.mv.get(c)?.type === t), same = p.fastMoves.filter(f => DB.mv.get(f)?.type === t); return all.length && same.length ? rate(id, lv, iv, [], 190, all) : null; };
/* The strongest attackers of each type, counting a Mega toward the Pokémon it comes from. */
export function raidTop(n = 24) {
  if (top) return top; top = new Map(); const by = {};
  for (const p of DB.sp.values()) { if (!p.released || p.dup || p.baseStats.atk < 180) continue; for (const t of new Set(p.fastMoves.map(f => DB.mv.get(f)?.type))) { if (!t || t === 'normal') continue; const r = typed(p.speciesId, 40, [15, 15, 15], t); if (r) (by[t] ||= []).push([r.er, p.speciesId]); } }
  for (const t in by) { const ok = new Set(), l = by[t].sort((a, b) => b[0] - a[0]); for (const [, id] of l) { if (ok.size >= n) break; ok.add(sp(id).mega ? megaBase(id) : id); } top.set(t, ok); }
  return top;
}
/* Your best six per type: one raid party. Returns entry id -> type. */
export function raidSquad(box, line, party = 6, all = false) { // all: every type it makes the six for, not just the first
  const T = raidTop(), want = new Map(), out = new Map(); for (const [t, ids] of T) for (const id of ids) want.set(id, [...(want.get(id) || []), t]);
  const by = {}; for (const e of box) { const best = {}; for (const { id, path } of line(e.id)) { if (path.length && stuck(e)) continue; const sid = e.sh === 1 && DB.sp.has(id + '_shadow') ? id + '_shadow' : id; for (const t of want.get(sid) || []) { const r = typed(sid, Math.max(30, e.lv), e.iv, t); if (r && !(best[t] >= r.er)) best[t] = r.er; } } for (const t in best) (by[t] ||= []).push([best[t], e.u]); }
  for (const t in by) by[t].sort((a, b) => b[0] - a[0]).slice(0, party).forEach(([, u]) => { if (all) out.set(u, [...(out.get(u) || []), t]); else if (!out.has(u)) out.set(u, t); }); return out;
}
/* Is it finished as an attacker of this type? Level 40 or more, and the attacks it knows hit within 6% of the best it could have
   against a boss that's weak to the type. use: what it should bring, with as few changes as that allows and an Elite TM only when
   nothing else comes close. miss: what it still lacks, or null when its attacks were never scanned. */
export function raidFit(e, t, line, elite = () => false) {
  const sid = id => e.sh === 1 && DB.sp.has(id + '_shadow') ? id + '_shadow' : id, weak = x => x === t ? 1.6 : 1, of = id => [...sp(id).chargedMoves, ...(sp(id).extraChargedMoves || [])].filter(c => DB.mv.get(c)?.type === t && !FIXED.has(c)), go = (id, fast, charged) => fast.length && charged.length ? rate(id, Math.max(30, e.lv), e.iv, weak, 190, null, { fast, charged }) : null;
  const best = line(e.id).filter(x => !x.path.length || !stuck(e)).map(({ id }) => ({ id, r: go(sid(id), sp(sid(id)).fastMoves, of(sid(id))) })).filter(x => x.r).sort((a, b) => b.r.er - a.r.er)[0]; if (!best) return null; if (best.id !== e.id) return { type: t, id: best.id, use: [best.r.f, best.r.c], miss: null, set: false, ok: false };
  const id = sid(e.id), has = (e.mv || []).filter(Boolean), quick = has.find(m => DB.mv.get(m)?.energyGain > 0), chg = has.filter(m => !(DB.mv.get(m)?.energyGain > 0)), known = !!(quick && chg.length), fast = sp(id).fastMoves, charged = of(id), set = e.lv >= 40; if (!known) return { type: t, id: e.id, use: [best.r.f, best.r.c], miss: null, set, ok: false };
  const can = m => has.includes(m) || !elite(e.id, m), good = r => r && r.er >= best.r.er * CLOSE, n = r => [r.f, r.c].filter(m => !has.includes(m)).length, pick = [go(id, [quick], chg.filter(m => charged.includes(m))), go(id, [quick], charged.filter(can)), go(id, fast.filter(can), chg.filter(m => charged.includes(m))), go(id, [quick], charged), go(id, fast, chg.filter(m => charged.includes(m))), go(id, fast.filter(can), charged.filter(can)), best.r].filter(good).map((r, i) => [n(r), i, r]).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0][2];
  const miss = [pick.f, pick.c].filter(m => !has.includes(m)); return { type: t, id: e.id, use: [pick.f, pick.c], miss, set, ok: set && !miss.length };
}

/* ---------- a raid party from your own box ---------- */
const FIXED = new Set(['FRUSTRATION', 'RETURN']);
/* What one Pokémon should bring. TMs are scarce, so attacks within 6% of the best stay, and one change is preferred to two.
   Attacks it already knows count; ones that need an Elite TM only count when it knows them. A Pokémon that's finished for a
   CP-capped league (`held`) fights as it is: new attacks or more CP would ruin it there. */
function loadout(e, id, T, D, elite, held) {
  const p = sp(id), seen = (e.mv || []).filter(Boolean), has = seen.length > 1 ? seen : held ? held.mv.filter(Boolean) : seen, quick = has.find(m => DB.mv.get(m)?.energyGain > 0), chg = has.filter(m => !(DB.mv.get(m)?.energyGain > 0)), can = m => has.includes(m) || !elite(e.id, m), fast = p.fastMoves.filter(can), charged = [...p.chargedMoves, ...(p.extraChargedMoves || [])].filter(m => can(m) && !FIXED.has(m)); if (!fast.length || !charged.length) return null;
  const go = (f, c) => f.length && c.length ? rate(id, e.lv, e.iv, T, D, null, { fast: f, charged: c }) : null, want = go(fast, charged); if (!want) return null; const known = !!(quick && chg.length), now = known ? go([quick], chg) : null;
  const one = known ? [go(fast, chg), go([quick], charged)].filter(Boolean).sort((a, b) => b.er - a.er)[0] : null, use = now && (held || now.er >= want.er * CLOSE) ? now : one && one.er >= want.er * CLOSE ? one : want, change = known ? [use.f, use.c].filter(m => !has.includes(m)) : [];
  return { e, id, mega: p.mega, held: held?.where || null, score: known ? Math.max(now?.er || 0, use.er * (1 - .02 * change.length)) : want.er * .97, f: use.f, c: use.c, dps: use.dps, now: now?.dps ?? null, change, known: seen.length > 1, gain: now && change.length ? Math.round((use.dps / now.dps - 1) * 100) : 0 };
}
/* Six Pokémon you own for one boss. One Mega at most, because only one can be active. */
export function raidParty(boss, box, { specId, n = 6, elite = () => false, hold = () => null } = {}) {
  const b = sp(boss); if (!b) return []; const T = b.types, D = b.baseStats.def, solo = new Map(), megas = [];
  for (const e of box) { const at = hold(e), x = loadout(e, specId(e), T, D, elite, at); if (x) solo.set(e.u, x); if (e.sh !== 1) for (const m of DB.megas.get(e.id) || []) if (sp(m).released) { const y = loadout(e, m, T, D, elite, at); if (y) megas.push(y); } }
  const l = [...solo.values()].sort((x, y) => y.score - x.score), mega = megas.sort((x, y) => y.score - x.score)[0], party = []; if (mega && mega.score > (l[Math.min(n, l.length) - 1]?.score || 0)) party.push(mega);
  for (const x of l) { if (party.length >= n) break; if (!party.some(y => y.e === x.e)) party.push(x); } return party;
}
