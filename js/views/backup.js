// Everything on screen about backups: the setup in three steps, older copies, and the card on Home.
import { $, $$, esc, sheet, toast, n0, when, confirmSheet, day } from '../ui.js';
import { store } from '../store.js';
import { touch } from './box.js';
import { cloud, on, connect, disconnect, versions, fetchVersion, restored, backupNow, saveFile, need, NEW_REPO, NEW_KEY, REPO } from '../backup.js';
const pk = n => `${n0(n)} Pokémon`, ago = t => new Date(t).toDateString() === new Date().toDateString() ? `today at ${new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : when(t);
const put = v => { store.restore(v.text); restored(); touch(); toast(`${pk(v.n)} restored`); location.hash = 'box'; };
/* Asks before anything here is replaced. */
export async function bring(ref, done) { const v = await fetchVersion(ref), go = () => { put(v); done?.(); }; if (!store.box.length) return go(); confirmSheet('Restore this copy?', `It has ${pk(v.n)} and ${v.teams} teams, saved ${esc(when(v.at))}. It replaces the ${pk(store.box.length)} in the app now.`, 'Restore', go); }

export function cloudSheet(after) {
  const s = sheet('Back up by itself', `<div class="panel"><p>Free. DexMaster saves your box to a private GitHub repo that only you can open, a little after every change. Every older copy stays there too.</p></div>
  <div class="panel"><h3>1. Make the private repo</h3><p style="margin-bottom:12px">The name and Private are filled in. Turn on <b>Add README</b>, then tap <b>Create repository</b>.</p><a class="btn block" href="${NEW_REPO}" target="_blank" rel="noopener noreferrer">Open GitHub: new repo</a></div>
  <div class="panel"><h3>2. Make a key for it</h3><ol class="steps"><li>Under <b>Repository access</b>, choose <b>Only select repositories</b> and pick <b>${REPO}</b>.</li><li>Tap <b>Generate token</b> at the bottom, and once more if it asks.</li><li>Copy the key. GitHub shows it only once.</li></ol><a class="btn block" href="${NEW_KEY}" target="_blank" rel="noopener noreferrer">Open GitHub: new key</a></div>
  <div class="panel"><h3>3. Paste it here</h3><label class="f">GitHub key<input type="password" id="gk" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="github_pat_…"></label><p class="err" id="ge" role="alert" hidden></p><button class="btn pri block" id="gc">Connect</button><p class="sm mut" style="margin-top:12px">The key opens only that one repo. It stays on this phone and lasts a year; the app tells you before it runs out. Saved there: your box, teams, battle log, what Dex remembers and your Home photo. Your AI keys are never included.</p></div>`, s => {
    const b = $('#gc', s.el), er = $('#ge', s.el), bad = m => { er.textContent = m; er.hidden = false; b.disabled = false; b.textContent = 'Connect'; };
    b.onclick = async () => {
      er.hidden = true; b.disabled = true; b.textContent = 'Checking'; try {
        const there = await connect($('#gk', s.el).value); $('#gk', s.el).value = '';
        if (there && there.n && store.box.length < there.n) { s.close(); after?.(); return found(there, after); }
        b.textContent = 'Saving your first backup'; await backupNow(true); s.close(); after?.(); toast('Done. Your box backs up by itself now');
      } catch (e) { if (on() && !cloud.at) { const m = e.message; disconnect(); return bad(m); } bad(e.message); }
    };
  });
}
/* A new phone, or the app was added again: a fuller copy is waiting on GitHub. */
function found(v, after) {
  sheet('Your backup is here', `<div class="pad" style="display:grid;gap:12px"><p>GitHub has ${pk(v.n)}, saved ${esc(ago(v.at))}. ${store.box.length ? `The app has ${n0(store.box.length)} right now.` : 'The app is empty right now.'}</p><p class="err" id="fe" role="alert" hidden></p><button class="btn pri" id="fr">Restore ${pk(v.n)}</button><button class="btn" id="fk">${store.box.length ? 'Keep what’s in the app' : 'Start empty'}</button></div>`, s => {
    $('#fr', s.el).onclick = async e => { e.target.disabled = true; e.target.textContent = 'Getting it'; try { const c = await fetchVersion(v.ref); s.close(); put(c); after?.(); } catch (x) { $('#fe', s.el).textContent = x.message; $('#fe', s.el).hidden = false; e.target.disabled = false; e.target.textContent = 'Try again'; } };
    $('#fk', s.el).onclick = () => { s.close(); if (store.box.length) backupNow(true).then(() => { toast('Backed up. The older copy is still there'); after?.(); }).catch(e => toast(e.message)); };
  });
}
export function versionsSheet(after) {
  const s = sheet('Older copies', '<div id="vl"><p class="pad mut">Looking on GitHub…</p></div>'); versions().then(l => {
    $('#vl', s.el).innerHTML = l.length ? `<div class="rows">${l.map((v, i) => `<button class="sp" data-i="${i}"><span class="t"><b>${pk(v.n)}</b><small>${esc(ago(v.at))}</small></span><span class="tag b">Restore</span></button>`).join('')}</div>` : '<p class="pad">Nothing saved yet.</p>';
    $$('[data-i]', s.el).forEach(b => b.onclick = async () => { b.disabled = true; try { await bring(l[+b.dataset.i].ref, () => { s.close(); after?.(); }); } catch (e) { toast(e.message); } b.disabled = false; });
  }).catch(e => { $('#vl', s.el).innerHTML = `<p class="pad err">${esc(e.message)}</p>`; });
}
/* The Backup panel in Settings. */
export function panel(el) {
  const s = store.settings, draw = () => {
    const c = on(), file = s.lastBackup ? `Last file saved ${esc(ago(s.lastBackup))}.` : 'No file saved yet.';
    el.innerHTML = `<div class="panel"><h3>Backup</h3>${c ? `<p class="${cloud.hold || cloud.err ? 'warn' : 'good'}" style="font-weight:600">${cloud.hold ? 'On hold' : cloud.err ? 'Backups need a look' : 'Backs up by itself'}</p><p class="sm" style="margin:4px 0 12px">${cloud.hold ? `Your box went from ${n0(cloud.n)} to ${pk(store.box.length)}, so the good copy wasn’t replaced.` : cloud.err ? esc(cloud.err) : ''} ${cloud.at ? `Last one ${esc(ago(cloud.at))}, ${pk(cloud.n)}.` : ''}</p>` : `<p style="margin-bottom:12px">Your box lives only on this phone. Let it back up by itself, or save a file to iCloud Drive now and then.</p>`}
    <div style="display:grid;gap:10px">${c ? `<button class="btn pri" id="bn">${cloud.hold ? 'Back up anyway' : 'Back up now'}</button><button class="btn" id="bv">Older copies</button>${cloud.err ? '<button class="btn" id="bs">Use a new key</button>' : ''}` : '<button class="btn pri" id="bs">Back up by itself, free</button>'}<button class="btn" id="bf">Save a file</button><a class="btn" href="#add-import">Restore from a file</a>${c ? '<button class="lnk" id="bd" style="min-height:44px">Disconnect GitHub</button>' : ''}</div><p class="sm mut" style="margin-top:12px">${file} In the share menu, choose Save to Files, then iCloud Drive.</p><p class="sm mut" id="bp" style="margin-top:6px"></p></div>`;
    const q = (i, f) => { const b = $('#' + i, el); if (b) b.onclick = () => f(b); };
    q('bs', () => cloudSheet(draw)); q('bv', () => versionsSheet(draw)); q('bf', async () => { if (await saveFile()) { toast('Backup saved'); draw(); } });
    q('bn', async b => { b.disabled = true; b.textContent = 'Saving'; try { await backupNow(true); toast('Backed up'); } catch (e) { toast(e.message); } draw(); });
    q('bd', () => confirmSheet('Disconnect GitHub?', 'Backups stop. The copies on GitHub stay there, and nothing in the app changes.', 'Disconnect', () => { disconnect(); draw(); }));
    navigator.storage?.persisted?.().then(p => { const x = $('#bp', el); if (x) x.textContent = p ? 'This phone protects the app’s storage from being cleared automatically.' : 'This phone may clear the app’s storage when it runs low on space, so a backup matters.'; }).catch(() => { });
  }; draw();
}
/* Home says something only when it has to. */
export function homeCard(el) {
  const k = need(), draw = () => homeCard(el); if (!k) { el.innerHTML = ''; return; }
  const T = { held: ['Backup on hold', `Your box went from ${n0(cloud.n)} to ${pk(store.box.length)}. The good copy on GitHub is safe. Did you mean to shrink it?`, [['bv', 'Get my box back', 1], ['bn', 'Yes, back up the smaller one']]], bad: ['Backups have stopped', esc(cloud.err), [['bs', 'Use a new key', 1], ['bn', 'Try again']]], old: ['Your backup key runs out soon', 'GitHub keys last a year. Make a new one and backups carry on.', [['bs', 'Make a new key', 1]]], never: ['Your box isn’t backed up', `${pk(store.box.length)} live only on this phone.`, [['bs', 'Back up by itself', 1], ['bf', 'Save a file'], ['bl', 'Later']]], stale: ['Time for a backup', `The last file is from ${day(new Date(store.settings.lastBackup).toISOString())}, and your box has changed since.`, [['bf', 'Save a file', 1], ['bs', 'Do it by itself'], ['bl', 'Later']]] }[k];
  el.innerHTML = `<div class="panel bkc"><h3>${T[0]}</h3><p style="margin-bottom:12px">${T[1]}</p><div class="bkb">${T[2].map(([i, t, p]) => `<button class="btn ${p ? 'pri' : ''}" id="${i}">${t}</button>`).join('')}</div></div>`;
  const q = (i, f) => { const b = $('#' + i, el); if (b) b.onclick = () => f(b); }; q('bs', () => cloudSheet(draw)); q('bv', () => versionsSheet(draw)); q('bf', async () => { if (await saveFile()) { toast('Backup saved'); draw(); } }); q('bl', () => { store.settings.bkLater = Date.now() + 3 * 864e5; store.save('settings'); draw(); });
  q('bn', async b => { b.disabled = true; try { await backupNow(true); toast('Backed up'); } catch (e) { toast(e.message); } draw(); });
}
