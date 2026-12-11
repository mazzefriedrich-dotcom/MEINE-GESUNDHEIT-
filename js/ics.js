// Kalenderdatei (.ics, iCalendar) für Erinnerungen – wird in jeden Kalender importiert.
const pad = (n) => String(n).padStart(2, '0');
const escIcs = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

function fold(line) {
  const out = [];
  while (line.length > 74) { out.push(line.slice(0, 74)); line = ' ' + line.slice(74); }
  out.push(line);
  return out.join('\r\n');
}
function stamp(d) {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

// r: { id, title, date: 'YYYY-MM-DD', time: 'HH:MM' | '', duration (min), repeat: none|daily|weekly|monthly|yearly, note, alarm (min vorher) }
export function buildICS(reminders, { neutral = false } = {}) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Meine Gesundheit//offline//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  const now = stamp(new Date());
  for (const r of reminders) {
    const [y, m, d] = r.date.split('-').map(Number);
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${r.id || Math.random().toString(36).slice(2)}@meine-gesundheit.local`);
    lines.push(`DTSTAMP:${now}`);
    if (r.time) {
      const [hh, mm] = r.time.split(':').map(Number);
      const start = new Date(y, m - 1, d, hh, mm);
      const end = new Date(start.getTime() + (r.duration || 30) * 60000);
      // lokale Zeit ohne Zeitzone („floating“) – passt in jeder Zeitzone zur Uhrzeit auf dem Gerät
      const f = (x) => `${x.getFullYear()}${pad(x.getMonth() + 1)}${pad(x.getDate())}T${pad(x.getHours())}${pad(x.getMinutes())}00`;
      lines.push(`DTSTART:${f(start)}`, `DTEND:${f(end)}`);
    } else {
      const next = new Date(y, m - 1, d + 1);
      lines.push(`DTSTART;VALUE=DATE:${y}${pad(m)}${pad(d)}`, `DTEND;VALUE=DATE:${next.getFullYear()}${pad(next.getMonth() + 1)}${pad(next.getDate())}`);
    }
    const rr = { daily: 'DAILY', weekly: 'WEEKLY', monthly: 'MONTHLY', yearly: 'YEARLY' }[r.repeat];
    if (rr) lines.push(`RRULE:FREQ=${rr}${r.interval > 1 ? ';INTERVAL=' + r.interval : ''}${r.count ? ';COUNT=' + r.count : ''}`);
    const title = neutral ? (r.neutralTitle || 'Erinnerung') : r.title;
    lines.push(fold(`SUMMARY:${escIcs(title)}`));
    if (!neutral && r.note) lines.push(fold(`DESCRIPTION:${escIcs(r.note)}`));
    const alarm = r.alarm ?? (r.time ? 30 : 0);
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', fold(`DESCRIPTION:${escIcs(title)}`),
      r.time ? `TRIGGER:-PT${alarm}M` : 'TRIGGER;RELATED=START:PT9H', 'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
