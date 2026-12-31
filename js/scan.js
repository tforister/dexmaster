// Reads Pokémon GO screenshots and screen recordings on the device. Nothing is uploaded.
// Everything is located from the HP bar, so it works at any scroll position: the three appraisal bars are measured
// from pixels; CP, HP, name, moves and catch date are read as text; Shadow comes from the magenta "Shadow Bonus" tags,
// the Purify button or Frustration. Each read is then checked against the game's own CP formula and move lists.
import { DB, sp, bare } from './db.js';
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
/* The HP bar always spans a quarter to three quarters of the width: coloured part first, then light grey. */
const full = (r, g, b) => (g > 172 && r < 172 && g - r > 42 && b > 95 && b <= g + 4) || (r > 205 && g > 160 && g < 232 && b < 150 && r - b > 75) || (r > 195 && g < 135 && b < 145 && r - g > 75);
const rest = (r, g, b) => { const a = Math.min(r, g, b), z = Math.max(r, g, b); return a > 196 && z < 244 && z - a < 22; };
export function findHp({ data, width: W, height: H }) {
  const at = (x, y) => (y * W + x) * 4, y0 = Math.floor(H * .03), y1 = Math.floor(H * .74), xs = []; for (let k = 0; k <= 30; k++) xs.push(Math.round(W * (.262 + .476 * k / 30)));
  const cols = [Math.round(W * .235), Math.round(W * .765)]; let run = null, best = null;
  const shut = () => { if (run) { const h = run.y1 - run.y0 + 1; if (h >= W * .0055 && h <= W * .024 && (!best || run.n > best.n)) best = run; run = null; } };
  for (let y = y0; y < y1; y++) {
    let i = at(xs[0], y), n = 0, bad = 0, tail = false; const ok = full(data[i], data[i + 1], data[i + 2]);
    if (ok) for (const x of xs) { i = at(x, y); if (full(data[i], data[i + 1], data[i + 2])) { if (tail) bad++; n++; } else if (rest(data[i], data[i + 1], data[i + 2])) tail = true; else bad++; }
    const out = ok && cols.some(x => { const k = at(x, y); return full(data[k], data[k + 1], data[k + 2]); });
    if (ok && bad < 3 && !out) { if (run) { run.y1 = y; run.n = Math.max(run.n, n); } else run = { y0: y, y1: y, n }; } else shut();
  }
  shut(); return best ? { y: (best.y0 + best.y1) / 2 } : null;
}
/* Mid-swipe the same bar sits off-centre. Seeing one means the next card belongs to another Pokémon. */
export function sliding({ data, width: W, height: H }) {
  for (let y = Math.floor(H * .03); y < H * .74; y += 2) {
    let x0 = -1, n = 0, f = 0; for (let x = 0; x < W; x += 2) { const i = (y * W + x) * 4, a = full(data[i], data[i + 1], data[i + 2]); if (a || (x0 >= 0 && rest(data[i], data[i + 1], data[i + 2]))) { if (x0 < 0) x0 = x; n += 2; if (a) f++; continue; } if (hit()) return true; x0 = -1; n = f = 0; } if (hit(true)) return true;
    function hit(end) { if (x0 < 0 || f < 8) return false; const off = Math.abs(x0 - W * .25) > W * .03; return off && ((n > W * .47 && n < W * .53) || ((x0 <= 2 || end) && n > W * .12 && n < W * .5)) && thin(x0 + (n >> 1), y); }
  }
  function thin(x, y) { let h = 1; for (const d of [-1, 1]) for (let k = 1; k < W * .03; k++) { const i = ((y + d * k) * W + x) * 4; if (!full(data[i], data[i + 1], data[i + 2]) && !rest(data[i], data[i + 1], data[i + 2])) break; h++; } return h >= W * .005 && h <= W * .024; }
  return false;
}
/* On a scrolled page the HP bar is gone, but mid-swipe the background shows between two cards. */
export function gapShown({ data, width: W, height: H }) {
  const cols = []; for (let x = 0; x < W; x += 4) { let n = 0; for (let k = 0; k < 30; k++) { const i = (Math.floor(H * (.13 + .7 * k / 30)) * W + x) * 4; if (Math.min(data[i], data[i + 1], data[i + 2]) < 214) n++; } cols.push(n > 26); }
  const N = cols.length, at = f => Math.round(f * N); let s = -1; for (let i = 0; i <= N; i++) { if (cols[i] && s < 0) s = i; if (!cols[i] && s >= 0) { const w = (i - s) / N, edge = s === 0 || i === N; if (w < .16 && w > (edge ? .05 : .025) && cols.filter(Boolean).length < at(.3)) return true; s = -1; } } return false;
}
/* The thin line under "Gyms & Raids" or "Trainer Battles" marks where the moves start. */
export function findTabs({ data, width: W, height: H }, from = 0) {
  const lum = (x, y) => { const i = (y * W + x) * 4; return .3 * data[i] + .59 * data[i + 1] + .11 * data[i + 2]; }, d = Math.ceil(W * .011);
  for (let y = Math.max(d, Math.floor(from)); y < H - W * .1; y++) for (const [a, b] of [[.212, .46], [.545, .79]]) {
    let dark = 0, clear = 0, k = 0; for (let x = Math.round(W * a); x < W * b; x += 3) { k++; const i = (y * W + x) * 4; if (Math.min(lum(x, y), lum(x, y + 1)) < 172 && data[i] <= data[i + 1] + 12) dark++; if (lum(x, y - d) > 205 && lum(x, y + d) > 205) clear++; }
    if (dark > k * .93 && clear > k * .93) return { y, pvp: a > .5 };
  }
  return null;
}
/* Each move row starts with a round type icon at the left edge of the card. */
export function moveRows({ data, width: W, height: H }, tabY) {
  const px = (x, y) => { const i = (y * W + x) * 4; return [data[i], data[i + 1], data[i + 2]]; }, on = c => Math.min(...c) < 226 || Math.max(...c) - Math.min(...c) > 26, rows = [], x = Math.round(W * .086); let s = -1, end = false, last = tabY;
  for (let y = Math.floor(tabY + W * .035); y < H && y < tabY + W * .8; y++) {
    const o = on(px(x, y)) && on(px(x + Math.round(W * .036), y)); if (o && s < 0) s = y;
    if (!o && s >= 0) { const h = y - s; if (h > W * .024 && h < W * .066) { const c = (s + y) / 2; if (c - last > W * .24 && rows.length) { end = true; break; } rows.push(c); last = c; } else if (h >= W * .066) { end = true; break; } s = -1; }
    if (rows.length === 3 && y > last + W * .05) { end = true; break; }
  }
  if (!end && rows.length > 1 && H - last > W * .27) end = true;
  const pink = rows.some(c => { let n = 0; for (let y = Math.floor(c + W * .04); y < Math.min(H, c + W * .16); y++) for (let k = Math.round(W * .215); k < W * .46; k++) { const [r, g, b] = px(k, y); if (r > 195 && g < 150 && b > 180 && r - g > 70 && b - g > 60) n++; } return n > W * .12; });
  return { rows: rows.filter(c => c + W * .03 < H), end, shadow: pink, tint: rows.map(c => { let a = [0, 0, 0], n = 0; for (let y = Math.round(c - W * .02); y < c + W * .02; y++) for (let k = Math.round(W * .082); k < W * .126; k++) { const p = px(k, y); if (Math.min(...p) < 205) { a = a.map((v, i) => v + p[i]); n++; } } return n ? a.map(v => v / n) : null; }) };
}
/* Purify is a pink button with the green Power Up right under it. Evolve and Mega Evolve are pink too, but sit below Power Up. */
export function purifyButton({ data, width: W, height: H }, from) {
  const x = Math.round(W * .13), kind = y => { const i = (y * W + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2]; return r > 205 && g > 90 && g < 150 && b > 140 && b < 205 ? 1 : g > 185 && r < 190 && r > 110 && b < 175 && g - b > 40 ? 2 : 0; }, pill = [];
  for (let y = Math.floor(from + (from ? W * .4 : 0)), k = 0, s = 0; y <= H * .97; y++) { const n = y < H * .97 ? kind(Math.floor(y)) : 0; if (n === k) continue; if (k && y - s > W * .05) pill.push([k, s, y]); else if (k && n && y - s < 4) { k = n; continue; } k = n; s = y; }
  return pill.some(([k, , e], i) => k === 1 && pill[i + 1]?.[0] === 2 && pill[i + 1][1] - e < W * .07);
}
/* Shadow Pokémon stand on their own flat navy background. A special location background hides it, so this only ever says yes. */
export function shadowPage({ data, width: W, height: H }, hy) {
  return [[.93, .985, .5, .36], [.015, .06, .7, .5]].every(([x0, x1, a, b]) => { let n = 0, ok = 0; for (let y = Math.max(0, Math.floor(hy - W * a)); y < hy - W * b; y += 3) for (let x = Math.round(W * x0); x < W * x1; x += 3) { const i = (y * W + x) * 4, r = data[i], g = data[i + 1], bl = data[i + 2]; n++; if (r < 46 && g < 30 && g <= r + 7 && bl > 44 && bl < 125 && bl - g > 36) ok++; } return n > 20 && ok > n * .8; });
}
/* "LUCKY POKÉMON" in green between the name and the bar pushes the name up. */
export function isLucky({ data, width: W }, hy) { let n = 0; for (let y = Math.floor(hy - W * .068); y < hy - W * .03; y++) for (let x = Math.round(W * .34); x < W * .66; x++) { const i = (y * W + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2]; if (g > 165 && g - r > 55 && g - b > 45) n++; } return n > W * .22; }
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };
function shrink(src, w0, h0, W) { const k = Math.min(1, W / w0), c = cv(w0 * k, h0 * k), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); return c; }
const thumb = (c, q) => { const t = shrink(c, c.width, c.height, 160), u = t.toDataURL('image/jpeg', q); t.width = t.height = 0; return u; };
/* Crop, upscale and threshold to black text on white. */
function crop(src, sx, sy, sw, sh, test, target = 90) {
  const k = target / sh, p = 14, c = cv(sw * k + 2 * p, target + 2 * p), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(src, sx, sy, sw, sh, p, p, sw * k, target);
  const d = x.getImageData(p, p, Math.round(sw * k), target), a = d.data; for (let i = 0; i < a.length; i += 4) { const v = test(a[i], a[i + 1], a[i + 2]); a[i] = a[i + 1] = a[i + 2] = v; } x.putImageData(d, p, p); return c;
}
/* The CP is white on a moving background and sits a fixed distance above the HP bar. th > 0 keeps near-white pixels;
   th < 0 keeps pixels brighter than their surroundings, for pale backgrounds. Blobs that can't be digits are dropped. */
function cpCrop(src, th, hpY, lucky) {
  const W = src.width, cy = hpY - W * (lucky ? .877 : .827), x0 = Math.floor(W * .25), w = Math.floor(W * .45), top = Math.floor(cy - W * .052), h = Math.floor(W * .1); if (cy < W * .06 || top < 0) return null;
  const d = src.getContext('2d', { willReadFrequently: true }).getImageData(x0, top, w, h).data, g = new Uint8Array(w * h); for (let i = 0; i < g.length; i++) g[i] = Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  const on = new Uint8Array(w * h);
  if (th > 0) for (let i = 0; i < g.length; i++) on[i] = g[i] > th ? 1 : 0;
  else { const I = new Float64Array((w + 1) * (h + 1)), r = Math.round(W * .022); for (let y = 0; y < h; y++) for (let x = 0, s = 0; x < w; x++) { s += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = Math.max(0, x - r), b = Math.min(w, x + r + 1), c = Math.max(0, y - r), e = Math.min(h, y + r + 1), m = (I[e * (w + 1) + b] - I[c * (w + 1) + b] - I[e * (w + 1) + a] + I[c * (w + 1) + a]) / ((b - a) * (e - c)); on[y * w + x] = g[y * w + x] > 175 && g[y * w + x] - m > -th ? 1 : 0; } }
  const c = cv(w, h), cx = c.getContext('2d', { willReadFrequently: true }), out = cx.createImageData(w, h), seen = new Uint8Array(w * h), st = [], blobs = []; out.data.fill(255);
  for (let i = 0; i < on.length; i++) { if (!on[i] || seen[i]) continue; const px = []; let ya = h, yb = 0, xa = w, xb = 0; st.push(i); seen[i] = 1; while (st.length) { const k = st.pop(), x = k % w, y = (k / w) | 0; px.push(k); if (y < ya) ya = y; if (y > yb) yb = y; if (x < xa) xa = x; if (x > xb) xb = x; for (const [n, ok] of [[k - 1, x > 0], [k + 1, x < w - 1], [k - w, y > 0], [k + w, y < h - 1]]) if (ok && on[n] && !seen[n]) { seen[n] = 1; st.push(n); } }
    const bh = yb - ya + 1, bw = xb - xa + 1; if (bh < W * .018 || bh > W * .078 || bw > W * .075 || px.length < W * .06 || Math.abs((ya + yb) / 2 - h * .52) > W * .03) continue; blobs.push({ px, bh, xa }); }
  const tall = Math.max(0, ...blobs.map(b => b.bh)), first = Math.min(...blobs.filter(b => b.bh > tall * .85).map(b => b.xa)); const use = blobs.filter(b => b.xa >= first || b.bh > tall * .85); if (use.length < 2) return null; // the small “CP” in front goes
  for (const b of use) for (const k of b.px) out.data[k * 4] = out.data[k * 4 + 1] = out.data[k * 4 + 2] = 0; cx.putImageData(out, 0, 0); const o = crop(c, 0, 0, w, h, r => r, 96); c.width = c.height = 0; return o;
}
let eng;
async function engine() {
  if (eng) return eng;
  return eng = (async () => {
    if (!window.Tesseract) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/tesseract/tesseract.min.js'; s.onload = ok; s.onerror = () => no(new Error('The text reader didn’t load. Check your connection and try again.')); document.head.append(s); });
    const base = new URL('vendor/tesseract/', location.href).href;
    const w = await Tesseract.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base.replace(/\/$/, ''), workerBlobURL: false, gzip: true });
    let mode = ''; const run = async (m, psm, list, c) => { if (mode !== m) { await w.setParameters({ tessedit_pageseg_mode: psm, tessedit_char_whitelist: list }); mode = m; } const t = (await w.recognize(c)).data.text; c.width = c.height = 0; return t; }; // iPhones cap canvas memory, so each one is let go
    return {
      num: c => run('n', '7', 'CPHcp0123456789/ ', c), commas: c => run('k', '7', '0123456789,', c), word: c => run('w', '7', '', c), block: c => run('b', '6', '', c),
      digits: async c => (await run('d', '7', '0123456789', c)).replace(/\D/g, '')
    };
  })().catch(e => { eng = null; throw e; });
}
export const warm = () => engine().catch(() => { });
const dark = (r, g, b) => { const l = .3 * r + .59 * g + .11 * b; return l < 135 ? 0 : l < 170 ? 128 : 255; };
async function readText(src, hpY, lucky) {
  const E = await engine(), W = src.width, up = lucky ? W * .05 : 0;
  const nameC = crop(src, W * .14, hpY - W * .114 - up, W * .7, W * .094, dark, 84), hpC = crop(src, W * .3, hpY + W * .018, W * .4, W * .052, dark, 70);
  const text = (await E.word(nameC)).replace(/[|\\/_~=«»“”"<>]/g, ' ').replace(/\s+/g, ' ').trim(), ht = await E.num(hpC), m = ht.replace(/[^0-9/]/g, ' ').match(/(\d{2,3})\s*\/\s*(\d{2,3})/) || ht.match(/(\d{2,3})()\s*H/i), hp = m ? +(m[2] || m[1]) : null;
  return { text, hp, cpAt: async th => { const c = cpCrop(src, th, hpY, lucky); return c ? E.digits(c) : ''; } };
}
const iso = (y, m, d) => { y = +y; m = +m; d = +d; if (y < 100) y += 2000; return y > 2015 && y < 2100 && m > 0 && m < 13 && d > 0 && d < 32 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null; };
const dayFirst = () => { try { const p = new Intl.DateTimeFormat().formatToParts(new Date(2020, 10, 22)).map(x => x.type); return p.indexOf('day') < p.indexOf('month') && p.indexOf('day') >= 0 && p.indexOf('year') > p.indexOf('day'); } catch { return false; } };
const md = (a, b) => +a > 12 ? [b, a] : +b > 12 ? [a, b] : dayFirst() ? [b, a] : [a, b];
/* The orange tag at the top right of the card: year over month/day. */
async function readBadge(src, hpY) {
  const W = src.width, y0 = Math.max(0, Math.round(hpY - W * .33)), h = Math.round(W * .25), x0 = Math.round(W * .8), w = W - x0; if (hpY - W * .1 < y0) return null;
  const d = src.getContext('2d', { willReadFrequently: true }).getImageData(x0, y0, w, h).data; let a = -1, b = -1; for (let y = 0; y < h; y++) { let n = 0; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (d[i] > 225 && d[i + 1] > 150 && d[i + 1] < 215 && d[i + 2] < 135) n++; } if (n > w * .32) { if (a < 0) a = y; b = y; } }
  if (a < 0 || b - a < W * .06 || b - a > W * .12) return null;
  const E = await engine(), H = b - a, white = (r, g, bl) => { const m = Math.min(r, g, bl); return m > 185 ? 0 : m > 150 ? 128 : 255; }, part = (f, t) => crop(src, W * .84, y0 + a + H * f, W * .115, H * (t - f), white, 64);
  const y = (await E.num(part(.06, .5))).match(/20\d\d/), t = (await E.num(part(.54, .96))).match(/(\d{1,2})\s*\/\s*(\d{1,2})/); if (!y || !t) return null; const [m, dd] = md(t[1], t[2]); return iso(y[0], m, dd);
}
/* "This Gengar was caught on 12/7/2024 around…" gives the real species even when it has a nickname. */
async function readStory(src, bars) {
  const E = await engine(), W = src.width, y = bars.y1 + W * .1, t = (await E.block(crop(src, W * .045, y, W * .91, Math.min(src.height - y, W * .24), dark, 300))).replace(/\s+/g, ' '), who = t.match(/This (.+?) was/i), d = t.match(/(\d{1,4})\/(\d{1,2})\/(\d{1,4})/); let cd = null; if (d) { if (d[1].length === 4) cd = iso(d[1], d[2], d[3]); else { const [m, dd] = md(d[1], d[2]); cd = iso(d[3], m, dd); } }
  return { who: who?.[1] || '', cd };
}
/* The pale mint strip holds where and when it was caught. Your Stardust total is just under it. */
export function findStrip({ data, width: W, height: H }, from = 0) {
  const mint = (x, y) => { const i = (y * W + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2]; return r > 218 && r < 242 && g > 243 && b > 238 && g - r > 8 && g - r < 32 && Math.abs(g - b) < 9; };
  let s = -1; for (let y = Math.floor(from); y < H; y++) { const on = mint(Math.round(W * .038), y) && mint(Math.round(W * .7), y); if (on && s < 0) s = y; if (!on && s >= 0) { const h = y - s; if (h > W * .1 && h < W * .19) return { y0: s, y1: y }; s = -1; } } return null;
}
const soft = (r, g, b) => { const l = .3 * r + .59 * g + .11 * b; return l < 190 ? 0 : l < 215 ? 128 : 255; };
async function readStrip(src, st, k, wantDust) {
  const E = await engine(), W = src.width, a = st.y0 * k, b = st.y1 * k, h = b - a, t = await E.num(crop(src, W * .13, a + h * .5, W * .3, h * .42, soft, 60)), d = t.replace(/\s/g, '').match(/(\d{1,4})\/(\d{1,2})\/(\d{1,4})/); let cd = null, dust = null;
  if (d) { if (d[1].length === 4) cd = iso(d[1], d[2], d[3]); else { const [m, dd] = md(d[1], d[2]); cd = iso(d[3], m, dd); } }
  if (wantDust && b + W * .13 < src.height) { const bw = Math.round(W * .2), bh = Math.round(W * .06), d2 = src.getContext('2d', { willReadFrequently: true }).getImageData(Math.round(W * .05), Math.round(b + W * .05), bw, bh).data; let xr = 0; for (let i = 0; i < bw * bh; i++) if (Math.max(d2[i * 4], d2[i * 4 + 1], d2[i * 4 + 2]) - Math.min(d2[i * 4], d2[i * 4 + 1], d2[i * 4 + 2]) > 74) xr = Math.max(xr, i % bw); const ink = (r, g, bl) => { const l = .3 * r + .59 * g + .11 * bl; return Math.abs(g - bl) > 22 || r > g + 8 || g - r > 62 ? 255 : l < 140 ? 0 : l < 175 ? 128 : 255; }, n = !xr ? '' : (await E.commas(crop(src, W * .05 + xr + W * .005, b + W * .045, W * .345 - xr, W * .073, ink, 70))).trim(); if (/^\d{1,3}(,\d{3}){1,2}$/.test(n)) dust = +n.replace(/,/g, ''); } return { cd, dust };
}
/* ---------- moves ---------- */
const TINT = { bug: [146, 188, 44], dark: [89, 87, 97], dragon: [12, 105, 200], electric: [242, 217, 78], fairy: [238, 144, 230], fighting: [211, 66, 95], fire: [251, 165, 76], flying: [161, 187, 236], ghost: [95, 109, 188], grass: [95, 189, 88], ground: [218, 124, 77], ice: [117, 208, 193], normal: [160, 162, 159], poison: [183, 99, 207], psychic: [250, 133, 129], rock: [201, 187, 138], steel: [86, 149, 163], water: [83, 157, 223] };
const flat = t => t.toLowerCase().replace(/\(.*?\)/g, '').replace(/0/g, 'o').replace(/[^a-z]/g, '');
function like(a, b) { if (!a || !b) return 0; if (a === b) return 1; if (b.length > 4 && a.startsWith(b)) return .97; const g = s => { const o = new Map(); for (let i = 0; i < s.length - 1; i++) o.set(s.slice(i, i + 2), (o.get(s.slice(i, i + 2)) || 0) + 1); return o; }, cut = a.slice(0, b.length + 2), A = g(cut), B = g(b); let c = 0; A.forEach((n, k) => { c += Math.min(n, B.get(k) || 0); }); return 2 * c / (cut.length + b.length - 2); }
/* Best match among the moves this Pokémon can have, then among every move. */
export function matchMove(text, ids, fast, tint) {
  const t = flat(text); if (t.length < 3) return null; const ty = tint && Object.entries(TINT).map(([k, c]) => [k, Math.hypot(c[0] - tint[0], c[1] - tint[1], c[2] - tint[2])]).sort((a, b) => a[1] - b[1])[0][0];
  const pool = new Set(); for (const id of ids || []) { const p = sp(id); if (p) (fast ? p.fastMoves : [...p.chargedMoves, ...(p.extraChargedMoves || []), 'FRUSTRATION', 'RETURN']).forEach(m => pool.add(m)); }
  const go = (list, min) => { let best = null; for (const id of list) { const m = DB.mv.get(id); if (!m || (m.energyGain > 0) !== fast) continue; const s = like(t, flat(m.name)) + (m.type === ty ? .04 : 0); if (s >= min && (!best || s > best.s)) best = { id, s }; } return best; };
  return (go(pool, .62) || go(DB.mv.keys(), pool.size ? .84 : .72))?.id || null;
}
async function readMoves(src, small, tab, ids, im = small) {
  const E = await engine(), k = src.width / small.width, W = src.width, r = moveRows(im, tab.y), names = []; for (const c of r.rows.slice(0, 3)) names.push(await E.word(crop(src, W * .136, c * k - W * .031, W * .52, W * .062, dark, 64)));
  const mv = names.map((n, i) => matchMove(n, ids, i === 0, r.tint[i])); return { mv: mv.length ? [mv[0], mv[1], mv[2]].map(x => x || undefined) : null, raw: names, shadow: r.shadow || mv.includes('FRUSTRATION'), purified: mv.includes('RETURN'), end: r.end, n: r.rows.length };
}
/* Certain only if exactly one plausible species fits: regular and Alolan Rattata share the same stats, for example. */
const sure = c => c[0].name > .5 && !c.slice(1).some(x => x.exact && x.name > (c[0].name > .97 ? .9 : .5));
const pic = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
/* Name, HP and CP from a page whose HP bar is at hpY. With the three bars it can be proved by the CP formula.
   reads keeps every CP attempt for this Pokémon, so a digit hidden in one frame can come from another. */
const inside = (a, b) => { let i = 0; for (const c of b) if (c === a[i]) i++; return i === a.length; };
async function identify(big, hpY, iv, lucky, reads = []) {
  const t = await readText(big, hpY, lucky), done = (cand, cp, exact) => ({ hp: t.hp, text: t.text, cand, cp, exact, alts: null }), clean = r => r.length > 1 && r.length < 6 && r[0] !== '0'; let half = null;
  for (const th of [232, 246, 215, -14, 198]) {
    const r = await t.cpAt(th); if (r.length < 2) continue; reads.push(r); if (!iv) { if (clean(r) && reads.filter(x => x === r).length > 1) return done(solve({ cp: +r, hp: t.hp, iv, text: t.text }), +r, false); continue; }
    for (const v of new Set([r, r.slice(1), r.slice(0, -1)])) { if (!clean(v)) continue; const cand = solve({ cp: +v, hp: t.hp, iv, text: t.text }); if (!cand[0]?.exact || !(cand[0].name > .5 || !t.text || cand.filter(c => c.exact).length === 1 && v === r)) continue; if (v === r) return done(cand, +v, sure(cand)); half ||= done(cand, +v, sure(cand)); }
  }
  if (half) return half;
  if (!iv) { const n = reads.filter(clean).sort((a, b) => reads.filter(x => x === b).length - reads.filter(x => x === a).length || b.length - a.length)[0]; return done(solve({ cp: null, hp: t.hp, iv, text: t.text }), n ? +n : null, false); }
  /* Some digits stayed hidden. Name, HP and IVs leave only a few possible CPs: keep the one the visible digits fit. */
  const base = solve({ cp: null, hp: t.hp, iv, text: t.text }), fam = base.filter(c => c.alt?.length && c.name >= Math.max(.6, base[0].name - .05)).slice(0, 4), alts = [...new Set(fam.flatMap(c => c.alt.map(x => x[1])))].sort((a, b) => a - b);
  const votes = alts.map(cp => [cp, Math.max(0, ...reads.map(r => { const c = String(cp); return r === c ? 9 : inside(r, c) ? r.length : r.length > 2 && inside(r.slice(1), c) ? r.length - 1 : 0; }))]).sort((a, b) => b[1] - a[1]), top = votes[0], win = top && top[1] > 1 && !(votes[1]?.[1] >= top[1]);
  if (win || alts.length === 1) { const cp = win ? top[0] : alts[0], cand = solve({ cp, hp: t.hp, iv, text: t.text }); return { ...done(cand, cp, sure(cand) && (win ? top[1] > 2 : true)), alts }; }
  return { ...done(base, null, false), alts };
}
/* Forms that share stats, such as Black and White Kyurem, are told apart by the moves they know. */
export function settle(o) {
  const mv = (o.mv || []).filter(Boolean); if (o.exact || mv.length < 2 || !o.cand?.length) return o; const ex = o.cand.filter(c => c.exact), pool = ex.length ? ex : o.cand.filter(c => c.name > .9), knows = c => { const p = sp(c.id), all = [...p.fastMoves, ...p.chargedMoves, ...(p.extraChargedMoves || []), 'FRUSTRATION', 'RETURN']; return mv.every(m => all.includes(m)); }, fit = pool.filter(knows);
  if (fit.length && fit.length < pool.length) { o.cand = [...fit, ...o.cand.filter(c => !fit.includes(c))]; } if (fit.length === 1 && fit[0].exact && fit[0].name > .5) o.exact = true; return o;
}
/* A nickname hides the species. The appraisal text names it, which can settle what the CP formula left open. */
async function named(big, bars, r) {
  const st = await readStory(big, bars), out = { cd: st.cd }; if (!st.who) return out; const cand = r.cp ? solve({ cp: r.cp, hp: r.hp, iv: bars.iv, text: st.who }) : solve({ cp: null, hp: r.hp, iv: bars.iv, text: st.who });
  if (cand[0]?.name > .7) { out.cand = cand; out.exact = !!cand[0].exact && sure(cand); out.who = st.who; } return out;
}
const idsOf = r => { const c = (r?.cand || []).filter(x => x.exact || x.name > .6).slice(0, 3); return [...new Set(c.flatMap(x => [x.id]))]; };
/* Everything one still image shows. Missing parts stay undefined so several images of one Pokémon can be joined. */
export async function readStill(src, w0, h0) {
  const big = shrink(src, w0, h0, 1080), bars = readBars(pic(big)), small = shrink(big, big.width, big.height, 540), im = pic(small), k = big.width / small.width, hb = findHp(im), out = { iv: bars?.iv || null, hp: null, cp: null, text: '', cand: [], exact: false, alts: null };
  const tab = !bars && findTabs(im, hb ? hb.y + small.width * .3 : 0); if (!hb && !bars && !tab) return { ...out, thumb: null };
  if (hb) { const hy = hb.y * k, lucky = isLucky(im, hb.y); Object.assign(out, await identify(big, hy, bars?.iv, lucky)); if (lucky) out.lk = 1; if (shadowPage(im, hb.y)) out.sh = 1; const cd = await readBadge(big, hy); if (cd) out.cd = cd; if (bars) { const n = await named(big, bars, out); if (n.cd) out.cd = n.cd; if (n.cand && !out.exact) Object.assign(out, { cand: n.cand, exact: n.exact }); } }
  if (!bars) { const st = findStrip(im, hb ? hb.y : 0); if (st) { const r = await readStrip(big, st, k, true); if (r.cd && !out.cd) out.cd = r.cd; if (r.dust) out.dust = r.dust; } }
  if (tab) { const m = await readMoves(big, im, tab, idsOf(out)); if (m.mv?.some(Boolean)) out.mv = m.mv; if (m.shadow) out.sh = 1; else if (m.purified) out.sh = 2; else if (m.end && !tab.pvp && out.mv) out.sh = 0; }
  if (!bars && purifyButton(im, hb ? hb.y : 0)) out.sh = 1;
  out.thumb = thumb(big, .7); big.width = big.height = small.width = small.height = 0; return settle(out);
}
export async function readFile(file) {
  const url = URL.createObjectURL(file);
  try { const im = new Image(); im.src = url; await im.decode(); return await readStill(im, im.naturalWidth, im.naturalHeight); } finally { URL.revokeObjectURL(url); }
}
/* Screen recording. Steps through, waits for each view to settle and joins all views of one Pokémon.
   Scrolling keeps the card centred; a swipe moves it sideways, and that is what starts the next one. */
export async function readVideo(file, { onfound, ondrop, onprogress, ondust, stopped, from = 0, step = .2 }) {
  const v = document.createElement('video'), url = URL.createObjectURL(file); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('This recording could not be opened in the browser.')); v.load(); });
  const seek = t => new Promise(ok => { const d = setTimeout(ok, 3000); v.onseeked = () => { clearTimeout(d); ok(); }; v.currentTime = t; });
  const W = 540, c = cv(W, W * v.videoHeight / v.videoWidth), x = c.getContext('2d', { willReadFrequently: true }), kB = Math.min(1080, v.videoWidth) / W, end = v.duration;
  /* A small brightness map of the name and HP, to tell whether two frames show the same Pokémon. */
  const sigOf = (d, hy) => { const o = [], y0 = Math.floor(hy - W * .11), y1 = Math.floor(hy + W * .06); for (let gy = 0; gy < 8; gy++) for (let gx = 0; gx < 30; gx++) { let s = 0, n = 0; for (let y = y0 + (y1 - y0) * gy / 8 | 0; y < y0 + (y1 - y0) * (gy + 1) / 8; y++) for (let k = W * (.16 + .66 * gx / 30) | 0; k < W * (.16 + .66 * (gx + 1) / 30); k++) { const i = (y * W + k) * 4; if (d[i] !== undefined) { s += Math.min(170, .3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2]); n++; } } o.push(n ? s / n : 0); } return o; };
  const far = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]) > 20 ? 1 : 0; return s / a.length; };
  let prev = null, cur = null, moved = false, past = [], dust = null, dustTry = 0;
  const count = () => past.filter(p => !p.gone).length, one = cv(W * kB, W * kB * v.videoHeight / v.videoWidth), ox = one.getContext('2d', { willReadFrequently: true }), still = () => { ox.imageSmoothingQuality = 'high'; ox.drawImage(v, 0, 0, one.width, one.height); return one; };
  const fresh = sg => ({ sg, key: '', id: Symbol(), tries: 0, mvT: 0, seen: 0, reads: [], strips: 0, out: { iv: null, hp: null, cp: null, text: '', cand: [], exact: false, alts: null } });
  const useful = o => o.iv || o.mv || o.sh !== undefined && o.text;
  const emit = () => { if (!useful(cur.out)) return; settle(cur.out); if (!past.includes(cur)) past.push(cur); twin(); onfound({ ...cur.out, at: cur.t, story: cur.story }, cur.id); };
  /* Swiping back shows a Pokémon again. Same species, HP, IVs and catch date nearby means it is the same one. */
  function twin() {
    const o = cur.out; for (const p of past.slice(-9)) {
      if (p === cur || p.gone) continue; const q = p.out; if (o.hp !== q.hp || !o.hp || (o.iv && q.iv && o.iv.join() !== q.iv.join()) || (o.cp && q.cp && o.cp !== q.cp) || (o.cand[0]?.id !== q.cand[0]?.id && far(p.sg, cur.sg) > .06)) continue;
      const both = o.iv && q.iv; if (!both && !(cur.back && p === past.filter(z => !z.gone && z !== cur).pop())) continue;
      if (o.cd && q.cd && cur.story === p.story ? o.cd !== q.cd : both && p.seen > 3 && cur.seen > 3 && !cur.back) continue; // two real twins: different dates, or both on screen a good while
      if (!both && o.mv?.some(Boolean) && q.mv?.some(Boolean) && o.mv.join() !== q.mv.join()) continue;
      const best = o.exact || !q.exact ? { ...q, ...o } : { ...o, ...q }; for (const k of ['mv', 'sh', 'lk', 'cp', 'iv']) best[k] = o[k] ?? q[k]; best.cd = cur.story ? o.cd : p.story ? q.cd : o.cd || q.cd; p.gone = true; ondrop?.(p.id); cur.out = best; cur.seen += p.seen; cur.done ||= p.done; cur.story ||= p.story; return;
    }
  }
  try {
    for (let t = Math.max(.05, from); t < end && !stopped(); t += step) {
      await seek(t); x.drawImage(v, 0, 0, c.width, c.height); const im = x.getImageData(0, 0, c.width, c.height); onprogress(t / end, count(), t);
      const hb = findHp(im);
      if (!hb) {
        if (sliding(im)) { moved = true; prev = null; continue; }
        if (gapShown(im)) { moved = true; prev = null; continue; } if (cur) cur.deep = true; const tab = cur && !moved && findTabs(im); if (tab && prev?.tab && Math.abs(prev.tab - tab.y) < 2) { if (!cur.done) await moves(im, tab); await strip(im, 0); if (cur.out.sh === undefined && purifyButton(im, 0)) { cur.out.sh = 1; emit(); } } prev = tab ? { tab: tab.y } : null; if (!tab && !findStrip(im)) moved ||= !cardLike(im); continue;
      }
      const bars = readBars(im), key = bars?.iv.join() || '', sg = sigOf(im.data, hb.y), calm = prev?.sg && prev.key === key && Math.abs(prev.y - hb.y) < 2 && far(prev.sg, sg) < .04; prev = { key, sg, y: hb.y }; if (!calm) continue;
      const back = cur?.deep && hb.y > W * .9; // at the top again without a swipe being seen: scrolled up, or the next one
      if (!cur || moved || back || far(cur.sg, sg) >= .12) { const b = back && !moved; cur = fresh(sg); cur.t = t; cur.back = b; } moved = false; cur.seen++; if (hb.y < W * .8) cur.deep = true;
      if (bars && (cur.seenKey !== key || ((!cur.out.exact || !cur.story) && cur.tries < 6))) {
        const big = still(), bb = readBars(pic(big)); if (!bb) continue; const k = bb.iv.join(); if (cur.seenKey !== key) cur.tries = Math.min(cur.tries, 3); cur.seenKey = key;
        if (cur.key && cur.key !== k) { if (cur.out.exact) { cur = fresh(sg); cur.t = t; cur.seen = 1; cur.seenKey = key; } else cur.reads = []; } else if (cur.key === k && cur.out.exact && cur.story) continue; cur.tries++; cur.key = k; const lucky = isLucky(im, hb.y);
        if (!cur.out.exact) { const r = await identify(big, hb.y * kB, bb.iv, lucky, cur.reads), was = cur.out; cur.out = { ...was, ...r, iv: bb.iv }; } if (lucky) cur.out.lk = 1;
        if (!cur.story || !cur.out.exact) { const n = await named(big, bb, cur.out); if (n.cd) { cur.out.cd = n.cd; cur.story = true; } if (n.cand && !cur.out.exact) Object.assign(cur.out, { cand: n.cand, exact: n.exact }); if (!cur.out.cd) cur.out.cd = await readBadge(big, hb.y * kB) || undefined; }
        if (cur.out.sh === undefined && shadowPage(im, hb.y)) cur.out.sh = 1; cur.out.thumb ||= thumb(big, .6); emit();
      } else if (!bars) {
        if (!cur.out.text && cur.tries < 3) { const big = still(), lucky = isLucky(im, hb.y), r = await identify(big, hb.y * kB, null, lucky, cur.reads); Object.assign(cur.out, r, { exact: false }); if (lucky) cur.out.lk = 1; cur.out.thumb = thumb(big, .6); if (cur.out.sh === undefined && shadowPage(im, hb.y)) cur.out.sh = 1; }
        await strip(im, hb.y); if (cur.out.sh === undefined && purifyButton(im, hb.y)) { cur.out.sh = 1; emit(); }
        const tab = !cur.done && findTabs(im, hb.y + W * .3); if (tab) await moves(im, tab);
      }
    }
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); one.width = one.height = c.width = c.height = 0; }
  return count();
  async function strip(im, y) {
    const need = !cur.out.cd && !cur.out.iv, wd = dust === null && dustTry < 8; if ((!need && !wd) || cur.strips > 4) return; const st = findStrip(im, y); if (!st) return; cur.strips++; const r = await readStrip(still(), st, kB, wd);
    if (r.cd && !cur.out.cd) { cur.out.cd = r.cd; if (past.includes(cur)) emit(); } if (wd) { dustTry++; if (r.dust && r.dust === cur.dust) { dust = r.dust; ondust?.(dust); } cur.dust = r.dust; }
  }
  async function moves(im, tab) {
    const rows = moveRows(im, tab.y), have = cur.out.mv?.filter(Boolean).length || 0; if (!rows.rows.length || cur.mvT > 5 || (rows.rows.length <= have && !(rows.shadow && cur.out.sh !== 1) && !(rows.end && !cur.done))) return;
    cur.mvT++; const m = await readMoves(still(), c, tab, idsOf(cur.out), im); if (!m.mv) return; const got = m.mv.filter(Boolean).length; if (got >= have && got) cur.out.mv = m.mv; if (m.shadow) cur.out.sh = 1; else if (m.purified) cur.out.sh = 2; else if (m.end && got && cur.out.sh === undefined && !tab.pvp) cur.out.sh = 0;
    if (m.end && got >= Math.min(m.n, 3)) cur.done = true; emit();
  }
}
/* A white page edge to edge means a scrolled Pokémon page. Anything else is another screen. */
function cardLike({ data, width: W, height: H }) { let n = 0; for (let k = 0; k < 40; k++) { const i = ((Math.floor(H * (.12 + .7 * k / 40))) * W + Math.round(W * .045)) * 4; if (Math.min(data[i], data[i + 1], data[i + 2]) > 226) n++; } return n > 26; }
