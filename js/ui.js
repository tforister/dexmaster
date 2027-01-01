import { sp, name, full, find, move, mvName, isElite, artUrl, coUrl, plain, DB } from './db.js';
import { shinyOf } from './keep.js';
export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const TC = { normal: '#7d8290', fighting: '#c8395b', flying: '#6f8fd8', poison: '#9a4fc4', ground: '#c46a35', rock: '#a08f55', bug: '#74961b', ghost: '#5563ad', steel: '#4c8096', fire: '#ee7a35', water: '#3f86d0', grass: '#469c50', electric: '#c79a00', psychic: '#e65a66', ice: '#3fa99b', dragon: '#0f67ba', dark: '#4f4a58', fairy: '#d467c8' };
export const colors = id => { const t = sp(id)?.types || ['normal'], a = TC[t[0]] || '#666'; return `--a:${a};--b:${t[1] ? TC[t[1]] : `color-mix(in srgb,${a} 66%,#000)`}`; };
export const ty = t => `<span class="ty" style="--a:${TC[t]}">${t}</span>`;
export const types = id => (sp(id)?.types || []).map(ty).join(' ');
export const nm = id => `<span class="${/_shadow$/.test(id) ? 'shd' : ''}">${esc(name(id))}</span>`;
const sh = id => /_shadow$/.test(id) ? ' sh' : '';
/* e: one of the trainer's own, so the picture shows what it is: shiny colours, a Shadow's purple flames, a Lucky's gold. */
const look = e => e ? `${e.sh === 1 ? ' sh' : e.sh === 2 ? ' pu' : ''}${shinyOf(e) ? ' sy' : ''}${e.lk ? ' lk' : ''}` : '';
export const art = (id, eager, e) => `<span class="art${e ? look(e) : sh(id)}" data-n="${sp(id)?.dex ?? '?'}" aria-hidden="true">${sp(id) ? `<img src="${e?.co && plain(id) === plain(e.id) ? coUrl(id, e.co, shinyOf(e)) : artUrl(id, e && shinyOf(e))}" ${e?.co ? `data-plain="${artUrl(id, shinyOf(e))}"` : ''} alt="" decoding="async" ${eager ? '' : 'loading="lazy"'} draggable="false">` : ''}</span>`;
export const orb = id => art(id).replace('class="art', 'class="orb art');
export const orbOf = (e, id = e.sh === 1 && DB.sp.has(e.id + '_shadow') ? e.id + '_shadow' : e.id) => art(id, false, e).replace('class="art', 'class="orb art');
export const hero = (id, e) => `<div class="sp-hero${e ? look(e) : sh(id)}" style="${colors(id)}">${art(id, true, e)}</div>`;
/* A picture that fails gets one more try, then the Pokédex number takes its place. */
addEventListener('error', e => { const i = e.target; if (i?.tagName !== 'IMG' || !i.parentElement?.classList.contains('art')) return; if (i.dataset.plain) { i.src = i.dataset.plain; delete i.dataset.plain; } else if (!i.dataset.again) { i.dataset.again = 1; setTimeout(() => { i.src = i.src.split('?')[0] + '?r=1'; }, 2500); } else if (i.src.includes('/shiny/')) i.src = i.src.split('?')[0].replace('/shiny/', '/'); else { i.parentElement.classList.add('x'); i.remove(); } }, true);
export const n0 = n => Math.round(n).toLocaleString('en-US');
export const kfmt = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n);
export const IC = {
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>', star: '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17.2l-5.4 3 1.1-6.1L3.200 9.900l6.100-.8z"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>'
};
let tt; export function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2600); }
export async function copy(t, msg = 'Copied') {
  let ok = false; try { await navigator.clipboard.writeText(t); ok = true; } catch {
    const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0;font-size:16px'; document.body.append(a); a.select(); a.setSelectionRange(0, t.length); try { ok = document.execCommand('copy'); } catch { } a.remove();
  }
  toast(ok ? msg : 'Copy was blocked. Press and hold the text to copy it.'); return ok;
}
/* bottom sheets, stackable */
const stack = [];
export function sheet(title, body, bind) {
  const w = document.createElement('div'), from = document.activeElement;
  w.innerHTML = `<div class="scrim" data-close></div><section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title.replace(/<[^>]+>/g, ''))}" tabindex="-1"><div class="sheet-h"><h2>${title}</h2><button class="ico" data-close aria-label="Close">${IC.x}</button></div><div class="sheet-b">${body}</div></section>`;
  $('#sheet-root').append(w); document.body.style.overflow = 'hidden';
  const s = { el: w, body: $('.sheet-b', w), close() { const i = stack.indexOf(s); if (i < 0) return; stack.splice(i, 1); w.remove(); if (!stack.length) document.body.style.overflow = ''; s.onclose?.(); from?.focus?.({ preventScroll: true }); } };
  w.addEventListener('click', e => { if (e.target.closest('[data-close]')) s.close(); });
  stack.push(s); $('.sheet', w).focus({ preventScroll: true }); bind?.(s); return s;
}
export const closeAll = () => { while (stack.length) stack[stack.length - 1].close(); };
addEventListener('keydown', e => { if (e.key === 'Escape' && stack.length) stack[stack.length - 1].close(); });
export function confirmSheet(title, text, yes, fn) { sheet(title, `<div class="pad"><p style="margin-bottom:18px">${text}</p><div class="g2"><button class="btn" data-close>Cancel</button><button class="btn danger" id="cf-y">${yes}</button></div></div>`, s => $('#cf-y', s.el).onclick = () => { s.close(); fn(); }); }
/* species autocomplete */
export function picker(el, { value, mega = false, onpick, placeholder = 'Type a name or number' }) {
  el.classList.add('ac'); el.innerHTML = `<input type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="${placeholder}" value="${value ? esc(full(value)) : ''}">`;
  const i = $('input', el); let l, ids = [], on = 0;
  const shut = () => { l?.remove(); l = null; };
  const pick = id => { shut(); i.value = full(id); onpick(id); };
  i.onfocus = () => i.select();
  i.oninput = () => { shut(); ids = find(i.value, 8, { mega }); on = 0; if (!ids.length) return; l = document.createElement('div'); l.className = 'ac-l'; l.innerHTML = ids.map((d, k) => `<button type="button" data-i="${d}" class="${k ? '' : 'on'}">${orb(d)}<span>${esc(name(d))}${sp(d).released ? '' : ' <small class="mut">not out yet</small>'}</span></button>`).join(''); el.append(l); l.onpointerdown = e => e.preventDefault(); l.onclick = e => { const b = e.target.closest('button'); if (b) pick(b.dataset.i); }; };
  i.onkeydown = e => { if (!l) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); on = (on + (e.key === 'ArrowDown' ? 1 : -1) + ids.length) % ids.length; $$('button', l).forEach((b, k) => b.classList.toggle('on', k === on)); } if (e.key === 'Enter') { e.preventDefault(); pick(ids[on]); } };
  i.onblur = () => setTimeout(shut, 160);
  return { set: id => i.value = id ? full(id) : '' };
}
export const moveRow = (id, m, right = '') => { const x = move(m); return x ? `<div class="mvr">${ty(x.type)}<span>${esc(x.name)}${isElite(id, m) ? ' <span class="warn" title="Needs an Elite TM or an event">★</span>' : ''}</span><span class="n">${right}</span></div>` : ''; };
export const mvs = (id, a) => (a || []).map(m => esc(mvName(m)) + (isElite(id, m) ? '★' : '')).join(' · ');
export function until(iso) { const m = Math.max(0, Date.parse(iso) - Date.now()) / 6e4, d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); return d ? `${d}d ${h}h` : h ? `${h}h ${Math.floor(m % 60)}m` : `${Math.ceil(m)}m`; }
export const day = iso => new Date(/^\d{4}-\d\d-\d\d$/.test(iso) ? iso + 'T12:00' : iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
export const when = iso => new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const heat = v => { const x = Math.max(0, Math.min(1, (v - 25) / 50)); return x < .5 ? `color-mix(in oklab,#ffd166 ${x * 200}%,#ff6b70)` : `color-mix(in oklab,#3ddc97 ${(x - .5) * 200}%,#ffd166)`; };
export function share(title, text) { if (navigator.share) navigator.share({ title, text }).catch(e => { if (e.name !== 'AbortError') copy(text); }); else copy(text); }
/* ---------- Stardust slider: fine steps when you have little, bigger ones later ---------- */
export const DUST = (() => { const l = []; for (const [to, by] of [[1e5, 1e4], [1e6, 5e4], [5e6, 1e5], [2e7, 25e4], [6e7, 1e6]]) for (let v = l.length ? l[l.length - 1] + by : 0; v <= to; v += by) l.push(v); return l; })();
const near = v => { let b = 0; DUST.forEach((x, i) => { if (Math.abs(x - v) < Math.abs(DUST[b] - v)) b = i; }); return b; };
export const dustText = v => v == null ? 'Not set' : v >= 1e6 ? (v / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M' : v >= 1000 ? Math.round(v / 1000) + 'k' : String(v);
/* bag: { c, x } Rare Candy and Rare XL Candy, shown under the slider when given. */
export function dustBar(el, v, onset, bag, onbag) {
  const at = () => v == null ? 0 : near(v); el.classList.add('dbar'); el.innerHTML = `<div class="row between"><b>Stardust you have</b><output>${dustText(v)}</output></div><input type="range" min="0" max="${DUST.length - 1}" value="${at()}" style="--p:${at() / (DUST.length - 1) * 100}%" aria-label="Stardust you have" aria-valuetext="${dustText(v)}">${bag ? `<div class="g2 bag"><label class="f">Rare Candy<input type="number" inputmode="numeric" min="0" data-bag="c" value="${bag.c ?? ''}" placeholder="0"></label><label class="f">Rare XL Candy<input type="number" inputmode="numeric" min="0" data-bag="x" value="${bag.x ?? ''}" placeholder="0"></label></div>` : ''}`; $$('[data-bag]', el).forEach(i => i.oninput = () => onbag(i.dataset.bag, i.value === '' ? null : Math.max(0, Math.min(99999, Math.round(+i.value) || 0))));
  const r = $('input[type=range]', el), o = $('output', el), show = () => { r.style.setProperty('--p', r.value / (DUST.length - 1) * 100 + '%'); o.textContent = dustText(v); r.setAttribute('aria-valuetext', dustText(v)); };
  r.oninput = () => { v = DUST[+r.value]; show(); onset(v, false); }; r.onchange = () => onset(v, true);
}
/* Hand a file to the phone: the share sheet where it works, a normal download everywhere else. */
export async function giveFile(text, name, type) {
  const f = new File([text], name, { type }); if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return true;
}
