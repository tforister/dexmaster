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
