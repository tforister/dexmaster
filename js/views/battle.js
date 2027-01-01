import { DB, format, rotationsNow, fname, short, lgKey, sp, name, full, dexOf, mvName, plain } from '../db.js';
import { $, $$, esc, nm, colors, sheet, toast, copy, IC, picker, until, day, heat, kfmt, n0, orb, art, share, moveRow, confirmSheet, types, orbOf } from '../ui.js';
import { store, today } from '../store.js';
import { scoreTeam, generate, teamKey, swaps, assignRoles, legalTeam, eligible } from '../team.js';
import { teamOwn, oneStr, specId } from '../boxlogic.js';
import { lacks, mvHow } from '../keep.js';
import { sim } from '../sim.js';
import { openSpecies } from './species.js';
import { raidsTab, openParty, openMax } from './party.js';
import { evalSoon } from './box.js';
import { judge, keyFor } from '../ask.js';

const ROLE = ['Lead', 'Swap', 'Closer'], SRC = { tested: 'Practice-tested', curated: 'PvPoke pick', solver: 'Solver', box: 'From your box', mine: 'Added by you' };
const S = { id: null, F: null, mode: 'top', only: false, list: false, shown: [], seen: new Map(), seed: 1 };
let root, tick;

export default {
  async show(el, arg) {
    root = el; if (store.box.length) await evalSoon(); /* so a Pokémon that's finished for one league isn't offered for another */ const { cur } = rotationsNow(), live = cur?.formats.filter(f => DB.formats.has(f)) || [];
    if (arg === 'saved') S.mode = 'saved'; if (arg === 'raids' || arg === 'max' || /^(raid|max)~/.test(arg || '')) S.mode = 'raids'; S.toMax = arg === 'max'; if (arg === 'box') S.mode = 'box';
    let ask = null; const boss = /^(raid|max)~/.test(arg || '') ? arg.split('~')[1] : null, big = arg?.startsWith('max~'); if (!boss && arg?.includes('~')) { const [f, l] = arg.split('~'); arg = f; ask = l.split(',').filter(i => DB.sp.has(i)); if (/saved|raids/.test(S.mode)) S.mode = 'top'; S.list = false; } // a link to one team: #battle-format~a,b,c
    const want = DB.formats.has(arg) ? arg : S.id && DB.formats.has(S.id) ? S.id : DB.formats.has(store.settings.lastFmt) && live.includes(store.settings.lastFmt) ? store.settings.lastFmt : live[0] || 'all-1500';
    await pickFormat(want); if (boss) big ? openMax(boss) : openParty(boss); if (ask?.length === 3 && want === arg) { const k = teamKey(ask), t = [...store.teams.filter(x => x.f === want), ...S.F.teams].find(x => teamKey(x.m.map(m => m.id)) === k) || mk([ask], 'solver')[0]; S.shown = [t, ...S.shown.filter(x => teamKey(x.m.map(m => m.id)) !== k)]; drawTeams(); openTeam(t, S.F); }
    tick = setInterval(() => { const c = $('#ends'); if (c && cur) c.textContent = `Ends in ${until(cur.end)}`; }, 30000);
  }, leave() { clearInterval(tick); }
};
async function pickFormat(id, keepScroll) {
  if (S.id !== id) S.shown = []; S.id = id; store.settings.lastFmt = id; store.save('settings');
  S.F = await format(id); if (!S.shown.length && !/saved|raids/.test(S.mode)) next(); draw(); if (!keepScroll) scrollTo(0, 0);
}
export const teamsFor = F => { const mine = store.teams.filter(t => t.f === F.info.id && t.src === 'mine'); return [...mine, ...F.teams]; };
const seen = () => S.seen.get(S.id + S.mode) || S.seen.set(S.id + S.mode, new Set()).get(S.id + S.mode);
const allow = t => !S.only || !teamOwn(store.box, t.m.map(m => m.id), S.F.info, store.settings.maxLv).missing;

/* Pick the next five: real teams first, then the solver, keeping the leads varied. */
function next() {
  const F = S.F, sn = seen(); let pool;
  if (S.mode === 'box') pool = boxTeams(sn);
  else {
    pool = teamsFor(F).filter(t => !sn.has(teamKey(t.m.map(m => m.id))) && allow(t));
    if (pool.length < 5) {
      const ids = S.only ? ownable() : F.rank.filter(r => r.v >= 60).slice(0, 85).map(r => r.id);
      pool = [...pool, ...mk(generate(F, ids, dexOf, { count: 10, seed: ++S.seed * 31, avoid: new Set([...sn, ...pool.map(t => teamKey(t.m.map(m => m.id)))]) }), 'solver')];
    }
  }
  const w = { mine: 40, tested: 22, curated: 14, solver: 0, box: 0 };
  const val = t => { const o = store.box.length ? teamOwn(store.box, t.m.map(m => m.id), F.info, store.settings.maxLv) : null; return w[t.src] + (t.src === 'tested' ? 8 + (t.ts - 500) * .55 * t.games / (t.games + 60) + t.s * .3 : t.s * .6) + (o ? (3 - o.missing) * 9 + o.ready * 5 : 0) + Math.random() * 14; };
  const r = pool.map(t => [val(t), t]).sort((a, b) => b[0] - a[0]).map(x => x[1]), out = [], leads = {}, src = {};
  for (const relax of [0, 1]) for (const t of r) { if (out.length >= 5) break; const l = t.m[0].id; if (out.includes(t) || (!relax && (leads[l] || (src[t.src] || 0) >= 3))) continue; out.push(t); leads[l] = 1; src[t.src] = (src[t.src] || 0) + 1; }
  S.shown = out; out.forEach(t => sn.add(teamKey(t.m.map(m => m.id))));
}
const mk = (l, src) => l.map(ids => ({ m: ids.map(id => ({ id, mv: S.F.byId.get(id)?.mv || [] })), s: scoreTeam(S.F, ids)?.score || 1, src }));
let ownC = { k: '', v: [] };
function ownable() {
  const k = S.id + store.box.length + store.box[0]?.u + store.settings.maxLv; if (ownC.k === k) return ownC.v;
  const have = S.F.rank.filter(r => S.F.rows[r.id]).filter(r => teamOwn(store.box, [r.id], S.F.info, store.settings.maxLv).missing === 0);
  ownC = { k, v: have.map(r => r.id) }; return ownC.v;
}
/* Simulate the Pokémon you own as they are: your IVs, at the level they'd play at, against this format's common opponents. */
const realC = new Map();
async function realRows(F, ids) {
  const key = F.info.id + '|' + (store.rev || 0) + '|' + store.box.length + '|' + store.settings.maxLv, C = realC.get(key) || realC.set(key, {}).get(key), todo = ids.filter(i => !C[i]).map(i => [i, teamOwn(store.box, [i], F.info, store.settings.maxLv).m[0]]).filter(([, o]) => o.e); if (realC.size > 6) realC.delete(realC.keys().next().value);
  if (todo.length) { const cols = F.meta.map(m => ({ id: m.id, moves: F.byId.get(m.id).mv })), rows = todo.map(([i, o]) => ({ id: i, moves: F.byId.get(i).mv, ivs: o.e.iv, level: Math.min(o.rk.level, 51) })), M = []; for (const sh of [0, 1, 2]) M.push(await sim('matrix', F.info.cp, rows, cols, sh)); todo.forEach(([i], k) => { C[i] = cols.map((_, c) => Math.round((M[0][k][c] + 2 * M[1][k][c] + M[2][k][c]) / 40)); }); }
  return { ...F, rows: { ...F.rows, ...Object.fromEntries(ids.filter(i => C[i]).map(i => [i, C[i]])) }, real: true };
}
/* After the quick list is up, build it again from those real matchups. */
async function sharpen() {
  const id = S.id, F = S.F, ids = ownable().slice(0, 44); if (S.FR?.id === id && S.FR.rev === (store.rev || 0) || ids.length < 3) return; S.busy = true;
  try { const R = await realRows(F, ids); if (S.id !== id) return; S.FR = { id, rev: store.rev || 0, F: R, ids }; if (S.mode === 'box' && root.isConnected) { S.seen.delete(S.id + 'box'); next(); S.busy = false; drawTeams(); } } catch (e) { console.warn(e); } finally { S.busy = false; }
}
const boxF = () => S.mode === 'box' && S.FR?.id === S.id && S.FR.rev === (store.rev || 0) ? S.FR.F : S.F;
function boxTeams(sn) {
  const F = boxF(), ids = F.real ? S.FR.ids : ownable(), pr = id => { const o = teamOwn(store.box, [id], F.info, store.settings.maxLv).m[0]; return (o.st === 'ready' ? 1.3 : -Math.min(1.5, o.cost.dust / 200000)) + (o.rk.pct - 97) * .15; };
  const memo = new Map(), p = id => memo.get(id) ?? memo.set(id, pr(id)).get(id);
  return generate(F, ids, dexOf, { count: 12, seed: ++S.seed * 17, avoid: sn, prior: p }).map(t => ({ m: t.map(id => ({ id, mv: F.byId.get(id)?.mv || [] })), s: scoreTeam(F, t)?.score || 1, src: 'box' }));
}
const left = () => teamsFor(S.F).filter(t => !seen().has(teamKey(t.m.map(m => m.id))) && allow(t)).length;

function draw() {
  const f = S.F.info, { cur, next: nx } = rotationsNow(), live = cur?.formats.includes(f.id), up = nx.find(r => r.formats.includes(f.id)), rot = live ? cur : up;
  document.documentElement.dataset.lg = lgKey(f);
  const starred = store.teams.length;
  root.innerHTML = `<header class="field"><div class="kick"><span class="brand">DexMaster</span><span id="ends">${live ? `Ends in ${until(cur.end)}` : up ? `Starts ${day(up.start)}` : 'Not in rotation'}</span></div>
    <h1>${esc(f.name)}</h1><p class="sub">${esc(f.text || '')}</p>${rot?.dust4x ? '<span class="dust">4× Stardust from wins</span>' : ''}</header>
  <div class="scroll weeks" aria-label="Season schedule">${[cur, ...nx].filter(Boolean).map((r, i) => `<div class="week ${r === cur ? 'now' : ''}"><b>${r === cur ? 'Now' : day(r.start)} to ${day(r.end)}${r.dust4x ? ' · 4×' : ''}</b>${r.formats.map(x => DB.formats.has(x) ? `<button data-f="${x}" aria-current="${x === f.id}">${esc(short(x))}</button>` : `<button disabled>${esc(short(x))}</button>`).join('')}</div>`).join('')}
    <div class="week"><b>Any time</b>${['all-1500', 'all-2500', 'all-10000', 'little-500'].filter(x => DB.formats.has(x)).map(x => `<button data-f="${x}" aria-current="${x === f.id}">${esc(short(x))}</button>`).join('')}</div></div>
  ${f.estimated ? `<p class="note w">PvPoke hasn’t ranked this cup yet. These picks come from ${esc(fname(f.from))} rankings, filtered to the cup’s rules. They switch over automatically once real rankings are out.</p>` : ''}${f.warn ? `<p class="note w">${esc(f.warn)}</p>` : ''}
  <div class="seg" role="tablist">${[['top', 'Meta'], ['box', 'My box'], ['saved', `Starred${starred ? ` ${starred}` : ''}`], ['raids', 'Raids']].map(([k, l]) => `<button role="tab" data-m="${k}" aria-selected="${S.mode === k}">${l}</button>`).join('')}</div>
  <div id="teams"></div>`;
  $$('[data-f]', root).forEach(b => b.onclick = () => { if (/saved|raids/.test(S.mode)) S.mode = 'top'; pickFormat(b.dataset.f); });
  $$('[data-m]', root).forEach(b => b.onclick = () => { S.mode = b.dataset.m; S.list = false; S.shown = []; S.pick = null; if (!/saved|raids/.test(S.mode)) next(); draw(); });
  drawTeams();
}
function drawTeams() {
  const el = $('#teams', root), F = S.mode === 'box' ? boxF() : S.F;
  if (S.mode === 'saved') return drawSaved(el); if (S.mode === 'raids') return raidsTab(el).then(() => { if (S.toMax) { S.toMax = false; $('#mxs', el)?.scrollIntoView({ block: 'start' }); } });
  if (S.mode === 'box' && !store.box.length) { el.innerHTML = `<div class="empty"><h3>Your box is empty</h3><p>Add your Pokémon and this tab builds teams you can actually field.</p><a class="btn pri" href="#add">Add Pokémon</a></div>`; return; }
  const list = S.list ? teamsFor(F).filter(allow).sort((a, b) => (b.src === 'tested') - (a.src === 'tested') || (b.ts || 0) - (a.ts || 0) || b.s - a.s) : S.shown, l = S.mode === 'top' ? left() : 0;
  el.innerHTML = `<div class="scroll"><a class="chip" href="#meta-${F.info.id}">Rankings</a>${S.mode === 'top' ? `<button class="chip" id="only" aria-pressed="${S.only}">I can build these</button><button class="chip" id="all" aria-pressed="${S.list}">Show all ${teamsFor(F).filter(allow).length}</button>` : ''}${store.box.length && keyFor(store.ai) ? '<button class="chip" id="dexp">Ask Dex to pick</button>' : ''}<button class="chip" id="around">Build around…</button><button class="chip" id="seenit">Add a team I saw</button></div>
  ${S.pick ? `<div class="note"><b>Dex’s pick is first.</b> ${esc(S.pick)}</div>` : ''}${S.mode === 'box' ? `<p class="pad sm mut" style="margin-bottom:10px">${F.real ? 'Checked with your own IVs.' : 'Checking these with your own IVs…'}</p>` : ''}
  ${list.length ? list.map((t, i) => card(t, i, F)).join('') : `<div class="empty"><h3>No teams match</h3><p>${S.mode === 'box' ? 'You don’t have three eligible Pokémon for this format yet.' : 'Turn off the filter to see teams you’d need to build toward.'}</p></div>`}
  ${S.list ? '' : `<div class="pad"><button class="btn pri block" id="more">Refresh: five new teams</button><p class="ctr mut sm" style="margin-top:9px">${S.mode === 'top' ? (l ? `${l} more in the ${esc(F.info.name)} library` : 'You’ve seen the whole library. Refresh now builds new ones.') : 'Built from Pokémon you own. Ready ones come first.'}</p></div>`}
  ${S.mode === 'top' ? `<details class="pad" style="margin-top:10px"><summary>Where these teams come from</summary><div class="sm mut" style="display:grid;gap:8px;padding-bottom:8px">${F.info.testedOn ? `<p><b>Practice-tested</b> teams come from battles other players ran in PvPoke’s training mode, with results as of ${esc(F.info.testedOn)}. They aren’t ladder results.</p>` : ''}<p><b>PvPoke pick</b> teams are written by PvPoke’s author. <b>Solver</b> teams are built by simulating every trio against the ${F.meta.length} most common opponents.</p><p>The number is coverage: 50 is an average trio of ranked picks, 97 is about the best possible. It can’t measure your play or bad leads.</p></div></details>` : ''}`;
  bindCards(el, list, F); if (S.mode === 'box' && !F.real && !S.busy) sharpen(); const dp = $('#dexp', el); if (dp) dp.onclick = () => dexPick(dp);
  $('#more', el)?.addEventListener('click', () => { S.pick = null; next(); drawTeams(); el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); });
  $('#only', el)?.addEventListener('click', () => { if (!store.box.length) return toast('Add your Pokémon first'); S.only = !S.only; S.seen.delete(S.id + S.mode); next(); drawTeams(); });
  $('#all', el)?.addEventListener('click', () => { S.list = !S.list; drawTeams(); });
  $('#around', el).onclick = around; $('#seenit', el).onclick = () => addSeen(F);
}
/* The maths finds the strong teams. Dex chooses between them using what it knows about how you play. */
async function dexPick(b) {
  const F = S.mode === 'box' ? boxF() : S.F, L = [...new Map([...S.shown, ...bestTeams(S.F).slice(0, 10)].map(t => [teamKey(t.m.map(m => m.id)), t])).values()].slice(0, 14); if (L.length < 2) return; b.disabled = true; b.textContent = 'Thinking…';
  try {
    const rows = L.map((t, i) => { const o = teamOwn(store.box, t.m.map(m => m.id), F.info, store.settings.maxLv), sc = scoreTeam(F, t.m.map(m => m.id)); return `${i}. ${t.m.map(m => full(m.id)).join(', ')} | handles ${sc?.covered} of ${sc?.of} common opponents | trouble with ${sc?.threats.slice(0, 3).map(x => full(x.id)).join(', ') || 'nothing common'} | ${o.missing ? o.missing + ' missing' : o.ready === 3 ? 'ready' : o.dust + ' Stardust to finish'}${t.games ? ` | recorded ${t.games} practice games` : ''}`; });
    const r = await judge({ ai: store.ai, mem: store.mem, settings: store.settings, task: `Pick the one team from this list that suits this trainer best in ${F.info.name}. Weigh what they own, their Stardust and how they like to play over small differences in coverage. Reply as JSON: {"pick": number, "why": "one or two short sentences to the trainer, saying how to play it"}`, data: rows.join('\n') }), t = L[+r.pick]; if (!t) throw new Error('Dex couldn’t decide. Try again.');
    S.pick = String(r.why || '').slice(0, 260); S.shown = [t, ...S.shown.filter(x => x !== t)]; S.list = false; drawTeams();
  } catch (e) { toast(e.message || 'Dex couldn’t be reached'); b.disabled = false; b.textContent = 'Ask Dex to pick'; }
}
/* Home's pick: real teams you can field first, best results first. */
export function bestTeams(F) {
  const v = t => { const o = store.box.length ? teamOwn(store.box, t.m.map(m => m.id), F.info, store.settings.maxLv) : null; return (o ? (3 - o.missing) * 30 + o.ready * 14 - Math.min(20, o.dust / 40000) : 0) + t.s * .5 + ({ mine: 20, tested: 12, curated: 10 }[t.src] || 0); };
  const l = teamsFor(F).map(t => [v(t), t]).sort((a, b) => b[0] - a[0]).map(x => x[1]), out = [], lead = {}; for (const t of l) { const k = t.m[0].id; if ((lead[k] = (lead[k] || 0) + 1) < 3) out.push(t); if (out.length > 24) break; } return out;
}
/* Strong trios without the picks everyone runs, from the box when there is one. */
export function oddTeams(F) {
  const usual = new Set([...F.meta.slice(0, 14).map(m => m.id), ...bestTeams(F).slice(0, 6).flatMap(t => t.m.map(m => m.id))].map(plain)), pool = F.rank.filter(r => F.rows[r.id] && !usual.has(plain(r.id)) && (!store.box.length || teamOwn(store.box, [r.id], F.info, store.settings.maxLv).missing === 0)).slice(0, 90).map(r => r.id); if (pool.length < 6) return [];
  return generate(F, pool, dexOf, { count: 6, seed: 1 + (Date.now() / 6e4 | 0) % 997, perSpecies: 2 }).map(ids => ({ m: ids.map(id => ({ id, mv: F.byId.get(id)?.mv || [] })), s: scoreTeam(F, ids)?.score || 1, src: 'solver' })).sort((a, b) => b.s - a.s);
}
export function card(t, i, F = S.F) {
  const ids = t.m.map(m => m.id), o = store.box.length ? teamOwn(store.box, ids, F.info, store.settings.maxLv) : null, sv = store.teams.find(x => x.f === F.info.id && teamKey(x.m.map(m => m.id)) === teamKey(ids));
  const sc = scoreTeam(F, ids), th = sc?.threats.slice(0, 2).map(x => name(x.id)).join(' and ');
  const head = o ? (o.missing ? `${o.missing} missing` : o.ready === 3 ? 'Ready to battle' : `${kfmt(o.dust)} dust to finish`) : SRC[t.src];
  return `<article class="team" data-i="${i}"><button class="trio" data-open aria-label="Open team: ${ids.map(full).join(', ')}">${ids.map((id, k) => { const x = o?.m[k]; return `<span class="tile" style="${colors(id)}">${art(id, i < 2, x?.e && x.st !== 'none' ? x.e : undefined)}<span class="role">${ROLE[k]}</span><span class="cap"><span class="nm">${nm(id)}</span>${x ? `<span class="st ${x.st}"><i></i>${x.st === 'ready' ? 'Ready' : x.st === 'none' ? 'Missing' : x.steps ? 'Evolve' : 'Power up'}</span>` : ''}</span></span>`; }).join('')}</button>
  <div class="team-b"><span class="cov" style="--p:${t.s};--c:${t.s >= 68 ? 'var(--good)' : t.s >= 45 ? 'var(--warn)' : 'var(--bad)'}" title="Coverage">${t.s}</span><div class="why"><b>${head}</b>${o ? SRC[t.src] : ''}${t.src === 'tested' ? `${o ? ', ' : ''}${t.games} games` : ''}${th ? `${o || t.src === 'tested' ? '. ' : ''}Watch for ${esc(th)}` : ''}</div><button class="ico star" data-star aria-pressed="${!!sv}" aria-label="Star this team">${IC.star}</button></div></article>`;
}
export function star(t, F) {
  const k = teamKey(t.m.map(m => m.id)), i = store.teams.findIndex(x => x.f === F.info.id && teamKey(x.m.map(m => m.id)) === k);
  if (i >= 0) { const x = store.teams[i]; const rm = () => { store.teams.splice(store.teams.indexOf(x), 1); store.save('teams'); toast('Removed from Starred'); }; if (x.w || x.l || x.notes || x.src === 'mine') { return new Promise(r => confirmSheet('Remove this team?', 'Its results and notes will be deleted too.', 'Remove', () => { rm(); r(false); })); } rm(); return false; }
  store.teams.unshift({ u: store.uid(), f: F.info.id, m: t.m, s: t.s, src: t.src, games: t.games, ts: t.ts, st: 'try', w: 0, l: 0, at: today() }); store.save('teams'); toast('Starred. Find it under Starred.'); return true;
}
export function bindCards(el, list, F = S.F) {
  $$('.team', el).forEach(c => { const t = list[+c.dataset.i]; $('[data-open]', c).onclick = () => openTeam(t, F); const s = $('[data-star]', c); if (s) s.onclick = async () => { const on = await star(t, F); s.setAttribute('aria-pressed', on); const n = $('[data-m=saved]', root); if (n) n.textContent = `Starred${store.teams.length ? ' ' + store.teams.length : ''}`; if (S.mode === 'saved') drawTeams(); }; });
}

/* ---------- starred teams ---------- */
async function drawSaved(el) {
  if (!store.teams.length) { el.innerHTML = `<div class="empty"><h3>No starred teams yet</h3><p>Tap the star on any team to save it here, then log wins and losses as you try it.</p><button class="btn" id="seenit">Add a team I saw</button></div>`; $('#seenit', el).onclick = () => addSeen(S.F); return; }
  const by = {}; store.teams.forEach(t => (by[t.f] ||= []).push(t)); const { cur, next: nx } = rotationsNow(), fs = Object.keys(by).sort((a, b) => (cur?.formats.includes(b) || 0) - (cur?.formats.includes(a) || 0));
  const FF = Object.fromEntries((await Promise.all(fs.map(f => format(f).catch(() => null)))).map((x, i) => [fs[i], x]));
  if (S.mode !== 'saved' || !el.isConnected) return;
  el.innerHTML = `<div class="scroll"><button class="chip" id="seenit">Add a team I saw</button></div>` + fs.map(f => { const F = FF[f], up = nx.find(r => r.formats.includes(f)); return `<div class="sec"><h2>${esc(fname(f))}</h2><span>${cur?.formats.includes(f) ? 'Live now' : up ? `Back ${day(up.start)}` : ''}</span></div>` + (F ? by[f].map((t, i) => card(t, i, F).replace('class="team"', `class="team" data-g="${f}"`) + rec(t)).join('') : '<p class="note">This format is no longer in the data.</p>'); }).join('');
  fs.forEach(f => { if (!FF[f]) return; const wrap = $$(`[data-g="${f}"]`, el); wrap.forEach(c => { const t = by[f][+c.dataset.i]; $('[data-open]', c).onclick = () => openTeam(t, FF[f]); $('[data-star]', c).onclick = async () => { await star(t, FF[f]); draw(); }; }); });
  $$('[data-res]', el).forEach(b => b.onclick = () => { const t = store.teams.find(x => x.u === b.dataset.u); logGame(t, b.dataset.res); });
  $('#seenit', el).onclick = () => addSeen(S.F);
}
const rec = t => { const n = t.w + t.l; return `<div class="row" style="margin:-8px 16px 18px;gap:8px"><button class="btn small good" data-res="w" data-u="${t.u}">+ Win</button><button class="btn small bad" data-res="l" data-u="${t.u}">+ Loss</button><span class="grow sm mut" style="text-align:right">${n ? `<b class="num" style="color:var(--ink)">${t.w}–${t.l}</b> · ${Math.round(t.w / n * 100)}% wins` : 'No games logged'}</span></div>`; };
export function logGame(t, r, after = draw) {
  let opp = null;
  t[r]++; if (t.st === 'try') t.st = 'trying'; const g = { u: store.uid(), t: t.u, f: t.f, r, d: Date.now() }; store.log.unshift(g); store.log.length = Math.min(store.log.length, 3000); store.save('teams', 'log'); after();
  sheet(r === 'w' ? 'Win logged' : 'Loss logged', `<div class="pad"><label class="f">Their lead (optional)<div id="op"></div></label><p class="sm mut" style="margin:-4px 0 14px">Log a few and Tools → Battle log shows which leads beat you.</p><div class="g2"><button class="btn" id="undo">Undo</button><button class="btn pri" id="ok">Done</button></div></div>`, s => {
    picker($('#op', s.el), { mega: true, onpick: id => opp = id });
    $('#ok', s.el).onclick = () => { if (opp) { g.o = opp; store.save('log'); } s.close(); };
    $('#undo', s.el).onclick = () => { t[r]--; store.log.splice(store.log.indexOf(g), 1); store.save('teams', 'log'); s.close(); after(); toast('Undone'); };
  });
}

/* ---------- team detail ---------- */
/* What your copy still has to learn, when its attacks were scanned. */
const mvFix = (e, mv) => { const l = lacks(e, mv); return !l ? '' : l.length ? ` <span class="warn">Change its attacks: it needs ${l.map(m => esc(mvHow(e, e.id, m))).join(' and ')}.</span>` : ' <span class="good">Its attacks are right.</span>'; };
export function openTeam(t0, F) {
  let t = t0;
  const s = sheet('Team', '<div id="tb"></div>'); s.onclose = () => { if (root?.isConnected && $('#teams', root)) drawTeams(); };
  const paint = () => {
    const ids = t.m.map(m => m.id), sc = scoreTeam(F, ids), o = teamOwn(store.box, ids, F.info, store.settings.maxLv), sv = store.teams.find(x => x.f === F.info.id && teamKey(x.m.map(m => m.id)) === teamKey(ids)), hasBox = store.box.length > 0;
    const owned = o.m.filter(x => x.e).map(x => x.e);
    $('#tb', s.el).innerHTML = `<div class="team"><div class="trio">${ids.map((id, k) => `<button class="tile" style="${colors(id)};text-align:left" data-sp="${id}">${art(id, true, o.m[k].e && o.m[k].st !== 'none' ? o.m[k].e : undefined)}<span class="role">${ROLE[k]}</span><span class="cap"><span class="nm">${nm(id)}</span></span></button>`).join('')}</div>
      <div class="team-b"><span class="cov" style="--p:${t.s};--c:${t.s >= 68 ? 'var(--good)' : t.s >= 45 ? 'var(--warn)' : 'var(--bad)'}">${t.s}</span><div class="why"><b>${esc(F.info.name)}</b>${SRC[t.src] || ''}${t.games ? `, ${t.games} practice games` : ''}${sc ? `. Beats ${sc.covered} of ${sc.of} common picks` : ''}</div><button class="ico star" id="st" aria-pressed="${!!sv}" aria-label="Star this team">${IC.star}</button></div></div>
      ${t.yt?.by || t.yt?.url ? `<p class="note">Seen from ${esc(t.yt.by || 'a video')}${t.yt.url ? ` · <a href="${esc(t.yt.url)}" target="_blank" rel="noopener">Open video</a>` : ''}</p>` : ''}
      ${sc ? `<div class="panel"><h3>Matchups</h3><p class="sm mut" style="margin:-4px 0 10px">Each strip is one opponent, most common first. Green wins, red loses. Tap one for its name.</p><div class="heat">${ids.map((id, k) => `<div class="hr" role="group" aria-label="${esc(full(id))}">${F.meta.map((m, j) => { const v = F.rows[id][j]; return `<button style="background:${heat(v)}" data-h="${k},${j}" aria-label="${esc(full(m.id))} ${v}"></button>`; }).join('')}</div>`).join('')}</div><p id="hp" class="sm" style="margin-top:10px;min-height:21px"></p>
        ${sc.threats.length ? `<div class="kv"><span>${sc.holes ? 'Hardest opponents' : 'Closest calls'}</span><span>${sc.threats.slice(0, 5).map(x => esc(full(x.id))).join(', ')}</span></div>` : ''}<div class="kv"><span>Easiest opponents</span><span>${sc.wins.slice(0, 5).map(x => esc(full(x.id))).join(', ')}</span></div></div>` : ''}
      <div class="sec"><h2>Movesets</h2><span>★ needs an Elite TM</span></div>${t.m.map((m, k) => { const x = o.m[k]; return `<div class="panel"><div class="row" style="margin-bottom:10px">${x.e && x.st !== 'none' ? orbOf(x.e, m.id) : orb(m.id)}<div class="grow"><b>${nm(m.id)}</b><div class="sm mut">${ROLE[k]}</div></div>${hasBox ? `<span class="tag ${x.st === 'ready' ? 'g' : x.st === 'build' ? 'y' : 'r'}">${x.st === 'ready' ? 'Ready' : x.st === 'build' ? 'Buildable' : 'Missing'}</span>` : ''}</div>
        <div class="moves" data-cm="${k}">${m.mv.map(v => moveRow(m.id, v)).join('')}</div>
        ${x.e ? `<hr><p class="sm">Yours: CP <b class="num">${x.e.cp}</b> ${esc(full(specId(x.e)))}, ${x.e.iv.join('/')}, IV rank <b class="num">${n0(x.rk.rank)}</b>.${x.busy ? ` <span class="warn">It’s finished for ${esc(x.busy)}, so powering it up would spoil it there. Build another one.</span>` : ''}${x.st === 'build' ? ` ${x.steps ? `Evolve${x.ev.known && x.ev.candy ? ` (${x.ev.candy} candy${x.ev.notes.length ? ', ' + esc(x.ev.notes.join(', ')) : ''})` : ''}, then p` : 'P'}ower up to CP ${n0(x.rk.cp)}: ${n0(x.cost.dust)} dust, ${n0(x.cost.candy)} candy${x.cost.xl ? `, ${x.cost.xl} XL` : ''}.` : ''}${sp(m.id).mega ? ' Needs Mega Energy.' : ''}${mvFix(x.e, m.mv)}${x.unknownDate ? ' Check its catch date: this cup needs one from this season.' : ''}</p>` : hasBox && x.over ? `<hr><p class="sm mut">Your CP ${x.over.cp} ${esc(name(x.over.id))} is over the cap or outside the cup’s rules.</p>` : ''}</div>`; }).join('')}
      <div id="sw"></div>
      ${sv ? `<div class="panel"><h3>Your record</h3>${rec(sv).replace('margin:-8px 16px 18px', 'margin:0 0 14px')}<label class="f">Status<select id="ss">${[['try', 'To try'], ['trying', 'Trying'], ['keeper', 'Keeper'], ['dropped', 'Dropped']].map(([k, l]) => `<option value="${k}" ${sv.st === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label class="f" style="margin:0">Notes<textarea id="nt" placeholder="How it plays, what to do on a bad lead">${esc(sv.notes || '')}</textarea></label></div>` : ''}
      <div class="pad" style="display:grid;gap:10px">${owned.length ? `<button class="btn" id="cs">Copy in-game search for ${owned.length === 3 ? 'my three' : `the ${owned.length} I own`}</button>` : ''}<button class="btn" id="sh">Share team</button><a class="btn" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${encodeURIComponent(`pokemon go ${F.info.name} ${ids.map(name).join(' ')} team`)}">Find videos of this team</a></div>`;
    const q = (x, f) => { const e = $(x, s.el); if (e) e.onclick = f; };
    q('#st', async () => { await star(t, F); paint(); }); $$('[data-sp]', s.el).forEach(b => b.onclick = () => openSpecies(b.dataset.sp, F));
    $$('[data-h]', s.el).forEach(b => b.onclick = () => { const [k, j] = b.dataset.h.split(',').map(Number), v = F.rows[ids[k]][j]; $('#hp', s.el).innerHTML = `<b>${esc(full(ids[k]))}</b> ${v > 52 ? '<span class="good">beats</span>' : v < 48 ? '<span class="bad">loses to</span>' : 'ties with'} <b>${esc(full(F.meta[j].id))}</b> (${v})`; });
    $$('[data-res]', s.el).forEach(b => b.onclick = () => logGame(sv, b.dataset.res, paint));
    const ss = $('#ss', s.el); if (ss) ss.onchange = () => { sv.st = ss.value; store.save('teams'); }; const nt = $('#nt', s.el); if (nt) nt.oninput = () => { sv.notes = nt.value; store.save('teams'); };
    q('#cs', () => { const u = f => [...new Set(owned.map(f))].join(','); copy(`${u(e => sp(e.id).dex)}&${u(e => 'cp' + e.cp)}&${u(e => 'hp' + e.hp)}`, 'Copied. Paste it into the Pokémon GO search bar.'); });
    q('#sh', () => share('DexMaster team', `${F.info.name}\n${t.m.map((m, k) => `${ROLE[k]}: ${full(m.id)} (${m.mv.map(mvName).join(', ')})`).join('\n')}`));
    t.m.forEach((m, k) => sim('counts', m.id, m.mv, F.info.cp).then(c => { const el = $(`[data-cm="${k}"]`, s.el); if (!c || !el) return; el.innerHTML = m.mv.map((v, i) => { const x = i ? c.find(y => y.id === v) : null; return moveRow(m.id, v, x ? `${x.counts.slice(0, 3).join('-')} fast moves` : ''); }).join(''); }).catch(() => { }));
    if (sc) { const pool = F.rank.filter(r => F.rows[r.id]).slice(0, 120).map(r => r.id), sw = swaps(F, ids, pool, dexOf, 3), mine = store.box.length ? swaps(F, ids, pool.filter(i => teamOwn(store.box, [i], F.info, store.settings.maxLv).missing === 0), dexOf, 3) : [], all = mine.length ? mine : sw;
      if (all.length) { $('#sw', s.el).innerHTML = `<div class="panel"><h3>Possible upgrades</h3><p class="sm mut" style="margin:-4px 0 6px">${mine.length ? 'From Pokémon you own.' : 'By coverage alone.'} Tap to try one.</p>${all.map((x, i) => `<button class="sp" style="padding:8px 0" data-w="${i}">${orb(x.in)}<span class="t"><b>${nm(x.in)}</b><small>in for ${esc(full(x.out))}</small></span><span class="v good">+${x.gain}</span></button>`).join('')}</div>`;
        $$('[data-w]', s.el).forEach(b => b.onclick = () => { const x = all[+b.dataset.w], n = t.m.map(m => m.id === x.out ? { id: x.in, mv: F.byId.get(x.in).mv } : m), r = assignRoles(F, n.map(m => m.id)); t = { m: r.map(i => n.find(m => m.id === i)), s: scoreTeam(F, r).score, src: 'solver' }; paint(); s.body.scrollTo(0, 0); }); } }
  };
  paint(); return s;
}
export function around(preset, F = S.F) {
  const s = sheet('Build around', `<div class="pad"><label class="f">Pokémon<div id="p"></div></label><button class="sw"><input type="checkbox" id="sh" aria-label="Shadow"> Shadow version</button><button class="sw" ${store.box.length ? '' : 'hidden'}><input type="checkbox" id="mine" aria-label="Only Pokémon I own"> Partners from my box only</button></div><div id="r" style="margin-top:12px"></div>`), id0 = typeof preset === 'string' ? preset : null; let id = id0 && plain(id0);
  const go = () => {
    if (!id) return; const sh = $('#sh', s.el).checked && DB.sp.has(id + '_shadow') ? id + '_shadow' : id, r = $('#r', s.el);
    if (!F.byId.has(sh)) { r.innerHTML = `<p class="note w">${esc(full(sh))} isn’t ranked in ${esc(F.info.name)}. It may not be eligible.</p>`; return; }
    if (!F.rows[sh]) { r.innerHTML = `<p class="note">Working out its matchups…</p>`; sim('matrix', F.info.cp, [{ id: sh, moves: F.byId.get(sh).mv }], F.meta.map(m => ({ id: m.id, moves: F.byId.get(m.id).mv })), 1).then(m => { F.rows[sh] = m[0].map(v => Math.round(v / 10)); go(); }).catch(e => r.innerHTML = `<p class="note w">${esc(e.message)}</p>`); return; }
    const pool = $('#mine', s.el).checked ? ownable() : F.rank.filter(x => x.v >= 60).slice(0, 80).map(x => x.id), l = generate(F, [sh, ...pool], dexOf, { count: 8, seed: 5, must: sh, perSpecies: 2 }).map(ids => ({ m: ids.map(i => ({ id: i, mv: F.byId.get(i).mv })), s: scoreTeam(F, ids).score, src: 'solver' }));
    r.innerHTML = l.length ? l.map((t, i) => card(t, i, F)).join('') : '<p class="note">No legal trio found.</p>'; bindCards(r, l, F);
  };
  picker($('#p', s.el), { value: id0, mega: !!F.info.rules?.mega, onpick: x => { id = x; go(); } });
  $$('.sw', s.el).forEach(b => b.onclick = e => { const i = $('input', b); if (e.target !== i) i.checked = !i.checked; go(); }); if (/_shadow$/.test(id0 || '')) $('#sh', s.el).checked = true; go();
}
export function addSeen(F) {
  const pick = [null, null, null], sh = [false, false, false], opts = [...DB.formats.values()];
  sheet('Add a team I saw', `<div class="pad"><label class="f">Format<select id="f">${opts.map(f => `<option value="${f.id}" ${f.id === F.info.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>${ROLE.map((r, i) => `<label class="f" style="margin-bottom:2px">${r}<div data-p="${i}"></div></label><button class="sw sm" data-s="${i}"><input type="checkbox" aria-label="${r} is Shadow"> Shadow</button>`).join('')}<label class="f" style="margin-top:8px">Creator or source (optional)<input type="text" id="by" placeholder="Channel name"></label><label class="f">Video link (optional)<input type="url" id="url" inputmode="url" placeholder="https://"></label><p class="bad sm" id="er" role="alert" style="min-height:21px"></p><button class="btn pri block" id="sv">Save and grade it</button></div>`, s => {
    $$('[data-p]', s.el).forEach(d => picker(d, { mega: true, onpick: id => pick[+d.dataset.p] = id })); $$('[data-s]', s.el).forEach(b => b.onclick = e => { const i = $('input', b); if (e.target !== i) i.checked = !i.checked; sh[+b.dataset.s] = i.checked; });
    $('#sv', s.el).onclick = async () => {
      const er = m => $('#er', s.el).textContent = m; if (pick.some(p => !p)) return er('Choose all three Pokémon from the list.');
      const fm = await format($('#f', s.el).value), ids = pick.map((p, i) => sh[i] && DB.sp.has(p + '_shadow') ? p + '_shadow' : p);
      if (!legalTeam(ids, dexOf)) return er('A team can’t repeat a species or use two Megas.');
      const out = ids.filter(i => !eligible(sp(i), fm.info.rules, fm.info.cp) || !fm.byId.has(i)); if (out.length) return er(`${out.map(full).join(' and ')} ${out.length > 1 ? 'aren’t' : 'isn’t'} eligible or ranked in ${fm.info.name}.`);
      const need = ids.filter(i => !fm.rows[i]); if (need.length) { er('Simulating…'); const m = await sim('matrix', fm.info.cp, need.map(i => ({ id: i, moves: fm.byId.get(i).mv })), fm.meta.map(x => ({ id: x.id, moves: fm.byId.get(x.id).mv })), 1); need.forEach((i, k) => fm.rows[i] = m[k].map(v => Math.round(v / 10))); }
      const url = $('#url', s.el).value.trim(), t = { u: store.uid(), f: fm.info.id, m: ids.map(i => ({ id: i, mv: fm.byId.get(i).mv })), s: scoreTeam(fm, ids).score, src: 'mine', st: 'try', w: 0, l: 0, at: today(), yt: { by: $('#by', s.el).value.trim(), url: /^https?:\/\//.test(url) ? url : '' } };
      const dup = store.teams.findIndex(x => x.f === t.f && teamKey(x.m.map(m => m.id)) === teamKey(ids)); if (dup >= 0) { store.teams[dup].yt = t.yt; } else store.teams.unshift(t); store.save('teams'); s.close(); toast('Saved to Starred'); openTeam(dup >= 0 ? store.teams[dup] : t, fm);
    };
  });
}
