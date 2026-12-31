import { DB, sp, full, name, plain, mvName } from '../db.js';
import { $, $$, esc, nm, orb, sheet, toast, picker, n0, kfmt, confirmSheet, dustText, day } from '../ui.js';
import { store, today } from '../store.js';
import { levelsFor, cpAt, hpAt, ivsFor, nickname, LEAGUES } from '../calc.js';
import { parseCSV, fromPokeGenie, uses, costTo, sameMon, detectMaxLevel, specId, matchScan } from '../boxlogic.js';
import { scanGuide } from './scanguide.js';
import { touch } from './box.js';
import * as scan from '../scan.js';

let mode = 'scan', busy = null, root, shown = 40, label = '', want = '', late = 0;
/* Unsaved finds survive a reload. Pictures are left out: they would fill the phone's storage. */
let found = (store.scan?.found || []).map(f => ({ ...f })); const ids = new Map();
const save = () => { const s = store.scan || {}; store.scan = { ...s, found: found.map(({ thumb, ...f }) => f) }; if (!found.length && !s.t) store.scan = null; store.save('scan'); };
export default {
  async show(el, arg) {
    root = el; document.documentElement.dataset.lg = 'C'; if (!store.box.length && !found.length && !arg) mode = 'import'; if (arg) mode = 'scan';
    el.innerHTML = `<header class="field slim"><h1>Add Pokémon</h1><p class="sub">Scans are read on your phone. Nothing is uploaded.</p></header><div class="seg" role="tablist" style="margin-top:12px">${[['scan', 'Scan'], ['iv', 'IV check'], ['import', 'Import']].map(([k, l]) => `<button role="tab" data-m="${k}" aria-selected="${k === mode}">${l}</button>`).join('')}</div><div id="a"></div>`;
    $$('[data-m]', el).forEach(b => b.onclick = () => { mode = b.dataset.m; $$('[data-m]', el).forEach(x => x.setAttribute('aria-selected', x === b)); body(); }); body(); if (arg === 'guide') scanGuide();
  }
};
const body = () => ({ scan: scanUI, iv: ivUI, import: importUI })[mode]($('#a', root));

/* ---------- scanner ---------- */
const LABELS = [['', 'A mix'], ['shadow', 'All Shadow'], ['purified', 'All purified'], ['shiny', 'All shiny'], ['lucky', 'All Lucky']];
function scanUI(el) {
  el.innerHTML = `<div class="panel"><h3>Scan from the game</h3><p style="margin-bottom:12px">Reads the species, CP, HP, IVs, catch date, Lucky and Shadow. Scroll down while you record and it reads the attacks too.</p><div style="display:grid;gap:10px"><label class="btn pri block">Choose a screen recording<input type="file" id="vi" accept="video/*" hidden></label><label class="btn block">Choose screenshots<input type="file" id="im" accept="image/*" multiple hidden></label></div>
  <div class="g2" style="margin-top:14px"><label class="f">What’s in it<select id="lb">${LABELS.map(([k, l]) => `<option value="${k}" ${k === label ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label class="f">How many in all?<input type="number" inputmode="numeric" id="wt" value="${want}" placeholder="Optional"></label></div><p class="sm mut">The game shows the count at the top when you search your Pokémon. Enter it and the app tells you if one got missed.</p>
  <button class="btn block" id="gd" style="margin-top:12px">How to scan your whole box</button></div><div id="pr"></div><div id="fo"></div>`;
  $('#im', el).onchange = e => { images([...e.target.files]); e.target.value = ''; }; $('#vi', el).onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) pickVideo(f); }; $('#lb', el).onchange = e => { label = e.target.value; }; $('#wt', el).oninput = e => { want = e.target.value; tally(); }; $('#gd', el).onclick = () => scanGuide(); scan.warm(); showFound(); if (busy) prog();
}
const prog = () => { const p = $('#pr', root); if (!p) return; p.innerHTML = busy ? `<div class="panel" role="status"><div class="row" style="margin-bottom:10px"><b class="grow">${esc(busy.text)}</b><button class="btn small" id="stop">Stop</button></div><div class="prog"><i style="width:${Math.round(busy.p * 100)}%"></i></div><p class="sm mut" style="margin-top:10px">Keep this screen open while it reads.</p></div>` : ''; const s = $('#stop', p); if (s) s.onclick = () => { busy.stop = true; }; };
/* Keeps the screen on during a long read, where the phone allows it. */
async function awake(fn) { let l = null; const get = async () => { try { l = await navigator.wakeLock?.request('screen'); } catch { } }, back = () => { if (document.visibilityState === 'visible') get(); }; await get(); document.addEventListener('visibilitychange', back); try { return await fn(); } finally { document.removeEventListener('visibilitychange', back); l?.release?.().catch(() => { }); } }
async function images(fs) {
  if (busy || !fs.length) return; busy = { p: 0, text: '' }; const b = busy;
  try { await awake(async () => { for (let i = 0; i < fs.length && !b.stop; i++) { b.p = i / fs.length; b.text = `Reading ${i + 1} of ${fs.length}`; prog(); try { const r = await scan.readFile(fs[i]); if (r.dust) dust(r.dust); put(r); } catch (e) { put({ iv: null, cand: [], err: e.message || 'Could not open this image.' }); } } }); } finally { busy = null; prog(); save(); showFound(); }
}
function pickVideo(f) {
  const s = store.scan; if (s?.t > 3 && s.name === f.name && s.size === f.size) return sheet('Carry on?', `<div class="pad" style="display:grid;gap:10px"><p>You stopped partway through this recording. ${found.length ? `The ${found.length} it found are still here.` : ''}</p><button class="btn pri" id="c">Carry on from ${Math.floor(s.t / 60)}:${String(Math.floor(s.t % 60)).padStart(2, '0')}</button><button class="btn" id="n">Start again</button></div>`, x => { $('#c', x.el).onclick = () => { x.close(); video(f, Math.max(0, s.t - 2)); }; $('#n', x.el).onclick = () => { x.close(); video(f, 0); }; });
  video(f, 0);
}
async function video(f, from) {
  if (busy) return; busy = { p: 0, text: 'Opening the recording…' }; const b = busy, had = found.length; prog(); store.scan = { found: [], name: f.name, size: f.size, t: from }; let saved = 0, drawn = 0;
  try {
    await awake(() => scan.readVideo(f, { from, stopped: () => b.stop, ondust: dust, ondrop: id => { found = found.filter(x => x.u !== ids.get(id)); }, onfound: (r, id) => put(r, id), onprogress: (p, c, t) => { b.p = p; b.text = `${Math.round(p * 100)}% read, ${c} found`; store.scan.t = t; const T = Date.now(); if (T - drawn > 250) { drawn = T; prog(); } if (T - saved > 6000) { saved = T; save(); } } }));
    if (!b.stop) { store.scan = { found: [] }; if (found.length === had) toast('No Pokémon pages found in that recording'); }
  } catch (e) { toast(e.message || 'That recording could not be read'); } finally { busy = null; ids.clear(); prog(); save(); showFound(); $('#fo', root)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
}
function dust(v) { if (store.settings.dust === v) return; store.settings.dust = v; store.save('settings'); toast(`Stardust set to ${dustText(v)}`); }
/* One read from the scanner. The same Pokémon can arrive several times as more of it becomes visible. */
function put(r, id) {
  const c = r.cand?.[0], f = { ...r, id: c && (c.exact || c.name > .6) ? c.id : null, on: !!r.exact }; f.cand = (r.cand || []).map(x => ({ id: x.id, name: x.name, exact: x.exact })); if (label === 'shadow') f.sh = 1; if (label === 'purified') f.sh = 2; if (label === 'shiny') f.sy = 1; if (label === 'lucky') f.lk = 1;
  const i = id && ids.has(id) ? found.findIndex(x => x.u === ids.get(id)) : -1;
  if (i >= 0) { const o = found[i]; if (o.hand) { o.mv = f.mv || o.mv; o.cd ||= f.cd; if (!o.shHand) o.sh = f.sh ?? o.sh; } else found[i] = { ...f, u: o.u, ...(o.shHand ? { sh: o.sh, shHand: 1 } : {}) }; match(found[i]); return soon(); }
  f.u = store.uid();
  if (!r.iv && r.err === undefined && (r.mv || r.sh !== undefined)) { const m = matchScan(f, found.filter(x => x.iv && x.id)); if (m.e) { join(m.e, f); if (id) ids.set(id, m.e.u); return soon(); } } // the attacks of one that is already in this list
  else if (r.exact) { const tw = found.find(x => x.exact && x.iv && x.id === f.id && x.cp === f.cp && x.hp === f.hp && x.iv.join() === f.iv.join() && (!x.cd || !f.cd || x.cd === f.cd)); if (tw && !(id && !tw.cd && !f.cd)) { join(tw, f); if (id) ids.set(id, tw.u); return soon(); } const p = found.findIndex(x => !x.iv && x.hp === f.hp && !x.up && matchScan(x, [f]).e); if (p >= 0) { join(f, found[p]); found.splice(p, 1); } }
  if (id) ids.set(id, f.u); found.unshift(f); match(f); soon();
}
const join = (a, b) => { if (b.mv?.some(Boolean)) a.mv = b.mv; if (b.sh !== undefined && !a.shHand) a.sh = b.sh; for (const k of ['cd', 'lk', 'sy']) a[k] ||= b[k]; a.cand?.length > 1 && scan.settle(a); if (a.cand?.[0]?.exact && !a.hand) { a.id = a.cand[0].id; a.on ||= a.exact; } match(a); };
/* Is this one already in the box? Each box entry can be claimed once, so twins stay two. */
function match(f) { const m = matchScan(f, store.box, new Set(found.filter(x => x !== f && x.up).map(x => x.up))); f.up = m.e?.u || null; f.same = !!m.same; f.like = !!m.like; f.many = m.many?.length || 0; if (!f.iv && m.e) { f.id = m.e.id; f.on = true; } }
const valid = f => f.iv ? !!f.id && !!f.cp && levelsFor(sp(f.id).baseStats, f.iv, f.cp, f.hp).length > 0 : !!f.up;
const news = f => !f.same || !!f.mv?.some(Boolean) || f.sh === 1; // something the box doesn't hold yet
function soon() { if (late) return; late = setTimeout(() => { late = 0; showFound(); }, busy ? 900 : 0); }
const why = f => f.err ? f.err : !f.iv ? (f.many ? `${f.many} in your box fit. Scan its appraisal to tell them apart.` : 'This page has no IV bars, and it isn’t in your box yet. Scan its appraisal.') : !f.id ? 'Pick the Pokémon.' : !f.cp ? 'Its CP was covered up. Pick the right one.' : 'The numbers don’t add up. Check them.';
function tally() {
  const el = $('#tl', root); if (!el) return; const ok = found.filter(valid), n = found.length, w = +want, neu = ok.filter(f => !f.up).length, same = ok.filter(f => f.up && f.same && !news(f)).length;
  el.innerHTML = `${w && !busy ? `<p class="note ${n >= w ? '' : 'w'}" style="margin:0 0 12px">${n === w ? `All ${n0(w)} found.` : n > w ? `Found ${n0(n)}, which is ${n0(n - w)} more than the game shows. Look for one listed twice.` : `${n0(w - n)} missing: found ${n0(n)} of ${n0(w)}. Scan that part again a little slower. Repeats are skipped.`}</p>` : ''}<div class="kv"><span>New</span><span>${n0(neu)}</span></div><div class="kv"><span>Updates to your box</span><span>${n0(ok.length - neu - same)}</span></div>${same ? `<div class="kv"><span>Already up to date</span><span>${n0(same)}</span></div>` : ''}`;
}
function showFound() {
  const el = $('#fo', root); if (!el) return; if (!found.length) { el.innerHTML = ''; return; } const n = found.filter(f => f.on && valid(f)).length, bad = found.filter(f => !valid(f)), ask = found.filter(f => valid(f) && !f.exact && f.iv && !f.hand), rest = found.filter(f => !bad.includes(f) && !ask.includes(f)), l = [...bad, ...ask, ...rest];
  const forms = f => !f.hand && !f.exact && f.iv ? (f.cand || []).filter(c => c.exact && c.name > .5).slice(0, 4) : [];
  el.innerHTML = `<div class="sec"><h2>Found ${n0(found.length)}</h2><span>${bad.length + ask.length ? `${bad.length + ask.length} to check` : 'All checked'}</span></div><div class="panel" id="tl"></div><div class="rows">${l.slice(0, shown).map(f => { const v = valid(f), fm = forms(f); return `<div class="scan-c" data-u="${f.u}">${f.thumb ? `<img src="${f.thumb}" alt="Screenshot">` : `<span class="noim">${f.id ? orb(f.id) : ''}</span>`}<div><div class="row" style="align-items:start"><div class="grow"><b>${f.id ? nm(f.sh === 1 && DB.sp.has(f.id + '_shadow') ? f.id + '_shadow' : f.id) : f.err ? 'Couldn’t open' : 'Not sure which Pokémon'}</b><div class="sm mut num">CP ${f.cp ?? '?'} · HP ${f.hp ?? '?'}${f.iv ? ` · ${f.iv.join('/')}` : ''}</div>${f.mv?.some(Boolean) ? `<div class="sm">${f.mv.filter(Boolean).map(m => esc(mvName(m))).join(', ')}</div>` : ''}${f.cd ? `<div class="sm mut">Caught ${day(f.cd)}, ${f.cd.slice(0, 4)}</div>` : ''}</div><input type="checkbox" class="ck" data-on ${f.on && v ? 'checked' : ''} ${v ? '' : 'disabled'} aria-label="Add this one"></div>
    <div class="row wrap" style="margin:7px 0;gap:6px"><span class="tag ${v ? (f.exact || f.hand || !f.iv ? 'g' : 'y') : 'r'}">${v ? (f.exact || f.hand ? 'Checked' : f.iv ? 'Confirm the Pokémon' : 'Matched') : 'Needs a fix'}</span>${f.up ? `<span class="tag b">${!f.iv ? 'Adds its attacks' : f.same ? 'In your box' : 'Updates one you have'}</span>` : ''}${f.lk ? '<span class="tag y">Lucky</span>' : ''}${f.sy ? '<span class="tag y">Shiny</span>' : ''}${f.sh === 2 ? '<span class="tag">Purified</span>' : ''}</div>
    ${v ? (f.like ? '<p class="sm warn" style="margin-bottom:7px">You have one with the same numbers and another catch date. Untick this if it’s the same Pokémon.</p>' : f.iv && !fm.length ? `<p class="sm mut" style="margin-bottom:7px">${esc(headline(f))}</p>` : '') : `<p class="sm warn" style="margin-bottom:7px">${esc(why(f))}</p>`}
    ${fm.length > 1 ? `<div class="row wrap" style="margin-bottom:8px;gap:7px">${fm.map(c => `<button class="chip" data-id="${c.id}">${esc(name(c.id))}</button>`).join('')}</div>` : ''}${!v && f.iv && f.id && !f.cp && f.alts?.length ? `<div class="row wrap" style="margin-bottom:8px;gap:7px">${f.alts.slice(0, 6).map(c => `<button class="chip num" data-cp="${c}">CP ${c}</button>`).join('')}</div>` : ''}
    <div class="row"><button class="btn small" data-fix>${v ? 'Edit' : 'Fix'}</button><button class="btn small" data-sh aria-pressed="${f.sh === 1}">${f.sh === 1 ? 'Shadow ✓' : 'Shadow?'}</button><button class="btn small" data-x aria-label="Discard">Discard</button></div></div></div>`; }).join('')}</div>${l.length > shown ? `<div class="pad"><button class="btn block" id="mo">Show ${Math.min(100, l.length - shown)} more</button></div>` : ''}<div class="pad" style="position:sticky;bottom:calc(var(--nav) + var(--sab) + 10px);z-index:6"><button class="btn pri block" id="ad" ${n && !busy ? '' : 'disabled'} style="box-shadow:0 8px 24px #0007">${busy ? `Reading… ${n0(n)} ready` : `Save ${n0(n)} to my box`}</button></div><div class="pad" style="margin-top:14px"><button class="btn block" id="cl" ${busy ? 'disabled' : ''}>Clear this list</button></div>`;
  tally(); const of = b => found.find(f => f.u === b.closest('[data-u]').dataset.u), each = (s, fn) => $$(s, el).forEach(b => b.onclick = () => { fn(of(b), b); save(); showFound(); });
  $$('[data-on]', el).forEach(c => c.onchange = () => { of(c).on = c.checked; save(); showFound(); }); each('[data-x]', f => { found = found.filter(x => x !== f); }); each('[data-sh]', f => { f.sh = f.sh === 1 ? 0 : 1; f.shHand = 1; match(f); });
  each('[data-id]', (f, b) => { f.id = b.dataset.id; f.hand = 1; f.on = true; match(f); }); each('[data-cp]', (f, b) => { f.cp = +b.dataset.cp; f.hand = 1; f.on = true; match(f); });
  $$('[data-fix]', el).forEach(b => b.onclick = () => { const f = of(b); editSheet(f, () => { f.hand = 1; f.on = true; match(f); save(); showFound(); }, true); }); const mo = $('#mo', el); if (mo) mo.onclick = () => { shown += 100; showFound(); };
  $('#cl', el).onclick = () => confirmSheet('Clear this list?', 'Nothing in your box changes. The scans you haven’t saved are removed.', 'Clear', () => { found = []; store.scan = null; store.save('scan'); showFound(); }); $('#ad', el).onclick = commit;
}
/* Write the ticked scans into the box. Details the scan didn't show keep their old values. */
function commit() {
  let a = 0, u = 0; found = found.filter(f => {
    if (!f.on || !valid(f)) return true; const e = f.up && store.box.find(x => x.u === f.up), extra = { ...(f.mv?.some(Boolean) ? { mv: f.mv } : {}), ...(f.sh !== undefined ? { sh: f.sh } : {}), ...(f.lk ? { lk: 1 } : {}), ...(f.sy ? { sy: 1 } : {}), ...(f.cd && (f.iv || !e?.cd) ? { cd: f.cd } : {}) };
    const d = f.iv ? { id: f.id, cp: f.cp, hp: f.hp, iv: f.iv, lv: levelsFor(sp(f.id).baseStats, f.iv, f.cp, f.hp)[0] } : {};
    if (e) { if (news(f)) u++; Object.assign(e, d, extra); } else { store.box.unshift({ u: store.uid(), ...d, sh: 0, ...extra, at: today() }); a++; } return false;
  });
  if (!found.length) want = ''; touch(); save(); const w = $('#wt', root); if (w) w.value = want; showFound(); toast([a && `${n0(a)} added`, u && `${n0(u)} updated`].filter(Boolean).join(', ') || 'Your box was already up to date');
}
function headline(f) { const u = uses({ ...f, lv: levelsFor(sp(f.id).baseStats, f.iv, f.cp, f.hp)[0] || 1 }, store.settings.maxLv).filter(x => !x.over && x.meta >= 70).sort((a, b) => (b.meta + b.pct * 1.5) - (a.meta + a.pct * 1.5))[0]; return u ? `Best as ${name(u.id)} in ${u.L.name} League: IV rank ${n0(u.rank)}, #${u.metaRank} in the meta` : 'No strong league use'; }

/* ---------- edit form, shared by scans and the box ---------- */
export function editSheet(e, done, isScan) {
  const v = { id: e.id, sh: e.sh || 0, iv: e.iv ? [...e.iv] : [0, 15, 15], cp: e.cp || '', hp: e.hp || '', cd: e.cd || '', lk: e.lk || 0, sy: e.sy || 0, mv: [...(e.mv || [])] };
  sheet(isScan ? 'Fix this scan' : 'Edit', `<div class="pad"><label class="f">Pokémon<div id="p"></div></label>${isScan && e.cand?.length ? `<div class="scroll" style="padding:0 0 12px">${e.cand.slice(0, 5).map(c => `<button class="chip" data-c="${c.id}">${esc(name(c.id))}</button>`).join('')}</div>` : ''}<div class="g2"><label class="f">CP<input type="number" inputmode="numeric" id="cp" value="${v.cp}"></label><label class="f">HP<input type="number" inputmode="numeric" id="hp" value="${v.hp}"></label></div>${isScan && e.alts?.length ? `<div class="scroll" style="padding:0 0 12px">${e.alts.slice(0, 8).map(c => `<button class="chip num" data-a="${c}">CP ${c}</button>`).join('')}</div>` : ''}${ivHTML(v.iv)}<label class="f" style="margin-top:12px">Type<select id="sh"><option value="0">Regular</option><option value="1">Shadow</option><option value="2">Purified</option></select></label><div id="mv"></div><label class="f">Caught on<input type="date" id="cd" value="${v.cd}"></label><button class="sw"><input type="checkbox" id="lk" ${v.lk ? 'checked' : ''} aria-label="Lucky"> Lucky</button><button class="sw"><input type="checkbox" id="sy" ${v.sy ? 'checked' : ''} aria-label="Shiny"> Shiny</button><p id="er" class="sm" role="status" style="min-height:42px;margin:8px 0"></p><button class="btn pri block" id="ok">Save</button></div>`, s => {
    const P = picker($('#p', s.el), { value: v.id, onpick: id => { v.id = plain(id); moves(); chk(); } }); $('#sh', s.el).value = v.sh;
    const moves = () => { const p = v.id && sp(v.id), el = $('#mv', s.el); if (!p) { el.innerHTML = ''; return; } const ch = [...p.chargedMoves, ...(p.extraChargedMoves || []), 'FRUSTRATION', 'RETURN'], opt = (l, x) => `<option value="">Not set</option>${[...new Set([...l, ...(x ? [x] : [])])].filter(m => DB.mv.has(m)).map(m => `<option value="${m}" ${m === x ? 'selected' : ''}>${esc(mvName(m))}</option>`).join('')}`; el.innerHTML = `<label class="f">Fast attack<select data-mv="0">${opt(p.fastMoves, v.mv[0])}</select></label><div class="g2"><label class="f">Charged attack<select data-mv="1">${opt(ch, v.mv[1])}</select></label><label class="f">Second charged<select data-mv="2">${opt(ch, v.mv[2])}</select></label></div>`; $$('[data-mv]', el).forEach(x => x.onchange = () => { v.mv[+x.dataset.mv] = x.value || undefined; }); }; moves(); const ok = $('#ok', s.el);
    const chk = () => { v.cp = +$('#cp', s.el).value; v.hp = +$('#hp', s.el).value; const l = v.id && v.cp ? levelsFor(sp(v.id).baseStats, v.iv, v.cp, v.hp || null) : [], m = $('#er', s.el); ok.disabled = !l.length; m.className = 'sm ' + (l.length ? 'good' : 'warn'); m.textContent = l.length ? `Checks out: level ${l[0]}.` : !v.id ? 'Choose the Pokémon.' : 'These numbers can’t go together. Check the CP, HP and bars.'; v.lv = l[0]; };
    bindIv(s.el, v.iv, chk); $('#cp', s.el).oninput = $('#hp', s.el).oninput = chk; $$('[data-c]', s.el).forEach(b => b.onclick = () => { v.id = b.dataset.c; P.set(v.id); moves(); chk(); }); $$('[data-a]', s.el).forEach(b => b.onclick = () => { $('#cp', s.el).value = b.dataset.a; chk(); }); chk();
    ok.onclick = () => { Object.assign(e, { id: v.id, iv: v.iv, cp: v.cp, hp: v.hp || hpAt(sp(v.id).baseStats, v.iv, v.lv), sh: +$('#sh', s.el).value, cd: $('#cd', s.el).value || undefined, lk: $('#lk', s.el).checked ? 1 : 0, sy: $('#sy', s.el).checked ? 1 : 0 }); if (v.mv.some(Boolean)) e.mv = [v.mv[0], v.mv[1], v.mv[2]]; else delete e.mv; if (isScan) e.shHand = 1; else e.lv = v.lv; s.close(); done(); };
    for (const q of ['#lk', '#sy']) { const lk = $(q, s.el); lk.closest('.sw').onclick = x => { if (x.target !== lk) lk.checked = !lk.checked; }; }
  });
}
const ivHTML = iv => `<div class="ivs">${['Attack', 'Defense', 'HP'].map((l, i) => `<label class="iv"><span>${l}</span><input type="range" min="0" max="15" value="${iv[i]}" data-iv="${i}" style="--p:${iv[i] / 15 * 100}%" aria-label="${l} IV"><output>${iv[i]}</output></label>`).join('')}</div>`;
function bindIv(el, iv, fn) { $$('[data-iv]', el).forEach(r => r.oninput = () => { iv[+r.dataset.iv] = +r.value; r.style.setProperty('--p', r.value / 15 * 100 + '%'); r.nextElementSibling.textContent = r.value; fn(); }); }

/* ---------- IV check + manual add ---------- */
const Q = { id: null, iv: [0, 15, 15], cp: '', hp: '', sh: 0 };
function ivUI(el) {
  el.innerHTML = `<div class="panel"><label class="f">Pokémon<div id="p"></div></label>${ivHTML(Q.iv)}<div class="g3" style="margin-top:12px"><label class="f">CP<input type="number" inputmode="numeric" id="cp" value="${Q.cp}" placeholder="Optional"></label><label class="f">HP<input type="number" inputmode="numeric" id="hp" value="${Q.hp}" placeholder="Optional"></label><label class="f">Type<select id="sh"><option value="0">Regular</option><option value="1">Shadow</option><option value="2">Purified</option></select></label></div><button class="btn pri block" id="ad">Add to my box</button><p id="er" class="sm ctr" role="status" style="margin-top:9px;min-height:21px"></p></div><div id="o"></div>`;
  $('#sh', el).value = Q.sh; let lv = null;
  const upd = () => {
    Q.cp = $('#cp', el).value; Q.hp = $('#hp', el).value; Q.sh = +$('#sh', el).value; const b = $('#ad', el), m = $('#er', el); if (!Q.id) { b.disabled = true; m.textContent = 'Choose a Pokémon to see its ranks.'; $('#o', el).innerHTML = ''; return; }
    lv = Q.cp ? levelsFor(sp(Q.id).baseStats, Q.iv, +Q.cp, +Q.hp || null)[0] : null; b.disabled = !lv; m.className = 'sm ctr ' + (Q.cp && !lv ? 'warn' : 'mut'); m.textContent = !Q.cp ? 'Enter its CP to add it to your box.' : lv ? `Level ${lv}` : 'That CP doesn’t fit these IVs. Check the numbers.';
    const e = { id: Q.id, iv: Q.iv, lv: lv || 1, sh: Q.sh }, us = uses(e, store.settings.maxLv), by = {}; us.forEach(u => (by[u.id] ||= []).push(u));
    $('#o', el).innerHTML = Object.entries(by).map(([id, l]) => `<div class="panel"><div class="row" style="margin-bottom:8px">${orb(id)}<h3 style="margin:0">${esc(name(id))}</h3></div><table class="lg-t"><tr><th>League</th><th>IV rank</th><th>Level, CP</th><th>${lv ? 'To finish' : 'Meta'}</th></tr>${l.map(u => { const c = costTo(e, u); return `<tr><td><b>${u.L.name}</b></td><td class="num"><b class="${u.rank <= 100 ? 'good' : ''}">${n0(u.rank)}</b><small>${u.pct.toFixed(1)}%</small></td><td class="num">${u.level}<small>${n0(u.at)}</small></td><td class="num">${lv ? (u.over ? 'Over cap' : kfmt(c.dust) + '<small>dust</small>') : u.metaRank ? '#' + u.metaRank : '–'}</td></tr>`; }).join('')}</table></div>`).join('');
  };
  picker($('#p', el), { value: Q.id, onpick: id => { Q.id = plain(id); upd(); } }); bindIv(el, Q.iv, upd); $('#cp', el).oninput = $('#hp', el).oninput = $('#sh', el).onchange = upd; upd();
  $('#ad', el).onclick = () => { const e = { u: store.uid(), id: Q.id, iv: [...Q.iv], cp: +Q.cp, hp: +Q.hp || hpAt(sp(Q.id).baseStats, Q.iv, lv), lv, sh: Q.sh, at: today() }; store.box.unshift(e); touch(); toast(`${full(specId(e))} added`); Q.cp = Q.hp = ''; ivUI(el); };
}

/* ---------- import ---------- */
function importUI(el) {
  el.innerHTML = `<div class="panel"><h3>Bring your Poké Genie box over</h3><p style="margin-bottom:12px">Do this once. After that you can keep DexMaster current with scans.</p><label class="btn pri block">Choose Poké Genie CSV<input type="file" id="cs" accept=".csv,text/csv,text/comma-separated-values,text/plain" hidden></label><p id="im" class="sm" role="status" style="margin-top:10px"></p></div><div class="panel"><h3>Restore a DexMaster backup</h3><label class="btn block">Choose backup file<input type="file" id="bk" accept=".json,application/json" hidden></label></div>`;
  $('#cs', el).onchange = async e => { const f = e.target.files[0]; if (!f) return; const m = $('#im', el); m.textContent = 'Reading…'; try { const rows = parseCSV(await f.text()), { out, bad } = fromPokeGenie(rows); if (!out.length) throw new Error('No Pokémon found. Export again from Poké Genie as CSV.'); const mx = detectMaxLevel(rows, out); m.textContent = ''; review(out, bad, mx); } catch (x) { m.className = 'sm bad'; m.textContent = x.message; } e.target.value = ''; };
  $('#bk', el).onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const t = await f.text(), d = JSON.parse(t); if (d.app !== 'DexMaster') throw new Error('This is not a DexMaster backup.'); confirmSheet('Restore this backup?', `It has ${d.box.length} Pokémon and ${d.teams?.length || 0} teams from ${esc(String(d.at).slice(0, 10))}. It replaces everything in the app now.`, 'Restore', () => { store.restore(t); touch(); toast('Backup restored'); location.hash = 'box'; }); } catch (x) { toast(x.message); } e.target.value = ''; };
}
function review(out, bad, mx) {
  const fresh = out.filter(e => !store.box.some(b => sameMon(b, e) && b.cp === e.cp)), upd = fresh.map(e => store.box.find(b => sameMon(b, e))), nNew = upd.filter(x => !x).length, nUp = fresh.length - nNew;
  const s = sheet('Import', `<div class="pad"><div class="kv"><span>In the file</span><span>${n0(out.length)}</span></div>${store.box.length ? `<div class="kv"><span>New to the app</span><span>${n0(nNew)}</span></div><div class="kv"><span>CP changed</span><span>${n0(nUp)}</span></div>` : ''}${bad.length ? `<div class="kv"><span>Skipped, unreadable</span><span>${bad.length}</span></div><p class="sm mut">${esc([...new Set(bad)].slice(0, 8).join(', '))}</p>` : ''}${mx !== 50 ? `<p class="sm" style="margin:12px 0">Your ranks were made with a level ${mx} cap${mx === 51 ? ' (Best Buddy)' : ''}, so DexMaster will use the same. You can change it in Settings.</p>` : ''}<div style="display:grid;gap:10px;margin-top:16px"><button class="btn pri" id="mg" ${fresh.length ? '' : 'disabled'}>${store.box.length ? `Add ${n0(nNew)} and update ${n0(nUp)}` : `Import ${n0(out.length)} Pokémon`}</button>${store.box.length ? '<button class="btn danger" id="rp">Replace my whole box with this file</button>' : ''}</div></div>`);
  const fin = t => { store.settings.maxLv = mx; store.save('settings'); touch(); s.close(); toast(t); location.hash = 'box'; };
  $('#mg', s.el).onclick = () => { const add = []; fresh.forEach((e, i) => { if (upd[i]) Object.assign(upd[i], { cp: e.cp, hp: e.hp, lv: e.lv }); else add.push({ u: store.uid() + i.toString(36), ...e, at: today() }); }); store.box = [...add, ...store.box]; fin(`${n0(add.length)} imported`); };
  const rp = $('#rp', s.el); if (rp) rp.onclick = () => confirmSheet('Replace your box?', `The ${n0(store.box.length)} Pokémon in the app now will be removed.`, 'Replace', () => { store.box = out.map((e, i) => ({ u: store.uid() + i.toString(36), ...e, at: today() })); fin('Box replaced'); });
}
