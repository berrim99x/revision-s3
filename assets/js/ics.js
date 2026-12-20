// تصدير الجدول إلى ملف .ics (يفتح في Google Calendar وتقويم الهاتف)
// المنطقة الزمنية: الجزائر (UTC+1 بلا توقيت صيفي).

const TZ = 'Africa/Algiers';
const VTIMEZONE = [
  'BEGIN:VTIMEZONE', `TZID:${TZ}`,
  'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'END:STANDARD',
  'END:VTIMEZONE',
];

const escText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// طيّ الأسطر الطويلة عند 75 بايت كما يطلب المعيار RFC 5545
function fold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts = [];
  let cur = '';
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (parts.length ? 74 : 75)) { parts.push(cur); cur = ''; }
    cur += ch;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

const dt = (date, hhmm) => `${date.replace(/-/g, '')}T${hhmm.replace(':', '')}00`;

export function planToICS(plan, modulesById, stamp = new Date(), titleOf = (t) => t.title) {
  const now = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Master2 Revision//AR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${escText('جدول المراجعة')}`, `X-WR-TIMEZONE:${TZ}`, ...VTIMEZONE];
  for (const day of plan.days) {
    for (const t of day.tasks) {
      const mod = modulesById[t.mid];
      const modName = mod ? (mod.short || mod.name) : '';
      let start, end, summary;
      if (t.type === 'exam') {
        start = t.time; end = t.end; summary = `امتحان: ${modName}`;
      } else if (t.start) {
        start = t.start; end = t.endTime; summary = `${modName ? modName + ' — ' : ''}${titleOf(t)}`;
      } else continue;
      lines.push('BEGIN:VEVENT',
        `UID:${escText(t.id)}-${day.date}@revision.local`,
        `DTSTAMP:${now}`,
        `DTSTART;TZID=${TZ}:${dt(day.date, start)}`,
        `DTEND;TZID=${TZ}:${dt(day.date, end)}`,
        `SUMMARY:${escText(summary)}`,
        `DESCRIPTION:${escText(t.type === 'exam' ? 'بالتوفيق' : `${t.minutes} دقيقة`)}`,
        'END:VEVENT');
    }
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
