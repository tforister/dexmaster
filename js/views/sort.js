// What to do with the Pokémon of the last recording: let go, trade, your call, or keep and tag. Made for new catches, where
// “no tag” means “new”, and it works for any scan.
import { $, $$, esc, n0, copy, toast, confirmSheet, sheet, orbOf, nm } from '../ui.js';
import { store } from '../store.js';
import { name } from '../db.js';
import { specId, safeBatches, mayGo } from '../boxlogic.js';
import { guardStr } from '../guide.js';
import { letGo, listNow, compareNow, setTag, exactly } from '../storage.js';
import { upgrades, pile, askFor, kindOf } from '../audit.js';
import { pc } from '../assess.js';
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

/* ---------- the sorting tag ---------- */
/* Everyone tagged “Sort later”: who beats what's already there, who's spare, and who still needs an appraisal. This is the one tag to look after from day to day. */
export async function sortPile() {
  const s = sheet('Sort later', '<div id="sp"><p class="note" role="status">Comparing them with everyone you have…</p></div>'), T = store.settings.tags, tag = T.find(mayGo)?.n || 'Sort later';
  const draw = async () => {
    const ev = await evalSoon(), el = $('#sp', s.el); if (!el?.isConnected) return; const P = pile(store.box, T), c = compareNow(), lows = T.filter(mayGo).map(t => t.n.toLowerCase()), rest = (listNow()?.t ? c.fresh : []).filter(o => o.id && o.cp && (o.tg || []).some(t => lows.includes(t.toLowerCase()))), U = upgrades(P, ev, store.settings), R = e => ev.res.get(e.u), up = P.filter(e => U.has(e.u)).sort((a, b) => ['better', 'first', 'raid'].indexOf(U.get(a.u).kind) - ['better', 'first', 'raid'].indexOf(U.get(b.u).kind) || (U.get(b.u).v || 0) - (U.get(a.u).v || 0)), go = P.filter(e => !U.has(e.u) && R(e).v === 'move'), mid = P.filter(e => !U.has(e.u) && R(e).v !== 'move'), a = askFor(tag, T), bt = T.find(t => kindOf(t.n) === 'battle')?.n, B = safeBatches(go, store.box);
    const why = e => { const u = U.get(e.u); if (u.kind === 'raid') return `One of your six best ${u.type[0].toUpperCase() + u.type.slice(1)} attackers for raids`; const as = u.u.path.length || u.u.mega ? ` as ${name(u.u.sid)}` : ''; return u.by ? `${u.u.where}${as}: <strong>${pc(+u.pc)}</strong>, yours has ${pc(+u.was)} (CP ${n0(u.by.e.cp)} ${esc(name(u.by.e.id))})` : `Your first for ${u.u.where}${as}: <strong>${pc(+u.pc)}</strong>`; };
    const row = (e, t, k = '') => `<button class="sp" data-e="${e.u}">${orbOf(e)}<span class="t"><b>${nm(specId(e))}</b><small class="num">CP ${n0(e.cp)} · ${e.iv.join('/')}<br>${t}</small></span>${k}</button>`, K = { better: '<span class="tag g">Upgrade</span>', first: '<span class="tag b">New</span>', raid: '<span class="tag b">Raids</span>' };
    const mv = up.length ? exactly(up, store.box, c, a ? '&' + a : '') : null;
    el.innerHTML = `<div class="panel"><b style="font-size:22px">${up.length ? `${n0(up.length)} worth keeping` : P.length ? 'No upgrades in here' : 'Nobody to sort yet'}</b><p class="sm mut" style="margin:6px 0 ${rest.length || !P.length ? 12 : 0}px">${n0(P.length)} tagged ${esc(tag)} ${P.length === 1 ? 'is' : 'are'} appraised${rest.length ? `, ${n0(rest.length)} ${rest.length > 1 ? 'aren’t' : 'isn’t'} yet` : ''}.${up.length ? ' The percentages are the same as in your names.' : ''}</p>${rest.length || !P.length ? `<p style="margin-bottom:10px">Paste this into the game, open the first one’s appraisal and record all of them. “Scan giant” does up to 100.</p>${line(a || '#' + tag, rest.length || '')}<a class="btn pri block" href="#add-scan">Add the recording</a>` : ''}</div>
    ${up.length ? `<div class="sec"><h2>Better than what you have</h2><span>${n0(up.length)}</span></div><div class="rows">${up.map(e => row(e, why(e), K[U.get(e.u).kind])).join('')}</div><div class="panel" style="margin-top:12px"><h3>Then change their tags</h3><p style="margin-bottom:12px">In the game: ${bt ? `give them ${esc(bt)}, and ` : ''}take ${esc(tag)} off. The ones they replace stay until these are powered up.</p>${mv?.s ? line(mv.s, mv.n) : ''}<button class="btn block" id="um">I changed these ${n0(up.length)}</button></div>` : ''}
    ${go.length ? `<div class="sec"><h2>Can go</h2><span>${n0(go.length)}</span></div><div class="panel"><p class="sm mut" style="margin:0 0 10px">A copy you’re keeping is at least as good at everything. Tap one to see which.</p>${mons(go)}${B.batches.map(b => line(b.s + guardStr(store.settings), b.n)).join('')}<button class="btn block" id="ug" ${B.batches.length ? '' : 'disabled'}>I transferred these ${n0(go.length - B.twins.length)}</button></div>` : ''}
    ${mid.length ? `<div class="sec"><h2>Your call</h2><span>${n0(mid.length)}</span></div><p class="pad sm mut" style="margin-bottom:8px">Nothing beats or replaces them clearly, or they’re special for another reason.</p><div class="rows">${mid.map(e => row(e, esc(R(e).v === 'look' ? R(e).why : role(e, R(e))))).join('')}</div>` : ''}`;
    $$('[data-c]', el).forEach(b => b.onclick = () => copy(b.dataset.c, 'Copied. Paste it into the game’s search bar.')); $$('[data-e]', el).forEach(b => b.onclick = () => openEntry(store.box.find(e => e.u === b.dataset.e))); const on = (q, f) => { const b = $(q, el); if (b) b.onclick = f; };
    on('#um', () => { for (const e of up) for (const t of (e.tg || []).filter(t => lows.includes(t.toLowerCase()))) setTag([e], t, false); const fight = up.filter(e => U.get(e.u).kind !== 'raid'); if (bt && fight.length) setTag(fight, bt, true); touch(); toast(`${n0(up.length)} updated`); draw(); });
    on('#ug', () => { const l = go.filter(e => !B.twins.includes(e)); confirmSheet(`Take ${n0(l.length)} out of the app?`, 'Do this after you’ve transferred them in the game.', 'They’re gone', () => { letGo(l.map(e => e.u)); toast(`${n0(l.length)} taken out`); draw(); }); });
  }; await draw();
}
