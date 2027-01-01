// Raids and Max Battles in one place: who's up, your team for each, the ones you saved, and what's coming.
import { DB, load } from '../db.js';
import { $, $$, esc } from '../ui.js';
import { store } from '../store.js';
import { raidPart, maxPart, openParty, openMax } from './party.js';
import { evalSoon } from './box.js';
let root, max = false;
function draw() {
  $$('[data-m]', root).forEach(b => b.setAttribute('aria-selected', (b.dataset.m === 'max') === max)); $('#sb', root).textContent = max ? 'Three of your Dynamax and Gigantamax Pokémon for every boss.' : 'Tap a boss for its catch CP and your best six.'; const el = $('#rp', root); el.innerHTML = ''; (max ? maxPart : raidPart)(el, draw);
}
export default {
  async show(el, arg = '') {
    root = el; document.documentElement.dataset.lg = 'M'; const [k, id] = arg.split('~'); max = k === 'max'; if (store.box.length) await evalSoon(); if (!el.isConnected) return;
    el.innerHTML = `<header class="field slim"><h1>Raids</h1><p class="sub" id="sb"></p></header><div class="seg" role="tablist" style="margin-top:14px"><button role="tab" data-m="raid">Raids</button><button role="tab" data-m="max">Max Battles</button></div><div id="rp"></div>`;
    $$('[data-m]', el).forEach(b => b.onclick = () => { max = b.dataset.m === 'max'; draw(); }); draw(); if (id && DB.sp.has(id)) k === 'max' ? openMax(id) : openParty(id);
  }
};
