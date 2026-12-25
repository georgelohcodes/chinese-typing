// The real page on a pretend phone: Chromium with touch, plus an on-screen keyboard made here, because Chromium has none.
// Usage: node test/phone.js [screenshot folder]     exit code 1 when a check fails
//   --page=<file or url>  test another copy        --only=<text>  only the checks whose name holds the text
//   --break               spoil the page once per check (the last argument of each check) and see the check fail
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), eq = require('node:assert/strict');
const flag = n => (process.argv.find(a => a.startsWith('--' + n + '=')) || '').slice(n.length + 3);
const shots = process.argv.slice(2).find(a => !a.startsWith('--')), only = flag('only'), spoil = process.argv.includes('--break');
const file = flag('page') || path.join(__dirname, '../index.html'), url = /^\w+:\/\//.test(file) ? file : 'file://' + path.resolve(file);
if (shots) fs.mkdirSync(shots, { recursive: true });

// ---------- the pretend phone
// iPhone: the keyboard covers the page. Only visualViewport gets smaller, innerHeight stays. A scroll first moves the
// visible part over the page (offsetTop) and moves the page itself only when the visible part reaches its edge.
const iphone = () => {
  const v = new EventTarget(), real = window.scrollTo.bind(window), tell = n => v.dispatchEvent(new Event(n));
  Object.assign(v, { height: innerHeight, width: innerWidth, offsetTop: 0, offsetLeft: 0, scale: 1, kb: 0 });
  const pageY = () => document.scrollingElement.scrollTop, room = () => document.documentElement.scrollHeight - innerHeight;
  Object.defineProperty(v, 'pageTop', { get: () => pageY() + v.offsetTop });
  for (const n of ['resize', 'scroll']) { let on = null; Object.defineProperty(v, 'on' + n, { get: () => on, set: f => { if (on) v.removeEventListener(n, on); on = f; if (f) v.addEventListener(n, f); } }); }
  const move = y => {
    y = Math.max(0, Math.min(y, room() + v.kb));
    const page = pageY(), top = Math.min(Math.max(page, y - v.kb), y);
    if (top != page) real(0, top);
    v.offsetTop = Math.round(y - pageY()); tell('scroll');
  };
  window.scrollTo = window.scroll = (x, y) => move(typeof x == 'object' ? x.top ?? v.pageTop : y);
  window.scrollBy = (x, y) => move(v.pageTop + (typeof x == 'object' ? x.top || 0 : y));
  v.swipe = y => move(v.pageTop + y);
  v.set = (kb, top = 0) => { Object.assign(v, { kb, width: innerWidth, height: innerHeight - kb, offsetTop: top }); tell('resize'); tell('scroll'); };
  Object.defineProperty(window, 'visualViewport', { value: v });
  addEventListener('resize', () => v.set(0));          // turning the phone builds the keyboard again: the check does that
};
const soon = p => p.waitForTimeout(140);                // the page scrolls a moment after focus
const keyboard = async (p, kb, top = 0) => { await p.evaluate(([k, t]) => visualViewport.set(k, t), [kb, top]); await soon(p); };

// What the student can see: the part of the window above the keyboard, the bar and the current character.
const see = p => p.evaluate(() => {
  const r = e => { const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right }; };
  const c = document.querySelector('#sheet .c.now'), v = visualViewport, box = document.getElementById('box');
  const cell = c && r(c.querySelector('b') || c), all = document.createElement('style');
  all.textContent = '*{pointer-events:auto!important}'; document.head.append(all);        // else a banner that lets taps through is missed
  const hit = cell && document.elementFromPoint((cell.left + cell.right) / 2, (cell.top + cell.bottom) / 2); all.remove();
  return { top: v.offsetTop, bottom: v.offsetTop + v.height, width: document.documentElement.clientWidth, bar: r(document.getElementById('bar')), box: r(box), cell,
    pos: c ? [...document.querySelectorAll('#sheet .c')].indexOf(c) : -1, covered: !!cell && !c.contains(hit), over: hit?.id || hit?.className || hit?.tagName, focus: document.activeElement == box };
});
async function visible(p, when) {
  const s = await see(p), n = x => Math.round(x);
  eq.ok(s.bar.bottom <= s.bottom + 1 && s.box.bottom <= s.bottom + 1, `${when}: the typing bar ends at ${n(s.bar.bottom)}, the keyboard starts at ${n(s.bottom)}`);
  eq.ok(s.bar.bottom >= s.bottom - 60 || s.bar.top > s.cell.bottom, `${when}: the typing bar floats at ${n(s.bar.bottom)}, far above ${n(s.bottom)}`);
  eq.ok(s.cell, when + ': there is a current character');
  eq.ok(s.cell.top >= s.top && s.cell.bottom <= s.bar.top + 1, `${when}: the current character is at ${n(s.cell.top)} to ${n(s.cell.bottom)}, but only ${n(s.top)} to ${n(s.bar.top)} is free`);
  eq.ok(!s.covered, `${when}: the current character is behind ${s.over}`);
  return s;
}

// ---------- typing
const han = p => p.evaluate(() => [...document.querySelectorAll('#sheet .c')].map(c => (c.querySelector('b span') || c.querySelector('b')).textContent));
const pinyin = p => p.evaluate(() => [...document.querySelectorAll('#sheet .c')].map(c => Engine.plain(c.querySelector('i').textContent)));
const isHan = c => /\p{Script=Han}/u.test(c);
const next = async (p, n) => { const all = await han(p), at = (await see(p)).pos, out = []; for (let i = at; i < all.length && out.length < n; i++) if (isHan(all[i])) out.push(all[i]); return out.join(''); };
const mistakes = async p => Number(await p.textContent('#miss'));
const mode = async (p, id) => {                        // on small screens the choice sits behind an Options button
  await p.waitForSelector('#work', { state: 'visible' });
  const shut = !await p.isVisible('#' + id); if (shut) await p.tap('#options');
  await p.tap('#' + id); if (shut && await p.isVisible('#' + id)) await p.tap('#options');
};
const field = p => p.evaluate(() => (document.querySelector('#stage input') || document.getElementById('box')).value);

// Android Chrome: real composition events made by the browser itself. steps: what the keyboard shows while the student types.
async function android(p, steps, out) {
  const s = p.ime ||= await p.context().newCDPSession(p), seen = [];
  for (const t of steps) {
    await s.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length });
    seen.push({ field: await field(p), pos: (await see(p)).pos });
  }
  if (out != null) await s.send('Input.insertText', { text: out });
  await soon(p);
  return seen;
}
// iPhone Safari: while composing "input" comes with insertCompositionText. A pick deletes the letters, inserts the
// characters, and only then ends the composition. The keydown (229) comes last. Before Safari 16.4 isComposing is missing.
async function safari(p, steps, out, old = false) {
  await p.evaluate(([steps, out, old]) => {
    const b = document.activeElement; let base = b.value, tail = base;
    const fire = (type, inputType, data) => { const e = new InputEvent(type, { inputType, data, bubbles: true, cancelable: type == 'beforeinput', isComposing: true }); if (old) Object.defineProperty(e, 'isComposing', { value: undefined }); b.dispatchEvent(e); };
    const put = (inputType, data, value) => { fire('beforeinput', inputType, data); b.value = value; fire('input', inputType, data); };
    const comp = (type, data) => b.dispatchEvent(new CompositionEvent(type, { data, bubbles: true }));
    if (steps.length) comp('compositionstart', '');
    for (const s of steps) { comp('compositionupdate', s); put('insertCompositionText', s, tail = base + s); }
    if (steps.length) put('deleteCompositionText', null, base);
    put(steps.length ? 'insertFromComposition' : 'insertText', out, base + out);
    if (steps.length) comp('compositionend', out);
    b.dispatchEvent(Object.assign(new KeyboardEvent('keydown', { key: 'Process', bubbles: true }), {}));
  }, [steps, out, old]);
  await soon(p);
}
// Dictation and paste arrive in one piece, without a composition.
const piece = async (p, text, inputType = 'insertText') => {
  await p.evaluate(([t, inputType]) => { const b = document.getElementById('box'); b.value += t; b.dispatchEvent(new InputEvent('input', { inputType, data: t, bubbles: true })); }, [text, inputType]);
  await soon(p);
};
const typeHan = async (p, n, by = 6) => { for (let k = 0; k < n; k += by) await android(p, ['x'], await next(p, Math.min(by, n - k))); };

// ---------- running the checks
const phone = (w, h, more) => ({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, ...more });
const checks = [];
// name, size, what to do, how to spoil the page so that the check must fail (CSS, or a function run in the page), iPhone?
const check = (name, size, run, bad, ios = false) => checks.push({ name, size, run, bad, ios });
const open = async (p, level) => { await soon(p); await p.tap(`[data-area="${level}"]`); await soon(p); };      // 60 ms after a change the page scrolls, no finger is faster
const snap = (p, n) => shots && !spoil && p.screenshot({ path: path.join(shots, n.replace(/[^\w-]+/g, '-') + '.png') });

// ---------- keyboards
const cover = '#bar{bottom:0!important;transform:none!important;position:sticky!important}body{padding-bottom:0!important}';
for (const [w, h, kb] of [[390, 760, 336], [320, 454, 253], [740, 360, 200]]) for (const level of [1, 6])
  check(`iPhone ${w}x${h}, level ${level}: bar above the keyboard, current character visible`, [w, h], async p => {
    await open(p, level); await p.tap('#box');
    for (const top of [0, kb, kb >> 1]) { await keyboard(p, kb, top); await visible(p, `keyboard open, page pushed ${top}`); }
    await keyboard(p, kb, 0);
    const n = level == 1 ? 12 : 60; await typeHan(p, n); await snap(p, `iphone-${w}-level${level}`);
    for (const top of [0, kb]) { await keyboard(p, kb, top); await visible(p, `after ${n} characters, page pushed ${top}`); }
    await keyboard(p, 0); const s = await visible(p, 'keyboard closed'); eq.equal(s.focus, true, 'the field keeps the focus');
  }, cover, true);

for (const [w, h, kb] of [[390, 760, 300], [360, 640, 280], [740, 360, 170]]) for (const level of [1, 6])
  check(`Android ${w}x${h}, level ${level}: window gets shorter, bar and current character visible`, [w, h], async p => {
    eq.match(await p.getAttribute('meta[name=viewport]', 'content'), /interactive-widget=resizes-content/, 'without this Chrome 108 and later cover the page like an iPhone');
    await open(p, level); await p.tap('#box'); await p.setViewportSize({ width: w, height: h - kb }); await soon(p);
    await visible(p, 'keyboard open');
    const n = level == 1 ? 12 : 60; await typeHan(p, n); await visible(p, `after ${n} characters`); await snap(p, `android-${w}-level${level}`);
    await p.setViewportSize({ width: w, height: h }); await soon(p); await visible(p, 'keyboard closed');
  }, '#bar{position:static!important}');

for (const ios of [true, false])
  check(`${ios ? 'iPhone' : 'Android'}: turning the phone in the middle keeps the place`, [390, 760], async p => {
    await open(p, 6); await p.tap('#box'); await typeHan(p, 36); await android(p, ['x'], '错');
    const before = await see(p), wrong = await field(p);
    for (const [w, h, kb] of [[760, 390, 210], [390, 760, 336]]) {
      await p.setViewportSize({ width: w, height: ios ? h : h - kb }); await soon(p); if (ios) await keyboard(p, kb);
      const s = await visible(p, `${w} wide`); await snap(p, `turned-${ios ? 'iphone' : 'android'}-${w}`);
      eq.equal(s.pos, before.pos, 'same character'); eq.equal(await field(p), wrong, 'same text in the field'); eq.equal(s.focus, true, 'the field keeps the focus');
    }
  }, () => addEventListener('resize', () => scrollTo(0, 0)), ios);

check('iPhone: scrolling with the keyboard open, the bar follows and the page keeps its length', [390, 760], async p => {
  await open(p, 6); await p.tap('#box'); await keyboard(p, 336);
  const seen = await p.evaluate(async () => {
    const v = visualViewport, bar = document.getElementById('bar'), long = () => document.documentElement.scrollHeight, out = [];
    for (const step of [45, -45]) for (let i = 0; i < 50; i++) {
      const before = long(); v.swipe(step); await new Promise(r => setTimeout(r, 5));
      out.push({ grew: long() - before, under: Math.round(bar.getBoundingClientRect().bottom - v.offsetTop - v.height) });
    }
    return out;
  });
  eq.ok(seen.every(x => x.under <= 1), `the bar goes ${Math.max(...seen.map(x => x.under))} under the keyboard`);
  eq.ok(seen.every(x => !x.grew), `the page changes its length by ${Math.max(...seen.map(x => Math.abs(x.grew)))} while scrolling, so it jumps`);
}, () => { const b = document.body; visualViewport.addEventListener('scroll', () => b.style.paddingBottom = visualViewport.offsetTop + 'px'); }, true);

// ---------- fingers, sound, background
check('buttons and squares do not close the keyboard', [390, 760], async p => {
  await open(p, 1); await p.tap('#box'); await p.evaluate(() => { window.lost = []; let by = ''; addEventListener('pointerdown', e => by = e.target.id || e.target.closest('[id]')?.id, true); document.getElementById('box').addEventListener('blur', () => lost.push(by)); });
  for (const id of ['#hint', '#again', '#sheet .c b', '#pinyin', '#sound', '#pop button']) if (await p.isVisible(id)) { await p.tap(id); await soon(p); if (!(await see(p)).focus) await p.evaluate(() => document.getElementById('box').focus()); }
  eq.deepEqual(await p.evaluate(() => [...new Set(lost)]), [], 'these taps take the focus out of the field, so an Android keyboard closes');
}, () => addEventListener('click', () => document.activeElement.blur(), true));
check('iPhone: the meaning of a tapped word is not behind the bar or the keyboard', [390, 760], async p => {
  await open(p, 6); await p.tap('#box'); await keyboard(p, 336); await typeHan(p, 30); await p.waitForTimeout(1400);
  const bad = await p.evaluate(async () => {
    const out = [], bar = document.getElementById('bar'), pop = document.getElementById('pop'), v = visualViewport;
    for (const c of document.querySelectorAll('#sheet .c')) {
      const r = c.getBoundingClientRect(); if (r.top < v.offsetTop || r.bottom > bar.getBoundingClientRect().top || r.left > 60 || !/\p{Script=Han}/u.test(c.textContent)) continue;
      c.click(); await new Promise(r => setTimeout(r, 10)); const q = pop.getBoundingClientRect(), end = bar.getBoundingClientRect().top;
      if (q.top < v.offsetTop || q.bottom > end + 1) out.push(`${Math.round(q.top)} to ${Math.round(q.bottom)}, free ${Math.round(v.offsetTop)} to ${Math.round(end)}`);
    }
    return out;
  });
  eq.ok(!bad.length, 'the pop-up is at ' + bad.join('; '));
}, '#pop{margin-top:240px}', true);
// iPhones let a page make sound only when it asks during a tap. Typing does not count.
const quiet = () => {
  let last = null; for (const n of ['touchend', 'click', 'mousedown', 'keydown']) addEventListener(n, e => { if (e.isTrusted) { last = e; setTimeout(() => last = null, 0); } }, true);
  window.heard = 0;
  window.AudioContext = window.webkitAudioContext = class {
    state = 'suspended'; currentTime = 0; destination = {};
    resume() { if (last) this.state = 'running'; return Promise.resolve(); }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: x => x }; }
    createOscillator() { return { frequency: {}, connect: x => x, stop() {}, start: () => { if (this.state == 'running') heard++; } }; }
  };
};
check('iPhone: sound works after the first tap', [390, 760], async p => {
  await start(p); await safari(p, ['w', 'wo'], await next(p, 1)); await safari(p, ['j'], await next(p, 1)); eq.ok(await p.evaluate(() => heard) > 0, 'two right characters and no sound');
}, () => { window.AudioContext.prototype.resume = () => Promise.resolve(); }, true);
check('going to the background: the clock stops, and the place survives when the phone drops the page', [390, 760], async p => {
  await start(p, 2); await typeHan(p, 9, 3); await android(p, ['x'], '错'); await p.keyboard.press('Backspace'); await soon(p);
  const hide = v => p.evaluate(v => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); Object.defineProperty(document, 'visibilityState', { value: v ? 'hidden' : 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  const was = await see(p), slips = await mistakes(p); eq.equal(slips, 1);
  await hide(true); const at = await p.textContent('#time'); await p.waitForTimeout(1300); eq.equal(await p.textContent('#time'), at, 'the clock stands still in the background');
  await hide(false); eq.equal((await see(p)).pos, was.pos); await hide(true);
  await p.reload(); await soon(p); eq.equal((await see(p)).pos, was.pos, 'the same place after the page was dropped'); eq.equal(await mistakes(p), slips, 'the same mistakes');
  await p.tap('#box'); await typeHan(p, 1); eq.ok((await see(p)).pos > was.pos, 'typing goes on');
}, () => { Storage.prototype.setItem = () => {}; });
check('photo buttons: one opens the camera, one the pictures, both under the finger', [390, 760], async p => {
  await open(p, 'mine'); const kinds = []; await p.evaluate(() => { if (window.OCR) OCR.prepare = () => Promise.resolve(); });   // big, and not the point here
  for (const id of await p.evaluate(() => [...document.querySelectorAll('#pick input[type=file]')].map(e => e.id))) {
    const label = p.locator('#pick label', { has: p.locator('#' + id) }); eq.equal(await label.isVisible(), true, id + ' is visible');
    for (const x of [.1, .5, .9]) { const box = await label.boundingBox(), wait = p.waitForEvent('filechooser', { timeout: 15000 }).catch(() => null), at = [box.x + box.width * x, box.y + box.height / 2];
      const under = await p.evaluate(a => document.elementFromPoint(...a)?.id, at); await p.touchscreen.tap(...at); eq.ok(await wait, `a tap at ${Math.round(x * 100)}% of #${id} opens nothing (under the finger: #${under})`); await p.waitForTimeout(300); }
    kinds.push(await p.getAttribute('#' + id, 'accept') + ' ' + await p.getAttribute('#' + id, 'capture'));
  }
  eq.deepEqual(kinds.sort(), ['image/* environment', 'image/* null'], 'Android 13 and later show no camera without capture, and only the camera with it');
}, () => document.querySelectorAll('input[capture]').forEach(e => e.removeAttribute('capture')));

// ---------- what keyboards send
// Firefox: the last "input" comes after compositionend.
const firefox = async (p, steps, out) => {
  await p.evaluate(([steps, out]) => {
    const b = document.activeElement, base = b.value, comp = (type, data) => b.dispatchEvent(new CompositionEvent(type, { data, bubbles: true }));
    const put = (data, isComposing) => { b.value = base + data; b.dispatchEvent(new InputEvent('input', { inputType: 'insertCompositionText', data, isComposing, bubbles: true })); };
    comp('compositionstart', ''); for (const s of steps) { comp('compositionupdate', s); put(s, true); }
    b.value = base + out; comp('compositionend', out); put(out, false);
  }, [steps, out]);
  await soon(p);
};
const ways = { Android: android, Firefox: firefox, 'iPhone': safari, 'iPhone before 16.4': (p, a, b) => safari(p, a, b, true) };
const deaf = () => document.getElementById('box').addEventListener('compositionend', e => e.stopImmediatePropagation(), true);
const start = async (p, level = 1) => { await open(p, level); await mode(p, 'hanzi'); await p.tap('#box'); };
for (const [name, type] of Object.entries(ways)) {
  check(`${name}: Chinese keyboard, half-typed pinyin is no mistake, picks count`, [390, 760], async p => {
    await start(p); const a = await next(p, 4), from = (await see(p)).pos;
    await type(p, ['w', 'wo', 'wo j', 'wo jia'], a.slice(0, 2)); eq.equal(await field(p), '', 'the field is empty after a right pick');
    await type(p, ['y'], a.slice(2)); eq.ok((await see(p)).pos >= from + 4, 'four characters further'); eq.equal(await mistakes(p), 0);
  }, deaf);
  check(`${name}: wrong pick, delete it, right pick`, [390, 760], async p => {
    await start(p); const a = await next(p, 1), from = (await see(p)).pos;
    await type(p, ['wo'], '握'); eq.equal((await see(p)).pos, from); eq.equal(await mistakes(p), 1); eq.equal(await field(p), '握', 'the wrong character stays, so the student can delete it');
    await p.keyboard.press('Backspace'); await soon(p); eq.equal(await field(p), ''); eq.equal(await mistakes(p), 1, 'deleting is no second mistake');
    await type(p, ['wo'], a); eq.ok((await see(p)).pos > from); eq.equal(await mistakes(p), 1);
  }, deaf);
}
for (const [name, type] of Object.entries(ways)) check(`${name}: the last character ends the exercise once`, [390, 760], async p => {
  await start(p); const all = (await han(p)).filter(isHan).slice(0, -2).join('');
  await p.evaluate(() => { window.ends = 0; new MutationObserver(l => l.forEach(m => m.addedNodes.length && ends++)).observe(document.getElementById('endh'), { childList: true }); });
  await piece(p, all); await type(p, ['x', 'x y'], await next(p, 2)); await p.waitForTimeout(100);
  eq.equal(await p.isVisible('#end'), true, 'the results are open'); eq.equal(await p.evaluate(() => ends), 1, 'the results are counted once');
}, () => document.getElementById('box').addEventListener('compositionend', () => setTimeout(() => { const h = document.getElementById('endh'); h.textContent += ' '; }, 60)));
check('Chinese keyboard: the next word starts at once, before the page has read the last one', [390, 760], async p => {
  await start(p); const a = await next(p, 3), from = (await see(p)).pos;
  const kept = await p.evaluate(async a => {
    const b = document.getElementById('box'), comp = (t, data) => b.dispatchEvent(new CompositionEvent(t, { data, bubbles: true })), put = v => { b.value = v; b.dispatchEvent(new InputEvent('input', { inputType: 'insertCompositionText', isComposing: true, bubbles: true })); };
    comp('compositionstart', ''); put('x'); put(a.slice(0, 2)); comp('compositionend', a.slice(0, 2)); comp('compositionstart', ''); put(a.slice(0, 2) + 'y');
    await new Promise(r => setTimeout(r, 80)); const kept = b.value; put(a); comp('compositionend', a[2]); return kept;
  }, a);
  await soon(p); eq.equal(kept, a.slice(0, 2) + 'y', 'the page must not change the field while the next word is open');
  eq.ok((await see(p)).pos >= from + 3, 'all three characters count'); eq.equal(await mistakes(p), 0);
}, () => document.getElementById('box').addEventListener('compositionend', e => setTimeout(() => e.target.value = '', 0)));
check('Chinese keyboard: dictated text and a pasted sentence with punctuation, in one piece', [390, 760], async p => {
  await start(p); const all = (await han(p)).join(''), from = (await see(p)).pos, cut = all.search(/[。！？]/) + 1;
  await piece(p, all.slice(from, cut)); eq.equal(await mistakes(p), 0); eq.equal(await field(p), ''); eq.ok((await see(p)).pos >= [...all.slice(0, cut)].length, 'the whole sentence counts');
  const rest = [...all].slice((await see(p)).pos).join('').slice(0, 9); await piece(p, ' ' + rest.replace(/[，。]/g, ', ') + ' ', 'insertFromPaste'); eq.equal(await mistakes(p), 0); eq.equal((await field(p)).trim(), '');
}, () => document.getElementById('box').addEventListener('input', e => e.stopImmediatePropagation(), true));
check('Chinese keyboard: plain and full-width letters get the tip, not a mistake', [390, 760], async p => {
  await start(p); for (const t of ['wo', 'ｗｏ']) { await p.fill('#box', ''); await piece(p, t); eq.equal(await mistakes(p), 0); eq.match(await p.textContent('#msg'), /letters/); }
}, () => { Engine.Typer.prototype.feed = function (t) { if (t) { this.state = 'wrong'; this.misses[0] = 1; } return t; }; });

const letters = async p => { await open(p, 1); await mode(p, 'letters'); await p.tap('#box'); };
const syllables = async (p, n) => (await pinyin(p)).filter(Boolean).slice(0, n);
check('Pinyin letters: Gboard composes them as one long word, every syllable counts at once', [390, 760], async p => {
  await letters(p); const a = await syllables(p, 4), word = a.join(''), steps = [...word].map((_, i) => word.slice(0, i + 1)), from = (await see(p)).pos;
  const seen = await android(p, steps); const at = seen.map(s => s.pos);
  eq.ok(at[a[0].length - 1] > from, 'after the first syllable the sheet still stands still'); eq.ok(at.at(-1) >= from + 4, `after four syllables the sheet is only ${at.at(-1) - from} further`);
  eq.deepEqual(seen.map(s => s.field), steps, 'the page must not change the field while the keyboard is composing');
  await android(p, [], word + ' '); eq.equal(await mistakes(p), 0); eq.equal((await see(p)).pos, at.at(-1), 'ending the word must not count it twice');
  const b = (await pinyin(p)).slice(at.at(-1)).filter(Boolean).slice(0, 2).join(''); await android(p, [b[0], b], b); eq.ok((await see(p)).pos >= at.at(-1) + 2, 'the next word counts too'); eq.equal(await mistakes(p), 0);
}, () => document.getElementById('box').addEventListener('input', e => { if (e.isComposing) e.stopImmediatePropagation(); }, true));
check('Pinyin letters: the keyboard corrects a finished word on its own, no mistake', [390, 760], async p => {
  await letters(p); const a = await syllables(p, 3), word = a.join(''), from = (await see(p)).pos;
  await android(p, [...word].map((_, i) => word.slice(0, i + 1)), a.join(' ') + ' '); eq.equal(await mistakes(p), 0); eq.equal((await see(p)).pos >= from + 3, true); eq.equal(await field(p), '');
  const b = (await pinyin(p)).slice((await see(p)).pos).filter(Boolean)[0], at = (await see(p)).pos; await android(p, [b], b); eq.ok((await see(p)).pos > at); eq.equal(await mistakes(p), 0);
}, () => addEventListener('compositionend', e => e.target.value += 'q', true));
check('Pinyin letters: a wrong letter inside a composition, deleted again', [390, 760], async p => {
  await letters(p); const [a, b] = await syllables(p, 2), from = (await see(p)).pos;
  await android(p, [a, a + 'q']); eq.equal(await mistakes(p), 1); eq.match(await p.textContent('#msg'), /Not quite|again/i);
  await android(p, [a, a + b], a + b); eq.equal((await see(p)).pos >= from + 2, true); eq.equal(await mistakes(p), 1);
}, () => document.getElementById('box').addEventListener('input', e => { if (e.isComposing) e.stopImmediatePropagation(); }, true));
check('Pinyin letters: capitals, spaces, double space to full stop, full-width letters, tone numbers', [390, 760], async p => {
  await letters(p); const from = (await see(p)).pos, a = await syllables(p, 5), full = s => [...s].map(c => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).join('');
  await piece(p, a[0][0].toUpperCase() + a[0].slice(1) + ' '); await piece(p, a[1] + '. '); await piece(p, full(a[2])); await piece(p, a[3] + '3 '); await piece(p, a[4].toUpperCase());
  eq.equal(await mistakes(p), 0); eq.ok((await see(p)).pos >= from + 5, 'five syllables further');
}, () => { const f = Engine.Typer.prototype.feed; Engine.Typer.prototype.feed = function (t) { return /[^a-z]/.test(t) ? t : f.call(this, t); }; });

// ---------- Word rain with the keyboard
const game = p => p.evaluate(() => {
  const q = s => document.querySelector('#stage ' + s), r = e => { const b = e.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom), Math.round(b.left), Math.round(b.right)]; }, v = visualViewport;
  return { seen: [Math.round(v.offsetTop), Math.round(v.offsetTop + v.height)], field: r(q('.g-field')), top: r(q('.g-top')), sky: r(q('.g-mid')), quit: r(document.getElementById('gquit')), row: r(q('.g-row')), text: q('.g-field').value,
    words: [...document.querySelectorAll('#stage .g-word:not(.g-hit):not(.g-lost) .g-face')].map(e => e.textContent), at: [...document.querySelectorAll('#stage .g-word')].map(e => e.style.transform).join(), right: +q('.g-count b').textContent, paused: !q('.g-cover').hidden, focus: document.activeElement == q('.g-field') };
});
const type1 = async (p, send) => { await p.waitForFunction(() => document.querySelector('#stage .g-word:not(.g-hit):not(.g-lost)')); const w = (await game(p)).words[0]; await send(w); return w; };
for (const ios of [true, false]) for (const [w, h, kb] of [[390, 760, 336], [320, 454, 253], [740, 360, 190]])
  check(`Word rain, ${ios ? 'iPhone' : 'Android'} ${w}x${h}: field above the keyboard, words count, a closed keyboard pauses`, [w, h], async p => {
    const keys = async on => { if (ios) await keyboard(p, on ? kb : 0); else { await p.setViewportSize({ width: w, height: on ? h - kb : h }); await soon(p); } };
    await p.evaluate(() => document.querySelector('[data-area=games]').click()); await p.locator('#glist button').first().tap(); await p.waitForSelector('#stage .g-field'); await keys(true);
    let g = await game(p);
    eq.equal(g.focus, true, 'the field has the focus after the tap on Play'); eq.equal(g.paused, false, 'the game runs when the keyboard is open');
    eq.ok(g.field[0] >= g.seen[0] && g.field[1] <= g.seen[1], `the field is at ${g.field}, in sight is ${g.seen}`); eq.ok(g.top[0] >= g.seen[0], 'the score line is in sight');
    eq.ok(g.sky[1] - g.sky[0] >= 75 && g.sky[1] <= g.seen[1], `the words have ${g.sky[1] - g.sky[0]} pixels to fall`); eq.ok(g.quit[0] >= g.seen[0] && g.quit[1] <= g.seen[1], `Stop is at ${g.quit}`); eq.ok(g.row[3] <= g.quit[2] || g.row[1] <= g.quit[0], `Stop (${g.quit}) covers the score (${g.row})`);
    await type1(p, z => (ios ? safari : android)(p, ['x', 'x y'], z)); g = await game(p); eq.equal(g.right, 1, 'the word counts'); eq.equal(g.text, ''); await snap(p, `rain-${ios ? 'iphone' : 'android'}-${w}`);
    await p.evaluate(() => document.activeElement.blur()); await keys(false); eq.equal((await game(p)).paused, true, 'no keyboard, no falling words'); const a = (await game(p)).at; await p.waitForTimeout(200); eq.equal((await game(p)).at, a, 'the words stand still');
    await p.tap('#stage .g-cover'); await keys(true); g = await game(p); eq.equal(g.paused, false, 'a tap goes on'); eq.equal(g.focus, true);
  }, () => { const f = HTMLElement.prototype.focus; HTMLElement.prototype.focus = function (o) { if (this.className != 'g-field') f.call(this, o); }; }, ios);
check('Word rain, pinyin letters: Gboard composes, words count at once and the next one starts clean', [390, 760], async p => {
  await mode(p, 'letters'); await p.evaluate(() => document.querySelector('[data-area=games]').click()); await p.locator('#glist button').first().tap(); await p.waitForSelector('#stage .g-field'); await p.setViewportSize({ width: 390, height: 460 }); await soon(p);
  for (let i = 1; i <= 3; i++) {
    const w = await type1(p, async z => { const l = await p.evaluate(z => { const x = PASSAGES.flatMap(P => [...P.s].map((c, i) => [c, P.p[i], P.w[i]])); for (let i = 0; i < x.length; i++) if (x.slice(i, i + [...z].length).map(a => a[0]).join('') == z) return x.slice(i, i + [...z].length).map(a => Engine.plain(a[1])).join(''); }, z); await android(p, [...l].map((_, k) => l.slice(0, k + 1)), l); });
    const g = await game(p); eq.equal(g.right, i, `"${w}" counts`); eq.equal(g.text, '', 'nothing stays in the field');
  }
}, () => ['input', 'compositionend'].forEach(n => addEventListener(n, e => e.stopImmediatePropagation(), true)));

// ---------- layout
// Everything a finger or an eye needs, on the screen that is open now.
const faults = (p, W) => p.evaluate(W => {
  const out = [], name = e => (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className ? '.' + String(e.className).split(' ')[0] : '')) + ' "' + (e.textContent || e.value || '').trim().slice(0, 18) + '"';
  const shown = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility != 'hidden' && s.opacity != 0 && !/inset\((50|100)%/.test(s.clipPath) && !/rect\(0/.test(s.clip); };   // clipped to nothing: words for screen readers
  const slides = e => { for (let q = e.parentElement; q && q != document.body; q = q.parentElement) if (/auto|scroll/.test(getComputedStyle(q).overflowX) && q.scrollWidth > q.clientWidth + 1) return q; };
  const wide = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
  if (wide > W + 1) out.push(`the page is ${wide} wide on a ${W} wide phone`);
  if (visualViewport.scale < .99) out.push('the page is shown zoomed out');
  for (const e of document.querySelectorAll('body *')) {
    if (!shown(e) || e.closest('.file input,[hidden]')) continue;
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (e.matches('button,textarea,select,summary,a[href],label.file,input:not([type=file])') && r.height < 39.5) out.push(`${name(e)} is ${Math.round(r.height)} high, a finger needs 40`);
    if (e.matches('input:not([type=file]),textarea,select') && parseFloat(s.fontSize) < 16) out.push(`${name(e)} has ${s.fontSize} text: iPhones zoom in below 16px`);
    if ((r.left < -1 || r.right > W + 1) && !slides(e)) out.push(`${name(e)} runs off the side (${Math.round(r.left)} to ${Math.round(r.right)})`);
    if (/hidden|clip/.test(s.overflowX) && e != document.body && e.scrollWidth > e.clientWidth + 1 && !e.matches('.file')) out.push(`${name(e)} is cut off`);
    if ([...e.childNodes].some(t => t.nodeType == 3 && t.data.trim()) && parseFloat(s.fontSize) < 12) out.push(`${name(e)} has ${s.fontSize} text, too small to read`);
  }
  return [...new Set(out)];
}, W);
const pageText = '今天下午，妈妈带我去超市买东西。\n超市里的人很多，我们买了苹果、牛奶和面包。\nA：你想喝什么？\nB：我想喝茶。';
const area = (p, a) => p.evaluate(a => document.querySelector(`[data-area=${a}]`)?.click(), a);       // Progress sits behind the points on a phone
const size = (p, n) => p.evaluate(n => document.querySelector(`[data-size="${n}"]`)?.click(), n);
const screens = {
  typing: async p => { await open(p, 1); },
  'wrong letters tip': async p => { await start(p); await piece(p, 'wo'); },
  options: async p => { if (await p.isVisible('#options')) await p.tap('#options'); },
  'a word': async p => { if (await p.isVisible('#options')) await p.tap('#options'); await p.tap('#sheet .c b'); await soon(p); },
  'very large text': async p => { await size(p, 2); await soon(p); },
  'long passage with pinyin': async p => { await size(p, 0); await open(p, 6); await p.tap('#pinyin'); },
  results: async p => { await p.tap('#pinyin'); await open(p, 1); await mode(p, 'letters'); await p.tap('#again'); await piece(p, 'x'); await p.fill('#box', ''); await piece(p, ''); await p.tap('#hint'); await piece(p, (await pinyin(p)).join('')); await p.waitForSelector('#end:not([hidden])'); await p.waitForTimeout(250); },
  'add a page': async p => { await open(p, 'mine'); },
  'text of a page': async p => { await p.tap('#paste'); await p.fill('#pagetitle', '去超市'); await p.fill('#pagetext', pageText); await p.waitForTimeout(350); },
  'my page': async p => { await p.tap('#make'); await soon(p); },
  progress: async p => { await area(p, 'me'); },
  games: async p => { await area(p, 'games'); }
};
for (const [w, h] of [[320, 568], [360, 640], [390, 760], [430, 840], [740, 360]])
  check(`${w}x${h}: fits, big enough to tap and read`, [w, h], async p => {
    const same = {};
    for (const [name, go] of Object.entries(screens)) {
      await go(p); await snap(p, `${w}-${name}`);
      const bad = await faults(p, w);
      if (name == 'results') { const [a, b, all] = await p.evaluate(() => { const r = document.getElementById('endh').getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; }); if (a < 0 || b > all) bad.push(`the heading is at ${Math.round(a)}, out of sight`); }
      for (const f of bad) (same[f] ||= []).push(name);
    }
    eq.ok(!Object.keys(same).length, Object.entries(same).map(([f, s]) => `${f}  [${s.join(', ')}]`).join('\n       '));
  }, '#box{font-size:15px!important}');

// ---------- run
(async () => {
  const browser = await chromium.launch(), t0 = Date.now(), todo = checks.filter(c => c.name.includes(only)); let failed = 0;
  const run = async c => {
    const pages = [], errors = [], fresh = async () => {
      const ctx = await browser.newContext(phone(...c.size)), p = await ctx.newPage(); pages.push(ctx);
      p.setDefaultTimeout(spoil ? 8000 : 20000); p.on('pageerror', e => errors.push('page error: ' + e.message)); p.on('dialog', d => d.dismiss());
      if (c.ios) { await p.addInitScript(iphone); await p.addInitScript(quiet); }
      await p.goto(url); if (spoil) typeof c.bad == 'string' ? await p.addStyleTag({ content: c.bad }) : await p.evaluate(c.bad);
      return p;
    };
    let wrong = '';
    try { await c.run(await fresh(), fresh); if (errors.length) throw Error(errors.join('\n       ')); } catch (e) { wrong = e.message.split('\n\n')[0] + (e.actual !== undefined && e.expected !== undefined && typeof e.actual != 'boolean' ? ` (got ${JSON.stringify(e.actual)}, wanted ${JSON.stringify(e.expected)})`.slice(0, 200) : ''); if (shots && !spoil) await pages.at(-1)?.pages()[0]?.screenshot({ path: path.join(shots, 'FAIL-' + c.name.replace(/[^\w-]+/g, '-').slice(0, 60) + '.png') }).catch(() => {}); }
    await Promise.all(pages.map(x => x.close().catch(() => {})));
    const good = spoil ? !!wrong : !wrong; if (!good) failed++;
    console.log(good ? 'ok   ' : 'FAIL ', c.name + (spoil ? good ? ': spoiled, and the check saw it' : ': spoiled, and the check saw nothing' : ''), wrong ? '\n       ' + wrong : '');
  };
  await Promise.all([0, 1, 2, 3].map(async () => { while (todo.length) await run(todo.shift()); }));
  await browser.close(); console.log(`${failed} failed, ${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(failed ? 1 : 0);
})();
