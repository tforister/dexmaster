// Makes an iPhone Voice Control file (.voicecontrolcommands) whose gestures swipe through your storage while you record.
// Same format iOS writes when you export custom commands: an XML plist whose gestures are archived AXMutableReplayableGesture
// objects. Points are absolute, so the file is made for one screen size.
const EPOCH = 978307200; // Apple counts seconds from 2001

/* ---------- a small binary property list writer ---------- */
const UID = n => ({ uid: n }), REAL = n => ({ real: n });
function bplist(objects, top) { // objects: the archiver's own flat list, referenced by UID
  const flat = [], strs = new Map(), add = v => { // returns this value's index in the binary file
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || v.uid !== undefined || v.real !== undefined) { const k = typeof v === 'object' ? JSON.stringify(v) : typeof v + v; if (strs.has(k)) return strs.get(k); const i = flat.push({ v }) - 1; strs.set(k, i); return i; }
    const o = {}, i = flat.push(o) - 1; if (Array.isArray(v)) o.arr = v.map(add); else { o.keys = Object.keys(v).map(add); o.vals = Object.values(v).map(add); } return i;
  };
  add({ $version: 100000, $archiver: 'NSKeyedArchiver', $top: { root: UID(top) }, $objects: objects });
  const ref = flat.length < 256 ? 1 : flat.length < 65536 ? 2 : 4, out = [], off = [], int = (n, s) => { for (let k = s - 1; k >= 0; k--) out.push(Math.floor(n / 2 ** (8 * k)) & 255); };
  const num = n => { const s = n < 256 ? 0 : n < 65536 ? 1 : 2; out.push(0x10 | s); int(n, 1 << s); }, head = (t, n) => { if (n < 15) out.push(t | n); else { out.push(t | 15); num(n); } };
  for (const c of 'bplist00') out.push(c.charCodeAt(0));
  for (const o of flat) {
    off.push(out.length); const v = o.v;
    if (o.arr) { head(0xa0, o.arr.length); o.arr.forEach(i => int(i, ref)); } else if (o.keys) { head(0xd0, o.keys.length); [...o.keys, ...o.vals].forEach(i => int(i, ref)); }
    else if (typeof v === 'boolean') out.push(v ? 9 : 8); else if (typeof v === 'number') num(v); else if (typeof v === 'string') { head(0x50, v.length); for (const c of v) out.push(c.charCodeAt(0)); }
    else if (v.uid !== undefined) { const s = v.uid < 256 ? 1 : v.uid < 65536 ? 2 : 4; out.push(0x80 | (s - 1)); int(v.uid, s); } else { out.push(0x23); const b = new DataView(new ArrayBuffer(8)); b.setFloat64(0, v.real); for (let k = 0; k < 8; k++) out.push(b.getUint8(k)); }
  }
  const table = out.length, os = table < 65536 ? 2 : table < 2 ** 24 ? 3 : 4; off.forEach(x => int(x, os)); int(0, 6); out.push(os, ref); int(flat.length, 8); int(0, 8); int(table, 8); return Uint8Array.from(out);
}
/* strokes: [{ at, pts: [[x, y, seconds since the stroke began]…], up }] */
export function archive(strokes, t0) {
  const O = ['$null', null], put = v => O.push(v) - 1, kF = put('Fingers'), kO = put('Forces'), kT = put('Time'), cls = (...n) => put({ $classname: n[0], $classes: [...n, 'NSObject'] });
  const cVal = cls('NSValue'), cMut = cls('NSMutableDictionary', 'NSDictionary'), cDic = cls('NSDictionary'), cArr = cls('NSMutableArray', 'NSArray'), cRoot = cls('AXMutableReplayableGesture', 'AXReplayableGesture'), zero = put(REAL(0)), one = put(1), none = put({ 'NS.keys': [], 'NS.objects': [], $class: UID(cMut) }), ev = [];
  const event = (f, o, t) => ev.push(UID(put({ 'NS.keys': [UID(kF), UID(kO), UID(kT)], 'NS.objects': [UID(f), UID(o), UID(put(REAL(t)))], $class: UID(cDic) })));
  strokes.forEach((s, i) => { // finger numbers go round 1, 2, 3: a phone reuses them too, and high ones may not play
    const id = put(i % 3 + 1), force = put({ 'NS.keys': [UID(id)], 'NS.objects': [UID(zero)], $class: UID(cMut) });
    for (const [x, y, t] of s.pts) { const v = put({ 'NS.pointval': UID(put(`{${x.toFixed(3)}, ${y.toFixed(3)}}`)), $class: UID(cVal), 'NS.special': 1 }); event(put({ 'NS.keys': [UID(id)], 'NS.objects': [UID(v)], $class: UID(cMut) }), force, t0 + s.at + t); }
    event(none, none, t0 + s.at + s.up);
  });
  O[1] = { $class: UID(cRoot), AllEvents: UID(put({ 'NS.objects': ev, $class: UID(cArr) })), Version: UID(one), ArePointsDeviceRelative: false }; return bplist(O, 1);
}
/* ---------- the movements ---------- */
const HZ = 1 / 60;
function drag(at, [x0, y0], [x1, y1], sec, hold = 0) { // hold keeps the finger still before lifting, so a scroll stops where it is
  const n = Math.max(6, Math.round(sec / HZ)), pts = []; for (let k = 0; k <= n; k++) { const f = k / n, e = hold ? 1 - (1 - f) ** 2 : f; pts.push([x0 + (x1 - x0) * e, y0 + (y1 - y0) * e, k * HZ]); } for (let k = 1; k <= Math.round(hold / HZ); k += 3) pts.push([x1, y1 + (k % 2) * .5, (n + k) * HZ]); return { at, pts, up: (n + 1) * HZ + hold };
}
/* ivs: appraisal open, swipe to the next. moves: scroll to the attacks in two steps, then swipe; the game goes back to the top by itself. */
export const PACE = { quick: 1.05, steady: 1.4 };
/* max: for Dynamax and Gigantamax. Scrolls three times, past the attacks to the Max Moves, rests, then swipes. No appraisal. */
/* combo: both at once, two Pokémon at a time, so the appraisal opens and closes only once per pair.
   first: rest at the top, scroll to the attacks, tap the appraise medal (which also jumps back to the top), swipe with it open.
   second: read the appraisal, tap it away on the Pokémon itself, rest, scroll to the attacks, swipe. */
const MEDAL = [.858, .8426], AWAY = [.5, .27], tap = (at, x, y) => ({ at, pts: [[x, y, 0], [x, y + .3, .035], [x, y, .07]], up: .09 });
/* Where the fingers end up. iOS leaves a grey dot at each of these while a gesture plays; the scanner removes them. */
export const RESTS = [[.24, .45], [.24, .5], [.16, .52], MEDAL, AWAY];
export function strokes(kind, count, w, h, pace = PACE.steady) {
  const out = []; let t = .3; const swipe = () => { out.push(drag(t, [w * .84, h * .52], [w * .16, h * .52], .2)); };
  const k0 = pace / PACE.steady, down = () => { out.push(drag(t, [w * .24, h * .8], [w * .24, h * .45], .32, .14)); t += .48 + .68 * k0; out.push(drag(t, [w * .24, h * .8], [w * .24, h * .5], .3, .14)); t += .46 + .62 * k0; };
  if (kind === 'combo') {
    for (let i = 0; i < count; i++) {
      if (i % 2 === 0) { t += .6 * k0; down(); out.push(tap(t, w * MEDAL[0], h * MEDAL[1])); t += .55 + .95 * k0; swipe(); t += .62; } else { t += .75 * k0; out.push(tap(t, w * AWAY[0], h * AWAY[1])); t += .6 + .6 * k0; down(); swipe(); t += .62; }
    } return out;
  }
  if (kind === 'list') { // the storage list, 2.7 rows at a time, each time at rest for a moment. The finger runs between two columns, so the dot it leaves covers nobody
    for (let i = 0; i < Math.ceil(count / 8.1); i++) { out.push(drag(t, [w * .342, h * .76], [w * .342, h * .31], .42, .14)); t += .58 + .32 * k0; } return out;
  }
  if (kind === 'max') {
    for (let i = 0; i < count; i++) { t += .6 * k0; down(); out.push(drag(t, [w * .24, h * .8], [w * .24, h * .45], .32, .14)); t += .48 + .85 * k0; swipe(); t += .5; } return out;
  }
  for (let i = 0; i < count; i++) {
    if (kind === 'ivs') { swipe(); t += pace; continue; }
    const k = pace / PACE.steady; t += .55 * k; out.push(drag(t, [w * .24, h * .8], [w * .24, h * .45], .32, .14)); t += .5 + .65 * k; out.push(drag(t, [w * .24, h * .8], [w * .24, h * .5], .3, .14)); t += .48 + .6 * k; swipe(); t += .45;
  }
  return out;
}
export const secondsFor = (kind, count, pace) => { const s = strokes(kind, count, 400, 800, pace), l = s[s.length - 1]; return Math.round(l.at + l.up); };
/* No numbers in the phrases beyond “one”: “ten” never worked on a real iPhone, most likely because iOS writes it down as 10. */
export const COMMANDS = [['list', 100, 'List small'], ['list', 1000, 'List large'], ['list', 2200, 'List max'], ['ivs', 1, 'Scan one'], ['ivs', 10, 'Scan small'], ['ivs', 25, 'Scan medium'], ['ivs', 50, 'Scan large'], ['ivs', 100, 'Scan giant'], ['ivs', 180, 'Scan max'], ['combo', 2, 'Combo one'], ['combo', 10, 'Combo small'], ['combo', 26, 'Combo medium'], ['combo', 50, 'Combo large'], ['moves', 1, 'Attack one'], ['moves', 10, 'Attack small'], ['moves', 25, 'Attack medium'], ['moves', 50, 'Attack large'], ['max', 1, 'Max one'], ['max', 10, 'Max small'], ['max', 25, 'Max medium'], ['max', 50, 'Max large']];
/* The same phrase always has the same number, so importing a newer file should replace a command and not add it a second time. Files from
   before 6.6 numbered them by date: a phrase that was imported twice from those most likely plays neither. */
export const commandId = say => `Custom.${(7e8 + [...say].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 99999989, 7)).toFixed(6)}`;
/* ---------- the file ---------- */
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 3) s += btoa(String.fromCharCode(...u.subarray(i, i + 3))); return s.replace(/(.{76})/g, '$1\n'); };
const xml = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])), uuid = () => (crypto.randomUUID?.() || '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16))).toUpperCase();
export function gestureFile({ w, h, pace = PACE.steady, lang = 'en_US', now = Date.now() / 1000, only = null }) {
  const t = now - EPOCH, iso = new Date(now * 1000).toISOString().slice(0, 19) + 'Z', cmds = COMMANDS.filter(c => !only || c[0] === only).map(([kind, n, say]) => { const id = commandId(say); return `\t\t<key>${id}</key>
\t\t<dict>
\t\t\t<key>CommandID</key>\n\t\t\t<string>${id}</string>
\t\t\t<key>ConfirmationRequired</key>\n\t\t\t<false/>
\t\t\t<key>CustomCommands</key>\n\t\t\t<dict>\n\t\t\t\t<key>${lang}</key>\n\t\t\t\t<array>\n\t\t\t\t\t<string>${xml(say)}</string>\n\t\t\t\t</array>\n\t\t\t</dict>
\t\t\t<key>CustomGesture</key>\n\t\t\t<data>\n${b64(archive(strokes(kind, n, w, h, pace), t))}\n\t\t\t</data>
\t\t\t<key>CustomModifyDate</key>\n\t\t\t<date>${iso}</date>
\t\t\t<key>CustomScope</key>\n\t\t\t<string>com.apple.speech.SystemWideScope</string>
\t\t\t<key>CustomType</key>\n\t\t\t<string>RunGesture</string>
\t\t</dict>`; });
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>CommandsTable</key>
\t<dict>
${cmds.join('\n')}
\t</dict>
\t<key>ExportDate</key>\n\t<real>${t.toFixed(6)}</real>
\t<key>SystemVersion</key>
\t<dict>
\t\t<key>BuildID</key>\n\t\t<string>${uuid()}</string>
\t\t<key>ProductBuildVersion</key>\n\t\t<string>21F90</string>
\t\t<key>ProductCopyright</key>\n\t\t<string>1983-2024 Apple Inc.</string>
\t\t<key>ProductName</key>\n\t\t<string>iPhone OS</string>
\t\t<key>ProductVersion</key>\n\t\t<string>17.5.1</string>
\t\t<key>SystemImageID</key>\n\t\t<string>${uuid()}</string>
\t</dict>
</dict>
</plist>
`;
}
