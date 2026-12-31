// Reads Pokémon GO appraisal screenshots and screen recordings on the device. Nothing is uploaded.
// The three bars are measured from pixels, CP/HP/name are read as text, and every read is then checked
// against the game's own CP formula, which catches almost all misreads.
import { solve } from './boxlogic.js';

const orange = (r, g, b) => r > 195 && g > 95 && g < 205 && b < 140 && r - b > 75 && r - g > 25 && g - b > 35;
const red = (r, g, b) => r > 185 && g > 75 && g < 165 && b > 75 && b < 175 && r - g > 45 && Math.abs(g - b) < 38;
const gray = (r, g, b) => { const a = Math.min(r, g, b), z = Math.max(r, g, b); return a >= 203 && z <= 240 && z - a <= 14; };
const green = (r, g, b) => g > 195 && r < 165 && b > 120 && b < 215 && g - r > 60;

/* Find the Attack/Defense/HP bars. Returns {iv, box} or null. */
export function readBars({ data, width: W, height: H }) {
  const rows = [], gap = Math.max(3, W * .022);
  for (let y = Math.floor(H * .4); y < H * .985; y++) {
    let s = null, miss = 0;
    const end = () => { if (s && s.x1 - s.x0 > W * .22 && s.x1 - s.x0 < W * .62) rows.push({ y, ...s }); s = null; miss = 0; };
    for (let x = Math.floor(W * .04); x < W * .8; x++) {
      const i = (y * W + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2], o = orange(r, g, b), d = !o && red(r, g, b), e = !o && !d && gray(r, g, b);
      if (o || d || e) { s ||= { x0: x, x1: x, o: 0, d: 0, e: 0 }; s.x1 = x; o ? s.o++ : d ? s.d++ : s.e++; miss = 0; } else if (s && ++miss > gap) end();
    }
    end();
  }
  const bars = [], tol = W * .022;
  for (const r of rows) { const b = bars.find(b => r.y - b.y1 <= 2 && Math.abs(b.x0 - r.x0) < tol && Math.abs(b.x1 - r.x1) < tol); if (b) { b.y1 = r.y; b.rows.push(r); } else bars.push({ x0: r.x0, x1: r.x1, y0: r.y, y1: r.y, rows: [r] }); }
  const ok = bars.filter(b => b.y1 - b.y0 >= W * .006 && b.y1 - b.y0 < W * .06); let best = null;
  for (const a of ok) for (const b of ok) for (const c of ok) {
    const d1 = b.y0 - a.y0, d2 = c.y0 - b.y0; if (d1 < W * .05 || d2 < W * .05 || d1 > W * .2 || Math.abs(d1 - d2) > W * .02) continue;
    if ([b, c].some(k => Math.abs(k.x0 - a.x0) > tol || Math.abs(k.x1 - a.x1) > tol)) continue;
    const w = a.x1 - a.x0; if (!best || w > best.w) best = { w, t: [a, b, c] };
  }
  if (!best) return null;
  const x0 = Math.min(...best.t.map(b => b.x0)), x1 = Math.max(...best.t.map(b => b.x1)), iv = best.t.map(b => {
    const m = b.rows.slice(Math.floor(b.rows.length * .3), Math.ceil(b.rows.length * .7)); let o = 0, d = 0, e = 0; for (const r of m) { o += r.o; d += r.d; e += r.e; }
    if (d > (o + d + e) * .8) return 15; const f = (o + d) / (o + d + e || 1); return f < .012 ? 0 : Math.max(1, Math.min(14, Math.round(f * 15)));
  });
  return { iv, x0, x1, y0: best.t[0].y0, y1: best.t[2].y1 };
}
/* The green HP bar anchors where the name and HP text sit. */
export function findHp({ data, width: W, height: H }) {
  let best = null;
  for (let y = Math.floor(H * .22); y < H * .72; y++) {
    let x0 = -1, n = 0; for (let x = Math.floor(W * .18); x < W * .82; x++) { const i = (y * W + x) * 4; if (green(data[i], data[i + 1], data[i + 2])) { if (x0 < 0) x0 = x; n++; } else if (n && n < W * .04) { x0 = -1; n = 0; } else if (n) break; }
    if (n > W * .06 && x0 > W * .19 && x0 < W * .33) { if (best && y - best.y1 <= 2) { best.y1 = y; best.n = Math.max(best.n, n); } else if (!best || n > best.n * 1.3) best = { y0: y, y1: y, x0, n }; }
  }
  return best && best.y1 - best.y0 < W * .035 ? { y: (best.y0 + best.y1) / 2 } : null;
}
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };
function shrink(src, w0, h0, W) { const k = Math.min(1, W / w0), c = cv(w0 * k, h0 * k), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); return c; }
/* Crop, upscale and threshold to black text on white. */
function crop(src, sx, sy, sw, sh, test, target = 90) {
  const k = target / sh, p = 14, c = cv(sw * k + 2 * p, target + 2 * p), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(src, sx, sy, sw, sh, p, p, sw * k, target);
  const d = x.getImageData(p, p, Math.round(sw * k), target), a = d.data; for (let i = 0; i < a.length; i += 4) { const v = test(a[i], a[i + 1], a[i + 2]); a[i] = a[i + 1] = a[i + 2] = v; } x.putImageData(d, p, p); return c;
}
/* The CP is white on a moving background: keep near-white pixels, then find the line of text. */
function cpCrop(src, th) {
  const W = src.width, H = src.height, x0 = Math.floor(W * .26), x1 = Math.floor(W * .69), yb = Math.floor(Math.min(H * .2, W * .42)), d = src.getContext('2d', { willReadFrequently: true }).getImageData(x0, 0, x1 - x0, yb), w = x1 - x0, cnt = [];
  for (let y = 0; y < yb; y++) { let n = 0; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (Math.min(d.data[i], d.data[i + 1], d.data[i + 2]) > th) n++; } cnt.push(n); }
  const bands = []; let s = -1; for (let y = 0; y <= yb; y++) { const on = y < yb && cnt[y] > W * .006 && cnt[y] < w * .75; if (on && s < 0) s = y; if (!on && s >= 0) { bands.push([s, y]); s = -1; } }
  const good = bands.filter(([a, b]) => b - a > W * .035 && b - a < W * .11); if (!good.length) return null;
  const [a, b] = good[0], p = Math.round(W * .012); return crop(src, x0, Math.max(0, a - p), w, b - a + 2 * p, (r, g, bl) => { const m = Math.min(r, g, bl); return m > th ? 0 : m > th - 30 ? 128 : 255; });
}
let eng;
async function engine() {
  if (eng) return eng;
  return eng = (async () => {
    if (!window.Tesseract) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/tesseract/tesseract.min.js'; s.onload = ok; s.onerror = () => no(new Error('The text reader didn’t load. Check your connection and try again.')); document.head.append(s); });
    const base = new URL('vendor/tesseract/', location.href).href;
    const w = await Tesseract.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base.replace(/\/$/, ''), workerBlobURL: false, gzip: true });
    let mode = ''; const set = async (m, p) => { if (mode !== m) { await w.setParameters(p); mode = m; } };
    return {
      num: async c => { await set('n', { tessedit_pageseg_mode: '7', tessedit_char_whitelist: 'CPHcp0123456789/ ' }); return (await w.recognize(c)).data.text; },
      word: async c => { await set('w', { tessedit_pageseg_mode: '7', tessedit_char_whitelist: '' }); return (await w.recognize(c)).data.text; }
    };
  })().catch(e => { eng = null; throw e; });
}
export const warm = () => engine().catch(() => { });
async function readText(src, hpY) {
  const E = await engine(), W = src.width, dark = (r, g, b) => { const l = .3 * r + .59 * g + .11 * b; return l < 135 ? 0 : l < 170 ? 128 : 255; };
  const nameC = crop(src, W * .14, hpY - W * .118, W * .7, W * .098, dark, 84), hpC = crop(src, W * .3, hpY + W * .018, W * .4, W * .052, dark, 70);
  const text = (await E.word(nameC)).replace(/[|\\/_~=«»“”"<>]/g, ' ').replace(/\s+/g, ' ').trim(), ht = await E.num(hpC), m = ht.replace(/[^0-9/]/g, ' ').match(/(\d{2,3})\s*\/\s*(\d{2,3})/) || ht.match(/(\d{2,3})()\s*H/i), hp = m ? +(m[2] || m[1]) : null;
  const cps = []; return { text, hp, ht, nextCp: async th => { const c = cpCrop(src, th); if (!c) return null; const t = (await E.num(c)).replace(/\s/g, ''), g = t.match(/(\d{2,5})\D*$/); const v = g ? +g[1] : null; if (v && !cps.includes(v)) cps.push(v); return v; }, cps };
}
/* Certain only if exactly one plausible species fits: regular and Alolan Rattata share the same stats, for example. */
const sure = c => c[0].name > .5 && c.filter(x => x.exact && x.name > .5).length === 1;
/* Full read of one still image: {ok, iv, cp, hp, text, cand, exact, thumb} */
export async function readStill(src, w0, h0, bars) {
  const big = shrink(src, w0, h0, 1080), ctx = big.getContext('2d', { willReadFrequently: true });
  if (!bars) bars = readBars(ctx.getImageData(0, 0, big.width, big.height));
  const small = shrink(big, big.width, big.height, 540), k = big.width / small.width, hb = findHp(small.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, small.width, small.height)), hpY = hb ? hb.y * k : big.width * .876 / 1 * (big.height / big.width) / 1.82;
  const t = await readText(big, hpY); let best = { exact: false, cand: [], cp: null };
  for (const th of [232, 246, 215, 252]) {
    const cp = await t.nextCp(th); if (!cp) continue;
    for (const v of [cp, cp > 999 ? cp % 10000 : null, cp > 9999 ? cp % 1000 : null].filter(Boolean)) { const cand = solve({ cp: v, hp: t.hp, iv: bars?.iv, text: t.text }); if (cand[0]?.exact && (cand[0].name > .5 || cand.length === 1 || !t.text)) { best = { exact: sure(cand), cand, cp: v }; break; } if (!best.cand.length || (cand[0]?.exact && !best.cand[0]?.exact)) best = { exact: false, cand, cp: v }; }
    if (best.exact) break;
  }
  if (!best.cand.length) best.cand = solve({ cp: null, hp: t.hp, iv: bars?.iv, text: t.text });
  /* CP unreadable but name, HP and IVs are good: the formula leaves only a few possible CPs */
  let alts = null;
  if (!best.cand.some(c => c.exact) && bars) {
    const fam = solve({ cp: 1, hp: t.hp, iv: bars.iv, text: t.text }).filter(c => c.alt?.length && c.name >= .6), like = x => best.cp && (String(x).endsWith(String(best.cp)) || String(x).startsWith(String(best.cp)) || String(best.cp).includes(String(x)));
    alts = [...new Set(fam.slice(0, 3).flatMap(c => c.alt.map(x => x[1])))];
    const near = alts.filter(like), cp = near.length === 1 ? near[0] : alts.length === 1 ? alts[0] : null;
    if (cp) best = { exact: false, cand: solve({ cp, hp: t.hp, iv: bars.iv, text: t.text }), cp };
  }
  const th = shrink(big, big.width, big.height, 184);
  return { iv: bars?.iv || null, hp: t.hp, text: t.text, ...best, alts, thumb: th.toDataURL('image/jpeg', .7) };
}
export async function readFile(file) {
  const url = URL.createObjectURL(file);
  try { const im = new Image(); im.src = url; await im.decode(); return await readStill(im, im.naturalWidth, im.naturalHeight); } finally { URL.revokeObjectURL(url); }
}
/* Screen recording: step through, wait for the bars to settle, read each Pokémon once. */
export async function readVideo(file, { onfound, onprogress, stopped }) {
  const v = document.createElement('video'), url = URL.createObjectURL(file); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('This recording could not be opened in the browser.')); v.load(); });
  const seek = t => new Promise(ok => { const d = setTimeout(ok, 3000); v.onseeked = () => { clearTimeout(d); ok(); }; v.currentTime = t; });
  const sigOf = (d, W, hy) => { const o = []; const y0 = Math.floor(hy - W * .11), y1 = Math.floor(hy + W * .07); for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < 26; gx++) { let s = 0, n = 0; for (let y = y0 + (y1 - y0) * gy / 7 | 0; y < y0 + (y1 - y0) * (gy + 1) / 7; y++) for (let x = W * (.16 + .66 * gx / 26) | 0; x < W * (.16 + .66 * (gx + 1) / 26); x++) { const i = (y * W + x) * 4; if (d[i] !== undefined) { s += d[i] + d[i + 1] + d[i + 2]; n++; } } o.push(n ? s / n / 3 : 0); } return o; };
  const far = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]) > 26 ? 1 : 0; return s / a.length; };
  let prev = null, cur = null, count = 0; const seen = new Set(), step = .2, c = cv(540, 540 * v.videoHeight / v.videoWidth), x = c.getContext('2d', { willReadFrequently: true });
  try {
    for (let t = .05; t < v.duration && !stopped(); t += step) {
      await seek(t); x.drawImage(v, 0, 0, c.width, c.height); const im = x.getImageData(0, 0, c.width, c.height), b = readBars(im); onprogress(t / v.duration, count);
      if (!b) { prev = null; continue; }
      const hy = findHp(im)?.y; if (!hy) { prev = null; continue; } const sg = sigOf(im.data, c.width, hy), key = b.iv.join(), still = prev && prev.key === key && far(prev.sg, sg) < .04; prev = { key, sg };
      if (!still) continue;
      if (cur && far(cur.sg, sg) < .05 && cur.key === key && (cur.exact || cur.tries > 2)) continue;
      if (!cur || far(cur.sg, sg) >= .05 || cur.key !== key) cur = { sg, key, tries: 0, exact: false, id: Symbol() };
      cur.tries++; const r = await readStill(v, v.videoWidth, v.videoHeight, null); if (!r.iv) continue; const k = [r.cp, r.hp, r.iv.join(), r.cand[0]?.id].join('|'); if (r.exact && seen.has(k)) { cur.exact = true; continue; }
      cur.exact = r.exact; if (r.exact) seen.add(k); if (cur.tries === 1) count++; onfound(r, cur.id);
    }
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
  return count;
}
