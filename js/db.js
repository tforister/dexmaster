// Game data access. init() must finish before anything else is used.
export const DB = { sp: new Map(), mv: new Map(), byDex: new Map(), megas: new Map(), evo: {}, pve: {}, ranks: {}, uses: null, max: null, size: null, candy: {}, art: {}, season: null, meta: null, changes: [], formats: new Map(), search: [] };
const cache = new Map();
export async function load(f) {
  if (!cache.has(f)) cache.set(f, fetch('data/' + f).then(r => { if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.json(); }).catch(e => { cache.delete(f); throw e; }));
  return cache.get(f);
}
export const plain = id => id.replace(/_shadow$/, '');
/* Candy is shared by a whole family. This is the first Pokémon in it. */
export function family(id) { let p = DB.sp.get(plain(megaBase(plain(id)))); for (let i = 0; i < 4 && p?.family?.parent && DB.sp.get(p.family.parent); i++) p = DB.sp.get(p.family.parent); return p ? plain(p.speciesId) : plain(id); }
export const candyKey = id => sp(family(id))?.dex ?? 0; // regions and forms share their candy
/* What the scanner last saw for this family: c Candy, x XL Candy, m Mega Energy. null when it hasn't been read. */
export const jarOf = id => DB.candy?.[candyKey(id)] || null;
export const megaBase = id => id.replace(/_(mega|primal)(_[xyz])?$/, '');
export function index(core) {
  DB.evo = core.evo; DB.pve = core.pve; DB.stuck = new Set(core.stuck || []);
  for (const m of core.moves) DB.mv.set(m.moveId, m);
  for (const p of core.pokemon) {
    p.types = p.types.filter(t => t && t !== 'none'); DB.sp.set(p.speciesId, p);
    const t = p.tags || [];
    p.shadow = t.includes('shadow'); p.mega = t.includes('mega'); p.dup = t.some(x => /^duplicate/.test(x)) || !!p.aliasId;
    if (p.mega) { const b = megaBase(p.speciesId); (DB.megas.get(b) || DB.megas.set(b, []).get(b)).push(p.speciesId); }
    else if (!p.shadow && !p.dup) (DB.byDex.get(p.dex) || DB.byDex.set(p.dex, []).get(p.dex)).push(p.speciesId);
  }
  /* PvPoke's families have a few slips: Gastrodon has no parent, Carkol's is a Boltund, and Sinistcha evolves into Poltchageist. Where the game file knows better, it counts. */
  const from = new Map(); for (const [a, l] of Object.entries(DB.evo || {})) for (const b of Object.keys(l)) (from.get(b) || from.set(b, []).get(b)).push(a);
  for (const [id, p] of DB.sp) { if (p.shadow || p.mega) continue; const l = from.get(id), f = p.family || {}, back = q => !!DB.evo[q]?.[id], q = l ? (l.includes(f.parent) ? f.parent : l[0]) : DB.evo[id]?.[f.parent] ? undefined : f.parent, e = f.evolutions?.filter(x => !back(x)); if (q !== f.parent || e?.length !== f.evolutions?.length) p.family = { ...f, parent: q, evolutions: e }; }
  DB.search = core.pokemon.filter(p => !p.dup && !p.shadow).map(p => ({ id: p.speciesId, n: p.speciesName.toLowerCase(), d: p.dex, mega: p.mega, rel: p.released }));
}
/* The Pokémon a family starts with, such as Charmander for Charizard. */
export const firstOf = id => { let p = DB.sp.get(id), n = 0; while (p?.family?.parent && DB.sp.has(p.family.parent) && n++ < 4) p = DB.sp.get(p.family.parent); return p?.speciesId || id; };
export async function init() {
  const [core, season, ranks, meta, changes, art, uses, max, size] = await Promise.all([load('core.json'), load('season.json'), load('ranks.json'), load('meta.json'), load('changes.json'), load('art.json').catch(() => ({})), load('uses.json').catch(() => null), load('max.json').catch(() => null), load('size.json').catch(() => null)]);
  index(core); Object.assign(DB, { season, ranks, meta, changes, art, uses, max, size });
  season.formats.forEach(f => DB.formats.set(f.id, f));
}
export async function format(id) {
  const d = await load(`formats/${id}.json`);
  if (!d.byId) { d.byId = new Map(d.rank.map((r, i) => [r.id, Object.assign(r, { r: i + 1 })])); d.info = { ...d.info, ...DB.formats.get(id) }; }
  return d;
}
export const sp = id => DB.sp.get(id);
export const name = id => (sp(id)?.speciesName || id).replace(' (Shadow)', '').replace(/^(.*) \((Alolan|Galarian|Hisuian|Paldean|Mega|Primal)( [XYZ])?\)/, (_, n, f, x) => `${f} ${n}${x || ''}`);
export const full = id => name(id) + (/_shadow$/.test(id) ? ' (Shadow)' : '');
export const dexOf = id => sp(id)?.dex;
export const move = id => DB.mv.get(id);
export const mvName = id => move(id)?.name || id;
export const isElite = (id, m) => !!(sp(id)?.eliteMoves?.includes(m) || sp(id)?.legacyMoves?.includes(m));
export const formatFor = cp => ({ 500: 'little-500', 1500: 'all-1500', 2500: 'all-2500', 10000: 'all-10000' })[cp];
export const lgKey = f => /^(all|mega)-/.test(f.id) ? { 500: 'L', 1500: 'G', 2500: 'U', 10000: 'M' }[f.cp] : f.cp === 500 ? 'L' : 'C';
/* rotation helpers */
export function rotationsNow(now = Date.now()) {
  const r = DB.season.rotations, cur = r.find(x => Date.parse(x.start) <= now && Date.parse(x.end) > now);
  return { cur, next: r.filter(x => Date.parse(x.start) > now) };
}
export const fname = f => f[0] === '?' ? f.slice(1) : (DB.formats.get(f)?.name || f);
export function find(q, n = 8, { mega = false } = {}) {
  q = q.trim().toLowerCase(); if (!q) return [];
  const s = DB.search.filter(x => (mega || !x.mega) && (x.n.includes(q) || String(x.d) === q));
  return s.sort((a, b) => (b.n.startsWith(q) - a.n.startsWith(q)) || (b.rel - a.rel) || a.n.length - b.n.length || a.d - b.d).slice(0, n).map(x => x.id);
}

export const short = f => fname(f).replace(/^(Great|Ultra|Master) League: Mega Edition$/, '$1 (Mega)').replace(/^(Great|Ultra|Master) League$/, '$1').replace(/: Great League Edition$/, '');
/* What the game shows by default: no region or form. */
export const bare = id => (sp(id)?.speciesName || id).replace(/\s*\(.*?\)/g, '');
/* Pictures load from PokeAPI's public sprite set at run time. None are stored in this project. */
/* A costume's own picture, from the game's set as PokeMiners publishes it. co is the middle of its file name. Many costumes can't evolve. */
export const COART = 'https://raw.githubusercontent.com/PokeMiners/pogo_assets/master/Images/Pokemon%20-%20256x256/Addressable%20Assets/';
export const coUrl = (id, co, shiny) => `${COART}pm${sp(id)?.dex ?? 0}.${co.replace(/[^\w.]/g, '')}${shiny ? '.s' : ''}.icon.png`;
/* “April 2020”, “GO Fest 2021”. */
export function coName(co) { const t = co.split('.').filter(x => x !== 'g2' && !/^f(ALOLA|GALARIAN|HISUIAN|PALDEA|AVERAGE|SMALL|LARGE|SUPER)$/.test(x)).pop().slice(1).replace(/_NOEVOLVE$/i, '').replace(/_0\d$|_[A-E](_0\d)?$/, ''), W = { COPY: 'Clone', GOFEST: 'GO Fest', GOTOUR: 'GO Tour', WCS: 'World Championships', JAN: 'January', FEB: 'February', TSHIRT: 'T-shirt', WILDAREA: 'Wild Area', TCG: 'Trading Card Game', ANNIV: 'anniversary', '5TH': '5th', MSCARF: 'scarf', SSCARF: 'scarf', MTIARA: 'tiara', STIARA: 'tiara', OF: 'of' }; return /^\d{4}$/.test(t) ? t : t.split('_').map((w, i) => W[w.toUpperCase()] || (i && /^(HAT|BANDANA|CAP|GOGGLES|MONOCLE|HELMET|RED|BLUE|YELLOW|STAR|TRAIN|CONDUCTOR|ANNIVERSARY|YEAR)$/i.test(w) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase())).join(' '); }
/* This look can't evolve: the costume's name says so, or the game file does. */
export const stuck = e => /_NOEVOLVE/i.test(e?.co || '') || (e?.co?.[0] === 'f' && !!DB.stuck?.has(`${sp(e.id)?.dex}|${e.co.slice(1).replace(/\.g2$/, '')}`));
export const ART = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/';
export function artUrl(id, shiny) { const k = String(DB.art[plain(id)] ?? sp(id)?.dex ?? 0), s = shiny ? 'shiny/' : ''; return ART + (k[0] === 'a' ? `official-artwork/${s}${k.slice(1)}` : `home/${s}${k}`) + '.png'; }
