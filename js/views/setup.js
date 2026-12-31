// The questions Dex needs answered once. Tap an option, type your own, or skip. Answers become notes the trainer can see and
// edit in Ask settings, one per question, so going through it again updates them instead of piling up.
import { $, $$, esc, sheet, toast, dustBar } from '../ui.js';
import { store } from '../store.js';
import { tidy, MEM_MAX } from '../ask.js';
import { touch } from './box.js';
import { readTagList } from '../scan.js';
const SUGGEST = ['Battle', 'Raid', 'Shiny', 'Shadow', '4*', 'Lucky', 'Costume', 'Background', 'Best buddy', 'Mega', 'XXL', 'Trade', 'Sort later'];
/* Most tags mean “I care about this one”. Labels for sorting and battling don't: the app judges those itself. */
export const keepTag = n => !/^(battle|pvp|gbl|great|ultra|master)$|sort|later|trade|distance|transfer|clear|delete|trash|dupe/i.test(n.trim());
const addTag = (n, c) => { n = n.replace(/[<>\[\]]/g, '').trim().slice(0, 24); if (!n || /^remote trade$/i.test(n) || store.settings.tags.some(t => t.n.toLowerCase() === n.toLowerCase())) return false; store.settings.tags.push({ n, ...(c ? { c } : {}), keep: keepTag(n) ? 1 : 0 }); return true; };

/* k: note key, n: how the note starts, m: may pick several, o: options, own: placeholder for typing */
export const QS = [
  { k: 'name', q: 'What should Dex call you?', n: 'Name', own: 'Your name or trainer name' },
  { k: 'level', q: 'What’s your trainer level?', n: 'Trainer level', range: [1, 80, 50], sub: 'And your team', m2: ['Mystic', 'Valor', 'Instinct'], n2: 'on Team' },
  { k: 'goals', q: 'What are you playing for?', n: 'Main goals', m: 1, o: ['Winning in Battle League', 'Raids', 'Shiny hunting', 'Perfect IVs', 'Lucky trades', 'Filling the Pokédex', 'Max Battles', 'Beating Team Rocket', 'Just for fun'], own: 'Something else' },
  { k: 'leagues', q: 'Which leagues do you battle in?', n: 'Battles in', m: 1, o: ['Great League', 'Ultra League', 'Master League', 'Cups', 'Whatever is on', 'I don’t battle'], own: 'Anything to add' },
  { k: 'rank', q: 'How far do you usually get?', n: 'Battle League level', o: ['New to it', 'Under rank 20', 'Ace', 'Veteran', 'Expert', 'Legend'], own: 'Your rating, or what holds you back' },
  { k: 'style', q: 'What kind of team feels right?', n: 'Likes teams that are', m: 1, o: ['Easy to play', 'Bulky and safe', 'Hard-hitting', 'Unusual, not the ones everyone runs', 'Cheap to build', 'Built around my favorites'], own: 'Pokémon you love, or never want to use' },
  { k: 'dust', q: 'What have you got to spend?', n: 'Items', dust: 1, sub: 'Things you have plenty of', m: 1, o: ['Rare Candy', 'Rare Candy XL', 'Elite Fast TMs', 'Elite Charged TMs', 'Golden Bottle Caps', 'Not much'], own: 'Such as 3 Elite Charged TMs' },
  { k: 'keep', q: 'What should never be suggested for transfer?', n: 'Never transfer', m: 1, o: ['Shinies', 'Luckies', 'Legendaries and Mythicals', 'My only copy of something', 'Costumes and special backgrounds', 'Perfect IVs', 'Shadows', 'Best buddies'], own: 'Anything else you keep' },
  { k: 'tags', q: 'Which tags do you use in the game?', tags: 1 },
  { k: 'raids', q: 'How do you raid?', n: 'Raids', m: 1, o: ['With a local group', 'Remote Raid Passes', 'Mostly alone', 'With a friend or two', 'Hardly ever'], own: 'Anything to add' },
  { k: 'play', q: 'Where and how much do you play?', n: 'Plays', m: 1, o: ['In a city', 'In a suburb', 'Somewhere rural', 'Every day', 'Weekends and events', 'A few minutes at a time', 'Free to play', 'Buys passes or tickets'], own: 'Anything to add' },
  { k: 'now', q: 'What are you working on right now?', n: 'Working on', long: 1, own: 'A trade, a Pokémon you’re building, a friend you trade with, an event you’re getting ready for' },
  { k: 'answers', q: 'How do you like your answers?', n: 'Likes answers', m: 1, o: ['Short and straight to the point', 'With the reasons', 'Step by step', 'With more than one option'], own: 'Anything to add' }
];
const parse = (q, t) => { const v = t.replace(new RegExp('^' + q.n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':?\\s*', 'i'), ''), on = (q.o || []).filter(o => v.toLowerCase().includes(o.toLowerCase())); let own = v; on.forEach(o => { own = own.replace(new RegExp(o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ''); }); return { on, own: own.replace(/^[,;.\s]+|[,;\s]+$/g, '').replace(/(,\s*){2,}/g, ', ') }; };
export const answered = () => QS.filter(q => q.tags ? store.settings.tags.length : store.mem.some(m => m.k === q.k)).length;
export function openSetup(done, at) {
  let i = Math.max(0, QS.findIndex(q => q.k === at)); const A = {}; for (const q of QS) { const m = store.mem.find(m => m.k === q.k); if (q.range) { const x = m?.t.match(/(\d+)/), y = m?.t.match(/Mystic|Valor|Instinct/); A[q.k] = { v: x ? +x[1] : q.range[2], on: y ? [y[0]] : [], hit: !!m }; } else A[q.k] = m ? parse(q, m.t) : { on: [], own: '' }; if (q.tags) A[q.k] = { on: [], own: '' }; }
  if (!store.mem.some(m => m.k === 'name')) { const old = store.mem.map(m => m.t.match(/^name:?\s+(?:is\s+)?(.{1,24})$/i)?.[1]).filter(Boolean).pop(); if (old) A.name.own = old; }
  const s = sheet('Tell Dex how you play', '<div id="qb"></div>', () => { }), box = $('#qb', s.el);
  s.onclose = () => { put(); done?.(); };
  function note(q) { const a = A[q.k]; if (q.tags) return ''; if (q.range) return a.hit ? `${q.n} ${a.v}${a.on[0] ? `, ${q.n2} ${a.on[0]}` : ''}` : ''; const l = [...a.on, a.own.replace(/\s+/g, ' ').trim()].filter(Boolean); return l.length ? tidy(`${q.n}: ${l.join(', ')}`) : ''; }
  function put() { // each answer is saved as soon as you move on, so closing early keeps what you've said
    for (const q of QS) { if (q.tags) continue; const t = note(q), at = store.mem.findIndex(m => m.k === q.k); if (!t) { if (at >= 0) store.mem.splice(at, 1); continue; } if (at >= 0) { if (store.mem[at].t !== t) store.mem[at] = { ...store.mem[at], t, at: Date.now() }; } else { if (q.k === 'name') store.mem = store.mem.filter(m => !/^name:?\s/i.test(m.t)); if (store.mem.length >= MEM_MAX) { const d = store.mem.findIndex(m => !m.me && !m.k); if (d < 0) { toast(`Dex can hold ${MEM_MAX} notes. Remove one in Ask settings first`); break; } store.mem.splice(d, 1); } store.mem.push({ id: store.uid(), t, at: Date.now(), me: 1, k: q.k }); } }
    const kp = A.keep.on; if (kp.length) { store.settings.protect = kp.some(x => /Luck|Legend/.test(x)); store.settings.keepOnly = kp.some(x => /only copy/.test(x)); store.settings.shiny = kp.some(x => /Shin|Costume/.test(x)); store.save('settings'); touch(); } store.save('mem');
  }
  function tagStep() {
    const T = store.settings.tags, left = SUGGEST.filter(n => !T.some(t => t.n.toLowerCase() === n.toLowerCase())); $('#tg', box).innerHTML = `<label class="btn pri block">Read them from screenshots<input type="file" id="tf" accept="image/*" multiple hidden></label><p class="sm mut" style="margin:9px 0 14px">In the game, open any Pokémon, tap the menu, then Tag, and screenshot the list. Scroll and take more if it’s long.</p>${T.length ? `<p class="sm" style="margin-bottom:9px"><b>Tap a tag to change it.</b> Filled tags mean never transfer.</p><div class="picks">${T.map((t, k) => `<span class="tagc"><button class="chip" data-t="${k}" aria-pressed="${!!t.keep}">${t.c ? `<i style="background:${esc(t.c)}"></i>` : ''}${esc(t.n)}</button><button class="tx" data-tx="${k}" aria-label="Remove ${esc(t.n)}">×</button></span>`).join('')}</div>` : ''}<form id="ta" class="row" style="margin-top:14px"><input type="text" id="tn" class="grow" placeholder="Type a tag" autocomplete="off" maxlength="24"><button class="btn small">Add</button></form>${left.length ? `<p class="sm mut" style="margin:14px 0 8px">Common ones</p><div class="picks">${left.map(n => `<button class="chip" data-s="${esc(n)}">+ ${esc(n)}</button>`).join('')}</div>` : ''}`;
    const sv = () => { store.save('settings'); touch(); tagStep(); }; $$('[data-t]', box).forEach(b => b.onclick = () => { const t = T[+b.dataset.t]; t.keep = t.keep ? 0 : 1; sv(); }); $$('[data-tx]', box).forEach(b => b.onclick = () => { T.splice(+b.dataset.tx, 1); sv(); }); $$('[data-s]', box).forEach(b => b.onclick = () => { addTag(b.dataset.s); sv(); });
    $('#ta', box).onsubmit = e => { e.preventDefault(); if (addTag($('#tn', box).value)) sv(); }; $('#tf', box).onchange = async e => { const fs = [...e.target.files]; e.target.value = ''; if (!fs.length) return; const b = $('#tf', box).closest('.btn'); b.firstChild.textContent = 'Reading…'; let n = 0; try { for (const f of fs) for (const t of await readTagList(f)) if (addTag(t.n, t.c)) n++; } catch (x) { toast(x.message || 'Couldn’t read that screenshot'); } sv(); toast(n ? `${n} tags added` : 'No new tags found'); };
  }
  function draw() {
    const q = QS[i], a = A[q.k], last = i === QS.length - 1, opts = q.o || q.m2;
    box.innerHTML = `<div class="prog" style="margin:0 16px 16px" role="progressbar" aria-valuemin="0" aria-valuemax="${QS.length}" aria-valuenow="${i + 1}"><i style="width:${(i + 1) / QS.length * 100}%"></i></div><div class="pad"><h3 class="qh">${esc(q.q)}</h3>
      ${q.range ? `<label class="iv lvl"><input type="range" min="${q.range[0]}" max="${q.range[1]}" value="${a.v}" style="--p:${(a.v - q.range[0]) / (q.range[1] - q.range[0]) * 100}%" id="rg" aria-label="${esc(q.q)}"><output>${a.v}</output></label>` : ''}${q.tags ? '<div id="tg"></div>' : ''}${q.dust ? '<div id="ds" style="margin-bottom:16px"></div>' : ''}${q.sub ? `<p class="sm mut" style="margin:6px 0 10px">${q.sub}</p>` : q.m ? '<p class="sm mut" style="margin:-6px 0 12px">Pick as many as you like.</p>' : ''}
      ${opts ? `<div class="picks">${opts.map((o, k) => `<button class="chip" data-o="${k}" aria-pressed="${a.on.includes(o)}">${esc(o)}</button>`).join('')}</div>` : ''}${q.own ? `<label class="f" style="margin-top:14px">${opts ? 'Or in your own words' : ''}${q.long ? `<textarea id="ow" rows="3" placeholder="${esc(q.own)}">${esc(a.own)}</textarea>` : `<input type="text" id="ow" placeholder="${esc(q.own)}" value="${esc(a.own)}" autocomplete="off">`}</label>` : ''}
      <div class="g2" style="margin-top:18px"><button class="btn" id="bk" ${i ? '' : 'disabled'}>Back</button><button class="btn pri" id="nx">${last ? 'Done' : 'Next'}</button></div><p class="sm mut ctr" style="margin-top:12px">${i + 1} of ${QS.length}. Skip anything you like. Answers stay on this phone and go along with your questions to Dex.</p></div>`;
    $$('[data-o]', box).forEach(b => b.onclick = () => { const o = opts[+b.dataset.o], on = a.on.includes(o); if (q.m) a.on = on ? a.on.filter(x => x !== o) : [...a.on, o]; else a.on = on ? [] : [o]; if (q.range) a.hit = true; $$('[data-o]', box).forEach(x => x.setAttribute('aria-pressed', a.on.includes(opts[+x.dataset.o]))); });
    const rg = $('#rg', box); if (rg) rg.oninput = () => { a.v = +rg.value; a.hit = true; rg.style.setProperty('--p', (a.v - q.range[0]) / (q.range[1] - q.range[0]) * 100 + '%'); rg.nextElementSibling.textContent = a.v; }; const ow = $('#ow', box); if (ow) { ow.oninput = () => { a.own = ow.value; }; ow.onkeydown = e => { if (e.key === 'Enter' && !q.long) { e.preventDefault(); $('#nx', box).click(); } }; }
    if (q.tags) tagStep(); if (q.dust) dustBar($('#ds', box), store.settings.dust, v => { store.settings.dust = v; store.save('settings'); }, store.bag(), (k, v) => store.setBag(k, v));
    $('#bk', box).onclick = () => { put(); i--; draw(); }; $('#nx', box).onclick = () => { put(); if (last) { s.close(); toast('Dex is up to speed'); return; } i++; draw(); s.body.scrollTo(0, 0); };
  }
  draw();
}
