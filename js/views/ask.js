// Ask: Dex, the coach. With a key (Claude, or Google's free tier) it answers here and remembers what you tell it.
// Without one, or when the AI can't be reached, it shows what the app already knows.
import { DB, load, name, full, rotationsNow, short } from '../db.js';
import { $, $$, esc, orb, sheet, copy, toast, confirmSheet, IC } from '../ui.js';
import { store } from '../store.js';
import { loadGuide, facts, G } from '../guide.js';
import { ask, md, plainText, checkKey, keyFor, pickModel, MODELS, handoff, claudeLink, coachFile, applyNotes, noteList, MEM_MAX, AskError } from '../ask.js';
import { evalBox } from './box.js';
import { bestTeams } from './battle.js';
import { openSpecies } from './species.js';
import { myCounters } from '../raid.js';
import { specId } from '../boxlogic.js';

const GEAR = '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>', SEND = '<svg viewBox="0 0 24 24"><path d="M12 19V6M6 12l6-6 6 6"/></svg>', STOP = '<svg viewBox="0 0 24 24"><rect x="7.500" y="7.500" width="9" height="9" rx="1.500" fill="currentColor"/></svg>';
let root, live = null, busy = null, draft = '', off = [];
const ctx = () => ({ box: store.box, ev: store.box.length ? evalBox() : null, settings: store.settings, teams: bestTeams, mem: store.mem });
const on = () => !!keyFor(store.ai), myName = () => (store.mem.map(m => m.t.match(/^name:?\s+(?:is\s+)?(.{1,24})$/i)?.[1]).filter(Boolean).pop() || '').trim();
const month = () => new Date().toISOString().slice(0, 7), spent = () => store.ai.m === month() ? store.ai.usd : 0;
const cents = v => v < .0095 ? `${Math.max(.1, v * 100).toFixed(1)}¢` : v < 1 ? `${Math.round(v * 100)}¢` : `$${v.toFixed(2)}`;
const keep = t => { store.chat.push(t); if (store.chat.length > 40) store.chat.splice(0, store.chat.length - 40); store.save('chat'); };

export function about(id) { draft = `About ${full(id)}: `; if (location.hash === '#ask') { const i = $('#q', root); i.value = draft; i.focus(); } else location.hash = 'ask'; }
export default {
  async show(el) {
    root = el; await loadGuide(); const raids = await load('raids.json').catch(() => []);
    el.innerHTML = `<div class="ask"><header class="field slim"><div class="row between"><h1>Ask</h1><button class="ico" id="set" aria-label="Ask settings">${GEAR}</button></div><p class="sub" id="st"></p></header><div id="th" aria-live="polite"></div></div>
    <form class="composer" id="fm"><textarea id="q" rows="1" placeholder="Ask Dex anything" aria-label="Your question" enterkeyhint="send"></textarea><button class="send" id="go" aria-label="Send">${SEND}</button></form>`;
    status(); store.chat.forEach(t => $('#th', el).append(turn(t))); if (busy) $('#th', el).append(live); if (store.chat.length || busy) requestAnimationFrame(() => $('.turn:last-child', el)?.scrollIntoView({ block: 'start' })); if (!busy && Date.now() - (store.chat.at(-1)?.at || 0) > 6 * 36e5) hello(raids);
    const q = $('#q', el), grow = () => { q.style.height = 'auto'; q.style.height = Math.min(140, q.scrollHeight + 2) + 'px'; }; q.value = draft; if (draft) { requestAnimationFrame(() => { grow(); q.focus(); }); }
    q.oninput = () => { draft = q.value; grow(); }; q.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#fm', el).requestSubmit(); } };
    $('#fm', el).onsubmit = e => { e.preventDefault(); if (busy) return busy.abort(); const t = q.value.trim(); if (!t) return q.focus(); q.value = draft = ''; grow(); q.blur(); send(t); };
    $('#set', el).onclick = setup; if (busy) $('#go', el).innerHTML = STOP;
    /* Keep the box above the iPhone keyboard. */
    const vv = visualViewport, move = () => { const k = innerHeight - vv.height - vv.offsetTop, on = k > 120; document.documentElement.classList.toggle('kb', on); $('#fm', root)?.style.setProperty('--kb', on ? k + 'px' : '0px'); };
    if (vv) { vv.addEventListener('resize', move); vv.addEventListener('scroll', move); off = [() => { vv.removeEventListener('resize', move); vv.removeEventListener('scroll', move); document.documentElement.classList.remove('kb'); }]; }
  },
  leave() { off.forEach(f => f()); off = []; }
};
function status() { const s = $('#st', root); if (!s) return; const A = store.ai; s.textContent = !on() ? `Knows the rules, this week’s game${store.box.length ? ` and your ${store.box.length.toLocaleString('en-US')} Pokémon` : ''}` : A.by === 'google' ? 'Dex is running free on Google' : `${spent() ? cents(spent()) + ' used this month' : 'Nothing used this month'}`; }
/* The hello is written by the app, so opening Ask costs nothing. */
async function hello(raids) {
  const h = new Date().getHours(), T = Date.now(), nm = myName(), ev = (await load('events.json').catch(() => [])).filter(e => /spotlight|community|raid-hour|raid-day/.test(e.type) && Date.parse(e.end) > T).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0], b = raids.find(r => /5/.test(r.tier) && r.id) || raids.find(r => /Mega/.test(r.tier) && r.id), best = b && store.box.length ? myCounters(b.id, store.box, specId, 1)[0] : null;
  const st = ev && Date.parse(ev.start), near = ev && st - T < 6 * 864e5, at = near && new Date(st).toLocaleString('en-US', { ...(st - T < 864e5 && new Date(st).getDate() === new Date().getDate() ? {} : { weekday: 'long' }), hour: 'numeric', ...(new Date(st).getMinutes() ? { minute: '2-digit' } : {}) });
  const line = [near && (st <= T ? `${ev.name} is on right now.` : `${ev.name} starts ${/^\d/.test(at) ? 'today at ' : ''}${at}.`), best && `${b.name} is in raids, and your ${full(best.id)} is the one to bring.`].filter(Boolean).slice(0, 2).join(' ');
  const { cur, next } = rotationsNow(), f = (cur || next[0])?.formats.find(x => DB.formats.has(x)), fuse = G.fuse.find(x => store.box.some(e => e.id === x.from)) || G.fuse[2];
  const l = [f && `Which team should I run in ${short(f).replace(/^(Great|Ultra|Master)( \(Mega\))?$/, '$1 League$2')}?`, b && `What are my best counters for ${b.name}?`, 'What should I spend my Stardust on next?', store.chat.length ? 'What’s on this week?' : `What do I need to do before I fuse ${name(fuse.from)}?`].filter(Boolean), el = document.createElement('div'), box = $('#th', root); if (!box || busy) return; el.className = 'hello';
  el.innerHTML = `<p class="dex">Dex</p><p class="hi">${h < 5 ? 'Still up' : h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening'}${nm ? ', ' + esc(nm) : ''}. ${esc(line)}</p><div class="rows try">${l.map(x => `<button class="sp" data-q="${esc(x)}"><span class="t"><b>${esc(x)}</b></span></button>`).join('')}</div>`; box.append(el); $$('[data-q]', el).forEach(x => x.onclick = () => send(x.dataset.q)); if (store.chat.length) el.scrollIntoView({ block: 'start' });
}
/* ---------- one exchange ---------- */
const factCard = (c, i, l) => { const body = `${(c.rows || []).map(r => `<div class="kv"><span>${esc(r[0])}</span><span>${esc(r[1])}</span></div>`).join('')}${c.list?.length ? `<ul>${c.list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${srcs(c.src)}${c.id ? `<button class="lnk" data-o="${c.id}">Open ${esc(name(c.id))}</button>` : ''}`; return `<details class="fc" ${i || l.length > 2 ? '' : 'open'}><summary>${c.id ? orb(c.id) : ''}<span class="t"><b>${esc(c.t)}</b>${c.lead ? `<span class="lead">${esc(c.lead)}</span>` : ''}</span></summary><div class="fc-b">${body}</div></details>`; };
const srcs = s => s?.length ? `<div class="srcs">${s.slice(0, 8).map(([t, u], i) => /^https:\/\//.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t.length > 58 ? t.slice(0, 56) + '…' : t)}</a>` : '').join('')}</div>` : '';
const number = s => (s || []).map(([t, u], i) => [`${i + 1}. ${t}`, u]);
const factsHtml = t => `<div class="facts">${t.cards.length ? `<p class="from">From the app’s own data</p>${t.cards.map(factCard).join('')}` : t.err ? '' : '<p>The app’s own data doesn’t cover that one.</p>'}<div class="next"><a class="btn ${t.err ? '' : 'pri'} block" data-cl href="${esc(claudeLink(t.pass))}" target="_blank" rel="noopener noreferrer">Ask the Claude app</a><p class="sm mut">Opens Claude with your question and these facts, on your normal plan. They’re copied too, so paste if the box is empty.</p>${on() ? '' : '<button class="btn block" data-set>Chat with Dex in here</button>'}</div></div>`;
function turn(t) {
  const d = document.createElement('div'); d.className = 'turn';
  const said = t.err ? `<p class="err">${esc(t.err)}</p><div class="acts"><button class="btn" data-again>Try again</button><button class="btn" data-set>Ask settings</button></div>` : t.a ? `<p class="dex">Dex</p><div class="md">${md(t.a, t.src)}</div>${(t.notes || []).map(n => `<p class="sm mut">${esc(n)}</p>`).join('')}${t.kept?.length ? `<p class="kept"><span>Remembered: ${t.kept.map(k => esc(k.t)).join('. ')}</span><button class="lnk" data-undo>Undo</button></p>` : ''}${t.ids?.length ? `<div class="seen">${t.ids.map(i => `<button data-o="${esc(i)}">${orb(i)}<span>${esc(name(i))}</span></button>`).join('')}</div>` : ''}${srcs(number(t.src))}<div class="foot"><span>${t.usd ? cents(t.usd) : t.free ? 'Free' : ''}</span><span>${t.deep || !on() ? '' : '<button class="lnk" data-deep>Dig deeper</button>'}<button class="lnk" data-cp>Copy</button></span></div>` : '';
  d.innerHTML = `<p class="me">${esc(t.q)}</p><div class="ans">${said}${t.cards ? factsHtml(t) : ''}</div>`;
  $$('[data-o]', d).forEach(b => b.onclick = () => openSpecies(b.dataset.o)); const act = (s, f) => $$(s, d).forEach(b => b.onclick = f);
  act('[data-cp]', () => copy(plainText(t.a))); act('[data-set]', setup); act('[data-cl]', () => { navigator.clipboard?.writeText(t.pass).then(() => toast('Question copied')).catch(() => { }); }); act('[data-again]', () => { drop(t); d.remove(); send(t.q); });
  act('[data-deep]', () => { if (busy) return; send(t.q, { deep: true, was: t, el: d }); }); act('[data-undo]', () => { store.mem = store.mem.filter(m => !t.kept.some(k => k.id === m.id)); store.save('mem'); delete t.kept; store.save('chat'); d.replaceWith(turn(t)); toast('Forgotten'); }); return d;
}
const drop = t => { const i = store.chat.indexOf(t); if (i >= 0) { store.chat.splice(i, 1); store.save('chat'); } };
async function send(q, { deep = false, was = null, el: old = null } = {}) {
  if (busy) return; $$('.hello', root).forEach(x => x.remove()); const box = $('#th', root), A = store.ai, C = ctx(), own = async t => { const cards = await facts(q, store.box, C.ev, bestTeams); return { ...t, cards, pass: await handoff(q, C, cards) }; };
  const put = async t => { t = await own(t); t.at = Date.now(); keep(t); const el = turn(t); box.append(el); el.scrollIntoView({ block: 'start' }); };
  if (!on()) return put({ q }); if (A.by !== 'google' && A.cap && spent() >= A.cap) return put({ q, err: `You’ve reached the $${A.cap} monthly limit you set. Raise it in Ask settings, or use the free answer below.` });
  const el = document.createElement('div'); el.className = 'turn'; el.innerHTML = `<p class="me">${esc(q)}</p><div class="ans"><p class="dex">Dex</p><div class="md"></div><p class="wait"><i></i><span>${deep ? 'Taking a closer look' : 'On it'}</span></p></div>`; old ? old.replaceWith(el) : box.append(el); el.scrollIntoView({ block: 'start' }); live = el;
  busy = new AbortController(); const go = () => { const b = $('#go', root); if (b) { b.innerHTML = busy ? STOP : SEND; b.setAttribute('aria-label', busy ? 'Stop' : 'Send'); } }; go();
  const history = store.chat.filter(t => t.a && t !== was).map(t => ({ q: t.q, a: plainText(t.a) })); let frame = 0, cur = null, t;
  try {
    const r = await ask({ q, history, ctx: C, ai: A, deep, signal: busy.signal, on: { status: s => { $('.wait span', el).textContent = s; }, spend: c => { const m = month(); A.usd = (A.m === m ? A.usd : 0) + c; A.m = m; store.save('ai'); status(); }, text: x => { cur = x; frame ||= requestAnimationFrame(() => { frame = 0; $('.md', el).innerHTML = md(cur.a, cur.src); el.classList.toggle('on', !!cur.a.trim()); }); } } });
    if (r.add.length || r.drop.length) { store.mem = applyNotes(store.mem, r); store.save('mem'); }
    t = { q, a: r.a || 'Got it.', src: r.src, ids: r.ids, notes: r.notes, usd: r.usd + (was?.usd || 0), at: Date.now(), ...(deep ? { deep: 1 } : {}), ...(r.add.length ? { kept: r.add } : {}), ...(A.by === 'google' ? { free: 1 } : {}) }; if (was) drop(was); keep(t);
  } catch (e) {
    if (!(e instanceof AskError) && e.name !== 'AbortError') console.error(e); if (e.name === 'AbortError') t = was || { q, err: 'Stopped.' };
    else { t = { q, err: e instanceof AskError ? e.message : 'Something went wrong while answering. Try again.', at: Date.now() }; if (was) { toast(t.err); t = was; } else t = await own(t).catch(() => t); } // the app's own answer still shows when the AI can't be reached
  }
  cancelAnimationFrame(frame); busy = live = null; go(); status(); const nu = turn(t); el.replaceWith(nu); if (t.cards) nu.scrollIntoView({ block: 'start' });
}
/* ---------- settings ---------- */
const link = (u, t) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`;
const HOW = { claude: [`Open the ${link('https://platform.claude.com/settings/keys', 'Claude Console')}, sign in and create an API key.`, `Add $5 under ${link('https://platform.claude.com/spending/billing', 'Billing')}, the smallest amount. Leave auto-reload off and you can’t spend more than that.`, 'Paste the key below.'], google: [`Open ${link('https://aistudio.google.com/apikey', 'Google AI Studio')}, sign in and create an API key. No card needed.`, 'Paste the key below.'] };
const ABOUT = { claude: 'Best answers, and it can search the web. Most questions cost about a tenth of a cent, or a little over 1¢ when it searches.', google: 'Costs nothing, with a daily limit. It can’t search the web, and Google may read free chats to improve its products.' };
function setup() {
  const A = store.ai; let by = A.by;
  sheet('Ask settings', `<div class="panel" id="who"></div>
  <div class="panel"><h3>What Dex remembers</h3><div id="mm"></div><form id="mf"><textarea id="mi" rows="3" placeholder="Tell Dex something, or paste a list" aria-label="Tell Dex something, or paste a list with one thing per line"></textarea><button class="btn block" style="margin-top:9px">Add</button></form><p class="sm mut" style="margin-top:10px">Each line becomes its own note. Saved on this phone and in your backups, and sent along with each question.</p></div>
  <div class="panel"><h3>Use your Claude plan instead</h3><p class="sm mut" style="margin-bottom:12px">Your plan can’t answer inside this app, but it can run the same coach in the Claude app. Save this file, start a Project in Claude, add the file and chat there. Save a fresh one when your box changes a lot.</p><button class="btn block" id="cf">Save coach file</button></div>
  ${store.chat.length ? '<div class="pad"><button class="btn block" id="cl">Clear this chat</button></div>' : ''}`, s => {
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
        Object.assign(A, { by, model, [g ? 'gkey' : 'key']: use }); if (!g) A.cap = +$('#c', w).value; store.save('ai'); status(); s.close(); toast(k ? 'Dex is ready' : 'Saved');
      };
      const rm = $('#rm', w); if (rm) rm.onclick = () => confirmSheet('Remove the key?', `To cancel the key itself, delete it in ${g ? 'Google AI Studio' : 'the Claude Console'}.`, 'Remove', () => { A[g ? 'gkey' : 'key'] = ''; store.save('ai'); status(); draw(); });
    }; draw();
    const mm = $('#mm', s.el), mem = () => { mm.innerHTML = store.mem.length ? store.mem.map(m => `<div class="mem"><span>${esc(m.t)}</span><button class="ico" data-x="${esc(m.id)}" aria-label="Forget this">${IC.x}</button></div>`).join('') : '<p class="sm" style="margin-bottom:12px">Nothing yet. Tell it your name, your goals or a trade you’re working on.</p>'; $$('[data-x]', mm).forEach(b => b.onclick = () => { store.mem = store.mem.filter(m => m.id !== b.dataset.x); store.save('mem'); mem(); }); }; mem();
    $('#mf', s.el).onsubmit = e => { e.preventDefault(); const i = $('#mi', s.el), r = noteList(i.value, store.mem); if (!r.add.length) { if (i.value.trim()) toast(r.left.length ? `That’s ${MEM_MAX} notes. Remove one first.` : 'Dex already knows that'); return; } const at = Date.now(); store.mem.push(...r.add.map(t => ({ id: store.uid(), t, at, me: 1 }))); store.save('mem'); i.value = r.left.join('\n'); mem(); toast(r.left.length ? `Added ${r.add.length}. Dex can hold ${MEM_MAX}, so the rest didn’t fit` : r.cut ? `Added ${r.add.length}. ${r.cut} ran long and got trimmed` : `Added ${r.add.length} ${r.add.length > 1 ? 'notes' : 'note'}`); };
    $('#cf', s.el).onclick = async () => { const f = new File([await coachFile(ctx())], 'DexMaster-coach.txt', { type: 'text/plain' }); if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } } const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
    const cl = $('#cl', s.el); if (cl) cl.onclick = () => { s.close(); store.chat = []; store.save('chat'); dispatchEvent(new HashChangeEvent('hashchange')); };
  });
}
