// Team scoring and generation. Pure functions shared by the app and the nightly build.
/* A format's matrix holds, for every ranked species, its battle rating (0–100) against each meta
   Pokémon, blended over 0, 1 and 2 shields. 50 is a tie. */
export const baseId = id => id.replace(/_shadow$/, '');
export const isMega = id => /_(mega|primal)(_[xyz])?$/.test(id);

const B1 = .55, B2 = .3, B3 = .15;
/* How this trio's Pokémon did in PvPoke's recorded battles. Tested 2026-12-31 on 114 recorded teams with each team's own games left
   out: this part followed the results (r .28), simulated coverage alone did not (r -.19). So it decides between similar trios. */
export const record = (fmt, ids) => fmt.rec ? ids.reduce((s, i) => s + (fmt.rec[i] || 0), 0) / ids.length * RW : 0;
const RW = .16;
export function scoreTeam(fmt, ids) {
  const rows = ids.map(i => fmt.rows[i]);
  if (rows.some(r => !r)) return null;
  let sum = 0, w = 0; const threats = [], wins = [];
  let covered = 0;
  fmt.meta.forEach((m, k) => {
    const v = rows.map(r => r[k]).sort((a, b) => b - a), wt = m.w;
    // the best answer matters most; a second answer means you are not stuck if you lose the lead
    const s = Math.min(70, v[0]) * B1 + Math.min(65, v[1]) * B2 + Math.min(60, v[2]) * B3;
    sum += s * wt; w += wt;
    if (v[0] > 50) covered++;
    if (v[0] < 50) threats.push({ id: m.id, v: v[0], n: 0 });
    else if (v[1] < 42) threats.push({ id: m.id, v: v[0] - 6, n: 1 });
    if (v[1] > 50) wins.push({ id: m.id, v: v[1] });
  });
  const raw = sum / w + record(fmt, ids);
  threats.sort((a, b) => a.v - b.v); wins.sort((a, b) => b.v - a.v);
  return { raw, score: toScore(fmt, raw), covered, of: fmt.meta.length, threats: threats.slice(0, 6), wins: wins.slice(0, 6), holes: threats.filter(t => !t.n).length };
}
/* 50 = an average trio of ranked picks in this format, 97 = the best trio the solver can find. */
export const toScore = (fmt, raw) => { const [mu, top] = fmt.scale || [48, 60]; return Math.max(1, Math.min(99, Math.round(50 + (raw - mu) / (top - mu) * 47))); };
export const grade = s => s >= 90 ? 'S' : s >= 80 ? 'A' : s >= 68 ? 'B' : s >= 55 ? 'C' : 'D';

/* Order a trio as lead / safe swap / closer using PvPoke's role scores. */
export function assignRoles(fmt, ids) {
  const R = id => fmt.byId.get(id)?.s || [50, 50, 50, 50, 50, 50];
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  let best = perms[0], bv = -1;
  for (const p of perms) { const v = R(ids[p[0]])[0] * 1.15 + R(ids[p[1]])[2] + R(ids[p[2]])[1]; if (v > bv) { bv = v; best = p; } }
  return best.map(i => ids[i]);
}
export function legalTeam(ids, dexOf) {
  const d = ids.map(dexOf);
  return new Set(d).size === ids.length && ids.filter(isMega).length <= 1;
}
/* Search trios from a pool of species ids. Deterministic for a given seed. */
export function generate(fmt, pool, dexOf, { count = 12, seed = 1, avoid = new Set(), perSpecies = 3, must = null, prior = null } = {}) {
  let r = seed * 48271 % 2147483647 || 1; const rnd = () => (r = r * 48271 % 2147483647) / 2147483647;
  const ids = [...new Set(pool)].filter(i => fmt.rows[i]).slice(0, 90), rows = ids.map(i => fmt.rows[i]), n = ids.length, M = fmt.meta.length;
  const W = fmt.meta.map(m => m.w), tot = W.reduce((a, b) => a + b, 0), dex = ids.map(dexOf), mega = ids.map(isMega);
  const jitter = ids.map(id => (rnd() - .5) * 2.2 + (prior ? prior(id) : 0) + (fmt.rec?.[id] || 0) * RW);
  const cand = [];
  for (let a = 0; a < n; a++) {
    if (must && ids[a] !== must && !ids.includes(must)) break;
    for (let b = a + 1; b < n; b++) {
      if (dex[a] === dex[b] || (mega[a] && mega[b])) continue;
      for (let c = b + 1; c < n; c++) {
        if (dex[c] === dex[a] || dex[c] === dex[b] || (mega[c] && (mega[a] || mega[b]))) continue;
        if (must && ids[a] !== must && ids[b] !== must && ids[c] !== must) continue;
        let s = 0; const A = rows[a], B = rows[b], C = rows[c];
        for (let k = 0; k < M; k++) {
          let x = A[k], y = B[k], z = C[k], t;
          if (x < y) { t = x; x = y; y = t; } if (y < z) { t = y; y = z; z = t; } if (x < y) { t = x; x = y; y = t; }
          s += ((x > 70 ? 70 : x) * B1 + (y > 65 ? 65 : y) * B2 + (z > 60 ? 60 : z) * B3) * W[k];
        }
        cand.push([s / tot + (jitter[a] + jitter[b] + jitter[c]) / 3, a, b, c]);
      }
    }
  }
  cand.sort((x, y) => y[0] - x[0]);
  const used = {}, pairs = new Set(), out = [];
  for (const [, a, b, c] of cand) {
    const t = [ids[a], ids[b], ids[c]], key = teamKey(t);
    if (avoid.has(key)) continue;
    if (t.some(i => i !== must && (used[i] || 0) >= perSpecies)) continue;
    const ps = [[t[0], t[1]], [t[0], t[2]], [t[1], t[2]]].map(p => p.sort().join('+'));
    if (ps.some(p => pairs.has(p) && !(must && p.includes(must)))) continue;
    t.forEach(i => used[i] = (used[i] || 0) + 1); ps.forEach(p => pairs.add(p));
    out.push(assignRoles(fmt, t));
    if (out.length >= count) break;
  }
  return out;
}
export const teamKey = ids => [...ids].sort().join('|');
/* Best single replacement for each slot, from a pool. */
export function swaps(fmt, ids, pool, dexOf, n = 3) {
  const now = scoreTeam(fmt, ids); if (!now) return [];
  const out = [];
  ids.forEach((old, i) => pool.forEach(p => {
    const t = ids.slice(); t[i] = p; if (p === old || !legalTeam(t, dexOf)) return;
    const s = scoreTeam(fmt, t); if (s && s.raw > now.raw + .15) out.push({ out: old, in: p, gain: s.score - now.score, raw: s.raw });
  }));
  out.sort((a, b) => b.raw - a.raw);
  const seen = new Set(); return out.filter(o => o.gain > 0 && !seen.has(o.in) && seen.add(o.in)).slice(0, n);
}
export function eligible(p, rules, cp) {
  if (!rules) return true;
  if (!rules.mega && (p.tags || []).includes('mega')) return false;
  if (rules.include?.length && !p.types.some(t => rules.include.includes(t))) return false;
  if (rules.exclude?.length && p.types.some(t => rules.exclude.includes(t))) return false;
  if (rules.ids?.length && !rules.ids.includes(p.speciesId) && !rules.ids.includes(baseId(p.speciesId))) return false;
  if (rules.ban?.length && (rules.ban.includes(p.speciesId) || rules.ban.includes(baseId(p.speciesId)))) return false;
  if (rules.banTags?.length && (p.tags || []).some(t => rules.banTags.includes(t))) return false;
  return true;
}
