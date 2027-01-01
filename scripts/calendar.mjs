// The events as calendars an iPhone can subscribe to. Times have no zone on purpose: events start at the trainer's local time.
const BIG = /^(community-day|raid-day|max-battles|pokemon-go-tour|pokemon-go-fest|wild-area|safari-zone|city-safari|hatch-day|research-day|elite-raids)$/, WEEKLY = /^(raid-hour|pokemon-spotlight-hour|max-mondays)$/;
const t = s => s.replace(/[-:]/g, '').replace(/\.\d+/, '').slice(0, 15) + (/Z$/.test(s) ? 'Z' : ''), esc = s => String(s).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
/* Lines may be 75 bytes long at most; longer ones continue after a space. */
export function fold(s) { const out = []; let l = '', n = 0; for (const c of s) { const b = Buffer.byteLength(c); if (n + b > 73) { out.push(l); l = ''; n = 1; } l += c; n += b; } out.push(l); return out.join('\r\n '); }
export function calendar(events, name, now = new Date()) {
  const seen = new Set(), stamp = now.toISOString().slice(0, 10).replace(/-/g, '') + 'T000000Z', l = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DexMaster//Events//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + esc(name), 'REFRESH-INTERVAL;VALUE=DURATION:PT12H', 'X-PUBLISHED-TTL:PT12H'];
  for (const e of events) {
    if (/Z$/.test(e.start)) continue; // a fixed world time means one city's ticketed event, not something at home
    const id = (e.link || '').match(/events\/([\w-]+)/)?.[1] || (e.name + e.start).replace(/\W+/g, '-').toLowerCase(); if (seen.has(id) || !(Date.parse(e.end) > Date.parse(e.start))) continue; seen.add(id);
    const h = +e.start.slice(11, 13), early = h < 9; // half an hour before, but never at dawn: then it's 9 in the morning
    l.push('BEGIN:VEVENT', `UID:${id}@dexmaster`, 'DTSTAMP:' + stamp, 'DTSTART:' + t(e.start), 'DTEND:' + t(e.end), 'SUMMARY:' + esc(e.name), ...(e.about ? ['DESCRIPTION:' + esc(e.about)] : []), ...(e.link ? ['URL:' + e.link] : []), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(e.name), early ? `TRIGGER:PT${(9 - h) * 60 - +e.start.slice(14, 16)}M` : 'TRIGGER:-PT30M', 'END:VALARM', 'END:VEVENT');
  }
  return [...l, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
export const feeds = (events, now) => ({ 'calendar-big.ics': calendar(events.filter(e => BIG.test(e.type)), 'Pokémon GO big days', now), 'calendar-weekly.ics': calendar(events.filter(e => WEEKLY.test(e.type)), 'Pokémon GO weekly hours', now) });
