// What to do with the Pokémon of the last recording: let go, trade, your call, or keep and tag. Made for new catches, where
// “no tag” means “new”, and it works for any scan.
import { $, $$, esc, n0, copy, toast, confirmSheet, orbOf, nm } from '../ui.js';
import { store } from '../store.js';
import { name } from '../db.js';
import { specId, safeBatches } from '../boxlogic.js';
import { guardStr } from '../guide.js';
import { letGo } from '../storage.js';
import { shinyOf } from '../keep.js';
import { isMax } from '../max.js';
import { evalSoon, openEntry, touch } from './box.js';
import { keepTag } from './setup.js';

export const untagged = () => store.settings.untagged || '!#';
/* In two or three words, why this one stays. */
export function role(e, r) {
  if (r.v === 'ready' || r.v === 'build') return `${r.v === 'ready' ? 'Ready' : 'Build it'} for ${r.job ? r.job.where + (r.lead && r.lead.id !== e.id ? ` as ${name(r.lead.id)}` : '') : r.raid ? `${r.raid} raids` : 'raids'}`;
  return r.raid ? `One of your best for ${r.raid} raids` : isMax(e) ? 'For Max Battles' : shinyOf(e) ? 'Shiny' : e.co ? 'In costume' : e.bg ? 'With a background' : e.lk ? 'Lucky' : e.bb ? 'Best Buddy' : e.sh === 1 ? 'Shadow' : e.iv.every(v => v === 15) ? 'Perfect IVs' : r.why || 'Stays';
}
/* us: the entries the recording showed. */
export function groups(us, box, ev) {
  const s = new Set(us), l = box.filter(e => s.has(e.u) && ev.res.get(e.u)), R = e => ev.res.get(e.u), g = { go: [], trade: [], call: [], stay: [] }; for (const e of l) { const r = R(e); g[r.v === 'move' ? 'go' : r.swap ? 'trade' : r.v === 'look' ? 'call' : 'stay'].push(e); }
  const rank = e => ({ ready: 0, build: 1 }[R(e).v] ?? (R(e).raid ? 2 : 3)); g.stay.sort((a, b) => rank(a) - rank(b) || (R(b).lead?.meta || 0) - (R(a).lead?.meta || 0)); return g;
}
const mons = l => `<div class="scroll mons" style="padding:0 0 12px;margin:0">${l.slice(0, 40).map(e => `<button data-e="${e.u}">${orbOf(e)}<span>${esc(name(e.id))}</span><small>CP ${e.cp}</small></button>`).join('')}</div>`, line = (s, n) => `<div class="row cpr"><div class="code grow">${esc(s)}</div><button class="btn small" data-c="${esc(s)}">Copy${n ? ` ${n}` : ''}</button></div>`;
export async function sorted(el, us, again) {
  if (!us.length) { el.innerHTML = ''; return; } el.innerHTML = '<div class="sec"><h2>Sorted for you</h2></div><p class="note" role="status">Comparing them with everyone you have…</p>'; const ev = await evalSoon(); if (!el.isConnected) return;
  const g = groups(us, store.box, ev), R = e => ev.res.get(e.u), n = g.go.length + g.trade.length + g.call.length + g.stay.length, B = safeBatches(g.go, store.box), x = guardStr(store.settings), T = store.settings.tags, pick = store.settings.newTag || T.find(t => /later|sort|kept|checked/i.test(t.n))?.n || T[0]?.n || 'Checked', rest = n - g.go.length, row = (e, t) => `<button class="sp" data-e="${e.u}">${orbOf(e)}<span class="t"><b>${nm(specId(e))}</b><small class="num">CP ${n0(e.cp)} · ${e.iv.join('/')}<br>${esc(t)}</small></span></button>`; if (!n) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="sec"><h2>Sorted for you</h2><span>${n0(n)}</span></div>
  ${g.go.length ? `<div class="panel"><h3>${n0(g.go.length)} can go</h3><p class="sm mut" style="margin:-4px 0 10px">A copy you’re keeping is at least as good at everything. Tap one to see which.</p>${mons(g.go)}${B.batches.map(b => line(b.s + x, b.n)).join('')}<p class="sm mut" style="margin:4px 0 10px">If the game finds more than the number, stop.${B.twins.length ? ` ${n0(B.twins.length)} left out: one you’re keeping has the same species, CP and HP.` : ''}</p><button class="btn block" id="gg" ${B.batches.length ? '' : 'disabled'}>I transferred these ${n0(g.go.length - B.twins.length)}</button></div>` : ''}
  ${g.call.length || g.trade.length ? `<div class="sec"><h2>Your call</h2><span>${n0(g.call.length + g.trade.length)}</span></div><div class="rows">${[...g.trade, ...g.call].slice(0, 30).map(e => row(e, R(e).swap ? 'Spare, but better traded than transferred' : R(e).why)).join('')}</div>` : ''}
  ${g.stay.length ? `<div class="sec"><h2>Keep</h2><span>${n0(g.stay.length)}</span></div><div class="rows">${g.stay.slice(0, 12).map(e => row(e, role(e, R(e)))).join('')}</div>${g.stay.length > 12 ? `<p class="pad sm mut" style="margin:8px 0 0">And ${n0(g.stay.length - 12)} more that stay.</p>` : ''}` : ''}
  ${rest ? `<div class="panel" style="margin-top:12px"><h3>Then tag who’s left</h3><p style="margin-bottom:12px">Once the ones above are gone, everyone this search still finds stays. Select them all in the game and tag them, so the next time only new catches show up. It should find ${n0(rest)}. If it finds more, some weren’t in this recording: scan those first.</p>${line(untagged())}<label class="f">Your tag for them<select id="nt">${[...new Set([pick, ...T.map(t => t.n)])].map(t => `<option ${t === pick ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label><button class="btn block" id="tg">I tagged these ${n0(rest)}</button></div>` : ''}`;
  $$('[data-c]', el).forEach(b => b.onclick = () => copy(b.dataset.c, 'Copied. Paste it into the game’s search bar.')); $$('[data-e]', el).forEach(b => b.onclick = () => openEntry(store.box.find(e => e.u === b.dataset.e)));
  const on = (q, f) => { const b = $(q, el); if (b) b.onclick = f; }; on('#gg', () => { const go = g.go.filter(e => !B.twins.includes(e)); confirmSheet(`Take ${n0(go.length)} out of the app?`, 'Do this after you’ve transferred them in the game.', 'They’re gone', () => { letGo(go.map(e => e.u)); toast(`${n0(go.length)} taken out`); again(); }); });
  const nt = $('#nt', el); if (nt) nt.onchange = () => { store.settings.newTag = nt.value; store.save('settings'); };
  on('#tg', () => { const t = nt.value; if (!T.some(x => x.n.toLowerCase() === t.toLowerCase())) { T.push({ n: t, keep: keepTag(t) ? 1 : 0 }); store.save('settings'); } const s = new Set([...g.trade, ...g.call, ...g.stay].map(e => e.u)); for (const e of store.box) if (s.has(e.u)) e.tg = [...new Set([...(e.tg || []), t])]; touch(); toast(`${n0(s.size)} marked ${t}`); again(); });
}
