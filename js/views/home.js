// Home: the person's own trainer screenshot becomes the top of the app, and its colours carry down the page.
// The picture is cropped and stored on the phone only.
import { progress } from '../account.js'; import { pile } from '../audit.js';
import { DB, format, rotationsNow, load, lgKey, short, name, full } from '../db.js';
import { $, $$, esc, art, orb, nm, sheet, toast, until, when, n0, confirmSheet, orbOf } from '../ui.js';
import { store } from '../store.js';
import { bestTeams, bindCards, card } from './battle.js';
import { openParty, partyFor } from './party.js';
import { todayList, ticked, tick as tickOff } from '../today.js';
import { buildPlan } from '../guide.js';
import { maxParty } from '../max.js';
import { evalBox, evalReady, evalSoon, openEntry } from './box.js';
import { homeCard } from './backup.js';
import { listed, stale } from '../storage.js';
import { specId } from '../boxlogic.js';
import { openSetup, answered, QS } from './setup.js';
import { keyFor } from '../ask.js';

const I = {
  ask: '<svg viewBox="0 0 24 24"><path d="M5 5h14a1 1 0 011 1v9a1 1 0 01-1 1h-7l-4.500 4v-4H5a1 1 0 01-1-1V6a1 1 0 011-1z"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/></svg>',
  scan: '<svg viewBox="0 0 24 24"><path d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M4 12h16"/></svg>',
  rank: '<svg viewBox="0 0 24 24"><path d="M5 20v-7M10 20V9M15 20v-9M20 20V4"/></svg>',
  sim: '<svg viewBox="0 0 24 24"><path d="M4 4l9 9M4 4v4M4 4h4M20 4l-9 9M20 4v4M20 4h-4M7 14l3 3M17 14l-3 3M6 20l3-3M18 20l-3-3"/></svg>',
  find: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/></svg>'
};
let root, tick, n = 0;
const VARS = ['--lg', '--lg2', '--lgi', '--tint'];
function paint() {
  const c = store.card, s = document.documentElement.style; VARS.forEach(v => s.removeProperty(v)); document.documentElement.dataset.lg = 'G'; if (!c) return;
  s.setProperty('--lg', c.accent); s.setProperty('--lg2', `color-mix(in srgb,${c.accent} 72%,#000)`); s.setProperty('--lgi', c.on); s.setProperty('--tint', c.tint);
}
/* The box at a glance. ev is null while a big one is still being checked. */
function mine(ev) {
  const cnt = { ready: 0, build: 0, keep: 0, move: 0 }; ev?.res.forEach(r => cnt[r.v === 'look' ? 'keep' : r.v]++); cnt.move += listed(); /* spares that were only seen in the list */
  return `<div class="sec"><h2>Your box</h2>${store.box.length ? `<a class="lnk" href="#box">See all ${n0(store.box.length)}</a>` : ''}</div>
    ${store.box.length ? `<div class="big3">${[['ready', 'Ready'], ['build', 'Build'], ['keep', 'Bench'], ['move', 'Transfer']].map(([k, l]) => `<button data-v="${k}"><b>${ev ? n0(cnt[k]) : '…'}</b>${l}</button>`).join('')}</div>${ev ? `<div class="scroll mons">${store.box.filter(e => ev.res.get(e.u).v === 'ready').sort((a, b) => (ev.res.get(b.u).lead?.meta || 0) - (ev.res.get(a.u).lead?.meta || 0)).slice(0, 14).map(e => `<button data-e="${e.u}">${orbOf(e)}<span>${esc(name(e.id))}</span><small>${ev.res.get(e.u).lead?.L.short || (ev.res.get(e.u).max ? 'Max' : 'Raids')}</small></button>`).join('')}</div>` : '<div class="scroll mons" style="min-height:118px"></div>'}` : `<div class="panel"><p style="margin-bottom:12px">Add your Pokémon to get teams you can actually field.</p><a class="btn pri block" href="#add">Add Pokémon</a></div>`}`;
}
const bindMine = el => { $$('[data-v]', el).forEach(b => b.onclick = () => { location.hash = 'box-' + b.dataset.v; }); $$('[data-e]', el).forEach(b => b.onclick = () => openEntry(store.box.find(e => e.u === b.dataset.e))); };
export default {
  async show(el) {
    root = el; paint(); const c = store.card, { cur, next } = rotationsNow(), live = (cur || next[0])?.formats.filter(f => DB.formats.has(f)) || [];
    const w = store.log.filter(g => g.r === 'w').length, L = store.log.length;
    el.innerHTML = `<div class="home ${c ? 'has' : ''}">${c ? `<section class="hero"><div class="hero-bk" style="background-image:url(${c.img})"></div><button class="hero-tap" id="tr" aria-label="Open your trainer stats"><img class="hero-im" src="${c.img}" alt=""></button><button class="hero-ed" id="ed" aria-label="Change photo">${I.cam}</button></section>`
      : `<header class="field"><div class="kick"><span class="brand">DexMaster</span></div><h1>Make it yours</h1><p class="sub">Use a screenshot of your trainer page as your Home screen. It stays on this phone.</p><button class="btn hero-add" id="ed">${I.cam} Choose screenshot</button></header>`}
    <input type="file" id="ph" accept="image/*" hidden>
    <div class="scroll plays">${live.map(f => { const x = DB.formats.get(f); return `<a class="play" data-lg="${lgKey(x)}" href="#battle-${f}"><b>${esc(short(f))}</b><span>${cur ? `Ends in <i data-end>${until(cur.end)}</i>` : `Starts in ${until(next[0].start)}`}</span></a>`; }).join('')}${next[0] && cur ? `<a class="play nx" href="#battle-${next[0].formats.find(f => DB.formats.has(f)) || live[0]}"><b>Next up</b><span>${next[0].formats.map(f => esc(short(f))).join(', ')}</span></a>` : ''}</div>
    <div id="td"></div>
    <a class="askbar" href="#ask"><i class="face"></i><span>Ask Dex anything about Pokémon GO</span></a>
    <div id="bk"></div><div id="gs"></div>
    <div class="quick"><a href="#add">${I.scan}Scan</a><a href="#meta-${live[0] || 'all-1500'}">${I.rank}Rankings</a><a href="#more-sim">${I.sim}Simulate</a><a href="#more-search">${I.find}Find</a></div>
    <div class="sec"><h2>Team to try</h2><button class="lnk" id="an">Show another</button></div><div id="tm"><div class="team" style="min-height:236px"></div></div>
    <div id="yb">${mine(store.box.length && evalReady() ? evalBox() : null)}</div>
    <div id="rd"></div>
    ${L ? `<div class="sec"><h2>Your battles</h2><a class="lnk" href="#more-log">Battle log</a></div><div class="big3 three"><div><b>${L}</b>games</div><div><b>${Math.round(w / L * 100)}%</b>won</div><div><b>${store.teams.length}</b>starred</div></div>` : ''}</div>`;
    begin();
    if (c) $('#tr', el).onclick = trainer; $('#ed', el).onclick = () => c ? cardMenu() : $('#ph', el).click(); $('#ph', el).onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) place(f); };
    bindMine($('#yb', el)); homeCard($('#bk', el));
    tick = setInterval(() => $$('[data-end]', el).forEach(x => x.textContent = until(cur.end)), 30000);
    const here = () => el.isConnected && location.hash.replace('#', '').split('-')[0].replace('home', '') === '';
    extras(here); waiting(); if (store.box.length && !evalReady()) { const ev = await evalSoon(); if (!here()) return; const y = $('#yb', el); y.innerHTML = mine(ev); bindMine(y); } team(live, here); today(here);
  },
  leave() { clearInterval(tick); VARS.forEach(v => document.documentElement.style.removeProperty(v)); }
};
/* The few things worth doing now. The space is kept while they're worked out, so nothing jumps. */
function waiting() { if (store.box.length) $('#td', root).innerHTML = `<div class="sec"><h2>Do this today</h2></div><div class="rows today wait0"></div>`; }
async function today(here) {
  const [raids, events, plan] = await Promise.all([load('raids.json').catch(() => []), load('events.json').catch(() => []), store.box.length ? buildPlan(store.box, store.settings, 12).catch(() => []) : []]); if (!here()) return; const { cur, next } = rotationsNow(), res = store.box.length ? evalBox().res : null, el = $('#td', root);
  const worth = e => { const r = res.get(e.u); return r.v === 'ready' || r.v === 'build' || r.raid; }, A = store.acct && !store.acct.fin && store.acct.v.length ? progress(store.acct) : null, l = todayList({ listed: listed(), again: stale(), round: A && [A.tags, A.rows.length], pile: pile(store.box, store.settings.tags).length, box: store.box, res, raids, events, cur, next, plan, settings: store.settings, party: id => partyFor(id), maxParty: (id, b) => maxParty(id, b, 3), useful: store.box.filter(e => !e.mv?.some(Boolean) && worth(e)).length });
  const draw = () => {
    const done = new Set(ticked(store.settings)), left = l.filter(x => !done.has(x.k)), all = l.length && !left.length; if (!l.length) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="sec"><h2>Do this today</h2><a class="lnk" href="#more-events">All events</a></div>${all ? '<div class="panel alld"><img src="icons/dex.webp" alt=""><div><h3>All done</h3><p>That’s today’s list. There’s a new one tomorrow.</p></div></div>' : ''}<div class="rows today">${[...left, ...l.filter(x => done.has(x.k))].map(x => { const e = x.u && store.box.find(b => b.u === x.u); return `<div class="td ${done.has(x.k) ? 'did' : ''}"><button class="tk" data-k="${esc(x.k)}" aria-pressed="${done.has(x.k)}" aria-label="Done: ${esc(x.t)}"><svg viewBox="0 0 24 24"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg></button><button class="tg" data-g="${esc(x.k)}"><span class="t"><b>${esc(x.t)}</b><small>${esc(x.d)}</small></span>${e ? orbOf(e) : x.id ? orb(x.id) : ''}</button></div>`; }).join('')}</div>`;
    $$('[data-k]', el).forEach(b => b.onclick = () => { tickOff(store.settings, b.dataset.k); store.save('settings'); draw(); }); $$('[data-g]', el).forEach(b => b.onclick = () => { const x = l.find(y => y.k === b.dataset.g), e = x.u && store.box.find(q => q.u === x.u); if (e) openEntry(e); else if (x.go) location.hash = x.go; });
  }; draw();
}
/* First steps for a new trainer. Each one leaves the list once it's done. */
function begin() {
  const el = $('#gs', root); if (!el || store.settings.started) return; const l = [[answered() < 4, 'Tell Dex how you play', `${QS.length} quick questions, tap or type`, 'q'], [!store.box.length, 'Bring my box over', 'You already have DexMaster and this is the new icon', '#more-move'], [!store.box.length, 'Add your Pokémon', 'Scan them or bring a Poké Genie file', '#add-scan'], [!keyFor(store.ai), 'Turn on Dex, your coach', 'Free with a Google key', '#ask']].filter(x => x[0]); if (!l.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="sec"><h2>${store.box.length ? 'Finish setting up' : 'Get started'}</h2><button class="lnk" id="hd">Hide</button></div><div class="rows">${l.map(x => `<${x[3] === 'q' ? 'button data-qs' : `a href="${x[3]}"`} class="sp"><span class="t"><b>${x[1]}</b><small>${x[2]}</small></span><span class="tag b">Go</span></${x[3] === 'q' ? 'button' : 'a'}>`).join('')}</div>`;
  $('#hd', el).onclick = () => { store.settings.started = 1; store.save('settings'); el.innerHTML = ''; }; $$('[data-qs]', el).forEach(b => b.onclick = () => openSetup(begin));
}
async function team(live, here) {
  const id = live.includes(store.settings.lastFmt) ? store.settings.lastFmt : live[0] || 'all-1500', F = await format(id); if (!here()) return; const l = bestTeams(F), el = $('#tm', root);
  const draw = () => { const t = l[n % l.length]; el.innerHTML = card(t, 0, F); bindCards(el, [t], F); }; draw(); $('#an', root).onclick = () => { n++; draw(); };
}
async function extras(here) {
  const raids = await load('raids.json').catch(() => []); if (!here()) return;
  const r = raids.filter(x => /5|Mega|6/.test(x.tier) && x.id), big = r.length ? r : raids.filter(x => x.id).slice(0, 6);
  if (big.length) { $('#rd', root).innerHTML = `<div class="sec"><h2>Raids now</h2><a class="lnk" href="#raids">All raids</a></div><div class="scroll">${big.map((x, i) => `<button class="boss" data-r="${i}">${art(x.id)}<b>${esc(x.name)}</b><small>100% is CP ${n0(x.cp.max)}</small></button>`).join('')}</div>`; $$('[data-r]', root).forEach(b => b.onclick = () => openParty(big[+b.dataset.r].id)); }
}
function trainer() {
  const B = store.box, L = store.log, w = L.filter(g => g.r === 'w').length, c = f => n0(B.filter(f).length), top = [...B].sort((a, b) => b.cp - a.cp).slice(0, 3), R = store.rating, kv = (a, b) => `<div class="kv"><span>${a}</span><span class="num">${b}</span></div>`, tm = [...store.teams].filter(t => t.w + t.l).sort((a, b) => b.w / (b.w + b.l) - a.w / (a.w + a.l) || b.w - a.w)[0];
  const s = sheet('Trainer stats', `<div class="panel">${B.length ? kv('Pokémon in your box', n0(B.length)) + kv('Species', n0(new Set(B.map(e => e.id)).size)) + kv('Perfect 15/15/15', c(e => e.iv.every(x => x === 15))) + kv('Shadow', c(e => e.sh === 1)) + kv('Lucky', c(e => e.lk)) : '<p>Add your Pokémon to see your numbers here.</p>'}</div>
  <div class="panel">${L.length ? kv('Battles logged', L.length) + kv('Win rate', Math.round(w / L.length * 100) + '%') + (tm ? kv('Best team', `${tm.m.map(m => esc(full(m.id))).join(', ')} (${tm.w}–${tm.l})`) : '') : '<p>Star a team and log your games to track your win rate.</p>'}${R.length ? kv('Peak rating logged', n0(Math.max(...R.map(r => r.v)))) : ''}</div>
  ${top.length ? `<div class="sec"><h2>Highest CP</h2></div><div class="rows">${top.map(e => `<button class="sp" data-e="${e.u}">${orbOf(e)}<span class="t"><b>${nm(specId(e))}</b><small>${e.iv.join('/')}</small></span><span class="v">${n0(e.cp)}</span></button>`).join('')}</div>` : ''}
  <div class="pad g2"><a class="btn" href="#more-log">Battle log</a><button class="btn" id="ph2">Change photo</button></div>`);
  $$('[data-e]', s.el).forEach(b => b.onclick = () => openEntry(store.box.find(e => e.u === b.dataset.e))); $('#ph2', s.el).onclick = () => { s.close(); cardMenu(); };
}
const reshow = () => { if (/^#?(home)?$/.test(location.hash)) dispatchEvent(new HashChangeEvent('hashchange')); };
function cardMenu() {
  sheet('Your photo', `<div class="pad" style="display:grid;gap:10px"><button class="btn pri" id="c">Choose a new screenshot</button><button class="btn danger" id="r">Remove it</button><p class="sm mut">It’s stored on this phone and in your backup files. It’s never uploaded.</p></div>`, s => {
    $('#c', s.el).onclick = () => { s.close(); $('#ph', root).click(); };
    $('#r', s.el).onclick = () => { s.close(); store.card = null; store.save('card'); reshow(); };
  });
}

/* ---------- photo: trim, place, take its colours ---------- */
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''), lum = c => (.2126 * c[0] + .7152 * c[1] + .0722 * c[2]) / 255, sat = c => { const a = Math.min(...c), z = Math.max(...c); return z ? (z - a) / z : 0; };
/* The trainer page has a flat team-colour frame. Cut it off and remember its colour. */
export function frame(d, W, H) {
  const px = (x, y) => { const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2]]; }, near = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 48, lim = Math.floor(W * .12), limY = Math.floor(H * .12);
  const flat = (get, len, ref) => { let k = 0; for (let i = 0; i < len; i += 3) if (near(get(i), ref)) k++; return k / Math.ceil(len / 3) > .94; };
  const edge = (line, len, max) => { const ref = line(0)(Math.floor(len / 2)); let k = 0; while (k < max && flat(line(k), len, ref)) k++; return k < max ? { k, ref } : { k: 0, ref }; };
  const l = edge(x => y => px(x, y), H, lim), r = edge(x => y => px(W - 1 - x, y), H, lim), pad = v => v ? v + 2 : 0; let t = edge(y => x => px(x, y), W, limY), b = edge(y => x => px(x, H - 1 - y), W, limY);
  const both = l.k > 1 && r.k > 1 && near(l.ref, r.ref); if (!both) return { l: 0, r: 0, t: 0, b: 0, col: null };
  if (!near(t.ref, l.ref)) t = { k: 0 }; if (!near(b.ref, l.ref)) b = { k: 0 };
  return { l: pad(l.k), r: pad(r.k), t: pad(t.k), b: pad(b.k), col: sat(l.ref) > .35 ? l.ref : null };
}
export function palette(d, W, H, col) {
  const bins = {}; let s = [0, 0, 0], m = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, c = [d[i], d[i + 1], d[i + 2]]; if (y > H * .93) { s = s.map((v, k) => v + c[k]); m++; } const q = sat(c), z = Math.max(...c); if (q > .45 && z > 110) { const k = c.map(v => v >> 5).join(); const b = bins[k] ||= { n: 0, c: [0, 0, 0] }; b.n += q; b.c = b.c.map((v, j) => v + c[j] * q); } }
  const top = Object.values(bins).sort((a, b) => b.n - a.n)[0]; let a = col || (top ? top.c.map(v => v / top.n) : [47, 125, 255]); const t = s.map(v => v / (m || 1));
  while (lum(a) > .8) a = a.map(v => v * .9); return { accent: hex(a), on: lum(a) > .56 ? '#17120a' : '#ffffff', tint: lum(t) > .7 ? hex(t) : 'var(--bg)' };
}
async function place(file) {
  const url = URL.createObjectURL(file), im = new Image(); im.src = url;
  try { await im.decode(); } catch { URL.revokeObjectURL(url); return toast('That image could not be opened'); }
  const k = Math.min(1, 1400 / im.naturalWidth), src = canvas(im.naturalWidth * k, im.naturalHeight * k), x = src.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, src.width, src.height); URL.revokeObjectURL(url);
  const f = frame(x.getImageData(0, 0, src.width, src.height).data, src.width, src.height), W = src.width - f.l - f.r, H = src.height - f.t - f.b, cut = canvas(W, H); cut.getContext('2d').drawImage(src, f.l, f.t, W, H, 0, 0, W, H);
  const ratio = Math.max(.85, Math.min(1.32, H / W));
  sheet('Place your photo', `<div class="pad"><p class="sm mut" style="margin-bottom:10px">Drag to move it. Pinch or use the slider to zoom.</p><div class="placer" style="aspect-ratio:1/${ratio}"></div><label class="f" style="margin-top:12px">Zoom<input type="range" id="z" min="100" max="300" value="100" aria-label="Zoom"></label><button class="btn pri block" id="ok">Use as my Home screen</button></div>`, s => {
    const bx = $('.placer', s.el); bx.append(cut); let z = 1, px = 0, py = 0, bw = 0, bh = 0, base = 1; const pts = new Map(); let d0 = 0, z0 = 1;
    const fit = () => { bw = bx.clientWidth; bh = bx.clientHeight; base = Math.max(bw / W, bh / H); const q = base * z; px = Math.min(0, Math.max(bw - W * q, px)); py = Math.min(0, Math.max(bh - H * q, py)); cut.style.transform = `translate(${px}px,${py}px) scale(${q})`; const r = $('#z', s.el); r.value = z * 100; r.style.setProperty('--p', (z - 1) / 2 * 100 + '%'); };
    const zoom = (v, cx = bw / 2, cy = bh / 2) => { v = Math.max(1, Math.min(3, v)); px = cx - (cx - px) * v / z; py = cy - (cy - py) * v / z; z = v; fit(); };
    bx.onpointerdown = e => { bx.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()]; d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); z0 = z; } };
    bx.onpointermove = e => { const o = pts.get(e.pointerId); if (!o) return; pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()], r = bx.getBoundingClientRect(); zoom(z0 * Math.hypot(a[0] - b[0], a[1] - b[1]) / d0, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); } else { px += e.clientX - o[0]; py += e.clientY - o[1]; fit(); } };
    bx.onpointerup = bx.onpointercancel = e => pts.delete(e.pointerId); $('#z', s.el).oninput = e => zoom(e.target.value / 100); requestAnimationFrame(fit);
    $('#ok', s.el).onclick = () => {
      fit(); const q = base * z, o = canvas(Math.min(1080, bw / q), Math.min(1080, bw / q) * bh / bw), g = o.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(cut, -px / q, -py / q, bw / q, bh / q, 0, 0, o.width, o.height);
      const sm = canvas(96, 96 * bh / bw), h = sm.getContext('2d', { willReadFrequently: true }); h.drawImage(o, 0, 0, sm.width, sm.height); store.card = { img: o.toDataURL('image/jpeg', .84), ...palette(h.getImageData(0, 0, sm.width, sm.height).data, sm.width, sm.height, f.col) }; store.save('card'); s.close(); scrollTo(0, 0); reshow();
    };
  });
}
