// Talking to Dex. Three ways to hear the trainer, best one first:
// live: the browser's own speech recognition (Safari and Chrome, not iPhone Home Screen apps, where it doesn't work).
// record: the app records the question and Google's free tier writes it down (needs the trainer's Google key).
// keyboard: the microphone key on the phone's own keyboard. Always works.
import { plainText, AskError } from './ask.js';

const UA = navigator.userAgent, iOS = /iP(hone|ad|od)/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const app = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches, safari = iOS && /Safari\//.test(UA) && !/(CriOS|FxiOS|EdgiOS|OPiOS|OPT|GSA|DuckDuckGo|Brave)/.test(UA);
let liveBroken = false;
export function way(ai) { if (SR && !liveBroken && (iOS ? safari && !app() : true)) return 'live'; return navigator.mediaDevices?.getUserMedia && (window.AudioContext || window.webkitAudioContext) && ai.gkey ? 'record' : 'keyboard'; }

let ctx; const audio = () => ctx ||= new (window.AudioContext || window.webkitAudioContext)();
/* iPhones only allow sound and microphone set-up inside a tap, so call this first. */
export function unlock(ai) { try { if (way(ai) === 'record') audio().resume?.(); } catch { } try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch { } }

const denied = () => new AskError('mic', 'The microphone is blocked. Allow it for this site in your browser’s settings.');
/* Listens for one question. onlevel gets 0 to 1 for the meter; stop() finishes early. */
export function listen({ ai, onpartial, onlevel, onheard }) {
  const how = way(ai); if (how === 'live') return live({ onpartial, onlevel, ai, onheard }); if (how === 'record') return record({ ai, onlevel, onheard });
  return { done: Promise.reject(new AskError('mic', 'Tap the microphone on your keyboard to talk.')), stop() { }, cancel() { } };
}
function live(o) {
  const r = new SR(); let text = '', dead = false, next = null; r.lang = /^en/i.test(navigator.language) ? navigator.language : 'en-US'; r.interimResults = true; r.maxAlternatives = 1;
  const done = new Promise((ok, no) => {
    r.onresult = e => { text = [...e.results].map(x => x[0].transcript).join(' ').replace(/\s+/g, ' ').trim(); o.onpartial?.(text); o.onlevel?.(.4 + Math.random() * .5); };
    r.onerror = e => { if (dead || e.error === 'no-speech' || e.error === 'aborted') return; dead = true; if (e.error === 'not-allowed' && !/service/.test(e.error)) return no(denied()); liveBroken = true; if (way(o.ai) === 'record') { next = record(o); next.done.then(ok, no); } else no(new AskError('mic', 'Speech recognition isn’t working here. Tap the microphone on your keyboard to talk.')); };
    r.onend = () => { if (!dead) { dead = true; ok(text); } }; try { r.start(); } catch { dead = true; no(new AskError('mic', 'The microphone didn’t start. Try again.')); }
  });
  return { done, stop() { next ? next.stop() : r.stop(); }, cancel() { text = ''; next ? next.cancel() : r.abort(); } };
}
function record({ ai, onlevel, onheard }) {
  let stream, node, src, finish, gone = false; const A = audio(), parts = []; let loud = 0, quiet = 0, floor = .004, began = 0;
  const close = () => { node?.disconnect(); src?.disconnect(); stream?.getTracks().forEach(t => t.stop()); }; // letting go of the microphone also brings the speaker back to full volume
  const done = (async () => {
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch (e) { throw e?.name === 'NotAllowedError' ? denied() : new AskError('mic', 'No microphone was found.'); }
    if (gone) { close(); return ''; } await A.resume?.(); src = A.createMediaStreamSource(stream); node = A.createScriptProcessor(4096, 1, 1); const t0 = performance.now(), tick = 4096 / A.sampleRate;
    await new Promise(ok => { finish = ok; node.onaudioprocess = e => { const d = e.inputBuffer.getChannelData(0); parts.push(new Float32Array(d)); let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] * d[i]; const v = Math.sqrt(s / (d.length / 4)), on = v > Math.max(.012, floor * 3.2); if (!on) floor = floor * .9 + v * .1; onlevel?.(Math.min(1, v * 9)); if (on) { loud += tick; quiet = 0; began ||= performance.now(); } else quiet += tick; const T = (performance.now() - t0) / 1000; if ((loud > .25 && quiet > 1.5) || (loud <= .25 && T > 8) || T > 60) ok(); }; src.connect(node); node.connect(A.destination); });
    close(); if (gone || loud < .2) return ''; onheard?.(); return write(ai, wav(parts, A.sampleRate));
  })();
  return { done, stop() { finish?.(); }, cancel() { gone = true; finish?.(); } };
}
/* 16 kHz mono WAV: small, and every phone can make it the same way. */
export function wav(parts, rate) {
  const n = parts.reduce((s, p) => s + p.length, 0), all = new Float32Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; } const k = rate / 16000, m = Math.floor(n / k), b = new DataView(new ArrayBuffer(44 + m * 2)), str = (i, s) => { for (let j = 0; j < s.length; j++) b.setUint8(i + j, s.charCodeAt(j)); };
  str(0, 'RIFF'); b.setUint32(4, 36 + m * 2, true); str(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 16000, true); b.setUint32(28, 32000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); str(36, 'data'); b.setUint32(40, m * 2, true);
  for (let i = 0; i < m; i++) { const a = Math.floor(i * k), z = Math.max(a + 1, Math.floor((i + 1) * k)); let s = 0; for (let j = a; j < z; j++) s += all[j] || 0; b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s / (z - a))) * 32767, true); } return new Uint8Array(b.buffer);
}
async function write(ai, bytes) {
  let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); let r;
  try { r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', { method: 'POST', headers: { 'x-goog-api-key': ai.gkey, 'content-type': 'application/json' }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'audio/wav', data: btoa(s) } }, { text: 'Write down exactly what this Pokémon GO player says, with Pokémon and move names spelled correctly. Reply with their words only. If nobody speaks, reply with [silence].' }] }], generationConfig: { maxOutputTokens: 400 } }) }); } catch { throw new AskError('offline', 'No connection. Check your signal and try again.'); }
  if (!r.ok) throw new AskError('mic', r.status === 429 ? 'That’s Google’s free limit for now. Type your question, or try again in a few minutes.' : 'Google couldn’t turn that into text. Try again, or type it.');
  const t = ((await r.json()).candidates?.[0]?.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('').trim(); return /^\[?silence\]?\.?$/i.test(t) ? '' : t.replace(/^["“]|["”]$/g, '').slice(0, 600);
}

/* ---------- speaking ---------- */
export const canSpeak = () => 'speechSynthesis' in window;
export const spoken = a => plainText(a).replace(/\*\*|__|`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^\s*[-•*]\s+/gm, '').replace(/\bCP\b/g, 'C P').replace(/\bIVs\b/g, 'I Vs').replace(/\bHP\b/g, 'H P').replace(/\bXL\b/g, 'X L').replace(/(\d+)\/(\d+)\/(\d+)/g, '$1, $2, $3').replace(/#(\d)/g, 'number $1').replace(/[★✓⟦⟧]/g, '').replace(/[ \t]+/g, ' ').trim();
let turn = 0;
export function hush() { turn++; try { speechSynthesis.cancel(); } catch { } }
export async function speak(a) {
  if (!canSpeak()) return; hush(); const me = turn, vs = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)), best = v => (/premium/i.test(v.name) ? 6 : 0) + (/enhanced|natural/i.test(v.name) ? 4 : 0) + (/samantha|ava|zoe|evan|aria|google us/i.test(v.name) ? 2 : 0) + (/en[-_]US/i.test(v.lang) ? 1 : 0) + (v.localService ? .5 : 0), voice = vs.sort((x, y) => best(y) - best(x))[0];
  const bits = spoken(a).split(/(?<=[.!?])\s+|\n+/).filter(Boolean).reduce((l, s) => { const p = l[l.length - 1]; if (p && (p + s).length < 180) l[l.length - 1] = p + ' ' + s; else l.push(s); return l; }, []);
  for (const b of bits) { if (me !== turn) return; await new Promise(ok => { const u = new SpeechSynthesisUtterance(b); if (voice) { u.voice = voice; u.lang = voice.lang; } u.rate = 1.04; const t = setTimeout(ok, 4000 + b.length * 130); u.onend = u.onerror = () => { clearTimeout(t); ok(); }; speechSynthesis.speak(u); }); } // the timer covers phones that never report the end
}
