// The way into practice: home, the question "type, speak or both", then only the text. Phone and laptop.
const { chromium } = require('playwright'), eq = require('assert').strict, path = require('path');
const http = require('http'), fs = require('fs'), root = path.join(__dirname, '..'), TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', webmanifest: 'application/manifest+json' };
const server = http.createServer((q, r) => fs.readFile(path.join(root, decodeURIComponent(q.url.split('?')[0])), (e, d) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': TYPES[q.url.split('.').pop()] || 'application/octet-stream' }).end(d)));
let home = (process.argv.find(a => a.startsWith('--page=')) || '').slice(7);
const mic = () => { window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { window.on = (window.on || 0) + 1; setTimeout(() => this.onstart && this.onstart()); } abort() {} stop() {} }; };
const SIZES = { phone: { viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true }, laptop: { viewport: { width: 1280, height: 800 } } };
const buttons = p => p.evaluate(() => [...document.querySelectorAll('button,input,summary')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && r.top < innerHeight && r.bottom > 0; }).map(e => e.id || e.textContent.trim()));
const CHECKS = {
  'first visit: one question, then practice in two taps': async ({ p, on }) => {
    await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await on('welcome'); eq.equal(await p.locator('#lines button').count(), 5); eq.equal(await p.isVisible('header'), false);
    await p.click('#lines button:nth-child(4)'); await on('choose'); await p.click('[data-mode=type]'); await on('work'); eq.match(await p.evaluate(() => JSON.parse(localStorage['hanzi-typing-v1']).id), /^5-/);
    await p.click('#back'); await on('home'); eq.equal(await p.getAttribute('[data-area="5"]', 'aria-pressed'), 'true'); await p.reload(); await on('home');
  },
  'new to Chinese: types pinyin letters at once, on any keyboard': async ({ p, on }) => {
    await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await on('welcome'); await p.click('#lines button'); await p.click('[data-mode=type]'); await on('work');
    eq.match(await p.getAttribute('#box', 'placeholder'), /^Type: [a-z]+$/); await p.focus('#box'); await p.keyboard.type((await p.getAttribute('#box', 'placeholder')).slice(6)); eq.ok(await p.locator('#sheet .done').count());
  },
  'look around first': async ({ p, on }) => { await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await on('welcome'); await p.click('#look'); await on('home'); },
  'home: one main button, no practice yet': async ({ p, on }) => {
    await on('home'); eq.equal(await p.locator('#go .cta').textContent(), 'Start'); eq.equal(await p.locator('#list [data-id]').count(), 10); eq.equal(await p.locator('#areas button').count(), 5);
  },
  'start, choose, practise: few buttons, the text at the top': async ({ p, on }) => {
    await p.click('#go'); await on('choose'); eq.deepEqual((await buttons(p)).length, 4); eq.equal(await p.isVisible('header'), false);
    await p.click('[data-mode=type]'); await on('work'); eq.deepEqual((await buttons(p)).filter(x => !/English/.test(x)), ['back', 'options', 'box', 'hint']);
    eq.ok(await p.evaluate(() => document.querySelector('#sheet').getBoundingClientRect().top) < 90); eq.equal(await p.isVisible('header'), false); eq.equal(await p.evaluate(() => document.activeElement.id), 'box');
  },
  'speak: the tap on the choice starts the microphone': async ({ p, on }) => {
    await p.click('#go'); eq.equal(await p.evaluate(() => window.on), undefined); await p.click('[data-mode=speak]'); await on('work'); await p.waitForFunction(() => window.on == 1); eq.equal(await p.isVisible('#box'), false);
    await p.reload(); await on('work'); eq.equal(await p.evaluate(() => window.on), undefined);
    await p.click('#back'); await on('home'); await p.click('#go'); await on('choose'); eq.equal(await p.getAttribute('[data-mode=speak]', 'aria-pressed'), 'true');
  },
  'only choices that work: speak has no gaps, no keyboard, no reading aloud': async ({ p, on }) => {
    const shown = async () => { await p.click('#options'); return p.locator('#opts button:visible').evaluateAll(l => l.map(b => b.dataset.ex || b.id).filter(Boolean)); };
    await p.click('#go'); await p.click('[data-mode=speak]'); await on('work'); const speak = await shown(); for (const x of ['copy', 'gaps', 'recall', 'hanzi', 'letters', 'aloud', 'how']) eq.ok(!speak.includes(x), 'speak shows ' + x); eq.ok(speak.includes('pinyin'));
    await p.click('#back'); await on('home'); await p.click('#go'); await p.click('[data-mode=both]'); await on('work'); const both = await shown(); eq.ok(!both.includes('gaps')); eq.ok(both.includes('letters'));
    await p.click('#back'); await on('home'); await p.click('#go'); await p.click('[data-mode=type]'); await on('work'); eq.ok((await shown()).includes('gaps')); await p.click('[data-ex=gaps]'); await p.click('#back'); await on('home'); await p.click('#list button'); await on('choose'); eq.equal(await p.textContent('[data-mode=type] span'), 'Type what you read', 'not copied yet: that comes first'); await p.click('[data-mode=type]');
    await on('work'); await p.click('#options'); await p.click('#letters'); eq.equal(await p.locator('[data-ex=gaps]:visible').count(), 0); await p.click('#back'); await on('home');
    await p.click('[data-area=games]'); await on('play'); eq.equal(await p.locator('#gfrom button').count(), 7); eq.equal(await p.locator('#play button:disabled').count(), 0);
  },
  'both: read first, then type': async ({ p, on }) => { await p.click('#go'); await p.click('[data-mode=both]'); await on('work'); await p.waitForFunction(() => window.on == 1); eq.ok(await p.isVisible('#mic')); },
  'speak after "Fill the gaps": the whole text is there to read': async ({ p, on }) => {
    await p.click('#go'); await p.click('[data-mode=type]'); await p.click('#options'); await p.click('[data-ex=gaps]'); await p.waitForSelector('#sheet .hole'); eq.equal(await p.isVisible('#opts'), false);
    await p.click('#back'); await on('home'); await p.click('#go'); await p.click('[data-mode=speak]'); await on('work'); eq.equal(await p.locator('#sheet .hole').count(), 0);
  },
  'a level shows its list, a passage of it opens': async ({ p, on }) => {
    await p.click('[data-area="3"]'); await on('home'); eq.ok(/^3-/.test(await p.getAttribute('#list button', 'data-id'))); await p.click('[data-id="3-4"]'); await on('choose'); await p.click('[data-mode=type]'); await on('work');
    await p.click('#back'); await on('home'); eq.equal(await p.getAttribute('[data-area="3"]', 'aria-pressed'), 'true');
  },
  'back: from the choice, from practice, and with the Back of the browser': async ({ p, on }) => {
    await p.click('#go'); await p.click('#unchoose'); await on('home'); await p.click('#go'); await p.goBack(); await on('home');
    await p.click('#go'); await p.click('[data-mode=type]'); await p.goBack(); await on('home'); await p.goForward(); await on('work');
  },
  'a weak text comes again before the next level, a good level opens the next one': async ({ p, on }) => {
    const set = good => p.evaluate(good => { let g = Progress.clean(null); for (let n = 1; n <= 10; n++) g = Progress.add(g, { kind: 'page', id: '1-' + n, ex: 0, total: 40, slips: n == 4 && !good ? 1 : 0, cpm: 30 }, Date.now() - 864e5 + n * 1000).state; localStorage['hanzi-typing-v1'] = JSON.stringify({ met: true, letters: true, pinyin: true, mode: 'type', id: '1-10', ex: 'copy', game: g }); }, good);
    const home = async () => { await p.reload(); await p.waitForFunction(() => window.Games && window.Lesson); if (await p.isVisible('#back')) await p.click('#back'); await on('home'); return p.textContent('#go'); };
    const name = id => p.evaluate(id => PASSAGES.find(p => p.id == id).title, id);
    await set(false); let t = await home(); eq.ok(t.includes(await name('1-4')) && /Once more/.test(t), t); t = await home(); eq.ok(t.includes(await name('1-4')), 'opened, not done: still next, ' + t); await set(true); t = await home(); eq.ok(t.includes(await name('2-1')) && !/Once more/.test(t), t);
  },
  'every text and every exercise keeps its own place': async ({ p, on }) => {
    const pos = () => p.evaluate(() => [...document.querySelectorAll('#sheet .c')].findIndex(c => c.classList.contains('now')));
    const to = async id => { if (await p.isVisible('#back')) await p.click('#back'); await on('home'); await p.click(`[data-id="${id}"]`); await p.click('[data-mode=type]'); await on('work'); await p.focus('#box'); };
    const type = async n => { for (let i = 0; i < n; i++) { await p.keyboard.insertText(await p.evaluate(() => document.querySelector('#sheet .now b').textContent)); await p.waitForTimeout(60); } return pos(); };
    const ex = async e => { await p.click('#options'); await p.click(`[data-ex=${e}]`); await p.focus('#box'); };
    await to('1-3'); const a = await type(3); eq.ok(a > 2); await ex('recall'); const b = await type(6); eq.ok(b > a);
    await to('1-4'); eq.equal(await p.locator('#sheet .hole').count(), 0); const c = await type(2);
    await to('1-3'); eq.equal(await pos(), b, 'the newest exercise of this text goes on'); eq.ok(await p.locator('#sheet .hole').count() > 0); await ex('copy'); eq.equal(await pos(), a, 'the other one too');
    await p.reload(); await p.waitForFunction(() => window.Games && window.Lesson); await to('1-4'); eq.equal(await pos(), c, 'after a reload');
    await p.click('#options'); await p.click('#again'); eq.equal(await pos(), 0); await to('1-3'); eq.ok(await pos() > 0, 'a restart touches only its own text');
  },
  'a new text starts with the whole text, whatever exercise came before': async ({ p, on }) => {
    const to = async id => { if (await p.isVisible('#back')) await p.click('#back'); await on('home'); await p.click(`[data-id="${id}"]`); }, holes = () => p.locator('#sheet .hole').count();
    await to('1-3'); await p.click('[data-mode=type]'); await on('work'); await p.click('#options'); await p.click('[data-ex=recall]'); await p.waitForSelector('#sheet .hole');
    await to('1-4'); eq.equal(await p.textContent('#mode b'), 'Type'); eq.equal(await p.isVisible('#easy'), false); await p.click('[data-mode=type]'); await on('work'); eq.equal(await holes(), 0);
    await p.evaluate(() => { const o = JSON.parse(localStorage['hanzi-typing-v1']); o.runs = []; o.game = { ...o.game, stars: { '1-5': [5, 5, 0] } }; localStorage['hanzi-typing-v1'] = JSON.stringify(o); }); await p.reload(); await p.waitForFunction(() => window.Games && window.Lesson);
    await to('1-5'); eq.equal(await p.textContent('#mode b'), 'Type from pinyin'); await p.click('#easy'); await on('work'); eq.equal(await holes(), 0);
    await to('1-5'); await p.click('[data-mode=type]'); await on('work'); eq.ok(await holes() > 0);
  },
  'missed words: a button above them shows the pinyin, and remembers': async ({ p, on }) => {
    const put = more => p.evaluate(more => { const d = '2026-01-01', words = Object.fromEntries([['学校', 'xué xiào'], ['朋友', 'péng you']].map(([z, y]) => [z, { p: y.split(' '), n: 0, due: d }])); localStorage['hanzi-typing-v1'] = JSON.stringify({ ...JSON.parse(localStorage['hanzi-typing-v1'] || '{}'), met: true, words, ...more }); }, more);
    const open = async m => { await p.reload(); await p.waitForFunction(() => window.Games && window.Lesson); if (await p.isVisible('#back')) await p.click('#back'); await p.click('[data-area=book]'); await p.waitForTimeout(150); if (await p.isVisible('#choose')) await p.click(`[data-mode=${m}]`); await on('work'); };
    const py = () => p.evaluate(() => getComputedStyle(document.querySelector('#sheet .c i')).visibility == 'visible');
    await put({ mode: 'speak' }); await open('speak'); eq.equal(await py(), false); eq.equal(await p.textContent('#peek'), 'Show pinyin'); await p.click('#peek'); eq.equal(await py(), true); eq.equal(await p.textContent('#peek'), 'Hide pinyin');
    await put({}); await open('speak'); eq.equal(await py(), true, 'remembered'); eq.equal(await p.evaluate(() => JSON.parse(localStorage['hanzi-typing-v1']).pinyin), false, 'other texts stay as they were');
    await put({ mode: 'type' }); await open('type'); eq.equal(await py(), true); eq.equal(await p.isVisible('#peek'), false, 'pinyin is the question here'); eq.match(await p.textContent('#sense'), /school/); await p.focus('#box'); await p.keyboard.insertText('学校'); await p.waitForFunction(() => /friend/.test(document.querySelector('#sense').textContent));
    await p.click('#back'); await on('home'); await p.click('[data-id="1-2"]'); if (await p.isVisible('#choose')) await p.click('[data-mode=type]'); await on('work'); eq.equal(await p.isVisible('#peek'), false); eq.equal(await p.isVisible('#sense'), false); eq.equal(await py(), false);
  },
  'half done: a reload goes on, home says Continue': async ({ p, on }) => {
    await p.click('#go'); await p.click('[data-mode=type]'); await p.focus('#box'); await p.keyboard.insertText(await p.textContent('#sheet .now b')); await p.waitForTimeout(80); const n = await p.locator('#sheet .done').count(); eq.ok(n);
    await p.reload(); await on('work'); eq.equal(await p.locator('#sheet .done').count(), n); await p.click('#back'); await on('home'); eq.equal(await p.locator('#go .cta').textContent(), 'Continue');
  },
  'every place opens and comes back': async ({ p, on }) => { for (const [a, v] of [['mine', 'add'], ['book', 'empty'], ['games', 'play'], ['me', 'me'], ['learn', 'home']]) { await p.click(`[data-area=${a}]`); await on(v); eq.equal(await p.getAttribute(`[data-area=${a}]`, 'aria-pressed'), 'true'); } },
};
(async () => {
  if (!home) { await new Promise(r => server.listen(0, r)); home = `http://localhost:${server.address().port}/index.html`; }      // a file:// page can lose what it saved just before a reload
  const b = await chromium.launch(), jobs = []; let bad = 0;
  for (const size in SIZES) for (const name in CHECKS) jobs.push(async () => {
    const c = await b.newContext(SIZES[size]), p = await c.newPage(), errors = []; p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.message)); await p.addInitScript(mic); await p.addInitScript(() => { if (!localStorage.length && !window.name) { window.name = 'x'; localStorage.setItem('hanzi-typing-v1', '{"met":true}'); } });
    const on = v => p.waitForFunction(v => ['wait', 'welcome', 'home', 'choose', 'work', 'add', 'empty', 'play', 'me'].filter(x => !document.getElementById(x).hidden).join() == v, v).catch(() => { throw Error('not on the screen ' + v); });
    try { await p.goto(home); await p.waitForFunction(() => window.Games && window.Lesson); await CHECKS[name]({ p, on }); eq.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); eq.deepEqual(errors, []); console.log('ok   ' + size + ': ' + name); }
    catch (e) { bad++; console.log('FAIL ' + size + ': ' + name + ': ' + String(e.stack).split('\n').slice(0, 5).join('\n     ')); }
    await c.close();
  });
  await Promise.all([0, 1, 2, 3].map(async () => { for (let j; j = jobs.shift();) await j(); }));
  await b.close(); console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})();
