// Checks what you give to others: dist/chinese-typing.html and dist/site. Run "npm run bundle" first.
// Usage: node test/release.js [another folder with the same two things]
// It uses both the way a student does, takes the internet away, and puts a new release over the old one.
const { chromium } = require('./nav'), eq = require('node:assert/strict'), http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm'), zlib = require('zlib');
const { execFile } = require('child_process'), { pathToFileURL } = require('url');
const root = path.join(__dirname, '..'), dist = path.resolve(process.argv[2] || path.join(root, 'dist')), PHOTO = 'real-book-lines.jpg', WAIT = 30000;
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'release-')); process.on('exit', () => fs.rmSync(temp, { recursive: true, force: true }));
const sleep = ms => new Promise(r => setTimeout(r, ms)), read = f => fs.readFileSync(f, 'utf8');
const walk = (dir, at = '') => fs.readdirSync(path.join(dir, at), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(dir, at + e.name + '/') : [at + e.name]).sort();
const same = (a, b, what) => eq.ok(a.equals ? a.equals(b) : a === b, what + ' is not the same as in the project. Run "npm run bundle" again');

let failed = 0; const began = Date.now();
async function check(name, f) {
  const t = Date.now(); let why, more;
  try { more = await f(); } catch (e) { why = e.message.replace(/\s+/g, ' ').slice(0, 400); failed++; }
  console.log(`${why ? 'FAIL' : 'ok  '} ${name}${why ? '\n     ' + why : more ? ` (${more})` : ''}, ${((Date.now() - t) / 1000).toFixed(1)} s`);
}

// ---------- the files
function zipFiles(z) {
  const out = {}; let at = z.readUInt32LE(z.length - 6);
  for (let n = z.readUInt16LE(z.length - 12); n--;) {
    const size = z.readUInt32LE(at + 20), name = z.readUInt16LE(at + 28), from = z.readUInt32LE(at + 42), data = from + 30 + z.readUInt16LE(from + 26);
    out[z.toString('utf8', at + 46, at + 46 + name)] = zlib.inflateRawSync(z.subarray(data, data + size)); at += 46 + name;
  }
  return out;
}
function files() {
  const site = path.join(dist, 'site'), list = walk(site);
  for (const f of list) if (f != 'sw.js') same(fs.readFileSync(path.join(site, f)), fs.readFileSync(path.join(root, f)), f);
  const [now, own] = [site, root].map(d => read(path.join(d, 'sw.js')).split('\n'));
  same(now.slice(2).join('\n'), own.slice(2).join('\n'), 'sw.js');
  eq.match(now[0], /^const VERSION = '[0-9a-f]{12}';$/); eq.match(now[1], /^const READER = '[0-9a-f]{12}';$/); eq.notEqual(now[0].split("'")[1], now[1].split("'")[1]);
  const zip = path.join(dist, 'chinese-typing-site.zip');
  if (fs.existsSync(zip)) { const z = zipFiles(fs.readFileSync(zip)); eq.deepEqual(Object.keys(z).sort(), list); for (const f of list) eq.ok(z[f].equals(fs.readFileSync(path.join(site, f))), f + ' is not the same in the zip file'); }
  // The licences ask for this
  for (const [f, words] of [['ocr/LICENSES.txt', /END OF TERMS AND CONDITIONS[^]*|Permission is hereby granted/], ['vendor/figtree-LICENSE.txt', /SIL OPEN FONT LICENSE Version 1\.1/], ['vendor/pinyin-pro.js', /Permission is hereby granted/], ['CREDITS.md', /CC BY-SA 4\.0/]]) eq.match(read(path.join(site, f)), words, f);
  return list.length + ' files';
}

// ---------- a plain web server with the site in a sub-folder
async function serve(dir) {
  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' }, s = { dir, asked: {}, missing: [] };
  const server = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]), rel = u.replace('/my/site/', '') || 'index.html', f = path.join(s.dir, rel);
    s.asked[rel] = (s.asked[rel] || 0) + 1;
    if (!u.startsWith('/my/site/') || !fs.existsSync(f)) { s.missing.push(u); return r.writeHead(404).end(); }
    r.writeHead(200, { 'content-type': types[path.extname(f).slice(1)] || 'text/plain', 'cache-control': 'max-age=600' }).end(fs.readFileSync(f));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  return Object.assign(s, { url: `http://127.0.0.1:${port}/my/site/`, off: () => new Promise(r => { server.close(r); server.closeAllConnections(); }) });
}

// ---------- what a student does
const tap = (p, id) => p.evaluate(id => document.getElementById(id).click(), id);        // also when it sits in the closed options
const loaded = p => p.waitForFunction(() => window.Games && window.Lesson && window.OCR && window.MEANINGS && document.querySelector('.c.now'));
const letters = p => p.evaluate(() => PASSAGES[0].p.map(Engine.plain).join(''));
const over = async p => { await p.waitForSelector('#end:not([hidden])'); eq.equal(await p.textContent('#acc'), '100%', 'accuracy'); };
async function typePassage(p) { await tap(p, 'letters'); await p.focus('#box'); await p.keyboard.type(await letters(p)); await over(p); }
async function ownPage(p) {
  const text = '今天天气很好，我们去公园。\n我喜欢喝茶，也喜欢吃苹果。';
  await p.click('[data-area=mine]'); await p.click('#paste'); await p.fill('#pagetitle', 'Lesson 5'); await p.fill('#pagetext', text); await p.click('#make'); await p.waitForSelector('.c.now');
  await tap(p, 'hanzi'); await p.focus('#box'); for (const word of ['今天', '天气', '很', '好', '我们', '去', '公园', '我', '喜欢', '喝', '茶', '也', '喜欢', '吃', '苹果']) await p.keyboard.insertText(word);
  await over(p);
}
// How much of a is in b, in the right order
function part(a, b) { a = [...a]; let row = new Array(b.length + 1).fill(0); for (const c of a) row = row.reduce((r, v, j) => { r.push(j ? b[j - 1] == c ? row[j - 1] + 1 : Math.max(v, r[j - 1]) : 0); return r; }, []); return row[b.length] / a.length; }
async function readPhoto(p) {
  await p.click('[data-area=mine]'); if (await p.isVisible('#work')) await p.click('#list button');
  await p.setInputFiles('#photo', path.join(__dirname, 'photos', PHOTO)); await p.waitForSelector('#form:not([hidden])', { timeout: 90000 });
  const got = await p.inputValue('#pagetext'), han = s => s.replace(/[^\p{Script=Han}]/gu, ''), good = part(han(JSON.parse(read(path.join(__dirname, 'photos/truth.json')))[PHOTO].lines.join('')), han(got));
  eq.ok(good > .9, `only ${(good * 100).toFixed(0)}% of the characters are right. The page says: ${await p.textContent('#note')}`);
  await p.click('#make'); await p.waitForSelector('.c.now'); eq.ok((await p.textContent('#sheet')).length > 30);
  return (good * 100).toFixed(0) + '% of the characters';
}
async function openGame(p, n) { await p.click('[data-area=games]'); await p.click('#gfrom button'); await p.locator('#glist button').nth(n).click(); await p.waitForSelector('.g-box'); }
const gameOver = async p => { await p.waitForSelector('#gover:not([hidden])'); const n = +await p.textContent('#gright'); eq.ok(n > 9, 'only ' + n + ' words right'); return n + ' words right'; };
async function rain(p) {      // type the words that fall
  await tap(p, 'letters'); await openGame(p, 0);
  const say = await p.evaluate(() => Object.fromEntries(Games.levelWords({ level: 1 }, 1e5).map(w => [w.z, w.p.map(Engine.plain).join('')])));
  for (const t = Date.now(); Date.now() - t < 45000 && await p.isHidden('#gover'); await sleep(20)) {
    if (await p.isVisible('.g-rest')) await p.keyboard.type('1');      // a helper after each wave
    const z = await p.evaluate(() => (document.querySelector('.g-word.g-now .g-face') || {}).textContent); if (z) await p.keyboard.type(say[z]);
  }
  return gameOver(p);
}
async function sameSound(p) { // pick the word that is in the passage
  await openGame(p, 2);
  for (const t = Date.now(); Date.now() - t < 45000 && await p.isHidden('#gover'); await sleep(20)) await p.evaluate(() => {
    const gap = document.querySelector('.g-gap:not(.g-hit):not(.g-shown)'), all = [...document.querySelectorAll('.g-choice:not([hidden])')]; if (!gap || !all.length) return;
    const [a, b] = [gap.previousSibling, gap.nextSibling].map(n => n ? n.textContent : '');
    (all.find(k => PASSAGES.some(P => P.s.includes(a + k.lastChild.textContent + b))) || all[0]).click();
  });
  return gameOver(p);
}
// Stars of the first passage, points and own pages, as the page shows them
const progress = p => p.evaluate(() => {
  const go = area => document.querySelector(`[data-area="${area}"]`).click(), $ = s => document.querySelector(s);
  go('learn'); go(1); const first = $('[data-id="1-1"]').textContent, points = $('#status b').textContent;
  go('mine'); return { first, points, pages: [...document.querySelectorAll('#list b')].map(b => b.textContent) };
});

async function tour(b, name, url, view, game, more) {
  const c = await b.newContext(view), p = await c.newPage(), errors = [], hosts = new Set; p.setDefaultTimeout(WAIT);
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() == 'error' && errors.push(m.text())); p.on('requestfailed', r => errors.push('no answer from ' + r.url().slice(0, 100)));
  p.on('request', r => { const u = new URL(r.url()); if (!/^(data|blob):$/.test(u.protocol)) hosts.add(u.protocol + '//' + u.host + (u.protocol == 'file:' ? path.basename(u.pathname) : '')); });
  await check(name + ': opens', async () => { await p.goto(url); await loaded(p); await p.waitForFunction(() => document.fonts.check('16px Figtree')); });
  await check(name + ': a passage in pinyin letters', () => typePassage(p));
  await check(name + ': an own page in characters', () => ownPage(p));
  await check(name + ': a photo becomes an own page', () => readPhoto(p));
  await check(name + ': a game', () => game(p));
  await check(name + ': after a reload the progress is still there', async () => {
    const before = await progress(p); await p.reload(); await loaded(p); eq.deepEqual(await progress(p), before);
    eq.match(before.first, /[1-9]\d* of 15/); eq.ok(before.pages.length > 2 && before.pages.includes('Lesson 5'), 'own pages: ' + before.pages); eq.ok(+before.points.replace(',', '') > 50, before.points + ' points'); return before.points + ' points';
  });
  if (more) await more(p, c);
  await check(name + ': no errors, no other host', () => { eq.deepEqual([...new Set(errors)], []); eq.equal(hosts.size, 1, 'It asked ' + [...hosts].join(', ')); });
  await c.close();
}

(async () => {
  await check('the packed files are those of the project', files);
  const b = await chromium.launch();
  // Nothing else beside the file, and a name as people have them
  const alone = path.join(temp, 'Für die Klasse 100% #1', '中文 typing (1).html'); fs.mkdirSync(path.dirname(alone)); fs.copyFileSync(path.join(dist, 'chinese-typing.html'), alone);

  const single = tour(b, 'one file', pathToFileURL(alone).href, { viewport: { width: 1280, height: 800 } }, rain, p => check('one file: holds the same code, data and licences', async () => {
    const page = await p.evaluate(() => ({ js: [...document.scripts].filter(s => !s.type).map(s => s.textContent), big: Object.fromEntries([...document.querySelectorAll('[data-ocr]')].map(s => [s.dataset.ocr, s.textContent])), css: [...document.querySelectorAll('style')].map(s => s.textContent), licences: document.getElementById('licences').textContent }));
    const index = read(path.join(root, 'index.html')), names = r => [...index.matchAll(r)].map(m => m[1]), js = names(/<script(?: type="later")? src="([^"]+)"/g), css = names(/href="([^"]+\.css)"/g), w = {}; w.window = w;
    eq.equal(page.js.length, js.length); js.forEach((f, i) => same(page.js[i].trim().replaceAll('\\x3C', '<'), read(path.join(root, f)).trim().replaceAll('\\x3C', '<'), f));
    eq.equal(page.css.length, css.length); css.forEach((f, i) => same(page.css[i].trim().replace(/url\([^)]+\)/g, 'url()'), read(path.join(root, f)).trim().replace(/url\([^)]+\)/g, 'url()'), f));
    for (const f of fs.readdirSync(path.join(root, 'ocr'))) if (f.endsWith('.js') && f != 'ocr.js') vm.runInNewContext(read(path.join(root, 'ocr', f)), w);
    eq.deepEqual(Object.keys(page.big).sort(), Object.keys(w.OCR_DATA).sort()); for (const k in w.OCR_DATA) same(page.big[k], w.OCR_DATA[k], 'ocr/' + k + '.js');
    for (const words of [/Apache License\s+Version 2\.0[^]*END OF TERMS/, /Permission is hereby granted[^]*Microsoft|Microsoft[^]*Permission is hereby granted/, /SIL OPEN FONT LICENSE/, /CC BY-SA 4\.0/]) eq.match(page.licences, words);
    return js.length + ' scripts';
  }));

  const s = await serve(path.join(dist, 'site'));
  const folder = tour(b, 'folder', s.url, { viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true }, sameSound, async (p, c) => {
    // A new release with text that could break the packing. bundle.js makes it, from a copy of the project.
    const copy = path.join(temp, 'project'), odd = ['</script><script>window.BROKEN = 1</script>', '<!-- <script>', "$& $1 $` $' $$", '</style></main></body>', '<script src="app.js"></script><link rel="icon" href="none.png">', '\u2028\\'];
    const oddThere = async q => { eq.deepEqual(await q.evaluate(() => window.ODD), odd); eq.equal(await q.evaluate(() => getComputedStyle(document.body).getPropertyValue('--odd').trim().replace('\\3C ', '<')), '"</style><b>$&"'); eq.equal(await q.evaluate(() => window.BROKEN), undefined); };
    await check('a new release is packed, also with odd text in it', async () => {
      for (const f of [...fs.readdirSync(root).filter(f => /\.(js|css|html|webmanifest)$|^CREDITS/.test(f)), 'icons', 'ocr', 'vendor']) fs.cpSync(path.join(root, f), path.join(copy, f), { recursive: true, dereference: true });
      fs.appendFileSync(path.join(copy, 'passages.js'), `\nwindow.ODD = ${JSON.stringify(odd)};\n`); fs.appendFileSync(path.join(copy, 'style.css'), '\nbody{--odd:"</style><b>$&"}\n');
      await new Promise((ok, no) => execFile(process.execPath, [path.join(copy, 'bundle.js')], { cwd: temp }, (e, out, err) => e ? no(Error(err)) : ok()));
      const q = await c.newPage(); q.setDefaultTimeout(WAIT); await q.goto(pathToFileURL(path.join(copy, 'dist/chinese-typing.html')).href); await loaded(q); await oddThere(q); await typePassage(q); await q.close();
    });
    await check('folder: a new release while the old page is open', async () => {
      const had = await progress(p); await p.click('[data-area=learn]'); await p.click('[data-id="1-1"]'); await tap(p, 'letters'); await p.focus('#box'); const all = await letters(p); await p.keyboard.type(all.slice(0, 40));
      s.dir = path.join(copy, 'dist/site');
      const q = await c.newPage(); q.setDefaultTimeout(WAIT); await q.goto(s.url); await q.waitForFunction(() => window.ODD); await loaded(q); await oddThere(q);      // it opens from the old copy and turns into the new one by itself
      await p.bringToFront(); await p.focus('#box'); await p.keyboard.type(all.slice(40)); await over(p); eq.equal(await p.evaluate(() => window.ODD), undefined); await p.evaluate(() => OCR.prepare());      // the old page still works
      const after = await progress(p); eq.deepEqual(after.pages, had.pages);
      const version = read(path.join(s.dir, 'sw.js')).split("'")[1], reader = read(path.join(s.dir, 'sw.js')).split("'")[3], saved = () => p.evaluate(async () => (await caches.keys()).map(k => k.split(' ').slice(-2).join(' ')).sort());
      for (const t = Date.now(); Date.now() - t < 9000 && (await saved()).join() != `big ${reader},small ${version}`; await sleep(100)); eq.deepEqual(await saved(), ['big ' + reader, 'small ' + version]);
      eq.equal(s.asked['ocr/rec.js'], 1, 'The photo reader was downloaded again');
      await s.off(); await p.goto('about:blank'); await p.goto(s.url); await loaded(p); await oddThere(p); eq.deepEqual(await progress(p), after); await p.evaluate(() => OCR.prepare()); await q.close();   // and without internet
    });
  });

  const offline = check('folder: without internet after one visit', async () => {
    const own = await serve(path.join(dist, 'site')), c = await b.newContext(), p = await c.newPage(); p.setDefaultTimeout(WAIT);
    await p.goto(own.url); await p.waitForFunction(() => navigator.serviceWorker.controller); await p.close(); await own.off();
    const q = await c.newPage(); q.setDefaultTimeout(WAIT); await q.goto(own.url); await loaded(q); await typePassage(q);
    eq.deepEqual(own.missing, []); await c.close();
  });
  await Promise.all([single, folder, offline]);
  await check('folder: no file is missing', () => eq.deepEqual([...new Set(s.missing)], []));
  await b.close(); console.log(failed ? failed + ' failed' : 'All good', Math.round((Date.now() - began) / 1000) + ' s'); process.exit(failed ? 1 : 0);
})();
