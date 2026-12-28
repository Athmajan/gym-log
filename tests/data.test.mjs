import test from 'node:test';
import assert from 'node:assert/strict';
import { clean, merge, video } from '../data.js';

const log = () => ({
  ex: { row: { name: 'Row', sets: 3, reps: '6-10', note: '', rest: '2 min', yt: '' } },
  workouts: [{ id: 'a', name: 'A', ex: ['row'] }],
  days: [{ id: 'd', w: 'a', date: '2026-12-24', log: { row: { sets: [['42', '8']], note: '' } } }],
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

test('video reads YouTube links only', () => {
  const id = 'dQw4w9WgXcQ';
  for (const u of [`https://youtu.be/${id}?si=x`, `https://www.youtube.com/watch?v=${id}`, `https://m.youtube.com/shorts/${id}`, `youtu.be/${id}`]) assert.equal(video(u)?.id, id, u);
  assert.equal(video(`https://youtu.be/${id}?t=1m5s`).start, 65);
  assert.equal(video(`https://youtu.be/${id}?t=65`).start, 65);
  for (const u of ['', 'javascript:alert(1)', `https://evil.com/watch?v=${id}`, `https://youtube.com.evil.com/watch?v=${id}`, 'https://youtu.be/short']) assert.equal(video(u), null, u);
});
