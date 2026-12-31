let w, n = 0; const wait = new Map();
export function sim(fn, ...args) {
  if (!w) {
    w = new Worker('js/worker.js');
    w.onmessage = e => { const p = wait.get(e.data.n); wait.delete(e.data.n); e.data.err ? p.no(new Error(e.data.err)) : p.ok(e.data.r); };
    w.onerror = e => { wait.forEach(p => p.no(new Error(e.message || 'The simulator could not start.'))); wait.clear(); w = null; };
  }
  return new Promise((ok, no) => { wait.set(++n, { ok, no }); w.postMessage({ n, fn, args }); });
}
