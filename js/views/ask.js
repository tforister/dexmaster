// Ask: Dex, the coach. With a key (Claude, or Google's free tier) it answers here and remembers what you tell it.
// Without one, or when the AI can't be reached, it shows what the app already knows.
import { DB, load, name, full, rotationsNow, short } from '../db.js';
import { $, $$, esc, orb, sheet, copy, toast, confirmSheet, IC, dustBar, dustText, n0, giveFile, orbOf } from '../ui.js';
import { store } from '../store.js';
import { loadGuide, facts, G } from '../guide.js';
import { ask, md, plainText, checkKey, keyFor, pickModel, MODELS, handoff, claudeLink, coachFile, applyNotes, noteList, MEM_MAX, AskError } from '../ask.js';
import { evalBox } from './box.js';
import { bestTeams, oddTeams } from './battle.js';
import { openSetup, answered, QS } from './setup.js';
import { way, unlock, listen, speak, hush, canSpeak } from '../voice.js';
import { openSpecies } from './species.js';
import { partyFor } from './party.js';
import { specId, teamOwn } from '../boxlogic.js';

const GEAR = '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>', SEND = '<svg viewBox="0 0 24 24"><path d="M12 19V6M6 12l6-6 6 6"/></svg>', STOP = '<svg viewBox="0 0 24 24"><rect x="7.500" y="7.500" width="9" height="9" rx="1.500" fill="currentColor"/></svg>';
const MIC = '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0013 0M12 18v3"/></svg>', TALK = '<svg viewBox="0 0 24 24"><path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/></svg>';
let root, live = null, busy = null, draft = '', off = [];
const ctx = () => ({ box: store.box, ev: store.box.length ? evalBox() : null, settings: store.settings, teams: bestTeams, odd: oddTeams, starred: store.teams, mem: store.mem, here });
const on = () => !!keyFor(store.ai), myName = () => (store.mem.map(m => m.t.match(/^name:?\s+(?:is\s+)?(.{1,24})$/i)?.[1]).filter(Boolean).pop() || '').trim();
const month = () => new Date().toISOString().slice(0, 7), spent = () => store.ai.m === month() ? store.ai.usd : 0;
const cents = v => v < .0095 ? `${Math.max(.1, v * 100).toFixed(1)}¢` : v < 1 ? `${Math.round(v * 100)}¢` : `$${v.toFixed(2)}`;
const keep = t => { store.chat.push(t); if (store.chat.length > 40) store.chat.splice(0, store.chat.length - 40); store.save('chat'); };

/* Asked from the page of a Pokémon they own: Dex gets that exact copy, with the likely questions one tap away. */
let here = null, fresh = false;
export function aboutMine(e) { here = e.u; fresh = true; draft = `About my ${full(specId(e))}, CP ${e.cp}: `; if (location.hash === '#ask') dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = 'ask'; }
function mine(e) {
  const r = evalBox().res.get(e.u) || {}, it = `my ${full(specId(e))}, CP ${e.cp}`, l = [['What should I do with it next?', `What should I do next with ${it}?`], r.job?.miss?.length ? ['How do I get the attacks it needs?', `How do I get the attacks that ${it}, still needs?`] : ['Are its attacks right?', `Does ${it}, have the right attacks?`], ['Which team does it fit in?', `Which battle team should I put ${it}, in?`], r.raid ? ['Which raids is it good for?', `Which raid bosses is ${it}, good against?`] : ['Is it worth keeping?', `Is ${it}, worth keeping, and why?`]];
  const el = document.createElement('div'); el.className = 'hello'; el.innerHTML = `<p class="dex">Dex</p><p class="hi">What do you want to know about your ${esc(full(specId(e)))}, CP ${e.cp}? Tap one, or finish the question below.</p><div class="rows try">${l.map(([t, x]) => `<button class="sp" data-q="${esc(x)}">${orbOf(e)}<span class="t"><b>${esc(t)}</b></span></button>`).join('')}</div>`; $('#th', root).append(el);
  $$('[data-q]', el).forEach(b => b.onclick = () => { const q = $('#q', root); q.value = draft = ''; q.style.height = 'auto'; face(); send(b.dataset.q); }); requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }));
}
export function about(id) { draft = `About ${full(id)}: `; if (location.hash === '#ask') { const i = $('#q', root); i.value = draft; i.focus(); } else location.hash = 'ask'; }
export default {
  async show(el, arg) {
    root = el; await loadGuide(); const raids = await load('raids.json').catch(() => []);
    el.innerHTML = `<div class="ask"><header class="field slim"><h1>Ask</h1><p class="sub" id="st"></p></header><div id="th" aria-live="polite"></div></div><div class="askbar2" id="bar"><b>Dex</b></div><button class="askset" id="set" aria-label="Ask settings">${GEAR}</button>
    <form class="composer" id="fm"><div id="db" hidden></div><div class="cline"><button type="button" class="micb" id="mic" aria-label="Speak your question">${MIC}</button><textarea id="q" rows="1" placeholder="Ask Dex anything" aria-label="Your question" enterkeyhint="send"></textarea><button class="send" id="go" aria-label="Send">${SEND}</button></div><div class="cbar"><button type="button" class="pill" id="du" aria-expanded="false"></button></div></form>`;
    status(); store.chat.forEach(t => $('#th', el).append(turn(t))); if (busy) $('#th', el).append(live); if (store.chat.length || busy) requestAnimationFrame(() => $('.turn:last-child', el)?.scrollIntoView({ block: 'start' })); const own = fresh && store.box.find(e => e.u === here); fresh = false; if (own && !busy) mine(own); else if (!busy && Date.now() - (store.chat.at(-1)?.at || 0) > 6 * 36e5) hello(raids);
    const q = $('#q', el), grow = () => { q.style.height = 'auto'; q.style.height = Math.min(140, q.scrollHeight + 2) + 'px'; face(); };
    const du = $('#du', el), db = $('#db', el), dt = () => { du.innerHTML = `<i></i>${store.settings.dust == null ? 'Set your Stardust' : dustText(store.settings.dust) + ' Stardust'}`; }; dt(); du.onclick = () => { db.hidden = !db.hidden; du.setAttribute('aria-expanded', !db.hidden); if (!db.hidden) dustBar(db, store.settings.dust, v => { store.settings.dust = v; store.save('settings'); dt(); }, store.bag(), (k, v) => store.setBag(k, v)); };
    $('#mic', el).onclick = dictate; q.value = draft; if (draft) { requestAnimationFrame(() => { grow(); if (!own) q.focus(); }); }
    q.oninput = () => { draft = q.value; grow(); }; q.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#fm', el).requestSubmit(); } };
    $('#fm', el).onsubmit = e => { e.preventDefault(); if (busy) return busy.abort(); const t = q.value.trim(); if (!t) return on() || way(store.ai) === 'live' ? talk() : q.focus(); q.value = draft = ''; grow(); q.blur(); send(t); };
    $('#set', el).onclick = setup; face();
    /* Once the header has scrolled away, a slim bar keeps the settings button clear of the chat. */
    const hd = $('.ask .field', el), pin = () => $('#bar', el)?.classList.toggle('on', scrollY > hd.offsetHeight - 70); addEventListener('scroll', pin, { passive: true }); pin(); setTimeout(() => { off.push(() => removeEventListener('scroll', pin)); });
    if (arg?.startsWith('setup')) openSetup(() => status(), arg.split('~')[1]); if (arg?.startsWith('raid~') && DB.sp.has(arg.slice(5))) { history.replaceState(null, '', '#ask'); send(`Who should I bring to a ${full(arg.slice(5))} raid, and what should I change first?`); }
    /* Keep the box above the iPhone keyboard. */
    const vv = visualViewport, move = () => { const k = innerHeight - vv.height - vv.offsetTop, on = k > 120; document.documentElement.classList.toggle('kb', on); $('#fm', root)?.style.setProperty('--kb', on ? k + 'px' : '0px'); };
    if (vv) { vv.addEventListener('resize', move); vv.addEventListener('scroll', move); off = [() => { vv.removeEventListener('resize', move); vv.removeEventListener('scroll', move); document.documentElement.classList.remove('kb'); }]; }
  },
  leave() { off.forEach(f => f()); off = []; endTalk?.(); ear?.cancel(); ear = null; hush(); }
};
function status() { const s = $('#st', root); if (!s) return; const A = store.ai; s.textContent = !on() ? `Knows the rules, this week’s game${store.box.length ? ` and your ${store.box.length.toLocaleString('en-US')} Pokémon` : ''}` : A.by === 'google' ? 'Dex is running free on Google' : `${spent() ? cents(spent()) + ' used this month' : 'Nothing used this month'}`; }
/* The hello is written by the app, so opening Ask costs nothing. */
async function hello(raids) {
  const h = new Date().getHours(), T = Date.now(), nm = myName(), ev = (await load('events.json').catch(() => [])).filter(e => /spotlight|community|raid-hour|raid-day/.test(e.type) && Date.parse(e.end) > T).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0], b = raids.find(r => /5/.test(r.tier) && r.id) || raids.find(r => /Mega/.test(r.tier) && r.id), best = b && store.box.length ? partyFor(b.id, 1)[0] : null;
  const st = ev && Date.parse(ev.start), near = ev && st - T < 6 * 864e5, at = near && new Date(st).toLocaleString('en-US', { ...(st - T < 864e5 && new Date(st).getDate() === new Date().getDate() ? {} : { weekday: 'long' }), hour: 'numeric', ...(new Date(st).getMinutes() ? { minute: '2-digit' } : {}) });
  const line = [near && (st <= T ? `${ev.name} is on right now.` : `${ev.name} starts ${/^\d/.test(at) ? 'today at ' : ''}${at}.`), best && `${b.name} is in raids, and your ${full(best.id)} is the one to bring.`].filter(Boolean).slice(0, 2).join(' ');
  const { cur, next } = rotationsNow(), f = (cur || next[0])?.formats.find(x => DB.formats.has(x)), fuse = G.fuse.find(x => store.box.some(e => e.id === x.from)) || G.fuse[2];
  const l = [f && `Which team should I run in ${short(f).replace(/^(Great|Ultra|Master)( \(Mega\))?$/, '$1 League$2')}?`, b && `What are my best counters for ${b.name}?`, 'What should I spend my Stardust on next?', store.chat.length ? 'What’s on this week?' : `What do I need to do before I fuse ${name(fuse.from)}?`].filter(Boolean), el = document.createElement('div'), box = $('#th', root); if (!box || busy) return; el.className = 'hello';
  el.innerHTML = `<div class="meet"><img src="icons/dex.webp" alt="Dex, a robot made from an old field guide, waving"><p class="hi">${h < 5 ? 'Still up' : h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening'}${nm ? ', ' + esc(nm) : ''}. ${esc(line)}</p></div>${answered() < 4 ? `<button class="btn block tellme" data-setup>Tell Dex how you play</button>` : ''}<div class="rows try">${l.map(x => `<button class="sp" data-q="${esc(x)}"><span class="t"><b>${esc(x)}</b></span></button>`).join('')}</div>`; box.append(el); $$('[data-q]', el).forEach(x => x.onclick = () => send(x.dataset.q)); $$('[data-setup]', el).forEach(x => x.onclick = () => openSetup(() => { if (answered() >= 4) x.remove(); })); if (store.chat.length) el.scrollIntoView({ block: 'start' });
}
/* ---------- one exchange ---------- */
/* A team with a button straight into Battle. */
const teamLink = t => { const f = DB.formats.get(t.f); if (!f || t.ids.length !== 3) return ''; const o = store.box.length ? teamOwn(store.box, t.ids, f, store.settings.maxLv) : null; return `<a class="tl" href="#battle-${esc(t.f)}~${t.ids.map(esc).join()}"><span class="tl-m">${t.ids.map((i, k) => o?.m[k].e ? orbOf(o.m[k].e, i) : orb(i)).join('')}</span><span class="t"><b>${t.ids.map(i => esc(name(i))).join(', ')}</b><small>${o ? (o.missing ? `${o.missing} missing` : o.ready === 3 ? 'You have all three, ready' : `You have all three, ${dustText(o.dust)} dust to finish`) : esc(f.name)}</small></span><span class="tl-g">Open</span></a>`; };
const raidLink = b => { if (!DB.sp.has(b) || !store.box.length) return ''; const l = partyFor(b); return l.length ? `<a class="tl" href="#raids-boss~${esc(b)}"><span class="tl-m">${l.slice(0, 3).map(x => orbOf(x.e, x.id)).join('')}</span><span class="t"><b>Raid team for ${esc(full(b))}</b><small>${esc(l.slice(0, 3).map(x => name(x.id)).join(', '))}${l.length > 3 ? ` and ${l.length - 3} more` : ''}</small></span><span class="tl-g">Open</span></a>` : ''; };
const copyRows = l => l.map((c, i) => `<div class="row cpr"><div class="code grow">${esc(c.s)}</div><button class="btn small" data-str="${esc(c.s)}">Copy ${c.n}</button></div>`).join('');
const askBtns = l => l?.length ? `<div class="asks">${l.map(x => `<button data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : '';
const factCard = (c, i, l) => { const body = `${c.raids ? c.raids.map(raidLink).join('') : ''}${c.teams ? c.teams.map(teamLink).join('') : (c.raids && !c.keepRows ? [] : c.rows || []).map(r => `<div class="kv"><span>${esc(r[0])}</span><span>${esc(r[1])}</span></div>`).join('')}${c.copy?.length ? copyRows(c.copy) : ''}${askBtns(c.asks)}${c.list?.length ? `<ul>${c.list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${c.link ? `<a class="btn block" style="margin-top:8px" href="${c.link[0]}">${esc(c.link[1])}</a>` : ''}${srcs(c.src)}${c.id ? `<button class="lnk" data-o="${c.id}">Open ${esc(name(c.id))}</button>` : ''}`; return `<details class="fc" ${i || l.length > 2 ? '' : 'open'}><summary>${c.id ? orb(c.id) : ''}<span class="t"><b>${esc(c.t)}</b>${c.lead ? `<span class="lead">${esc(c.lead)}</span>` : ''}</span></summary><div class="fc-b">${body}</div></details>`; };
const srcs = s => s?.length ? `<div class="srcs">${s.slice(0, 8).map(([t, u], i) => /^https:\/\//.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t.length > 58 ? t.slice(0, 56) + '…' : t)}</a>` : '').join('')}</div>` : '';
const number = s => (s || []).map(([t, u], i) => [`${i + 1}. ${t}`, u]);
const factsHtml = t => `<div class="facts">${t.cards.length ? `<p class="from">From the app’s own data</p>${t.cards.map(factCard).join('')}` : t.err ? '' : '<p>The app’s own data doesn’t cover that one.</p>'}<div class="next"><a class="btn ${t.err ? '' : 'pri'} block" data-cl href="${esc(claudeLink(t.pass))}" target="_blank" rel="noopener noreferrer">Ask the Claude app</a><p class="sm mut">Opens Claude with your question and these facts, on your normal plan. They’re copied too, so paste if the box is empty.</p>${on() ? '' : '<button class="btn block" data-set>Chat with Dex in here</button>'}</div></div>`;
function turn(t) {
  const d = document.createElement('div'); d.className = 'turn';
  const said = t.err ? `<p class="err">${esc(t.err)}</p><div class="acts"><button class="btn" data-again>Try again</button><button class="btn" data-set>Ask settings</button></div>` : t.a ? `<p class="dex">Dex</p><div class="md">${md(t.a, t.src)}</div>${(t.notes || []).map(n => `<p class="sm mut">${esc(n)}</p>`).join('')}${t.kept?.length ? `<p class="kept"><span>Remembered: ${t.kept.map(k => esc(k.t)).join('. ')}</span><button class="lnk" data-undo>Undo</button></p>` : ''}${(t.raids || []).map(raidLink).join('')}${(t.teams || []).map(teamLink).join('')}${t.copy?.length ? `<div class="cps">${copyRows(t.copy)}<a class="lnk" href="#box-clean">See them all in the clean-up tool</a></div>` : ''}${t.ids?.length && !t.teams?.length && !t.raids?.length ? `<div class="seen">${t.ids.map(i => `<button data-o="${esc(i)}">${orb(i)}<span>${esc(name(i))}</span></button>`).join('')}</div>` : ''}${srcs(number(t.src))}${askBtns(t.asks)}<div class="foot"><span>${t.usd ? cents(t.usd) : t.free ? 'Free' : ''}</span><span>${t.deep || !on() ? '' : '<button class="lnk" data-deep>Dig deeper</button>'}${canSpeak() ? '<button class="lnk" data-say>Listen</button>' : ''}<button class="lnk" data-cp>Copy</button></span></div>` : '';
  d.innerHTML = `<p class="me">${esc(t.q)}</p><div class="ans">${said}${t.cards ? factsHtml(t) : ''}</div>`;
  $$('[data-o]', d).forEach(b => b.onclick = () => openSpecies(b.dataset.o)); const act = (s, f) => $$(s, d).forEach(b => b.onclick = f);
  act('[data-cp]', () => copy(plainText(t.a))); $$('[data-str]', d).forEach(b => b.onclick = () => copy(b.dataset.str, 'Copied. Paste it into the game’s search bar.')); $$('[data-q]', d).forEach(b => b.onclick = () => send(b.dataset.q));
  act('[data-say]', async e => { const b = e.currentTarget; if (b.dataset.on) { hush(); return; } b.dataset.on = 1; b.textContent = 'Stop'; await speak(t.a); delete b.dataset.on; b.textContent = 'Listen'; }); act('[data-set]', setup); act('[data-cl]', () => { navigator.clipboard?.writeText(t.pass).then(() => toast('Question copied')).catch(() => { }); }); act('[data-again]', () => { drop(t); d.remove(); send(t.q); });
  act('[data-deep]', () => { if (busy) return; send(t.q, { deep: true, was: t, el: d }); }); act('[data-undo]', () => { store.mem = store.mem.filter(m => !t.kept.some(k => k.id === m.id)); store.save('mem'); delete t.kept; store.save('chat'); d.replaceWith(turn(t)); toast('Forgotten'); }); return d;
}
const drop = t => { const i = store.chat.indexOf(t); if (i >= 0) { store.chat.splice(i, 1); store.save('chat'); } };
async function send(q, { deep = false, was = null, el: old = null } = {}) {
  if (busy) return; hush(); $$('.hello', root).forEach(x => x.remove()); const box = $('#th', root), A = store.ai, C = ctx(), own = async t => { const cards = await facts(q, store.box, C.ev, bestTeams, store.settings, oddTeams, C.here); return { ...t, cards, pass: await handoff(q, C, cards) }; };
  const put = async t => { t = await own(t); t.at = Date.now(); keep(t); const el = turn(t); box.append(el); el.scrollIntoView({ block: 'start' }); return t; };
  if (!on()) return put({ q }); if (A.by !== 'google' && A.cap && spent() >= A.cap) return put({ q, err: `You’ve reached the $${A.cap} monthly limit you set. Raise it in Ask settings, or use the free answer below.` });
  const el = document.createElement('div'); el.className = 'turn'; el.innerHTML = `<p class="me">${esc(q)}</p><div class="ans"><p class="dex">Dex</p><div class="md"></div><p class="wait"><i></i><span>${deep ? 'Taking a closer look' : 'On it'}</span></p></div>`; old ? old.replaceWith(el) : box.append(el); el.scrollIntoView({ block: 'start' }); live = el;
  busy = new AbortController(); const go = face; go();
  const history = store.chat.filter(t => t.a && t !== was).map(t => ({ q: t.q, a: plainText(t.a) })); let frame = 0, cur = null, t;
  try {
    const r = await ask({ q, history, ctx: C, ai: A, deep, signal: busy.signal, on: { status: s => { $('.wait span', el).textContent = s; }, spend: c => { const m = month(); A.usd = (A.m === m ? A.usd : 0) + c; A.m = m; store.save('ai'); status(); }, text: x => { cur = x; frame ||= requestAnimationFrame(() => { frame = 0; $('.md', el).innerHTML = md(cur.a, cur.src); el.classList.toggle('on', !!cur.a.trim()); }); } } });
    if (r.add.length || r.drop.length) { store.mem = applyNotes(store.mem, r); store.save('mem'); }
    t = { q, a: r.a || 'Got it.', src: r.src, ids: r.ids, notes: r.notes, usd: r.usd + (was?.usd || 0), at: Date.now(), ...(deep ? { deep: 1 } : {}), ...(r.add.length ? { kept: r.add } : {}), ...(r.asks?.length ? { asks: r.asks } : {}), ...(r.teams?.length ? { teams: r.teams } : {}), ...(r.raids?.length ? { raids: r.raids } : {}), ...(r.copy?.length ? { copy: r.copy } : {}), ...(A.by === 'google' ? { free: 1 } : {}) }; if (was) drop(was); keep(t);
  } catch (e) {
    if (!(e instanceof AskError) && e.name !== 'AbortError') console.error(e); if (e.name === 'AbortError') t = was || { q, err: 'Stopped.' };
    else { t = { q, err: e instanceof AskError ? e.message : 'Something went wrong while answering. Try again.', at: Date.now() }; if (was) { toast(t.err); t = was; } else t = await own(t).catch(() => t); } // the app's own answer still shows when the AI can't be reached
  }
  cancelAnimationFrame(frame); busy = live = null; go(); status(); const nu = turn(t); el.replaceWith(nu); if (t.cards) nu.scrollIntoView({ block: 'start' }); if (store.settings.talk && !endTalk && t.a) speak(t.a); return t;
}
/* The round button: send when there's text, stop while Dex is answering, talk when the box is empty. */
function face() { const b = $('#go', root), q = $('#q', root); if (!b) return; const can = on() || way(store.ai) === 'live', m = busy ? ['Stop', STOP] : q.value.trim() || !can ? ['Send', SEND] : ['Talk with Dex', TALK]; if (b.getAttribute('aria-label') !== m[0] || !b.dataset.f) { b.innerHTML = m[1]; b.setAttribute('aria-label', m[0]); b.dataset.f = 1; } }
/* ---------- voice ---------- */
let ear = null, endTalk = null;
/* Microphone button: your words land in the box, so you can fix them before sending. */
async function dictate() {
  const m = $('#mic', root), q = $('#q', root); if (ear) return ear.stop(); hush(); if (way(store.ai) === 'keyboard') { q.focus(); return toast('Tap the microphone on your keyboard to talk'); }
  unlock(store.ai); const had = q.value.trim(), fill = t => { q.value = draft = [had, t].filter(Boolean).join(' '); q.dispatchEvent(new Event('input')); }; m.classList.add('on'); m.setAttribute('aria-label', 'Finish speaking'); q.placeholder = 'Listening. Tap to finish';
  ear = listen({ ai: store.ai, onpartial: fill, onlevel: v => m.style.setProperty('--v', v), onheard: () => { q.placeholder = 'Writing it down'; } }); const mine = ear;
  try { const t = await mine.done; if (t) fill(t); else if (root.contains(m)) toast('Didn’t catch that'); } catch (e) { toast(e.message); if (way(store.ai) === 'keyboard') q.focus(); } finally { if (ear === mine) ear = null; m.classList.remove('on'); m.setAttribute('aria-label', 'Speak your question'); q.placeholder = 'Ask Dex anything'; }
}
/* A spoken conversation: listen, answer out loud, listen again, until you end it. */
async function talk() {
  if (endTalk || busy) return; ear?.cancel(); ear = null;
  if (way(store.ai) === 'keyboard') return sheet('Talk with Dex', `<div class="pad" style="display:grid;gap:12px"><p>This browser won’t let a web app listen. Two ways around it:</p><p><b>Add a free Google key</b> in Ask settings. DexMaster then records your question itself and Google writes it down.</p><p><b>Use your keyboard’s microphone.</b> Tap the question box, then the microphone key, and turn on “Read answers out loud” in Ask settings.</p><button class="btn pri" id="as">Ask settings</button></div>`, s => { $('#as', s.el).onclick = () => { s.close(); setup(); }; });
  unlock(store.ai); let run = true, quiet = 0; const f = $('#fm', root), b = document.createElement('div'); b.className = 'talk'; b.innerHTML = `<button type="button" class="orbt" aria-label="Done speaking"><i></i></button><div class="grow" role="status"><b></b><span></span></div><button type="button" class="btn small" id="et">End</button>`; f.classList.add('talking'); f.append(b);
  const say = (t, x = '') => { $('b', b).textContent = t; $('span', b).textContent = x; }, orbt = $('.orbt', b); let mode = '';
  endTalk = () => { run = false; endTalk = null; ear?.cancel(); ear = null; hush(); b.remove(); f.classList.remove('talking'); }; $('#et', b).onclick = () => { busy?.abort(); endTalk?.(); }; orbt.onclick = () => { if (mode === 'ear') ear?.stop(); else if (mode === 'mouth') hush(); };
  while (run) {
    mode = 'ear'; b.dataset.m = mode; say('Listening', 'Ask away'); let t = ''; try { ear = listen({ ai: store.ai, onpartial: x => say('Listening', x), onlevel: v => orbt.style.setProperty('--v', v), onheard: () => { say('One moment', ''); b.dataset.m = 'mind'; } }); t = await ear.done; } catch (e) { toast(e.message); break; } finally { ear = null; } if (!run) break;
    if (!t) { if (++quiet > 1) break; continue; } quiet = 0; if (/^(stop|bye|goodbye|that.?s all|end|thanks,? (bye|that.?s all))[.! ]*$/i.test(t)) break;
    mode = 'mind'; b.dataset.m = mode; say('Thinking', t); const r = await send(t); if (!run) break; mode = 'mouth'; b.dataset.m = mode; say('Dex is talking', 'Tap the circle to cut in'); await speak(r?.a || r?.err || (r?.cards?.length ? `${r.cards[0].t}. ${r.cards[0].lead || ''}` : 'I put what I found on the screen.'));
  } endTalk?.();
}
/* ---------- settings ---------- */
const link = (u, t) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`;
const HOW = { claude: [`Open the ${link('https://platform.claude.com/settings/keys', 'Claude Console')}, sign in and create an API key.`, `Add $5 under ${link('https://platform.claude.com/spending/billing', 'Billing')}, the smallest amount. Leave auto-reload off and you can’t spend more than that.`, 'Paste the key below.'], google: [`Open ${link('https://aistudio.google.com/apikey', 'Google AI Studio')}, sign in and create an API key. No card needed.`, 'Paste the key below.'] };
const ABOUT = { claude: 'Best answers, and it can search the web. Most questions cost about a tenth of a cent, or a little over 1¢ when it searches.', google: 'Costs nothing, with a daily limit. It can’t search the web, and Google may read free chats to improve its products.' };
function setup() {
  const A = store.ai; let by = A.by;
  sheet('Ask settings', `<div class="panel"><h3>Tell Dex how you play</h3><p class="sm mut" style="margin-bottom:12px">${QS.length} quick questions with answers to tap or type. ${answered() ? `${answered()} answered so far.` : 'It means better teams, better advice and less back and forth.'}</p><button class="btn ${answered() ? '' : 'pri'} block" id="su">${answered() ? 'Go through them again' : 'Start'}</button></div>
  <div class="panel" id="who"></div>
  <div class="panel"><h3>Voice</h3><button class="sw"><input type="checkbox" id="tk" ${store.settings.talk ? 'checked' : ''} aria-label="Read answers out loud"> Read answers out loud</button><p class="sm mut" style="margin-top:8px">${{ live: 'The microphone uses your browser’s speech recognition.', record: 'The microphone records your question and sends it to Google to be written down. On the free tier Google may use it to improve its products.', keyboard: 'This browser can’t listen by itself. Use the microphone on your keyboard, or add a free Google key above.' }[way(A)]}</p></div>
  <div class="panel"><h3>What Dex remembers</h3><div id="mm"></div><form id="mf"><textarea id="mi" rows="3" placeholder="Tell Dex something, or paste a list" aria-label="Tell Dex something, or paste a list with one thing per line"></textarea><button class="btn block" style="margin-top:9px">Add</button></form><p class="sm mut" style="margin-top:10px">Each line becomes its own note. Saved on this phone and in your backups, and sent along with each question.</p></div>
  <div class="panel"><h3>Use your Claude plan instead</h3><p class="sm mut" style="margin-bottom:12px">Your plan can’t answer inside this app, but it can run the same coach in the Claude app. Save this file, start a Project in Claude, add the file and chat there. Save a fresh one when your box changes a lot.</p><button class="btn block" id="cf">Save coach file</button></div>
  ${store.chat.length ? '<div class="pad"><button class="btn block" id="cl">Clear this chat</button></div>' : ''}`, s => {
    $('#su', s.el).onclick = () => { s.close(); openSetup(() => status()); }; const tk = $('#tk', s.el); tk.closest('.sw').onclick = e => { if (e.target !== tk) tk.checked = !tk.checked; store.settings.talk = tk.checked; store.save('settings'); if (tk.checked) unlock(A); else hush(); };
    const w = $('#who', s.el), draw = () => {
      const g = by === 'google', key = g ? A.gkey : A.key; w.innerHTML = `<h3>Who runs Dex</h3><div class="seg" role="tablist" style="margin:0"><button role="tab" data-by="claude" aria-selected="${!g}">Claude, pennies</button><button role="tab" data-by="google" aria-selected="${g}">Google, free</button></div><p class="sm" style="margin:12px 0">${ABOUT[by]}</p>${key ? '' : `<ol class="steps">${HOW[by].map(x => `<li>${x}</li>`).join('')}</ol>`}
      <label class="f">${g ? 'Google' : 'Claude'} API key<input type="password" id="k" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${key ? 'Saved. Paste a new one to replace it' : g ? 'Paste your key' : 'sk-ant-…'}"></label>
      ${g ? '' : `<label class="f">Everyday model<select id="m">${Object.entries(MODELS).filter(([, v]) => !v.g).map(([k, v]) => `<option value="${k}" ${k === A.model ? 'selected' : ''}>${v.n} (${v.d})</option>`).join('')}</select></label><label class="f">Stop for the month at<select id="c">${[1, 2, 5, 10, 25, 0].map(v => `<option value="${v}" ${v === A.cap ? 'selected' : ''}>${v ? '$' + v : 'No limit'}</option>`).join('')}</select></label>`}
      <p class="err" id="er" hidden></p><button class="btn pri block" id="sv">${key ? 'Save' : 'Check and save'}</button>${key ? '<button class="btn block" id="rm" style="margin-top:10px">Remove this key</button>' : ''}<p class="sm mut" style="margin-top:12px">The key stays in this browser, never in backups or on GitHub. Questions, what Dex remembers and the Pokémon it looks up go to ${g ? 'Google' : 'Anthropic'}.</p>`;
      $$('[data-by]', w).forEach(b => b.onclick = () => { by = b.dataset.by; draw(); }); const er = $('#er', w), sv = $('#sv', w), bad = m => { er.textContent = m; er.hidden = false; };
      sv.onclick = async () => {
        const k = $('#k', w).value.trim(), use = k || key, model = g ? A.model : $('#m', w).value; er.hidden = true; if (!use) return bad('Paste your key first.');
        if (k && (g ? /^sk-ant-/.test(k) || !/^[\w.-]{20,}$/.test(k) : !/^sk-ant-[\w-]{20,}$/.test(k))) return bad(g ? 'That doesn’t look like a Google API key.' : 'That doesn’t look like a Claude API key. It starts with sk-ant-.');
        if (k || model !== A.model) { sv.disabled = true; sv.textContent = 'Checking'; try { await checkKey(use, pickModel({ by, model })); } catch (e) { bad(e.message); sv.disabled = false; sv.textContent = 'Check and save'; return; } }
        Object.assign(A, { by, model, [g ? 'gkey' : 'key']: use }); if (!g) A.cap = +$('#c', w).value; store.save('ai'); status(); face(); s.close(); toast(k ? 'Dex is ready' : 'Saved');
      };
      const rm = $('#rm', w); if (rm) rm.onclick = () => confirmSheet('Remove the key?', `To cancel the key itself, delete it in ${g ? 'Google AI Studio' : 'the Claude Console'}.`, 'Remove', () => { A[g ? 'gkey' : 'key'] = ''; store.save('ai'); status(); draw(); });
    }; draw();
    const mm = $('#mm', s.el), mem = () => { mm.innerHTML = store.mem.length ? store.mem.map(m => `<div class="mem"><span>${esc(m.t)}</span><button class="ico" data-x="${esc(m.id)}" aria-label="Forget this">${IC.x}</button></div>`).join('') : '<p class="sm" style="margin-bottom:12px">Nothing yet. Tell it your name, your goals or a trade you’re working on.</p>'; $$('[data-x]', mm).forEach(b => b.onclick = () => { store.mem = store.mem.filter(m => m.id !== b.dataset.x); store.save('mem'); mem(); }); }; mem();
    $('#mf', s.el).onsubmit = e => { e.preventDefault(); const i = $('#mi', s.el), r = noteList(i.value, store.mem); if (!r.add.length) { if (i.value.trim()) toast(r.left.length ? `That’s ${MEM_MAX} notes. Remove one first.` : 'Dex already knows that'); return; } const at = Date.now(); store.mem.push(...r.add.map(t => ({ id: store.uid(), t, at, me: 1 }))); store.save('mem'); i.value = r.left.join('\n'); mem(); toast(r.left.length ? `Added ${r.add.length}. Dex can hold ${MEM_MAX}, so the rest didn’t fit` : r.cut ? `Added ${r.add.length}. ${r.cut} ran long and got trimmed` : `Added ${r.add.length} ${r.add.length > 1 ? 'notes' : 'note'}`); };
    $('#cf', s.el).onclick = async () => { giveFile(await coachFile(ctx()), 'DexMaster-coach.txt', 'text/plain'); };
    const cl = $('#cl', s.el); if (cl) cl.onclick = () => { s.close(); store.chat = []; store.save('chat'); dispatchEvent(new HashChangeEvent('hashchange')); };
  });
}
