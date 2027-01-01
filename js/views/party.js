// Raid teams: the best six from your own box for a boss, what to fix before the raid, and the search that finds them in the game.
import { DB, load, sp, full, name, mvName, isElite } from '../db.js';
import { when } from '../ui.js';
import { $, $$, esc, nm, orb, ty, sheet, toast, copy, n0, kfmt, colors, art, confirmSheet, picker, orbOf } from '../ui.js';
import { store } from '../store.js';
import { specId, oneStr } from '../boxlogic.js';
import { raidParty, counters } from '../raid.js';
import { maxParty, canMax, KIND, levelCost, costText, maxBosses } from '../max.js';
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
/* A Max Battle team: three instead of six, and only Pokémon that may go in. */
const liveMax = (t, boss) => { const mine = store.box.filter(e => t.m.includes(e.u)), l = maxParty(boss, mine, 3), all = new Map([...l, ...l.spare].map(x => [x.e.u, x])); return t.m.map(u => all.get(u)).filter(Boolean); };
const maxNeed = x => x.change ? `Change its fast attack to ${mvName(x.change)}` : x.role === 'atk' && x.lvl && x.lvl < 3 ? `Raise ${x.move.name} to level ${x.lvl + 1}` : x.role === 'tank' && x.faster ? `${mvName(x.faster)} would fill the meter faster` : x.known ? 'Good to go' : 'Attacks not scanned yet';
export function partyCard(t) {
  if (t.mx) { const l = liveMax(t, t.boss), gone = t.m.length - l.length; return `<article class="team" data-p="${t.u}"><button class="six three" data-op aria-label="Open Max Battle team for ${esc(full(t.boss))}">${l.map(x => `<span style="${colors(x.id)}">${art(x.id, false, x.e)}</span>`).join('')}</button><div class="team-b">${orb(t.boss)}<div class="why"><b>${esc(full(t.boss))}</b>${gone ? `${gone} no longer in your box` : 'Max Battle team'}</div><button class="ico" data-rm aria-label="Delete this team"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></article>`; }
  const l = livePick(t, t.boss), fix = l.filter(x => x.change.length).length, gone = t.m.length - l.length;
  return `<article class="team" data-p="${t.u}"><button class="six" data-op aria-label="Open raid team for ${esc(full(t.boss))}">${l.map(x => `<span style="${colors(x.id)}">${art(x.id, false, x.e)}</span>`).join('')}</button><div class="team-b">${orb(t.boss)}<div class="why"><b>${esc(full(t.boss))}</b>${gone ? `${gone} no longer in your box` : fix ? `${fix} ${fix > 1 ? 'need' : 'needs'} an attack change` : 'Ready to raid'}</div><button class="ico" data-rm aria-label="Delete this raid team"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></article>`;
}
export function openParty(boss, saved = null) {
  if (!sp(boss)) return; let l = saved ? livePick(saved, boss) : partyFor(boss), t = saved || store.party.find(p => !p.mx && p.boss === boss && p.m.slice().sort().join() === partyKey(l));
  let info = ''; const more = () => `<details class="pad"><summary>Best counters overall</summary><p class="sm mut" style="margin:8px 0">At level 40 with the best raid attacks. An estimate before weather and friendship.</p><div class="rows" style="margin:0 -16px 10px">${counters(boss).map(x => `<div class="sp">${orb(x.id)}<span class="t"><b>${nm(x.id)}</b><small>${esc(mvName(x.f))} and ${esc(mvName(x.c))}</small></span><span class="v">${x.dps.toFixed(1)}<small>DPS</small></span></div>`).join('')}</div></details>`;
  sheet(esc(full(boss)), '<div id="pb"></div>', s => {
    const draw = () => {
      const box = $('#pb', s.el), top = `<div class="panel"><div class="row" style="margin-bottom:${info ? 10 : 0}px">${orb(boss)}<div class="grow"><span class="sm mut">Weak to</span> ${weak(boss).map(t => `${ty(t)}${eff(t, sp(boss).types) > 2 ? '<b class="sm"> ×2</b>' : ''}`).join(' ')}</div></div>${info}</div>`;
      if (!l.length) { box.innerHTML = `${top}<div class="empty"><h3>Nothing to send yet</h3><p>Scan your Pokémon and this builds your best six.</p><a class="btn pri" href="#add-scan">Scan Pokémon</a></div>${more()}`; return; }
      const todo = l.filter(x => x.change.length), blind = l.filter(x => !x.known).length;
      box.innerHTML = `${top}<div class="sec"><h2>Your best ${l.length}</h2></div>
      <div class="rows">${l.map((x, i) => { const lv = !x.held && x.e.lv < 40 ? Math.min(40, Math.ceil(x.e.lv / 5) * 5 + (x.e.lv % 5 ? 0 : 5)) : 0, c = lv ? powerCost(x.e.lv, lv, x.e.sh === 1 ? 'shadow' : x.e.sh === 2 ? 'purified' : 'normal', !!x.e.lk) : null, v = c && cover(x.e.id, c, rareOf(store.settings)); return `<button class="sp" data-e="${x.e.u}">${orbOf(x.e, x.id)}<span class="t"><b>${nm(x.id)}</b><small class="num">CP ${n0(x.e.cp)}, level ${x.e.lv}${x.mega ? '. Mega Evolve it first' : ''}</small><small>${esc(mvName(x.f))} and ${esc(mvName(x.c))}</small><small class="${x.change.length ? 'warn' : x.known && !x.held ? 'good' : ''}">${esc(need(x))}</small>${c && i < 6 ? `<small>To level ${lv}: ${kfmt(c.dust)} dust, <span class="${v && !v.ok ? 'bad' : ''}">${c.candy} candy${v ? ` (you have ${n0(v.have.c)})` : ''}</span></small>${v && !v.plain ? `<small class="${v.ok ? 'good' : 'warn'}">${coverText(v)}</small>` : ''}` : ''}</span><span class="v" style="font-size:19px">${x.dps.toFixed(1)}<small>DPS</small></span></button>`; }).join('')}</div>
      ${blind ? `<p class="note">${blind === l.length ? 'Their attacks haven’t' : `${blind} of these haven’t had attacks`} ${blind === l.length ? 'been ' : ''}scanned, so check them in the game. Attacks that need an Elite TM are left out unless yours has them.</p>` : ''}
      <div class="pad" style="display:grid;gap:10px"><button class="btn pri" id="sv">${t ? 'Saved. See it under Raids' : 'Save this team'}</button><button class="btn" id="cp">Copy search to find these ${l.length}</button><a class="btn" href="#ask-raid~${boss}">Ask Dex about this raid</a></div><p class="pad sm mut" style="margin-top:10px">Paste the search in the game, then add them to a battle party. Damage is an estimate before weather, dodging and friendship.${todo.length ? ' Change attacks before you power up.' : ''}</p>${more()}`;
      $$('[data-e]', box).forEach(b => b.onclick = () => import('./box.js').then(m => m.openEntry(store.box.find(e => e.u === b.dataset.e))));
      $('#sv', box).onclick = () => { if (t) { location.hash = 'raids'; s.close(); return; } t = { u: store.uid(), boss, m: l.map(x => x.e.u), at: Date.now() }; store.party.unshift(t); store.party.length = Math.min(30, store.party.length); store.save('party'); toast('Saved under Raids'); draw(); };
      $('#cp', box).onclick = () => { const u = f => [...new Set(l.map(x => f(x.e)))].join(','); copy(`${u(e => sp(e.id).dex)}&${u(e => 'cp' + e.cp)}&${u(e => 'hp' + e.hp)}`, 'Copied. Paste it into the game’s search bar.'); };
    }; draw();
    load('raids.json').then(R => { const r = R.find(x => x.id === boss); if (!r || !s.el.isConnected) return; info = `<div class="kv"><span>A perfect one is</span><span class="num">CP ${n0(r.cp.max)}</span></div><div class="kv"><span>In ${esc(r.weather.join(' or ').toLowerCase())} weather</span><span class="num">CP ${n0(r.wb.max)}</span></div><div class="kv"><span>Shiny</span><span>${r.shiny ? 'Can be shiny' : 'Not yet'}</span></div>`; draw(); }).catch(() => { });
  });
}
export function openMax(boss, saved = null) {
  if (!sp(boss)) return; const fresh = maxParty(boss, store.box), l = saved ? liveMax(saved, boss) : fresh; let t = saved || store.party.find(p => p.mx && p.boss === boss && p.m.slice().sort().join() === partyKey(l));
  sheet('Max Battle team', '<div id="pb"></div>', s => {
    const draw = () => {
      const box = $('#pb', s.el); if (!l.length) { box.innerHTML = '<div class="empty"><h3>No Max Pokémon yet</h3><p>Only Pokémon caught as Dynamax or Gigantamax can go in, and Crowned Zacian, Crowned Zamazenta and Eternatus. Search “dynamax,gigantamax” in the game and scan those. The app reads the badge by itself.</p><a class="btn pri" href="#add-scan">Scan Pokémon</a></div>'; return; }
      const item = x => { const c = x.role === 'atk' && x.lvl && x.lvl < 3 ? levelCost(x.e.id, 0, x.lvl + 1) : null, ok = !x.change && !(x.role === 'atk' && x.lvl && x.lvl < 3) && x.known; return `<button class="sp" data-e="${x.e.u}">${orbOf(x.e, x.id)}<span class="t"><b>${nm(x.id)}</b><small class="num">CP ${n0(x.e.cp)}, level ${x.e.lv}${x.k < 3 ? `. ${KIND[x.k]}` : ''}</small><small>${x.role === 'tank' ? `Takes about ${Math.max(1, Math.round(x.hits))} big hits${x.quick ? ', quick fast attack' : ''}` : `${esc(x.move.name)}${x.lvl ? `, level ${x.lvl}` : ''}${x.eff > 1 ? '. Super effective' : x.eff < 1 ? '. Resisted' : ''}`}</small><small class="${ok ? 'good' : x.known ? 'warn' : ''}">${esc(maxNeed(x))}${c ? ` (${esc(costText(c))})` : ''}</small></span><span class="tag ${x.role === 'tank' ? 'b' : 'r'}">${x.role === 'tank' ? 'Tank' : 'Attacker'}</span></button>`; };
      box.innerHTML = `<div class="panel"><div class="row">${orb(boss)}<div class="grow"><h3 style="margin:0">${esc(full(boss))}</h3><span class="sm mut">Weak to</span> ${weak(boss).map(ty).join(' ')}</div></div></div>
      <div class="rows">${l.map(item).join('')}</div>${!saved && l.length < 3 ? `<p class="note">You have ${l.length} that can go in. Three is the most one trainer brings.</p>` : ''}
      <div class="panel"><h3>How to play it</h3><ol class="steps"><li>Start with a tank and use only its fast attack. That fills the Max Meter.</li><li>When the meter is full, switch to the attacker for the three Max Moves.</li><li>Switch back to a tank before the boss hits again.</li></ol></div>
      ${!saved && fresh.spare.length ? `<div class="sec"><h2>Other good attackers</h2></div><div class="rows">${fresh.spare.map(item).join('')}</div>` : ''}
      <div class="pad" style="display:grid;gap:10px"><button class="btn pri" id="sv">${t ? 'Saved. See it under Raids' : 'Save this team'}</button><button class="btn" id="cp">Copy search to find these ${l.length}</button></div><p class="pad sm mut" style="margin-top:10px">Bosses change their attacks, so what a tank takes is an estimate. Gigantamax bosses need a big group: plan on ten trainers or more.</p>`;
      $$('[data-e]', box).forEach(b => b.onclick = () => import('./box.js').then(m => m.openEntry(store.box.find(e => e.u === b.dataset.e))));
      $('#sv', box).onclick = () => { if (t) { location.hash = 'raids-max'; s.close(); return; } t = { u: store.uid(), boss, mx: 1, m: l.map(x => x.e.u), at: Date.now() }; store.party.unshift(t); store.party.length = Math.min(30, store.party.length); store.save('party'); toast('Saved under Raids'); draw(); };
      $('#cp', box).onclick = () => { const u = f => [...new Set(l.map(x => f(x.e)))].join(','); copy(`${u(e => sp(e.id).dex)}&${u(e => 'cp' + e.cp)}&${u(e => 'hp' + e.hp)}`, 'Copied. Paste it into the game’s search bar.'); };
    }; draw();
  });
}
/* The two halves of the Raids page. */
const saved = (el, l, again) => $$('[data-p]', el).forEach(c => { const t = l.find(p => p.u === c.dataset.p); $('[data-op]', c).onclick = () => t.mx ? openMax(t.boss, t) : openParty(t.boss, t); $('[data-rm]', c).onclick = () => confirmSheet('Delete this team?', 'Your Pokémon aren’t affected.', 'Delete', () => { store.party = store.party.filter(p => p !== t); store.save('party'); again(); }); });
const teams = l => l.length ? `<div class="sec"><h2>Your saved teams</h2><span>${l.length}</span></div>${l.slice(0, 2).map(partyCard).join('')}${l.length > 2 ? `<details class="pad mt"><summary>${l.length - 2} more</summary><div style="margin:10px -16px 0">${l.slice(2).map(partyCard).join('')}</div></details>` : ''}` : '';
export async function raidPart(el, again) {
  const R = (await load('raids.json').catch(() => [])).filter(r => r.id), big = R.filter(r => /5|6|Mega|Elite/.test(r.tier)), rest = R.filter(r => !big.includes(r)), ev = (await load('events.json').catch(() => [])).filter(e => /^(raid|elite)/.test(e.type) && Date.parse(e.start) > Date.now()).sort((a, b) => Date.parse(a.start) - Date.parse(b.start)), mine = store.party.filter(t => !t.mx); if (!el.isConnected) return;
  const row = r => `<button class="sp" data-b="${r.id}">${orb(r.id)}<span class="t"><b>${esc(r.name)}</b><small>${esc(r.tier)}. Weak to ${weak(r.id).join(', ')}</small></span><span class="v">${n0(r.cp.max)}<small>100% CP</small></span></button>`, up = e => `<a class="sp" href="${esc(e.link)}" target="_blank" rel="noopener" style="color:inherit;text-decoration:none"><span class="t"><b>${esc(e.name)}</b><small>${when(e.start)}</small></span></a>`;
  el.innerHTML = `<div class="sec"><h2>Bosses now</h2></div><div class="rows">${big.map(row).join('')}</div>${rest.length ? `<details class="pad mt"><summary>${rest.length} smaller raids</summary><div class="rows" style="margin:10px -16px 0">${rest.map(row).join('')}</div></details>` : ''}<div class="panel mt"><h3>Another boss</h3><div id="ob"></div></div>${teams(mine)}${ev.length ? `<div class="sec"><h2>Coming up</h2></div><div class="rows">${ev.slice(0, 4).map(up).join('')}</div>${ev.length > 4 ? `<details class="pad mt"><summary>${ev.length - 4} more</summary><div class="rows" style="margin:10px -16px 0">${ev.slice(4).map(up).join('')}</div></details>` : ''}` : ''}`;
  $$('[data-b]', el).forEach(b => b.onclick = () => openParty(b.dataset.b)); picker($('#ob', el), { mega: true, placeholder: 'Any Pokémon you expect to raid', onpick: id => openParty(id) }); saved(el, mine, again);
}
export async function maxPart(el, again) {
  const M = maxBosses(await load('events.json').catch(() => [])), n = store.box.filter(canMax).length, mine = store.party.filter(t => t.mx); if (!el.isConnected) return;
  el.innerHTML = `<p class="note">At Power Spots. Only Dynamax and Gigantamax Pokémon can go in, plus Crowned Zacian, Crowned Zamazenta and Eternatus. ${n ? `You have ${n}.` : ''}</p>${M.length ? `<div class="sec"><h2>Coming up</h2></div><div class="rows">${M.map(b => `<button class="sp" data-mb="${b.id}">${orb(b.id)}<span class="t"><b>${KIND[b.kind]} ${esc(name(b.id))}</b><small>${esc(b.when)}. Weak to ${weak(b.id).join(', ')}</small></span><span class="tag b">${n ? 'Your team' : 'See'}</span></button>`).join('')}</div>` : ''}<div class="panel mt"><h3>Another Max boss</h3><div id="om"></div></div>${teams(mine)}`;
  $$('[data-mb]', el).forEach(b => b.onclick = () => openMax(b.dataset.mb)); picker($('#om', el), { placeholder: 'Any Dynamax or Gigantamax boss', onpick: id => openMax(id) }); saved(el, mine, again);
}
