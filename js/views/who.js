// Someone the list got wrong: the trainer says who it is. Only for those the app knows from a recording of the list, not for entries of the box, which have Edit.
import { sp, find, name } from '../db.js';
import { $, $$, esc, nm, n0, sheet, orbOf, copy, toast } from '../ui.js';
import { store } from '../store.js';
import { could } from '../plan.js';
import { askFor } from '../audit.js';
import { saveItems, listNow } from '../storage.js';
import { show } from '../seen.js';
import { reportSheet } from './report.js';
/* Species that can have this CP at all, best match first. */
export const whoFits = (o, q) => find(q, 40).filter(id => sp(id).released !== false && !/_shadow$/.test(id) && (!o.cp || could({ id, cp: o.cp }).i.length)).slice(0, 8);
/* Notes who it is. What the picture showed, such as shiny or Lucky, and its tags stay. A costume belongs to the wrong species, so that goes. */
export function tellWho(o, id) { if (o.id !== id && sp(o.id)?.dex !== sp(id).dex) { delete o.co; delete o.iv; delete o.lv; } o.id = id; delete o.hazy; const l = listNow(); saveItems(l.items, l.total); store.rev = (store.rev || 0) + 1; }
export function whoSheet(o, after) {
  const tag = (o.tg || []).map(t => askFor(t, store.settings.tags)).find(Boolean), q = `cp${o.cp}${o.sy ? '&shiny' : ''}${tag ? '&' + tag : ''}`, s = sheet('Who is it?', `<div class="pad row" style="gap:14px;margin-bottom:12px">${orbOf({ ...o, sh: o.sh || 0 })}<div class="grow"><b style="font-size:22px">CP ${n0(o.cp)}</b><div class="sm mut">Read as ${esc(name(o.id))}${o.tg?.length ? ` · ${esc(o.tg.join(', '))}` : ''}</div></div>${o.p ? `<figure class="saw" data-sw><img data-see="${esc(o.p)}" alt="What your recording shows"><figcaption>Your recording</figcaption></figure>` : ''}</div>
    <div class="panel"><h3>1. Find it in the game</h3><div class="row cpr"><div class="code grow">${esc(q)}</div><button class="btn small" id="wc">Copy</button></div></div><div class="pad"><label class="f">2. Type its name<input type="text" id="wq" autocomplete="off" autocapitalize="off" placeholder="Such as Klefki"></label></div><div class="rows" id="wl" style="margin-top:12px"></div><div class="pad" style="margin-top:12px"><button class="lnk" id="wr">Report it, so it’s read right next time</button></div>`); show(s.el); $('#wr', s.el).onclick = () => { s.close(); reportSheet({ x: o, kind: 'who' }); };
  $('#wc', s.el).onclick = () => copy(q, 'Copied. Paste it into the game’s search bar.'); const inp = $('#wq', s.el), box = $('#wl', s.el), draw = () => {
    const t = inp.value.trim(), l = t.length > 1 ? whoFits(o, t) : []; box.innerHTML = l.map(id => `<button class="sp" data-w="${id}">${orbOf({ ...o, id, co: undefined, sh: o.sh || 0 })}<span class="t"><b>${nm(id)}</b></span><span class="tag g">That’s it</span></button>`).join('') || (t.length > 1 ? `<p class="pad sm mut">Nobody by that name can have CP ${n0(o.cp)}.</p>` : '');
    $$('[data-w]', box).forEach(b => b.onclick = () => { tellWho(o, b.dataset.w); s.close(); toast(`Changed to ${name(b.dataset.w)}`); after?.(); });
  }; inp.oninput = draw;
}
