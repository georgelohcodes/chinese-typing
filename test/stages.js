// Students at different points: what does each of them see on opening the app? Their past is played day by day through the
// real rules (progress.js). node test/stages.js checks the first screen; --shots=<folder> also saves a picture of each.
const { chromium } = require('playwright'), eq = require('assert').strict, fs = require('fs'), path = require('path'), Progress = require('../progress.js');
const PASSAGES = new Function('window', fs.readFileSync(path.join(__dirname, '../passages.js'), 'utf8') + ';return window.PASSAGES')({}), HAN = /\p{Script=Han}/u, DAY = 864e5;
const home = (process.argv.find(a => a.startsWith('--page=')) || '--page=file://' + path.join(__dirname, '../index.html')).slice(7), shots = (process.argv.find(a => a.startsWith('--shots=')) || '').slice(8);
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
// ago: the days with practice, counted back from today. a: share of characters right. cpm: speed on the first day. more: gain a day
function student({ level = 1, from = 1, ago = [], each = 2, a = .92, cpm = 20, more = .5, ex = d => d % 3, half = false, extra = {} }) {
  let game = {}, words = {}, best = {}, k = 0; const list = PASSAGES.filter(p => p.level >= level).slice(from - 1);
  for (const back of [...ago].sort((x, y) => y - x)) for (let i = 0; i < each; i++) {
    const t = Date.now() - back * DAY - (back ? 36e5 * (each - i) / each : 6e4 * (each - i)), e = ex(k), p = list[Math.floor(k / 3) % list.length], total = [...p.s].filter(c => HAN.test(c)).length, slips = Math.round(total * (1 - a) * (.4 + rnd() * 1.2));
    const w = {}; [...p.s].forEach((c, j) => { if (HAN.test(c)) { const x = w[p.w[j]] = w[p.w[j]] || { z: '', p: [] }; x.z += c; x.p.push(p.p[j]); } });
    game = Progress.add(game, { kind: 'page', id: p.id, ex: e, total, slips, run: Math.round(total * a / 2), cpm: Math.round(cpm + k * more) }, t).state; best[p.id] = Math.round(cpm + k * more);
    words = Progress.learn(words, Object.values(w).map(x => ({ ...x, ok: rnd() < a })), { fresh: Object.values(w).slice(0, 5).map(x => x.z), memory: e > 0 }, t); k++;
  }
  const at = list[Math.floor((k - 1) / 3) % list.length], st = { id: at ? at.id : '1-1', ex: ['copy', 'gaps', 'recall'][k ? ex(k - 1) : 0], game, words, best, ...extra };
  if (half) st.run = { id: st.id, ex: st.ex, round: 0, n: [...at.s].length, pos: 14, misses: {}, hints: {}, ms: 9000 };
  return k ? st : null;
}
const every = (n, skip = () => false, first = 0) => [...Array(n)].map((_, i) => i + first).filter(i => !skip(i));
const STUDENTS = {
  'new': { sees: /hardest line you can read/, who: 'Never opened it before', st: null },
  'first-day': { sees: /to today’s goal|Come back tomorrow/, who: 'Beginner, ten minutes in, one exercise done', st: student({ ago: [0], each: 1, a: .85 }) },
  'next-day': { sees: /makes it 2 days in a row/, who: 'Beginner, back on day 2, nothing done today', st: student({ ago: [1], each: 2, a: .85 }) },
  'day-3-half': { sees: /makes it 3 days.*Continue/, who: 'Beginner, day 3, stopped in the middle', st: student({ ago: [1, 2], each: 2, a: .88, half: true }) },
  'two-weeks': { sees: /in a row.*Review 12 words/, who: 'HSK 2, two weeks, words due for review', st: student({ level: 2, ago: every(13, i => i == 5, 1), each: 2 }) },
  'goal-done': { sees: /Goal reached. 10 days/, who: 'HSK 3, goal reached today', st: student({ level: 3, ago: every(10), each: 4, a: .95 }) },
  'away-2-weeks': { sees: /Welcome back.*Warm up/, who: 'HSK 2, then two weeks away', st: student({ level: 2, ago: every(9, () => false, 14), each: 2 }) },
  'away-3-months': { sees: /Welcome back.*Warm up/, who: 'HSK 4, then three months away', st: student({ level: 4, ago: every(30, i => i % 6 == 4, 90), each: 2 }) },
  'strong': { not: /My family/, who: 'HSK 7 to 9, four months, almost every day', st: student({ level: 5, ago: every(120, i => i % 9 == 4, 1), each: 2, a: .97, cpm: 45, more: .15 }) },
  'all-done': { sees: /every star.*Add a page/, who: 'Every star in the app', st: { id: '7-3', game: { ...student({ level: 1, ago: every(200, i => i % 11 == 3, 1), each: 3, a: 1 }).game, stars: Object.fromEntries(PASSAGES.map(p => [p.id, [5, 5, 5]])) } } },
};
module.exports = { STUDENTS };
if (require.main === module) (async () => {
  const b = await chromium.launch(); let bad = 0; if (shots) fs.mkdirSync(shots, { recursive: true });
  await Promise.all(Object.entries(STUDENTS).map(async ([name, s]) => {
    const c = await b.newContext({ viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: shots ? 2 : 1 }), p = await c.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.addInitScript(o => { window.SpeechRecognition = window.webkitSpeechRecognition = class { start() {} abort() {} }; if (o && !localStorage['hanzi-typing-v1']) localStorage.setItem('hanzi-typing-v1', o); }, s.st && JSON.stringify(s.st));
    try {
      await p.goto(home); await p.waitForFunction(() => window.Games && window.Lesson); await p.waitForTimeout(500);
      const see = await p.evaluate(() => [...document.querySelectorAll('#home > *, #welcome h2')].filter(e => e.offsetHeight && !['list', 'levels'].includes(e.id)).map(e => e.innerText.replace(/\s+/g, ' ')).join(' | ') + ' || ' + document.getElementById('status').innerText.replace(/\s+/g, ' '));
      if (shots) await p.screenshot({ path: path.join(shots, name + '.png') });
      if (s.sees) eq.match(see, s.sees); if (s.not) eq.doesNotMatch(see, s.not); eq.deepEqual(errors, []); console.log('ok   ' + name.padEnd(14) + see);
    } catch (e) { bad++; console.log('FAIL ' + name + ': ' + e.message.split('\n').slice(0, 8).join(' ')); }
    await c.close();
  }));
  await b.close(); process.exit(bad ? 1 : 0);
})();
