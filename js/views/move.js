// Moving to a new Home Screen icon. iPhones never change the icon of an app that's already there, and each copy on the Home
// Screen has its own storage, so the new one starts empty. Everything goes across in one copy and one paste, keys included.
import { $, esc, sheet, toast, n0, confirmSheet } from '../ui.js';
import { store } from '../store.js';
import { moveCode, readMove, takeMove, on, need } from '../backup.js';
import { touch } from './box.js';
const site = () => location.href.split('#')[0];
export async function moveUI(el) {
  const full = store.box.length > 0;
  el.innerHTML = `<div class="panel"><div class="row"><img src="icons/dex-180.png" alt="The new DexMaster icon" width="76" height="76" style="border-radius:17px;flex:none"><p class="grow">${full ? 'iPhones keep the icon an app was added with. To get this one, add DexMaster again and bring your box over. The old one stays until you delete it.' : 'Bring your box over from the DexMaster you already have.'}</p></div></div>
  ${full ? `<div class="panel"><h3>1. Add the new icon</h3><ol class="steps"><li>Copy the address and open it in Safari.</li><li>Tap Share, then <b>Add to Home Screen</b>. No Share button? Tap the three dots first.</li></ol><button class="btn block" id="ad">Copy the address</button></div>
  <div class="panel"><h3>2. Copy your box here</h3><p style="margin-bottom:12px">${n0(store.box.length)} Pokémon, your teams, photo, settings, chat and keys. Your keys are in it, so paste it only into DexMaster.</p><button class="btn pri block" id="cp" disabled>Packing…</button></div>
  <div class="panel"><h3>3. Paste it in the new one</h3><ol class="steps"><li>Open the new DexMaster, the one with the robot book.</li><li>On Home, tap <b>Bring my box over</b>, then <b>Paste</b>.</li><li>Check that it says ${n0(store.box.length)} Pokémon. Then delete the old icon.</li></ol></div>` : `<div class="panel"><h3>Paste your box</h3><ol class="steps"><li>In your old DexMaster, open Tools, then <b>New icon</b>, and tap <b>Copy my box</b>.</li><li>Come back here and tap Paste.</li></ol><button class="btn pri block" id="pa">Paste</button><label class="f" style="margin-top:14px">Or hold here and choose Paste<textarea id="tx" rows="2" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea></label><p class="err" id="er" role="alert" hidden></p></div><div class="pad"><a class="btn block" href="#add-import">I have a backup instead</a></div>`}`;
  if (full) {
    $('#ad', el).onclick = async () => { try { await navigator.clipboard.writeText(site()); toast('Address copied. Open Safari and paste it'); } catch { toast(site()); } };
    const b = $('#cp', el), code = await moveCode(); if (!b.isConnected) return; b.disabled = false; b.textContent = 'Copy my box';
    b.onclick = async () => { let ok = false; try { await navigator.clipboard.writeText(code); ok = true; } catch { } if (!ok) return toast('Copying was blocked. Use a backup file instead'); b.textContent = 'Copied. Now open the new one'; toast('Copied. Don’t copy anything else before you paste'); };
    return;
  }
  const er = $('#er', el), bad = m => { er.textContent = m; er.hidden = false; }, go = async t => {
    er.hidden = true; let d; try { d = await readMove(t); } catch (e) { return bad(e.message); }
    takeMove(d); touch(); navigator.clipboard?.writeText?.('').catch(() => { }); // the keys shouldn't stay on the clipboard
    document.documentElement.dataset.theme = store.settings.theme; location.hash = 'home'; setTimeout(() => sheet('You’ve moved in', `<div class="pad" style="text-align:center"><img src="icons/dex.webp" alt="" class="dexi"><p style="font-size:18px;font-weight:600;margin-bottom:6px">${n0(store.box.length)} Pokémon are here</p><p class="mut" style="margin-bottom:16px">If that matches your old DexMaster, you can delete the old icon. Hold it, then Remove App${on() ? '. Backups carry on from this one' : ''}.</p><button class="btn pri block" data-close>Done</button></div>`), 500); // after Home has opened
  };
  $('#pa', el).onclick = async () => { let t = ''; try { t = await navigator.clipboard.readText(); } catch { return bad('The iPhone didn’t allow it. Hold the field below and choose Paste.'); } go(t); }; $('#tx', el).oninput = e => { if (e.target.value.length > 40) { const t = e.target.value; e.target.value = ''; go(t); } };
}
