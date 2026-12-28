import { addDays, addMonths, ics, monthGrid, reminder, shortcutLink } from './calendar.js';
import { clean, csv, empty, full, merge, results, video } from './data.js';
import { loadPics, mergePics, pics, setPic, shrink } from './pics.js';

const KEY = 'gymlog-1',
  app = document.getElementById('app');
let S,
  V = { p: 'home' },
  sure = '',
  saveFailed = false,
  msg = '',
  newPic; // picture chosen in the exercise form and not saved yet, '' to remove it
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const uid = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const two = n => String(n).padStart(2, '0');
const today = () => {
  const d = new Date();
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
};
const fmt = s => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
};
const W = id => S.workouts.find(w => w.id == id),
  D = id => S.days.find(d => d.id == id);
const daysOf = w => S.days.filter(d => d.w == w).sort((a, b) => b.date.localeCompare(a.date));
const show = s => (s[0] === '' ? '' : esc(s[0]) + ' kg × ') + esc(s[1] || '0');
const prev = (d, e) =>
  S.days.filter(x => x.id != d.id && x.date < d.date && full(x.log[e]).length).sort((a, b) => b.date.localeCompare(a.date))[0];
const live = () => S.workouts.filter(w => !w.gone);
const exs = () =>
  Object.entries(S.ex)
    .filter(([, x]) => !x.gone)
    .sort((a, b) => a[1].name.localeCompare(b[1].name));
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
    saveFailed = false;
  } catch {
    saveFailed = true;
  }
  try {
    sessionStorage.setItem(KEY + '-view', JSON.stringify(V));
  } catch {}
};
// Whether this phone has the Apple shortcut. It belongs to the phone, so it is kept out of the log and its backups.
const CAN = KEY + '-shortcut';
const oneTap = plans => localStorage.getItem(CAN) == '1' && plans.every(p => p.time);
const addButton = (plans, look = '') =>
  oneTap(plans)
    ? `<a class="go ${look}" data-a="opened" href="${esc(shortcutLink(plans, p => W(p.w).name))}">Add to Apple Calendar</a>`
    : `<button class="go ${look}" data-a="send">Add to Apple Calendar</button>`;
const setupLink = plans =>
  localStorage.getItem(CAN) == '1'
    ? plans.every(p => p.time)
      ? '<button class="txt" data-a="send">Use a calendar file instead</button>'
      : ''
    : '';
const ago = s => Math.round((new Date(today()) - new Date(s)) / 864e5);
// The results in each day when it was last exported, by day id. It belongs to the phone, so it is kept out of the log.
const EXPORTED = KEY + '-exported';
const exported = () => {
  try {
    return JSON.parse(localStorage.getItem(EXPORTED)) || {};
  } catch {
    return {};
  }
};
const markExported = marks => {
  try {
    localStorage.setItem(EXPORTED, JSON.stringify({ ...exported(), ...marks }));
  } catch {}
};
const marksOf = days => Object.fromEntries(days.filter(results).map(d => [d.id, results(d)]));
const unsaved = () => {
  const was = exported();
  return S.days.filter(d => results(d) && was[d.id] != results(d));
};
// Asks for an export after two new workouts, or once one has waited for three days.
const exportDue = () => {
  const days = unsaved();
  return days.length > 1 || days.some(d => ago(d.date > S.backup ? d.date : S.backup) >= 3);
};
const nudge = () => {
  const n = unsaved().length;
  return msg
    ? `<p class="empty" role="status">${esc(msg)}</p>`
    : exportDue()
      ? `<section class="empty ask"><h2>Export your results</h2><p>${n} workout day${n == 1 ? ' has' : 's have'} results that are only on this phone. Choose Save to Files, then iCloud Drive.</p><button class="go" data-a="export">Export now</button></section>`
      : '';
};
const go = v => {
  sure = '';
  msg = '';
  newPic = undefined;
  V = v;
  save();
  draw();
  scrollTo(0, 0);
};
const goal = x => `${x.sets} sets of ${esc(x.reps)}`;
const barbell = `<svg viewBox="0 0 440 120" aria-hidden="true"><path d="M0 57h440v7H0z" fill="#f3d9d6"/><path d="M0 62h440v2H0z" fill="#8f1020"/>${[
  [62, 10, 24, '#1b1817'],
  [92, 10, 24, '#1450a3'],
  [122, 28, 18, '#f2c230'],
  [300, 28, 18, '#f2c230'],
  [324, 10, 24, '#1450a3'],
  [354, 10, 24, '#1b1817'],
]
  .map(
    ([x, y, w, c]) =>
      `<rect x="${x}" y="${y}" width="${w}" height="${120 - 2 * y}" rx="5" fill="${c}"/><rect x="${x + 3}" y="${y + 5}" width="3" height="${110 - 2 * y}" rx="1.5" fill="#fff" opacity=".35"/>`,
  )
  .join(
    '',
  )}<rect x="144" y="50" width="9" height="21" rx="2" fill="#fff"/><rect x="287" y="50" width="9" height="21" rx="2" fill="#fff"/></svg>`;
const head = (t, sub, back, extra = '') =>
  `<header>${back ? `<button class="back" data-a="${back}">‹ Back</button>` : ''}${extra}<h1>${t}</h1>${sub ? `<p>${sub}</p>` : ''}</header>`;
const tabs = c =>
  `<nav aria-label="Main"><button data-a="home" ${c == 0 ? 'aria-current="page"' : ''}>Workouts</button><button data-a="cal" ${c == 3 ? 'aria-current="page"' : ''}>Calendar</button><button data-a="lib" ${c == 1 ? 'aria-current="page"' : ''}>Exercises</button><button data-a="backup" ${c == 2 ? 'aria-current="page"' : ''}>Backup</button></nav>`;
const target = x =>
  `<dl class="target"><div><dt>Sets</dt><dd>${esc(x.sets)}</dd></div><div><dt>Reps</dt><dd>${esc(x.reps)}</dd></div><div><dt>Rest</dt><dd>${esc(x.rest || '–')}</dd></div></dl>${x.note ? `<p>${esc(x.note)}</p>` : ''}`;
const thumb = id => (pics.has(id) ? `<img class="thumb" src="${pics.get(id)}" alt="">` : '');
const row = (a, b, s, pic = '') =>
  `<button class="row" data-a="${a}">${pic}<span class="grow"><b>${b}</b><small>${s}</small></span><span class="arr" aria-hidden="true">›</span></button>`;

const kgOf = d => parseFloat(d.kg) || 0;
// Days with a body weight, oldest first. When a date has two, the later one counts.
const weights = () =>
  [...new Map(S.days.filter(d => kgOf(d) > 0).map(d => [d.date, { id: d.id, date: d.date, v: kgOf(d) }])).values()].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
const points = (e, m) =>
  S.days
    .filter(d => d.log[e])
    .map(d => {
      const a = full(d.log[e]).map(q => [parseFloat(q[0]) || 0, parseFloat(q[1]) || 0]);
      return {
        date: d.date,
        v: !a.length
          ? 0
          : m == 'reps'
            ? Math.max(...a.map(q => q[1]))
            : m == 'total'
              ? a.reduce((t, q) => t + q[0] * q[1], 0)
              : Math.max(...a.map(q => q[0])),
      };
    })
    .filter(p => p.v > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
const shown = v => (v.p == 'kg' ? weights() : points(v.id, metric(v)));
const metric = v => (v.p == 'kg' ? 'body' : points(v.id, 'top').length ? v.m || 'top' : 'reps');
const num = n => (Math.round(n * 10) / 10).toLocaleString('en-GB'),
  unit = m => (m == 'reps' ? ' reps' : ' kg');
const progress = v => {
  const m = metric(v),
    n = shown(v).length;
  if (!n && m == 'body') return '<p class="soft">Your trend starts after the first weight you fill in on a workout day.</p>';
  if (!n) return '<p class="soft">Your progress line starts after the first workout you log.</p>';
  return `${m == 'body' ? '' : m == 'reps' ? '<p class="soft">Most reps in one set</p>' : `<div class="seg"><button data-a="metric:top" aria-pressed="${m == 'top'}">Heaviest set</button><button data-a="metric:total" aria-pressed="${m == 'total'}">Total lifted</button></div>`}
<p class="now" id="now" aria-live="polite"></p><svg id="chart" tabindex="0" role="img" aria-label="Line graph of ${m == 'body' ? 'your body weight' : m == 'total' ? 'total weight lifted' : m == 'reps' ? 'most reps' : 'heaviest set'} by date. Use the left and right arrow keys to read each day."></svg>${n == 1 ? '<p class="soft">Log one more day to see the line.</p>' : m == 'total' ? '<p class="soft">Weight times reps, added up over all sets.</p>' : ''}`;
};
let sel = -1;
const chart = () => {
  const g = document.getElementById('chart');
  if (!g) return;
  const v = V,
    m = metric(v),
    ps = shown(v),
    w = g.clientWidth,
    h = 190;
  if (!w) return;
  if (sel < 0 || sel >= ps.length) sel = ps.length - 1;
  const vs = ps.map(p => p.v),
    lo = Math.min(...vs),
    hi = Math.max(...vs),
    raw = Math.max((hi - lo) / 2, m == 'body' ? 0 : hi * 0.04, m == 'reps' ? 1 : 0.5),
    mag = 10 ** Math.floor(Math.log10(raw)),
    st = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= raw);
  let a = Math.max(0, Math.floor(lo / st) * st),
    b = Math.ceil(hi / st) * st;
  if (a == lo && a > 0) a = Math.max(0, a - st);
  if (b == hi) b += st;
  const T = s => {
      const [y, mo, d] = s.split('-').map(Number);
      return Date.UTC(y, mo - 1, d);
    },
    t0 = T(ps[0].date),
    t1 = T(ps.at(-1).date),
    L = 48,
    R = w - 14,
    B = h - 30,
    X = p => (t1 == t0 ? (L + R) / 2 : L + 10 + ((T(p.date) - t0) / (t1 - t0)) * (R - L - 10)),
    Y = n => B - ((n - a) / (b - a)) * (B - 12),
    sd = s =>
      fmt(s)
        .replace(/^\w+,? /, '')
        .replace(/ \d{4}$/, '');
  let o = '';
  for (let n = a; n <= b + st / 9; n += st)
    o += `<path class="g" d="M${L} ${Y(n)}H${R}"/><text x="${L - 8}" y="${Y(n) + 4}" text-anchor="end">${num(n)}</text>`;
  const s = ps[sel];
  o +=
    `<path class="g" d="M${X(s)} 6V${B}"/><path class="l" d="${ps.map((p, i) => (i ? 'L' : 'M') + X(p) + ' ' + Y(p.v)).join('')}"/>` +
    ps.map((p, i) => `<circle cx="${X(p)}" cy="${Y(p.v)}" r="${i == sel ? 7 : 4.5}"/>`).join('');
  o +=
    t1 == t0
      ? `<text x="${X(ps[0])}" y="${h - 8}" text-anchor="middle">${sd(ps[0].date)}</text>`
      : `<text x="${L}" y="${h - 8}">${sd(ps[0].date)}</text><text x="${R}" y="${h - 8}" text-anchor="end">${sd(ps.at(-1).date)}</text>`;
  g.innerHTML = o;
  document.getElementById('now').innerHTML = `<b>${num(s.v)}${unit(m)}</b>${fmt(s.date)}`;
  const near = e => {
    const x = e.clientX - g.getBoundingClientRect().left;
    let k = 0;
    ps.forEach((p, i) => {
      if (Math.abs(X(p) - x) < Math.abs(X(ps[k]) - x)) k = i;
    });
    if (k != sel) {
      sel = k;
      chart();
    }
  };
  g.onpointerdown = near;
  g.onpointermove = near;
  g.onkeydown = e => {
    const k = sel + ({ ArrowLeft: -1, ArrowRight: 1 }[e.key] || 0);
    if (k != sel && ps[k]) {
      e.preventDefault();
      sel = k;
      chart();
    }
  };
};
addEventListener('resize', () => chart());
// A plan is done once that workout has a day on its date.
const isDone = p => S.days.some(d => d.w == p.w && d.date == p.date);
const openPlans = () => S.plans.filter(p => !isDone(p) && !W(p.w).gone).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
const planRow = p =>
  row(
    'plan:' + p.id,
    esc(W(p.w).name),
    `${fmt(p.date)}${p.time ? ', ' + p.time : ''}${p.date < today() ? '. Planned, not logged' : p.cal ? '. Sent to Apple Calendar' : ''}`,
  );
const monthName = m => new Date(m + '-01T12:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const P = {
  cal(v) {
    const now = today(),
      month = v.m || now.slice(0, 7),
      day = v.day || now,
      plans = openPlans(),
      done = S.days.filter(d => d.date == day),
      due = plans.filter(p => p.date == day),
      next = plans.filter(p => p.date >= now && p.date != day),
      ask = (v.ask || []).map(id => S.plans.find(p => p.id == id)).filter(Boolean);
    return (
      head('Calendar', 'Past workouts and what you have planned') +
      `<main>${nudge()}
${ask.length ? `<section class="empty ask"><h2>Add ${ask.length == 1 ? 'it' : `all ${ask.length}`} to Apple Calendar?</h2><p>${ask.length == 1 ? `${esc(W(ask[0].w).name)}, ${fmt(ask[0].date)}${ask[0].time ? ', ' + ask[0].time : ''}.` : `${esc(W(ask[0].w).name)}, every week from ${fmt(ask[0].date)}.`}${oneTap(ask) ? '' : ' Choose Calendar in the list that opens, then Add.'}</p>${addButton(ask)}${setupLink(ask)}<button class="txt" data-a="noask">Not now</button></section>` : ''}
${v.note ? `<p class="empty" role="status">${esc(v.note)}</p>` : ''}
<section><div class="bar"><button class="step" data-a="month:-1" aria-label="Previous month">‹</button><h2 aria-live="polite">${monthName(month)}</h2><button class="step" data-a="month:1" aria-label="Next month">›</button></div>
<div class="month">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<span class="soft">${d}</span>`).join('')}${monthGrid(
        month,
      )
        .map(d => {
          if (!d) return '<span></span>';
          const was = S.days.some(x => x.date == d),
            will = plans.some(p => p.date == d);
          return `<button data-a="pickday:${d}" class="${was ? 'was' : will ? 'will' : ''}" ${d == day ? 'aria-pressed="true"' : ''} ${d == now ? 'aria-current="date"' : ''} aria-label="${fmt(d)}${was ? ', trained' : ''}${will ? ', planned' : ''}">${+d.slice(8)}</button>`;
        })
        .join('')}</div>
<p class="soft key"><i class="was"></i> Trained <i class="will"></i> Planned</p></section>
<section><h2>${day == now ? 'Today' : fmt(day)}</h2>${done.length || due.length ? `<div class="list">${done.map(d => row('d:' + d.id, esc(W(d.w).name), 'Trained. Open to see the results')).join('')}${due.map(planRow).join('')}</div>` : `<p class="soft">${day < now ? 'No workout on this day.' : 'Nothing planned.'}</p>`}
${day == now ? [...new Set(due.map(p => p.w))].map(w => `<button class="go" data-a="start:${w}">Start ${esc(W(w).name)}</button>`).join('') : ''}
${day >= now ? (live().length ? `<button class="go ${day == now && due.length ? 'alt' : ''}" data-a="newplan:${day}">Plan a workout</button>` : '<p class="soft">Create a workout first, then plan it here.</p>') : ''}</section>
${next.length ? `<section><h2>Coming up</h2><div class="list">${next.slice(0, 8).map(planRow).join('')}</div></section>` : ''}
<button class="txt" data-a="setup">Set up one-tap Apple Calendar</button></main>` +
      tabs(3)
    );
  },
  fp(v) {
    const p = S.plans.find(p => p.id == v.id),
      f = v.f || p || { w: live()[0].id, date: v.day, time: S.plans.at(-1)?.time ?? '', weeks: '1' };
    return (
      head(p ? 'Planned workout' : 'Plan a workout', '', 'from') +
      `<main><form id="fp" novalidate>
<label>Workout<select id="p-w">${live()
        .map(w => `<option value="${w.id}" ${w.id == f.w ? 'selected' : ''}>${esc(w.name)}</option>`)
        .join('')}</select></label>
<label>Date<input type="date" id="p-date" value="${esc(f.date)}"></label>
<label>Time<span class="soft">Leave it empty for the whole day</span><input type="time" id="p-time" value="${esc(f.time)}"></label>
${
  p
    ? ''
    : `<label>Repeat<select id="p-weeks">${[
        ['1', 'Just once'],
        ['4', 'Every week, 4 times'],
        ['8', 'Every week, 8 times'],
        ['12', 'Every week, 12 times'],
      ]
        .map(([n, t]) => `<option value="${n}" ${n == f.weeks ? 'selected' : ''}>${t}</option>`)
        .join('')}</select></label>`
}
<p class="err" id="err" role="alert"></p><button class="go">Save plan</button></form>
${p && p.date >= today() ? addButton([p], 'alt') + setupLink([p]) : ''}
${p ? `<button class="txt" data-a="delplan">${sure == 'delplan' ? 'Tap again to delete this plan' : 'Delete this plan'}</button>` : ''}</main>`
    );
  },
  setup() {
    const test = [{ date: addDays(today(), 1), time: '18:00' }];
    return (
      head('One-tap calendar', 'Set up once on each iPhone', 'from') +
      `<main><section><p>Apple lets only its own Shortcuts app add events for a web app. Make this small shortcut once, and Gym log can then add workouts with one tap.</p></section>
<section><h2>1. Make the shortcut</h2><ol>
<li>Open the Shortcuts app and tap +. Rename the new shortcut to <b>Gym log</b>, spelled exactly like that.</li>
<li>Add the action <b>Get Dictionary from Input</b>. Set its input to <b>Shortcut Input</b>.</li>
<li>Add <b>Get Dictionary Value</b>. Type <b>events</b> as the key.</li>
<li>Add <b>Repeat with Each</b>. It should repeat with the Dictionary Value.</li>
<li>Add <b>Add New Event</b> and drag it inside the repeat, above End Repeat.</li>
<li>For the event's title, choose the variable <b>Repeat Item</b>. Tap it, set its type to <b>Dictionary</b> and type <b>title</b> as the key.</li>
<li>Do the same for the start date with the key <b>start</b>, and for the end date with the key <b>end</b>.</li>
<li>After End Repeat, add <b>Open App</b> and choose <b>Calendar</b>. Tap Done.</li></ol></section>
<section><h2>2. Try it</h2><p>This adds “Gym log test” tomorrow at 18:00. If iOS asks for permission, allow it. Delete the test event afterwards.</p><a class="go alt" href="${esc(shortcutLink(test, () => 'Gym log test'))}">Add a test event</a></section>
<section><h2>3. Turn it on</h2><p>Did the test event show up in Calendar, on the right day and time?</p><button class="go" data-a="setupdone">Yes, use one tap from now on</button>${localStorage.getItem(CAN) == '1' ? '<button class="txt" data-a="setupoff">Go back to calendar files</button>' : ''}</section>
<section><h2>Another iPhone</h2><p>There you don't need to make it again. In Shortcuts, hold the Gym log shortcut, tap Share and send the iCloud link. On the other phone, add it from the link, then do steps 2 and 3 there.</p></section></main>`
    );
  },
  home() {
    const ws = live();
    return (
      head('Workouts', '', '', barbell) +
      `<main>${nudge()}<section>${
        ws.length
          ? `<div class="list">${ws
              .map(w => {
                const d = daysOf(w.id)[0];
                return row(
                  'w:' + w.id,
                  esc(w.name),
                  `${w.ex.length} exercise${w.ex.length == 1 ? '' : 's'}${d ? ', last done ' + fmt(d.date) : ''}`,
                );
              })
              .join('')}</div>`
          : `<div class="empty"><p>Create your first workout, then add exercises to it. If you have a backup file, load it instead.</p></div>`
      }<button class="go ${ws.length ? 'alt' : ''}" data-a="neww">Add a workout</button>${ws.length ? '' : '<button class="go alt" data-a="backup">Load a backup file</button>'}</section>
${S.days.length ? `<section><h2>Body weight</h2><div class="list">${row('kg', weights().length ? num(weights().at(-1).v) + ' kg' : 'Weight trend', weights().length ? fmt(weights().at(-1).date) + '. Show the trend' : 'Fill in your weight on a workout day')}</div></section>` : ''}
${ios && !installed ? `<section class="empty"><h2>Put this on your Home Screen first</h2><ol><li>Tap the Share button in Safari.</li><li>Tap Add to Home Screen.</li><li>Open Gym log from its new icon.</li></ol><p class="soft">The icon keeps its own log, so anything you enter here in Safari won't show up there.</p></section>` : ''}</main>` +
      tabs(0)
    );
  },
  backup() {
    return (
      head('Backup', 'Your log is stored only on this phone') +
      `<main><p role="status">${esc(msg)}</p>
<section><h2>Export</h2><p>${S.backup ? `Last export: ${fmt(S.backup)}. ` : 'Nothing exported yet. '}${unsaved().length ? `${unsaved().length} workout day${unsaved().length == 1 ? ' is' : 's are'} waiting to be exported.` : S.backup ? 'It has all your results.' : ''}</p><button class="go" data-a="export">Export results and backup</button><p class="soft">Choose Save to Files, then iCloud Drive. You get two files: a CSV with your results to open in Numbers or Excel, and a backup file (.json). Only the backup file can bring everything back into Gym log.</p></section>
<section><h2>Reminders</h2><p>Gym log reminds you when you open it: after two new workouts, or when one has waited for three days. For a reminder outside the app, add one to Apple Calendar for every Wednesday and Sunday at 20:00.</p><button class="go alt" data-a="remind">Add calendar reminder</button></section>
<section><h2>Load a file</h2><p>This adds what is missing from this phone. It never changes or removes what you already have.</p><label class="go alt file">Choose a backup file<input type="file" id="file" accept=".json,application/json"></label></section></main>` +
      tabs(2)
    );
  },
  w(v) {
    const w = W(v.id),
      ds = daysOf(w.id);
    return (
      head(esc(w.name), ds[0] ? 'Last done ' + fmt(ds[0].date) : 'Not done yet', 'home') +
      `<main>${nudge()}
${w.ex.length ? `<button class="go" data-a="start:${w.id}">Start today's workout</button>` : ''}
${v.edit ? `<label>Workout name<input id="wname" value="${esc(w.name)}" autocomplete="off"></label>` : ''}
<section><div class="bar"><h2>Exercises</h2><button class="txt" data-a="edit">${v.edit ? 'Done' : 'Edit'}</button></div>
${
  w.ex.length
    ? `<div class="list">${w.ex
        .map((e, i) => {
          const x = S.ex[e];
          return v.edit
            ? `<div class="row"><span class="grow"><b>${esc(x.name)}</b></span>${i ? `<button class="txt" data-a="up:${i}" aria-label="Move ${esc(x.name)} up">Up</button>` : ''}<button class="txt" data-a="rm:${i}" aria-label="Remove ${esc(x.name)}">Remove</button></div>`
            : row('x:' + e, esc(x.name), goal(x), thumb(e));
        })
        .join('')}</div>`
    : `<p class="empty">Add the first exercise to this workout.</p>`
}
<button class="go alt" data-a="pick">Add an exercise</button>${v.edit ? `<button class="txt" data-a="delw">${sure == 'delw' ? 'Tap again to delete this workout' : 'Delete this workout'}</button>` : ''}</section>
${
  ds.length
    ? `<section><h2>Previous days</h2><div class="list">${ds
        .map(d => {
          const n = Object.values(d.log).reduce((t, l) => t + full(l).length, 0);
          return row(
            'd:' + d.id,
            fmt(d.date),
            (kgOf(d) ? `Body weight ${num(kgOf(d))} kg. ` : '') +
              (n ? n + ' sets logged' : d.old ? 'Results not copied yet' : d.date < today() ? 'No results recorded' : 'Nothing logged yet'),
          );
        })
        .join('')}</div></section>`
    : ''
}</main>` +
      tabs(0)
    );
  },
  pick(v) {
    const w = W(v.id),
      o = exs().filter(([k]) => !w.ex.includes(k));
    return (
      head('Add an exercise', 'To ' + esc(w.name), 'w:' + w.id) +
      `<main><button class="go" data-a="newx:${w.id}">Create a new exercise</button>${o.length ? `<section><h2>Or use one you have</h2><div class="list">${o.map(([k, x]) => row('put:' + k, esc(x.name), goal(x), thumb(k))).join('')}</div></section>` : ''}</main>` +
      tabs(0)
    );
  },
  d(v) {
    const d = D(v.id),
      w = W(d.w);
    const was = weights().findLast(p => p.date < d.date);
    const ids = [...new Set([...w.ex, ...Object.keys(d.log)])].filter(e => S.ex[e]);
    return (
      head(d.date == today() ? "Today's workout" : fmt(d.date), esc(w.name), v.from ? 'from' : 'w:' + w.id) +
      `<main>
<label>Date<input type="date" id="date" value="${d.date}"></label>
<label>Your weight, kg<span class="soft">${was ? `Last time ${num(was.v)} kg, ${fmt(was.date)}` : 'Optional'}</span><input id="kg" inputmode="decimal" autocomplete="off" value="${esc(d.kg)}" placeholder="kg"></label>
<button class="txt" data-a="kg">Show weight trend</button>
${ids
  .map(e => {
    const x = S.ex[e],
      l = d.log[e] || { sets: [], note: '' },
      p = prev(d, e),
      ps = p ? full(p.log[e]) : [],
      n = Math.max(l.sets.length, l.n ?? Math.max(+x.sets, ps.length), 1);
    return `<section class="lift"><button class="what" data-a="x:${e}">${thumb(e)}<span><h3>${esc(x.name)}</h3><span class="soft">${goal(x)}${x.rest ? ', rest ' + esc(x.rest) : ''}${x.note ? '<br>' + esc(x.note) : ''}</span></span></button>
<div class="set h"><span>${p ? fmt(p.date).replace(/^\w+,? /, '') : 'Last time'}</span><span>kg</span><span></span><span>Reps</span></div>
${Array.from({ length: n }, (_, i) => {
  const s = l.sets[i] || ['', ''],
    q = ps[i];
  return `<div class="set">${q ? `<button data-a="same:${e}:${i}" aria-label="Use last time's set ${i + 1}, ${show(q)}">${show(q).replace(' kg', '')}</button>` : '<span class="soft">–</span>'}<input inputmode="decimal" autocomplete="off" id="s-${e}-${i}-0" data-s="${e}:${i}:0" value="${esc(s[0])}" placeholder="kg" aria-label="Set ${i + 1} weight"><span aria-hidden="true">×</span><input inputmode="numeric" autocomplete="off" id="s-${e}-${i}-1" data-s="${e}:${i}:1" value="${esc(s[1])}" placeholder="reps" aria-label="Set ${i + 1} reps"></div>`;
}).join('')}
<div class="bar"><button class="txt" data-a="more:${e}:${n}">Add set</button>${n > 1 ? `<button class="txt" data-a="less:${e}:${n}">Remove last set</button>` : ''}</div>
<input id="n-${e}" data-n="${e}" value="${esc(l.note)}" placeholder="Notes" aria-label="Notes for ${esc(x.name)}"></section>`;
  })
  .join('')}
<button class="go" data-a="done">Save workout</button><button class="txt" data-a="deld">${sure == 'deld' ? 'Tap again to delete this day' : 'Delete this day'}</button></main>`
    );
  },
  lib() {
    return (
      head('Exercises', 'Every exercise you can put in a workout') +
      `<main><button class="go" data-a="newx:">Create a new exercise</button><section>${exs().length ? '' : '<p class="soft">No exercises yet.</p>'}<div class="list">${exs()
        .map(([k, x]) => row('x:' + k, esc(x.name), goal(x), thumb(k)))
        .join('')}</div></section></main>` +
      tabs(1)
    );
  },
  kg(v) {
    const ps = weights().reverse();
    return (
      head('Body weight', 'From your workout days', 'from') +
      `<main><section><h2>Trend</h2><div id="prog">${progress(v)}</div></section>
${ps.length ? `<section><h2>All weights</h2><div class="list">${ps.map(p => row('d:' + p.id, num(p.v) + ' kg', fmt(p.date))).join('')}</div></section>` : ''}</main>` +
      tabs(0)
    );
  },
  x(v) {
    const x = S.ex[v.id],
      h = S.days.filter(d => full(d.log[v.id]).length).sort((a, b) => b.date.localeCompare(a.date)),
      y = video(x.yt);
    return (
      head(esc(x.name), '', 'from') +
      `<main>
<section>${y && navigator.onLine ? `<iframe class="video" src="https://www.youtube-nocookie.com/embed/${y.id}?playsinline=1&rel=0${y.start ? '&start=' + y.start : ''}" title="Video of ${esc(x.name)}" allow="fullscreen; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>` : pics.has(v.id) ? `<img class="pic" src="${pics.get(v.id)}" alt="Picture of ${esc(x.name)}">${y ? '<p class="soft">You are offline. The video needs a connection.</p>' : ''}` : `<div class="video"><svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="30" fill="#c4162a"/><path d="M24 18l20 12-20 12z" fill="#fff"/></svg><span>${y ? 'You are offline. The video needs a connection.' : 'No picture yet. Tap Edit exercise to add a picture or a YouTube link.'}</span></div>`}${y ? `<a class="btn" href="https://www.youtube.com/watch?v=${y.id}${y.start ? '&t=' + y.start : ''}" target="_blank" rel="noopener">Open on YouTube</a>` : ''}</section>
<section><h2>Progress</h2><div id="prog">${progress(v)}</div></section>
<section><h2>Target</h2>${target(x)}</section>
<section><h2>Previous results</h2>${h.length ? `<div class="list">${h.map(d => `<div class="row"><span class="grow"><b>${fmt(d.date)}</b><small>${full(d.log[v.id]).map(show).join(', ')}${d.log[v.id].note ? '<br>' + esc(d.log[v.id].note) : ''}</small></span></div>`).join('')}</div>` : '<p class="soft">Nothing logged yet.</p>'}</section>
<button class="go alt" data-a="editx:${v.id}">Edit exercise</button></main>` +
      tabs(1)
    );
  },
  fx(v) {
    const x = S.ex[v.id] || { name: '', sets: 3, reps: '8-12', note: '', rest: '2 min', yt: '' },
      f = v.f || x,
      pic = newPic ?? pics.get(v.id);
    return (
      head(v.id ? 'Edit exercise' : 'New exercise', v.w ? 'For ' + esc(W(v.w).name) : '', 'from') +
      `<main><form id="fx" novalidate>
<label>Name<input id="f-name" value="${esc(f.name)}" autocomplete="off"></label>
<div class="bar">${pic ? `<img class="thumb big" src="${pic}" alt="Picture of this exercise">` : ''}<label class="txt file">${pic ? 'Change picture' : 'Add a picture'}<input type="file" id="pic" accept="image/*"></label>${pic ? '<button type="button" class="txt" data-a="nopic">Remove picture</button>' : ''}</div>
<label>YouTube link<span class="soft">Paste it from the YouTube app's Share button</span><input id="f-yt" type="url" value="${esc(f.yt)}" placeholder="https://youtu.be/…"></label>
<div class="three"><label>Sets<input id="f-sets" inputmode="numeric" value="${esc(f.sets)}"></label><label>Reps<input id="f-reps" value="${esc(f.reps)}"></label><label>Rest<input id="f-rest" value="${esc(f.rest)}"></label></div>
<label>Instructions<input id="f-note" value="${esc(f.note)}" placeholder="Start with 20 kg"></label>
<p class="err" id="err" role="alert"></p><button class="go">Save exercise</button></form>${v.id ? `<button class="txt" data-a="delx">${sure == 'delx' ? 'Tap again to delete. Past workouts keep its results.' : 'Delete exercise'}</button>` : ''}</main>`
    );
  },
  fw() {
    return (
      head('New workout', '', 'home') +
      `<main><form id="fw" novalidate><label>Name<input id="f-wn" autocomplete="off" placeholder="Upper body" value="${esc(V.t)}"></label><p class="err" id="err" role="alert"></p><button class="go">Create workout</button></form></main>`
    );
  },
};
const draw = () => {
  app.innerHTML =
    (saveFailed
      ? '<p class="warn" role="alert">Your phone could not save the last change. Make a backup now, then free up some storage.</p>'
      : '') + (P[V.p] || P.home)(V);
  sel = -1;
  chart();
};
const log = (d, e) => (d.log[e] ??= { sets: [], note: '' });
const at = (l, i) => {
  while (l.sets.length <= i) l.sets.push(['', '']);
  return l.sets[i];
};
const A = {
  metric(m) {
    V.m = m;
    save();
    sel = -1;
    document.getElementById('prog').innerHTML = progress(V);
    chart();
    document.querySelector(`[data-a="metric:${m}"]`)?.focus();
  },
  home: () => go({ p: 'home' }),
  backup: () => go({ p: 'backup' }),
  lib: () => go({ p: 'lib' }),
  cal: () => go({ p: 'cal' }),
  month(n) {
    V.m = addMonths(V.m || today().slice(0, 7), +n);
    save();
    draw();
    app.querySelector(`[data-a="month:${n}"]`)?.focus();
  },
  pickday(day) {
    Object.assign(V, { day, m: day.slice(0, 7), note: '' });
    save();
    draw();
    app.querySelector(`[data-a="pickday:${day}"]`)?.focus();
  },
  newplan: day => go({ p: 'fp', day, from: { ...V, ask: undefined, note: '' } }),
  plan: id => go({ p: 'fp', id, from: { ...V, ask: undefined, note: '' } }),
  noask() {
    V.ask = undefined;
    save();
    draw();
  },
  send: () => share(V.ask || [V.id]),
  // The link itself opens Shortcuts. The screen changes after that, because a link taken off the page does not open.
  opened: () =>
    setTimeout(() =>
      sent(
        S.plans.filter(p => (V.ask || [V.id]).includes(p.id)),
        'Handed to Apple Shortcuts. Check that the workout shows in your Calendar app.',
      ),
    ),
  setup: () => go({ p: 'setup', from: V }),
  setupdone() {
    localStorage.setItem(CAN, '1');
    go(V.from);
  },
  setupoff() {
    localStorage.removeItem(CAN);
    go(V.from);
  },
  delplan() {
    if (sure != 'delplan') {
      sure = 'delplan';
      return draw();
    }
    const p = S.plans.find(p => p.id == V.id);
    S.plans = S.plans.filter(x => x != p);
    go({
      ...V.from,
      note: p.cal
        ? `Plan deleted here. Delete it in Apple Calendar too: ${W(p.w).name}, ${fmt(p.date)}${p.time ? ', ' + p.time : ''}.`
        : 'Plan deleted.',
    });
  },
  neww: () => go({ p: 'fw' }),
  w: id => go({ p: 'w', id }),
  d: id => go({ p: 'd', id, from: V.p == 'cal' || V.p == 'kg' ? V : undefined }),
  x: id => go({ p: 'x', id, from: V }),
  kg: () => go({ p: 'kg', from: V }),
  from: () => go(V.from || { p: 'home' }),
  start(w) {
    let d = S.days.find(d => d.w == w && d.date == today());
    if (!d) {
      d = { id: uid(), w, date: today(), log: {} };
      S.days.push(d);
    }
    A.d(d.id);
  },
  edit() {
    V.edit = !V.edit;
    draw();
  },
  up(i) {
    const a = W(V.id).ex;
    i = +i;
    [a[i - 1], a[i]] = [a[i], a[i - 1]];
    save();
    draw();
  },
  rm(i) {
    W(V.id).ex.splice(+i, 1);
    save();
    draw();
  },
  pick: () => go({ p: 'pick', id: V.id }),
  put(k) {
    const id = V.id;
    W(id).ex.push(k);
    go({ p: 'w', id });
  },
  nopic() {
    newPic = '';
    draw();
  },
  newx: w => go({ p: 'fx', w, from: V }),
  editx: id => go({ p: 'fx', id, from: V }),
  same(e, i) {
    const d = D(V.id),
      q = full(prev(d, e).log[e])[i],
      s = at(log(d, e), +i);
    s[0] = q[0];
    s[1] = q[1];
    save();
    draw();
    document.getElementById(`s-${e}-${i}-1`)?.focus({ preventScroll: true });
  },
  more(e, n) {
    log(D(V.id), e).n = +n + 1;
    save();
    draw();
  },
  less(e, n) {
    const l = log(D(V.id), e);
    l.sets.length = Math.min(l.sets.length, n - 1);
    l.n = n - 1;
    save();
    draw();
  },
  done() {
    const d = D(V.id);
    // A past day can be empty on purpose: trained, but no results written down.
    if (d.date == today() && !d.kg && !Object.values(d.log).some(l => full(l).length || l.note)) S.days = S.days.filter(x => x != d);
    go(V.from || { p: 'w', id: d.w });
  },
  deld() {
    if (sure != 'deld') {
      sure = 'deld';
      return draw();
    }
    const d = D(V.id);
    S.days = S.days.filter(x => x != d);
    go(V.from || { p: 'w', id: d.w });
  },
  delw() {
    if (sure != 'delw') {
      sure = 'delw';
      return draw();
    }
    W(V.id).gone = 1;
    S.plans = S.plans.filter(p => p.w != V.id);
    go({ p: 'home' });
  },
  delx() {
    if (sure != 'delx') {
      sure = 'delx';
      return draw();
    }
    const id = V.id;
    S.ex[id].gone = 1;
    setPic(id, '').catch(() => {});
    for (const w of S.workouts) w.ex = w.ex.filter(e => e != id);
    go({ p: 'lib' });
  },
  // Sharing must start right in the tap, so nothing may be awaited before it.
  async export() {
    const { backup, ...rest } = S,
      marks = marksOf(S.days),
      json = JSON.stringify({ ...rest, backup: today(), pics: Object.fromEntries(pics) }, null, 1),
      files = [
        new File([csv(S)], `gym-log-results-${today()}.csv`, { type: 'text/csv' }),
        new File([json], `gym-log-backup-${today()}.json`, { type: 'application/json' }),
      ];
    try {
      if (navigator.canShare?.({ files })) await navigator.share({ files });
      else files.forEach(download);
      markExported(marks);
      S.backup = today();
      save();
      msg = 'Results and backup exported.';
    } catch (e) {
      msg = e.name == 'AbortError' ? 'Export cancelled.' : 'The files could not be saved. Please try again.';
    }
    if (['home', 'w', 'cal', 'backup'].includes(V.p)) draw();
  },
  async remind() {
    const file = new File([reminder()], 'gym-log-reminder.ics', { type: 'text/calendar' });
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else download(file);
      msg = 'Sent. Check that the reminder shows in your Calendar app.';
    } catch (e) {
      if (e.name == 'AbortError') return;
      msg = 'The calendar file could not be opened. Please try again.';
    }
    if (V.p == 'backup') draw();
  },
};
// Marks plans as handed to Apple Calendar and goes back to the calendar screen.
const sent = (plans, note) => {
  for (const p of plans) p.cal = 1;
  go({ ...(V.p == 'fp' ? V.from : V), p: 'cal', ask: undefined, note });
};
// Hands plans to iOS as a calendar file. A web app cannot write to Apple Calendar itself, or change
// an event there later. Sharing must start right in the tap, so nothing may be awaited before it.
const download = file => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
};
const share = async ids => {
  const plans = S.plans.filter(p => ids.includes(p.id)),
    file = new File([ics(plans, p => W(p.w).name)], 'workout.ics', { type: 'text/calendar' });
  let note = '';
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Workout' });
    else {
      download(file);
      note = 'Calendar file saved. Open it to add the workout to your calendar.';
    }
    note ||= 'Sent. Check that the workout shows in your Calendar app.';
  } catch (e) {
    if (e.name == 'AbortError') return;
    return sent([], 'The calendar file could not be opened. Please try again.');
  }
  sent(plans, note);
};
app.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (!b) return;
  const [a, ...r] = b.dataset.a.split(':');
  A[a]?.(...r);
});
app.addEventListener('input', e => {
  const t = e.target,
    v = V;
  if (t.dataset.s) {
    const [x, i, k] = t.dataset.s.split(':');
    at(log(D(v.id), x), +i)[k] = t.value.replace(',', '.').trim();
  } else if (t.dataset.n) log(D(v.id), t.dataset.n).note = t.value;
  else if (t.id == 'kg') {
    const d = D(v.id);
    d.kg = t.value.replace(',', '.').trim();
    if (!d.kg) delete d.kg;
  } else if (t.id == 'wname') {
    if (t.value.trim()) W(v.id).name = t.value.trim();
  } else if (v.p == 'fx') v.f = read();
  else if (v.p == 'fw') v.t = t.value;
  else if (v.p == 'fp') v.f = readPlan();
  save();
});
app.addEventListener('change', async e => {
  if (e.target.id == 'file') {
    const f = e.target.files[0];
    if (!f) return;
    try {
      let o;
      try {
        o = JSON.parse(await f.text());
      } catch {
        throw new Error('This is not a Gym log backup.');
      }
      const before = new Map(S.days.map(d => [d.id, JSON.stringify([d.log, d.kg])])),
        x = Object.keys(S.ex).length;
      const file = clean(o);
      S = merge(S, file);
      save();
      // What came from a file is already saved in it.
      const inFile = marksOf(file.days);
      markExported(Object.fromEntries(Object.entries(marksOf(S.days)).filter(([id, r]) => inFile[id] == r)));
      const nd = S.days.filter(
          d => (d.kg || Object.values(d.log).some(l => full(l).length)) && before.get(d.id) !== JSON.stringify([d.log, d.kg]),
        ).length,
        nx = Object.keys(S.ex).length - x,
        np = await mergePics(o.pics ?? {}, S.ex).catch(() => {
          throw new Error('Your log was loaded, but the pictures could not be saved.');
        });
      msg = `Loaded. Added ${nx} exercise${nx == 1 ? '' : 's'}, and results for ${nd} workout day${nd == 1 ? '' : 's'}.${np ? ` Added ${np} picture${np == 1 ? '' : 's'}.` : ''}`;
    } catch (err) {
      msg = err.message;
    }
    return draw();
  }
  if (e.target.id == 'pic') {
    const f = e.target.files[0];
    if (!f) return;
    try {
      newPic = await shrink(f);
      draw();
    } catch (err) {
      document.getElementById('err').textContent = err.message;
    }
    return;
  }
  if (e.target.id == 'date' && e.target.value) {
    D(V.id).date = e.target.value;
    save();
    draw();
  }
});
const readPlan = () => Object.fromEntries(['w', 'date', 'time', 'weeks'].map(k => [k, document.getElementById('p-' + k)?.value ?? '']));
const val = i => document.getElementById('f-' + i).value.trim();
const read = () => Object.fromEntries(['name', 'yt', 'sets', 'reps', 'rest', 'note'].map(k => [k, val(k)]));
app.addEventListener('submit', async e => {
  e.preventDefault();
  const v = V,
    err = t => (document.getElementById('err').textContent = t);
  if (e.target.id == 'fw') {
    const name = val('wn');
    if (!name) return err('Give the workout a name.');
    const id = uid();
    S.workouts.push({ id, name, ex: [] });
    return go({ p: 'w', id });
  }
  if (e.target.id == 'fp') {
    const { weeks, ...f } = readPlan(),
      old = S.plans.find(p => p.id == v.id);
    if (!f.date) return err('Choose a date.');
    if (f.date < today()) return err('Choose today or a later date.');
    const back = { p: 'cal', m: f.date.slice(0, 7), day: f.date };
    if (!old) {
      const add = Array.from({ length: +weeks || 1 }, (_, i) => ({ id: uid(), ...f, date: addDays(f.date, 7 * i) }));
      S.plans.push(...add);
      return go({ ...back, ask: add.map(p => p.id) });
    }
    if (old.w == f.w && old.date == f.date && old.time == f.time) return go(back);
    const note = old.cal
      ? `Apple Calendar still has the old one: ${W(old.w).name}, ${fmt(old.date)}${old.time ? ', ' + old.time : ''}. Delete it there.`
      : '';
    delete Object.assign(old, f).cal;
    return go({ ...back, ask: [old.id], note });
  }
  const f = read();
  if (!f.name) return err('Give the exercise a name.');
  if (!(+f.sets >= 1 && +f.sets <= 20)) return err('Sets should be a number from 1 to 20.');
  if (f.yt && !video(f.yt)) return err('That is not a link to a YouTube video. Copy it with the Share button on the video.');
  f.sets = Math.round(+f.sets);
  const id = v.id || uid();
  if (newPic !== undefined) {
    try {
      await setPic(id, newPic);
    } catch {
      return err('Your phone could not save the picture. Free up some storage, or remove the picture and save again.');
    }
  }
  S.ex[id] = { ...S.ex[id], ...f };
  if (v.w) {
    W(v.w).ex.push(id);
    return go({ p: 'w', id: v.w });
  }
  go(v.id ? v.from : { p: 'x', id, from: { p: 'lib' } });
});

const load = () => {
  const raw = localStorage.getItem(KEY);
  if (!raw) return empty();
  try {
    return clean(JSON.parse(raw));
  } catch {
    localStorage.setItem(KEY + '-damaged', raw);
    return empty();
  }
};
const nav = navigator,
  ios = /iPhone|iPad|iPod/.test(nav.userAgent) || (/Mac/.test(nav.userAgent) && nav.maxTouchPoints > 1);
const installed = nav.standalone || matchMedia('(display-mode: standalone)').matches;
try {
  S = load();
} catch {
  S = empty();
  saveFailed = true;
}
try {
  // Before exports were tracked, the log only knew the date of the last backup.
  if (S.backup && !localStorage.getItem(EXPORTED)) markExported(marksOf(S.days.filter(d => d.date < S.backup)));
} catch {}
try {
  V = JSON.parse(sessionStorage.getItem(KEY + '-view')) || V;
} catch {}
try {
  draw();
} catch {
  V = { p: 'home' };
  draw();
}
// Another tab changed the log: take its copy, so that this one does not overwrite it.
addEventListener('storage', e => {
  if (e.key == KEY) {
    S = load();
    try {
      draw();
    } catch {
      go({ p: 'home' });
    }
  }
});
loadPics()
  .then(() => pics.size && draw())
  .catch(() => {});
nav.storage?.persist?.();
// Look for a new version each time the app comes back, and offer it once it is on the phone.
if (nav.serviceWorker) {
  let running = !!nav.serviceWorker.controller;
  nav.serviceWorker.addEventListener('controllerchange', () => {
    document.getElementById('update').hidden = !running;
    running = true;
  });
  document.getElementById('update').addEventListener('click', () => location.reload());
  nav.serviceWorker.register('sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => document.hidden || reg.update().catch(() => {}));
  });
}
