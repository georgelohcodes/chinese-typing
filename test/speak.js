// Speak mode in Chromium, with a pretend microphone: the test says what the browser "heard". Usage: node test/speak.js [--shots=<folder>] [--page=<address>]
const { chromium } = require('./nav'), eq = require('node:assert/strict'), fs = require('fs'), http = require('http'), path = require('path');
global.window = {}; require('../passages.js'); const { PASSAGES } = window, root = path.join(__dirname, '..'), shots = (process.argv.find(a => a.startsWith('--shots=')) || '').slice(8);
const HAN = /\p{Script=Han}/u, types = { js: 'text/javascript', css: 'text/css', html: 'text/html' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split(/[?#]/)[0])); fs.readFile(f, (e, b) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': (types[f.split('.').pop()] || 'application/octet-stream') + '; charset=utf-8' }).end(b)); });
const mic = () => {
  window.mics = 0; let now = null, list = [];
  const Rec = class { start() { if (window.block) return setTimeout(() => { this.onerror({ error: window.block }); this.onend(); }); window.mics++; const up = () => { now = this; list = []; this.onstart && this.onstart(); this.onaudiostart && this.onaudiostart(); }; if (window.ask) window.allow = up; else setTimeout(up, 30); } abort() { if (now == this) { now = null; setTimeout(() => this.onend && this.onend()); } } };
  window.SpeechRecognition = window.webkitSpeechRecognition = Rec;
  window.say = (t, final = true) => { if (!now) throw Error('the microphone is off'); const i = list.length; const r = [].concat(t).map(transcript => ({ transcript })); r.isFinal = final; const all = [...list, r]; if (final) list = all; now.onresult({ resultIndex: i, results: all }); };
  window.now_ = t => { const r = [{ transcript: t }]; r.isFinal = false; now.onresult({ resultIndex: 0, results: [r] }); };
  window.quiet = () => { const r = now; now = null; r.onend(); }; window.open_ = () => !!now;
};
const none = () => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; };
const sentences = s => s.match(/[^。！？\n]*[。！？\n]*/g).filter(x => HAN.test(x));
let bad = 0;
(async () => {
  await new Promise(r => server.listen(0, r)); const home = (process.argv.find(a => a.startsWith('--page=')) || `--page=http://localhost:${server.address().port}/index.html`).slice(7), b = await chromium.launch();
  async function check(name, f, { script = mic, phone = false } = {}) {
    const c = await b.newContext(phone ? { viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1200, height: 850 } }), p = await c.newPage(), errors = [];
    p.setDefaultTimeout(15000); p.on('pageerror', e => errors.push(e.message)); await p.addInitScript(script);
    const until = (fn, arg) => p.waitForFunction(fn, arg), msg = t => until(t => document.querySelector('#msg').textContent.includes(t), t);
    const open = async () => { await p.goto(home); await until(() => window.Games && window.Lesson && window.pinyinPro && document.querySelector('#sheet .now')); };
    const say = (t, final) => p.evaluate(([t, final]) => window.say(t, final), [t, final]), done = () => p.locator('#sheet .done').count(), state = () => p.evaluate(() => JSON.parse(localStorage.getItem('hanzi-typing-v1')));
    const ime = await c.newCDPSession(p), shot = n => shots && p.screenshot({ path: path.join(shots, n + '.png') });
    try { await open(); await f({ p, say, done, state, until, msg, open, shot, type: t => ime.send('Input.insertText', { text: t }) }); eq.deepEqual(errors, []); console.log('ok   ' + name); }
    catch (e) { bad++; console.log('FAIL ' + name + ': ' + String(e.stack || e).split("\n").slice(0, 16).join('\n     ')); }
    await c.close();
  }
  const A = PASSAGES[0], all = [...A.s].filter(c => HAN.test(c)).length;
  await Promise.all([check('a passage read aloud: stars, points, no speed', async ({ p, say, state, until, shot }) => {
    await p.click('[data-mode=speak]'); await until(() => open_()); eq.equal(await p.isVisible('#box'), false); await shot('speak-start');
    for (const [i, s] of sentences(A.s).entries()) { if (i == 1) { await say([...s].slice(0, 3).join(''), false); await shot('speak-half'); } if (i == 2) { await p.evaluate(() => quiet()); await until(() => open_()); } await say(['谢谢', s]); }
    await until(() => !document.querySelector('#end').hidden); eq.equal(await p.evaluate(() => open_()), false); await shot('speak-end');
    const st = await state(); eq.deepEqual(st.game.stars['1-1'], [5, 0, 0]); eq.equal(st.game.points, all + 50 + (all + 50 >= 100 ? 20 : 0)); eq.equal(st.best['1-1'], undefined); eq.equal(await p.isVisible('#cpm'), false, 'no empty number');
    eq.ok(Object.keys(st.words).length > 0); eq.equal(st.mode, 'speak');
    await p.click('#next'); await until(() => open_()); await p.click('#status'); eq.equal(await p.evaluate(() => open_()), false);
  }, { phone: true }),
  check('a word not heard: again, then help, then on. Later words stay read', async ({ p, say, done, msg, until, shot, state }) => {
    await p.click('[data-mode=speak]'); await until(() => open_()); const s = sentences(A.s)[0], han = [...s].filter(c => HAN.test(c)), word = await p.evaluate(() => { const c = PASSAGES[0], w = c.w[[...c.s].findIndex((x, i) => i > 1 && c.p[i])]; return [...c.s].filter((x, i) => c.w[i] == w).join(''); });
    const at = s.indexOf(word), rest = s.slice(at + word.length); eq.ok(at > 0 && [...rest].filter(c => HAN.test(c)).length > 2, s + word);
    await say(s.slice(0, at) + rest); await msg('I did not hear ' + word); eq.equal(await done(), [...s.slice(0, at)].filter(c => HAN.test(c)).length); eq.equal(await p.textContent('#miss'), '0');
    await say('谢谢'); await msg('Listen: ' + word); eq.equal(await p.textContent('#miss'), String([...word].length)); await shot('speak-help'); await until(() => open_());
    await say('嗯'); await msg('Listen: ' + word); await say('谢谢'); await msg('We go on'); eq.equal(await done(), han.length);
    await p.reload(); await until(() => document.querySelector('#sheet .done')); eq.equal(await done(), han.length); eq.equal((await state()).mode, 'speak');
  }),
  check('the iPhone way: one growing text, never final', async ({ p, done, msg, state, until }) => {
    await p.click('[data-mode=speak]'); await until(() => open_()); const grow = (t, more = '') => p.evaluate(t => { window.all = (window.all || '') + t; now_(all); }, t + more);
    const s = sentences(A.s), han = t => [...t].filter(c => HAN.test(c)), h = han(s[0]).join(''), began = Date.now();
    await grow(h.slice(0, 2)); await until(() => document.querySelectorAll('#sheet .done').length == 2); await grow(h.slice(3)); await msg('I did not hear ' + h[2]); eq.ok(Date.now() - began < 2500, 'the message came late'); eq.equal(await done(), 2);
    await grow(h[2]); await until(n => document.querySelectorAll('#sheet .done').length == n, h.length); eq.equal(await p.textContent('#miss'), '0'); await p.waitForTimeout(1000);
    for (const x of s.slice(1)) { await grow(han(x).slice(0, 2).join('')); await grow(han(x).slice(2).join('')); await p.waitForTimeout(900); }
    await until(() => !document.querySelector('#end').hidden); eq.deepEqual((await state()).game.stars['1-1'], [5, 0, 0]);
  }, { phone: true }),
  check('both: read a sentence, then type it', async ({ p, say, done, type, until, msg, shot, state }) => {
    await p.click('[data-mode=both]'); for (const [i, s] of sentences(A.s).entries()) {
      await until(() => open_()); await say(s); eq.equal(await p.evaluate(() => open_()), false); await msg('Now type that sentence'); if (i == 1) await shot('both');
      await p.focus('#box'); for (const c of s) if (HAN.test(c)) await type(c);
    }
    await until(() => !document.querySelector('#end').hidden); eq.deepEqual((await state()).game.stars['1-1'], [5, 0, 0]);
  }, { phone: true }),
  check('the button turns red only when the microphone runs', async ({ p, say, done, msg, until, shot }) => {
    await p.evaluate(() => window.ask = true); await p.click('[data-mode=speak]'); await msg('Allow the microphone'); eq.equal((await p.innerText('#mic')).trim(), 'Getting ready'); eq.equal(await p.getAttribute('#mic', 'aria-pressed'), 'false'); await shot('speak-wait');
    await msg('press the button again'); eq.equal(await p.evaluate(() => mics), 1); await p.click('#mic'); await until(() => mics == 2);
    await p.evaluate(() => allow()); await until(() => document.querySelector('#mic').getAttribute('aria-pressed') == 'true'); await msg('Read aloud from'); await say(sentences(A.s)[0]); eq.ok(await done() > 3);
  }, { phone: true }),
  check('a voice that never answers does not keep the microphone off', async ({ p, say, msg, until }) => {
    await p.evaluate(() => { const v = { localService: true, lang: 'zh-CN' }; speechSynthesis.getVoices = () => [v]; speechSynthesis.speak = () => window.spoke = 1; window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } }; });
    await p.click('[data-mode=speak]'); await until(() => open_()); await say('谢谢'); await msg('I did not hear'); await say('谢谢'); await until(() => window.spoke && !open_()); const t = Date.now(); await until(() => open_()); eq.ok(Date.now() - t < 2500); await msg('Listen');
  }),
  check('a tap while the site still loads is answered', async ({ p, until }) => {
    await p.route('**/hsk.js', async r => { await new Promise(f => setTimeout(f, 1500)); r.continue(); }); await p.goto(p.url(), { waitUntil: 'commit' }); await until(() => document.querySelector('#sheet .now'));
    await p.click('[data-area=mine]'); eq.equal(await p.locator('.busy').count(), 1); await until(() => document.querySelector('#add').offsetHeight); eq.equal(await p.locator('.busy').count(), 0);
  }),
  check('microphone blocked, and back to typing', async ({ p, type, done, msg }) => {
    await p.evaluate(() => window.block = 'not-allowed'); await p.click('[data-mode=speak]'); await msg('microphone is blocked'); eq.equal(await p.getAttribute('#mic', 'aria-pressed'), 'false');
    await p.click('[data-mode=type]'); await p.focus('#box'); await type([...A.s].find(c => HAN.test(c))); eq.equal(await done(), 1);
  }),
  check('no speech in this browser: no buttons', async ({ p }) => { eq.equal(await p.isVisible('#mode'), false); }, { script: none }),
  check('words come back the next day', async ({ p, open, state, until }) => {
    await p.evaluate(() => { const k = 'hanzi-typing-v1', o = JSON.parse(localStorage.getItem(k)); o.words = { 学校: { p: ['xué', 'xiào'], n: 1, due: '2026-01-01' }, 朋友: { p: ['péng', 'you'], n: 0, due: '2099-01-01' } }; localStorage.setItem(k, JSON.stringify(o)); });
    await open(); eq.equal((await p.textContent('[data-area=book]')).trim(), 'Review 1'); await p.click('[data-area=book]'); eq.equal(await p.$$eval('#sheet .c b', e => e.map(x => x.textContent).join('')), '学校，学校。');
    await p.click('[data-mode=speak]'); await until(() => open_()); await p.evaluate(() => say('学校学校')); await until(() => !document.querySelector('#end').hidden);
    const w = (await state()).words; eq.equal(w['学校'].n, 2); eq.ok(w['学校'].due > '2026-06'); eq.equal((await p.textContent('[data-area=book]')).trim(), 'Review');
  })]);
  await b.close(); server.close(); process.exit(bad ? 1 : 0);
})();
