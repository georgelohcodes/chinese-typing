// Two devices, one student: nothing may be lost and nothing may count twice.
const { test } = require('node:test'), eq = require('assert').strict, { merge, same } = require('../merge.js'), Progress = require('../progress.js');
const T = new Date(2026, 11, 20, 12).getTime(), copy = o => JSON.parse(JSON.stringify(o));
const fresh = () => ({ game: Progress.clean(null), words: {}, book: {}, best: {}, top: {}, set: { id: '1-1', ex: 'copy', pinyin: false }, pages: [] });
const play = (s, id, t = T, slips = 0, total = 20) => { s = copy(s); s.game = Progress.add(s.game, { kind: 'page', id, ex: 0, total, slips, run: total, cpm: 40 }, t).state; return s; };
test('first sign-in: what was done before goes into the account', () => { const a = play(fresh(), '1-1'), b = play(fresh(), '1-2', T + 5), m = merge(null, a, b); eq.equal(m.game.points, a.game.points + b.game.points); eq.equal(m.game.done, 2); eq.equal(m.game.log.length, 2); eq.deepEqual(Object.keys(m.game.stars).sort(), ['1-1', '1-2']); });
test('both practise without internet: both count once', () => {
  const base = play(fresh(), '1-1'), a = play(base, '1-2', T + 1e3), b = play(play(base, '1-3', T + 2e3), '1-4', T + 864e5), m = merge(base, a, b);
  eq.equal(m.game.points, a.game.points + b.game.points - base.game.points); eq.equal(m.game.done, 4); eq.equal(Object.values(m.game.days).reduce((n, d) => n + d.p, 0), m.game.points);
  eq.ok(same(merge(a, a, m), m), 'the first device takes it over'); eq.ok(same(merge(m, m, m), m), 'again changes nothing');
});
test('the same copy on two devices does not count twice', () => { const a = play(play(fresh(), '1-1'), '1-2', T + 9), b = play(a, '1-3', T + 99), m = merge(null, a, b); eq.equal(m.game.points, b.game.points); eq.equal(m.game.done, 3); });
test('words: right on one device, missed on the other, removed on one', () => {
  const base = { ...fresh(), words: { 你好: { p: ['nǐ', 'hǎo'], n: 1, due: '2026-12-20' }, 水: { p: ['shuǐ'], n: 2, due: '2026-12-20' } }, book: { 茶: { p: ['chá'], left: 1, n: 1, at: 5 }, 书: { p: ['shū'], left: 2, n: 1, at: 5 } } };
  const a = copy(base), b = copy(base); a.words.你好 = { p: ['nǐ', 'hǎo'], n: 2, due: '2026-12-27' }; delete a.book.茶; b.words.水.n = 0; b.words.水.due = '2026-12-21'; delete a.book.书; b.book.书 = { p: ['shū'], left: 2, n: 2, at: 9 };
  const m = merge(base, a, b); eq.equal(m.words.你好.n, 2); eq.equal(m.words.水.n, 0); eq.ok(!('茶' in m.book)); eq.equal(m.book.书.n, 2);
});
test('own pages: new on both, changed on one, deleted on one', () => {
  const p = (id, text) => ({ id, title: text, text, n: 1 }), base = { ...fresh(), pages: [p('my1', '一'), p('my2', '二')] }, a = { ...copy(base), pages: [p('my3', '三'), p('my2', '二二')] }, b = { ...copy(base), pages: [p('my4', '四'), ...base.pages] };
  eq.deepEqual(merge(base, a, b).pages.map(x => x.text), ['四', '三', '二二']);
});
test('an own page is changed or deleted: its old stars and results do not come back', () => {
  const base = play(play(fresh(), 'my1-1'), '1-1', T + 9), a = copy(base); delete a.game.stars['my1-1']; a.game.log = a.game.log.filter(x => x.id != 'my1-1'); const b = play(base, '1-2', T + 99);
  for (const m of [merge(base, a, b), merge(base, b, a)]) { eq.deepEqual(Object.keys(m.game.stars).sort(), ['1-1', '1-2']); eq.deepEqual(m.game.log.map(x => x.id), ['1-1', '1-2']); }
});
test('settings: a new device takes those of the account, later the last change wins', () => {
  const s = (id, pinyin) => ({ ...fresh(), set: { id, ex: 'copy', pinyin } }); eq.equal(merge(null, s('1-1', false), s('3-4', true)).set.id, '3-4');
  const m = merge(s('3-4', true), s('3-5', true), s('3-4', false)); eq.deepEqual([m.set.id, m.set.pinyin], ['3-5', false]);
});
test('goal reached together on two devices', () => { const a = play(fresh(), '1-1'), b = play(fresh(), '1-2', T + 1), m = merge(null, a, b); eq.equal(Object.values(m.game.days)[0].ok, m.game.points >= 100); });
// 300 random weeks: 3 devices, sometimes without internet. The account must end with exactly the sum of what was done
test('300 random stories with 3 devices', () => {
  let seed = 7; const rnd = n => (seed = Math.imul(seed, 1103515245) + 12345 >>> 0) / 2 ** 32 * n | 0;
  for (let i = 0; i < 300; i++) {
    let server = null, points = 0, done = 0; const dev = [0, 1, 2].map(() => ({ s: fresh(), base: null }));
    const sync = d => { const m = merge(d.base, d.s, server); server = copy(m); d.s = copy(m); d.base = copy(m); };
    for (let k = 0; k < 25; k++) { const d = dev[rnd(3)]; if (rnd(3)) { const was = d.s.game.points; d.s = play(d.s, '1-' + (1 + rnd(9)), T + i * 1e7 + k * 36e5, rnd(4)); points += d.s.game.points - was; done++; } else sync(d); }
    dev.forEach(sync); dev.forEach(sync); eq.equal(server.game.points, points); eq.equal(server.game.done, done); eq.equal(server.game.log.length, done); eq.ok(dev.every(d => same(d.s, server)));
    eq.ok(same(copy(Progress.clean(server.game)), server.game), 'the page reads it back unchanged');
  }
});
