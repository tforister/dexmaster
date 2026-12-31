// Loads the vendored PvPoke battle engine inside a Node vm context.
import vm from 'node:vm'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ENGINE_FILES = ['shim.js', 'DamageCalculator.js', 'TimelineEvent.js', 'TimelineAction.js', 'ActionLogic.js', 'Pokemon.js', 'Battle.js'];
export function loadEngine(gamemaster) {
  const ctx = vm.createContext({ console: { log() {}, error() {}, warn() {} } });
  for (const f of ENGINE_FILES) vm.runInContext(fs.readFileSync(path.join(root, 'vendor/pvpoke', f), 'utf8'), ctx, { filename: f });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/sim-core.js'), 'utf8'), ctx, { filename: 'sim-core.js' });
  ctx.__gm = gamemaster; vm.runInContext('GameMaster.getInstance().load(__gm)', ctx);
  return ctx.SimCore;
}
