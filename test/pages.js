// A student's own page, from photo or text to practice, and back out again: check, edit, make, type, delete, link, copy.
// Usage: node test/pages.js      exit code 1 when a check fails
//   --page=<html file>  test another copy        --only=<text>  only the checks whose name holds the text
//   --break             spoil one line of the site for each check (its last argument) and see the check fail
const { chromium } = require('./nav'), http = require('http'), path = require('path'), fs = require('fs'), eq = require('node:assert/strict');
const flag = n => (process.argv.find(a => a.startsWith('--' + n + '=')) || '').slice(n.length + 3), only = flag('only'), spoil = process.argv.includes('--break');
const file = path.resolve(flag('page') || path.join(__dirname, '../index.html')), photo = n => path.join(__dirname, 'photos', n);
const KEY = 'hanzi-typing-v1', PAGES = 'hanzi-typing-pages', T = '今天下午，妈妈带我去超市买东西。\n超市里的人很多，我们买了苹果。', S = '我们今天下午去超市买东西，他说很好吃。';
const checks = [], check = (name, run, bad) => checks.push({ name, run, bad });

// ---------- the site, on a port of its own: links to a page only work on a web server
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const serve = bad => new Promise(ok => {
  let hit = false;
  const s = http.createServer((q, r) => fs.readFile(path.join(path.dirname(file), decodeURIComponent(new URL(q.url, 'http://x').pathname)), (e, d) => {
    if (e) return r.writeHead(404).end();
    const type = TYPE[path.extname(new URL(q.url, 'http://x').pathname)] || 'application/octet-stream';
    if (bad && /html|javascript/.test(type) && d.length < 2e6 || bad && /html/.test(type)) { const t = d.toString(); if (t.includes(bad[0])) { hit = true; d = t.replace(bad[0], () => bad[1]); } }
    r.writeHead(200, { 'content-type': type }).end(d);
  }));
  s.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}/${path.basename(file)}`, spoiled: () => hit, close: () => { s.closeAllConnections?.(); s.close(); } }));
});

// ---------- what a student does
const started = p => p.waitForFunction(() => document.readyState == 'complete' && window.Lesson && document.querySelector('.c'));
const area = (p, a) => p.evaluate(a => document.querySelector(`[data-area=${a}]`).click(), a);
const add = async p => { await area(p, 'mine'); if (await p.isHidden('#add')) await p.evaluate(() => [...document.querySelectorAll('#list button')].find(b => !b.dataset.id).click()); };
const write = async (p, text, title = '') => { await add(p); if (await p.isVisible('#paste')) await p.click('#paste'); await p.fill('#pagetitle', title); await p.fill('#pagetext', text); };
const make = async (p, text, title) => { await write(p, text, title); await p.click('#make'); await p.waitForSelector('.c.now'); };
const form = p => p.evaluate(() => { const $ = id => document.getElementById(id), on = !$('add').hidden; return { pick: on && !$('pick').hidden, reading: on && !$('check').hidden && !$('reading').hidden, open: on && !$('check').hidden && !$('form').hidden, text: $('pagetext').value, title: $('pagetitle').value }; });
const saved = (p, key = PAGES) => p.evaluate(k => JSON.parse(localStorage.getItem(k)) || [], key);
const heading = p => p.textContent('#name strong');
const place = p => p.evaluate(() => [document.querySelector('.c.now')?.dataset.i, document.querySelector('#list [aria-pressed=true]')?.dataset.id?.replace(/.*-/, '')].join(' in part '));
const han = s => [...s].filter(c => /\p{Script=Han}/u.test(c)).join('');
const sheet = p => p.evaluate(() => [...document.querySelectorAll('.c b span')].map(e => e.textContent).join(''));
// Types the open page to the end, character by character. Gives the accuracy
const typeAll = p => p.evaluate(() => {
  const $ = id => document.getElementById(id);
  for (let n = 0; n < 900 && $('end').hidden; n++) { const c = document.querySelector('.c.now b span'); if (!c) break; $('box').value = c.textContent; $('box').dispatchEvent(new InputEvent('input', { bubbles: true })); }
  return $('end').hidden ? 'not finished' : $('acc').textContent;
});
const allThree = async (p, what) => { for (const ex of ['copy', 'gaps', 'recall']) { await p.evaluate(ex => document.querySelector(`[data-ex=${ex}]`).click(), ex); eq.equal(await typeAll(p), '100%', `${what}, ${ex}`); } };
// A reader that answers at once, for checks that are about the page around it
const quickReader = (p, wait = 0) => p.evaluate(wait => { OCR.prepare = async () => {}; OCR.stop = () => {}; OCR.read = () => new Promise(ok => setTimeout(ok, wait, { lines: [{ text: '他们在图书馆看书。', score: .9, box: [.1, .1, .6, .05] }], turned: 0 })); }, wait);
const done = p => p.waitForFunction(() => document.getElementById('reading').hidden, null, { timeout: 60000 });
const linkOf = (title, text) => {                      // the same letters as sendLink in app.js
  const code = Buffer.from(title + '\n' + text, 'utf16le').swap16().toString('base64url'); let h = 2166136261;
  for (const c of code) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return '#page=' + code + '.' + h.toString(36).slice(-4).padStart(4, '0');
};
const copyFile = o => ({ name: 'copy.json', mimeType: 'application/json', buffer: Buffer.from(typeof o == 'string' ? o : JSON.stringify(o)) });
const load = async (p, o) => { await area(p, 'me'); const n = p.said.length; await p.setInputFiles('#loadcopy', copyFile(o)); await eq.doesNotReject(async () => { for (let i = 0; i < 100 && p.said.length == n; i++) await p.waitForTimeout(30); if (p.said.length == n) throw Error('no answer'); }, 'the page says something about the copy'); await p.waitForTimeout(80); };

// ---------- the checks
check('a photo becomes a page that can be corrected and typed to the end; the photo leaves the memory', async s => {
  const p = await s.open(); await area(p, 'mine'); await p.setInputFiles('#photo', photo('made-pinyin.jpg')); eq.ok((await form(p)).reading, 'the page shows that it reads'); await done(p);
  const f = await form(p); eq.match(f.title, /第五课/, 'title from the photo'); eq.match(f.text, /今天是星期六，我和朋友去学校旁边的饭店吃饭。/, 'text from the photo'); eq.ok(await p.isVisible('#pic'), 'the photo is beside the text');
  await p.fill('#pagetext', f.text + '\n我们下次再来。'); await p.click('#make'); await p.waitForSelector('.c.now'); eq.match(await heading(p), /第五课/);
  const [page] = await saved(p); eq.ok(page.text.endsWith('我们下次再来。'), 'the correction is kept'); eq.ok(han(page.text).startsWith(han(await sheet(p))), 'the sheet shows the text of the page');
  eq.deepEqual(await p.evaluate(() => [document.getElementById('pic').width]), [0], 'the picture is let go'); 
  // The reader stays 90 seconds for the next photo
  eq.ok(p.workers().length <= 2, 'no more than two readers'); await p.waitForTimeout(92000); eq.equal(p.workers().length, 0, 'the reader is let go');
  await allThree(p, 'page from a photo');
}, ["$('pic').width = $('pic').height = 0;", '']);

check('another screen, a new photo or a reload while a photo is read', async s => {
  const p = await s.open(); await quickReader(p, 900); await area(p, 'mine'); await p.setInputFiles('#photo', photo('real-label-small.jpg')); await area(p, 'learn'); await area(p, 'mine'); eq.ok((await form(p)).reading, 'still reading after a look at the passages');
  await area(p, 'learn'); await done(p); eq.ok(await p.isVisible('#home'), 'the student is not pulled away'); await area(p, 'mine'); eq.match((await form(p)).text, /图书馆/, 'the text waits'); await p.reload(); await started(p); await area(p, 'mine'); eq.match((await form(p)).text, /图书馆/, 'also after a reload');
  await p.click('#leave'); eq.ok((await form(p)).pick, 'Cancel leads back'); await quickReader(p, 5000); await p.setInputFiles('#photo', photo('real-label-small.jpg')); await p.click('#cancel'); eq.ok((await form(p)).pick, 'Cancel while reading leads back');
  await quickReader(p, 5000); await p.setInputFiles('#photo', photo('real-label-small.jpg')); await quickReader(p, 0);
  await p.evaluate(b => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], 'b.jpg', { type: 'image/jpeg' })); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, fs.readFileSync(photo('real-label-small.jpg')).toString('base64'));
  await done(p); eq.match((await form(p)).text, /图书馆/, 'a second photo while the first is read');
}, ['if (!unfinished()) closeForm();', 'closeForm();']);

check('what the student wrote is never lost without a question', async s => {
  const p = await s.open(); await quickReader(p); await write(p, T, '第三课'); await area(p, 'learn'); await area(p, 'mine'); eq.equal((await form(p)).text, T, 'after a look at another screen'); await p.waitForTimeout(350);
  await p.reload(); await started(p); await area(p, 'mine'); const f = await form(p); eq.deepEqual([f.text, f.title], [T, '第三课'], 'after a reload');
  p.answer = false; await p.setInputFiles('#photo2', photo('real-label-small.jpg')); await p.waitForTimeout(200); eq.equal((await form(p)).text, T, 'a photo asks first'); await p.click('#leave'); eq.equal((await form(p)).text, T, 'Cancel asks first'); eq.equal(p.said.length, 2);
  await p.evaluate(h => { location.hash = h; }, linkOf('别的', '你好，学校。')); await p.waitForFunction(() => !document.getElementById('work').hidden); await area(p, 'mine'); eq.equal((await form(p)).text, T, 'after a link was opened');
  await p.click('#make'); await p.waitForSelector('.c.now'); eq.equal(await heading(p), '第三课'); await add(p); eq.ok((await form(p)).pick, 'a finished page leaves nothing behind');
}, ["store(DRAFT, unfinished()", 'store(DRAFT, false']);

check('a table from Word or Excel arrives as text, although a picture comes with it', async s => {
  const p = await s.open(); await quickReader(p); await write(p, '');
  const paste = (text, name) => p.evaluate(([text, name]) => { const d = new DataTransfer(); if (text) d.setData('text/plain', text); d.items.add(new File([new Uint8Array(9)], name, { type: 'image/png' })); const e = new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }); document.getElementById('pagetext').dispatchEvent(e); return e.defaultPrevented; }, [text, name]);
  eq.equal(await paste('学校\txuéxiào\tschool', 'image.png'), false, 'the browser may paste the text'); eq.equal(await paste('', 'image.png'), true, 'a picture alone is a photo'); await done(p); eq.equal(await paste('课文.png', '课文.png'), true, 'the name of a copied file is no text');
}, ['HAN.test(t) && t != f.name', 'false']);

check('files that are no photo, and text without Chinese: the page says so and goes on', async s => {
  const p = await s.open(); await area(p, 'mine');
  for (const [name, x] of [['page.pdf', '%PDF-1.4 1 0 obj'], ['text.jpg', '今天下午'], ['empty.jpg', ''], ['photo.heic', '\0\0\0\x18ftypheic' + '\x07'.repeat(900)]]) {
    await p.setInputFiles(await p.isVisible('#pick') ? '#photo' : '#photo2', { name, mimeType: 'image/jpeg', buffer: Buffer.from(x) }); await done(p); eq.ok((await p.textContent('#note')).length > 30 && await p.isVisible('#note'), name + ': a message'); eq.ok((await form(p)).open && await p.isHidden('#shot'), name + ': the text can be typed');
  }
  for (const x of ['Hello, this is my page', 'nǐ hǎo', '，。！？', '123', '🙂', 'ひらがな', '𪚥']) { await p.fill('#pagetext', x); await p.waitForTimeout(330); eq.ok(await p.isDisabled('#make'), x); eq.ok((await p.textContent('#pageinfo')).length > 20, x + ': the page says why'); }
  await p.fill('#pagetext', '好'); await p.click('#make'); await p.waitForSelector('.c.now'); await allThree(p, 'one character');
}, ["$('pagetext').value.trim() ? all ?", '0 ? all ?']);

check('all kinds of text become a page with that text, and every page can be typed to the end', async s => {
  const p = await s.open(), kinds = {
    numbered: ['1. 学校很大。\n2) 老师很好。\n（3）再见！', '学校很大老师很好再见'], dialogue: ['A：你好吗？\nB: 我很好。', '你好吗我很好'], words: ['学校 xuéxiào school\r\n老师\tlǎoshī\tteacher', '学校老师'], mixed: ['I like 学校 and my 老师 (teacher).', '学校老师'], Traditional: ['我們去學校。老師說：「你們好！」', '我們去學校老師說你們好'],
    Japanese: ['私は学生です。', '私学生'], 'full width': ['ＨＳＫ３级，你好！', '级你好'], invisible: ['\u202e你\u200b好\u200d，学\ufeff校\0。', '你好学校'], emoji: ['你好👋🏽！我很高兴👨‍👩‍👧。', '你好我很高兴'], rare: ['龘和𠮷是汉字。', null], 'no marks': ['今天天气很好我们出去', '今天天气很好我们出去'], lines: [Array(60).fill('学校').join('\n'), '学校'.repeat(60)]
  };
  for (const [name, [text, want]] of Object.entries(kinds)) { await make(p, text); if (want) eq.equal(han(await sheet(p)), want, name); await allThree(p, name); }
  await write(p, S.repeat(1053)); await p.click('#make'); await p.waitForSelector('.c.now'); eq.equal((await saved(p))[0].text.length, 20007, '20,000 characters are kept'); eq.equal(await p.locator('#list [data-id]').count(), 8 + Object.keys(kinds).length, 'the long text has 8 parts'); eq.equal(await typeAll(p), '100%');
}, ['chars: [...(st.trad ? P.t : P.s)], pinyin: P.p,', 'chars: [...(st.trad ? P.t : P.s)].reverse(), pinyin: P.p,']);

check('HTML in text, title, link or copy stays text', async s => {
  const X = '<img src=x onerror="window.HACKED=1">', walk = async p => { for (const a of ['mine', 'book', 'games', 'me', 'learn']) { await area(p, a); await p.waitForTimeout(60); } eq.equal(await p.evaluate(() => [window.HACKED, document.querySelectorAll('img').length].join()), ',0'); };
  const p = await s.open(); await make(p, X + '<script>window.HACKED=1</script>你好', X); await walk(p);
  const q = await s.open(linkOf(X, X + '你好，学校。')); eq.equal(await q.locator('#edit').count(), 1, 'the link opens'); await walk(q);
  await load(q, { app: KEY, st: { id: X, book: { ['学校' + X]: { p: [X, X] }, 学校: { p: [X, X], left: 2, n: 1, at: 1 } }, game: { points: X, stars: { [X]: [5, 5, 5] }, days: { [X]: { p: 1 } } } }, pages: [{ id: 'my1', title: X, text: '你好', n: 1 }, { id: 'my2"' + X, title: 'x', text: '你好' }] }); await walk(q);
}, ["el('b', { lang: 'zh', textContent: title })", "el('b', { lang: 'zh', innerHTML: title })"]);

check('a link opens the page on another device, once, also when a chat program added something', async s => {
  const p = await s.open('', { permissions: ['clipboard-read', 'clipboard-write'] }); await make(p, T, '第三课'); await p.click('#link'); await p.waitForTimeout(150); const url = await p.evaluate(() => navigator.clipboard.readText()), L = url.slice(url.indexOf('#')); eq.equal(L, linkOf('第三课', T));
  const q = await s.open(L); eq.equal(await heading(q), '第三课'); eq.equal(han(await sheet(q)), han(T)); await typeAll(q);
  for (const l of [L, L + ')', L + '。', L + '&utm_source=chat', L.replace('=', '%3D'), L.replace('=', '%253D')]) { await q.goto('about:blank'); await q.goto(s.url + l); await started(q); eq.equal(await heading(q), '第三课', 'link ending in ' + l.slice(-12)); }
  eq.equal((await saved(q)).length, 1, 'one page, however often the link is opened'); eq.equal(q.said.length, 0);
  for (const l of [L.slice(0, -30), L.slice(0, -2), '#page=', linkOf('x', 'no Chinese')]) { const n = q.said.length; await q.goto('about:blank'); await q.goto(s.url + l); await started(q); eq.equal(q.said.length, n + 1, 'a cut link gives a message'); eq.ok(await q.isVisible('.c.now'), 'and the site goes on'); }
  const r = await s.open(linkOf('长', S.repeat(527))); eq.equal((await saved(r))[0].text.length, 10013, '10,000 characters in a link');
}, ['\\.([\\da-z]{4})/.exec(hash)', '\\.([\\da-z]{4})$/.exec(hash)']);

check('the site opens again where the student stopped: own page, gaps, from pinyin', async s => {
  for (const ex of ['copy', 'gaps', 'recall']) { const p = await s.open(); if (ex != 'gaps') await make(p, T, '第三课'); await p.evaluate(ex => document.querySelector(`[data-ex=${ex}]`).click(), ex); const was = await heading(p); await p.reload(); await started(p); eq.equal(await heading(p), was, ex); eq.equal(await p.getAttribute(`[data-ex=${ex}]`, 'aria-pressed'), 'true'); eq.equal(await typeAll(p), '100%'); }
}, ["$('work').hidden || kind == 'page' && !P", "$('work').hidden"]);

check('edit in the middle keeps the place; delete one, delete all; 60 pages', async s => {
  const p = await s.open(); await make(p, S.repeat(20), '长'); await p.evaluate(async () => { document.querySelectorAll('#list [data-id]')[1].click(); await new Promise(r => setTimeout(r, 60)); for (let n = 0; n < 5; n++) { const b = document.getElementById('box'); b.value = document.querySelector('.c.now b span').textContent; b.dispatchEvent(new InputEvent('input', { bubbles: true })); } }); await p.waitForTimeout(60); const at = await place(p); eq.equal(at, '5 in part 2');
  await p.click('#edit'); await p.click('#leave'); eq.equal(await place(p), at, 'Edit and Cancel'); await p.click('#edit'); await p.fill('#pagetitle', '新名'); await p.click('#make'); eq.deepEqual([await place(p), await heading(p)], [at, '新名'], 'a new title'); await p.click('#edit'); await p.fill('#pagetext', S); await p.click('#make'); eq.equal(await place(p), '0 in part 1', 'a much shorter text'); eq.equal((await saved(p)).length, 1);
  p.answer = false; await p.click('#del'); eq.equal((await saved(p)).length, 1, 'answer no'); p.answer = true;
  await p.evaluate(([k, S]) => localStorage.setItem(k, JSON.stringify(Array.from({ length: 60 }, (_, i) => ({ id: 'my' + (100 + i), title: 'L' + i, text: S.repeat(1 + i % 12), n: i % 7 + 1 })))), [PAGES, S]); await p.reload(); await started(p); await area(p, 'mine');
  eq.equal(await p.locator('[data-id="my106-7"]').count(), 0, 'no card for a part that is gone'); await p.evaluate(() => document.querySelector('[data-id="my106-1"]').click()); await p.waitForTimeout(60); eq.equal(await heading(p), 'L6'); for (let n = 0; n < 60; n++) await p.evaluate(async () => { document.getElementById('del').click(); const b = document.querySelector('#list [data-id]'); if (b) { b.click(); await new Promise(r => setTimeout(r)); } }); eq.equal((await saved(p)).length, 0); eq.ok((await form(p)).pick, 'all deleted: the page to add one');
}, ['practise(again ? P.id :', 'practise(0 ? P.id :']);

check('a copy brings everything to another device, twice does no harm, a damaged one changes nothing', async s => {
  const p = await s.open(); await make(p, T, '第三课'); await typeAll(p); const points = (await saved(p, KEY)).game.points; await area(p, 'me'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#savecopy')]), text = fs.readFileSync(await d.path(), 'utf8');
  const q = await s.open(); await make(q, '你好，学校。', '自己的'); const both = async why => { eq.deepEqual((await saved(q)).map(x => x.title).sort(), ['第三课', '自己的'].sort(), why); eq.equal((await saved(q, KEY)).game.points, points, why); };
  await load(q, text); await both('loaded'); await load(q, text); await both('twice'); q.answer = false; await load(q, { ...JSON.parse(text), pages: [] }); await both('answer no'); q.answer = true;
  for (const x of ['', 'hello', 'null', '{"a":1}', text.slice(0, -20), { app: KEY }, { app: KEY, st: {} }, { app: KEY, st: {}, pages: 'x' }, ' '.repeat(2.1e7)]) { await load(q, x); await both('damaged: ' + JSON.stringify(x).slice(0, 40)); }
  await load(q, { app: KEY, st: {}, pages: [{ id: 'my1', title: { toString: 1 }, text: '你好' }, { id: 'my1', title: 'again', text: '你好' }, { id: 'my2', title: 'none', text: 'abc' }, null, 7] }); eq.equal((await saved(q)).length, 3, 'only the good page of a strange copy'); await area(q, 'mine'); await q.click('#list [data-id]'); eq.equal(await heading(q), '你好');
}, ['tidyPages([...more, ...pages])', 'more']);

check('storage blocked or full: a clear message, and the page works', async s => {
  const p = await s.open('', {}, () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } })); await make(p, T, '第三课'); eq.equal(p.said.length, 1, 'blocked: a message'); await allThree(p, 'blocked'); await area(p, 'learn'); await area(p, 'mine'); eq.equal(await heading(p), '第三课', 'the page is there until the site closes');
  const q = await s.open(); await make(q, T, '旧的'); await q.evaluate(() => { for (let n = 5200000; n > 5; n >>= 1) try { localStorage.setItem('x' + n, 'x'.repeat(n)); } catch {} }); await make(q, S.repeat(20), '新的'); eq.equal(q.said.length, 1, 'full: a message'); eq.equal(await typeAll(q), '100%'); eq.deepEqual((await saved(q)).map(x => x.title), ['旧的'], 'the old page is still saved');
}, ['if (!savePages()) alert(', 'if (0) alert(']);

// ---------- run
(async () => {
  const browser = await chromium.launch(), t0 = Date.now(), todo = checks.filter(c => c.name.includes(only)); let failed = 0;
  const run = async c => {
    const s = await serve(spoil && c.bad), all = [], odd = [];
    s.open = async (hash = '', opt = {}, init) => {
      const ctx = await browser.newContext({ serviceWorkers: 'block', ...opt }), p = await ctx.newPage(); all.push(ctx); Object.assign(p, { said: [], answer: true }); p.setDefaultTimeout(spoil ? 6000 : 20000);
      p.on('pageerror', e => odd.push('page error: ' + e.message)); p.on('request', r => /^(http|ws)/.test(r.url()) && !r.url().startsWith('http://127.0.0.1') && odd.push('asks another host: ' + r.url().slice(0, 80)));
      p.on('dialog', d => { p.said.push(d.message()); (p.answer ? d.accept() : d.dismiss()).catch(() => {}); });
      if (init) await p.addInitScript(init); await p.goto(s.url + hash); await started(p); return p;
    };
    let wrong = ''; try { await c.run(s); if (odd.length) throw Error(odd.join('\n       ')); } catch (e) { wrong = [e.message.split('\n').slice(0, 4).join(' '), ...odd].join('\n       ').slice(0, 500); }
    if (spoil && !s.spoiled()) wrong = '';                // the line to spoil is not in the site any more
    await Promise.all(all.map(x => x.close().catch(() => {}))); s.close();
    const good = spoil ? !!wrong : !wrong; if (!good) failed++;
    console.log(good ? 'ok   ' : 'FAIL ', c.name + (spoil ? good ? ': spoiled, and the check saw it' : s.spoiled() ? ': spoiled, and the check saw nothing' : ': the line to spoil is gone' : ''), wrong && !(spoil && good) ? '\n       ' + wrong : '');
  };
  await Promise.all([0, 1, 2].map(async () => { while (todo.length) await run(todo.shift()); }));
  await browser.close(); console.log(`${failed} failed, ${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(failed ? 1 : 0);
})();
