// The core of the site in Chromium, typed with a Chinese keyboard (IME). Usage: node test/browser.js [--only=<text>] [--break]
// --break spoils the page once for each damage named under a check, and wants to see that check fail.
// A slow machine is not a bug: checks wait for a state, never for a time. Texts may change: checks look at numbers, not at words.
const { chromium } = require('./nav'), eq = require('node:assert/strict'), fs = require('fs'), http = require('http'), path = require('path'), { isDeepStrictEqual } = require('util');
global.window = {}; require('../passages.js');
const { PASSAGES } = window, { plain, HAN } = require('../engine.js'), Progress = require('../progress.js');
const root = path.join(__dirname, '..'), breaking = process.argv.includes('--break'), only = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7);
const PATIENCE = breaking ? 6000 : 20000;

// ---------- helpers
// Waits until get() gives what is wanted (a value or a pattern)
async function same(get, want, what = '') {
  for (const end = Date.now() + PATIENCE; ;) {
    const got = await get();
    if (want instanceof RegExp ? want.test(got) : isDeepStrictEqual(got, want)) return got;
    if (Date.now() > end) throw Error(`${what} is ${JSON.stringify(got)}, should be ${want instanceof RegExp ? want : JSON.stringify(want)}`);
    await new Promise(r => setTimeout(r, 20));
  }
}
const says = (p, sel, want) => same(async () => (await p.locator(sel).first().textContent()).trim(), want, sel);
const state = p => p.evaluate(() => {
  const $ = id => document.getElementById(id), all = [...$('sheet').children];
  return { pos: all.findIndex(c => c.classList.contains('now')), miss: +$('miss').textContent, box: $('box').value, wrong: $('box').classList.contains('wrong'),
    tip: !!document.querySelector('#msg button'), end: !$('end').hidden && !$('work').hidden, text: all.map(c => c.className == 'br' ? '\n' : c.querySelector('b').textContent).join('') };
});
const is = (p, want) => same(async () => { const s = await state(p); return Object.fromEntries(Object.keys(want).map(k => [k, s[k]])); }, want, 'the typing sheet');
// Small screens keep some buttons behind "Options"
const option = async (p, sel) => { if (!await p.isVisible(sel)) await p.click('#options'); await p.click(sel); };

// A Chinese keyboard: the letters stand underlined in the field until a character is picked
async function keyboard(p) {
  const s = await p.context().newCDPSession(p);
  const half = t => s.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length });
  const pick = async out => { await s.send('Input.insertText', { text: out }); await p.evaluate(() => new Promise(r => setTimeout(r))); };
  return { half, pick, async type(letters, out) { await p.focus('#box'); await half(letters[0]); await half(letters); await pick(out); } };
}
// Types what is still to be typed, one empty stretch after the other
async function typeRest(p, k) {
  const parts = await p.evaluate(() => {
    const out = []; let last = -2;
    [...document.querySelectorAll('#sheet > *')].forEach((c, i) => {
      if (c.matches('.br, .done, .given')) return;
      const z = c.querySelector('b').textContent; if (i > last + 1) out.push(''); out[out.length - 1] += z; last = i;
    });
    return out.filter(z => /\p{Script=Han}/u.test(z));
  });
  for (const z of parts) await k.type('zi', z);
  await is(p, { end: true });
}
// The end screen against the rules in progress.js. Returns the state of the game after it.
async function ended(p, game, e) {
  await is(p, { end: true });
  game = { ...game, seals: { open: 1, ...game.seals } };      // the first seal comes while the student types
  const { state: next, won } = Progress.add(game, e), names = list => list.map(x => x.en).join(), all = [...Progress.SEALS, ...Progress.RANKS];
  await same(async () => {
    const [stars, points, sum, news] = await p.evaluate(() => { const $ = s => document.querySelector(s); return [$('#five').hidden ? 0 : parseInt($('#five [role=img]').getAttribute('aria-label')), parseInt($('#won .plus').textContent), $('#status b').textContent.replace(/,/g, ''), $('#won').textContent]; });
    return { stars, points, sum: +sum, news: names(all.filter(x => news.includes(': ' + x.en))) };
  }, { stars: won.stars, points: won.points, sum: next.points, news: names([...won.seals, ...(won.rank ? [won.rank] : [])]) }, 'the end screen');
  return next;
}
const missed = p => p.evaluate(() => +(/\d+$/.exec(document.querySelector('[data-area=book]').textContent) || [0])[0]);
async function paste(p, title, text) {
  await p.click('[data-area=mine]'); await p.click('#paste'); await p.fill('#pagetitle', title); await p.fill('#pagetext', text);
}

// ---------- the checks: name, options for the browser, what to do, damages [file, old, new]
const checks = [], check = (name, opt, test, ...damages) => checks.push({ name, opt, test, damages });
const A = PASSAGES[0], count = s => [...s].filter(c => HAN.test(c)).length;
const PAGE = '今天天气很好。\n我们去公园玩。';
// Two days of work, by the same rules as the page
const history = () => {
  let game = {};
  for (const [ago, id, slips] of [[2, '1-1', 0], [1, '1-2', 1], [1, '2-1', 9]]) game = Progress.add(game, { kind: 'page', id, ex: 0, total: 60, slips, run: 60 - slips }, Date.now() - ago * 864e5).state;
  return { 'hanzi-typing-v1': { game, id: '1-3', best: { '1-1': 31, '2-1': 44 }, book: { 苹果: { p: ['píng', 'guǒ'], left: 2, n: 1, at: 1 } } }, 'hanzi-typing-pages': [{ id: 'my5', title: '公园', text: PAGE, n: 1 }] };
};
const status = p => p.evaluate(() => document.getElementById('status').textContent);

check('Chinese keyboard: half-typed pinyin is not a mistake', {}, async ({ p, k }) => {
  await p.focus('#box');
  for (const t of ['w', 'wo', 'wo j', 'wo jia']) { await k.half(t); await is(p, { pos: 0, miss: 0, wrong: false, tip: false, box: t }); }
  await k.pick('我家'); await is(p, { pos: 2, miss: 0, wrong: false, tip: false, box: '' });
}, ['app.js', 'if (!composing || st.letters) readBox()', 'composing = false; readBox()'],
['app.js', 'Sound.on = st.sound; fit();', "Sound.on = st.sound; fit(); new Image().src = 'https://example.com/a.png';"], ['app.js', 'Sound.on = st.sound; fit();', "Sound.on = st.sound; fit(); setTimeout(() => { throw Error('spoiled') });"]);

check('a wrong pick is one mistake; then type it again, with or without deleting', {}, async ({ p, k }) => {
  await k.type('wo', '握'); await is(p, { pos: 0, miss: 1, wrong: true });
  await k.type('wo', '我'); await is(p, { pos: 1, miss: 1, wrong: false, box: '' });
  await k.type('jia', '加'); await is(p, { pos: 1, miss: 2, wrong: true });
  await p.keyboard.press('Backspace'); await is(p, { box: '' }); await k.type('jia', '家'); await is(p, { pos: 2, miss: 2, wrong: false, box: '' });
}, ['app.js', 'if (wrong && fresh.length > wrong.length', 'if (false && fresh.length > wrong.length'], ['engine.js', "this.misses[this.pos] = (this.misses[this.pos] || 0) + 1", 'this.misses[this.pos] = 1; this.pos++']);

check('a whole sentence at once: with, with other and without punctuation', {}, async ({ p, k }) => {
  await k.type('wo jia', '我家有四口人，爸爸、妈妈、哥哥和我。'); await is(p, { pos: A.s.indexOf('爸爸是'), miss: 0, box: '' });
  await k.type('ba ba', '爸爸是医生,妈妈是老师.'); await is(p, { pos: A.s.indexOf('哥哥在'), miss: 0, box: '' });
  await k.type('ge ge', '哥哥在北京上大学我很爱我的家'); await is(p, { end: true }); await says(p, '#acc', '100%');
}, ['engine.js', "b = b.replace(/^[^\\p{L}\\p{Script=Han}]+/u, '');", '']);

check('pinyin letters: a wrong try is one mistake however many keys, then to the end', {}, async ({ p }) => {
  await option(p, '#letters'); await p.focus('#box');
  await p.keyboard.type('xyz'); await is(p, { pos: 0, miss: 1, wrong: true });
  for (let i = 0; i < 3; i++) await p.keyboard.press('Backspace');
  await p.keyboard.type('wojia'); await is(p, { pos: 2, miss: 1, wrong: false, box: '' });
  await p.keyboard.type(A.p.slice(2).map(plain).join('')); await is(p, { end: true, miss: 1 });
  await says(p, '#acc', Math.round(100 * count(A.s) / (count(A.s) + 1)) + '%');
}, ['engine.js', "state === 'wrong' && this.state !== 'wrong'", "state === 'wrong'"]);

check('no Chinese keyboard: a tip, no mistake, and one tap to pinyin letters', {}, async ({ p }) => {
  await p.focus('#box'); await p.keyboard.type('wo'); await is(p, { pos: 0, miss: 0, wrong: false, tip: true });
  await p.click('#msg button:has-text("letters")'); await is(p, { box: '', tip: false });
  await p.keyboard.type('wojia'); await is(p, { pos: 2, miss: 0 });
}, ['app.js', "textContent: 'type pinyin letters', onclick: () => setLetters(true)", "textContent: 'type pinyin letters'"], ['engine.js', "state = han ? 'wrong' : 'latin'", "state = 'wrong'"]);

check('all three exercises to the end: stars, points and seals by the rules', {}, async ({ p, k }) => {
  const all = count(A.s), e = { kind: 'page', id: A.id };
  await k.type('wo', '握'); await is(p, { wrong: true }); await k.type('wo', '我'); await is(p, { pos: 1 }); await p.click('#hint');      // a mistake and a hint
  await k.type('jia', A.s.slice(1));
  let game = await ended(p, {}, { ...e, ex: 0, total: all, slips: 2, run: all - 2 }), run = all - 2;
  for (const [ex, name] of [[1, 'gaps'], [2, 'recall']]) {
    await p.click(`#up[data-ex=${name}]`); await p.waitForSelector(`#exercises [data-ex=${name}][aria-pressed=true]`, { state: 'attached' }); await is(p, { end: false });
    const [holes, seen] = await p.evaluate(() => { const show = c => getComputedStyle(c.querySelector('b span')).visibility == 'visible', all = [...document.querySelectorAll('#sheet .hole')]; return [all.length, all.filter(show).length + '/' + [...document.querySelectorAll('#sheet .given')].filter(c => !show(c)).length]; });
    eq.ok(holes > 5 && holes < all + 1, holes + ' empty squares'); eq.equal(seen, '0/0', 'empty squares must be empty and the others not');
    await typeRest(p, k); run += holes;
    game = await ended(p, game, { ...e, ex, total: holes, slips: 0, run });
  }
  const n = game.stars[A.id].reduce((a, b) => a + b); const card = () => says(p, `[data-id="${A.id}"]`, new RegExp(`\\b${n} of 15\\b`)); await card();
  await p.reload(); await card(); await says(p, '#status b', String(game.points));
}, ['app.js', 'slips: ix.length, run', 'slips: typer.mistakes, run'], ['progress.js', 'slips === 1 || r >= .95 ? 4', 'slips < 3 ? 3'], ['style.css', '.c.hole:not(.done):not(.show) b span{visibility:hidden}', ''], ['app.js', 'record) st.best[P.id] = s.cpm;\n  save();', 'record) st.best[P.id] = s.cpm;']);

check('missed words are saved, practised and cleared', {}, async ({ p, k }) => {
  const left = n => same(() => missed(p), n, 'the number of missed words');
  await p.click('#hint'); await k.type('wo', A.s); await is(p, { end: true }); await says(p, '#missed span span', '我'); await left(1);
  await p.click('#drill'); await is(p, { text: '我，我，我。', end: false }); await k.type('wo', '我我我'); await is(p, { end: true }); await left(1);
  await p.reload(); await left(1); await p.click('[data-area=book]'); await is(p, { text: '我，我。', end: false });
  await k.type('wo', '我，我'); await is(p, { end: true }); await left(0); await p.click('[data-area=book]'); await p.waitForSelector('#empty:not([hidden])');
}, ['engine.js', 'else if (old && !--old.left) delete out[r.z];', ''], ['engine.js', 'const typed = all.filter(i => typer.asked[i] && (i < typer.pos || bad(i)));', 'const typed = all.filter(i => typer.misses[i]);']);

check('a stopped exercise goes on after a reload', {}, async ({ p, k }) => {
  await k.type('wo', A.s.slice(0, 8)); await k.type('ba', '八'); await is(p, { pos: 8, miss: 1 });
  await p.reload(); await is(p, { pos: 8, miss: 1, box: '' });
  await typeRest(p, k); await says(p, '#acc', Math.round(100 * count(A.s) / (count(A.s) + 1)) + '%');
  // The gaps must be the same ones, also in the second round
  await p.click('[data-ex=gaps]'); await is(p, { end: false }); await p.click('#again');
  const holes = () => p.$$eval('#sheet .hole', all => all.map(c => c.dataset.i).join()), before = await holes();
  const first = await p.$eval('#sheet .now', c => c.querySelector('b').textContent); await k.type('zi', first); const { pos } = await state(p);
  await p.reload(); await is(p, { pos, miss: 0 }); eq.equal(await holes(), before);
}, ['app.js', 'ms: Math.round(elapsed()) };\n  save();', 'ms: Math.round(elapsed()) };'], ['app.js', 'if (back) round = Number.isInteger(old.round) ? old.round : 0;', '']);

check('Traditional: other characters, same place', {}, async ({ p, k }) => {
  const P = PASSAGES.find(x => x.level == 6), at = [...P.t].findIndex((c, i) => c != P.s[i]);
  await p.click('[data-area="6"]'); await is(p, { text: P.s }); await option(p, '#trad'); await is(p, { text: P.t }); await says(p, '#list [aria-pressed=true] b', P.titleT);
  await k.type('zi', P.t.slice(0, at)); await k.type('zi', P.s[at]); await is(p, { pos: at, miss: 1, wrong: true });
  await k.type('zi', P.t[at]); await is(p, { wrong: false, miss: 1 }); const { pos } = await state(p);
  await option(p, '#simp'); await is(p, { text: P.s, pos, miss: 1 }); await p.reload(); await is(p, { text: P.s, pos });
}, ['app.js', '[...(st.trad ? P.t : P.s)], pinyin', '[...P.s], pinyin'], ['app.js', 'const run = typer.done ? null : { pos: typer.pos', 'const run = typer.done ? null : { pos: 1']);

check('phone: an own page from pasted text to the end', { viewport: { width: 390, height: 700 }, isMobile: true, hasTouch: true }, async ({ p, k }) => {
  await paste(p, '公园', PAGE); await says(p, '#pageinfo', /^12 /); await p.click('#make'); await is(p, { text: PAGE });
  await typeRest(p, k); await ended(p, {}, { kind: 'page', id: 'my1-1', ex: 0, own: true, total: 12, slips: 0, run: 12 });
  await says(p, '#list [data-id]', /公园.*\b5 of 15\b/);
  await p.reload(); await is(p, { text: PAGE }); await says(p, '#list [data-id]', /公园.*\b5 of 15\b/);
  eq.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page is wider than the phone');
}, ['app.js', 'own: page && !!P.own', 'own: false'], ['app.js', 'store(PAGES, bare())', 'store(PAGES, [])']);

check('both games start, count and stop', {}, async ({ p, k }) => {
  const stopped = async () => { await p.click('#gquit'); await says(p, '#gright', /^[01]$/); await p.click('#gother'); await p.waitForSelector('#gmenu:not([hidden])'); await same(() => p.evaluate(() => document.getElementById('stage').childElementCount + document.body.className), '0'); };
  await p.click('[data-area=games]'); await p.locator('#glist button').nth(0).click();
  await k.half('zi'); await k.pick(await p.locator('.g-word:not(.g-hit) .g-face').first().textContent()); await says(p, '.g-count b', '1'); await stopped();
  await p.locator('#glist button').nth(1).click(); await says(p, '.g-choice b', /./); await p.keyboard.press('1'); await p.waitForSelector('.g-choice.g-yes'); await stopped();
  await p.click('[data-area=learn]'); await k.type('wo', '我'); await is(p, { pos: 1, miss: 0 });
}, ['app.js', "document.body.classList.remove('playing');", ''], ['games.js', 'g.note(d.w, true);', '']);

check('the progress page shows what was done', { saved: history() }, async ({ p }) => {
  const g = Progress.clean(history()['hanzi-typing-v1'].game), r = Progress.rank(g.points), n = Object.keys(g.seals).length;
  await p.click('#status'); await says(p, '#rank h2', r.en); await says(p, '#rank p', new RegExp(`\\b${g.points} `)); await says(p, '#calendar h3', /^2 /); await says(p, '#daily p', /^0 .*\b100\b/);
  await same(() => p.locator('.month .full').count(), 2, 'full days'); await same(() => p.$$eval('#numbers b', all => all.map(b => b.textContent)), ['180', `${5 + 4 + 2} of ${PASSAGES.length * 15}`, '44', '60'], 'the numbers');
  await says(p, '#sealsh', new RegExp(`\\b${n} .*\\b${Progress.SEALS.length}$`)); await same(() => p.locator('#seals li:not(.off)').count(), n, 'seals');
  await p.click('#daily button >> nth=0'); await says(p, '#daily p', /^0 .*\b50\b/); await p.reload(); await says(p, '#status .today', /^0 .*\b50\b/); await says(p, '#status b >> nth=1', '2');
}, ['progress.js', 'n++; since++;', 'n += 2;'], ['app.js', 'G.days[today].ok = true; save();', 'G.days[today].ok = true;']);

check('a saved copy brings everything to another device', { saved: history() }, async ({ p, open }) => {
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#status').then(() => p.click('#savecopy'))]), copy = fs.readFileSync(await d.path());
  const other = await open({ saved: null }), q = other.p, give = buffer => q.setInputFiles('#loadcopy', { name: 'copy.json', mimeType: 'application/json', buffer });
  await q.click('[data-area=me]'); await give(Buffer.from('{"app":"other"}')); await same(() => other.said.length, 1, 'messages'); await says(q, '#status b', '0');
  await give(copy); await same(() => status(q), await status(p), 'the status'); await q.reload(); await same(() => status(q), await status(p), 'the status after a reload');
  await same(() => missed(q), 1, 'missed words'); await q.click('[data-area=mine]'); await q.click('#list [data-id]'); await is(q, { text: PAGE });
}, ['app.js', 'pages = tidyPages([...more, ...pages]);', ''], ['app.js', 'st = copy; pages', 'pages']);

check('a page sent as a link opens elsewhere, a cut link is refused', { web: true, permissions: ['clipboard-read', 'clipboard-write'] }, async ({ p, open }) => {
  await paste(p, '公园', PAGE); await p.click('#make'); await p.click('#link');
  const link = await same(() => p.evaluate(() => navigator.clipboard.readText()), /#page=/, 'the clipboard'), b = await open({ url: link }), c = await open({ url: link.slice(0, -9) + link.slice(-5) });
  await is(b.p, { text: PAGE }); await says(b.p, '#list [data-id] b', '公园'); eq.ok(!b.p.url().includes('#')); await b.k.type('jin tian', '今天'); await is(b.p, { pos: 2, miss: 0 });
  await same(() => c.said.length, 1, 'messages'); await is(c.p, { text: A.s });
}, ['app.js', 'sign == check(code)', 'true'], ['app.js', "page.title + '\\n' + page.text)", 'page.title + page.text)']);

check('the current character stays above the typing bar in a long passage', { viewport: { width: 700, height: 560 } }, async ({ p }) => {
  await p.click('[data-area="6"]'); await option(p, '#letters'); await p.focus('#box');
  const P = PASSAGES.find(x => x.level == 6), n = P.s.length * .6 | 0; await p.keyboard.type(P.p.slice(0, n).map(plain).join(''));
  await same(() => p.evaluate(n => { const c = document.querySelector('#sheet .now'), r = c.getBoundingClientRect(); return c.dataset.i >= n && r.top >= 0 && r.bottom <= document.getElementById('bar').getBoundingClientRect().top; }, n), true, 'in sight');
  eq.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page is wider than the window');
}, ['app.js', 'if (typer.pos != before) { seeNow();', 'if (typer.pos != before) {']);

// ---------- run them
const server = http.createServer((q, r) => fs.readFile(path.join(root, path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/\/$/, '/index.html')), (err, data) =>
  err ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css' }[path.extname(q.url)] || (q.url.endsWith('/') ? 'text/html; charset=utf-8' : 'application/octet-stream') }).end(data)));

async function run(b, { opt, test }, damage) {
  const errors = [], others = [], all = [], web = `http://127.0.0.1:${server.address().port}/`;
  // One person with a fresh browser
  const open = async more => {
    const { web: online, saved, url, ...o } = { viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', ...opt, ...more }, c = await b.newContext(o); all.push(c);
    const p = await c.newPage(), said = [];
    p.setDefaultTimeout(PATIENCE); p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => { said.push(d.message()); d.accept().catch(() => {}); });
    c.on('request', r => { if (!/^(file|data|blob):/.test(r.url()) && !r.url().startsWith(web)) others.push(r.url()); });
    await c.route(u => /^http/.test(u.protocol) && !u.href.startsWith(web), r => r.abort());
    if (damage) await c.route('**/' + damage[0], r => {
      const old = fs.readFileSync(path.join(root, damage[0]), 'utf8'), body = old.replace(damage[1], () => damage[2]);
      if (body == old) errors.unfit = true;
      return r.fulfill({ contentType: /css$/.test(damage[0]) ? 'text/css' : 'text/javascript; charset=utf-8', body });
    });
    const home = online ? web : 'file://' + root + '/';
    if (saved) {      // not with an init script: then Chromium can lose what the page saved just before a reload
      await p.goto(home + 'package.json'); await p.evaluate(all => { for (const k in all) localStorage.setItem(k, JSON.stringify(all[k])); }, saved);
    }
    await p.goto(url || home + 'index.html');
    return { p, said, open, k: await keyboard(p) };
  };
  let bad = '';
  try { await test(await open()); } catch (e) { bad = e.message.split('\n').slice(0, 4).join(' '); }
  await Promise.all(all.map(c => c.close().catch(() => {})));
  return errors.unfit ? 'UNFIT' : errors.length ? 'page error: ' + errors[0] + (bad && '. ' + bad) : bad || (others.length ? 'asked another host: ' + others[0] : '');
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const b = await chromium.launch(), start = Date.now(), jobs = checks.filter(c => c.name.includes(only)).flatMap(c => breaking ? c.damages.map(d => [c, d]) : [[c]]);
  let failed = 0; const total = jobs.length;
  await Promise.all([1, 2, 3, 4].map(async () => {
    while (jobs.length) {
      const [c, d] = jobs.shift(), t = Date.now(), bad = await run(b, c, d), ok = d ? bad && bad != 'UNFIT' : !bad;
      if (!ok) failed++;
      const what = d ? `${d[0]}: "${d[1].slice(0, 50).replace(/\n/g, ' ')}" ${bad == 'UNFIT' ? 'is not in the file any more: write a new damage' : bad ? 'spoiled, caught: ' + bad.slice(0, 150) : 'spoiled, NOT caught'}` : bad;
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${c.name} (${((Date.now() - t) / 1000).toFixed(1)} s)${what ? '\n       ' + what : ''}`);
    }
  }));
  await b.close(); server.close(); server.closeAllConnections();
  console.log(`${total - failed} of ${total} ${breaking ? 'damages caught' : 'checks passed'} in ${((Date.now() - start) / 1000).toFixed(0)} s`);
  process.exit(failed ? 1 : 0);
})();
