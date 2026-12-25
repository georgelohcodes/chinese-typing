// Takes the pictures in video/pictures. Usage: npx playwright install chromium (once), then node video/pictures.js
// The progress in them is made up for the pictures. The microphone is a pretend one.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
global.window = {}; require('../passages.js'); const { PASSAGES } = window, Progress = require('../progress.js'), root = path.join(__dirname, '..'), out = path.join(__dirname, 'pictures'), DAY = 864e5, now = Date.now(), HAN = /\p{Script=Han}/u;
let game = {}, best = {}; const right = [84, 86, 85, 89, 88, 91, 90, 93, 95, 94, 96, 98], speed = [22, 24, 23, 27, 29, 28, 32, 34, 33, 37, 39, 42];
for (let d = 11; d >= 0; d--) for (const [ex, k] of [[0, 11 - d], [1, 11 - d]]) { const p = PASSAGES[k < 9 ? k : k + 1], total = [...p.s].filter(c => HAN.test(c)).length; best[p.id] = speed[k]; game = Progress.add(game, { kind: 'page', id: p.id, ex, total, slips: Math.round(total * (100 / Math.min(100, right[k] + ex) - 1)), run: 40 + k * 3, fixed: k % 3, cpm: ex ? 0 : speed[k] }, now - d * DAY).state; }
const words = Object.fromEntries([['学校', ['xué', 'xiào']], ['朋友', ['péng', 'you']], ['水果', ['shuǐ', 'guǒ']], ['天气', ['tiān', 'qì']]].map(([z, p]) => [z, { p, n: 1, due: '2026-01-01' }]));
const T = PASSAGES.find(p => p.id == '2-3'), done = (n, ms) => { let pos = 0, k = 0; while (k < n || !HAN.test([...T.s][pos])) if (HAN.test([...T.s][pos++])) k++; return { id: T.id, ex: 'copy', round: 0, n: [...T.s].length, pos, misses: {}, hints: {}, ms }; };
const saved = o => JSON.stringify({ id: '2-3', game, best, words, ...o }), types = { js: 'text/javascript', css: 'text/css', html: 'text/html' };
const server = http.createServer((q, r) => fs.readFile(path.join(root, decodeURIComponent(q.url.split(/[?#]/)[0])), (e, b) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': (types[q.url.split(/[?#]/)[0].split('.').pop()] || 'application/octet-stream') + '; charset=utf-8' }).end(b)));
(async () => {
  await new Promise(r => server.listen(0, r)); const b = await chromium.launch(), home = `http://localhost:${server.address().port}/index.html`;
  const sizes = { phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, laptop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 } };
  async function shot(size, name, state, f) {
    const c = await b.newContext(sizes[size]), p = await c.newPage(), s = await c.newCDPSession(p);
    await p.addInitScript(work => { try { if (!sessionStorage.length && work) sessionStorage.setItem('at', 'work'); } catch {} }, !!state);      // 1-start shows the very first visit, the others open on practice
    await p.addInitScript(o => {
      if (o && !localStorage.getItem('hanzi-typing-v1')) localStorage.setItem('hanzi-typing-v1', o); let m;
      window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { m = this; } abort() {} }; window.say = t => { const r = [{ transcript: t }]; r.isFinal = true; m.onresult({ resultIndex: 0, results: [r] }); };
    }, state);
    await p.goto(home); await p.waitForFunction(() => window.Games && window.Lesson && document.querySelector('#sheet .now')); await p.evaluate(() => document.fonts.ready);
    const han = await p.$$eval('#sheet .c b', e => e.map(x => x.textContent).filter(x => /\p{Script=Han}/u.test(x)));
    await f({ p, han, type: async z => { if (size == 'laptop') await p.focus('#box'); else await p.tap('#box'); for (const x of z) { await s.send('Input.insertText', { text: x }); await p.waitForTimeout(15); } } });
    await p.waitForTimeout(2600); await p.screenshot({ path: path.join(out, `${size}-${name}.png`) }); await c.close();
  }
  const out1 = async p => { if (await p.isVisible('#back')) await p.click('#back'); }, me = async p => { await out1(p); await p.click('#status'); }, to = (p, sel, up = 24) => p.evaluate(([s, up]) => { const e = document.querySelector(s); scrollTo(0, e.getBoundingClientRect().top + scrollY - up); }, [sel, up]), jobs = [];
  for (const size of ['phone', 'laptop']) jobs.push(
    () => shot(size, '1-start', '', async () => {}),
    () => shot(size, '11-home', saved(), async ({ p }) => out1(p)),
    () => shot(size, '12-choose', saved(), async ({ p }) => { await out1(p); await p.click('#go'); }),
    () => shot(size, '2-type', saved({ run: done(12, 17000) }), ({ han, type }) => type(han.slice(12, 24))),
    () => shot(size, '3-speak', saved(), async ({ p, han }) => { await p.click('#back'); await p.click('#go'); await p.click('[data-mode=speak]'); await p.evaluate(t => say(t), han.slice(0, 16).join('')); }),
    () => shot(size, '4-finished', saved({ run: done(50, 71000) }), async ({ p, han, type }) => { await type(han.slice(50, -1)); await p.waitForTimeout(9000); await type(han.slice(-1)); }),
    () => shot(size, '5-progress', saved(), ({ p }) => me(p)),
    () => shot(size, '6-improve', saved(), async ({ p }) => { await me(p); await to(p, '#charts', 80); }),
    () => shot(size, '7-map', saved(), async ({ p }) => { await me(p); await to(p, '#map', 110); }),
    () => shot(size, '8-seals', saved(), async ({ p }) => { await me(p); await to(p, '#sealsh'); }),
    () => shot(size, '9-games', saved(), async ({ p }) => { await out1(p); await p.click('[data-area=games]'); }),
    () => shot(size, '10-photo', saved(), async ({ p }) => { await out1(p); await p.click('[data-area=mine]'); }));
  await Promise.all([0, 1, 2].map(async () => { for (let j; j = jobs.shift();) await j(); }));
  await b.close(); server.close();
})();
