// Speak mode in Chromium, with a pretend microphone: the test says what the browser "heard". Usage: node test/speak.js [--shots=<folder>] [--page=<address>]
const { chromium } = require('./nav'), eq = require('node:assert/strict'), fs = require('fs'), http = require('http'), path = require('path');
global.window = {}; require('../passages.js'); const { PASSAGES } = window, root = path.join(__dirname, '..'), shots = (process.argv.find(a => a.startsWith('--shots=')) || '').slice(8);
const HAN = /\p{Script=Han}/u, types = { js: 'text/javascript', css: 'text/css', html: 'text/html' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split(/[?#]/)[0])); fs.readFile(f, (e, b) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': (types[f.split('.').pop()] || 'application/octet-stream') + '; charset=utf-8' }).end(b)); });
const mic = () => {
  window.mics = 0; let now = null, list = [];
  const Rec = class { start() { if (window.fail > 0) { window.fail--; throw Error('InvalidStateError'); } if (window.block) return setTimeout(() => { this.onerror({ error: window.block }); this.onend(); }); window.mics++; const up = () => { now = this; list = []; this.onstart && this.onstart(); this.onaudiostart && this.onaudiostart(); }; if (window.ask) window.allow = up; else setTimeout(up, 30); } abort() { if (now == this) { now = null; setTimeout(() => this.onend && this.onend()); } } };
  window.SpeechRecognition = window.webkitSpeechRecognition = Rec;
  window.say = (t, final = true) => { if (!now) throw Error('the microphone is off'); const i = list.length; const r = [].concat(t).map(transcript => ({ transcript })); r.isFinal = final; const all = [...list, r]; if (final) list = all; now.onresult({ resultIndex: i, results: all }); };
  window.now_ = t => { const r = [{ transcript: t }]; r.isFinal = false; now.onresult({ resultIndex: 0, results: [r] }); };
  window.quiet = () => { const r = now; now = null; r.onend(); }; window.open_ = () => !!now; window.error_ = error => { const r = now; now = null; r.onerror({ error }); r.onend(); }; window.voice = () => now.onspeechstart && now.onspeechstart();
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
  check('the network is away for a moment: the microphone comes back by itself', async ({ p, say, done, until }) => {
    await p.click('[data-mode=speak]'); await until(() => open_()); const [a, b] = sentences(A.s); await say(a); const n = await done(); await p.evaluate(() => error_('network')); await until(() => open_()); await say(b); eq.ok(await done() > n);
    await p.evaluate(() => { fail = 2; quiet(); }); await until(() => !open_()); await until(() => open_()); eq.equal((await p.innerText('#mic')).trim(), 'Listening');
  }, { phone: true }),
  check('the network stays away: it says so', async ({ p, until, msg }) => { await p.click('[data-mode=speak]'); await until(() => open_()); await p.evaluate(() => { block = 'network'; error_('network'); }); await msg('Speech needs the internet'); eq.equal(await p.getAttribute('#mic', 'aria-pressed'), 'false'); await p.evaluate(() => block = ''); await p.click('#mic'); await until(() => open_()); }),
  check('cut off in the middle: what was said until then counts', async ({ p, say, msg, until }) => {
    await p.click('[data-mode=speak]'); await until(() => open_()); const h = [...sentences(A.s)[0]].filter(c => HAN.test(c)); await say(h.slice(0, 2).join('') + h.slice(3).join(''), false); await p.evaluate(() => quiet()); await msg('I did not hear ' + h[2]); await until(() => open_());
  }),
  check('a dead microphone that says nothing is started again', async ({ p, say, done, until }) => {
    await p.click('[data-mode=speak]'); await until(() => open_()); await p.evaluate(() => { window.had = mics; voice(); }); await until(() => mics > had && open_()); await say(sentences(A.s)[0]); eq.ok(await done() > 3);
  }, { phone: true }),
  check('an iPhone begins its text again after a pause: the new words count', async ({ p, done, until }) => {
    await p.click('[data-mode=speak]'); await until(() => open_()); const [a, b] = sentences(A.s).map(s => [...s].filter(c => HAN.test(c)).join('')); await p.evaluate(t => now_(t), a); await p.waitForTimeout(1000); eq.equal(await done(), a.length);
    for (let i = 1; i <= Math.min(b.length, a.length - 1); i++) await p.evaluate(t => now_(t), b.slice(0, i)); await p.waitForTimeout(1000); eq.ok(await done() > a.length, 'nothing more was heard');
  }, { phone: true }),
  check('the screen stays on while the microphone runs, and #mic shows what it did', async ({ p, until }) => {
    await p.evaluate(() => { window.lamps = 0; Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { lamps++; return { addEventListener() {}, release: async () => { lamps--; } }; } } }); });
    await p.evaluate(() => { history.replaceState(null, '', '#mic'); dispatchEvent(new Event('hashchange')); }); await p.click('[data-mode=speak]'); await until(() => open_() && lamps == 1); await until(() => /start 1[\s\S]*on/.test(document.querySelector('#miclog pre')?.textContent)); await p.click('#mic'); await until(() => !open_() && lamps == 0);
  }, { phone: true }),
  check('read on while the microphone was away: no mistake, it says where to go on', async ({ p, say, done, msg, until }) => {
    await p.click('[data-mode=speak]'); await until(() => open_()); const s = sentences(A.s); await say(s[0]); const n = await done(); for (let i = 0; i < 3; i++) { await say(s[3]); await msg('I lost you'); } eq.equal(await done(), n); eq.equal(await p.textContent('#miss'), '0');
    await say(s[1]); eq.ok(await done() > n);
  }),
  check('another app and back: the microphone goes off, then on again', async ({ p, say, done, until }) => {
    const show = h => p.evaluate(h => { Object.defineProperty(document, 'hidden', { get: () => h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, h);
    await p.click('[data-mode=speak]'); await until(() => open_()); await show(true); await until(() => !open_()); await p.waitForTimeout(1500); eq.equal(await p.evaluate(() => open_()), false); await show(false); await until(() => open_()); await say(sentences(A.s)[0]); eq.ok(await done() > 3);
  }, { phone: true }),
  check('a cut, then home within the wait: the microphone stays off', async ({ p, until }) => { await p.click('[data-mode=speak]'); await until(() => open_()); await p.evaluate(() => { quiet(); document.querySelector('#back').click(); }); await p.waitForTimeout(700); eq.equal(await p.evaluate(() => open_()), false); eq.equal(await p.evaluate(() => Speech.on), false); }),
  check('a voice but never a word: it says so and stops', async ({ p, msg, until }) => {
    await p.clock.install(); await p.click('[data-mode=speak]'); await p.evaluate(() => setInterval(() => { try { voice(); } catch {} }, 3000)); await p.clock.runFor(1000); for (let i = 0; i < 30; i++) await p.clock.runFor(3000); await msg('gives me no words'); eq.equal(await p.evaluate(() => open_()), false);
  }),
  check('three minutes of silence: it stops, and one press goes on', async ({ p, msg, until }) => {
    await p.clock.install(); await p.click('[data-mode=speak]'); for (let i = 0; i < 100; i++) await p.clock.runFor(2000); await msg('I stopped listening'); await p.click('#mic'); await p.clock.runFor(1000); eq.equal(await p.evaluate(() => open_()), true);
  }),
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
