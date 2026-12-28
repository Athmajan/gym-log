import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, addMonths, ics, monthGrid, reminder, shortcutLink } from '../calendar.js';
import { clean, csv, merge, results, video } from '../data.js';

const log = () => ({
  ex: { row: { name: 'Row', sets: 3, reps: '6-10', note: '', rest: '2 min', yt: '' } },
  workouts: [{ id: 'a', name: 'A', ex: ['row'] }],
  days: [{ id: 'd', w: 'a', date: '2026-12-24', log: { row: { sets: [['42', '8']], note: '' } } }],
  plans: [{ id: 'p', w: 'a', date: '2027-01-07', time: '18:00' }],
  backup: '',
});

test('clean keeps a good log', () => assert.deepEqual(clean(log()), log()));

test('clean refuses damaged or hostile files', () => {
  for (const o of [null, [], {}, { ex: {}, workouts: 1, days: [] }]) assert.throws(() => clean(o));
  const change = f => { const o = log(); f(o); return o; };
  assert.throws(() => clean(change(o => (o.days[0].date = '2026-02-31'))));
  assert.throws(() => clean(change(o => (o.days[0].w = 'nope'))));
  assert.throws(() => clean(change(o => (o.workouts[0].id = '"><img src=x>'))));
  assert.throws(() => clean(JSON.parse('{"ex":{"__proto__":{"name":"x"}},"workouts":[],"days":[]}')));
  assert.throws(() => clean({ ex: { constructor: { name: 'x' } }, workouts: [], days: [] }));
});

test('clean accepts a log from before the calendar, and refuses bad plans', () => {
  const { plans, ...old } = log();
  assert.deepEqual(clean(old), { ...old, plans: [] });
  for (const bad of [{ time: '25:00' }, { date: 'x' }, { w: 'nope' }, { id: '"' }]) assert.throws(() => clean({ ...log(), plans: [{ ...plans[0], ...bad }] }));
});

test('merge keeps plans on the phone and adds new ones', () => {
  const file = log();
  file.plans = [{ ...file.plans[0], time: '07:00' }, { id: 'q', w: 'a', date: '2027-01-14', time: '' }];
  assert.deepEqual(merge(log(), file).plans.map(p => p.id + p.time), ['p18:00', 'q']);
});

test('calendar dates', () => {
  assert.equal(addDays('2026-12-28', 7), '2027-01-04');
  assert.equal(addDays('2027-03-27', 1), '2027-03-28'); // clocks change
  assert.equal(addMonths('2026-12', 1), '2027-01');
  const g = monthGrid('2027-02'); // starts on a Monday
  assert.equal(g[0], '2027-02-01');
  assert.equal(g.length, 28);
  assert.equal(monthGrid('2026-12').indexOf('2026-12-01'), 1); // a Tuesday
});

test('calendar file', () => {
  const t = ics([{ id: 'p', date: '2027-01-07', time: '18:00' }, { id: 'q', date: '2026-12-31', time: '' }], () => 'Legs, arms; ' + 'ä'.repeat(60), new Date(0));
  const start = new Date(2027, 0, 7, 18).toISOString().replace(/[-:]|\.\d+/g, '');
  assert.ok(t.includes(`DTSTART:${start}\r\n`));
  assert.ok(t.includes('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101'));
  assert.ok(t.includes('SUMMARY:Legs\\, arms\\; '));
  assert.ok(t.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
  assert.ok(t.replace(/\r\n /g, '').includes('ä'.repeat(60)));
  assert.equal(new Set(t.match(/UID:.*/g)).size, 2);
});

test('shortcut link', () => {
  const link = shortcutLink([{ date: '2026-12-31', time: '23:30' }, { date: '2027-07-01', time: '18:00' }], () => 'Legs & "arms" + ä');
  assert.ok(link.startsWith('shortcuts://run-shortcut?name=Gym%20log&input=text&text=%7B'));
  const { events } = JSON.parse(decodeURIComponent(link.split('&text=')[1]));
  assert.equal(events[0].title, 'Legs & "arms" + ä');
  assert.match(events[0].start, /^2026-12-31T23:30:00[+-]\d\d:\d\d$/);
  assert.match(events[0].end, /^2027-01-01T00:30:00/);
  assert.equal(+new Date(events[1].start), +new Date(2027, 6, 1, 18));
});

test('merge adds what is missing and never changes what is there', () => {
  const mine = log(), file = log();
  mine.ex.row.name = 'My row';
  file.days[0].log.row.sets = [['1', '1']];
  file.days.push({ id: 'e', w: 'a', date: '2026-12-19', log: {} });
  file.ex.row.yt = 'https://youtu.be/dQw4w9WgXcQ';
  file.ex.press = { name: 'Press', sets: 2 };
  file.workouts[0].ex.push('press');
  const out = merge(mine, file);
  assert.equal(out.ex.row.name, 'My row');
  assert.equal(out.ex.row.yt, 'https://youtu.be/dQw4w9WgXcQ'); // it had none
  assert.deepEqual(out.days[0].log.row.sets, [['42', '8']]);
  assert.equal(out.days.length, 2);
  assert.deepEqual(out.workouts[0].ex, ['row', 'press']);
});

test('merge fills an empty day, and does not bring back a removed exercise', () => {
  const mine = log();
  mine.days[0].log = {};
  mine.days[0].old = 1;
  mine.workouts[0].ex = [];
  const out = merge(mine, log());
  assert.deepEqual(out.days[0].log.row.sets, [['42', '8']]);
  assert.equal(out.days[0].old, undefined);
  assert.deepEqual(out.workouts[0].ex, []);
});

test('body weight is kept, and a backup only fills an empty one', () => {
  const file = log();
  file.days[0].kg = '82.4';
  assert.deepEqual(clean(file), file);
  assert.equal(merge(log(), clean(file)).days[0].kg, '82.4');
  const mine = log();
  mine.days[0].kg = '81';
  assert.equal(merge(mine, file).days[0].kg, '81');
  assert.equal(merge(mine, log()).days[0].kg, '81');
});

test('results as a spreadsheet', () => {
  const o = log();
  o.ex.row.name = 'Row, "wide"';
  o.days = [
    { id: 'e', w: 'a', date: '2026-12-20', kg: '82.4', log: { row: { sets: [['42', '8'], ['', ''], ['', '12']], note: '=1+1' } } },
    { id: 'd', w: 'a', date: '2026-12-01', log: {} },
  ];
  const name = o.workouts[0].name;
  assert.deepEqual(csv(o).replace('\ufeff', '').split('\r\n').slice(1), [
    `2026-12-01,${name},,,,,,`,
    `2026-12-20,${name},82.4,"Row, ""wide""",1,42,8,'=1+1`,
    `2026-12-20,${name},82.4,"Row, ""wide""",2,,12,`,
    '',
  ]);
});

test('results changes only when something recorded does', () => {
  const d = log().days[0], was = results(d);
  d.log.press = { sets: [['', '']], note: '' };
  d.log.row.n = 5;
  assert.equal(results(d), was);
  d.kg = '80';
  assert.notEqual(results(d), was);
  assert.equal(results({ date: '2026-12-01', log: {} }), '');
});

test('export reminder', () => {
  const t = reminder(new Date(2026, 11, 28, 12)); // a Monday
  assert.match(t, /DTSTART:20261230T200000\r\n/);
  assert.match(t, /RRULE:FREQ=WEEKLY;BYDAY=WE,SU\r\n/);
});

test('video reads YouTube links only', () => {
  const id = 'dQw4w9WgXcQ';
  for (const u of [`https://youtu.be/${id}?si=x`, `https://www.youtube.com/watch?v=${id}`, `https://m.youtube.com/shorts/${id}`, `youtu.be/${id}`]) assert.equal(video(u)?.id, id, u);
  assert.equal(video(`https://youtu.be/${id}?t=1m5s`).start, 65);
  assert.equal(video(`https://youtu.be/${id}?t=65`).start, 65);
  for (const u of ['', 'javascript:alert(1)', `https://evil.com/watch?v=${id}`, `https://youtube.com.evil.com/watch?v=${id}`, 'https://youtu.be/short']) assert.equal(video(u), null, u);
});
