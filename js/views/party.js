// Raid teams: the best six from your own box for a boss, what to fix before the raid, and the search that finds them in the game.
import { DB, load, sp, full, name, mvName, isElite } from '../db.js';
import { $, $$, esc, nm, orb, ty, sheet, toast, copy, n0, kfmt, colors, art, confirmSheet, picker } from '../ui.js';
import { store } from '../store.js';
import { specId, oneStr } from '../boxlogic.js';
import { raidParty } from '../raid.js';
import { cover, coverText, rareOf } from '../candy.js';
import { heldFor } from '../keep.js';
import { evalBox } from './box.js';
import { eff, TYPES, powerCost } from '../calc.js';

const hold = e => heldFor(e, evalBox().res.get(e.u));
export const partyFor = (boss, n = 6) => raidParty(boss, store.box, { specId, elite: isElite, hold, n });
/* A saved team keeps its six. What each one needs is worked out again every time, so it follows your box. */
const livePick = (t, boss) => { const all = new Map(raidParty(boss, store.box.filter(e => t.m.includes(e.u)), { specId, elite: isElite, hold, n: 6 }).map(x => [x.e.u, x])); return t.m.map(u => all.get(u)).filter(Boolean); };
const need = x => x.held ? `${x.known ? '' : 'Assuming its league attacks. '}Leave it as it is: it’s finished for ${x.held}` : x.change.length ? `Change to ${x.change.map(mvName).join(' and ')}${x.gain > 4 ? ` (${x.gain}% more damage)` : ''}` : x.known ? 'Attacks are good' : 'Attacks not scanned yet';
const weak = boss => TYPES.filter(t => eff(t, sp(boss).types) > 1);
export const partyKey = l => l.map(x => x.e.u).sort().join();
export function partyCard(t) {
  const l = livePick(t, t.boss), fix = l.filter(x => x.change.length).length, gone = t.m.length - l.length;
  return `<article class="team" data-p="${t.u}"><button class="six" data-op aria-label="Open raid team for ${esc(full(t.boss))}">${l.map(x => `<span style="${colors(x.id)}">${art(x.id)}</span>`).join('')}</button><div class="team-b">${orb(t.boss)}<div class="why"><b>${esc(full(t.boss))}</b>${gone ? `${gone} no longer in your box` : fix ? `${fix} ${fix > 1 ? 'need' : 'needs'} an attack change` : 'Ready to raid'}</div><button class="ico" data-rm aria-label="Delete this raid team"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></article>`;
}
export function openParty(boss, saved = null) {
  if (!sp(boss)) return; let l = saved ? livePick(saved, boss) : partyFor(boss), t = saved || store.party.find(p => p.boss === boss && p.m.slice().sort().join() === partyKey(l));
  sheet(`Raid team`, '<div id="pb"></div>', s => {
    const draw = () => {
      const box = $('#pb', s.el); if (!l.length) { box.innerHTML = '<div class="empty"><h3>Nothing to send yet</h3><p>Scan your Pokémon first and this builds your best six.</p><a class="btn pri" href="#add-scan">Scan Pokémon</a></div>'; return; }
      const todo = l.filter(x => x.change.length), blind = l.filter(x => !x.known).length;
      box.innerHTML = `<div class="panel"><div class="row">${orb(boss)}<div class="grow"><h3 style="margin:0">${esc(full(boss))}</h3><span class="sm mut">Weak to</span> ${weak(boss).map(ty).join(' ')}</div></div></div>
      <div class="rows">${l.map((x, i) => { const lv = !x.held && x.e.lv < 40 ? Math.min(40, Math.ceil(x.e.lv / 5) * 5 + (x.e.lv % 5 ? 0 : 5)) : 0, c = lv ? powerCost(x.e.lv, lv, x.e.sh === 1 ? 'shadow' : x.e.sh === 2 ? 'purified' : 'normal', !!x.e.lk) : null, v = c && cover(x.e.id, c, rareOf(store.settings)); return `<button class="sp" data-e="${x.e.u}">${orb(x.id)}<span class="t"><b>${nm(x.id)}</b><small class="num">CP ${n0(x.e.cp)}, level ${x.e.lv}${x.mega ? '. Mega Evolve it first' : ''}</small><small>${esc(mvName(x.f))} and ${esc(mvName(x.c))}</small><small class="${x.change.length ? 'warn' : x.known && !x.held ? 'good' : ''}">${esc(need(x))}</small>${c && i < 6 ? `<small>To level ${lv}: ${kfmt(c.dust)} dust, <span class="${v && !v.ok ? 'bad' : ''}">${c.candy} candy${v ? ` (you have ${n0(v.have.c)})` : ''}</span></small>${v && !v.plain ? `<small class="${v.ok ? 'good' : 'warn'}">${coverText(v)}</small>` : ''}` : ''}</span><span class="v" style="font-size:19px">${x.dps.toFixed(1)}<small>DPS</small></span></button>`; }).join('')}</div>
      ${blind ? `<p class="note">${blind === l.length ? 'Their attacks haven’t' : `${blind} of these haven’t had attacks`} ${blind === l.length ? 'been ' : ''}scanned, so check them in the game. Attacks that need an Elite TM are left out unless yours has them.</p>` : ''}
      <div class="pad" style="display:grid;gap:10px"><button class="btn pri" id="sv">${t ? 'Saved in Battle' : 'Save to Battle'}</button><button class="btn" id="cp">Copy search to find these ${l.length}</button><a class="btn" href="#ask-raid~${boss}">Ask Dex about this raid</a></div><p class="pad sm mut" style="margin-top:10px">Paste the search in the game, then add them to a battle party. Damage is an estimate before weather, dodging and friendship.${todo.length ? ' Change attacks before you power up.' : ''}</p>`;
      $$('[data-e]', box).forEach(b => b.onclick = () => import('./box.js').then(m => m.openEntry(store.box.find(e => e.u === b.dataset.e))));
      $('#sv', box).onclick = () => { if (t) { location.hash = 'battle-raids'; s.close(); return; } t = { u: store.uid(), boss, m: l.map(x => x.e.u), at: Date.now() }; store.party.unshift(t); store.party.length = Math.min(30, store.party.length); store.save('party'); toast('Saved. Find it in Battle under Raids'); draw(); };
      $('#cp', box).onclick = () => { const u = f => [...new Set(l.map(x => f(x.e)))].join(','); copy(`${u(e => sp(e.id).dex)}&${u(e => 'cp' + e.cp)}&${u(e => 'hp' + e.hp)}`, 'Copied. Paste it into the game’s search bar.'); };
    }; draw();
  });
}
/* The Raids tab in Battle. */
export async function raidsTab(el) {
  const R = (await load('raids.json').catch(() => [])).filter(r => r.id), big = R.filter(r => /5|6|Mega|Elite/.test(r.tier)), rest = R.filter(r => !big.includes(r)); if (!el.isConnected) return;
  const chip = r => `<button class="sp" data-b="${r.id}">${orb(r.id)}<span class="t"><b>${esc(r.name)}</b><small>${esc(r.tier)}. Weak to ${weak(r.id).join(', ')}</small></span><span class="tag b">${store.box.length ? 'Build team' : 'See'}</span></button>`;
  el.innerHTML = `${store.party.length ? `<div class="sec"><h2>Saved raid teams</h2><span>${store.party.length}</span></div>${store.party.map(partyCard).join('')}` : ''}<div class="sec"><h2>Bosses now</h2></div><div class="rows">${big.map(chip).join('')}</div><details class="pad"><summary>Smaller raids</summary><div class="rows" style="margin:10px -16px">${rest.map(chip).join('')}</div></details><div class="panel"><h3>Another boss</h3><div id="ob"></div></div>`;
  $$('[data-b]', el).forEach(b => b.onclick = () => openParty(b.dataset.b)); picker($('#ob', el), { mega: true, placeholder: 'Any Pokémon you expect to raid', onpick: id => openParty(id) });
  $$('[data-p]', el).forEach(c => { const t = store.party.find(p => p.u === c.dataset.p); $('[data-op]', c).onclick = () => openParty(t.boss, t); $('[data-rm]', c).onclick = () => confirmSheet('Delete this raid team?', 'Your Pokémon aren’t affected.', 'Delete', () => { store.party = store.party.filter(p => p !== t); store.save('party'); raidsTab(el); }); });
}
