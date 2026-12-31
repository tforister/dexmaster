import { DB, sp, full, name, format, rotationsNow, bare } from '../db.js';
import { $, $$, esc, nm, orb, sheet, toast, copy, n0, kfmt, types, confirmSheet, picker, moveRow, day, hero, dustBar, dustText } from '../ui.js';
import { store } from '../store.js';
import { evaluate, specId, costTo, oneStr, safeBatches, uses, own, line } from '../boxlogic.js';
import { nickname, levelsFor, LEAGUES } from '../calc.js';
import { openSpecies } from './species.js';
import { eligible } from '../team.js';
import { buildPlan } from '../guide.js';

const S = { q: '', v: '', sort: 'new', n: 60, fmt: '', more: '' };
let EV = null, key = '', root;
export const evalBox = () => { const k = store.box.length + '|' + store.box.map(e => e.u + e.cp + e.lv + (e.keep || '')).join().length + '|' + store.settings.maxLv + store.settings.protect + (store.rev || 0); if (k !== key) { EV = evaluate(store.box, store.settings); key = k; } return EV; };
export const touch = () => { store.rev = (store.rev || 0) + 1; store.save('box'); };
const V = { ready: ['Ready', 'g'], build: ['Build', 'b'], keep: ['Keep', ''], move: ['Transfer', 'r'] };

export default {
  async show(el, arg) {
    root = el; if (V[arg]) { S.v = arg; S.n = 60; } document.documentElement.dataset.lg = 'C';
    if (!store.box.length) { el.innerHTML = `<header class="field slim"><h1>Your box</h1><p class="sub">Every Pokémon you own, valued for every league.</p></header><div class="empty"><h3>Nothing here yet</h3><p>Import your Poké Genie export once, then add new catches with screenshots.</p><a class="btn pri" href="#add">Add Pokémon</a></div>`; return; }
    draw(); if (arg === 'clean') clean(); if (arg === 'plan') plan();
  }
};
function draw() {
  const ev = evalBox(), c = { ready: 0, build: 0, keep: 0, move: 0 }; ev.res.forEach(r => c[r.v]++);
  root.innerHTML = `<header class="field slim"><h1>Your box</h1><p class="sub">${n0(store.box.length)} Pokémon, valued for every league and evolution.</p></header>
  <div class="big3" style="margin-top:12px">${Object.entries(V).map(([k, [l]]) => `<button data-v="${k}" aria-pressed="${S.v === k}"><b>${c[k]}</b>${l}</button>`).join('')}</div>
  <div class="scroll"><button class="chip" id="clean">Clean up ${c.move}</button><button class="chip" id="dup">Duplicates</button><button class="chip" id="plan">What to build next</button></div>
  <div class="pad"><input type="search" id="q" placeholder="Search name, type, or “hundo”, “shadow”, “shiny”" value="${esc(S.q)}" aria-label="Search box" style="margin-bottom:12px"><div class="g2"><label class="f">Sort<select id="so">${[['new', 'Newest added'], ['value', 'PvP value'], ['cp', 'CP'], ['iv', 'IV total'], ['dex', 'Pokédex number'], ['name', 'Name']].map(([k, l]) => `<option value="${k}" ${S.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label class="f">Eligible for<select id="fm"><option value="">Any format</option>${[...DB.formats.values()].map(f => `<option value="${f.id}" ${S.fmt === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label></div></div><div id="l"></div>`;
  $$('[data-v]', root).forEach(b => b.onclick = () => { S.v = S.v === b.dataset.v ? '' : b.dataset.v; S.n = 60; $$('[data-v]', root).forEach(x => x.setAttribute('aria-pressed', x.dataset.v === S.v)); list(); });
  $('#q', root).oninput = e => { S.q = e.target.value; S.n = 60; list(); }; $('#so', root).onchange = e => { S.sort = e.target.value; list(); }; $('#fm', root).onchange = e => { S.fmt = e.target.value; list(); };
  $('#clean', root).onclick = clean; $('#dup', root).onclick = dups; $('#plan', root).onclick = plan; list();
}
export const row = (e, r) => { const u = r?.lead, id = specId(e); return `<button class="sp" data-e="${e.u}">${orb(id)}<span class="t"><b>${nm(id)}${e.lk ? ' <span class="warn">Lucky</span>' : ''}</b><small class="num">CP ${e.cp} · ${e.iv.join('/')}${u ? ` · ${u.L.short} #${u.rank}${u.id !== e.id ? ` as ${esc(name(u.id))}` : ''}` : ''}</small></span>${r ? `<span class="tag ${V[r.v][1]}">${V[r.v][0]}</span>` : ''}</button>`; };
function list() {
  const ev = evalBox(), q = S.q.trim().toLowerCase(); let l = store.box.slice();
  if (S.v) l = l.filter(e => ev.res.get(e.u).v === S.v);
  if (S.fmt) { const f = DB.formats.get(S.fmt); l = l.filter(e => { const r = f.rules || {}; if (r.caughtFrom && !(e.cd >= r.caughtFrom)) return false; return ev.res.get(e.u).us.some(u => u.cp === f.cp && !u.over && eligible(sp(u.sid), r, f.cp)); }); }
  for (const w of q.split(/\s+/).filter(Boolean)) l = l.filter(e => w === 'hundo' ? e.iv.every(x => x === 15) : w === 'shadow' ? e.sh === 1 : w === 'purified' ? e.sh === 2 : w === 'lucky' ? e.lk : w === 'shiny' ? e.sy : full(specId(e)).toLowerCase().includes(w) || sp(e.id).types.includes(w) || line(e.id).some(x => name(x.id).toLowerCase().includes(w)));
  const val = e => ev.res.get(e.u).lead?.meta || 0, by = { value: (a, b) => val(b) - val(a), cp: (a, b) => b.cp - a.cp, iv: (a, b) => (b.iv[0] + b.iv[1] + b.iv[2]) - (a.iv[0] + a.iv[1] + a.iv[2]), dex: (a, b) => sp(a.id).dex - sp(b.id).dex, name: (a, b) => name(a.id).localeCompare(name(b.id)) }[S.sort]; if (by) l.sort(by);
  $('#l', root).innerHTML = l.length ? `<p class="pad mut sm" style="margin-bottom:8px">${n0(l.length)} shown</p><div class="rows">${l.slice(0, S.n).map(e => row(e, ev.res.get(e.u))).join('')}</div>${l.length > S.n ? '<div class="pad"><button class="btn block" id="m">Show 100 more</button></div>' : ''}` : '<div class="empty"><h3>No matches</h3><p>Clear a filter or search for something else.</p></div>';
  $$('[data-e]', $('#l', root)).forEach(b => b.onclick = () => openEntry(store.box.find(e => e.u === b.dataset.e))); const m = $('#m', root); if (m) m.onclick = () => { S.n += 100; list(); };
}
const redraw = () => { if (root?.isConnected && location.hash.startsWith('#box')) { store.box.length ? draw() : dispatchEvent(new HashChangeEvent('hashchange')); } };

export function openEntry(e) {
  if (!e) return; const r = evalBox().res.get(e.u) || {}, id = specId(e), good = (r.us || uses(e, store.settings.maxLv)).filter(u => u.meta >= 40 || u.id === e.id).sort((a, b) => a.cp - b.cp || b.meta - a.meta);
  const first = r.lead || good[0]; let pick = first;
  const s = sheet(nm(id), `${hero(id)}<div class="pad row wrap" style="margin-bottom:12px">${types(id)}${r.v ? `<span class="tag ${V[r.v][1]}">${V[r.v][0]}</span>` : ''}${e.lk ? '<span class="tag y">Lucky</span>' : ''}${e.sy ? '<span class="tag y">Shiny</span>' : ''}${e.sh === 2 ? '<span class="tag">Purified</span>' : ''}</div>
  <div class="big3"><div><b>${e.cp}</b>CP</div><div><b>${e.hp}</b>HP</div><div><b style="font-size:23px;line-height:28px">${e.iv.join('/')}</b>IVs</div><div><b>${e.lv}</b>level</div></div>${r.why ? `<p class="note">${esc(r.why)}</p>` : ''}
  <div class="panel"><h3>By league</h3><table class="lg-t"><tr><th>As</th><th>IV rank</th><th>Meta</th><th>To finish</th></tr>${good.map((u, i) => { const c = costTo(e, u), done = u.id === e.id && e.lv >= u.level - .5; return `<tr data-u="${i}" style="cursor:pointer"><td><b>${u.L.name}</b><small>${esc(name(u.id))}</small></td><td class="num">${u.over ? '–' : n0(u.rank)}<small>${u.over ? '' : u.pct.toFixed(1) + '%'}</small></td><td class="num">${u.metaRank ? '#' + u.metaRank : '–'}</td><td class="num">${u.over ? 'Over the cap' : done ? '<span class="good">Done</span>' : kfmt(c.dust) + ' dust'}<small>${u.over || done ? '' : `${c.candy} candy${c.xl ? ` + ${c.xl} XL` : ''}`}</small></td></tr>`; }).join('')}</table></div>
  <div class="panel"><h3>In-game name</h3><p class="sm mut" style="margin:-4px 0 10px">Tap a league above to change the tag.</p><div class="row"><div class="code grow" id="nn" style="font-size:19px"></div><button class="btn small" id="cn">Copy</button></div></div>
  <div class="panel"><h3>Find it in the game</h3><div class="row"><div class="code grow">${oneStr(e)}</div><button class="btn small" id="cf">Copy</button></div></div>
  ${e.mv?.some(Boolean) ? `<div class="panel"><h3>Its moves</h3><div class="moves">${e.mv.filter(Boolean).map(m => moveRow(id, m)).join('')}</div></div>` : ''}
  <div class="panel"><button class="sw"><input type="checkbox" id="kp" ${e.keep ? 'checked' : ''} aria-label="Always keep this one"> Always keep this one</button>${e.cd ? `<div class="kv"><span>Caught</span><span>${day(e.cd)}, ${e.cd.slice(0, 4)}</span></div>` : ''}<div class="g2" style="margin-top:12px"><button class="btn" id="ed">Edit</button><button class="btn danger" id="rm">Remove</button></div><button class="btn block" id="dx" style="margin-top:10px">Species details</button></div>`, s => {
    const pn = () => { $('#nn', s.el).textContent = pick ? nickname(bare(pick.id), pick.cp, pick.pct) : bare(e.id); }; pn();
    $$('[data-u]', s.el).forEach(t => t.onclick = () => { pick = good[+t.dataset.u]; pn(); toast(`Name set for ${pick.L.name} League`); });
    $('#cn', s.el).onclick = () => copy($('#nn', s.el).textContent, 'Name copied'); $('#cf', s.el).onclick = () => copy(oneStr(e), 'Search copied');
    const kp = $('#kp', s.el); kp.closest('.sw').onclick = x => { if (x.target !== kp) kp.checked = !kp.checked; e.keep = kp.checked ? 1 : 0; touch(); redraw(); };
    $('#rm', s.el).onclick = () => { const i = store.box.indexOf(e); store.box.splice(i, 1); touch(); s.close(); redraw(); toast(`${full(id)} removed from the app`); };
    $('#ed', s.el).onclick = () => { s.close(); import('./add.js').then(m => m.editSheet(e, () => { touch(); redraw(); })); };
    $('#dx', s.el).onclick = async () => openSpecies(id, await format(DB.formats.has(store.settings.lastFmt) ? store.settings.lastFmt : 'all-1500'));
  });
}
/* ---------- clean-up: transfer strings that can't catch a keeper ---------- */
function clean() {
  const ev = evalBox(), all = store.box.filter(e => ev.res.get(e.u).v === 'move').sort((a, b) => sp(a.id).dex - sp(b.id).dex), off = new Set();
  if (!all.length) return toast('Nothing to clean up. Every Pokémon has a use.');
  const s = sheet('Clean up', `<p class="note w">The app can’t see shiny, costume or sentimental Pokémon. Look at each one in the game before you transfer. A transfer can’t be undone.</p><div id="b"></div><div class="sec"><h2>Suggested transfers</h2><span id="n"></span></div><p class="pad sm mut" style="margin-bottom:8px">Untick anything you want to keep.</p><div class="rows">${all.map(e => `<label class="sp"><input type="checkbox" class="ck" checked data-k="${e.u}">${orb(specId(e))}<span class="t"><b>${nm(specId(e))}</b><small>CP ${e.cp} · ${e.iv.join('/')}<br>${esc(ev.res.get(e.u).why)}</small></span></label>`).join('')}</div>`);
  const upd = () => {
    const l = all.filter(e => !off.has(e.u)), { batches, twins } = safeBatches(l, store.box), sx = store.settings.shiny ? '&!shiny&!costume' : ''; $('#n', s.el).textContent = `${l.length} selected`;
    $('#b', s.el).innerHTML = `<div class="panel"><h3>Copy into the game</h3>${batches.map((b, i) => `<div class="row" style="margin-bottom:10px"><div class="code grow" style="max-height:66px">${esc(b.s + sx)}</div><button class="btn small" data-c="${i}">Copy ${b.n}</button></div>`).join('')}<button class="sw sm"><input type="checkbox" id="sx" ${sx ? 'checked' : ''} aria-label="Leave out shiny and costume"> Leave out shiny and costume</button>${twins.length ? `<p class="sm warn">${twins.length} left out: a Pokémon you’re keeping has the same species, CP and HP.</p>` : ''}<p class="sm mut">Each search is checked so it can’t match anything else in your box. Pokémon you haven’t added here could still show up.</p><hr><button class="btn block" id="dn" ${l.length ? '' : 'disabled'}>I transferred these: remove ${l.length} from the app</button></div>`;
    $$('[data-c]', s.el).forEach(b => b.onclick = () => copy(batches[+b.dataset.c].s + sx, 'Search copied')); const x = $('#sx', s.el); x.closest('.sw').onclick = e => { if (e.target !== x) x.checked = !x.checked; store.settings.shiny = x.checked; store.save('settings'); upd(); };
    $('#dn', s.el).onclick = () => confirmSheet(`Remove ${l.length} Pokémon?`, 'This only changes the app. Do it after you’ve transferred them in the game.', 'Remove', () => { const g = new Set(l.map(e => e.u)); store.box = store.box.filter(e => !g.has(e.u)); touch(); s.close(); redraw(); toast(`${g.size} removed`); });
  };
  $$('[data-k]', s.el).forEach(c => c.onchange = () => { c.checked ? off.delete(c.dataset.k) : off.add(c.dataset.k); upd(); }); upd();
}
function dups() {
  const ev = evalBox(), g = []; const order = { ready: 0, build: 1, keep: 2, move: 3 };
  const by = {}; store.box.forEach(e => (by[specId(e)] ||= []).push(e)); for (const k in by) if (by[k].length > 1) g.push([k, by[k].sort((a, b) => order[ev.res.get(a.u).v] - order[ev.res.get(b.u).v])]); g.sort((a, b) => b[1].length - a[1].length || sp(a[0]).dex - sp(b[0]).dex);
  const s = sheet('Duplicates', g.length ? `<p class="note">${g.length} species you own more than once. Different copies can be right for different leagues, so check the tag before you let one go.</p>${g.map(([k, l]) => `<div class="sec" style="padding-bottom:8px"><h2 style="font-size:22px">${nm(k)}</h2><span>${l.length}</span></div><div class="rows">${l.map(e => row(e, ev.res.get(e.u))).join('')}</div>`).join('')}` : '<div class="empty"><h3>No duplicates</h3></div>');
  $$('[data-e]', s.el).forEach(b => b.onclick = () => openEntry(store.box.find(e => e.u === b.dataset.e)));
}
/* ---------- best use of dust, looking at the coming rotations ---------- */
async function plan() {
  const s = sheet('What to build next', '<p class="note">Checking the coming leagues…</p>'), l = await buildPlan(store.box, store.settings);
  if (!s.el.isConnected) return;
  if (!l.length) { s.body.innerHTML = '<div class="empty"><h3>You’re set</h3><p>Everything useful you own is already built for the coming leagues.</p></div>'; return; }
  s.body.innerHTML = `<div class="panel" id="db"></div><p class="note" id="af"></p><div class="rows" id="pl"></div>`;
  const list = () => {
    const D = store.settings.dust; let left = D ?? 0, n = 0; const ok = l.map(g => { const can = D != null && g.o.cost.dust <= left; if (can) { left -= g.o.cost.dust; n++; } return can; });
    $('#af', s.body).textContent = D == null ? 'Strongest gains over the next five rotations, cheapest first when it’s close. Set your Stardust to see what you can afford.' : n ? `You can finish ${n === l.length ? `all ${n}` : n} of these with ${dustText(left)} left over.${n < l.length ? ' Dimmed ones don’t fit after the ones above them.' : ''}` : 'None of these fit yet. The cheapest is ' + dustText(Math.min(...l.map(g => g.o.cost.dust))) + '.';
    $('#pl', s.body).innerHTML = l.map((g, i) => `<button class="sp ${D != null && !ok[i] ? 'dim' : ''}" data-i="${i}">${orb(g.r.id)}<span class="t"><b>${nm(g.r.id)}</b><small>${esc(g.fs.slice(0, 2).join(', '))}${g.fs.length > 2 ? ` +${g.fs.length - 2}` : ''}<br>From your CP ${g.o.e.cp} ${esc(name(g.o.e.id))}, IV rank ${n0(g.o.rk.rank)}</small></span><span class="v" style="font-size:19px">${kfmt(g.o.cost.dust)}<small>${g.o.cost.candy} candy${g.o.cost.xl ? `<br>${g.o.cost.xl} XL` : ''}</small></span></button>`).join('');
    $$('[data-i]', s.body).forEach(b => b.onclick = () => openEntry(l[+b.dataset.i].o.e));
  }; list(); dustBar($('#db', s.body), store.settings.dust, v => { store.settings.dust = v; store.save('settings'); list(); });
}
