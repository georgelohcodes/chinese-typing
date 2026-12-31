// Plays all three games in Chromium: phones with touch, a computer, a Chinese keyboard, letters, an iPhone's visible height.
// Usage: node test/games.js [screenshot dir]. SITE=dir tests another copy of the site, ONLY=text runs some tests.
const { chromium } = require('./nav'), eq = require('node:assert/strict'), path = require('path');
const site = process.env.SITE || path.join(__dirname, '..'), shots = process.argv[2];
const PHONE = { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
const SMALL = { ...PHONE, viewport: { width: 320, height: 568 } }, PC = { viewport: { width: 1280, height: 800 } };
const W = (z, p, en = 'test') => ({ z, k: z, p: p.split(' '), en });
const THREE = [W('学生', 'xué shēng', 'student'), W('老师', 'lǎo shī', 'teacher'), W('苹果', 'píng guǒ', 'apple')];
const LETTERS = { 学生: 'xuesheng', 老师: 'laoshi', 苹果: 'pingguo' };
const plain = p => p.normalize('NFD').replace(/u([\u0300-\u036f]*)\u0308/g, 'v$1').replace(/[\u0300-\u036f]/g, '');

(async () => {
  const b = await chromium.launch(), errors = [];
  let failed = 0;
  const run = async (name, opt, f, { real = false, eye = null } = {}) => {
    const c = await b.newContext(opt), p = await c.newPage(), cdp = await c.newCDPSession(p);
    p.setDefaultTimeout(5000);
    p.on('pageerror', e => errors.push(name + ': ' + e.message));
    if (!real) await p.clock.install();
    // An iPhone: only visualViewport knows about the keyboard
    if (eye) await p.addInitScript(e => {
      const v = Object.assign(new EventTarget(), { scale: 1, offsetTop: 0, offsetLeft: 0, ...e });
      Object.defineProperty(window, 'visualViewport', { value: v, writable: true });
      window.keyboard = x => { Object.assign(v, x); v.dispatchEvent(new Event('resize')); };
    }, eye);
    await p.goto('file://' + site + '/index.html'); await p.waitForFunction(() => window.Games && window.HSK);
    if (!real) await p.clock.pauseAt(Date.now() + 5000);               // time moves only in h.wait
    await p.evaluate(() => { for (const e of document.body.children) e.hidden = true; window.root = document.createElement('div'); document.body.append(root); document.body.className = 'playing'; });
    const h = {
      cdp,
      start: (game, more = {}) => p.evaluate(([game, more]) => {
        window.ended = null; window.sounds = [];
        window.g = Games.start(game, { root, letters: false, play: n => sounds.push(n), onEnd: r => { window.ended = r; }, ...more, words: more.words || Games.words({ level: more.level || 1 }) });
      }, [game, more]),
      wait: ms => real ? p.waitForTimeout(ms) : p.clock.runFor(ms),
      open: async () => { await h.wait(1000); if (await p.locator('.g-cover').isVisible()) await p.locator('.g-cover').tap(); await h.wait(50); },   // the tap that opens a phone's keyboard
      falling: () => p.$$eval('.g-word:not(.g-hit):not(.g-lost):not(.g-drop)', e => e.map(x => [...x.querySelectorAll('.g-face b')].map(y => y.textContent).join(''))),
      type: async text => { await cdp.send('Input.insertText', { text }); await h.wait(20); },
      compose: async (...steps) => { for (const t of steps) await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length }); },
      right: async () => +(await p.textContent('.g-count b')), box: () => p.inputValue('.g-field'), ended: () => p.evaluate(() => ended),
      lives: () => p.$$eval('.g-lives i:not(.g-gone)', e => e.length),
      rest: () => p.locator('.g-rest').isVisible(),
      until: async n => { for (let i = 0; i < 60; i++) { if (await h.rest()) await h.type('1'); const f = await h.falling(); if (f.length >= n) return f; await h.wait(200); } throw Error('never ' + n + ' words'); },
      hide: () => p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }),
      snap: async n => shots && p.screenshot({ path: shots + '/' + n + '.png' })
    };
    try { await f(p, h); console.log('ok   ' + name); }
    catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n').slice(0, 6).join('\n     ')); }
    await c.close();
  };
  // Is each part inside the visible page, and high enough to use?
  const inside = (p, parts, top, height) => p.evaluate(([parts, top, height]) => parts.filter(q => {
    const r = document.querySelector(q).getBoundingClientRect();
    return !(r.top >= top - 1 && r.bottom <= top + height + 1 && r.left >= -1 && r.right <= innerWidth + 1 && r.height >= 40);
  }), [parts, top, height]);
  const RAIN = ['.g-top', '.g-mid', '.g-field'], PICK = ['.g-top', '.g-mid', '.g-bar', '.g-text'];

  const tests = [];
  for (const [size, opt] of [['390x760', PHONE], ['320x568', SMALL], ['1280x800', PC]]) {
    tests.push(['rain, Chinese keyboard, ' + size, opt, async (p, h) => {
      await h.start('rain'); await h.open();
      const [w] = await h.until(1);
      await h.compose('n', 'ni', w); await h.wait(60);                 // the word itself, still in composition
      eq.equal(await h.right(), 0, 'judged while composing');
      await h.type(w); eq.equal(await h.right(), 1); eq.equal(await h.box(), '');
      await h.type('龘'); eq.equal(await h.box(), '', 'text that matches nothing is cleared'); eq.equal(await h.right(), 1); eq.equal(await h.lives(), 3);
      for (let i = 0; i < 6; i++) await h.type((await h.until(1))[0]);
      const n = await h.right(), two = await h.until(2);
      await h.type(two.join('')); eq.equal(await h.right(), n + two.length, 'several at once');
      await h.snap('rain-' + size);
      eq.deepEqual(await inside(p, RAIN, 0, opt.viewport.height), []);
      eq.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
    }]);
    tests.push(['same sound, ' + size, opt, async (p, h) => {
      await h.start('pick', { level: 2 }); await h.wait(50); await h.snap('pick-' + size);
      eq.deepEqual(await inside(p, PICK, 0, opt.viewport.height), []);
      const last = opt == SMALL ? 4 : 19;
      for (let i = 0; i <= last; i++) {
        const keys = await p.$$eval('.g-choice:not([hidden])', e => e.map(k => [k.lastChild.textContent, k.offsetHeight, k.offsetWidth]));
        eq.ok(keys.length >= 2 && keys.length <= 4, 'choices'); eq.equal(new Set(keys.map(k => k[0])).size, keys.length, 'different');
        eq.ok(keys.every(k => k[1] >= 44 && k[2] >= 44), 'big enough to tap');
        if (opt == PC) await p.keyboard.press('1'); else await p.locator('.g-choice').first().tap();
        const ok = await p.evaluate(() => sounds.filter(x => x != 'end').at(-1) == 'right');
        eq.equal(await p.$$eval('.g-yes', e => e.length), 1);
        if (i == last) break;
        if (!ok) { await h.wait(1300); eq.equal(await p.$$eval('.g-yes', e => e.length), 1, 'the right one stays 1.5 seconds'); }
        await h.wait(ok ? 750 : 300); eq.equal(await p.$$eval('.g-yes', e => e.length), 0);
      }
      if (opt == SMALL) return;
      await h.wait(2000); const r = await h.ended();
      eq.equal(r.right + r.wrong, 20); eq.equal(r.results.length, 20); eq.equal(r.results.filter(x => x.ok).length, r.right); eq.ok(r.run <= r.right); eq.equal(await p.$$eval('.g-box', e => e.length), 0);
    }]);
  }
  tests.push(
    ['one character at a time', PC, async (p, h) => {
      await h.start('rain', { words: THREE }); const [w] = await h.until(1);
      await h.type(w[0]); eq.equal(await h.box(), ''); eq.equal(await p.$eval('.g-got', e => e.textContent), w[0]); eq.equal(await h.right(), 0); await h.wait(1500); await h.type(w[1]); eq.equal(await h.right(), 1); eq.equal(await h.box(), '');
    }],
    ['letters: typed, a wrong letter is dropped, v and u for ü', PC, async (p, h) => {
      await h.start('rain', { letters: true, words: [W('女儿', 'nǚ ér'), W('绿', 'lǜ'), W('旅行', 'lǚ xíng')] });
      const how = { 女儿: 'nuer', 绿: 'lv', 旅行: 'luxing' };
      for (let i = 1; i < 7; i++) {
        const [w] = await h.until(1);
        if (w == '旅行') { await p.keyboard.type('luq'); eq.equal(await h.box(), 'lu'); eq.match(await p.textContent('.g-now > i'), /^lu$|^lǚxíng$/, 'the letters, or in the sun the pinyin'); await p.keyboard.type('xing'); } else await p.keyboard.type(how[w]);
        eq.equal(await h.right(), i, w); eq.equal(await h.box(), ''); how.绿 = 'lu'; how.女儿 = 'nver';
      }
      eq.equal(await h.lives(), 3);
    }],
    ['letters: one long composition, as on Android', PHONE, async (p, h) => {
      const how = { 学生: 'xuesheng', 很: 'hen' };
      await h.start('rain', { letters: true, words: [W('学生', 'xué shēng'), W('很', 'hěn')] }); await h.open();
      const steps = w => [...w].map((c, i) => w.slice(0, i + 1));
      let old = '';
      for (let i = 1; i < 6; i++) {
        const [w] = await h.until(1);
        // From the second word on the keyboard brings the old letters back. They hold h, e, n and must not clear 很.
        await h.compose(old + how[w][0]); eq.equal(await h.right(), i - 1, 'old letters counted again');
        await h.compose(...steps(how[w]).slice(1).map(t => old + t)); eq.equal(await h.right(), i, w + ' is cleared without a commit'); old += how[w];
      }
    }],
    ['letters: no two with the same letters, no two that touch', PC, async (p, h) => {
      const words = [...'是事市试十时石使'].map((z, i) => W(z, i < 4 ? 'shì' : i < 7 ? 'shí' : 'shǐ')).concat([W('时间', 'shí jiān'), W('西', 'xī'), W('西安', 'xī ān'), W('先', 'xiān'), ...THREE, W('大学', 'dà xué'), W('大学生', 'dà xué shēng'), W('妈妈', 'mā ma'), W('猫', 'māo')]);
      const way = Object.fromEntries(words.map(w => [w.z, w.p.map(plain).join('')]));
      await h.start('rain', { letters: true, words });
      await p.evaluate(way => {
        window.bad = []; window.most = 0;
        (function look() {
          const d = [...document.querySelectorAll('.g-word:not(.g-hit):not(.g-lost)')].map(e => ({ z: [...e.querySelectorAll('.g-face b')].map(x => x.textContent).join(''), r: e.getBoundingClientRect() }));
          most = Math.max(most, d.length);
          for (const a of d) for (const b of d) if (a != b) {
            if (way[a.z].startsWith(way[b.z])) bad.push(a.z + ' ' + b.z);
            if (a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1) bad.push(a.z + ' touches ' + b.z);
          }
          requestAnimationFrame(look);
        })();
      }, way);
      for (let i = 0; i < 29; i++) { { const [z] = await h.until(1); await p.keyboard.type(way[z]); } await h.wait(i < 14 ? 300 : 3200); }
      eq.deepEqual(await p.evaluate(() => bad), []); eq.ok(await p.evaluate(() => most) >= 3, 'several at once');
    }],
    ['three lives, then the end', PHONE, async (p, h) => {
      await h.start('rain', { words: THREE }); await h.open();
      await h.type((await h.until(1))[0]);
      const lost = (await h.until(1))[0];
      for (let i = 0; i < 80 && await h.lives() == 3; i++) await h.wait(200);
      eq.equal(await h.lives(), 2); eq.ok((await p.textContent('.g-fell')).includes(THREE.find(x => x.z == lost).en), 'its meaning'); await h.wait(300); await h.snap('rain-lost');
      for (let i = 0; i < 400 && await h.lives(); i++) await h.wait(200);
      eq.equal(await h.lives(), 0); eq.equal(await h.ended(), null, 'the last word stays a moment'); await h.wait(2300);
      const r = await h.ended(); eq.equal(r.name, 'rain'); eq.equal(r.right, 1); eq.equal(r.wrong, 3); eq.equal(r.run, 1); eq.equal(r.results.find(x => x.z == lost).ok, false); eq.ok(r.ms > 35000 && r.ms < 75000, r.ms + ' ms');
      eq.deepEqual(await p.evaluate(() => sounds), ['right', 'wrong', 'wrong', 'wrong', 'end']);
    }],
    ['30 words clear a round, also with only 3 words', PC, async (p, h) => {
      await h.start('rain', { words: THREE });
      while (await h.right() < 30) { await h.type((await h.until(1))[0]); await h.wait(100); }
      await h.wait(400); await h.snap('rain-won'); await h.wait(1200);
      const r = await h.ended(); eq.equal(r.right, 30); eq.equal(r.run, 30); eq.equal(r.wrong, 0); eq.deepEqual(r.results.map(x => x.ok), [true, true, true]);
    }],
    ['three waves: a rest after 10 and 20 words, one of three helpers, the clock stands', PHONE, async (p, h) => {
      await h.start('rain'); await h.open(); const seen = [];
      for (const n of [10, 20]) {
        while (!await h.rest()) { const f = await h.falling(); if (f.length) await h.type(f[0]); eq.ok(await p.$$eval('.g-word em', e => e.every(x => { const c = x.parentNode.getBoundingClientRect().left + x.offsetLeft, w = x.offsetWidth / 2; return c - w >= 0 && c + w <= innerWidth; })), 'the label is not cut off'); await h.wait(100); }
        eq.equal(await h.right(), n); eq.deepEqual(await h.falling(), []); await h.wait(500);
        const names = await p.$$eval('.g-rest strong', e => e.map(x => x.textContent.slice(2))); eq.equal(new Set(names).size, 3); eq.ok(!names.includes('Heart'), 'no life is missing'); eq.ok(!names.some(x => seen.includes(x)), 'not one the student has');
        eq.deepEqual(await inside(p, RAIN.concat(['.g-rest button:nth-of-type(1)', '.g-rest button:nth-of-type(3)']), 0, 760), []); await h.snap('rain-rest-' + n);
        await h.type('9'); await h.type('好'); eq.equal(await h.box(), ''); await h.wait(60000); eq.ok(await h.rest(), 'it waits'); eq.equal(await h.lives(), 3);
        if (n == 10) { await p.locator('.g-rest button').nth(1).tap(); seen.push(names[1]); } else { await h.type('３'); seen.push(names[2]); }
        eq.ok(!await h.rest()); eq.ok(!await p.isVisible('.g-cover'), 'the keyboard stays'); eq.ok(await p.evaluate(() => document.activeElement.className == 'g-field'));
        eq.equal(await p.$$eval('.g-kit span:not(.g-sun)', e => e.length), seen.length); await h.wait(1000); eq.equal((await h.falling()).length > 0, true, 'the rain goes on');
      }
      while (await h.right() < 30) { const f = await h.falling(); if (f.length) await h.type(f[0]); await h.wait(100); }
      await h.wait(700); await p.locator('.g-box').tap(); const r = await h.ended(); eq.ok(r, 'a tap goes on at once'); eq.equal(r.right, 30); eq.ok(r.ms < 110000, 'the rest is not playing time: ' + r.ms);
    }],
    ['a wave ends with a word still open in the keyboard: 1, 2, 3 and the next words still work', PHONE, async (p, h) => {
      await h.start('rain'); await h.open(); while (await h.right() < 9) { const f = await h.falling(); if (f.length) await h.type(f[0]); await h.wait(100); }
      const [z] = await h.until(1); await h.cdp.send('Input.insertText', { text: z }); await h.compose('n', 'ni'); await h.wait(100); eq.ok(await h.rest());
      await h.compose(''); await h.type('1'); if (await h.rest()) await h.type('1'); eq.ok(!await h.rest(), 'the helper is taken'); const n = await h.right(); await h.type((await h.until(1))[0]); eq.equal(await h.right(), n + 1);
    }],
    ['each helper does what it says', PC, async (p, h) => {
      const to = async id => {                                       // play until the first rest, with this helper on offer
        for (let t = 0; t < 40; t++) {
          await h.start('rain'); if (id == 'Heart') for (let i = 0; i < 100 && await h.lives() > 2; i++) await h.wait(200);
          while (!await h.rest()) { const f = await h.falling(); if (f.length) await h.type(f[0]); await h.wait(100); }
          const n = await p.$$eval('.g-rest strong', (e, id) => e.findIndex(x => x.textContent.includes(id)), id);
          if (n > -1) { const had = await h.lives(); await h.type(String(n + 1)); await h.wait(50); return had; } await p.evaluate(() => g.stop());
        } throw Error('never offered: ' + id);
      }, done = () => p.evaluate(() => g.stop());
      eq.equal(await to('Heart'), 2); eq.equal(await h.lives(), 3); await done();
      await to('Lantern'); await h.until(1); await h.wait(100); eq.ok(await p.$eval('.g-word:not(.g-lost):not(.g-hit) > i', e => e.textContent.length), 'pinyin at once'); await done();
      const lives = (await to('Umbrella'), await h.lives()); for (let i = 0; i < 200 && !await p.isVisible('.g-fell'); i++) await h.wait(200);
      eq.equal(await h.lives(), lives); eq.match(await p.textContent('.g-fell'), /No life lost/); await done();
      await to('Thunder'); let row = await p.$eval('.g-row b', e => +e.textContent); while (row % 5 != 4) { await h.type((await h.until(1))[0]); row++; } const two = await h.until(2); await h.type(two[0]); eq.deepEqual(await h.falling(), []); eq.ok(await p.evaluate(() => sounds.includes('thunder'))); await done();
      await to('Wind'); const w = await h.until(2); await h.wait(2500); const top = z => p.evaluate(z => [...document.querySelectorAll('.g-word:not(.g-hit):not(.g-lost)')].find(e => e.querySelector('.g-face').textContent == z).getBoundingClientRect().top, z), a = await top(w[1]); await h.type(w[0]); eq.ok(await top(w[1]) < a - 20, 'blown up'); await done();
    }],
    ['a gold word: ten seconds of sun, no life lost when missed or in the sun; a word about to land warns', PC, async (p, h) => {
      const gold = async () => { for (let i = 0; i < 900; i++) { const z = await p.$$eval('.g-gold:not(.g-hit):not(.g-lost) .g-face', e => e[0]?.textContent); if (z) return z; const f = await h.falling(); if (f.length) await h.type(f[0]); await h.wait(100); } throw Error('no gold'); };
      await h.start('rain'); await gold(); await h.snap('rain-gold'); let low = false; const wrong = () => p.evaluate(() => sounds.filter(x => x == 'wrong').length);
      for (let i = 0; i < 100 && await p.$('.g-gold:not(.g-lost)'); i++) { const f = await h.falling(), z = await p.$$eval('.g-gold .g-face', e => e[0].textContent); for (const x of f) if (x != z) await h.type(x); await h.wait(100); }
      eq.equal(await h.lives(), 3); eq.equal(await wrong(), 0); await p.evaluate(() => g.stop());
      await h.start('rain'); await h.type(await gold()); await h.wait(100); eq.match(await p.textContent('.g-sun'), /Sun (9|10)/); await h.snap('rain-sun');
      const [z] = await h.until(1); eq.ok(await p.evaluate(z => { const w = [...document.querySelectorAll('.g-word:not(.g-hit):not(.g-lost)')].find(e => e.querySelector('.g-face').textContent == z), k = document.querySelector('.g-kit'), f = w.querySelector('.g-face'), r = f.getBoundingClientRect(); k.style.cssText = `position:fixed;pointer-events:auto;left:${r.left}px;top:${r.top}px;right:auto`; const c = r.top < 70 ? 80 : r.top + r.height / 2, top = document.elementFromPoint(r.left + r.width / 2, Math.min(c, r.bottom - 3)); k.style.cssText = ''; return f.contains(top); }, z), 'a word is never behind the badges');
      await h.wait(7500); eq.ok(await p.isVisible('.g-soon'), 'it warns before it ends: ' + await p.textContent('.g-top') + await p.innerHTML('.g-kit') + await h.rest() + await p.isVisible('.g-cover')); await h.wait(3000); eq.equal(await p.$('.g-sun'), null);
      for (let i = 0; i < 200 && await h.lives() == 3; i++) { if (await p.$('.g-low')) { if (!low) await h.snap('rain-low'); low = true; } await h.wait(100); }
      eq.ok(low); eq.ok(await h.lives() < 3);
    }],
    ['the last life: a gold word can bring one back, once', PC, async (p, h) => {
      await h.start('rain'); for (let i = 0; i < 400 && await h.lives() > 1; i++) await h.wait(200);
      let z; for (let i = 0; i < 60 && !z; i++) { z = await p.evaluate(() => { const e = [...document.querySelectorAll('.g-gold')].find(e => e.textContent.includes('+1 life')); return e && e.querySelector('.g-face').textContent; }); if (!z) await h.wait(100); }
      await h.type(z); eq.equal(await h.lives(), 2); for (let i = 0; i < 400 && await h.lives() > 1; i++) await h.wait(200);
      await h.wait(5000); eq.equal(await p.evaluate(() => [...document.querySelectorAll('.g-gold')].some(e => e.textContent.includes('+1 life'))), false);
      for (let i = 0; i < 400 && await h.lives(); i++) await h.wait(200); await h.wait(2300); const r = await h.ended(); eq.equal(r.right, 1); eq.equal(r.wrong, 4);
    }],
    ['after a lost round: how near it was, true numbers, Play again right below', PHONE, async (p, h) => {
      await p.reload(); await p.waitForFunction(() => window.Games && window.HSK); await h.wait(500); await p.evaluate(() => { const s = Games.start; Games.start = (n, o) => { window.over = o.onEnd; return s(n, o); }; });
      const lose = async right => { await p.evaluate(right => over({ name: 'rain', right, wrong: 3, run: 2, results: [], ms: 9000, goal: 30 }), right); await h.wait(1600); };
      await p.click('[data-area=games]'); await p.click('#gfrom button:nth-child(1)'); await p.locator('#glist .main').first().tap();
      await lose(24); eq.equal(await p.textContent('#gclose b'), '24 of 30. 6 more words to clear HSK 1'); eq.equal(await p.$('#gclose u'), null);
      await p.tap('#gagain'); await lose(20); eq.equal(await p.textContent('#gclose b'), '20 of 30. 5 more words to beat your best'); eq.equal(await p.$eval('#gclose u', e => e.style.left), '80%'); await h.snap('rain-close');
      eq.ok(await p.$eval('#gagain', e => e.getBoundingClientRect().bottom) < 760, 'seen without scrolling');
      await p.tap('#gagain'); await lose(30); eq.equal(await p.$eval('#gclose', e => e.children.length), 0);
    }],
    ['letters where a Chinese keyboard is expected: a tip', PC, async (p, h) => {
      await h.start('rain', { words: THREE }); const [w] = await h.until(1);
      await p.keyboard.type('xue'); eq.ok(await p.isVisible('.g-tip')); await p.click('.g-tip button'); await p.fill('.g-field', ''); await p.keyboard.type(LETTERS[w]); eq.equal(await h.right(), 1);
    }],
    ['pause: no keyboard, field left, tab hidden', PHONE, async (p, h) => {
      await h.start('rain'); await h.wait(1000); eq.ok(await p.isVisible('.g-cover'), 'no keyboard came: asks for a tap'); await h.snap('rain-pause');
      const at = () => p.$eval('.g-word', e => e.getBoundingClientRect().top), one = await at(); await h.wait(3000); eq.equal(await at(), one, 'stands still');
      await p.locator('.g-cover').tap(); await h.wait(2000); eq.ok(await at() > one); eq.ok(await p.evaluate(() => document.activeElement.className == 'g-field'));
      await p.evaluate(() => document.activeElement.blur()); eq.ok(await p.isVisible('.g-cover')); await p.locator('.g-cover').tap(); eq.ok(!await p.isVisible('.g-cover'));
      await h.hide(); eq.ok(await p.isVisible('.g-cover'));
    }],
    ['same sound: 60 seconds, not while an answer shows or the tab is hidden', PC, async (p, h) => {
      const left = async () => +(await p.textContent('.g-time b'));
      await h.start('pick'); await h.wait(10000); eq.ok(Math.abs(await left() - 50) <= 1);
      await h.hide(); await h.wait(20000); eq.ok(Math.abs(await left() - 50) <= 1);
      await p.keyboard.press('2'); eq.equal(await p.$$eval('.g-yes', e => e.length), 0, 'no answers while paused');
      await p.click('.g-cover'); await h.wait(51500); const r = await h.ended(); eq.equal(r.right + r.wrong, 0); eq.ok(r.ms >= 59000 && r.ms <= 61000);
    }],
    ['same sound: words without a sentence show their meaning, too few words are filled up', PHONE, async (p, h) => {
      const [stone] = await p.evaluate(() => Games.questions({ z: '石', k: '石', p: ['shí'], en: 'stone' }, false)); eq.equal(stone.text, null); eq.ok(stone.others.length > 1);
      eq.equal(await p.evaluate(() => Games.questions({ z: '学生', k: '学生', p: ['xué', 'shēng'], en: 'student' }, false).length), 0, 'nothing sounds the same');
      await h.start('pick', { words: THREE }); await h.wait(50); eq.match(await p.textContent('.g-count'), /0\/20/); await p.evaluate(() => g.stop());
      await h.start('pick', { words: [W('石', 'shí', 'stone'), W('湿', 'shī', 'wet'), W('室', 'shì', 'room')] }); await h.wait(50); eq.match(await p.textContent('.g-told'), /stone|wet|room/); await h.snap('pick-meaning');
    }],
    ['every question has exactly one right answer', PC, async p => {
      eq.deepEqual(await p.evaluate(() => {
        const bad = [], read = {}, key = p => p.map(Engine.plain).join(' '), pairs = [/[他她它]/, /[的地得]/, /[做作]/, /[进近]/, /[个各]/];
        const all = [1, 2, 3, 4, 5, 6, 7].flatMap(level => Games.words({ level })); for (const P of PASSAGES) { const c = [...P.s]; c.forEach((x, i) => { const ix = P.w.flatMap((w, j) => w == P.w[i] ? [j] : []); (read[ix.map(j => c[j]).join('')] ||= new Set()).add(key(ix.map(j => P.p[j]))); }); }
        const sounds = (z, k) => read[z]?.has(k) || key(PINYIN_FIXES[z] || pinyinPro.pinyin(z, { type: 'array' })) == k;
        for (let l = 1; l <= 7; l++) {
          let n = 0;
          for (const w of all.filter(w => w.level == l)) for (const q of Games.questions(w, false)) {
            const o = q.others; n++;
            if (!o.length || o.length > 3 || o.includes(w.z) || new Set(o).size < o.length) bad.push(w.z + ': ' + o);
            for (const x of o) if ([...x].length != [...w.z].length || !sounds(x, key(w.p)) || pairs.some(r => r.test(w.z) && r.test(x) && w.z.replace(r, '') == x.replace(r, ''))) bad.push(w.z + ' and ' + x);
            if (q.text && q.text.join('').length > 60) bad.push('long: ' + q.text);
          }
          if (n < 40) bad.push(`level ${l} has only ${n}`);
        }
        return bad.slice(0, 10);
      }), []);
    }],
    ['rain by level: only words of that level, all can be read and typed', PC, async (p, h) => {
      eq.deepEqual(await p.evaluate(() => {
        const bad = [];
        for (let l = 1; l <= 7; l++) {
          const all = Games.levelWords({ level: l }, 1e5);
          if (all.length < HSK[l].split(' ').length) bad.push(`HSK ${l} has only ${all.length}`);
          for (const w of all) if (Lesson.known(w.k) != l || w.p.length != [...w.z].length || w.p.some(x => !/^[a-z]+$/.test(Engine.plain(x))) || !w.en) bad.push(l + ' ' + w.z + ' ' + w.p);
        }
        return bad.slice(0, 10);
      }), []);
      await p.evaluate(() => { window.six = Games.levelWords({ level: 6 }); }); eq.ok(await p.evaluate(() => six.length >= 80));
      eq.ok(await p.evaluate(() => Games.levelWords({ level: 6 }).map(w => w.z).join() != six.map(w => w.z).join()), 'new words each round');
    }],
    ['rain on the site: the level is kept to, cleared, and leads to the next', PC, async (p, h) => {
      await p.reload(); await p.waitForFunction(() => window.Games && window.HSK); await h.wait(500);
      await p.click('[data-area=games]'); await p.click('#gfrom button:nth-child(5)'); await p.click('#glist .main'); await h.wait(100);
      while (!await p.isVisible('#gover')) {
        if (await h.rest()) await h.type('2'); const f = await h.falling(); if (!f.length) { await h.wait(200); continue; }
        for (const w of f) eq.equal(await p.evaluate(w => Lesson.known(w), w), 5, w); await h.type(f[0]);
      }
      eq.equal(await p.textContent('#goh'), 'HSK 5 cleared'); await h.snap('rain-cleared'); await p.click('#gup'); eq.equal(await p.evaluate(w => Lesson.known(w), (await h.until(1))[0]), 6);
      await h.wait(9500); eq.match(await p.textContent('.g-now > i'), /\p{L}/u, 'the pinyin helps'); await p.click('#gquit');
      if (await p.isVisible('#gother')) await p.click('#gother'); await p.click('#gfrom button:nth-child(5)'); eq.match(await p.textContent('#glist .game'), /HSK 5 cleared/); await h.snap('rain-menu');
    }],
    ['quit(): what was played counts, else it says no', PHONE, async (p, h) => {
      const quit = () => p.evaluate(() => g.quit());
      await h.start('rain', { words: THREE }); await h.open(); await h.until(1); eq.equal(await quit(), false); eq.equal(await h.ended(), null);
      await h.type((await h.until(1))[0]); await p.evaluate(() => document.activeElement.blur()); eq.equal(await quit(), true, 'also in a pause');
      const r = await h.ended(); eq.equal(r.right, 1); eq.equal(r.results.length, 1); eq.equal(await p.evaluate(() => root.children.length), 0); eq.equal(await quit(), false, 'only once');
    }],
    ['stop() leaves nothing behind', PC, async (p, h) => {
      const count = async () => { let n = 0; for (const e of ['window', 'document', 'visualViewport', 'document.body', 'root']) { const { result } = await h.cdp.send('Runtime.evaluate', { expression: e }); n += (await h.cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId })).listeners.length; } return n; };
      const before = await count();
      await p.evaluate(() => {                                            // every timer that is still waiting
        window.open = new Set();
        for (const [set, clear] of [['setTimeout', 'clearTimeout'], ['setInterval', 'clearInterval'], ['requestAnimationFrame', 'cancelAnimationFrame']]) {
          const s = window[set], c = window[clear];
          window[set] = (f, ...a) => { const id = s((...x) => { if (set != 'setInterval') open.delete(set + id); f(...x); }, ...a); open.add(set + id); return id; };
          window[clear] = id => { open.delete(set + id); c(id); };
        }
      });
      for (const game of ['rain', 'pick', 'stack']) {
        if (game == 'stack') await stackAt(p, h, 1); else await h.start(game); await h.wait(500); eq.ok(await count() > before); eq.ok(await p.evaluate(() => open.size) > 0);
        await p.evaluate(() => { g.stop(); g.stop(); });
        eq.equal(await count(), before, 'listeners'); eq.equal(await p.evaluate(() => open.size), 0, 'timers'); eq.equal(await p.evaluate(() => root.children.length), 0);
        await h.wait(70000); eq.equal(await h.ended(), null, 'no onEnd'); eq.equal(await p.evaluate(() => open.size), 0, 'timers later');
      }
    }],
    ['reduced motion: a time bar, nothing falls', { ...PHONE, reducedMotion: 'reduce' }, async (p, h) => {
      await h.start('rain'); await h.open(); await h.until(1);
      const at = () => p.$eval('.g-word', e => [e.getBoundingClientRect().top, e.querySelector('u').getBoundingClientRect().width]), a = await at();
      await h.wait(5000); const z = await at(); eq.equal(a[0], z[0]); eq.ok(z[1] < a[1] * .75); await h.snap('rain-calm');
    }]);
  // ---------- Sentence stack
  const stackAt = async (p, h, level, more = {}, i = 0) => p.evaluate(([level, more, i]) => { window.ended = null; window.sounds = []; window.P = more.text || PASSAGES.filter(x => x.level == level)[i]; window.g = Games.start('stack', { root, letters: false, play: n => sounds.push(n), onEnd: r => { window.ended = r; }, words: [], texts: [P], ...more }); }, [level, more, i]);
  const tale = p => p.isVisible('.g-tale'), SLOTS = p => p.$$eval('.g-slot', e => e.map(x => [...x.querySelectorAll('b')].map(y => y.textContent || '_').join('')));
  tests.push(
    ['stack: every text is cut into lines that give the whole text back, pieces of at most two words', PC, async p => {
      eq.deepEqual(await p.evaluate(() => {
        const bad = [], han = s => s.replace(/\s/g, ''), own = Lesson.make('小明说：“你好！我叫小明。”她笑了……\n今天ABC很好，我们一起去看电影吧，然后去吃饭，再去买东西，最后回家睡觉，好吗？好。', 'x');
        for (const P of [...PASSAGES, ...own]) {
          const l = Games.lines(P), s = Array.isArray(P.s) ? P.s.join('') : P.s;
          if (l.flat().map(b => b.pre + b.piece.z + b.post).join('') != han(s)) bad.push(P.id + ' changed: ' + l.flat().map(b => b.pre + b.piece.z + b.post).join(''));
          for (const x of l) { const n = x.reduce((n, b) => n + b.piece.n + b.pre.length + b.post.length, 0); if (n > 30) bad.push(P.id + ' long ' + n); for (const b of x) if (b.piece.words.length > 2 || b.piece.p.length != [...b.piece.z].length || b.piece.n > 8) bad.push(P.id + ' ' + b.piece.z); }
        }
        return bad.slice(0, 10);
      }), []);
    }]);
  for (const [size, opt, level] of [['390x760', PHONE, 1], ['320x568', SMALL, 7], ['1280x800', PC, 3]]) tests.push(['stack: a whole text, mixed order, ' + size, opt, async (p, h) => {
    await stackAt(p, h, level); await h.open(); const seen = []; let mixed = false, shot = 0, lineNo = 0;
    await p.evaluate(() => { window.bad = []; (function look() { const m = document.querySelector('.g-mid'); if (!m) return; const M = m.getBoundingClientRect(), d = [...document.querySelectorAll('.g-word:not(.g-drop):not(.g-lost)')].map(e => e.querySelector('.g-face').getBoundingClientRect()); for (const r of [...d, ...[...document.querySelectorAll('.g-slot')].map(e => e.getBoundingClientRect())]) if (r.left < M.left - 1 || r.right > M.right + 1 || r.bottom > M.bottom + 1) bad.push('outside ' + JSON.stringify(r)); for (const a of d) for (const b of d) if (a != b && a.left < b.right - 1 && b.left < a.right - 1) bad.push('share a column'); requestAnimationFrame(look); })(); });
    for (let i = 0; i < 900 && !await tale(p); i++) {
      const f = await h.falling(); if (f.length) { await h.type(f[0]); seen.push(f[0]); }
      await h.wait(250); if (seen.length == 3 && !shot++) { await h.wait(1500); await h.snap('stack-' + size); }
      const s = await SLOTS(p), first = s.findIndex(x => x.includes('_')); if (first > -1 && s.slice(first).some(x => !x.includes('_'))) mixed = true;
    }
    eq.ok(mixed, 'a later place is filled before an earlier one'); eq.deepEqual(await p.evaluate(() => bad.slice(0, 3)), []); await h.snap('stack-told-' + size);
    eq.deepEqual(await inside(p, RAIN, 0, opt.viewport.height), []); eq.equal(await h.lives(), 4);
    if (level == 1) eq.ok((await p.textContent('.g-tale')).includes(await p.evaluate(() => P.s + P.en)));
    await h.wait(700); await p.keyboard.press('Enter'); const r = await h.ended(); eq.equal(r.name, 'stack'); eq.equal(r.right, r.goal); eq.equal(r.wrong, 0); eq.equal(r.run, seen.length); eq.ok(r.right > r.run); eq.ok(r.results.every(x => x.ok && x.p.length == [...x.z].length));
  }]);
  tests.push(
    ['stack: a missed piece comes back and leaves a stone, a clean line takes it away', PHONE, async (p, h) => {
      await stackAt(p, h, 1); await h.open(); const [z] = await h.until(1); for (let i = 0; i < 120 && await h.lives() == 4; i++) await h.wait(200);
      eq.equal(await h.lives(), 3); eq.equal(await p.$$eval('.g-base div', e => e.length), 1); eq.ok((await p.textContent('.g-fell')).includes(z)); await h.wait(300); await h.snap('stack-lost');
      let back = false, line = (await SLOTS(p)).length, gone = false;
      for (let i = 0; i < 400 && !gone; i++) { const f = await h.falling(); if (f.includes(z)) back = true; if (f.length) await h.type(f[0]); await h.wait(150); if (/one layer gone/.test(await p.textContent('.g-sky'))) { gone = true; await h.snap('stack-clean'); } }
      eq.ok(back); eq.ok(gone); eq.equal(await h.lives(), 4); eq.equal(await p.$$eval('.g-base div', e => e.length), 0);
    }],
    ['stack: four stones end it; the last chance is saved by any whole line', PC, async (p, h) => {
      const miss = async n => { for (let i = 0; i < 600 && await h.lives() > n; i++) await h.wait(200); };
      await stackAt(p, h, 1); await miss(1); await h.snap('stack-high'); let saved = false;
      for (let i = 0; i < 200 && !saved; i++) { const f = await h.falling(); if (f.length) await h.type(f[0]); await h.wait(150); saved = /Saved!/.test(await p.textContent('.g-sky')); }
      eq.ok(saved); eq.equal(await h.lives(), 2); await miss(0); eq.equal(await h.ended(), null); await h.wait(2300); const r = await h.ended(); eq.equal(r.wrong, 5); eq.ok(r.right < r.goal); eq.ok(r.results.some(x => !x.ok));
    }],
    ['stack: pinyin letters, no two that begin alike', PC, async (p, h) => {
      await stackAt(p, h, 2, { letters: true });
      const way = await p.evaluate(() => Object.fromEntries(Games.lines(P).flat().map(b => [b.piece.z, b.piece.p.map(Engine.plain).join('')])));
      for (let i = 0; i < 900 && !await tale(p); i++) { const f = await h.falling(); for (const a of f) for (const b of f) if (a != b) eq.ok(!way[a].startsWith(way[b]), a + b); if (f.length) await p.keyboard.type(way[f.at(-1)]); await h.wait(250); }
      eq.ok(await tale(p)); eq.equal(await h.lives(), 4);
    }],
    ['stack: a piece typed word by word, punctuation from the keyboard, a pause', PHONE, async (p, h) => {
      await stackAt(p, h, 1, {}, 0); await h.open(); await h.until(1); const y0 = () => p.$eval('.g-word', e => e.getBoundingClientRect().top), a0 = await y0(); await h.type('我'); eq.equal(await h.box(), ''); eq.equal(await p.$$eval('.g-got', e => e.map(x => x.textContent).join('')), '我'); await h.wait(2000); await h.snap('stack-half'); eq.ok(await y0() > a0, 'it still falls'); await h.type('家，'); eq.equal(await h.right(), 2); eq.equal(await h.box(), '');
      await h.until(1); await p.evaluate(() => document.activeElement.blur()); eq.ok(await p.isVisible('.g-cover')); const y = () => p.$eval('.g-word:not(.g-drop)', e => e.getBoundingClientRect().top), a = await y(); await h.wait(3000); eq.equal(await y(), a);
    }],
    ['one character at a time, another word in between; a shared first character goes to the word that goes on', PC, async (p, h) => {
      const lit = () => p.$$eval('.g-word:not(.g-hit):not(.g-lost)', e => Object.fromEntries(e.map(x => [x.querySelector('.g-face').textContent, x.querySelectorAll('.g-got').length])));
      const both = async (a, b) => { for (let i = 0; i < 200; i++) { const f = await h.falling(); if (f.includes(a) && f.includes(b)) return; const o = f.find(z => z != a && z != b) || (f.length && await h.right() < 6 ? f[0] : ''); if (o) await h.type(o); if (await h.rest()) await h.type('1'); await h.wait(200); } throw Error('never both'); };
      const four = [W('学生', 'xué shēng'), W('学校', 'xué xiào'), W('妈妈', 'mā ma')];
      await h.start('rain', { words: four }); await both('学生', '学校'); let n = await h.right();
      await h.type('学'); let l = await lit(); eq.equal(l.学生, 1); eq.equal(l.学校, 1); await h.type('校'); eq.equal(await h.right(), ++n); eq.equal((await lit()).学生, 0, 'given back'); await p.evaluate(() => g.stop());
      await h.start('rain', { words: four }); await both('学生', '妈妈'); n = await h.right();
      await h.type('妈'); await h.type('学生'); eq.equal(await h.right(), ++n); eq.equal((await lit()).妈妈, 1, 'kept'); await h.type('妈'); eq.equal(await h.right(), ++n); eq.equal(await h.lives(), 3);
    }],
    ['stack: reduced motion: the piece stands, a bar shows the time', { ...PHONE, reducedMotion: 'reduce' }, async (p, h) => {
      await stackAt(p, h, 1); await h.open(); await h.until(1); const y = () => p.$eval('.g-word', e => [e.getBoundingClientRect().top, e.querySelector('u').getBoundingClientRect().width]), a = await y(); await h.wait(4000); const z = await y(); eq.equal(a[0], z[0]); eq.ok(z[1] < a[1] * .8); await h.type((await h.falling())[0]); eq.equal(await h.right(), 2);
    }],
    ['stack on the site: played from the menu, own page, the result', PHONE, async (p, h) => {
      await p.reload(); await p.waitForFunction(() => window.Games && window.HSK); await h.wait(500); await p.click('[data-area=games]'); await h.snap('stack-menu'); await p.locator('#glist .main').nth(1).tap(); await h.open();
      for (let i = 0; i < 900 && !await tale(p); i++) { const f = await h.falling(); if (f.length) await h.type(f[0]); await h.wait(250); }
      await h.wait(700); await p.locator('.g-tale').tap(); await h.wait(1500); eq.equal(await p.textContent('#goh'), 'Text finished'); eq.equal(await p.$eval('#gclose', e => e.children.length), 0); await h.snap('stack-over');
      await p.tap('#gagain'); await h.open(); await h.type((await h.until(1))[0]); await p.click('#gquit'); await h.wait(300); eq.match(await p.textContent('#gclose b'), /more words? to finish the text/);
    }]);
  for (const [w, high] of [[320, 300], [390, 330], [667, 190]]) { const all = w > 600 ? 375 : 640; tests.push([`stack: keyboard open ${w}x${high}`, { ...PHONE, viewport: { width: w, height: all } }, async (p, h) => {
    await stackAt(p, h, 7); await h.wait(300); await p.evaluate(x => keyboard(x), { height: high, offsetTop: 0 }); await h.wait(1000); for (let i = 0; i < 3; i++) await h.type((await h.until(1))[0]); await h.until(1); await h.wait(500);
    eq.deepEqual(await inside(p, RAIN, 0, high), []); await h.snap(`stack-keyboard-${w}`); const r = await p.evaluate(() => { const m = document.querySelector('.g-mid').getBoundingClientRect(), s = [...document.querySelectorAll('.g-slot')].map(e => e.getBoundingClientRect()); return [Math.min(...s.map(x => x.top)) - m.top, s[0].height]; }); console.log('     free above ' + r[0].toFixed(0) + ', square ' + r[1]); eq.ok(r[0] >= 40, 'room to fall ' + r); eq.ok(r[1] >= 24);
  }, { eye: { width: w, height: all } }]); }

  // The keyboard of an iPhone covers the page, and Safari may push the page up
  for (const [w, high, top] of [[320, 300, 0], [320, 300, 150], [390, 330, 0], [667, 190, 0]]) {
    const all = w > 600 ? 375 : 640;
    tests.push([`visible part ${w}x${high}, pushed up ${top}`, { ...PHONE, viewport: { width: w, height: all } }, async (p, h) => {
      await h.start('rain'); await h.wait(300); await p.evaluate(x => keyboard(x), { height: high, offsetTop: top }); await h.wait(1000);
      eq.ok(!await p.isVisible('.g-cover'), 'the keyboard is open: no cover');
      const [word] = await h.until(1); eq.deepEqual(await inside(p, RAIN, top, high), []);
      await h.type(word); eq.equal(await h.right(), 1); await h.snap(`keyboard-${w}x${high}-${top}`);
      eq.ok(await p.evaluate(() => [...document.querySelectorAll('.g-lives,.g-count,.g-row,.g-field')].filter(e => e.offsetWidth).map(e => e.getBoundingClientRect())
        .every(r => r.right <= innerWidth - 92 || r.top >= visualViewport.offsetTop + 52)), 'the corner of the Stop button is free');
    }, { eye: { width: w, height: all } }]);
  }
  // A slow phone, played for real
  const speed = ['smooth with the processor slowed 4 times', PHONE, async (p, h) => {
    await h.start('rain', { level: 3 }); await h.open(); for (let i = 0; i < 8; i++) { await h.type((await h.until(1))[0]); await h.wait(60); }
    await h.until(2); await h.cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    // Processor time of the page itself, so a busy computer does not change the result
    await h.cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
    const get = async () => Object.fromEntries((await h.cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
    const a = await get(); await h.wait(3000); const z = await get(), frames = 3 * 60;
    const busy = 1000 * (z.TaskDuration - a.TaskDuration) / frames, layouts = z.LayoutCount - a.LayoutCount, styles = z.RecalcStyleCount - a.RecalcStyleCount;
    const fps = await p.evaluate(() => new Promise(done => { let n = 0, t0; const go = t => { t0 ??= t; if (t - t0 >= 2000) done(n / (t - t0) * 1000); else { n++; requestAnimationFrame(go); } }; requestAnimationFrame(go); }));
    const [ms, hit] = await p.evaluate(() => {
      const e = document.querySelector('.g-word:not(.g-hit):not(.g-lost)'), box = document.querySelector('.g-field'), t = performance.now();
      box.value = [...e.querySelectorAll('.g-face b')].map(x => x.textContent).join(''); box.dispatchEvent(new InputEvent('input', { bubbles: true }));
      return [performance.now() - t, e.classList.contains('g-hit')];
    });
    console.log(`     ${busy.toFixed(2)} ms of work a frame (16.7 is all there is), ${layouts} layouts and ${styles} style passes in 3 seconds, ${fps.toFixed(0)} frames a second on this computer now; a right word is stamped after ${ms.toFixed(1)} ms`);
    eq.ok(hit); eq.ok(ms < 50, 'reaction'); eq.ok(busy < 3, 'work per frame ' + busy); eq.ok(layouts < 20, 'layouts ' + layouts);
  }, { real: true }];

  const only = process.env.ONLY, todo = tests.filter(t => !only || t[0].includes(only));
  const next = async () => { for (let t; (t = todo.shift());) await run(...t); };
  await Promise.all([next(), next(), next(), next()]);
  if (!only || speed[0].includes(only)) await run(...speed);          // alone, so the others do not slow it
  await b.close();
  if (errors.length) console.log('page errors:', errors);
  process.exit(failed || errors.length ? 1 : 0);
})();
