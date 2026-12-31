// Power-up tester: pick a level or an evolution and see the CP, HP, cost, and where the Candy comes from. Changes nothing.
import { DB, sp, name, full } from '../db.js';
import { $, $$, esc, n0, kfmt } from '../ui.js';
import { store } from '../store.js';
import { line, evoCost } from '../boxlogic.js';
import { cpAt, hpAt, powerCost, ivRank } from '../calc.js';
import { cover, coverText, rareOf } from '../candy.js';

const CAPS = [['Great', 1500], ['Ultra', 2500]];
export function tester(el, e, start) {
  const forms = line(e.id).flatMap(l => [{ id: l.id, path: l.path }, ...(e.sh === 1 ? [] : (DB.megas.get(l.id) || []).filter(m => sp(m).released).map(m => ({ id: m, path: l.path, mega: true })))]), max = e.bb || store.settings.maxLv > 50 ? 51 : 50; let f = forms.find(x => x.id === start?.id) || forms[0], lv = Math.max(e.lv, Math.min(50, start?.level || e.lv));
  const kind = e.sh === 1 ? 'shadow' : e.sh === 2 ? 'purified' : 'normal';
  el.innerHTML = `${forms.length > 1 ? `<div class="picks" style="margin-bottom:14px">${forms.map((x, i) => `<button class="chip" data-f="${i}">${esc(name(x.id))}</button>`).join('')}</div>` : ''}<label class="iv lvl"><input type="range" id="tl" min="${e.lv}" max="${Math.max(max, e.lv)}" step=".5" aria-label="Level"><output></output></label><div class="picks" id="tc" style="margin:12px 0"></div><div id="to"></div>`;
  const R = $('#tl', el), draw = () => {
    const b = sp(f.id).baseStats, cp = cpAt(b, e.iv, lv), c = powerCost(e.lv, Math.min(50, lv), kind, !!e.lk), ev = evoCost(e.id, f.path), cost = { ...c, candy: c.candy + ev.candy }, v = cover(e.id, cost, rareOf(store.settings)), D = store.settings.dust, top = Math.max(+R.max - e.lv, .5);
    R.value = lv; R.style.setProperty('--p', (lv - e.lv) / top * 100 + '%'); R.nextElementSibling.textContent = lv; $$('[data-f]', el).forEach((x, i) => x.setAttribute('aria-pressed', forms[i] === f));
    const stops = [...CAPS.map(([n, cap]) => { const r = ivRank(b, e.iv, cap, max); return r.level >= e.lv && cpAt(b, e.iv, max) > cap ? [n, r.level] : null; }), ...[30, 40, 50].map(l => [`Level ${l}`, l])].filter(x => x && x[1] >= e.lv); $('#tc', el).innerHTML = stops.map(([n, l]) => `<button class="chip" data-l="${l}" aria-pressed="${l === lv}">${n}</button>`).join(''); $$('[data-l]', el).forEach(x => x.onclick = () => { lv = +x.dataset.l; draw(); });
    const row = (k, a, s = '') => `<div class="kv"><span>${k}</span><span>${a}${s ? `<br><small class="mut">${s}</small>` : ''}</span></div>`, fit = CAPS.find(([, cap]) => cp <= cap), tip = coverText(v);
    $('#to', el).innerHTML = `<div class="big3" style="margin:0 0 6px;grid-template-columns:repeat(3,1fr)"><div><b>${n0(cp)}</b>CP</div><div><b>${hpAt(b, e.iv, lv)}</b>HP</div><div><b>${fit ? fit[0] : 'Master'}</b>${fit ? `${n0(fit[1] - cp)} CP to spare` : 'no CP cap'}</div></div>
    ${row('Stardust', n0(cost.dust), D != null && cost.dust ? (cost.dust <= D ? `${kfmt(D - cost.dust)} left after` : `<span class="bad">${kfmt(cost.dust - D)} short</span>`) : '')}${row('Candy', n0(cost.candy), [ev.candy && `${ev.candy} of it to evolve`, v && `you have ${n0(v.have.c)}`].filter(Boolean).join(', '))}${cost.xl ? row('XL Candy', n0(cost.xl), v && v.seenX ? `you have ${n0(v.have.x)}` : '') : ''}
    ${tip ? `<p class="sm ${v.ok ? 'good' : 'warn'}" style="margin-top:9px">${tip}</p>` : ''}${ev.notes.length ? `<p class="sm mut" style="margin-top:9px">To evolve: ${esc(ev.notes.join(', '))}.</p>` : ''}${lv > 50 ? '<p class="sm mut" style="margin-top:9px">Level 51 only counts while it’s your Best Buddy and set as your buddy.</p>' : ''}${f.mega ? '<p class="sm mut" style="margin-top:9px">CP while Mega Evolved. Mega Energy isn’t included.</p>' : ''}`;
  };
  R.oninput = () => { lv = +R.value; draw(); }; $$('[data-f]', el).forEach((x, i) => x.onclick = () => { f = forms[i]; draw(); }); draw();
}
