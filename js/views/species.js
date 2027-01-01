import { DB, sp, full, name, plain, dexOf } from '../db.js';
import { $, $$, esc, nm, sheet, orb, types, moveRow, mvs, TC, ty, n0, copy, hero, orbOf } from '../ui.js';
import { topIvs, LEAGUES, eff, TYPES, cpAt } from '../calc.js';
import { store } from '../store.js';
import { line, specId } from '../boxlogic.js';
import { sim } from '../sim.js';

export function weakness(ts) {
  const g = {}; for (const t of TYPES) { const m = eff(t, ts); if (m !== 1) (g[m.toFixed(2)] ||= []).push(t); }
  return Object.entries(g).sort((a, b) => b[0] - a[0]);
}
export function openSpecies(id, F) {
  const p = sp(id); if (!p) return; const r = F?.byId.get(id), base = plain(id), sib = /_shadow$/.test(id) ? base : DB.sp.has(id + '_shadow') ? id + '_shadow' : null;
  const mine = store.box.filter(e => (e.sh === 1) === /_shadow$/.test(id) && line(e.id).some(x => x.id === (p.mega ? base.replace(/_(mega|primal).*/, '') : base)));
  const list = l => l.map(([o, v]) => `<button class="sp" data-o="${o}">${orb(o)}<span class="t"><b>${nm(o)}</b></span><span class="v ${v > 500 ? 'good' : 'bad'}">${v}</span></button>`).join('');
  const ivL = p.mega ? LEAGUES.filter(l => l.cp >= 1500) : LEAGUES;
  const s = sheet(nm(id), `<div id="hr">${hero(id)}</div><div class="pad row wrap" style="margin-bottom:14px">${types(id)}<span class="mut sm">#${p.dex}${p.released ? '' : ' · not released yet'}</span></div>
  ${r ? `<div class="big3"><div><b>${r.r}</b>rank</div><div><b>${Math.round(r.v)}</b>score</div><div><b>${r.s[0]}</b>lead</div><div><b>${r.s[2]}</b>swap</div></div><div class="panel"><h3>Best moves</h3><div class="moves" id="mv">${r.mv.map(m => moveRow(id, m)).join('')}</div><p class="sm mut" style="margin-top:10px">${esc(F.info.name)}</p>${r.note ? `<hr><p class="sm">${esc(r.note)}</p><p class="sm mut">PvPoke’s note</p>` : ''}</div>
  ${r.w?.length ? `<div class="sec"><h2>Beats</h2><span>500 is a tie</span></div><div class="rows">${list(r.w)}</div>` : ''}${r.l?.length ? `<div class="sec"><h2>Loses to</h2></div><div class="rows">${list(r.l)}</div>` : ''}` : F ? `<p class="note">Not ranked in ${esc(F.info.name)}.</p>` : ''}
  <div class="pad" style="display:grid;gap:10px;margin-bottom:14px">${r ? '<button class="btn pri" id="bt">Build teams around it</button>' : ''}${sib ? `<button class="btn" id="sb">See the ${/_shadow$/.test(id) ? 'regular' : 'Shadow'} version</button>` : ''}<button class="btn" id="sy">See it shiny</button><button class="btn" id="aq">Ask about it</button></div>
  ${mine.length ? `<div class="sec"><h2>In your box</h2></div><div class="rows">${mine.slice(0, 12).map(e => `<button class="sp" data-e="${e.u}">${orbOf(e)}<span class="t"><b>${nm(specId(e))}</b><small>CP ${e.cp} · ${e.iv.join('/')}</small></span></button>`).join('')}</div>` : ''}
  <div class="panel"><h3>Best IVs to hunt for</h3><table class="lg-t"><tr><th>League</th><th>Atk/Def/HP</th><th>Level</th><th>CP</th></tr>${ivL.map(l => { const t = topIvs(p.baseStats, l.cp, 1, store.settings.maxLv)[0]; return `<tr><td>${l.name}</td><td class="num">${t.iv.join('/')}</td><td class="num">${t.level}</td><td class="num">${n0(t.cp)}</td></tr>`; }).join('')}</table></div>
  <div class="panel"><h3>Takes damage from</h3>${weakness(p.types).map(([m, t]) => `<div class="kv"><span>${(+m).toFixed(2)}×</span><span style="display:flex;flex-wrap:wrap;gap:5px;justify-content:flex-end">${t.map(ty).join('')}</span></div>`).join('')}</div>
  <div class="panel"><h3>Every move</h3><div class="moves">${[...p.fastMoves, ...p.chargedMoves, ...(p.extraChargedMoves || [])].map(m => { const x = DB.mv.get(m); return moveRow(id, m, x ? (x.energyGain ? `${x.power} dmg, +${x.energyGain} energy, ${x.turns} turn${x.turns > 1 ? 's' : ''}` : `${x.power} dmg, ${x.energy} energy`) : ''); }).join('')}</div></div>`, s => {
    $$('[data-o]', s.el).forEach(b => b.onclick = () => openSpecies(b.dataset.o, F)); const sb = $('#sb', s.el); if (sb) sb.onclick = () => { s.close(); openSpecies(sib, F); };
    $('#aq', s.el).onclick = () => import('./ask.js').then(a => a.about(id));
    let on = false; $('#sy', s.el).onclick = e => { on = !on; $('#hr', s.el).innerHTML = hero(id, { sh: /_shadow$/.test(id) ? 1 : 0, sy: on ? 1 : 0 }); e.target.textContent = on ? 'See the normal colors' : 'See it shiny'; };
    const bt = $('#bt', s.el); if (bt) bt.onclick = () => import('./battle.js').then(b => b.around(id, F));
    $$('[data-e]', s.el).forEach(b => b.onclick = () => import('./box.js').then(m => m.openEntry(store.box.find(e => e.u === b.dataset.e))));
    if (r) sim('counts', id, r.mv, F.info.cp).then(c => { const el = $('#mv', s.el); if (c && el) el.innerHTML = r.mv.map((m, i) => { const x = i && c.find(y => y.id === m); return moveRow(id, m, x ? `${x.counts.slice(0, 3).join('-')} fast moves` : ''); }).join(''); }).catch(() => { });
  });
}
