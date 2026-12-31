import { DB, sp, full, name, plain } from '../db.js';
import { $, $$, esc, nm, orb, sheet, toast, picker, n0, kfmt, confirmSheet } from '../ui.js';
import { store, today } from '../store.js';
import { levelsFor, cpAt, hpAt, ivsFor, nickname, LEAGUES } from '../calc.js';
import { parseCSV, fromPokeGenie, uses, costTo, sameMon, line, detectMaxLevel, specId } from '../boxlogic.js';
import { touch } from './box.js';
import * as scan from '../scan.js';

let mode = 'scan', found = [], busy = null, root;
export default {
  async show(el) {
    root = el; document.documentElement.dataset.lg = 'C'; if (!store.box.length && !found.length) mode = 'import';
    el.innerHTML = `<header class="field slim"><h1>Add Pokémon</h1><p class="sub">Scans are read on your phone. Nothing is uploaded.</p></header><div class="seg" role="tablist" style="margin-top:12px">${[['scan', 'Scan'], ['iv', 'IV check'], ['import', 'Import']].map(([k, l]) => `<button role="tab" data-m="${k}" aria-selected="${k === mode}">${l}</button>`).join('')}</div><div id="a"></div>`;
    $$('[data-m]', el).forEach(b => b.onclick = () => { mode = b.dataset.m; $$('[data-m]', el).forEach(x => x.setAttribute('aria-selected', x === b)); body(); }); body();
  }
};
const body = () => ({ scan: scanUI, iv: ivUI, import: importUI })[mode]($('#a', root));

/* ---------- scanner ---------- */
function scanUI(el) {
  el.innerHTML = `<div class="panel"><h3>Scan from the game</h3><p style="margin-bottom:12px">Open a Pokémon, tap Appraise, and wait for the three bars.</p><div style="display:grid;gap:10px"><label class="btn pri block">Choose screenshots<input type="file" id="im" accept="image/*" multiple hidden></label><label class="btn block">Choose a screen recording<input type="file" id="vi" accept="video/*" hidden></label></div><details style="margin-top:8px"><summary>Add your whole box fast</summary><ol class="sm" style="margin:0;padding-left:20px;display:grid;gap:7px"><li>Start a screen recording from Control Center.</li><li>In Pokémon GO, open your first Pokémon and appraise it until the bars show.</li><li>Swipe left to the next one. Appraise stays open. Pause for about a second on each.</li><li>Stop recording and pick the video here. Keep this screen open while it reads.</li></ol></details></div><div id="pr"></div><div id="fo"></div>`;
  $('#im', el).onchange = e => images([...e.target.files]); $('#vi', el).onchange = e => e.target.files[0] && video(e.target.files[0]); scan.warm(); showFound(); if (busy) prog();
}
const prog = () => { const p = $('#pr', root); if (!p) return; p.innerHTML = busy ? `<div class="panel" role="status"><div class="row" style="margin-bottom:10px"><b class="grow">${esc(busy.text)}</b><button class="btn small" id="stop">Stop</button></div><div class="prog"><i style="width:${Math.round(busy.p * 100)}%"></i></div></div>` : ''; const s = $('#stop', p); if (s) s.onclick = () => { busy.stop = true; }; };
async function images(fs) {
  if (busy || !fs.length) return; busy = { p: 0, text: '' }; const b = busy;
  try { for (let i = 0; i < fs.length && !b.stop; i++) { b.p = i / fs.length; b.text = `Reading ${i + 1} of ${fs.length}`; prog(); try { put(await scan.readFile(fs[i])); } catch (e) { put({ iv: null, cand: [], err: e.message || 'Could not open this image.' }); } } } finally { busy = null; prog(); showFound(); }
}
async function video(f) {
  if (busy) return; busy = { p: 0, text: 'Opening the recording…' }; const b = busy; prog();
  try { const n = await scan.readVideo(f, { stopped: () => b.stop, onprogress: (p, c) => { b.p = p; b.text = `${Math.round(p * 100)}% read, ${c} found`; prog(); }, onfound: (r, id) => put(r, id) }); if (!n) toast('No appraisal bars found in that recording'); } catch (e) { toast(e.message || 'That recording could not be read'); } finally { busy = null; prog(); showFound(); }
}
function put(r, id) {
  const c = r.cand?.[0], f = { ...r, k: id || Symbol(), id: c && (c.exact || c.name > .6) ? c.id : null, sh: 0, on: !!r.exact };
  const i = id ? found.findIndex(x => x.k === id) : -1; if (i >= 0) { if (r.exact || !found[i].exact) found[i] = { ...f, sh: found[i].sh }; } else { if (r.exact && found.some(x => x.exact && x.id === f.id && x.cp === f.cp && x.hp === f.hp && x.iv.join() === f.iv.join())) return; found.unshift(f); }
  match(f); showFound();
}
/* Same species and IVs, or an earlier stage with the same IVs: this is a Pokémon you already have, grown. */
function match(f) { f.up = f.id && f.iv ? store.box.find(e => e.iv.join() === f.iv.join() && (e.sh === 1) === (f.sh === 1) && (e.id === f.id ? f.cp >= e.cp : e.lv > 1 && line(e.id).some(x => x.id === f.id)))?.u || null : null; }
const valid = f => f.id && f.iv && f.cp && levelsFor(sp(f.id).baseStats, f.iv, f.cp, f.hp).length > 0;
function showFound() {
  const el = $('#fo', root); if (!el) return; if (!found.length) { el.innerHTML = ''; return; } const n = found.filter(f => f.on && valid(f)).length;
  el.innerHTML = `<div class="sec"><h2>Found ${found.length}</h2><span>${found.filter(f => !valid(f)).length} need a look</span></div><p class="pad sm mut" style="margin-bottom:10px">“Checked” means the name, CP, HP and bars all agree with the game’s CP formula. Shadow can’t be read from a screenshot, so set it yourself.</p><div class="rows">${found.slice(0, 200).map((f, i) => { const v = valid(f); return `<div class="scan-c">${f.thumb ? `<img src="${f.thumb}" alt="Screenshot">` : '<span></span>'}<div><div class="row" style="align-items:start"><div class="grow"><b>${f.id ? nm(f.id) : f.err ? 'Couldn’t open' : 'Not sure which Pokémon'}</b><div class="sm mut num">CP ${f.cp ?? '?'} · HP ${f.hp ?? '?'} · ${f.iv ? f.iv.join('/') : 'no bars found'}</div></div><input type="checkbox" class="ck" data-on="${i}" ${f.on && v ? 'checked' : ''} ${v ? '' : 'disabled'} aria-label="Add this one"></div><div style="margin:7px 0"><span class="tag ${v ? (f.exact ? 'g' : 'y') : 'r'}">${v ? (f.exact ? 'Checked' : 'Confirm the Pokémon') : 'Needs a fix'}</span>${f.up ? ' <span class="tag b">Updates one you have</span>' : ''}</div>${v ? `<p class="sm mut" style="margin-bottom:7px">${esc(headline(f))}</p>` : ''}<div class="row"><button class="btn small" data-fix="${i}">${v ? 'Edit' : 'Fix'}</button><button class="btn small" data-sh="${i}" aria-pressed="${f.sh === 1}">${f.sh === 1 ? 'Shadow ✓' : 'Shadow?'}</button><button class="btn small" data-x="${i}" aria-label="Discard">Discard</button></div></div></div>`; }).join('')}</div><div class="pad" style="position:sticky;bottom:calc(var(--nav) + var(--sab) + 10px);z-index:6"><button class="btn pri block" id="ad" ${n ? '' : 'disabled'} style="box-shadow:0 8px 24px #0007">Add ${n} to my box</button></div>`;
  $$('[data-on]', el).forEach(c => c.onchange = () => { found[c.dataset.on].on = c.checked; showFound(); }); $$('[data-x]', el).forEach(b => b.onclick = () => { found.splice(+b.dataset.x, 1); showFound(); });
  $$('[data-sh]', el).forEach(b => b.onclick = () => { const f = found[+b.dataset.sh]; f.sh = f.sh === 1 ? 0 : 1; match(f); showFound(); });
  $$('[data-fix]', el).forEach(b => b.onclick = () => { const f = found[+b.dataset.fix]; editSheet(f, () => { f.exact = valid(f); f.on = true; match(f); showFound(); }, true); });
  $('#ad', el).onclick = () => { let a = 0, u = 0; found = found.filter(f => { if (!f.on || !valid(f)) return true; const d = { id: f.id, cp: f.cp, hp: f.hp, iv: f.iv, lv: levelsFor(sp(f.id).baseStats, f.iv, f.cp, f.hp)[0], sh: f.sh }, e = f.up && store.box.find(x => x.u === f.up); if (e) { Object.assign(e, d); u++; } else { store.box.unshift({ u: store.uid(), ...d, at: today() }); a++; } return false; }); touch(); showFound(); toast([a && `${a} added`, u && `${u} updated`].filter(Boolean).join(', ')); };
}
function headline(f) { const u = uses({ ...f, lv: levelsFor(sp(f.id).baseStats, f.iv, f.cp, f.hp)[0] || 1 }, store.settings.maxLv).filter(x => !x.over && x.meta >= 70).sort((a, b) => (b.meta + b.pct * 1.5) - (a.meta + a.pct * 1.5))[0]; return u ? `Best as ${name(u.id)} in ${u.L.name} League: IV rank ${n0(u.rank)}, #${u.metaRank} in the meta` : 'No strong league use'; }

/* ---------- edit form, shared by scans and the box ---------- */
export function editSheet(e, done, isScan) {
  const v = { id: e.id, sh: e.sh || 0, iv: e.iv ? [...e.iv] : [0, 15, 15], cp: e.cp || '', hp: e.hp || '', cd: e.cd || '', lk: e.lk || 0 };
  sheet(isScan ? 'Fix this scan' : 'Edit', `<div class="pad"><label class="f">Pokémon<div id="p"></div></label>${isScan && e.cand?.length ? `<div class="scroll" style="padding:0 0 12px">${e.cand.slice(0, 5).map(c => `<button class="chip" data-c="${c.id}">${esc(name(c.id))}</button>`).join('')}</div>` : ''}<div class="g2"><label class="f">CP<input type="number" inputmode="numeric" id="cp" value="${v.cp}"></label><label class="f">HP<input type="number" inputmode="numeric" id="hp" value="${v.hp}"></label></div>${isScan && e.alts?.length ? `<div class="scroll" style="padding:0 0 12px">${e.alts.slice(0, 8).map(c => `<button class="chip num" data-a="${c}">CP ${c}</button>`).join('')}</div>` : ''}${ivHTML(v.iv)}<label class="f" style="margin-top:12px">Type<select id="sh"><option value="0">Regular</option><option value="1">Shadow</option><option value="2">Purified</option></select></label>${isScan ? '' : `<label class="f">Caught on<input type="date" id="cd" value="${v.cd}"></label><button class="sw"><input type="checkbox" id="lk" ${v.lk ? 'checked' : ''} aria-label="Lucky"> Lucky</button>`}<p id="er" class="sm" role="status" style="min-height:42px;margin:8px 0"></p><button class="btn pri block" id="ok">Save</button></div>`, s => {
    const P = picker($('#p', s.el), { value: v.id, onpick: id => { v.id = plain(id); chk(); } }); $('#sh', s.el).value = v.sh; const ok = $('#ok', s.el);
    const chk = () => { v.cp = +$('#cp', s.el).value; v.hp = +$('#hp', s.el).value; const l = v.id && v.cp ? levelsFor(sp(v.id).baseStats, v.iv, v.cp, v.hp || null) : [], m = $('#er', s.el); ok.disabled = !l.length; m.className = 'sm ' + (l.length ? 'good' : 'warn'); m.textContent = l.length ? `Checks out: level ${l[0]}.` : !v.id ? 'Choose the Pokémon.' : 'These numbers can’t go together. Check the CP, HP and bars.'; v.lv = l[0]; };
    bindIv(s.el, v.iv, chk); $('#cp', s.el).oninput = $('#hp', s.el).oninput = chk; $$('[data-c]', s.el).forEach(b => b.onclick = () => { v.id = b.dataset.c; P.set(v.id); chk(); }); $$('[data-a]', s.el).forEach(b => b.onclick = () => { $('#cp', s.el).value = b.dataset.a; chk(); }); chk();
    ok.onclick = () => { Object.assign(e, { id: v.id, iv: v.iv, cp: v.cp, hp: v.hp || hpAt(sp(v.id).baseStats, v.iv, v.lv), sh: +$('#sh', s.el).value }); if (!isScan) { e.lv = v.lv; e.cd = $('#cd', s.el).value || undefined; e.lk = $('#lk', s.el).checked ? 1 : 0; } s.close(); done(); };
    const lk = $('#lk', s.el); if (lk) lk.closest('.sw').onclick = x => { if (x.target !== lk) lk.checked = !lk.checked; };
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
