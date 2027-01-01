// CP, level, IV-rank and power-up cost maths. Pure functions: used by the app, the tests and the data build.
export const CPM = [0.0939999967813491,0.135137430784308,0.166397869586944,0.192650914456886,0.215732470154762,0.236572655026622,0.255720049142837,0.273530381100769,0.290249884128570,0.306057381335773,0.321087598800659,0.335445032295077,0.349212676286697,0.362457748778790,0.375235587358474,0.387592411085168,0.399567276239395,0.411193549517250,0.422500014305114,0.432926413410414,0.443107545375824,0.453059953871985,0.462798386812210,0.472336077786704,0.481684952974319,0.490855810259008,0.499858438968658,0.508701756943992,0.517393946647644,0.525942508771329,0.534354329109191,0.542635762230353,0.550792694091796,0.558830599438087,0.566754519939422,0.574569148039264,0.582278907299041,0.589887911977272,0.597400009632110,0.604823657502073,0.612157285213470,0.619404110566050,0.626567125320434,0.633649181622743,0.640652954578399,0.647580963301656,0.654435634613037,0.661219263506722,0.667934000492096,0.674581899290818,0.681164920330047,0.687684905887771,0.694143652915954,0.700542893277978,0.706884205341339,0.713169102333341,0.719399094581604,0.725575616972598,0.731700003147125,0.734741011137376,0.737769484519958,0.740785574597326,0.743789434432983,0.746781208702482,0.749761044979095,0.752729105305821,0.755685508251190,0.758630366519684,0.761563837528228,0.764486065255226,0.767397165298461,0.770297273971590,0.773186504840850,0.776064945942412,0.778932750225067,0.781790064808426,0.784636974334716,0.787473583646825,0.790300011634826,0.792803950958807,0.795300006866455,0.797803921486970,0.800300002098083,0.802803892322847,0.805299997329711,0.807803863460723,0.810299992561340,0.812803834895026,0.815299987792968,0.817803806620319,0.820299983024597,0.822803778631297,0.825299978256225,0.827803750922782,0.830299973487854,0.832803753381377,0.835300028324127,0.837803755931569,0.840300023555755,0.842803729034748,0.845300018787384];
export const LEAGUES = [
  { key: 'L', cp: 500, name: 'Little', sym: 'Ⓛ', short: 'LL' },
  { key: 'G', cp: 1500, name: 'Great', sym: 'Ⓖ', short: 'GL' },
  { key: 'U', cp: 2500, name: 'Ultra', sym: 'Ⓤ', short: 'UL' },
  { key: 'M', cp: 10000, name: 'Master', sym: '★', short: 'ML' }
];
export const leagueByCp = cp => LEAGUES.find(l => l.cp === cp) || LEAGUES[3];
const idx = lvl => Math.round((lvl - 1) * 2);
export const cpmAt = lvl => CPM[idx(lvl)];
export function cpAt(b, iv, lvl) {
  const m = cpmAt(lvl);
  return Math.max(10, Math.floor((b.atk + iv[0]) * Math.sqrt(b.def + iv[1]) * Math.sqrt(b.hp + iv[2]) * m * m / 10));
}
export const hpAt = (b, iv, lvl) => Math.max(10, Math.floor((b.hp + iv[2]) * cpmAt(lvl)));

/* Every level at which this species + IVs shows exactly this CP (and HP, when known). */
export function levelsFor(b, iv, cp, hp) {
  const out = [];
  for (let l = 1; l <= 51; l += .5) {
    const c = cpAt(b, iv, l);
    if (c === cp && (!hp || hpAt(b, iv, l) === hp)) out.push(l);
    if (c > cp) break;
  }
  return out;
}
/* All IV spreads that could produce a CP/HP pair, for when there is no appraisal. */
export function ivsFor(b, cp, hp) {
  const out = [];
  for (let l = 1; l <= 51; l += .5) {
    for (let s = 0; s < 16; s++) {
      if (hp && Math.max(10, Math.floor((b.hp + s) * cpmAt(l))) !== hp) continue;
      for (let a = 0; a < 16; a++) for (let d = 0; d < 16; d++) if (cpAt(b, [a, d, s], l) === cp) out.push({ iv: [a, d, s], level: l });
    }
  }
  return out;
}
/* Highest level at or under the CP cap. */
export function bestLevel(b, iv, cap, max = 50) {
  if (cap >= 10000) return max;
  let lo = 0, hi = idx(max);
  const s = (b.atk + iv[0]) * Math.sqrt(b.def + iv[1]) * Math.sqrt(b.hp + iv[2]) / 10;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (Math.floor(s * CPM[mid] * CPM[mid]) <= cap) lo = mid; else hi = mid - 1; }
  return lo / 2 + 1;
}
const tables = new Map();
function table(b, cap, max) {
  const k = `${b.atk},${b.def},${b.hp},${cap},${max}`;
  let t = tables.get(k);
  if (t) return t;
  const prod = new Float64Array(4096), at = new Uint8Array(4096), top = idx(max), D = [], H = []; let best = 0; for (let i = 0; i < 16; i++) { D.push(Math.sqrt(b.def + i)); H.push(Math.sqrt(b.hp + i)); }
  for (let a = 0; a < 16; a++) for (let d = 0; d < 16; d++) {
    let i = top; const g = (b.atk + a) * D[d]; // more HP never means a higher level, so the search only ever walks down
    for (let s = 0; s < 16; s++) { if (cap < 10000) { const f = g * H[s] / 10; while (i > 0 && Math.floor(f * CPM[i] * CPM[i]) > cap) i--; } const m = CPM[i], v = (b.atk + a) * m * (b.def + d) * m * Math.max(10, Math.floor((b.hp + s) * m)); prod[a * 256 + d * 16 + s] = v; at[a * 256 + d * 16 + s] = i; if (v > best) best = v; }
  }
  t = { prod, best, at };
  if (tables.size > 900) tables.clear(); // about 30 MB
  tables.set(k, t);
  return t;
}
const product = (b, iv, lvl) => { const m = cpmAt(lvl); return (b.atk + iv[0]) * m * (b.def + iv[1]) * m * Math.max(10, Math.floor((b.hp + iv[2]) * m)); };
/* PvP IV rank: 1 is best of 4,096. pct is stat product compared with rank 1. */
/* The box is valued again after every change, mostly with the same questions, so the answers are kept. */
const known = new Map();
export function ivRank(b, iv, cap, max = 50) {
  const k = `${b.atk},${b.def},${b.hp},${iv},${cap},${max}`, old = known.get(k); if (old) return { ...old };
  const level = bestLevel(b, iv, cap, max), { prod, best } = table(b, cap, max), v = product(b, iv, level);
  let n = 1; for (let i = 0; i < 4096; i++) if (prod[i] > v) n++;
  const r = { rank: n, pct: v / best * 100, level, cp: cpAt(b, iv, level) }; if (known.size > 8e4) known.clear(); known.set(k, r); return { ...r };
}
/* For every spread at once: how close it comes to the best one, in percent, and the level it stops at (as an index into CPM). */
export function allPcts(b, cap, max = 50) { const t = table(b, cap, max); return { pct: t.pct ||= Float32Array.from(t.prod, v => v / t.best * 100), at: t.at }; }
/* Every spread a species can have at this CP, with the lowest level that fits. */
export function spreads(b, cp) { const i = [], l = [], D = [], H = []; for (let k = 0; k < 16; k++) { D.push(Math.sqrt(b.def + k)); H.push(Math.sqrt(b.hp + k)); } const at = (f, k) => Math.max(10, Math.floor(f * CPM[k] * CPM[k])); for (let a = 0; a < 16; a++) for (let d = 0; d < 16; d++) for (let s = 0; s < 16; s++) { const f = (b.atk + a) * D[d] * H[s] / 10; let lo = 0, hi = 100; while (lo < hi) { const m = (lo + hi) >> 1; if (at(f, m) >= cp) hi = m; else lo = m + 1; } if (at(f, lo) === cp) { i.push(a * 256 + d * 16 + s); l.push(lo); } } return { i: Uint16Array.from(i), l: Uint8Array.from(l) }; }
/* The rank of every one of the 4,096 spreads at once; i is attack × 256 + defense × 16 + HP. */
export function allRanks(b, cap, max = 50) { const { prod } = table(b, cap, max), o = Array.from({ length: 4096 }, (_, i) => i).sort((x, y) => prod[y] - prod[x]), r = new Uint16Array(4096); for (let k = 0, n = 1; k < 4096; k++) { if (k && prod[o[k]] < prod[o[k - 1]]) n = k + 1; r[o[k]] = n; } return r; }
/* The same rank the way Poké Genie shows it: the share of all 4,096 IV spreads that aren't better. Rank 226 is 94.5%. */
export const beats = rank => Math.round((1 - (rank - 1) / 4096) * 1e4) / 100;
export const cut = v => v >= 100 ? '100' : (Math.floor(v * 10 + 1e-6) / 10).toFixed(1); // one decimal, never rounded up, as Poké Genie writes it
export function topIvs(b, cap, n = 10, max = 50) {
  const all = Array.from({ length: 4096 }, (_, i) => { const iv = [i >> 8, (i >> 4) & 15, i & 15]; return [product(b, iv, bestLevel(b, iv, cap, max)), iv]; });
  return all.sort((x, y) => y[0] - x[0]).slice(0, n).map(([, iv]) => ({ iv, ...ivRank(b, iv, cap, max) }));
}
/* Power-up costs from the game's own upgrade table (levels 1–50). */
const DUST = [200,200,400,400,600,600,800,800,1000,1000,1300,1300,1600,1600,1900,1900,2200,2200,2500,2500,3000,3000,3500,3500,4000,4000,4500,4500,5000,5000,6000,6000,7000,7000,8000,8000,9000,9000,10000,10000,11000,11000,12000,12000,13000,13000,14000,14000,15000];
const CANDY = [1,1,1,1,1,1,1,1,1,1,2,2,2,2,2,2,2,2,2,2,3,3,3,3,3,4,4,4,4,4,6,6,8,8,10,10,12,12,15];
const XL = [10,10,12,12,15,15,17,17,20,20];
export function powerCost(from, to, kind = 'normal', lucky = false) {
  const mult = kind === 'shadow' ? 1.2 : kind === 'purified' ? .9 : 1;
  let dust = 0, candy = 0, xl = 0;
  for (let l = from; l < to; l += .5) {
    const i = Math.floor(l) - 1;
    dust += Math.ceil(DUST[Math.min(i, 48)] * mult * (lucky ? .5 : 1));
    if (l < 40) candy += Math.ceil(CANDY[i] * mult); else xl += Math.ceil(XL[Math.min(i - 39, 9)] * mult);
  }
  return { dust, candy, xl };
}
/* In-game nickname in the style Poké Genie uses, such as “TyphlosⒼ94.5”. Names hold 12 characters: the species is cut, never the league or number. */
export function nickname(name, cap, share) {
  const tail = leagueByCp(cap).sym + cut(share);
  return name.replace(/\s*\(.*?\)/g, '').slice(0, 12 - [...tail].length).trimEnd() + tail;
}

export const TYPES = ['normal','fighting','flying','poison','ground','rock','bug','ghost','steel','fire','water','grass','electric','psychic','ice','dragon','dark','fairy'];
const SE = { normal: '', fighting: 'normal rock steel ice dark', flying: 'fighting bug grass', poison: 'grass fairy', ground: 'poison rock steel fire electric', rock: 'flying bug fire ice', bug: 'grass psychic dark', ghost: 'ghost psychic', steel: 'rock ice fairy', fire: 'bug steel grass ice', water: 'ground rock fire', grass: 'ground rock water', electric: 'flying water', psychic: 'fighting poison', ice: 'flying ground grass dragon', dragon: 'dragon', dark: 'ghost psychic', fairy: 'fighting dragon dark' };
const NVE = { normal: 'rock steel', fighting: 'flying poison bug psychic fairy', flying: 'rock steel electric', poison: 'poison ground rock ghost', ground: 'bug grass', rock: 'fighting ground steel', bug: 'fighting flying poison ghost steel fire fairy', ghost: 'dark', steel: 'steel fire water electric', fire: 'rock fire water dragon', water: 'water grass dragon', grass: 'flying poison bug steel fire grass dragon', electric: 'grass electric dragon', psychic: 'steel psychic', ice: 'steel fire water ice', dragon: 'steel', dark: 'fighting dark fairy', fairy: 'poison steel fire' };
const IMM = { normal: 'ghost', fighting: 'ghost', poison: 'steel', ground: 'flying', ghost: 'normal', electric: 'ground', psychic: 'dark', dragon: 'fairy' };
const has = (o, a, d) => (o[a] || '').split(' ').includes(d);
export function eff(atk, types) {
  let m = 1;
  for (const d of types) { if (!d || d === 'none') continue; m *= has(SE, atk, d) ? 1.6 : has(NVE, atk, d) ? .625 : has(IMM, atk, d) ? .390625 : 1; }
  return m;
}
