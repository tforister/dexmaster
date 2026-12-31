// Ask: a chat about the game that knows your box. With a Claude API key it answers here; without one it shows
// what the app already knows and passes the question to the Claude app.
import { DB, load, name, full, rotationsNow, short } from '../db.js';
import { $, $$, esc, orb, sheet, copy, toast, confirmSheet } from '../ui.js';
import { store } from '../store.js';
import { loadGuide, facts, G } from '../guide.js';
import { ask, md, plainText, checkKey, MODELS, handoff, claudeLink, AskError } from '../ask.js';
import { evalBox } from './box.js';
import { bestTeams } from './battle.js';
import { openSpecies } from './species.js';

const GEAR = '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>', SEND = '<svg viewBox="0 0 24 24"><path d="M12 19V6M6 12l6-6 6 6"/></svg>', STOP = '<svg viewBox="0 0 24 24"><rect x="7.500" y="7.500" width="9" height="9" rx="1.500" fill="currentColor"/></svg>';
let root, live = null, busy = null, draft = '', off = [];
const ctx = () => ({ box: store.box, ev: store.box.length ? evalBox() : null, settings: store.settings, teams: bestTeams });
const month = () => new Date().toISOString().slice(0, 7), spent = () => store.ai.m === month() ? store.ai.usd : 0;
const cents = v => v < .005 ? 'under 1¢' : v < 1 ? `about ${Math.round(v * 100)}¢` : `about $${v.toFixed(2)}`;
const keep = t => { store.chat.push(t); if (store.chat.length > 40) store.chat.splice(0, store.chat.length - 40); store.save('chat'); };

export function about(id) { draft = `About ${full(id)}: `; if (location.hash === '#ask') { const i = $('#q', root); i.value = draft; i.focus(); } else location.hash = 'ask'; }
export default {
  async show(el) {
    root = el; await loadGuide(); const raids = await load('raids.json').catch(() => []);
    el.innerHTML = `<div class="ask"><header class="field slim"><div class="row between"><h1>Ask</h1><button class="ico" id="set" aria-label="Ask settings">${GEAR}</button></div><p class="sub" id="st"></p></header><div id="th" aria-live="polite"></div></div>
    <form class="composer" id="fm"><textarea id="q" rows="1" placeholder="Ask about Pokémon GO" aria-label="Your question" enterkeyhint="send"></textarea><button class="send" id="go" aria-label="Send">${SEND}</button></form>`;
    status(); store.chat.forEach(t => $('#th', el).append(turn(t))); if (busy) $('#th', el).append(live); if (store.chat.length || busy) requestAnimationFrame(() => $('.turn:last-child', el)?.scrollIntoView({ block: 'start' })); else empty(raids);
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
function status() { const s = $('#st', root); if (s) s.textContent = store.ai.key ? `${MODELS[store.ai.model]?.n || 'Claude'}. ${spent() ? cents(spent()).replace(/^./, c => c.toUpperCase()) + ' used this month' : 'Nothing used this month'}` : store.box.length ? `Knows the rules, this week’s game and your ${store.box.length.toLocaleString('en-US')} Pokémon` : 'Knows the rules and this week’s game'; }
function empty(raids) {
  const { cur, next } = rotationsNow(), f = (cur || next[0])?.formats.find(x => DB.formats.has(x)), b = raids.find(r => /5|Mega/.test(r.tier) && r.id), fuse = G.fuse.find(x => store.box.some(e => e.id === x.from)) || G.fuse[2];
  const l = [f && `Which team should I run in ${short(f).replace(/^(Great|Ultra|Master)( \(Mega\))?$/, '$1 League$2')}?`, `What do I need to do before I fuse ${name(fuse.from)}?`, b && `What are my best counters for ${b.name}?`, 'What should I spend my Stardust on next?', 'How do distance trades work?'].filter(Boolean);
  $('#th', root).innerHTML = `<div class="sec"><h2>Try asking</h2></div><div class="rows try">${l.map(x => `<button class="sp" data-q="${esc(x)}"><span class="t"><b>${esc(x)}</b></span></button>`).join('')}</div>`; $$('[data-q]', root).forEach(x => x.onclick = () => send(x.dataset.q));
}
/* ---------- one exchange ---------- */
const factCard = (c, i, l) => { const body = `${(c.rows || []).map(r => `<div class="kv"><span>${esc(r[0])}</span><span>${esc(r[1])}</span></div>`).join('')}${c.list?.length ? `<ul>${c.list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${srcs(c.src)}${c.id ? `<button class="lnk" data-o="${c.id}">Open ${esc(name(c.id))}</button>` : ''}`; return `<details class="fc" ${i || l.length > 2 ? '' : 'open'}><summary>${c.id ? orb(c.id) : ''}<span class="t"><b>${esc(c.t)}</b>${c.lead ? `<span class="lead">${esc(c.lead)}</span>` : ''}</span></summary><div class="fc-b">${body}</div></details>`; };
const srcs = s => s?.length ? `<div class="srcs">${s.slice(0, 8).map(([t, u], i) => /^https:\/\//.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t.length > 58 ? t.slice(0, 56) + '…' : t)}</a>` : '').join('')}</div>` : '';
const number = s => (s || []).map(([t, u], i) => [`${i + 1}. ${t}`, u]);
function turn(t) {
  const d = document.createElement('div'); d.className = 'turn';
  d.innerHTML = `<p class="me">${esc(t.q)}</p>` + (t.cards ? `<div class="ans">${t.cards.length ? `<p class="from">From the app’s own data</p>${t.cards.map(factCard).join('')}` : '<p>The app’s own data doesn’t cover that one. Claude can answer it.</p>'}<div class="next"><a class="btn pri block" data-cl href="${esc(claudeLink(t.pass))}" target="_blank" rel="noopener noreferrer">Ask the Claude app</a><p class="sm mut">Opens Claude with your question and these facts, on your normal plan. They’re copied too, so paste if the box is empty.</p>${store.ai.key ? '' : '<button class="btn block" data-set>Get full answers in here</button>'}</div></div>`
    : `<div class="ans">${t.err ? `<p class="err">${esc(t.err)}</p><button class="btn" data-again>Try again</button>` : `<div class="md">${md(t.a, t.src)}</div>${(t.notes || []).map(n => `<p class="sm mut">${esc(n)}</p>`).join('')}${t.ids?.length ? `<div class="seen">${t.ids.map(i => `<button data-o="${esc(i)}">${orb(i)}<span>${esc(name(i))}</span></button>`).join('')}</div>` : ''}${srcs(number(t.src))}<div class="foot"><span>${t.usd ? `Cost ${cents(t.usd)}` : ''}</span><button class="lnk" data-cp>Copy</button></div>`}</div>`);
  $$('[data-o]', d).forEach(b => b.onclick = () => openSpecies(b.dataset.o)); const on = (s, f) => { const b = $(s, d); if (b) b.onclick = f; };
  on('[data-cp]', () => copy(plainText(t.a))); on('[data-set]', setup); on('[data-cl]', () => { navigator.clipboard?.writeText(t.pass).then(() => toast('Question copied')).catch(() => { }); }); on('[data-again]', () => { d.remove(); send(t.q); }); return d;
}
async function send(q) {
  if (busy) return; if (!store.chat.length) $('#th', root).innerHTML = ''; $$('.try', root).forEach(x => x.remove()); const box = $('#th', root);
  if (!store.ai.key) { const cards = await facts(q, store.box, ctx().ev, bestTeams), t = { q, cards, pass: await handoff(q, ctx(), cards) }; keep(t); const el = turn(t); box.append(el); el.scrollIntoView({ block: 'start' }); return; }
  if (store.ai.cap && spent() >= store.ai.cap) { const el = turn({ q, err: `You’ve reached the $${store.ai.cap} monthly limit you set. Raise it in Ask settings, or ask the Claude app instead.` }); $('[data-again]', el).textContent = 'Open settings'; $('[data-again]', el).onclick = setup; box.append(el); return el.scrollIntoView({ block: 'start' }); }
  const el = document.createElement('div'); el.className = 'turn'; el.innerHTML = `<p class="me">${esc(q)}</p><div class="ans"><div class="md"></div><p class="wait"><i></i><span>Reading your question</span></p></div>`; box.append(el); el.scrollIntoView({ block: 'start' }); live = el;
  busy = new AbortController(); const go = () => { const b = $('#go', root); if (b) { b.innerHTML = busy ? STOP : SEND; b.setAttribute('aria-label', busy ? 'Stop' : 'Send'); } }; go();
  const history = store.chat.filter(t => t.a).slice(-6).map(t => ({ q: t.q, a: plainText(t.a) })); let frame = 0, cur = null, t;
  try {
    const r = await ask({ q, history, ctx: ctx(), ai: store.ai, signal: busy.signal, on: { status: s => { $('.wait span', el).textContent = s; }, spend: c => { const m = month(); store.ai.usd = (store.ai.m === m ? store.ai.usd : 0) + c; store.ai.m = m; store.save('ai'); status(); }, text: x => { cur = x; frame ||= requestAnimationFrame(() => { frame = 0; $('.md', el).innerHTML = md(cur.a, cur.src); el.classList.toggle('on', !!cur.a.trim()); }); } } });
    t = { q, a: r.a.trim(), src: r.src, ids: r.ids, notes: r.notes, usd: r.usd }; keep(t);
  } catch (e) { if (!(e instanceof AskError) && e.name !== 'AbortError') console.error(e); t = { q, err: e.name === 'AbortError' ? 'Stopped.' : e instanceof AskError ? e.message : 'Something went wrong while answering. Try again.' }; if (e.kind === 'key' || e.kind === 'credit') setTimeout(() => toast('Open Ask settings to fix this'), 300); }
  cancelAnimationFrame(frame); busy = live = null; go(); status(); el.replaceWith(turn(t));
}
/* ---------- settings ---------- */
function setup() {
  const A = store.ai;
  sheet('Ask settings', `${A.key ? '' : `<div class="panel"><h3>Get full answers in here</h3><ol class="steps"><li>Open the <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener noreferrer">Claude Console</a>, sign in and create an API key.</li><li>Add credit under <a href="https://platform.claude.com/spending/billing" target="_blank" rel="noopener noreferrer">Billing</a> ($5 is the smallest amount). Leave auto-reload off and you can’t spend more than you put in.</li><li>Paste the key below.</li></ol><p class="sm mut">Anthropic charges for each question. It’s separate from a Claude plan, though Max and Ultra plans include monthly API credit you can claim under Billing in your Claude settings.</p></div>`}
  <div class="panel"><label class="f">Claude API key<input type="password" id="k" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${A.key ? 'Saved. Paste a new one to replace it' : 'sk-ant-…'}"></label>
  <label class="f">Model<select id="m">${Object.entries(MODELS).map(([k, v]) => `<option value="${k}" ${k === A.model ? 'selected' : ''}>${v.n} (${v.d})</option>`).join('')}</select></label>
  <label class="f">Stop for the month at<select id="c">${[2, 5, 10, 25, 0].map(v => `<option value="${v}" ${v === A.cap ? 'selected' : ''}>${v ? '$' + v : 'No limit'}</option>`).join('')}</select></label>
  <p class="err" id="er" hidden></p><button class="btn pri block" id="sv">${A.key ? 'Save' : 'Check and save'}</button><p class="sm mut" style="margin-top:12px">The key stays in this browser. It’s not in your backups or on GitHub. Your questions and the Pokémon they look up go to Anthropic. The monthly total is this app’s estimate.</p></div>
  <div class="pad" style="display:grid;gap:10px">${store.chat.length ? '<button class="btn" id="cl">Clear this chat</button>' : ''}${A.key ? '<button class="btn danger" id="rm">Remove the key</button>' : ''}</div>`, s => {
    const er = $('#er', s.el), sv = $('#sv', s.el); sv.onclick = async () => {
      const k = $('#k', s.el).value.trim(), key = k || A.key, model = $('#m', s.el).value; er.hidden = true; if (!key) { er.textContent = 'Paste your key first.'; er.hidden = false; return; }
      if (k && !/^sk-ant-[\w-]{20,}$/.test(k)) { er.textContent = 'That doesn’t look like a Claude API key. It starts with sk-ant-.'; er.hidden = false; return; }
      if (k || model !== A.model) { sv.disabled = true; sv.textContent = 'Checking'; try { await checkKey(key, model); } catch (e) { er.textContent = e.message; er.hidden = false; sv.disabled = false; sv.textContent = 'Check and save'; return; } }
      Object.assign(A, { key, model, cap: +$('#c', s.el).value }); store.save('ai'); status(); s.close(); toast(k ? 'Ready. Ask away.' : 'Saved');
    };
    const cl = $('#cl', s.el); if (cl) cl.onclick = () => { s.close(); store.chat = []; store.save('chat'); dispatchEvent(new HashChangeEvent('hashchange')); };
    const rm = $('#rm', s.el); if (rm) rm.onclick = () => { s.close(); confirmSheet('Remove the key?', 'Ask will go back to the app’s own data. To cancel the key itself, delete it in the Claude Console.', 'Remove', () => { A.key = ''; store.save('ai'); dispatchEvent(new HashChangeEvent('hashchange')); }); };
  });
}
