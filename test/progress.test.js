// The game rules. Run: node --test test/progress.test.js
const test = require('node:test'), eq = require('node:assert/strict');
const P = require('../progress.js');
const { stars, toNext, streak, rank, add, clean, day, before, facts, SEALS, RANKS } = P;

let seed = 7;                                      // the same random numbers every time
const rnd = n => (seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 40503 >>> 0) % n;
const noon = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
const plus = (key, n) => { const [y, m, d] = key.split('-').map(Number); return day(new Date(y, m - 1, d + n, 12)); };
const page = (o = {}) => ({ kind: 'page', id: '1-1', ex: 0, total: 40, slips: 0, run: 0, fixed: 0, ...o });
// 'xx.x' -> four days that end today: x some practice, . none
const days = (line, today = '2026-03-10') => Object.fromEntries([...line].map((c, i) => [plus(today, i - line.length + 1), { p: 30, ok: false }]).filter((d, i) => line[i] == 'x'));
const row = line => streak(days(line), '2026-03-10');

test('stars: accuracy only, and one slip always leaves four', () => {
  eq.deepEqual([0, 1, 2, 5, 6, 10, 11, 25, 26, 100, 500].map(s => stars(100, s)), [5, 4, 4, 4, 3, 3, 3, 2, 1, 1, 1]);
  eq.deepEqual([0, 1, 2, 3, 4].map(s => stars(12, s)), [5, 4, 2, 2, 1]);
  eq.equal(stars(1, 1), 4); eq.equal(stars(0, 0), 0);
  for (let total = 1; total < 150; total++) for (let s = 1; s <= total; s++) {
    eq.ok(stars(total, s) <= stars(total, s - 1), `${total} characters, ${s} slips`); eq.ok(stars(total, s) >= 1);
    const n = toNext(total, s);
    eq.ok(stars(total, s - n) > stars(total, s) && stars(total, s - n + 1) == stars(total, s), `${n} fewer of ${s} slips in ${total}`);
  }
  eq.equal(toNext(40, 0), 0); eq.equal(toNext(0, 0), 0);
});

test('ranks: from their number of points on, never back', () => {
  for (const [i, r] of RANKS.entries()) { eq.equal(rank(r.from).zh, r.zh); if (i) eq.equal(rank(r.from - 1).zh, RANKS[i - 1].zh); }
  eq.deepEqual([rank(0).left, rank(50).part, rank(500).left], [200, .25, 300]);
  eq.deepEqual([rank(1e6).next, rank(1e6).left, rank(1e6).part], [null, 0, 1]);
});

test('days in a row: today may still be open, one free day a week', () => {
  eq.equal(streak({}, '2026-03-10'), 0);
  for (const [line, n] of [['x', 1], ['.', 0], ['x.', 1], ['xxx', 3], ['xxx.', 3], ['x...', 0], ['xxx..x', 1],
    ['xxxxxx.', 6], ['xxxxxx..', 6], ['x..', 1],             // the morning after a free day the row is still there
    ['xxxxxx...', 0], ['xxx.x', 4], ['xxx.x.', 4],
    ['xxx.xxxxxx.x', 10], ['xxx.xxxxx.x', 6], ['xxx.xxxxxx..', 9], ['xxx.xxxxx..', 5]]) eq.equal(row(line), n, line);
});
test('days in a row: month, year, leap day, clock change', () => {
  eq.deepEqual(['2027-01-01', '2028-03-01', '2027-03-01', '2026-03-30'].map(before), ['2026-12-31', '2028-02-29', '2027-02-28', '2026-03-29']);
  for (const today of ['2027-01-03', '2028-03-02', '2026-03-31', '2026-11-03']) eq.equal(streak(days('xxxxxxx', today), today), 7, today);
  eq.equal(day(new Date(2026, 11, 31, 23, 59, 59)), '2026-12-31'); eq.equal(day(new Date(2027, 0, 1, 0, 0, 1)), '2027-01-01');
});
test('days in a row: 4000 random calendars against the rule in plain words', () => {
  // The earliest day from which every missed day stands alone, and two missed days are a week or more apart
  const plain = line => {
    const end = line.endsWith('x') ? line.length : line.length - 1, open = end < line.length;
    for (let s = 0; s < end; s++) {
      if (line[s] != 'x') continue;
      const missed = []; for (let i = s; i < end; i++) if (line[i] != 'x') missed.push(i);
      const alone = i => line[i - 1] == 'x' && (line[i + 1] == 'x' || i == end - 1 && open);
      if (missed.every(alone) && missed.every((m, k) => !k || m - missed[k - 1] >= 7)) return [...line.slice(s, end)].filter(c => c == 'x').length;
    }
    return 0;
  };
  for (let i = 0; i < 4000; i++) { const often = 1 + rnd(9), line = Array.from({ length: 1 + rnd(60) }, () => rnd(10) < often ? 'x' : '.').join(''); eq.equal(row(line), plain(line), line); }
});

test('points: one for each character right the first time, two from memory, ten for a new star', () => {
  const w = (e, g) => add(g, e, noon(2026, 3, 10)).won, sums = won => won.why.map(x => x[0]);
  eq.deepEqual(sums(w(page())), [40, 50]);
  eq.deepEqual(sums(w(page({ ex: 1, total: 20 }))), [40, 50]);
  eq.deepEqual(sums(w(page({ ex: 2, total: 10, slips: 1 }))), [18, 40]);
  eq.deepEqual(sums(w({ kind: 'words', id: '', ex: 0, total: 12, slips: 2, run: 5, fixed: 2 })), [10, 10]);
  eq.deepEqual(sums(w({ kind: 'rain', right: 9, run: 4, fixed: 0 })), [9]);
  eq.deepEqual(sums(w(page({ total: 5, slips: 5 }))), [10]);            // only hints: the first star, no points for characters
  eq.deepEqual(w(page()).seals.map(s => s.id), ['open', 'full']);
  const g = add(null, page({ slips: 3 }), noon(2026, 3, 10)).state;
  eq.deepEqual(g.stars['1-1'], [3, 0, 0]);
  eq.deepEqual([w(page(), g).better, w(page({ slips: 3 }), g).better, w(page({ slips: 30 }), g).better], [2, 0, 0]);
  eq.deepEqual(add(g, page({ slips: 30 }), noon(2026, 3, 10)).state.stars['1-1'], [3, 0, 0]);       // the best result stays
});
test('points: a tiny page of your own is no gold mine', () => {
  let g = null; for (const ex of [0, 1, 2]) g = add(g, page({ id: 'my1-1', own: true, total: 1, ex }), noon(2026, 3, 10)).state;
  eq.equal(g.points, 20); eq.deepEqual(g.stars['my1-1'], [5, 5, 5]);
  eq.equal(add(null, page({ id: 'my1-1', own: true }), noon(2026, 3, 10)).won.points, 90);           // a real page is worth as much as a passage
});
test('the goal: reached once a day, twenty points more', () => {
  const at = noon(2026, 3, 10);
  let r = add({ goal: 100 }, page({ slips: 1 }), at);                   // 39 + 40
  eq.deepEqual([r.won.goal, r.won.points, r.state.days['2026-03-10']], [false, 79, { p: 79, ok: false }]);
  r = add(r.state, page({ slips: 1, id: '1-2', total: 11 }), at);       // 10 + 40, and the goal
  eq.deepEqual([r.won.goal, r.won.points, r.state.days['2026-03-10']], [true, 70, { p: 149, ok: true }]);
  r = add(r.state, page({ id: '1-3' }), at); eq.deepEqual([r.won.goal, r.won.points], [false, 90]);
  r = add(r.state, page({ id: '1-4', total: 60 }), noon(2026, 3, 11)); eq.deepEqual([r.won.goal, r.state.streak], [true, 2]);
});

test('an idiom for each day the goal is reached: once a day, all of them before the first comes again', () => {
  for (const i of P.IDIOMS) eq.deepEqual([[...i.zh].length, i.py.filter(Boolean).length, !!i.en], [4, 4, true], i.zh);
  eq.equal(new Set(P.IDIOMS.map(i => i.zh)).size, P.IDIOMS.length);
  let g = null; const got = [];
  for (let d = 0; d <= P.IDIOMS.length; d++) { const r = add(g, page({ id: 'my1-' + d, total: 60 }), noon(2026, 3, 1 + d)); g = r.state; got.push(r.won.idiom.zh); }
  eq.deepEqual(got, [...P.IDIOMS, P.IDIOMS[0]].map(i => i.zh)); eq.equal(P.goalDays(g.days), got.length);
  eq.equal(add(g, page({ id: 'my2-1' }), noon(2026, 3, 1 + P.IDIOMS.length)).won.idiom, undefined);
});
test('the prize closest to hand: the goal first, then what is nearly there', () => {
  const at = noon(2026, 3, 10), next = (g, p = 120) => P.next({ ...g, days: { '2026-03-10': { p, ok: p >= 100 } } }, at), is = (n, id, left) => { eq.equal(n.id, id); eq.match(n.text, new RegExp('^' + left + ' \\p{L}+ ', 'u')); eq.ok(n.part >= 0 && n.part < 1); };
  is(P.next(null, at), 'goal', 100); is(next({ points: 799 }, 88), 'goal', 12); is(next({ points: 799 }, 99), 'goal', 1);
  is(next({ points: 790, chars: 50 }), 'rank', 10); is(next({ points: 300, chars: 99 }), 'hundred', 1); is(next({ points: 300, chars: 980, seals: { hundred: 1 } }), 'thousand', 20);
  eq.notEqual(next({ points: 300, chars: 120 }).id, 'hundred');                                         // reached already
  eq.equal(next({ points: 1e6, seals: Object.fromEntries(SEALS.map(s => [s.id, 1])) }), null);
});

test('1200 random students: every number adds up', () => {
  const seen = new Set();
  for (let n = 0; n < 1200; n++) {
    let g = n % 3 ? null : { goal: [50, 200][rnd(2)] }, today = plus('2026-12-20', rnd(30)), points = 0, chars = 0, best = {}, perDay = {}, run = 0;
    for (let k = n % 60 ? 1 + rnd(8) : 70; k--;) {
      if (!rnd(3)) today = plus(today, rnd(9) ? 1 : 2);
      const kind = ['page', 'page', 'page', 'words', 'rain', 'pick'][rnd(6)], total = 1 + rnd(130), slips = rnd(3) ? rnd(4) % (total + 1) : rnd(total + 1), typing = kind == 'page' || kind == 'words';
      const e = typing ? { kind, id: kind == 'page' ? `${1 + rnd(6)}-${1 + rnd(3)}` : '', ex: kind == 'page' ? rnd(3) : 0, total, slips, run: rnd(total + 1), fixed: rnd(3) } : { kind, right: rnd(40), run: rnd(20), fixed: rnd(2) };
      const was = JSON.stringify(g), { state, won } = add(g, e, noon(...today.split('-').map(Number)));
      eq.equal(JSON.stringify(g), was, 'add must not change what it was given');
      eq.equal(won.points, won.why.reduce((a, [p]) => a + p, 0));
      points += won.points; perDay[today] = (perDay[today] || 0) + won.points;
      if (typing) { chars += total; run = Math.max(run, e.run); }
      if (kind == 'page') { const b = best[e.id] = best[e.id] || [0, 0, 0]; eq.equal(won.better, Math.max(0, stars(total, slips) - b[e.ex])); b[e.ex] = Math.max(b[e.ex], stars(total, slips)); }
      eq.deepEqual([state.points, state.chars, state.run], [points, chars, run]); eq.deepEqual(state.stars, best);
      for (const d in perDay) { eq.equal(state.days[d]?.p || 0, perDay[d]); eq.equal(!!state.days[d]?.ok, perDay[d] >= state.goal); }
      eq.equal(won.goal, perDay[today] >= state.goal && perDay[today] - won.points < state.goal);
      eq.ok(state.streak >= streak(state.days, today));
      const f = facts(state), had = new Set(Object.keys(clean(g).seals));
      for (const s of SEALS) { eq.equal(!!state.seals[s.id], f[s.fact] >= s.need, s.id); eq.equal(won.seals.includes(s), !!state.seals[s.id] && !had.has(s.id), s.id); if (state.seals[s.id]) seen.add(s.id); }
      eq.equal(rank(state.points).n > rank(points - won.points).n, !!won.rank);
      eq.deepEqual(clean(JSON.parse(JSON.stringify(state))), state);
      g = state;
    }
  }
  eq.ok(seen.size >= 10, 'too few seals met: ' + [...seen]);
});
test('every seal can be won, by the thing it says and not one step before', () => {
  const at = noon(2026, 3, 10), full = days('x'.repeat(29), '2026-03-09'), five = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [`1-${i}`, [5, 5, 5]]));
  const near = {
    open: [{}, page()], full: [{ done: 3 }, page()], row: [{ run: 49 }, page({ run: 50 })], three: [{ stars: { '1-1': [0, 5, 5] } }, page()],
    hundred: [{ chars: 60 }, page()], thousand: [{ chars: 960 }, page()], tenthousand: [{ chars: 9960 }, page()],
    days3: [{ days: days('xx', '2026-03-09') }, page({ total: 60 })], days7: [{ days: days('xxxxxx', '2026-03-09') }, page({ total: 60 })], days30: [{ days: full }, page({ total: 60 })],
    fix: [{ fixed: 19 }, page({ fixed: 1 })], own: [{}, page({ own: true, id: 'my1-1' })], rain: [{ rain: 29 }, { kind: 'rain', right: 30, run: 3 }], pick: [{ pick: 14 }, { kind: 'pick', right: 16, run: 15 }],
    stars: [{ stars: { ...five(9), '1-9': [5, 5, 0] } }, page({ id: '1-9', ex: 2 })], all: [{ stars: Object.fromEntries([1, 2, 3, 4, 5].map(l => [l + '-1', [1, 0, 0]])) }, page({ id: '6-1', slips: 40 })]
  };
  for (const s of SEALS) {
    const [g, e] = near[s.id], won = add({ ...g, seals: {} }, e, at).won.seals.map(x => x.id);
    eq.ok(won.includes(s.id), 'not given: ' + s.id);
    if (s.id != 'open') eq.ok(facts(clean(g))[s.fact] < s.need, 'given too early: ' + s.id);
    eq.ok(!add({ ...g, seals: { [s.id]: 5 } }, e, at).won.seals.some(x => x.id == s.id), 'given twice: ' + s.id);
  }
  eq.deepEqual(add(null, page({ slips: 1 }), at).won.seals.map(s => s.id), ['open']);
});

test('saved data that is old, odd or damaged', () => {
  for (const g of [undefined, null, 7, 'x', [], {}, { days: 3, stars: [], seals: 'a' }]) eq.deepEqual(clean(g), clean({}));
  const g = clean({ points: '900', chars: -5, done: 2.7, run: Infinity, goal: 7, best: 3, days: { '2026-3-1': { p: 5 }, '2026-03-01': { p: 5.5, ok: 1 }, '2026-03-02': null, '2026-03-03': { p: 0, ok: true } }, stars: { '1-1': [9, -1], '1-2': 5, x: ['a'] }, seals: { open: 5, no: 1, full: 'x' } });
  eq.deepEqual(g, { ...clean({}), done: 2, days: { '2026-03-01': { p: 5, ok: true } }, stars: { '1-1': [5, 0, 0], x: [0, 0, 0] }, seals: { open: 5 } });
  const big = add({ points: 1e6, chars: 1e6, done: 1e6, run: 1e6 }, page(), noon(2026, 3, 10)).state;
  eq.deepEqual([big.points, big.chars, big.done, big.run], [1000090, 1000040, 1000001, 1e6]);
  eq.equal(Object.keys(clean({ days: days('x'.repeat(500)) }).days).length, 400);
  for (let i = 0; i < 2000; i++) {                    // any rubbish at all: no error, and the next exercise counts
    const bad = d => [null, NaN, -1, 1e9, 'x', '', [], {}, true, undefined, [1, 2, 3], d ? { p: bad(0), ok: bad(0) } : 3, d ? { '1-1': bad(d - 1), '2026-03-10': bad(d - 1) } : 0][rnd(13)];
    const { state, won } = add(Object.fromEntries(['points', 'goal', 'chars', 'done', 'full', 'run', 'streak', 'days', 'stars', 'seals', 'fixed'].map(k => [k, bad(3)])), page(), noon(2026, 3, 10));
    eq.ok(won.points >= 40 && Number.isSafeInteger(state.points) && state.points >= won.points && state.days['2026-03-10'].p >= 40);
  }
});
test('the log keeps finished pages for the charts, and the trend compares new with before', () => {
  let g = clean({}); for (let i = 0; i < 205; i++) g = add(g, { kind: 'page', id: '7-1', ex: 0, total: 90, slips: 10, cpm: 40 + i }, 1e12 + i).state;
  eq.equal(g.log.length, 200); eq.deepEqual(g.log.at(-1), { t: 1e12 + 204, id: '7-1', ex: 0, a: 90, c: 244 });
  eq.equal(add(g, { kind: 'words', total: 5, slips: 0 }).state.log.length, 200); eq.deepEqual(clean({ log: [null, 3, { id: 4 }, { id: '1-1', t: 5, ex: 9 }] }).log, []);
  const { trend } = require('../progress.js'); eq.equal(trend([80]), null); eq.deepEqual(trend([80, 90]), { now: 90, before: 80, k: 1 }); eq.deepEqual(trend([1, 60, 60, 60, 60, 60, 90, 90, 90, 90, 90]), { now: 90, before: 60, k: 5 });
});
test('the next text: new ones, then weak ones again, only then the next level', () => {
  const { firm, nextText } = P, list = [['1-1', 1], ['1-2', 1], ['1-3', 1], ['2-1', 2], ['2-2', 2]].map(([id, level]) => ({ id, level })); let g = clean({}), t = 1e12;
  const did = (id, slips, ex = 0) => { g = add(g, { kind: 'page', id, ex, total: 40, slips, cpm: 30 }, t += 60000).state; }, to = (id, level = 1, copy = true) => nextText(list, g, { id, level, copy })?.id;
  eq.equal(to(''), '1-1'); did('1-1', 1); eq.equal(to('1-1'), '1-2'); did('1-3', 0); eq.equal(to('1-3'), '1-2', 'a text that was left out comes first'); did('1-2', 5);
  eq.equal(to('1-3'), '1-2', 'the weakest first'); eq.equal(to('1-2'), '1-1'); did('1-1', 1); eq.equal(to('1-1'), '1-2'); did('1-2', 5); did('1-1', 1); eq.ok(firm(g, '1-1', true), 'three tries are enough'); eq.ok(!firm(g, '1-1', false)); eq.equal(to('1-1'), '1-2'); did('1-2', 5);
  eq.equal(to('1-2'), '2-1', 'nobody gets stuck'); eq.equal(to('', 2), '2-1'); did('2-1', 0); did('2-2', 0); eq.equal(to('2-2'), undefined); eq.equal(to('2-2', 1, false), '1-2', 'who types characters does all three exercises');
  for (const ex of [1, 2]) did('1-3', 1, ex); eq.ok(firm(g, '1-3', false));
});
