// “Report a problem”: says what goes into the file, takes a sentence, and hands the file over.
import { $, esc, n0, sheet, giveFile, toast, orbOf, nm } from '../ui.js';
import { store } from '../store.js';
import { listNow, compareNow } from '../storage.js';
import { report, fileName } from '../report.js';
import { show } from '../seen.js';
/* The box entry and the list item that belong together. */
const pair = ({ x, e, o }) => { const c = store.list ? compareNow() : null; if (x && !e && !o) { if (store.box.includes(x)) e = x; else o = x; } if (e && !o) o = c?.same.find(s => s[1] === e)?.[0] || null; if (o && !e) e = c?.same.find(s => s[0] === o)?.[1] || null; return { x, e, o }; };
const size = t => t.length > 1e6 ? `${(t.length / 1e6).toFixed(1)} MB` : `${n0(Math.max(1, Math.round(t.length / 1000)))} KB`;
export function reportSheet(about = {}) {
  const A = { ...about, ...pair(about) }, me = A.x || A.e || A.o, key = A.o?.p || me?.p, s = sheet('Report a problem', `${me?.id ? `<div class="pad row" style="gap:14px;margin-bottom:14px">${orbOf({ ...me, sh: me.sh || 0 })}<div class="grow"><b style="font-size:20px">${nm(me.id)}</b><div class="sm mut num">${me.cp ? `CP ${n0(me.cp)}` : 'CP hidden'}</div></div>${key ? `<figure class="saw" data-sw><img data-see="${esc(key)}" alt="What your recording shows"><figcaption>Your recording</figcaption></figure>` : ''}</div>` : ''}
    <div class="pad"><label class="f">What’s wrong?<textarea id="rn" rows="3" placeholder="${me?.id ? 'Such as: this is a different Pokémon, or this tag is right' : 'What you did, what you saw and what you expected'}"></textarea></label></div>
    <div class="panel"><button class="sw"><input type="checkbox" id="rw" checked aria-label="With my whole box"> With my whole box</button><p class="sm mut" style="margin-top:8px">Most mistakes can only be found with it: your Pokémon, tags, rules and what your last recordings showed. Your keys, chats with Dex, his notes and your photo never go in.</p></div>
    <div class="pad"><button class="btn pri block" id="rg">Make the file</button><p class="sm mut ctr" style="margin-top:10px">Nothing is sent by itself. You get a file and choose where it goes.</p></div>`);
  show(s.el); const w = $('#rw', s.el); w.closest('.sw').onclick = e => { if (e.target !== w) w.checked = !w.checked; }; const go = $('#rg', s.el); let text = null; for (const q of ['#rn', '#rw']) $(q, s.el).addEventListener('input', () => { text = null; go.textContent = 'Make the file'; }); w.closest('.sw').addEventListener('click', () => { text = null; go.textContent = 'Make the file'; });
  go.onclick = async () => { /* made first, handed over on the second tap: a phone only opens its share sheet right after one */
    if (text) { if (await giveFile(text, fileName(), 'application/json')) { s.close(); toast('Now send it in your chat with Claude'); } return; } go.disabled = true; try { text = await report({ about: A, note: $('#rn', s.el).value.trim(), whole: w.checked, items: listNow()?.items || [], version: await ver() }); go.textContent = `Save or share it (${size(text)})`; } catch (e) { toast(e.message || 'The file could not be made'); } go.disabled = false; };
}
let v = null; export const ver = async () => v ||= await fetch('sw.js').then(r => r.text()).then(t => /dm-v([\d.]+)/.exec(t)?.[1] || '').catch(() => '');
