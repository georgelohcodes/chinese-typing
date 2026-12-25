// Reading aloud and words that come back. Run: node --test test/speech.test.js
const test = require('node:test'), eq = require('node:assert/strict');
const S = require('../speech.js'), P = require('../progress.js'), { spellings } = require('../engine.js'), { pinyin } = require('../vendor/pinyin-pro.js');
globalThis.window = {}; require('../passages.js'); const PASSAGES = globalThis.PASSAGES || window.PASSAGES;
const sound = t => pinyin(t, { type: 'array', toneType: 'none', v: true }), han = c => /\p{Script=Han}/u.test(c);
const want = (z, done = 0) => { const p = pinyin(z, { type: 'array' }); return [...z].flatMap((c, i) => han(c) ? [{ c, s: spellings(p[i]) }] : []).map((x, i) => ({ ...x, done: i < done })); };
const read = (text, said, done) => { const w = want(text, done), hit = new Set(S.match(S.tokens(said, sound), w)); return w.map((x, i) => hit.has(i) ? x.c : '_').join(''); };

test('numbers as a browser writes them', () => {
  for (const [a, b] of [['0', '零'], ['10', '十'], ['12', '十二'], ['20', '二十'], ['25', '二十五'], ['105', '一百零五'], ['110', '一百一十'], ['2000', '二千'], ['2026', '二千零二十六'], ['007', '零零七'], ['13800', '一三八零零']]) eq.equal(S.number(a), b);
  eq.equal(read('二零二六年八点', '2026年8:00'), '二零二六年八点'); eq.equal(read('两点半', '2点半'), '两点半');
});
test('what was read is found by its sound', () => {
  for (const [text, said, out, done] of [['他在家看书。', '她在家看书', '他在家看书'], ['我叫小明', '我叫晓鸣', '我叫小明'], ['我爱吃苹果', '我爱苹果', '我爱_苹果'], ['我爱吃苹果', '嗯我我爱吃那个苹果', '我爱吃苹果'], ['我爱吃苹果', '今天下雨', '_____'],
    ['我爱吃苹果', '', '_____'], ['我是学生我爱学习', '我爱学习', '____我爱学习', 4], ['我是学生我爱学习', '我是学生', '我是学生____', 4], ['天天天气好', '天天', '天天___']]) eq.equal(read(text, said, done), out, text + ' / ' + said);
});
test('every passage read right is heard whole, sentence by sentence', () => {
  let n = 0, lost = [];
  for (const p of PASSAGES) {
    const c = [...p.s]; let a = 0;
    c.forEach((x, i) => { if (!/[。！？\n]/.test(x) && i < c.length - 1) return;
      const ix = c.map((_, k) => k).slice(a, i + 1).filter(k => han(c[k])), w = ix.map(k => ({ c: c[k], s: spellings(p.p[k], p.alt && p.alt[k]) })), hit = S.match(S.tokens(c.slice(a, i + 1).join(''), sound), w);
      n++; if (hit.length != ix.length) lost.push(p.id); a = i + 1; });
  }
  eq.ok(n > 300, n + ' sentences'); eq.deepEqual(lost, []);
});

const noon = d => new Date(2026, 0, d, 12).getTime(), got = (z, ok = true) => [{ z, p: [...z].map(() => 'x'), ok }];
test('words come back after 1, 3, 7, 14, 30 and 90 days, and a miss starts again', () => {
  let w = P.learn({}, got('学校'), {}, noon(1)); eq.deepEqual(w, {});
  w = P.learn({}, got('学校'), { fresh: ['学校'] }, noon(1)); eq.deepEqual(P.due(w, noon(1)), []); eq.deepEqual(P.due(w, noon(2)), ['学校']);
  eq.deepEqual(P.learn(w, got('学校'), {}, noon(1)), w); eq.deepEqual(P.learn(w, got('学校'), { memory: false }, noon(2)), w);
  let d = 2; for (const wait of [3, 7, 14, 30, 90, 90]) { w = P.learn(w, got('学校'), {}, noon(d)); eq.deepEqual(P.due(w, noon(d + wait - 1)), []); d += wait; eq.deepEqual(P.due(w, noon(d)), ['学校']); }
  w = P.learn(w, got('学校', false), {}, noon(d)); eq.equal(w['学校'].n, 0); eq.deepEqual(P.due(w, noon(d + 1)), ['学校']);
});
test('damaged saved words are dropped', () => {
  for (const bad of [null, 5, [], { 学校: null }, { 学校: { p: ['x'], n: 1, due: '2026-01-01' } }, { ab: { p: ['a', 'b'], due: '2026-01-01' } }, { 学校: { p: ['x', 'x'], due: 7 } }]) eq.deepEqual(P.cleanWords(bad), {});
  eq.deepEqual(P.cleanWords({ 学校: { p: ['x', 'x'], n: 99, due: '2026-01-01' } }), { 学校: { p: ['x', 'x'], n: 5, due: '2026-01-01' } });
});
