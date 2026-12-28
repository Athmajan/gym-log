// The log itself: its shape, checks on files that come from outside, and merging a backup.
//
// { ex: {id: {name, sets, reps, note, rest, yt, gone?}},
//   workouts: [{id, name, ex: [exercise ids], gone?}],
//   days: [{id, w: workout id, date: 'YYYY-MM-DD', kg?: body weight, old?, log: {exercise id: {sets: [[kg, reps]], note}}}],
//   plans: [{id, w: workout id, date, time: 'HH:MM' or '', cal?: handed to Apple Calendar}],
//   backup: date of the last backup }
//
// Deleted exercises and workouts are only marked `gone`, so earlier results stay readable.

import { okTime } from './calendar.js';

export const empty = () => ({ ex: {}, workouts: [], days: [], plans: [], backup: '' });

export const full = l => (l?.sets || []).filter(s => s[0] !== '' || s[1] !== '');

const plain = o => o !== null && typeof o === 'object' && !Array.isArray(o);
const okId = k => typeof k === 'string' && /^[a-z][\w-]{0,39}$/i.test(k) && !(k in {});
const text = (v, max = 300) => String(v ?? '').slice(0, max);
const okDate = s => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
};

/** Returns a clean copy of an untrusted log, or throws an Error with a message for the user. */
export function clean(o) {
  if (!plain(o) || !plain(o.ex) || !Array.isArray(o.workouts) || !Array.isArray(o.days)) throw new Error('This is not a Gym log backup.');
  const bad = () => { throw new Error('This backup is damaged, so nothing was changed.'); };
  const out = empty();
  for (const [k, x] of Object.entries(o.ex)) {
    if (!okId(k) || !plain(x)) bad();
    out.ex[k] = { name: text(x.name) || 'Unnamed exercise', sets: Math.min(20, Math.max(1, Math.round(+x.sets) || 1)), reps: text(x.reps, 30), note: text(x.note), rest: text(x.rest, 30), yt: text(x.yt), ...(x.gone && { gone: 1 }) };
  }
  for (const w of o.workouts) {
    if (!plain(w) || !okId(w.id) || !Array.isArray(w.ex)) bad();
    out.workouts.push({ id: w.id, name: text(w.name) || 'Unnamed workout', ex: [...new Set(w.ex)].filter(e => Object.hasOwn(out.ex, e)), ...(w.gone && { gone: 1 }) });
  }
  for (const d of o.days) {
    if (!plain(d) || !okId(d.id) || !okDate(d.date) || !plain(d.log) || !out.workouts.some(w => w.id === d.w)) bad();
    const log = {};
    for (const [e, l] of Object.entries(d.log)) {
      if (!Object.hasOwn(out.ex, e) || !plain(l) || !Array.isArray(l.sets)) bad();
      log[e] = { sets: l.sets.slice(0, 50).map(s => Array.isArray(s) ? [text(s[0], 10), text(s[1], 10)] : bad()), note: text(l.note, 1000) };
    }
    out.days.push({ id: d.id, w: d.w, date: d.date, log, ...(text(d.kg, 10) && { kg: text(d.kg, 10) }), ...(d.old && { old: 1 }) });
  }
  // Logs from before the calendar have no plans.
  if (o.plans !== undefined && !Array.isArray(o.plans)) bad();
  for (const p of o.plans ?? []) {
    if (!plain(p) || !okId(p.id) || !okDate(p.date) || !okTime(p.time) || !out.workouts.some(w => w.id === p.w)) bad();
    out.plans.push({ id: p.id, w: p.w, date: p.date, time: p.time, ...(p.cal && { cal: 1 }) });
  }
  if (okDate(o.backup)) out.backup = o.backup;
  return out;
}

/** Everything recorded on a day as one string, to see whether it changed. It is '' when nothing was recorded. */
export const results = d => {
  const log = Object.entries(d.log)
    .map(([e, l]) => [e, full(l), l.note || ''])
    .filter(([, sets, note]) => sets.length || note)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return log.length || d.kg ? JSON.stringify([d.date, d.kg || '', log]) : '';
};

// Quotes a cell where needed. Text that a spreadsheet would run as a formula gets a ' in front.
const cell = v => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s) && isNaN(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

/** All results as a spreadsheet file, oldest first, with a row for each set. */
export function csv(s) {
  const rows = [['Date', 'Workout', 'Body weight (kg)', 'Exercise', 'Set', 'Weight (kg)', 'Reps', 'Notes']];
  for (const d of [...s.days].sort((a, b) => a.date.localeCompare(b.date))) {
    const day = [d.date, s.workouts.find(w => w.id === d.w)?.name, d.kg], before = rows.length;
    for (const [e, l] of Object.entries(d.log)) {
      const sets = full(l), name = s.ex[e]?.name;
      sets.forEach((q, i) => rows.push([...day, name, i + 1, q[0], q[1], i ? '' : l.note]));
      if (!sets.length && l.note) rows.push([...day, name, '', '', '', l.note]);
    }
    if (rows.length === before) rows.push([...day, '', '', '', '', '']);
  }
  // The mark in front tells Excel that the text is UTF-8.
  return '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** Adds what `b` has and `a` lacks. Nothing already in `a` is changed or removed. */
export function merge(a, b) {
  const known = new Set(Object.keys(a.ex));
  for (const [k, x] of Object.entries(b.ex)) {
    a.ex[k] ??= x;
    a.ex[k].yt ||= x.yt;
  }
  for (const w of b.workouts) {
    const mine = a.workouts.find(x => x.id === w.id);
    if (!mine) a.workouts.push(w);
    else mine.ex.push(...w.ex.filter(e => !known.has(e) && !mine.ex.includes(e)));
  }
  for (const d of b.days) {
    const mine = a.days.find(x => x.id === d.id);
    if (!mine) { a.days.push(d); continue; }
    if (!d.old) delete mine.old;
    if (d.kg) mine.kg ||= d.kg;
    for (const [e, l] of Object.entries(d.log)) if (!full(mine.log[e]).length && !mine.log[e]?.note) mine.log[e] = l;
  }
  for (const p of b.plans) if (!a.plans.some(x => x.id === p.id)) a.plans.push(p);
  return a;
}

/** The id and start time of a YouTube link, or null when it is not one. */
export function video(link) {
  let u;
  try { u = new URL(/^https?:/i.test(link) ? link : 'https://' + link); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, ''), parts = u.pathname.split('/');
  const id = host === 'youtu.be' ? parts[1] : host !== 'youtube.com' ? '' : parts[1] === 'watch' ? u.searchParams.get('v') : ['shorts', 'embed', 'live'].includes(parts[1]) ? parts[2] : '';
  if (!/^[\w-]{11}$/.test(id || '')) return null;
  const t = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(u.searchParams.get('t') || u.searchParams.get('start') || '') || [];
  return { id, start: (+t[1] || 0) * 3600 + (+t[2] || 0) * 60 + (+t[3] || 0) };
}
