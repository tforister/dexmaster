// Raid counters: damage per second and bulk against a boss, from the game's raid move data.
import { DB, sp, megaBase, plain } from './db.js';
import { cpmAt, eff } from './calc.js';
const PV = id => DB.pve[id];
export function rate(id, lv, iv, bossTypes, bossDef = 190, only) {
  const p = sp(id), m = cpmAt(Math.min(lv, 51)), sh = p.shadow, atk = (p.baseStats.atk + iv[0]) * m * (sh ? 1.2 : 1), def = (p.baseStats.def + iv[1]) * m * (sh ? .8333 : 1), hp = Math.floor((p.baseStats.hp + iv[2]) * m), dD = bossDef * .79;
  const dmg = (mv, pw) => Math.floor(.5 * pw * atk / dD * (p.types.includes(DB.mv.get(mv)?.type) ? 1.2 : 1) * eff(DB.mv.get(mv)?.type, bossTypes)) + 1;
  let best = null;
  for (const f of p.fastMoves) for (const c of [...p.chargedMoves, ...(p.extraChargedMoves || [])]) {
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
export function myCounters(boss, box, specId, n = 6) {
  const b = sp(boss), out = [];
  for (const e of box) { const r = rate(specId(e), e.lv, e.iv, b.types, b.baseStats.def); if (r) out.push({ e, id: specId(e), ...r }); }
  return out.sort((a, b) => b.er - a.er).slice(0, n);
}
/* ---------- who is worth keeping for raids ---------- */
let top;
const typed = (id, lv, iv, t) => { const p = sp(id), all = [...p.chargedMoves, ...(p.extraChargedMoves || [])].filter(c => DB.mv.get(c)?.type === t), same = p.fastMoves.filter(f => DB.mv.get(f)?.type === t); return all.length && same.length ? rate(id, lv, iv, [], 190, all) : null; };
/* The strongest attackers of each type, counting a Mega toward the Pokémon it comes from. */
export function raidTop(n = 24) {
  if (top) return top; top = new Map(); const by = {};
  for (const p of DB.sp.values()) { if (!p.released || p.dup || p.baseStats.atk < 180) continue; for (const t of new Set(p.fastMoves.map(f => DB.mv.get(f)?.type))) { if (!t || t === 'normal') continue; const r = typed(p.speciesId, 40, [15, 15, 15], t); if (r) (by[t] ||= []).push([r.er, p.speciesId]); } }
  for (const t in by) { const ok = new Set(), l = by[t].sort((a, b) => b[0] - a[0]); for (const [, id] of l) { if (ok.size >= n) break; ok.add(sp(id).mega ? megaBase(id) : id); } top.set(t, ok); }
  return top;
}
/* Your best six per type: one raid party. Returns entry id -> type. */
export function raidSquad(box, line, party = 6) {
  const T = raidTop(), want = new Map(), out = new Map(); for (const [t, ids] of T) for (const id of ids) want.set(id, [...(want.get(id) || []), t]);
  const by = {}; for (const e of box) { const best = {}; for (const { id } of line(e.id)) { const sid = e.sh === 1 && DB.sp.has(id + '_shadow') ? id + '_shadow' : id; for (const t of want.get(sid) || []) { const r = typed(sid, Math.max(30, e.lv), e.iv, t); if (r && !(best[t] >= r.er)) best[t] = r.er; } } for (const t in best) (by[t] ||= []).push([best[t], e.u]); }
  for (const t in by) by[t].sort((a, b) => b[0] - a[0]).slice(0, party).forEach(([, u]) => { if (!out.has(u)) out.set(u, t); }); return out;
}
