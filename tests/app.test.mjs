import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { chromium } from 'playwright';

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
let server, browser, url;

before(async () => {
  // Served from a subfolder, as GitHub Pages does.
  server = createServer(async (q, s) => {
    const p = new URL(q.url, 'http://x').pathname.replace(/^\/gym-log\//, '') || 'index.html';
    try {
      const body = await readFile(new URL('../' + p, import.meta.url));
      s.writeHead(200, { 'content-type': types[extname(p)] || 'text/plain' }).end(body);
    } catch { s.writeHead(404).end(); }
  });
  await new Promise(r => server.listen(0, r));
  url = `http://localhost:${server.address().port}/gym-log/`;
  browser = await chromium.launch({ executablePath: process.env.CHROME });
});
after(async () => { await browser.close(); server.closeAllConnections(); server.close(); });

const open = async () => {
  const context = await browser.newContext({ viewport: { width: 375, height: 667 }, acceptDownloads: true });
  await context.route(/youtube-nocookie/, r => r.fulfill({ body: 'video', contentType: 'text/html' }));
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && page.errors.push(m.text()));
  await page.goto(url);
  return page;
};
const main = p => p.innerText('main');

test('create, log, look back, back up and restore', async () => {
  const p = await open();
  await p.click('text="Add a workout"');
  await p.fill('#f-wn', 'Upper <b>body');
  await p.click('text="Create workout"');
  await p.click('text="Add an exercise"');
  await p.click('text="Create a new exercise"');
  await p.fill('#f-name', 'Row');
  await p.fill('#f-yt', 'https://example.com');
  await p.click('text="Save exercise"');
  assert.match(await p.innerText('#err'), /YouTube/);
  await p.fill('#f-yt', 'https://youtu.be/dQw4w9WgXcQ');
  await p.click('text="Save exercise"');
  assert.match(await p.innerText('h1'), /Upper <b>body/);

  const log = async (kg, date) => {
    await p.click(`text="Start today's workout"`);
    await p.fill('.set >> nth=1 >> input >> nth=0', kg);
    await p.fill('.set >> nth=1 >> input >> nth=1', '8');
    if (date) { await p.fill('#date', date); await p.dispatchEvent('#date', 'change'); }
    await p.reload(); // nothing typed is lost when iOS closes the app
    assert.equal(await p.inputValue('.set >> nth=1 >> input >> nth=0'), kg.replace(',', '.'));
  };
  await log('40', '2026-01-05');
  await p.click('text="Save workout"');
  await log('42,5');
  assert.match(await main(p), /40 × 8/);
  await p.click('text="Save workout"');
  assert.match(await main(p), /1 sets? logged/);

  await p.click('[data-a^="x:"]');
  assert.equal(await p.locator('iframe.video').count(), 1);
  assert.match(await p.innerText('#now'), /42.5 kg/);
  assert.equal(await p.locator('#chart circle').count(), 2);
  const frame = await p.locator('iframe.video').elementHandle();
  await p.click('text="Total lifted"');
  assert.match(await p.innerText('#now'), /340 kg/);
  assert.equal(await frame.evaluate(f => f.isConnected), true); // the video keeps playing

  await p.click('text="Backup"');
  const [file] = await Promise.all([p.waitForEvent('download', d => d.suggestedFilename().endsWith('.json')), p.click('text="Export results and backup"')]);
  await p.waitForSelector('text="Results and backup exported."');
  const q = await open();
  await q.click('text="Load a backup file"');
  await q.setInputFiles('#file', await file.path());
  await q.waitForSelector('text="Loaded. Added 1 exercise, and results for 2 workout days."');
  await q.setInputFiles('#file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('no') });
  await q.waitForSelector('text="This is not a Gym log backup."');
  await q.click('text="Exercises"');
  assert.match(await main(q), /Row/);
  assert.deepEqual([...p.errors, ...q.errors], []);
});

test('deleting an exercise keeps its past results', async () => {
  const p = await open();
  await p.evaluate(() => localStorage.setItem('gymlog-1', JSON.stringify({
    ex: { row: { name: 'Row', sets: 3 } }, workouts: [{ id: 'a', name: 'A', ex: ['row'] }],
    days: [{ id: 'd', w: 'a', date: '2026-01-05', log: { row: { sets: [['40', '8']], note: '' } } }],
  })));
  await p.reload();
  await p.click('text="Exercises"');
  await p.click('text="Row"');
  await p.click('text="Edit exercise"');
  await p.click('text="Delete exercise"');
  await p.click('[data-a="delx"]');
  assert.match(await main(p), /No exercises yet/);
  await p.click('text="Workouts"');
  await p.click('text="A"');
  await p.click('[data-a="d:d"]');
  assert.match(await main(p), /Row/);
  assert.equal(await p.inputValue('.set >> nth=1 >> input >> nth=0'), '40');
  assert.deepEqual(p.errors, []);
});

test('shows every set from last time, even above the target', async () => {
  const p = await open();
  await p.evaluate(() => localStorage.setItem('gymlog-1', JSON.stringify({
    ex: { press: { name: 'Press', sets: 2 } }, workouts: [{ id: 'a', name: 'A', ex: ['press'] }],
    days: [{ id: 'd', w: 'a', date: '2026-01-05', log: { press: { sets: [['85', '10'], ['85', '11'], ['85', '12']], note: '' } } }],
  })));
  await p.reload();
  await p.click('text="A"');
  await p.click(`text="Start today's workout"`);
  assert.match(await main(p), /85 × 12/);
  assert.deepEqual(p.errors, []);
});

test('pictures can be added, kept, backed up and removed', async () => {
  const p = await open();
  await p.click('text="Exercises"');
  await p.click('text="Create a new exercise"');
  await p.fill('#f-name', 'Row');
  await p.setInputFiles('#pic', { name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no') });
  await p.waitForSelector('text=/could not be opened/');
  await p.setInputFiles('#pic', new URL('../icons/icon-512.png', import.meta.url).pathname);
  await p.waitForSelector('img.thumb');
  assert.equal(await p.inputValue('#f-name'), 'Row'); // choosing a picture keeps what was typed
  await p.click('text="Save exercise"');
  await p.waitForSelector('img.pic');
  await p.reload();
  await p.waitForSelector('img.pic');

  await p.click('text="Backup"');
  const [file] = await Promise.all([p.waitForEvent('download', d => d.suggestedFilename().endsWith('.json')), p.click('text="Export results and backup"')]);
  const q = await open();
  await q.evaluate(s => localStorage.setItem('gymlog-1', s), await p.evaluate(() => localStorage.getItem('gymlog-1')));
  await q.reload(); // same exercise, no picture yet
  await q.click('text="Backup"');
  await q.setInputFiles('#file', await file.path());
  await q.waitForSelector('text=/Added 1 picture/');
  await q.click('text="Exercises"');
  await q.waitForSelector('img.thumb');
  await q.click('text="Row"');
  await q.click('text="Edit exercise"');
  await q.click('text="Remove picture"');
  await q.click('text="Save exercise"');
  await q.waitForSelector('text=/No picture yet/');
  assert.deepEqual([...p.errors, ...q.errors], []);
});

test('plan, send to the calendar, move, delete, and train', async () => {
  const p = await open();
  await p.evaluate(() => {
    localStorage.setItem('gymlog-1', JSON.stringify({ // a log from before the calendar
      ex: { row: { name: 'Row', sets: 3 } }, workouts: [{ id: 'a', name: 'Legs', ex: ['row'] }, { id: 'b', name: 'Arms', ex: ['row'] }],
      days: [{ id: 'd', w: 'a', date: '2026-01-05', log: { row: { sets: [['40', '8']], note: '' } } }],
    }));
  });
  await p.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = async ({ files }) => { window.sent = { active: navigator.userActivation.isActive, type: files[0].type, text: await files[0].text() }; };
  });
  await p.reload();
  await p.click('text="Calendar"');
  const iso = n => p.evaluate(n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, n);
  const plans = () => p.evaluate(() => JSON.parse(localStorage.getItem('gymlog-1')).plans);

  await p.click('text="Plan a workout"');
  await p.fill('#p-date', '2020-01-01');
  await p.click('text="Save plan"');
  assert.match(await p.innerText('#err'), /today or a later/);
  await p.fill('#p-date', await iso(3));
  await p.fill('#p-time', '18:00');
  await p.selectOption('#p-weeks', '4');
  await p.click('text="Save plan"');
  await p.waitForSelector('text="Add all 4 to Apple Calendar?"');
  assert.deepEqual((await plans()).map(x => x.date), [await iso(3), await iso(10), await iso(17), await iso(24)]);
  await p.click('text="Add to Apple Calendar"');
  await p.waitForSelector('text=/Check that the workout shows/');
  const sent = await p.evaluate(() => window.sent);
  assert.equal(sent.type, 'text/calendar');
  assert.equal(sent.text.match(/BEGIN:VEVENT/g).length, 4);
  assert.ok((await plans()).every(x => x.cal));

  await p.click('main .list .row'); // the plan on the chosen day
  await p.fill('#p-date', await iso(0));
  await p.click('text="Save plan"');
  assert.match(await main(p), /Add it to Apple Calendar\?[^]*still has the old one: Legs/);
  await p.click('text="Not now"');

  await p.click('text="Start Legs"');
  await p.fill('.set >> nth=1 >> input >> nth=1', '8');
  await p.click('text="Save workout"');
  assert.match(await p.innerText('h1'), /Calendar/);
  assert.match(await main(p), /Trained\. Open/);
  assert.equal(await p.locator('text="Start Legs"').count(), 0);

  await p.click('section:has-text("Coming up") .row');
  await p.click('text="Delete this plan"');
  await p.click('text="Tap again to delete this plan"');
  assert.match(await main(p), /Delete it in Apple Calendar too/);
  assert.equal((await plans()).length, 3);
  assert.deepEqual(p.errors, []);
});

test('add to the calendar with one tap through the shortcut', async () => {
  const p = await open();
  await p.evaluate(() => localStorage.setItem('gymlog-1', JSON.stringify({ ex: {}, workouts: [{ id: 'a', name: 'Legs', ex: [] }], days: [] })));
  const url = () => p.evaluate(() => sessionStorage.opened);
  const plans = () => p.evaluate(() => JSON.parse(localStorage.getItem('gymlog-1')).plans);
  // Stands in for iOS: keeps the links that would open Shortcuts, if they are still on the page.
  await p.addInitScript(() => window.addEventListener('click', e => {
    const a = e.target.closest('a[href^="shortcuts:"]');
    if (a?.isConnected) { e.preventDefault(); sessionStorage.opened = a.href; }
  }));
  await p.reload();
  await p.click('text="Calendar"');
  await p.click('text="Plan a workout"');
  await p.fill('#p-time', '18:00');
  await p.selectOption('#p-weeks', '4');
  await p.click('text="Save plan"');
  await p.click('text="Set up one-tap Apple Calendar"');
  await p.click('text="Add a test event"');
  assert.match(decodeURIComponent(await url()), /Gym log test/);
  await p.click('text="Yes, use one tap from now on"');
  await p.click('text="Add to Apple Calendar"');
  await p.waitForSelector('text=/Handed to Apple Shortcuts/');
  assert.equal(JSON.parse(decodeURIComponent((await url()).split('&text=')[1])).events.length, 4);
  assert.ok((await plans()).every(x => x.cal));

  await p.click('text="Set up one-tap Apple Calendar"'); // and it can be turned off
  await p.click('text="Go back to calendar files"');
  assert.equal(await p.evaluate(() => localStorage.getItem('gymlog-1-shortcut')), null);
  await p.click('text="Set up one-tap Apple Calendar"');
  await p.click('text="Yes, use one tap from now on"');

  await p.click('text="Plan a workout"'); // a whole day still goes as a file
  await p.fill('#p-time', '');
  await p.click('text="Save plan"');
  assert.equal(await p.locator('a[href^="shortcuts:"]').count(), 0);
  assert.equal(await p.locator('[data-a="send"]').count(), 1);
  assert.deepEqual(p.errors, []);
});

test('body weight and its trend', async () => {
  const p = await open();
  const days = [['d1', '2026-01-05', '83'], ['d2', '2026-01-12', '82.2'], ['d3', '2026-01-19']].map(([id, date, kg]) => ({ id, w: 'a', date, log: {}, ...(kg && { kg }) }));
  await p.evaluate(days => localStorage.setItem('gymlog-1', JSON.stringify({ ex: { row: { name: 'Row', sets: 1 } }, workouts: [{ id: 'a', name: 'Legs', ex: ['row'] }], days })), days);
  const kept = () => p.evaluate(() => JSON.parse(localStorage.getItem('gymlog-1')).days);
  await p.reload();
  await p.click('text="Legs"');
  await p.click(`text="Start today's workout"`);
  assert.match(await main(p), /Last time 82\.2 kg, Mon, 12 Jan 2026/i);
  await p.fill('#kg', '81,5');
  await p.click('text="Show weight trend"');
  assert.equal(await p.locator('#chart circle').count(), 3);
  assert.match(await p.innerText('#now'), /81\.5 kg/);
  await p.click('text="‹ Back"');
  assert.equal(await p.inputValue('#kg'), '81.5');
  await p.click('text="Save workout"'); // only a weight today is still worth keeping
  assert.deepEqual((await kept()).slice(0, 3), days);
  assert.equal((await kept())[3].kg, '81.5');
  assert.match(await main(p), /Body weight 81\.5 kg/);
  await p.click('text="Workouts"');
  await p.click('.row:has-text("81.5 kg")');
  await p.click('.row:has-text("83 kg")');
  await p.fill('#kg', '');
  await p.click('text="Save workout"');
  assert.match(await p.innerText('h1'), /Body weight/);
  assert.equal(await p.locator('#chart circle').count(), 2);
  assert.deepEqual(p.errors, []);
});

test('asks for an export after two new workouts, and shares both files', async () => {
  const p = await open();
  await p.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = async ({ files }) => {
      if (window.refuse) throw new DOMException('', 'AbortError');
      window.sent = { active: navigator.userActivation.isActive, names: files.map(f => f.name), csv: await files[0].text(), json: await files.at(-1).text() };
    };
  });
  const iso = n => p.evaluate(n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, n);
  const day = (id, date) => ({ id, w: 'a', date, log: { row: { sets: [['40', '8']], note: '' } } });
  const put = days => p.evaluate(days => localStorage.setItem('gymlog-1', JSON.stringify({ ex: { row: { name: 'Row', sets: 1 } }, workouts: [{ id: 'a', name: 'Legs', ex: ['row'] }], days })), days);
  const asks = () => p.locator('text="Export now"').count();
  await put([day('d1', await iso(0))]);
  await p.reload();
  assert.equal(await asks(), 0); // one new workout can wait
  await put([day('d1', await iso(-3))]);
  await p.reload();
  assert.equal(await asks(), 1); // but not for three days
  await put([day('d1', await iso(-1)), day('d2', await iso(0))]);
  await p.reload();
  assert.match(await main(p), /2 workout days have results/);
  await p.evaluate(() => (window.refuse = 1));
  await p.click('text="Export now"');
  await p.waitForSelector('text="Export cancelled."');
  await p.reload();
  await p.click('text="Export now"');
  await p.waitForSelector('text="Results and backup exported."');
  const sent = await p.evaluate(() => window.sent);
  assert.ok(sent.active);
  assert.match(sent.names.join(), /results-.*\.csv,.*backup-.*\.json$/);
  assert.match(sent.csv, /Legs,,Row,1,40,8,/);
  await p.reload();
  assert.equal(await asks(), 0);

  await p.click('text="Legs"'); // changing one exported day is one new thing
  await p.click('[data-a="d:d1"]');
  await p.fill('#kg', '80');
  await p.click('text="Save workout"');
  await p.click('text="‹ Back"');
  await p.click('text="Backup"');
  assert.match(await main(p), /1 workout day is waiting/);
  await p.click('text="Add calendar reminder"');
  await p.waitForSelector('text=/reminder shows in your Calendar/');
  assert.match((await p.evaluate(() => window.sent)).json, /RRULE/);

  const q = await open(); // what a backup brings back is not new
  await q.click('text="Backup"');
  await q.setInputFiles('#file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(sent.json) });
  await q.waitForSelector('text=/Loaded/');
  assert.match(await main(q), /It has all your results|Nothing exported yet\. ?\n/);
  await q.click('text="Workouts"');
  assert.equal(await q.locator('text="Export now"').count(), 0);
  assert.deepEqual([...p.errors, ...q.errors], []);
});

test('saving a past workout with no results keeps it', async () => {
  const p = await open();
  await p.evaluate(() => localStorage.setItem('gymlog-1', JSON.stringify({
    ex: {}, workouts: [{ id: 'a', name: 'A', ex: [] }], days: [{ id: 'd', w: 'a', date: '2026-01-05', log: {} }],
  })));
  await p.reload();
  await p.click('text="A"');
  await p.click('[data-a="d:d"]');
  await p.click('text="Save workout"');
  assert.match(await main(p), /No results recorded/);
});

test('opens without a connection', async () => {
  const p = await open();
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload();
  await p.context().setOffline(true);
  await p.reload();
  assert.match(await p.innerText('h1'), /Workouts/);
  assert.equal(await p.evaluate(() => document.fonts.load('16px Barlow').then(f => f.length)), 1);
  assert.deepEqual(p.errors, []);
});
