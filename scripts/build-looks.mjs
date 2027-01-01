// Turns the game's own storage pictures into fingerprints, so the storage list scan can tell species, forms, shinies and costumes apart.
// A fingerprint is a 12 by 12 grid of rough colors. For a costume there are also the few dots where it differs from the plain look.
// No picture is stored here, only these numbers. Runs with the nightly data build and then only reads pictures that are new or changed.
//   node scripts/build-looks.mjs [folder]   folder: a local copy of the pictures, to build everything from scratch
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import zlib from 'node:zlib'; import { execFileSync as git } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data'), REPO = 'PokeMiners/pogo_assets', DIR = 'Images/Pokemon - 256x256/Addressable Assets';
export const N = 12, FINE = 64, DOTS = 40, ONE = N * N * 2, CO = 2 + DOTS * 6;

/* ---------- PNG: 8-bit RGBA, palette or RGB, not interlaced ---------- */
export function png(buf) {
  let p = 8, w, h, type, pal, alpha; const idat = [];
  while (p < buf.length) { const n = buf.readUInt32BE(p), t = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + n); if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); type = d[9]; if (d[8] !== 8 || d[12]) throw new Error('Unknown PNG kind'); } else if (t === 'PLTE') pal = d; else if (t === 'tRNS') alpha = d; else if (t === 'IDAT') idat.push(d); p += n + 12; }
  const c = { 6: 4, 2: 3, 3: 1, 4: 2, 0: 1 }[type], raw = zlib.inflateSync(Buffer.concat(idat)), s = w * c, px = Buffer.alloc(s * h), out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) { const f = raw[y * (s + 1)]; for (let x = 0; x < s; x++) { const v = raw[y * (s + 1) + 1 + x], a = x >= c ? px[y * s + x - c] : 0, b = y ? px[(y - 1) * s + x] : 0, e = x >= c && y ? px[(y - 1) * s + x - c] : 0; let q = 0; if (f === 1) q = a; else if (f === 2) q = b; else if (f === 3) q = (a + b) >> 1; else if (f === 4) { const k = a + b - e, i = Math.abs(k - a), j = Math.abs(k - b), l = Math.abs(k - e); q = i <= j && i <= l ? a : j <= l ? b : e; } px[y * s + x] = v + q; } }
  for (let i = 0; i < w * h; i++) { const q = i * c, o = i * 4; if (type === 6) out.set(px.subarray(q, q + 4), o); else if (type === 2) { out.set(px.subarray(q, q + 3), o); out[o + 3] = 255; } else if (type === 3) { const k = px[q]; out.set(pal.subarray(k * 3, k * 3 + 3), o); out[o + 3] = alpha && k < alpha.length ? alpha[k] : 255; } else { out[o] = out[o + 1] = out[o + 2] = px[q]; out[o + 3] = type === 4 ? px[q + 1] : 255; } }
  return { w, h, d: out };
}
/* Averages onto an n by n grid: color times alpha, and alpha. */
export function grid({ w, h, d }, n) {
  const o = new Float32Array(n * n * 4), kx = w / n, ky = h / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let r = 0, g = 0, b = 0, a = 0, z = 0; const x0 = i * kx, x1 = x0 + kx, y0 = j * ky, y1 = y0 + ky; for (let y = Math.floor(y0); y < y1; y++) for (let x = Math.floor(x0); x < x1; x++) { const f = (Math.min(x + 1, x1) - Math.max(x, x0)) * (Math.min(y + 1, y1) - Math.max(y, y0)), k = (y * w + x) * 4, t = d[k + 3] / 255 * f; r += d[k] * t; g += d[k + 1] * t; b += d[k + 2] * t; a += t; z += f; } o.set([r / z, g / z, b / z, a / z], (j * n + i) * 4); }
  return o;
}
const four = v => Math.min(15, Math.floor(v / 16)), coarse = im => { const g = grid(im, N), o = Buffer.alloc(ONE); for (let i = 0; i < N * N; i++) { const [r, q, b, a] = g.subarray(i * 4, i * 4 + 4), A = Math.round(a * 15); o[i * 2] = A ? four(r) << 4 | four(q) : 0; o[i * 2 + 1] = A ? four(b) << 4 | A : 0; } return o; };
const PAPER = [246, 253, 246], over = (g, i) => [0, 1, 2].map(c => g[i * 4 + c] + PAPER[c] * (1 - g[i * 4 + 3])), pack = (g, i) => g[i * 4 + 3] < .5 ? 0x8000 : (q => q[0] >> 3 << 10 | q[1] >> 3 << 5 | q[2] >> 3)(over(g, i).map(v => Math.min(255, Math.max(0, Math.round(v)))));
/* The dots where the costume stands out most from the plain look. None when the two pictures are the same. */
function dots(a, b) { const l = []; for (let i = 0; i < FINE * FINE; i++) { const p = over(a, i), q = over(b, i), d = (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2])) / 3; if (d > 20) l.push([d, i]); } if (l.length < 6) return null; return l.sort((x, y) => y[0] - x[0]).slice(0, DOTS).map(x => x[1]); }

/* ---------- names: pm468.cAPRIL_2020_NOEVOLVE.s.icon.png ---------- */
const DEF = { 412: 'burmy_plant', 413: 'wormadam_plant', 421: 'cherrim_overcast', 487: 'giratina_altered', 492: 'shaymin_land', 555: 'darmanitan_standard', 641: 'tornadus_incarnate', 642: 'thundurus_incarnate', 645: 'landorus_incarnate', 647: 'keldeo_ordinary', 648: 'meloetta_aria', 681: 'aegislash_shield', 710: 'pumpkaboo_average', 711: 'gourgeist_average', 741: 'oricorio_baile', 745: 'lycanroc_midday', 774: 'minior_meteor', 877: 'morpeko_full_belly', 888: 'zacian_hero', 889: 'zamazenta_hero', 892: 'urshifu_single_strike', 902: 'basculegion_male', 905: 'enamorus_incarnate', 964: 'palafin_zero', 978: 'tatsugiri_curly', 876: 'indeedee_male' };
const WORD = { ALOLA: 'alolan', GALARIAN_STANDARD: 'galarian_standard', PALDEA_COMBAT: 'combat', PALDEA_BLAZE: 'blaze', PALDEA_AQUA: 'aqua', PALDEA: 'paldean', TEN_PERCENT: '10', COMPLETE_TEN_PERCENT: '10', FIFTY_PERCENT: '', COMPLETE_FIFTY_PERCENT: '', POMPOM: 'pom_pom', METEOR: 'meteor', BURMY_PLANT: 'plant', BURMY_SANDY: 'sandy', BURMY_TRASH: 'trash', WORMADAM_PLANT: 'plant', WORMADAM_SANDY: 'sandy', WORMADAM_TRASH: 'trash', NORMAL: '', A: 'armored' };
export function parse(file) {
  const t = file.replace(/\.icon\.png$/, '').split('.'), dex = +t.shift().slice(2), o = { dex, sy: 0, g: 0, f: '', c: '' }; for (const x of t) if (x === 's') o.sy = 1; else if (x === 'g2') o.g = 2; else if (x[0] === 'f') o.f = x.slice(1); else if (x[0] === 'c') o.c = x;
  if (o.f && !o.c && (/20\d\d/.test(o.f) || (dex === 25 && !/^(NORMAL|GIGANTAMAX)$/.test(o.f)))) { o.c = 'f' + o.f; o.f = ''; } return o; // c keeps the letter in front, so the picture's address can be put together again
}
export function idOf(o, by) {
  const l = by.get(o.dex); if (!l) return null; const plain = l.includes(DEF[o.dex]) ? DEF[o.dex] : l.find(i => !/_(mega|primal)/.test(i) && !l.some(j => j !== i && i.startsWith(j + '_'))) || l[0]; if (!o.f) return o.g === 2 ? l.find(i => /_female$/.test(i)) || plain : plain;
  if (/^(GIGANTAMAX|ETERNAMAX|BREAD_DOUGH)/.test(o.f)) return null; if (/^(MEGA|PRIMAL|SUPER_MEGA)/.test(o.f)) return plain; // shown while it's Mega Evolved
  const w = (WORD[o.f] ?? (o.dex === 774 && !/^METEOR/.test(o.f) ? 'core' : o.f)).toLowerCase(); if (!w) return plain; const s = i => i.split('_'), t = w.split('_'), short = f => l.filter(i => !/_mega/.test(i) && f(i)).sort((a, b) => a.length - b.length)[0], hit = short(i => i.endsWith('_' + w)) || short(i => t.every(x => s(i).includes(x))) || plain;
  return by.out?.has(hit) ? hit : l.find(i => by.out?.has(i) && hit.startsWith(i + '_')) || hit; // forms the rankings count as one
}

/* ---------- the two files ---------- */
/* looks.json: { n: [name, …], id: [species, …], c: [[look, plain look], …] }. looks.bin (gzip): one fingerprint each, then the costume dots. */
const key = o => `${o.dex}${o.f ? '.' + o.f : ''}${o.c ? '~' + o.c : ''}${o.g ? '.g2' : ''}${o.sy ? '.s' : ''}`;
export function assemble(files, get, by) {
  const L = [], seen = new Map(), fine = new Map();
  for (const f of files) { const o = parse(f), id = idOf(o, by); if (!id) continue; const g = get(f); if (!g) continue; L.push({ f, o, id, k: key(o), g }); }
  const plainOf = x => L.find(y => y.o.dex === x.o.dex && !y.o.c && y.o.f === x.o.f && y.o.g === x.o.g && y.o.sy === x.o.sy) || L.find(y => y.o.dex === x.o.dex && !y.o.c && y.o.f === x.o.f && y.o.sy === x.o.sy) || L.find(y => y.o.dex === x.o.dex && !y.o.c && y.o.sy === x.o.sy);
  const keep = L.filter(x => { if (x.o.c) { const b = plainOf(x); x.b = b; x.d = b && x.g.fine && b.g.fine ? dots(x.g.fine, b.g.fine) : null; return !b || !!x.d; } if (!x.o.f && L.some(y => y !== x && y.o.f && !y.o.c && y.o.dex === x.o.dex && y.o.sy === x.o.sy && y.id !== x.id && y.g.coarse.equals(x.g.coarse))) return false; /* the same picture with a form's name on it knows better */ const k = `${x.o.dex}|${x.o.sy}|${x.id}|${x.g.coarse.toString('latin1')}`; if (seen.has(k)) return false; seen.set(k, 1); return true; });
  const at = new Map(keep.map((x, i) => [x, i])), same = b => at.get(b) ?? keep.findIndex(y => !y.o.c && y.id === b.id && y.o.sy === b.o.sy), cos = keep.filter(x => x.o.c && x.b), bin = Buffer.alloc(keep.length * ONE + cos.length * DOTS * 6);
  keep.forEach((x, i) => x.g.coarse.copy(bin, i * ONE)); cos.forEach((x, n) => x.d.concat(Array(DOTS).fill(0xffff)).slice(0, DOTS).forEach((i, k) => { const p = keep.length * ONE + n * DOTS * 6 + k * 6; bin.writeUInt16LE(i, p); if (i !== 0xffff) { bin.writeUInt16LE(pack(x.g.fine, i), p + 2); bin.writeUInt16LE(pack(x.b.g.fine, i), p + 4); } }));
  return { json: { v: 1, n: keep.map(x => x.k), id: keep.map(x => x.id), c: cos.map(x => [at.get(x), same(x.b)]) }, bin };
}
export const species = core => { const by = new Map(); by.out = new Set(core.pokemon.filter(p => p.released).map(p => p.speciesId)); for (const p of core.pokemon) { if (/_shadow$/.test(p.speciesId) || p.aliasId || (p.tags || []).some(t => /^dup/.test(t))) continue; (by.get(p.dex) || by.set(p.dex, []).get(p.dex)).push(p.speciesId); } return by; };
export async function buildLooks(core, from = null) {
  const src = path.join(OUT, 'looks-src.json'), had = fs.existsSync(src) ? JSON.parse(fs.readFileSync(src, 'utf8')) : {}, now = {}, by = species(core); let list;
  if (from) list = fs.readdirSync(from).filter(f => f.endsWith('.icon.png')).map(f => [f, null]);
  else { const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'looks-')); try { git('git', ['clone', '-q', '--depth', '1', '--filter=blob:none', '--no-checkout', `https://github.com/${REPO}.git`, tmp]); list = git('git', ['-C', tmp, 'ls-tree', '-z', 'HEAD', DIR + '/'], { maxBuffer: 1e8 }).toString().split('\0').filter(l => l.endsWith('.icon.png')).map(l => [path.basename(l.split('\t')[1]), l.split(/\s/)[2].slice(0, 8)]); } finally { fs.rmSync(tmp, { recursive: true, force: true }); } } // only the list of files, no pictures
  if (list.length < 3000) throw new Error('the picture list looks incomplete'); const crypto = await import('node:crypto'), fresh = list.filter(([f, s]) => from || had[f] !== s); if (!fresh.length && Object.keys(had).length === list.length) return null;
  // Costume dots need the plain look too, so a Pokémon is done again as a whole.
  const dex = new Set(fresh.map(([f]) => parse(f).dex)), gone = Object.keys(had).filter(f => !list.some(x => x[0] === f)); gone.forEach(f => dex.add(parse(f).dex)); const read = new Map(), todo = list.filter(([f]) => dex.has(parse(f).dex)); console.log(`Pictures: ${fresh.length} new or changed, reading ${todo.length}`);
  const one = async ([f]) => { let b; if (from) b = fs.readFileSync(path.join(from, f)); else for (let k = 0; ; k++) { try { const r = await fetch(`https://raw.githubusercontent.com/${REPO}/master/${DIR.split('/').map(encodeURIComponent).join('/')}/${encodeURIComponent(f)}`); if (!r.ok) throw new Error(r.status); b = Buffer.from(await r.arrayBuffer()); break; } catch (e) { if (k > 2) throw new Error(`${f}: ${e.message}`); } } const im = png(b); now[f] = crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex').slice(0, 8); read.set(f, { coarse: coarse(im), fine: grid(im, FINE) }); };
  for (let i = 0; i < todo.length; i += 24) await Promise.all(todo.slice(i, i + 24).map(one));
  const done = assemble(todo.map(x => x[0]).sort(), f => read.get(f), by); let { json, bin } = done; const J = path.join(OUT, 'looks.json'), B = path.join(OUT, 'looks.bin');
  { const old = !from && fs.existsSync(J), o = old ? JSON.parse(fs.readFileSync(J, 'utf8')) : { n: [], id: [], c: [] }, ob = old ? zlib.gunzipSync(fs.readFileSync(B)) : Buffer.alloc(0), d = k => parseInt(k), L = [...o.n.map((k, i) => ({ k, id: o.id[i], b: ob.subarray(i * ONE, (i + 1) * ONE) })).filter(x => !dex.has(d(x.k))), ...json.n.map((k, i) => ({ k, id: json.id[i], b: bin.subarray(i * ONE, (i + 1) * ONE) }))], C = [...o.c.map(([a, b], i) => ({ a: o.n[a], b: o.n[b], d: ob.subarray(o.n.length * ONE + i * DOTS * 6, o.n.length * ONE + (i + 1) * DOTS * 6) })).filter(x => !dex.has(d(x.a))), ...json.c.map(([a, b], i) => ({ a: json.n[a], b: json.n[b], d: bin.subarray(json.n.length * ONE + i * DOTS * 6, json.n.length * ONE + (i + 1) * DOTS * 6) }))]; L.sort((x, y) => d(x.k) - d(y.k) || (x.k < y.k ? -1 : 1)); C.sort((x, y) => d(x.a) - d(y.a) || (x.a < y.a ? -1 : 1)); // always the same order, so a night without news changes nothing
    const at = new Map(L.map((x, i) => [x.k, i])); json = { v: 1, n: L.map(x => x.k), id: L.map(x => x.id), c: C.map(x => [at.get(x.a), at.get(x.b)]) }; bin = Buffer.concat([...L.map(x => x.b), ...C.map(x => x.d)]); }
  const all = Object.fromEntries(list.map(([f, s]) => [f, now[f] || s]).sort((a, b) => a[0] < b[0] ? -1 : 1)); fs.writeFileSync(J, JSON.stringify(json)); fs.writeFileSync(B, zlib.gzipSync(bin, { level: 9 })); fs.writeFileSync(src, JSON.stringify(all)); return { looks: json.n.length, costumes: json.c.length, kb: Math.round(fs.statSync(B).size / 1024) };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(await buildLooks(JSON.parse(fs.readFileSync(path.join(OUT, 'core.json'), 'utf8')), process.argv[2] || null));
