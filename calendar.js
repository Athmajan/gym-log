// Dates for the calendar screen, and calendar files for Apple Calendar.
// Dates are local 'YYYY-MM-DD' strings and times 'HH:MM', or '' for the whole day.

const two = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const local = (date, time = '12:00') => new Date(...date.split('-').map((n, i) => n - (i === 1)), ...time.split(':').map(Number));

export const okTime = t => t === '' || (typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t));

export const addDays = (date, n) => {
  const d = local(date);
  d.setDate(d.getDate() + n);
  return iso(d);
};

export const addMonths = (month, n) => {
  const [y, m] = month.split('-').map(Number);
  return iso(new Date(y, m - 1 + n, 1)).slice(0, 7);
};

/** The dates of a month, with '' for the blanks before its first day. Weeks start on Monday. */
export const monthGrid = month => {
  const [y, m] = month.split('-').map(Number);
  const blanks = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const count = new Date(y, m, 0).getDate();
  return [...Array(blanks).fill(''), ...Array.from({ length: count }, (_, i) => `${month}-${two(i + 1)}`)];
};

const quote = s => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
// Calendar files allow 75 bytes a line. Longer lines go on in the next one, after a space.
const fold = line => {
  const out = [];
  let part = '',
    size = 0;
  for (const c of line) {
    const n = new TextEncoder().encode(c).length;
    if (size + n > 74) {
      out.push(part);
      part = ' ';
      size = 1;
    }
    part += c;
    size += n;
  }
  return [...out, part].join('\r\n');
};
const file = events => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gym log//EN', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR', ''].map(fold).join('\r\n');
const utc = d => d.toISOString().replace(/[-:]|\.\d+/g, '');

/** A calendar file with one event for each plan: an hour long, or all day when it has no time. */
export const ics = (plans, name, now = new Date()) =>
  file(
    plans.flatMap(p => {
      const start = local(p.date, p.time || '00:00');
      const day = s => s.replaceAll('-', '');
      return [
        'BEGIN:VEVENT',
        // The time is part of the id, because iOS ignores a changed event whose id it already has.
        `UID:${p.id}-${day(p.date)}${p.time.replace(':', '')}@gym-log`,
        `DTSTAMP:${utc(now)}`,
        ...(p.time ? [`DTSTART:${utc(start)}`, `DTEND:${utc(new Date(+start + 36e5))}`] : [`DTSTART;VALUE=DATE:${day(p.date)}`, `DTEND;VALUE=DATE:${day(addDays(p.date, 1))}`]),
        `SUMMARY:${quote(name(p))}`,
        'END:VEVENT',
      ];
    }),
  );

/** A calendar file with a reminder to export, every Wednesday and Sunday at 20:00 on the phone's own clock. */
export const reminder = (now = new Date()) => {
  let day = iso(now);
  while (![0, 3].includes(local(day).getDay())) day = addDays(day, 1);
  day = day.replaceAll('-', '');
  return file([
    'BEGIN:VEVENT',
    'UID:export-reminder@gym-log',
    `DTSTAMP:${utc(now)}`,
    `DTSTART:${day}T200000`,
    `DTEND:${day}T201500`,
    'RRULE:FREQ=WEEKLY;BYDAY=WE,SU',
    'SUMMARY:Export Gym log results',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Export Gym log results',
    'TRIGGER:PT0S',
    'END:VALARM',
    'END:VEVENT',
  ]);
};

/**
 * A link that runs the "Gym log" shortcut in Apple's Shortcuts app, which adds each plan as an hour-long event.
 * Every plan needs a time. The shortcut gets {"events": [{"title", "start", "end"}]} as its input.
 */
export const shortcutLink = (plans, name) => {
  const at = d => {
    const off = -d.getTimezoneOffset(),
      size = Math.abs(off);
    return `${iso(d)}T${two(d.getHours())}:${two(d.getMinutes())}:00${off < 0 ? '-' : '+'}${two(Math.floor(size / 60))}:${two(size % 60)}`;
  };
  const events = plans.map(p => {
    const start = local(p.date, p.time);
    return { title: name(p), start: at(start), end: at(new Date(+start + 36e5)) };
  });
  return `shortcuts://run-shortcut?name=${encodeURIComponent('Gym log')}&input=text&text=${encodeURIComponent(JSON.stringify({ events }))}`;
};
