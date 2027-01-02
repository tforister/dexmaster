// Reads Pokémon GO screenshots and screen recordings on the device. Nothing is uploaded.
// Everything is located from the HP bar, so it works at any scroll position: the three appraisal bars are measured
// from pixels; CP, HP, name, moves and catch date are read as text; Shadow comes from the magenta "Shadow Bonus" tags,
// the Purify button or Frustration. Each read is then checked against the game's own CP formula and move lists.
import { DB, sp, bare, family, candyKey } from './db.js';
import { solve, cpFits, kgLike, role } from './boxlogic.js';
import { RESTS } from './gesture.js';
import { cpmAt } from './calc.js';
import { newBand, findBand, unband, cpShapes, cpRead, cpPick, cpScore, newLook, look, join as pool, seen } from './cp.js';

/* While Voice Control plays a gesture, iOS leaves a see-through grey dot wherever a finger last was, and it can sit on the
   HP bar or the attacks. The dots are a known size, shade and place (see RESTS), so what's under them can be brought back. */
const DOT = { keep: .255, add: 39, r: [440, 430, 414, 402, 392, 375, 360].map(w => 23.33 / w) }; let dotR = 0; // 47 points across on every iPhone, so its share of the width depends on the screen
export function undot(im, W, H, ox = 0, oy = 0, spots = RESTS) {
  const d = im.data, w = im.width, h = im.height; let n = 0;
  const at = (x, y) => { x = Math.round(x) - ox; y = Math.round(y) - oy; return x < 0 || y < 0 || x >= w || y >= h ? -1 : (y * w + x) * 4; };
  const fits = (cx, cy, r) => { let seen = 0, yes = 0; for (let k = 0; k < 40; k++) { const c = Math.cos(k * Math.PI / 20), s = Math.sin(k * Math.PI / 20), a = at(cx + c * (r * .955 - .5), cy + s * (r * .955 - .5)), b = at(cx + c * (r * 1.045 + 1), cy + s * (r * 1.045 + 1)); if (a < 0 || b < 0 || Math.max(d[b], d[b + 1], d[b + 2]) < 100) continue; seen++; if (Math.abs(d[a] - d[b] * DOT.keep - DOT.add) < 18 && Math.abs(d[a + 1] - d[b + 1] * DOT.keep - DOT.add) < 18 && Math.abs(d[a + 2] - d[b + 2] * DOT.keep - DOT.add) < 18) yes++; } return seen < 14 ? 0 : yes / seen; };
  for (const [fx, fy] of spots) {
    const cx = fx * W - .4, cy = fy * H; let best = [0, 0]; for (const f of dotR ? [dotR] : DOT.r) { const q = fits(cx, cy, f * W); if (q > best[0]) best = [q, f]; } if (best[0] < .55) continue; if (best[0] > .8) dotR = best[1]; n++; const r = best[1] * W;
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) { const i = at(x, y); if (i < 0) continue; const c = Math.min(1, Math.max(0, r + .5 - Math.hypot(x - cx, y - cy))); if (!c) continue; const k = 1 - (1 - DOT.keep) * c, add = DOT.add * c; for (let q = 0; q < 3; q++) d[i + q] = Math.max(0, Math.min(255, (d[i + q] - add) / k)); }
  }
  return n;
}
const undotCanvas = c => { const x = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height, r = Math.ceil(.075 * W) + 2; for (const p of RESTS) { const ox = Math.max(0, Math.round(p[0] * W) - r), oy = Math.max(0, Math.round(p[1] * H) - r), im = x.getImageData(ox, oy, Math.min(W - ox, 2 * r), Math.min(H - oy, 2 * r)); if (undot(im, W, H, ox, oy, [p])) x.putImageData(im, ox, oy); } };

const orange = (r, g, b) => r > 195 && g > 95 && g < 205 && b < 140 && r - b > 75 && r - g > 25 && g - b > 35;
const red = (r, g, b) => r > 185 && g > 75 && g < 165 && b > 75 && b < 175 && r - g > 45 && Math.abs(g - b) < 38;
const gray = (r, g, b) => { const a = Math.min(r, g, b), z = Math.max(r, g, b); return a >= 203 && z <= 240 && z - a <= 14; };
const green = (r, g, b) => g > 195 && r < 165 && b > 120 && b < 215 && g - r > 60;

/* Find the Attack/Defense/HP bars. Returns {iv, box} or null. */
export function readBars(im, hint = null) { if (hint) { const b = bars3(im, Math.max(0, Math.floor((hint[0] - .02) * im.width)), Math.min(im.height, Math.ceil((hint[1] + .02) * im.width))); if (b) return b; } return bars3(im, Math.floor(im.height * .4), im.height * .985); }
function bars3({ data, width: W }, from, to) {
  const rows = [], gap = Math.max(3, W * .022);
  for (let y = from; y < to; y++) {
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
  const white = y => { y = Math.round(y); let n = 0; if (y >= 0 && y < H) for (const x of xs) { const i = at(x, y); if (Math.min(data[i], data[i + 1], data[i + 2]) > 205) n++; } return n > 20; }; // it lies on the white card; a green Pokémon doesn't
  const shut = () => { if (run) { const h = run.y1 - run.y0 + 1; if (h >= W * .0055 && h <= W * .024 && (!best || run.n > best.n) && white(run.y0 - W * .009) && white(run.y1 + W * .009)) best = run; run = null; } };
  for (let y = y0; y < y1; y++) {
    let i = at(xs[0], y), n = 0, bad = 0, tail = false; const ok = full(data[i], data[i + 1], data[i + 2]);
    if (ok) for (const x of xs) { i = at(x, y); if (full(data[i], data[i + 1], data[i + 2])) { if (tail) bad++; n++; } else if (rest(data[i], data[i + 1], data[i + 2])) tail = true; else bad++; }
    const out = ok && cols.some(x => { const k = at(x, y); return full(data[k], data[k + 1], data[k + 2]); });
    if (ok && bad < 3 && !out) { if (run) { run.y1 = y; run.n = Math.max(run.n, n); } else run = { y0: y, y1: y, n }; } else shut();
  }
  shut(); if (best) return { y: (best.y0 + best.y1) / 2 };
  /* Fainted: the bar is all light grey, a shade darker than the card around it. */
  const lo = (x, y) => { const i = at(x, y); return Math.min(data[i], data[i + 1], data[i + 2]); }; let s = -1, m = 0;
  for (let y = y0; y < y1; y++) { const card = Math.min(lo(cols[0], y), lo(cols[1], y)), on = card > 226 && xs.every(x => { const i = at(x, y), v = lo(x, y); return v < card - 9 && v > card - 45 && rest(data[i], data[i + 1], data[i + 2]); }); if (on && s < 0) { s = y; m = 0; } if (on) m = Math.max(m, lo(xs[15], y)); if (!on && s >= 0) { const h = y - s, clean = q => q > 0 && q < H && xs.filter(x => lo(x, q) > m + 5).length > 24; if (h >= W * .0045 && h <= W * .02 && clean(s - 3) && clean(y + 3)) return { y: (s + y - 1) / 2, out: true }; s = -1; } } return null;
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
/* The Best Buddy ribbon left of the name: a yellow heart on red. Other text there is dark. */
export function isBuddy({ data, width: W }, hy, lucky) { const y0 = hy - W * (lucky ? .117 : .067); let gold = 0, red = 0; for (let y = Math.floor(y0 - W * .036); y < y0 + W * .036; y++) for (let x = Math.round(W * .06); x < W * .6; x++) { const i = (y * W + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2]; if (r > 215 && g > 170 && b < 110) gold++; else if (r > 200 && g < 140 && b < 150 && r - g > 80) red++; } return gold > W * W * .0004 && red > W * W * .0004; }
/* The round badge under the weight of a Pokémon caught as Dynamax (bright pink) or Gigantamax (dark). 1, 2 or null. It also shows
   through the red of an open appraisal, though the bars may cover its lower half, so the red is worked out from the card beside it. */
export function maxBadge({ data, width: W, height: H }, hy, tinted) {
  const raw = (x, y) => { const i = (Math.round(y) * W + Math.round(x)) * 4; return [data[i], data[i + 1], data[i + 2]]; }, RED = [158, 18, 18], cx = W * .3685, pink = ([r, g, b]) => r > 70 && r - g > 60 && r - b > 18 && b - g > 22, share = (l, f) => l.filter(f).length / l.length; let best = null;
  for (let cy = Math.ceil(hy + W * .37); cy < Math.min(H - W * .05, hy + W * .69); cy++) {
    const card = tinted ? raw(W * .43, cy - W * .055) : null, a = tinted ? (card[1] - 18) / 237 : 1; if (tinted && (a < .15 || a > .8 || Math.abs(card[1] - card[2]) > 14 || card[0] - card[1] < 30)) continue; // that spot has to be plain card
    const px = (x, y) => { const c = raw(x, y); return a === 1 ? c : c.map((v, i) => (v - RED[i] * (1 - a)) / a); }, ring = r => { const l = []; for (let t = tinted ? 186 : 0; t <= (tinted ? 354 : 348); t += 12) l.push(px(cx + Math.cos(t * Math.PI / 180) * r * W, cy + Math.sin(t * Math.PI / 180) * r * W)); return l; };
    const gap = share(ring(.0392), c => Math.min(...c) > 130); if (gap < .55) continue; const rim = share(ring(.0447), pink), fill = share([.033, .028, .022].flatMap(ring), pink), s = gap + rim + fill; if (rim > .5 && fill > .5 && !(best?.s >= s)) best = { s, cy, px };
  }
  if (!best) return null; const { cy, px } = best, v = [], R = W * .034; for (let y = -Math.round(R); y <= (tinted ? -1 : R); y++) for (let x = -Math.round(R); x <= R; x++) { if (Math.hypot(x, y) > R) continue; const c = px(cx + x, cy + y); if (pink(c)) v.push(c[0] + 31 * y / R); } // it darkens towards the bottom
  const m = v.sort((p, q) => p - q)[v.length >> 1]; return v.length < W * W * .0008 || Math.abs(m - 160) < 9 ? null : m > 160 ? 1 : 2;
}
/* The pink “Max Moves” ribbon further down the page. Returns its middle. */
export function findRibbon({ data, width: W, height: H }) {
  const on = (x, y) => { const i = (y * W + Math.round(W * x)) * 4, r = data[i], g = data[i + 1], b = data[i + 2]; return r > 215 && g < 95 && b > 65 && b < 150; }; let s = -1;
  for (let y = 0; y < H; y++) { const k = on(.372, y) && on(.387, y) && on(.613, y) && on(.628, y); if (k && s < 0) s = y; if (!k && s >= 0) { const h = y - s; if (h > W * .045 && h < W * .075) return (s + y) / 2; s = -1; } } return null;
}
const tileWord = t => { const w = t.toUpperCase().replace(/[^A-Z0-9]/g, ''), n = w.match(/^L?[EF]?[VY]?E?[LI1]([123])$/) || w.match(/LEV\w*?([123])$/); return /LOCK|OCKE/.test(w) ? 0 : n ? +n[1] : /^M[A4]X/.test(w) ? 3 : null; };
/* Under the ribbon: Max Attack, Max Guard and Max Spirit, each with its level, MAX! or LOCKED. */
export async function readMaxMoves(src, ry) {
  const W = src.width, out = { xm: [null, null, null], mx: null }; if (ry + W * .29 > src.height) return null; const t = src.getContext('2d', { willReadFrequently: true }).getImageData(Math.round(W * .15), Math.round(ry + W * .2), 1, 1).data; if (!(t[0] > 215 && t[0] - t[1] > 10 && t[2] - t[1] > 5)) return null; // no pink tile: Zacian, Zamazenta and Eternatus keep theirs folded away
  const E = await engine();
  for (const [i, x] of [.236, .5, .764].entries()) out.xm[i] = tileWord(await E.word(crop(src, W * (x - .088), ry + W * .238, W * .176, W * .044, (r, g, b) => { const l = .3 * r + .59 * g + .11 * b; return l < 150 ? 0 : l < 185 ? 128 : 255; }, 66)));
  if (ry + W * .44 < src.height) { const t = (await E.block(crop(src, W * .09, ry + W * .325, W * .29, W * .115, dark, 150))).toUpperCase().replace(/\s+/g, ' ').trim(); if (/^\W*(G|6|C)\W?\s?M[AR]X/.test(t)) out.mx = 2; else if (/^\W*M[AR]X\s?[A-Z]{3}/.test(t)) out.mx = 1; }
  return out.xm.some(x => x !== null) ? out : null;
}
/* The level gauge: a white dot on the half circle behind the Pokémon. Gives the level even when the CP is covered.
   Returns how far along it is, 0 to 1, or null when something hides it. */
export function gauge({ data, width: W, height: H }, hy, lucky, dbg) {
  const cx = W * .4997, cy = hy - W * (lucky ? .3913 : .3407), A0 = .0553, lum = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return 0; const i = (y * W + x) * 4; return Math.min(data[i], data[i + 1], data[i + 2]); }, hit = [];
  for (let k = -4; k <= 604; k++) {
    const f = k / 600, a = A0 + f * (Math.PI - 2 * A0), ux = -Math.cos(a), uy = -Math.sin(a); let top = 0;
    for (let dr = -.0085; dr <= .0025; dr += .0018) {
      const R = W * (.4144 + dr), px = cx + ux * R, py = cy + uy * R, mid = lum(px, py); if (mid < 180) continue; let low = mid, ring = 0, m = 0;
      for (let j = 0; j < 12; j++) { const t = j * Math.PI / 6 + a, c = Math.cos(t), s = Math.sin(t); low = Math.min(low, lum(px + c * W * .0058, py + s * W * .0058)); if ([0, 1, 5, 6, 7, 11].includes(j)) { m++; ring += Math.min(mid, lum(px + c * W * .0138, py + s * W * .0138)); } }
      top = Math.max(top, low - ring / m); // a bright spot with darker sides, across the line
    } if (top > 45) hit.push([f, top]);
  }
  const groups = []; for (const h of hit) { const g = groups[groups.length - 1]; if (g && h[0] - g[g.length - 1][0] < .006) g.push(h); else groups.push([h]); } if (dbg) console.log(JSON.stringify(groups.map(g => [g[0][0].toFixed(3), g[g.length - 1][0].toFixed(3), Math.max(...g.map(h => h[1])).toFixed(0)])));
  const l = groups.filter(g => g[g.length - 1][0] - g[0][0] < .03).map(g => { const m = Math.max(...g.map(h => h[1])), b = g.filter(h => h[1] > m - 12); return { f: (b[0][0] + b[b.length - 1][0]) / 2, m }; }).sort((a, b) => b.m - a.m); if (!l.length || (l[1] && l[1].m > l[0].m * .75)) return null; return Math.min(1, Math.max(0, l[0].f));
}
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };
function shrink(src, w0, h0, W) { const k = Math.min(1, W / w0), c = cv(w0 * k, h0 * k), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); return c; }
const thumb = (c, q, w = 160) => { const t = shrink(c, c.width, c.height, w), u = t.toDataURL('image/jpeg', q); t.width = t.height = 0; return u; };
/* Crop, upscale and threshold to black text on white. */
export function crop(src, sx, sy, sw, sh, test, target = 90) {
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
export async function engine() {
  if (eng) return eng;
  return eng = (async () => {
    if (!window.Tesseract) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/tesseract/tesseract.min.js'; s.onload = ok; s.onerror = () => no(new Error('The text reader didn’t load. Check your connection and try again.')); document.head.append(s); });
    const base = new URL('vendor/tesseract/', location.href).href;
    const w = await Tesseract.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base.replace(/\/$/, ''), workerBlobURL: false, gzip: true });
    let mode = ''; const run = async (m, psm, list, c) => { if (mode !== m) { await w.setParameters({ tessedit_pageseg_mode: psm, tessedit_char_whitelist: list }); mode = m; } const t = (await w.recognize(c)).data.text; c.width = c.height = 0; return t; }; // iPhones cap canvas memory, so each one is let go
    return {
      num: c => run('n', '7', 'CPHcp0123456789/ ', c), dots: c => run('o', '7', '0123456789.', c), commas: c => run('k', '7', '0123456789,', c), kilo: c => run('g', '7', '0123456789.kg', c), word: c => run('w', '7', '', c), block: c => run('b', '6', '', c),
      digits: async c => (await run('d', '7', '0123456789', c)).replace(/\D/g, '')
    };
  })().catch(e => { eng = null; throw e; });
}
export const warm = () => engine().catch(() => { });
export const dark = (r, g, b) => { const l = .3 * r + .59 * g + .11 * b; return l < 135 ? 0 : l < 170 ? 128 : 255; };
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
/* A tinted strip, usually pale mint, holds where and when it was caught. It's the only band that runs edge to edge on the white
   card, whatever its colour. Your Stardust and Candy are just under it. */
export function findStrip({ data, width: W, height: H }, from = 0) {
  const tint = (x, y) => { const i = (y * W + Math.round(W * x)) * 4, a = Math.min(data[i], data[i + 1], data[i + 2]); return a < 247 && a > 190; }, any = (x, y) => { const i = (y * W + Math.round(W * x)) * 4; return Math.min(data[i], data[i + 1], data[i + 2]) < 247; };
  let s = -1, off = 0; for (let y = Math.floor(from); y < H; y++) { const on = tint(.0325, y) && tint(.045, y) && [.52, .62, .7, .75, .93].filter(x => any(x, y)).length > 3;
    if (on) { if (s < 0) s = y; off = 0; } else if (s >= 0 && ++off > 1) { const h = y - off + 1 - s; if (h > W * .1 && h < W * .19) return { y0: s, y1: y - off + 1 }; s = -1; off = 0; } } return null;
}
const soft = (r, g, b) => { const l = .3 * r + .59 * g + .11 * b; return l < 190 ? 0 : l < 215 ? 128 : 255; };
async function readStrip(src, st, k, wantDust) {
  const E = await engine(), W = src.width, a = st.y0 * k, b = st.y1 * k, h = b - a, t = await E.num(crop(src, W * .13, a + h * .5, W * .3, h * .42, soft, 60)), d = t.replace(/\s/g, '').match(/(\d{1,4})\/(\d{1,2})\/(\d{1,4})/); let cd = null, dust = null;
  if (d) { if (d[1].length === 4) cd = iso(d[1], d[2], d[3]); else { const [m, dd] = md(d[1], d[2]); cd = iso(d[3], m, dd); } }
  if (wantDust && b + W * .13 < src.height) { const bw = Math.round(W * .2), bh = Math.round(W * .06), d2 = src.getContext('2d', { willReadFrequently: true }).getImageData(Math.round(W * .05), Math.round(b + W * .05), bw, bh).data; let xr = 0; for (let i = 0; i < bw * bh; i++) if (Math.max(d2[i * 4], d2[i * 4 + 1], d2[i * 4 + 2]) - Math.min(d2[i * 4], d2[i * 4 + 1], d2[i * 4 + 2]) > 74) xr = Math.max(xr, i % bw); const ink = (r, g, bl) => { const l = .3 * r + .59 * g + .11 * bl; return Math.abs(g - bl) > 22 || r > g + 8 || g - r > 62 ? 255 : l < 140 ? 0 : l < 175 ? 128 : 255; }, n = !xr ? '' : (await E.commas(crop(src, W * .05 + xr + W * .005, b + W * .045, W * .345 - xr, W * .073, ink, 70))).trim(); if (/^\d{1,3}(,\d{3}){1,2}$/.test(n)) dust = +n.replace(/,/g, ''); } return { cd, dust };
}
/* ---------- candy: the numbers under the mint strip, told apart by the words beneath them ---------- */
const inkText = (r, g, bl) => { const l = .3 * r + .59 * g + .11 * bl; return Math.abs(g - bl) > 24 || r > g + 8 || g - r > 64 ? 255 : l < 140 ? 0 : l < 178 ? 128 : 255; };
export async function readCandy(src, st, k) {
  const E = await engine(), W = src.width, b = Math.round(st.y1 * k + W * .02), H = Math.min(src.height - b, Math.round(W * .42)); if (H < W * .1) return null; const d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, b, W, H).data, ink = (x, y) => { const i = (y * W + x) * 4; return inkText(d[i], d[i + 1], d[i + 2]) === 0; };
  /* number rows are the dark text; the words under them are lighter */
  const rows = []; let s = -1; for (let y = 0; y <= H; y++) { let n = 0; if (y < H) for (let x = Math.round(W * .05); x < W * .95; x += 2) if (ink(x, y)) n++; const on = n > W * .007; if (on && s < 0) s = y; if (!on && s >= 0) { if (y - s > W * .019 && y - s < W * .062) rows.push([s, y]); s = -1; } }
  /* The candy icon sits right before the number and a grey one can pass for a digit. It's taller and wider than any digit, so find where it ends. */
  const px = (x, y) => { const i = (y * W + x) * 4; return Math.min(d[i], d[i + 1], d[i + 2]) < 226; }, afterIcon = (x0, x1, ya, yb) => { const t = Math.max(0, Math.round(ya - W * .016)), u = Math.min(H, Math.round(yb + W * .016)); let a = -1, top = 1e9, low = -1; for (let x = Math.max(0, Math.round(x0 - W * .062)); x <= x1; x++) { let on = false; for (let y = t; y < u; y++) if (px(x, y)) { on = true; if (y < top) top = y; if (y > low) low = y; } if (on && a < 0) a = x; if (!on && a >= 0) { if (x - a > W * .034 && x - a < W * .068 && low - top > W * .039) return x + 1; a = -1; top = 1e9; low = -1; if (x > x0 + W * .07) break; } } return null; };
  const out = {}; for (const [ya, yb] of rows.slice(0, 2)) {
    const runs = []; let a = -1, last = -1; for (let x = Math.round(W * .05); x <= W * .97; x++) { let on = false; if (x < W * .97) for (let y = ya; y < yb && !on; y++) on = ink(x, y); if (on) { if (a < 0) a = x; last = x; } else if (a >= 0 && (x - last > W * .034 || x >= W * .97 - 1)) { if (last - a > W * .009) runs.push([a, last]); a = -1; } }
    for (let q = 0; q < runs.length; q++) {
      const [x0, x1] = runs[q]; if (x1 - x0 > W * .28) continue; const mid = (x0 + x1) / 2, L = q ? (runs[q - 1][1] + x0) / 2 : W * .035, R = q < runs.length - 1 ? (x1 + runs[q + 1][0]) / 2 : W * .965, half = Math.min(W * .21, Math.max(mid - L, R - mid)), lx = Math.max(L - W * .03, mid - half), lw = Math.min(R + W * .03, mid + half) - lx, ly = b + yb + W * .011; if (ly + W * .078 > src.height) continue;
      const lab = (await E.block(crop(src, lx, ly, lw, W * .078, soft, 118))).toUpperCase().replace(/[^A-Z ]+/g, ' ').replace(/\s+/g, ' ').trim(), kind = /ENERG/.test(lab) ? (/MEGA|PRIMAL/.test(lab) ? 'm' : null) : /CAND/.test(lab) ? (/\bX ?[LI]?\b/.test(lab.replace(/.*CAND\w*/, '')) ? 'x' : 'c') : null; if (!kind) continue;
      const from = afterIcon(x0, x1, ya, yb) ?? x0 - W * .006, num = ((await E.commas(crop(src, from, b + ya - W * .007, x1 - from + W * .006, yb - ya + W * .014, inkText, 76))).match(/\d{1,3}(,\d{3})+|\d{1,3}(?!\d)/g) || []).pop(); if (!num) continue; const v = +num.replace(/,/g, ''); if (kind === 'm') out.m = Math.max(out.m || 0, v); else out[kind] ??= v; out.lab ||= lab.replace(/ (MEGA|PRIMAL).*| CAND.*/, '');
    }
  }
  return out.c !== undefined || out.x !== undefined ? out : null;
}
/* ---------- tags: coloured pills under the HP, matched against the tags the trainer has ---------- */
const tagKey = t => t.toLowerCase().replace(/[^a-z0-9*&]/g, '');
export function matchTag(text, known) {
  const t = tagKey(text); if (!t) return null; let best = null; for (const n of known) { const k = tagKey(n); if (k.length < 4 || /^\d+$/.test(k)) { if (k === t || (k.endsWith('*') && t.replace(/[^0-9]/g, '') === k.slice(0, -1) && !known.some(o => tagKey(o) === k.slice(0, -1)))) return n; continue; } if (/\d/.test(k) && k.replace(/\D/g, '') !== t.replace(/\D/g, '')) continue; /* IV96 is one blurred stroke from IV98 */ const s = like(t.replace(/0/g, 'o').replace(/1/g, 'l'), k.replace(/0/g, 'o').replace(/1/g, 'l')); if (s >= .6 && (!best || s > best.s)) best = { n, s }; } return best?.n || null;
}
export async function readTags(src, hpY, known) {
  if (!known?.length) return []; const E = await engine(), W = src.width, g = src.getContext('2d', { willReadFrequently: true }), out = new Set();
  for (const off of [.127, .2156]) {
    const y = Math.round(hpY + W * off); if (y + W * .03 > src.height) break; const a = g.getImageData(0, y, W, 1).data, runs = [], at = f => { const i = Math.round(W * f) * 4; return [a[i], a[i + 1], a[i + 2]]; }, l = at(.05), r = at(.95); let s = -1, last = -1; // the page is one colour along a row, so anything else is a pill
    for (let x = Math.round(W * .055); x <= W * .945; x++) { const i = x * 4, f = (x / W - .05) / .9, on = x < W * .945 && Math.abs(a[i] - l[0] - (r[0] - l[0]) * f) + Math.abs(a[i + 1] - l[1] - (r[1] - l[1]) * f) + Math.abs(a[i + 2] - l[2] - (r[2] - l[2]) * f) > 34; if (on) { if (s < 0) s = x; last = x; } else if (s >= 0 && x - last > W * .021) { if (last - s > W * .06) runs.push([s, last]); s = -1; } } if (s >= 0 && last - s > W * .06) runs.push([s, last]);
    for (const [x0, x1] of runs.slice(0, 5)) {
      const w = x1 - x0, h = Math.round(W * .05), d = g.getImageData(x0, Math.round(y - h / 2), w, h).data, v = []; for (let i = 0; i < d.length; i += 16) v.push(Math.min(d[i], d[i + 1], d[i + 2])); v.sort((p, q) => p - q); const base = v[v.length >> 1], hi = v[Math.floor(v.length * .985)]; if (hi - base < 14) continue; const th = (base + hi) / 2, t = matchTag(await E.word(crop(src, x0 + W * .012, y - h / 2, w - W * .024, h, (p, q, z) => { const m = Math.min(p, q, z); return m > th + 6 ? 0 : m > th - 8 ? 128 : 255; }, 66)), known); if (t) out.add(t);
    }
  }
  return [...out];
}
/* Its weight, left of the types. Two Pokémon almost never share one, so it says whether two pictures show the same Pokémon,
   even among a row of twins. Tags push it down a line at a time. The appraisal covers it when there are two rows of tags. */
const KG = [.2, .288, .376, .464];
export async function readKg(src, hpY, first = null, bars = null) { // bars: where the appraisal starts, so what its medal covers isn't read
  const E = await engine(), W = src.width, g = src.getContext('2d', { willReadFrequently: true }), x0 = Math.round(W * .06), w = Math.round(W * .235), h = Math.round(W * .046), tries = KG.map((_, i) => i); if (first !== null) tries.sort((a, b) => (b === first) - (a === first));
  for (const i of tries) {
    const y = Math.round(hpY + W * KG[i] - h / 2); if (y + h > src.height || y < 0 || (bars && hpY + W * (KG[i] + .02) > bars - W * .322)) continue; const d = g.getImageData(x0, y, w, h).data, l = []; for (let k = 0; k < d.length; k += 4) l.push(.3 * d[k] + .59 * d[k + 1] + .11 * d[k + 2]); const s = [...l].sort((a, b) => a - b), lo = s[Math.floor(s.length * .015)], hi = s[Math.floor(s.length * .7)]; if (hi - lo < 34) continue;
    const ink = l.filter(v => v < (lo + hi) / 2).length / l.length; if (ink < .02 || ink > .32) continue; // a coloured tag, or nothing
    const cut = lo + (hi - lo) * .52, soft = lo + (hi - lo) * .7, t = (await E.kilo(crop(src, x0, y, w, h, (r, q, b) => { const v = .3 * r + .59 * q + .11 * b; return v < cut ? 0 : v < soft ? 128 : 255; }, 72))).replace(/\s/g, ''), m = t.match(/(\d{1,5}(?:\.\d{1,2})?)k/i); if (+m?.[1] > 0) return { kg: /\.\d/.test(m[1]) ? +m[1] : undefined, row: i }; // without its decimal point 2.16 kg reads as 216, and only 1 in 100 really is a whole number: no weight is better than a wrong one
  } return null;
}
/* The coloured type icons beside the weight tell regional forms apart: many share every number with the usual form.
   One type sits in the middle, two sit either side of it. The red of the appraisal is worked out from the card beside them. */
const SLOT = [.4773, .5303, .5833], VEIL = [158, 18, 18];
export function readTypes({ data, width: W, height: H }, hpY, row) {
  const y = hpY + W * (KG[row] - .005), px = (x, Y) => { const i = (Math.round(Y) * W + Math.round(x)) * 4; return [data[i], data[i + 1], data[i + 2]]; }; if (y + W * .04 > H) return null; const bg = px(W * .43, y), a = Math.min(.85, Math.max(0, (255 - bg[1]) / (255 - VEIL[1])));
  const seen = SLOT.map(sx => { const l = []; for (let k = 0; k < 24; k++) { const t = k * Math.PI / 12; for (const r of [.0215, .0245]) l.push(px(W * (sx + r * Math.cos(t)), y + W * r * Math.sin(t))); } const m = [0, 1, 2].map(q => l.map(p => p[q]).sort((p, z) => p - z)[l.length >> 1]), near = l.filter(p => Math.hypot(p[0] - m[0], p[1] - m[1], p[2] - m[2]) < 26).length / l.length; return near > .62 && Math.max(...m) > 70 ? m.map((v, q) => Math.max(0, Math.min(255, (v - a * VEIL[q]) / (1 - a)))) : null; });
  return seen.some(Boolean) ? { seen, k: 1 - a } : null;
}
/* How badly a set of types fits the icons that show. 0 is perfect. The leader's hair can cover one or two. */
export function typeGap(t, types) { const gap = l => { let s = 0, n = 0; t.seen.forEach((c, i) => { if (!c) return; const e = l[i]; if (!e) return; n++; s += Math.min(160, Math.hypot(c[0] - e[0], c[1] - e[1], c[2] - e[2])); }); return n ? s : 1e3; }, w = [255, 255, 255], c = types.map(x => TINT[x]); return c.length < 2 ? gap([w, c[0], w]) : gap([c[0], null, c[1]]); }
/* Several forms fit every number. Their types usually say which one it is; forms with the same types and numbers are as good as equal,
   apart from those whose attacks differ. */
const TWINS = /^(kyurem_(black|white)|genesect)/;
export function byType(o, t) {
  if (o.exact || !o.iv || !o.cp || !o.cand?.length) return o; const top = o.cand[0], l = o.cand.filter(c => c.exact && c.name > .5 && c.name >= top.name - .03); if (l.length < 2 || !top.exact) return o; const key = c => sp(c.id).types.join(), kinds = new Set(l.map(key)); let keep = l;
  if (kinds.size > 1) { if (!t) return o; const s = [...kinds].map(k => [typeGap(t, k.split(',')), k]).sort((a, b) => a[0] - b[0]); if (s[0][0] > 140 || s[1][0] - s[0][0] < 36) return o; keep = l.filter(c => key(c) === s[0][1]); }
  if (keep.length > 1 && keep.some(c => TWINS.test(c.id))) return o; o.cand = [...keep, ...o.cand.filter(c => !keep.includes(c))]; o.exact = true; return o;
}
/* The game's “Tag 1 Pokémon” screen: one coloured dot and a name per row. */
export async function readTagList(file) {
  const url = URL.createObjectURL(file); try {
    const im = new Image(); im.src = url; await im.decode(); const c = shrink(im, im.naturalWidth, im.naturalHeight, 1080), W = c.width, H = c.height, g = c.getContext('2d', { willReadFrequently: true }), d = g.getImageData(Math.round(W * .096), 0, 1, H).data, E = await engine(), out = []; let s = -1;
    for (let y = 0; y <= H; y++) { const i = y * 4, on = y < H && Math.min(d[i], d[i + 1], d[i + 2]) < 222; if (on && s < 0) s = y; if (!on && s >= 0) { const h = y - s, m = (s + y) / 2; if (h > W * .026 && h < W * .038) { const p = g.getImageData(Math.round(W * .084), Math.round(m), 1, 1).data, solid = Math.min(p[0], p[1], p[2]) < 222, i2 = Math.round(m) * 4, t = (await E.word(crop(c, W * .147, m - W * .036, W * .7, W * .072, dark, 80))).replace(/[|_~«»“”"<>]/g, '').replace(/\s+/g, ' ').trim(); if (solid && t && !/^add new/i.test(t)) out.push({ n: t, c: '#' + [d[i2], d[i2 + 1], d[i2 + 2]].map(v => v.toString(16).padStart(2, '0')).join('') }); } s = -1; } } return out;
  } finally { URL.revokeObjectURL(url); }
}
/* What a tag says about the Pokémon wearing it. */
const fromTags = o => { for (const t of o.tg || []) { const k = role(t) || t.toLowerCase(); if (k === 'shiny') o.sy = 1; if (k === 'lucky') o.lk = 1; if (/^best ?budd(y|ies)$/.test(k)) o.bb = 1; if (k === 'shadow' && o.sh === undefined) o.sh = 1; if (k === 'purified' && o.sh === undefined) o.sh = 2; } return o; };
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
/* ---------- the league someone put in its name, such as “Typhlos Ⓖ 94.5” ---------- */
/* Finds a letter inside a thin ring in a strip of dark text and tells G, U, L and M apart by where their strokes are. */
export function ringLetter(im) { for (const th of [165, 195, 212]) { const m = ringAt(im, th); if (m) return m; } return null; } // the ring is a hairline, so small text needs a gentler cut
function ringAt({ data, width: w, height: h }, th) {
  const on = new Uint8Array(w * h), lab = new Int32Array(w * h), B = [null]; for (let i = 0; i < on.length; i++) on[i] = data[i * 4] <= data[i * 4 + 1] + 14 && .3 * data[i * 4] + .59 * data[i * 4 + 1] + .11 * data[i * 4 + 2] < th ? 1 : 0; // names are dark teal; the red and gold Best Buddy ribbon isn't
  for (let i = 0; i < on.length; i++) { if (!on[i] || lab[i]) continue; const n = B.length, b = { x0: w, x1: 0, y0: h, y1: 0, n: 0 }, st = [i]; lab[i] = n; while (st.length) { const k = st.pop(), x = k % w, y = (k / w) | 0; b.n++; if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy, q = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && on[q] && !lab[q]) { lab[q] = n; st.push(q); } } } B.push(b); }
  for (let r = 1; r < B.length; r++) {
    const a = B[r], W = a.x1 - a.x0 + 1, H = a.y1 - a.y0 + 1; if (H < h * .3 || W / H < .85 || W / H > 1.18 || a.n > W * H * .42) continue;
    const cx = (a.x0 + a.x1) / 2, cy = (a.y0 + a.y1) / 2, k = B.findIndex((b, i) => i && i !== r && b.x0 > a.x0 && b.x1 < a.x1 && b.y0 > a.y0 && b.y1 < a.y1 && b.n > W * H * .03 && Math.abs((b.x0 + b.x1) / 2 - cx) < W * .16 && Math.abs((b.y0 + b.y1) / 2 - cy) < H * .16); if (k < 1) continue;
    const c = B[k], cw = c.x1 - c.x0 + 1, ch = c.y1 - c.y0 + 1; if (ch < H * .3 || ch > H * .8) continue; const ink = (x0, x1, y0, y1) => { let n = 0, t = 0; for (let y = Math.round(c.y0 + ch * y0); y < c.y0 + ch * y1; y++) for (let x = Math.round(c.x0 + cw * x0); x < c.x0 + cw * x1; x++) { t++; if (lab[y * w + x] === k) n++; } return n / (t || 1); };
    const top = ink(.35, .65, 0, .2), low = ink(.35, .65, .8, 1), left = ink(0, .28, .35, .65), right = ink(.72, 1, .25, .42), mid = ink(.35, .65, .3, .7); let l = null;
    if (top > .35 && low > .35 && left > .4) l = 'G'; else if (top < .3 && low > .35 && left > .4 && right > .4) l = 'U'; else if (top < .3 && low > .35 && left > .3 && right < .2) l = 'L'; else if (left > .4 && right > .4 && low < .35 && (mid > .15 || top < .3)) l = 'M';
    if (l) return { l, x0: a.x0, x1: a.x1, y0: a.y0, y1: a.y1 };
  } return null;
}
async function readMark(src, hpY, lucky, text = '') {
  const plainNo = () => { const t = text.match(/(\p{L}[\p{L} .'’-]{2,}?)[^\p{L}\d]{0,3}[A-Z©®]?\s*(\d{1,3}\.\d)(?!\d)/u); return t ? { l: null, n: +t[2], nm: t[1].trim() } : null; }; // the symbol wasn't clear, but the number still says which league it is
  const W = src.width, y = Math.round(hpY - W * .114 - (lucky ? W * .05 : 0)), x = Math.round(W * .1), h = Math.round(W * .094), w = Math.round(W * .8); if (y < 0) return plainNo(); const m = ringLetter(src.getContext('2d', { willReadFrequently: true }).getImageData(x, y, w, h)); if (!m) return plainNo();
  const E = await engine(), rest = x + w - (x + m.x1 + 2), n = rest > W * .05 ? (await E.dots(crop(src, x + m.x1 + 2, y, Math.min(rest, W * .24), h, dark, 84))).match(/\d{1,3}\.\d|\d{2,3}/) : null, nm = m.x0 > W * .04 ? (await E.word(crop(src, x, y, m.x0 - 2, h, dark, 84))).replace(/[^\p{L} .'’:-]/gu, ' ').trim() : ''; return { l: m.l, n: n ? +n[0] : null, nm };
}
/* Certain only if exactly one plausible species fits: regular and Alolan Rattata share the same stats, for example. */
const sure = c => c[0].name > .5 && !c.slice(1).some(x => x.exact && x.name > (c[0].name > .97 ? .9 : .5));
const pic = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
/* Name, HP and CP from a page whose HP bar is at hpY. With the three bars it can be proved by the CP formula.
   reads keeps every CP attempt for this Pokémon, so a digit hidden in one frame can come from another. */
const inside = (a, b) => { let i = 0; for (const c of b) if (c === a[i]) i++; return i === a.length; };
/* How far a level sits along the gauge. It runs to level 50, or to a lower cap for a trainer below level 40, so it's only trusted while it agrees with CPs that were read in full. */
const trust = { yes: 0, no: 0 }, along = lv => (cpmAt(lv) - cpmAt(1)) / (cpmAt(50) - cpmAt(1));
const vouch = (g, lv) => { if (g != null && lv) Math.abs(along(lv) - g) < .008 ? trust.yes++ : trust.no++; };
/* Only the Pokémon that's your buddy right now goes past level 50. Once it's been seen, nobody else can. */
let boosted = null;
async function identify(big, hpY, iv, lucky, { reads = [], g = null, eye = newLook(), known = null, buddy = false, who = '' } = {}) {
  const t = known || await readText(big, hpY, lucky), m = seen(eye), nm = who || t.text, against = cp => !!m && m.fit > .5 && cpScore(m, cp) < m.fit - .12, done = (cand, cp, exact) => ({ hp: t.hp, text: t.text, cand, cp, exact, alts: null }), clean = r => r.length > 1 && r.length < 6 && r[0] !== '0'; const clear = cpRead(m); let half = null;
  /* Every digit can be seen: the shapes alone settle it. */
  if (clear) { const cand = solve({ cp: clear, hp: t.hp, iv, text: nm }); if (!iv) return done(cand, clear, false); if (cand[0]?.exact && (cand[0].name > .5 || !nm || cand.filter(c => c.exact).length === 1)) { vouch(g, cand[0].lv); if (cand[0].lv > 50) boosted ||= clear; return done(cand, clear, sure(cand)); } }
  /* Some are hidden. Name, HP and IVs leave only a few possible CPs, and what shows of the digits tells those apart. */
  const base = iv ? solve({ cp: null, hp: t.hp, iv, text: nm }) : [], fam = base.filter(c => c.alt?.length && c.name >= Math.max(.6, base[0].name - .05)).slice(0, 6), all = fam.flatMap(c => c.alt).filter(x => x[0] <= 50 || !boosted || boosted === x[1]), alts = [...new Set(all.map(x => x[1]))].sort((a, b) => a - b), trusts = g != null && trust.no <= trust.yes, off = cp => Math.min(...all.filter(x => x[1] === cp).map(x => Math.abs(along(Math.min(50, x[0])) - g)));
  if (iv && alts.length) { const p = cpPick(m, alts); if (p && (p.s > .5 || p.lead > .1) && !(trusts && off(p.cp) > .03 && p.lead < .2)) { const cand = solve({ cp: p.cp, hp: t.hp, iv, text: nm }); if (cand[0]?.exact) { if (p.lead > .1) vouch(g, cand[0].lv); if (cand[0].lv > 50 && p.lead > .1) boosted ||= p.cp; return { ...done(cand, p.cp, sure(cand)), alts }; } } }
  /* The digits as text, for numbers the shapes can't place. */
  const beaten = cp => !!m && alts.some(a => a !== cp && cpScore(m, a) > Math.max(.5, cpScore(m, cp) + .12)); for (const th of [232, 246, 215, -14, 198]) { // text that reads well loses only to another possible CP that fits the picture better
    const r = t.cpAt ? await t.cpAt(th) : ''; if (r.length < 2) continue; reads.push(r); if (!iv) { if (clean(r) && reads.filter(x => x === r).length > 1) return done(solve({ cp: +r, hp: t.hp, iv, text: nm }), +r, false); continue; }
    for (const v of new Set([r, r.slice(1), r.slice(0, -1)])) { if (!clean(v)) continue; const cand = solve({ cp: +v, hp: t.hp, iv, text: nm }); if (!cand[0]?.exact || !(cand[0].name > .5 || !nm || cand.filter(c => c.exact).length === 1 && v === r)) continue; if (beaten(+v)) continue; if (v === r) { vouch(g, cand[0].lv); return done(cand, +v, sure(cand)); } half ||= done(cand, +v, sure(cand) && cand[0].name > .85 && !against(+v)); }
  }
  if (half) return half;
  if (!iv) { const n = reads.filter(clean).sort((a, b) => reads.filter(x => x === b).length - reads.filter(x => x === a).length || b.length - a.length)[0]; return done(solve({ cp: null, hp: t.hp, iv, text: nm }), n ? +n : null, false); }
  /* Last, the level gauge. It's close to exact, so the nearest level wins when the digits can't decide. Level 51 sits on the same spot as 50. */
  const near = trusts ? all.map(x => [x[1], Math.abs(along(Math.min(50, x[0])) - g)]).filter(x => x[1] < .0085).sort((a, b) => a[1] - b[1]) : [], left = near.length ? [...new Set(near.map(x => x[0]))].sort((a, b) => a - b) : alts;
  const votes = left.map(cp => [cp, Math.max(0, ...reads.map(r => { const c = String(cp); return r === c ? 9 : inside(r, c) ? r.length : r.length > 2 && inside(r.slice(1), c) ? r.length - 1 : 0; }))]).sort((a, b) => b[1] - a[1]), top = votes[0], win = top && top[1] > 1 && !(votes[1]?.[1] >= top[1]);
  /* The gauge gives one CP per form, and its attacks can say which form it is. */
  const forms = near.length ? fam.map(c => { const l = c.alt.map(x => [Math.abs(along(Math.min(50, x[0])) - g), x[1]]).sort((a, b) => a[0] - b[0]); return l[0]?.[0] < .0085 && !(l[1]?.[0] < l[0][0] + .0016) ? { id: c.id, cp: l[0][1] } : null; }).filter(Boolean) : [];
  const extra = forms.length > 1 || (forms.length && !votes.some(v => v[1] > 1)) ? { forms, iv0: iv } : {}, one = near.length && (near.length === 1 || near.find(x => x[0] !== near[0][0])?.[1] > near[0][1] + .0016);
  const pick = win ? top[0] : one ? near[0][0] : null, only = alts.length === 1 && !against(alts[0]) ? alts[0] : null, cp = pick && !against(pick) ? pick : only;
  if (cp) { const cand = solve({ cp, hp: t.hp, iv, text: nm }), capped = buddy && cand[0]?.lv >= 50; return { ...done(cand, cp, sure(cand) && fam.length < 2 && cand[0].name > .85 && !capped && (win && !near.length ? top[1] > 2 : true)), alts: alts.slice(0, 8), ...extra }; }
  return { ...done(base, null, false), alts: left.slice(0, 8), ...extra };
}
/* Forms that share stats, such as Black and White Kyurem, are told apart by the moves they know. */
export function settle(o) {
  if (o.forms?.length && (o.mv || []).filter(Boolean).length > 1) { const can = o.forms.filter(f => { const p = sp(f.id), all = [...p.fastMoves, ...p.chargedMoves, ...(p.extraChargedMoves || []), 'FRUSTRATION', 'RETURN']; return o.mv.filter(Boolean).every(m => all.includes(m)); }), cps = new Set(can.map(f => f.cp)); if (cps.size === 1 && (!o.cp || !can.some(f => f.id === o.cand[0]?.id))) { o.cp = can[0].cp; o.cand = solve({ cp: o.cp, hp: o.hp, iv: o.iv0, text: o.who || o.text }); o.exact = sure(o.cand); delete o.forms; } }
  const mv = (o.mv || []).filter(Boolean); if (o.exact || mv.length < 2 || !o.cand?.length) return o; const ex = o.cand.filter(c => c.exact), pool = ex.length ? ex : o.cand.filter(c => c.name > .9), knows = c => { const p = sp(c.id), all = [...p.fastMoves, ...p.chargedMoves, ...(p.extraChargedMoves || []), 'FRUSTRATION', 'RETURN']; return mv.every(m => all.includes(m)); }, fit = pool.filter(knows);
  if (fit.length && fit.length < pool.length) { o.cand = [...fit, ...o.cand.filter(c => !fit.includes(c))]; } if (fit.length === 1 && fit[0].exact && fit[0].name > .5) o.exact = true; return o;
}
/* The appraisal's text names the species even when a nickname hides it. Only trusted when it's clearly a Pokémon's name. */
const vague = o => !o.cand?.some(c => c.name > .6); // the name on the page matches no Pokémon: a nickname, or read while something faded out
const fitsName = o => solve({ cp: null, hp: null, iv: null, text: o.who }).some(c => c.id === o.cand?.[0]?.id && c.name > .8);
const whoIs = t => { if (!t) return ''; const c = solve({ cp: null, hp: null, iv: null, text: t }); return c[0]?.name > .85 ? t : ''; };
const idsOf = r => { const c = (r?.cand || []).filter(x => x.exact || x.name > .6).slice(0, 3); return [...new Set(c.flatMap(x => [x.id]))]; };
/* Everything one still image shows. Missing parts stay undefined so several images of one Pokémon can be joined. */
export async function readStill(src, w0, h0, { tags = [] } = {}) {
  const big = shrink(src, w0, h0, 1080); undotCanvas(big); const bars = readBars(pic(big)), small = shrink(big, big.width, big.height, 540), im = pic(small), k = big.width / small.width, hb = findHp(im), out = { iv: bars?.iv || null, hp: null, cp: null, text: '', cand: [], exact: false, alts: null };
  const tab = !bars && findTabs(im, hb ? hb.y + small.width * .3 : 0); let types = null; if (!hb && !bars && !tab) return { ...out, thumb: null };
  if (!hb && bars) { const st = await readStory(big, bars); out.gym = 1; if (st.cd) out.cd = st.cd; out.cand = solve({ cp: null, hp: null, iv: bars.iv, text: st.who }); out.thumb = thumb(big, .7); return out; } // it's in a Gym
  if (hb) {
    const hy = hb.y * k, lucky = isLucky(im, hb.y), eye = newLook(); look(eye, cpShapes(src, w0, hb.y * w0 / small.width, lucky, null)); if (lucky) out.lk = 1; if (isBuddy(im, hb.y, lucky)) out.bb = 1;
    if (bars) { const st = await readStory(big, bars); if (st.cd) out.cd = st.cd; out.who = whoIs(st.who); } Object.assign(out, await identify(big, hy, bars?.iv, lucky, { g: gauge(im, hb.y, lucky), eye, buddy: out.bb, who: out.who })); const kg = await readKg(big, hy, null, bars?.y0); if (kg) { out.kg = kg.kg; types = readTypes(im, hb.y, kg.row); }
    const mk = await readMark(big, hy, lucky, out.text); if (mk) out.mk = mk; if (shadowPage(im, hb.y)) out.sh = 1; if (!out.cd) { const cd = await readBadge(big, hy); if (cd) out.cd = cd; }
    const mx = maxBadge(im, hb.y, !!bars); if (mx) out.mx = mx;
  }
  if (!bars) { const st = findStrip(im, hb ? hb.y : 0); if (st) { const r = await readStrip(big, st, k, true); if (r.cd && !out.cd) out.cd = r.cd; if (r.dust) out.dust = r.dust; const cy = await readCandy(big, st, k); if (cy) out.candy = cy; } }
  if (tab) { const m = await readMoves(big, im, tab, idsOf(out)); if (m.mv?.some(Boolean)) out.mv = m.mv; if (m.shadow) out.sh = 1; else if (m.purified) out.sh = 2; else if (m.end && !tab.pvp && out.mv) out.sh = 0; }
  const rib = !bars && findRibbon(im); if (rib) { const r = await readMaxMoves(big, rib * k); if (r) { out.xm = r.xm; out.mx ??= r.mx ?? undefined; } }
  if (hb) { const t = await readTags(big, hb.y * k, tags); if (t.length) { out.tg = t; fromTags(out); } } if (!bars && purifyButton(im, hb ? hb.y : 0)) out.sh = 1;
  out.thumb = thumb(big, .7, 400); big.width = big.height = small.width = small.height = 0; return byType(settle(out), types);
}
export async function readFile(file, opt) {
  const url = URL.createObjectURL(file);
  try { const im = new Image(); im.src = url; await im.decode(); return await readStill(im, im.naturalWidth, im.naturalHeight, opt); } finally { URL.revokeObjectURL(url); }
}
/* Screen recording. Steps through, waits for each view to settle and joins all views of one Pokémon.
   Scrolling keeps the card centred; a swipe moves it sideways, and the next Pokémon always opens at the top of its page.
   So a new one can only start at the top, and its weight says whether two views are the same one. */
const GLIDE = 40;
/* Are these two reads one Pokémon? p came before; near means they were next to each other. */
export function samePokemon(p, q, near, looks = 1) {
  const a = p.out, b = q.out, dex = x => sp(x.cand?.[0]?.id)?.dex, iv = !a.iv || !b.iv || a.iv.join() === b.iv.join(), kin = !dex(a) || !dex(b) || dex(a) === dex(b), cp = !a.cp || !b.cp || a.cp === b.cp;
  if (!!p.gym !== !!q.gym) return false; if (p.gym) return iv && kin && a.cd === b.cd && near; if ((a.hp && b.hp && a.hp !== b.hp) || !iv) return false;
  if (a.kg && b.kg) return a.kg === b.kg ? kin : near && kin && cp && a.hp === b.hp && !!(a.iv && b.iv) !== true && kgLike(a.kg, b.kg) && looks < .1; // one digit misread
  if (!a.hp || !b.hp || (!kin && looks > .1) || !(cp || (!(a.iv && b.iv) && (cpFits(a.cp, b.cp) || cpFits(b.cp, a.cp))))) return false;
  const both = a.iv && b.iv; if (!both && !near) return false; if (a.cd && b.cd && p.story === q.story ? a.cd !== b.cd : both && p.seen > 3 && q.seen > 3 && !q.back) return false; // two real twins: different dates, or both on screen a good while
  return both || !a.mv?.some(Boolean) || !b.mv?.some(Boolean) || a.mv.join() === b.mv.join();
}
export async function readVideo(file, { onfound, ondrop, onprogress, ondust, oncandy, stopped, tags = [], from = 0, step = .2 }) {
  boosted = null; const v = document.createElement('video'), url = URL.createObjectURL(file); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('This recording could not be opened in the browser.')); v.load(); });
  const seek = t => new Promise(ok => { const d = setTimeout(ok, 3000); v.onseeked = () => { clearTimeout(d); ok(); }; v.currentTime = t; });
  const W = 540, c = cv(W, W * v.videoHeight / v.videoWidth), x = c.getContext('2d', { willReadFrequently: true }), kB = Math.min(1080, v.videoWidth) / W, end = v.duration, band = newBand();
  /* Where the ink of the name and the HP numbers is, to tell whether two frames show the same Pokémon. 0 is the same, 1 is nothing alike. */
  const sigOf = (d, hy, open = false) => { const o = [], row = (x0, x1, y0, y1, cw, ch) => { const l = []; for (let y = y0; y < y1; y += ch) for (let X = x0; X < x1; X += cw) { let n = 0; for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) { const p = (Math.round(hy + y + j) * W + X + i) * 4; if (.3 * d[p] + .59 * d[p + 1] + .11 * d[p + 2] < 150) n++; } l.push(n / cw / ch); } o.push(l); }; row(80, 440, -64, -14, 6, 10); row(196, 344, 11, 37, 4, 7); if (kgRow !== null) { const y0 = Math.round(hy + W * KG[kgRow]) - 10, l = []; let top = 0; for (let y = y0; y < y0 + 21; y++) for (let X = 33; X < 163; X++) { const p = (y * W + X) * 4, v = .3 * d[p] + .59 * d[p + 1] + .11 * d[p + 2] || 0; l.push(v); if (v > top) top = v; } const m = []; for (let y = 0; y < 21; y += 7) for (let X = 0; X < 130; X += 5) { let n = 0; for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) if (l[(y + j) * 130 + X + i] < top * .75) n++; m.push(n / 35); } o.push(m); } o.v = open; o.r = kgRow; return o; }; // the third part is its weight, which twins don't share
  const far = (a, b, from = 0) => { if (!a || !b) return 1; let m = 0; for (let k = from; k < (a[2] && b[2] && a.v === b.v && a.r === b.r ? 3 : 2); k++) { let s = 0, n = 0; for (let i = 0; i < a[k].length; i++) { const p = a[k][i], q = b[k][i] || 0; s += Math.max(0, Math.abs(p - q) - .12); n += Math.max(p, q); } m = Math.max(m, s / Math.max(3, n)); } return m; };
  let prev = null, cur = null, pend = null, box = null, hint = null, now = 0, drawnAt = -1, past = [], dust = null, dustTry = 0, kgRow = null; const jars = new Map();
  const count = () => past.filter(p => !p.gone).length, one = cv(W * kB, W * kB * v.videoHeight / v.videoWidth), ox = one.getContext('2d', { willReadFrequently: true }), peak = cv(one.width, one.width * .34), tx = peak.getContext('2d', { willReadFrequently: true }); // peak: the strip with the CP, as it was filmed
  const still = () => { if (drawnAt === now) return one; drawnAt = now; ox.imageSmoothingQuality = 'high'; ox.drawImage(v, 0, 0, one.width, one.height); tx.drawImage(one, 0, 0); undotCanvas(one); if (box) { const w = one.width, px = Math.floor(box.x0 * w), py = Math.floor(box.y0 * w), im = ox.getImageData(px, py, Math.ceil((box.x1 - box.x0) * w) + 2, Math.ceil((box.y1 - box.y0) * w) + 2); unband(im, w, box, px, py); ox.putImageData(im, px, py); } return one; };
  const start = (sg, t) => { cur = { sg, t, key: '', id: Symbol(), tries: 0, mvT: 0, seen: 0, kgT: 0, reads: [], eye: newLook(), strips: 0, out: { iv: null, hp: null, cp: null, text: '', cand: [], exact: false, alts: null } }; pend = null; }, swipe = () => { pend ||= {}; prev = null; };
  const useful = o => o.iv || o.mv || (o.text && (o.mx || o.xm)) || (o.sh !== undefined && o.text);
  const emit = () => { if (!useful(cur.out)) return; byType(settle(cur.out), cur.types); if (!past.includes(cur)) past.push(cur); twin(); onfound({ ...cur.out, at: cur.t, story: cur.story, ...(cur.gym ? { gym: 1 } : {}) }, cur.id); };
  /* Swiping back shows a Pokémon again, and a page can come before or after its appraisal. */
  function twin() {
    const o = cur.out, live = past.filter(p => !p.gone && p !== cur), last = live[live.length - 1]; for (const p of live.slice(-9)) {
      if (!samePokemon(p, cur, p === last, far(p.sg, cur.sg))) continue; const q = p.out;
      const best = o.exact || !q.exact ? { ...q, ...o } : { ...o, ...q }; for (const k of ['mv', 'sh', 'lk', 'bb', 'sy', 'mk', 'cp', 'iv', 'kg', 'hp', 'mx']) best[k] = o[k] ?? q[k]; if (o.xm || q.xm) best.xm = [0, 1, 2].map(i => o.xm?.[i] ?? q.xm?.[i] ?? null); cur.mxT = Math.max(cur.mxT || 0, p.mxT || 0); if (q.mv && o.mv && q.mv.filter(Boolean).length > o.mv.filter(Boolean).length) best.mv = q.mv; best.cp = o.exact || !q.exact ? o.cp ?? q.cp : q.cp; best.cd = cur.story ? o.cd : p.story ? q.cd : o.cd || q.cd; p.gone = true; ondrop?.(p.id); if (o.tg || q.tg) best.tg = [...new Set([...(o.tg || []), ...(q.tg || [])])]; cur.g ??= p.g; cur.types ||= p.types; cur.out = best; cur.seen += p.seen; cur.done ||= p.done; cur.story ||= p.story; if (!cur.out.exact) pool(cur.eye, p.eye); return;
    }
  }
  try {
    for (let t = Math.max(.05, from); t < end && !stopped(); t += step) {
      await seek(t); now = t; x.drawImage(v, 0, 0, c.width, c.height); const im = x.getImageData(0, 0, c.width, c.height); undot(im, c.width, c.height); box = findBand(im, band); if (box) unband(im, W, box); onprogress(t / end, count(), t);
      const hb = findHp(im);
      if (!hb) {
        if (sliding(im) || gapShown(im)) { swipe(); continue; }
        const bars = readBars(im, hint); if (bars) { await gym(im, bars); continue; }
        const strp = findStrip(im), tab = findTabs(im); if (!strp && !tab && !cardLike(im)) { swipe(); continue; } // some other screen
        if (pend) { if (pend.top) start(pend.sg, t); else if (!pend.deep) { pend.deep = 1; prev = null; continue; } pend = null; } if (!cur || cur.gym) { prev = null; continue; } cur.deep = true;
        if (tab && prev?.tab && Math.abs(prev.tab - tab.y) < GLIDE) { // a page keeps gliding after a flick; each frame is still sharp
          if (!cur.done) await moves(im, tab); await strip(im, 0); if (cur.out.sh === undefined && purifyButton(im, 0)) { cur.out.sh = 1; emit(); } }
        const rib = findRibbon(im); if (rib && prev?.rib && Math.abs(prev.rib - rib) < GLIDE) await maxes(rib);
        prev = tab || rib ? { tab: tab?.y, rib } : null; continue;
      }
      if (hb.y <= W * .8) { // scrolled a little: never the start of a new one
        if (pend) { if (pend.top) start(pend.sg, t); pend = null; } if (!cur) start(sigOf(im.data, hb.y), t); const glide = prev?.y && Math.abs(prev.y - hb.y) < GLIDE; prev = { y: hb.y }; cur.deep = true; if (!glide || cur.gym) continue;
        if (!cur.out.iv && (!cur.out.text || vague(cur.out)) && cur.tries < 4) { cur.tries++; const r = await identify(still(), hb.y * kB, null, isLucky(im, hb.y), { reads: cur.reads, eye: cur.eye }); Object.assign(cur.out, r, { exact: false }); cur.out.thumb ||= thumb(one, .6); if (past.includes(cur)) emit(); }
        await page(im, hb.y); continue;
      }
      const bars = readBars(im, hint), key = bars?.iv.join() || '', sg = sigOf(im.data, hb.y, !!bars); if (pend) { pend.top = true; pend.sg = sg; }
      const calm = prev?.sg && prev.key === key && Math.abs(prev.y - hb.y) < 2 && far(prev.sg, sg) < .12; prev = { key, sg, y: hb.y }; if (bars) hint = [bars.y0 / W, bars.y1 / W]; if (!calm) continue;
      if (cur?.gym && !pend && cur.key === key) { cur.gone = true; ondrop?.(cur.id); } // its HP was only hidden for a moment
      let k = null; if (!cur || pend || cur.gym || far(cur.sg, sg) >= .2) start(sg, t);
      else if (cur.deep) { // at the top again without a swipe being seen: scrolled back, or the next one
        k = await readKg(still(), hb.y * kB, kgRow, bars && bars.y0 * kB); if (cur.out.kg && k?.kg ? k.kg !== cur.out.kg && !(far(cur.sg, sg) < .08 && kgLike(k.kg, cur.out.kg)) : false) { start(sg, t); cur.back = true; } else cur.deep = false; }
      else if (cur.skip && far(cur.sg, sg, 2) > .015) { k = await readKg(still(), hb.y * kB, kgRow, bars && bars.y0 * kB); if (k?.kg && cur.out.kg && k.kg !== cur.out.kg) start(sg, t); } // a twin slid in while skipping ahead
      cur.seen++; const lucky = isLucky(im, hb.y); if (!cur.out.exact || cur.g == null) cur.g = gauge(im, hb.y, lucky) ?? cur.g; if (isBuddy(im, hb.y, lucky)) cur.out.bb = 1; if (lucky) cur.out.lk = 1; if (!cur.out.mx && (cur.mxB = (cur.mxB || 0) + 1) < 9) { const m = maxBadge(im, hb.y, !!bars); if (m && m === cur.mxS) { cur.out.mx = m; if (past.includes(cur)) emit(); } cur.mxS = m; } // the same answer twice
      if (!cur.out.exact && cur.seen < 7) { still(); look(cur.eye, cpShapes(peak, peak.width, hb.y * kB, lucky, box, cur.eye.dy)); }
      if (!cur.out.kg && cur.kgT < 5) { cur.kgT++; k ||= await readKg(still(), hb.y * kB, kgRow, bars && bars.y0 * kB); if (k) { cur.out.kg = k.kg; kgRow = k.row; if (past.includes(cur)) emit(); } }
      if (k && (!cur.types || !bars)) cur.types = readTypes(im, hb.y, k.row) || cur.types;
      if (cur.out.sh === undefined && shadowPage(im, hb.y)) cur.out.sh = 1;
      if (bars && (cur.seenKey !== key || ((!cur.out.exact || !cur.story) && cur.tries < 6))) {
        const big = still(), bb = readBars(pic(big), hint); if (!bb) continue; const kk = bb.iv.join(); if (cur.seenKey !== key) cur.tries = Math.min(cur.tries, 3); cur.seenKey = key;
        if (cur.key && cur.key !== kk) { if (cur.out.exact) { start(sg, t); cur.seen = 1; cur.seenKey = key; if (lucky) cur.out.lk = 1; look(cur.eye, cpShapes(peak, peak.width, hb.y * kB, lucky, box)); const w = await readKg(big, hb.y * kB, kgRow, bb.y0); if (w) { cur.out.kg = w.kg; cur.types = readTypes(im, hb.y, w.row); } } else cur.reads = []; } else if (cur.key === kk && cur.out.exact && cur.story) continue; cur.tries++; cur.key = kk;
        let told = false; if (!cur.story || !cur.out.who) { const st = await readStory(big, bb), who = cur.out.who ? '' : whoIs(st.who); if (st.cd) { cur.out.cd = st.cd; cur.story = true; } if (who) { cur.out.who = who; told = true; } if (!cur.out.cd) cur.out.cd = await readBadge(big, hb.y * kB) || undefined; }
        if (!cur.out.exact || (told && !fitsName(cur.out))) { const was = cur.out, known = cur.tries === 1 && was.hp && was.text ? { hp: was.hp, text: was.text } : null, r = await identify(big, hb.y * kB, bb.iv, lucky, { reads: cur.reads, g: cur.g, eye: cur.eye, known, buddy: was.bb, who: was.who }); cur.out = { ...was, ...r, iv: bb.iv }; }
        if (!cur.mkd) { cur.mkd = 1; const mk = await readMark(big, hb.y * kB, lucky, cur.out.text); if (mk) cur.out.mk = mk; } cur.out.thumb = thumb(big, .6, cur.out.exact ? 160 : 400); await pills(big, hb.y * kB); emit();
      } else if (bars && cur.sg.v && cur.out.exact && cur.out.kg && cur.story) { cur.skip = true; t += step; } // all of it is read: look for the next one
      else if (!bars) {
        if (!cur.out.iv && (cur.tries < 3 ? !cur.out.text || vague(cur.out) : !cur.out.cp && cur.tries < 7 && cur.seen % 5 === 0)) { cur.tries++; const big = still(), r = await identify(big, hb.y * kB, null, lucky, { reads: cur.reads, eye: cur.eye }); Object.assign(cur.out, r, { exact: false }); if (!cur.mkd) { cur.mkd = 1; const mk = await readMark(big, hb.y * kB, lucky, cur.out.text); if (mk) cur.out.mk = mk; } cur.out.thumb = thumb(big, .6); if (past.includes(cur)) emit(); }
        if (!cur.clear) { cur.clear = true; cur.pillT = 0; const n = cur.out.tg?.length; await pills(still(), hb.y * kB); if (past.includes(cur) && cur.out.tg?.length !== n) emit(); } // no tinted appraisal over the tags here
        await page(im, hb.y);
      }
    }
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); one.width = one.height = c.width = c.height = peak.width = peak.height = 0; }
  return count();
  /* One that's defending a Gym: the game hides its HP and shows a lower CP, so only its name, IVs and date are certain. */
  async function gym(im, bars) {
    const key = bars.iv.join(), n = prev?.gym === key ? prev.n + 1 : 1; prev = { gym: key, n }; if (n < 3 || (cur?.gym && cur.key === key && !pend)) return; start(null, now); cur.gym = 1; cur.key = key; const big = still(), bb = readBars(pic(big), [bars.y0 / W, bars.y1 / W]); if (!bb) return; const st = await readStory(big, bb); cur.out.iv = bb.iv; cur.story = !!st.cd; if (st.cd) cur.out.cd = st.cd; cur.out.cand = solve({ cp: null, hp: null, iv: bb.iv, text: st.who }); cur.out.thumb = thumb(big, .6); emit();
  }
  /* Candy, date and attacks on a page without the appraisal, still or gliding. */
  async function page(im, y) { await strip(im, y); if (cur.out.sh === undefined && purifyButton(im, y)) { cur.out.sh = 1; emit(); } const tab = !cur.done && findTabs(im, y + W * .3); if (tab) await moves(im, tab); }
  /* Max Move levels. A tile under one of the round buttons can be read a moment later, as the page glides. */
  async function maxes(y) {
    if ((cur.mxT = (cur.mxT || 0) + 1) > 4 || cur.out.xm?.every(x => x !== null)) return; const r = await readMaxMoves(still(), y * kB); if (!r) return; cur.out.xm = [0, 1, 2].map(i => cur.out.xm?.[i] ?? r.xm[i]); if (r.mx && !cur.out.mx) cur.out.mx = r.mx; if (past.includes(cur)) emit();
  }
  async function pills(big, y) { if (!tags.length || (cur.pillT = (cur.pillT || 0) + 1) > (cur.out.tg?.length ? 1 : 2)) return; const t = await readTags(big, y, tags); if (t.length) { cur.out.tg = [...new Set([...(cur.out.tg || []), ...t])]; fromTags(cur.out); } }
  /* Candy belongs to the whole family. The value read most often wins, so one bad read can't stick. Low on the screen the
     round buttons cover the numbers, so that spot is tried once, late, in case the page never scrolls. */
  async function jar(im, st) {
    if (!oncandy || (cur.jarT = cur.jarT || 0) > 3 || cur.jarred) return; const low = st.y1 + W * .27 > im.height * .79; if (low && (cur.lowT = (cur.lowT || 0) + 1) !== 4) return; const id = (cur.out.cand || [])[0]?.id; if (!id) return; const f = candyKey(id), J = jars.get(f) || jars.set(f, { n: 0, c: new Map(), x: new Map(), m: new Map() }).get(f), sure = q => Math.max(0, ...J[q].values()) > 1; if (sure('c') && (sure('x') || (J.n > 2 && !J.x.size))) return;
    cur.jarT++; const r = await readCandy(still(), st, kB); if (!r) return; const base = bare(family(id)).toLowerCase().replace(/[^a-z]/g, ''); if (r.lab && like(r.lab.toLowerCase().replace(/[^a-z]/g, ''), base) < .5) return; J.n++;
    const o = {}; for (const q of ['c', 'x', 'm']) { if (r[q] !== undefined) J[q].set(r[q], (J[q].get(r[q]) || 0) + 1); const b = [...J[q]].sort((a, z) => z[1] - a[1])[0]; if (b) o[q] = b[0]; } if (r.c !== undefined && r.x !== undefined && !low) cur.jarred = true; if (o.c !== undefined) oncandy(f, o);
  }
  async function strip(im, y) {
    const s0 = findStrip(im, y); if (s0) await jar(im, s0);
    const need = !cur.out.cd && !cur.out.iv, wd = dust === null && dustTry < 8; if ((!need && !wd) || cur.strips > 4) return; const st = s0; if (!st) return; cur.strips++; const r = await readStrip(still(), st, kB, wd);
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
