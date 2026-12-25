// Checks use without internet: offline.js, sw.js, the manifest and the icons.
// Usage: node test/offline.js [site folder] [--break]. --break damages the thing each check is about and wants to see that check fail.
const { chromium } = require('playwright'), eq = require('node:assert/strict'), http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const args = process.argv.slice(2), breaking = args.includes('--break'), from = path.resolve(args.find(a => a[0] != '-') || path.join(__dirname, '..'));
const HEAD = '<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icons/favicon.png"><link rel="apple-touch-icon" href="icons/apple-touch-icon.png">';
const types = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css', png: 'image/png', webmanifest: 'application/manifest+json', woff2: 'font/woff2' };
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'offline-')); process.on('exit', () => fs.rmSync(temp, { recursive: true, force: true }));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// One copy of the small files for all checks: others may be changing the site right now
const master = path.join(temp, 'master');
fs.cpSync(from, master, { recursive: true, dereference: true, filter: f => {
  const p = path.relative(from, f).split(path.sep).join('/');
  return !p || (p.includes('/') ? /^(vendor|icons)\/|^ocr\/ocr\.js$/.test(p) : /^(vendor|icons|ocr)$|\.(js|css|html|webmanifest)$/.test(p));
} });
const edit = (dir, file, f) => { const p = path.join(dir, file), a = fs.readFileSync(p, 'utf8'), b = f(a); if (a == b) throw Error('nothing changed in ' + file); fs.writeFileSync(p, b); };
const page0 = fs.readFileSync(path.join(master, 'index.html'), 'utf8');
if (!page0.includes('rel="manifest"')) { console.log('note: index.html has no manifest link yet, added in the copy'); edit(master, 'index.html', s => s.replace('</head>', HEAD + '</head>')); }
if (!page0.includes('offline.js')) { console.log('note: index.html does not load offline.js yet, added in the copy'); edit(master, 'index.html', s => s.replace('</body>', '<script src="offline.js"></script></body>')); }
for (const [tag, f] of [...fs.readFileSync(path.join(master, 'index.html'), 'utf8').matchAll(/<(?:script|link)[^>]*(?:src|href)="([^"]+)"[^>]*>/g)]) if (!fs.existsSync(path.join(master, f))) {
  console.log('note: index.html names ' + f + ', which does not exist. Left out of the copy'); edit(master, 'index.html', s => s.replace(tag, ''));
}
const release = (dir, v, reader) => edit(dir, 'sw.js', s => s.replace(/VERSION = '[^']*'/, `VERSION = '${v}'`).replace(/READER = (VERSION|'[^']*')/, 'READER = ' + (reader ? `'${reader}'` : 'VERSION')));

// A site in a sub-folder with its own server. how[path]: 'cut', 'cut chunked', 'slow' or 'down'
async function open(n, damage) {
  const root = path.join(temp, 's' + n), dir = path.join(root, 'typing'), how = {}, count = {};
  fs.cpSync(master, dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'ocr/fake.js'), `window.FAKE = '${'QUJD'.repeat(1e5)}';`);
  release(dir, 'r1');
  if (damage) try { edit(dir, damage[0], damage[1]); } catch (e) { console.log('FAIL: the damage no. ' + n + ' does not fit the code any more:', e.message); process.exit(1); }
  const server = http.createServer(async (q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]), rel = u.replace('/typing/', '') || 'index.html', f = path.join(root, u.endsWith('/') ? u + 'index.html' : u), h = how[rel] || how['*'];
    count[rel] = (count[rel] || 0) + 1;
    if (h == 'slow') await sleep(6000);
    if (h == 'down') return r.writeHead(503).end('down');
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.writeHead(404, { 'content-type': 'text/html' }).end('none');
    const data = fs.readFileSync(f), head = { 'content-type': types[path.extname(f).slice(1)] || 'text/plain', 'cache-control': rel == 'ocr/fake.js' ? 'no-store' : 'max-age=600' }, part = /bytes=(\d+)-(\d+)/.exec(q.headers.range);
    if (part) return r.writeHead(206, { ...head, 'content-range': `bytes ${part[1]}-${part[2]}/${data.length}` }).end(data.subarray(+part[1], +part[2] + 1));
    if (h != 'cut chunked') head['content-length'] = data.length;
    r.writeHead(200, head);
    if (/^cut/.test(h)) { r.write(data.subarray(0, data.length / 2)); setTimeout(() => r.destroy(), 200); } else r.end(data);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return { dir, how, count, url: `http://127.0.0.1:${port}/typing/`,
    off: () => new Promise(r => { server.close(r); server.closeAllConnections(); }), on: () => new Promise(r => server.listen(port, '127.0.0.1', r)) };
}
const visit = async (p, s, more = '') => { await p.goto('about:blank'); await p.goto(s.url + more); };
const first = async (p, s) => { await visit(p, s); await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 8000 }); };
const names = p => p.evaluate(async () => (await caches.keys()).map(k => k.split(' ').slice(2).join(' ')).sort()).catch(e => { if (/context|navigation/i.test(e.message)) return ['reloading']; throw e; });
// Loads a big file the way the photo reader does
const big = p => p.evaluate(() => new Promise(ok => { delete window.FAKE; const s = document.createElement('script'); s.src = 'ocr/fake.js'; s.onload = () => ok(window.FAKE ? window.FAKE.length : 'broken'); s.onerror = () => ok('error'); document.head.append(s); }));
const isSaved = (p, f) => p.evaluate(async f => !!await caches.match(new URL(f, location.origin + '/typing/').href), f);
const typeAll = async p => {
  await p.evaluate(() => document.getElementById('letters').click()); await p.focus('#box');
  await p.keyboard.type(await p.evaluate(() => PASSAGES[0].p.map(Engine.plain).join('')), { delay: 2 });
  await p.waitForSelector('#end:not([hidden])', { timeout: 4000 });
};

// name, check, [file, damage] for --break
const sw = (a, b) => ['sw.js', s => s.replace(a, b)];
const checks = [
  ['after one visit the page opens without internet and a passage can be typed', async (p, s) => {
    await first(p, s); await s.off(); await visit(p, s); await typeAll(p);
    eq.equal(await p.evaluate(async () => (await document.fonts.load('16px Figtree')).length > 0), true, 'the font is missing');
  }, sw("u.href.startsWith(HOME)).map", 'false).map')],
  ['a link with a query, a # part or index.html opens without internet', async (p, s) => {
    await first(p, s); await s.off();
    for (const more of ['?a=1', '#x=' + encodeURIComponent('我'.repeat(900)), 'index.html?b#c']) {
      await visit(p, s, more); eq.ok(await p.evaluate(() => PASSAGES.length)); eq.equal(p.url(), s.url + more);
    }
    eq.ok(!(await p.evaluate(async () => { const all = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) all.push(r.url); return all.join(); })).match(/[?#]/), 'a query or # part was saved');
  }, sw('(url.origin + url.pathname)', 'r.url')],
  ['the second visit does not wait for the network', async (p, s) => {
    await first(p, s); s.how['*'] = 'slow'; const t = Date.now(); await visit(p, s); eq.ok(await p.evaluate(() => PASSAGES.length)); eq.ok(Date.now() - t < 1500, 'took ' + (Date.now() - t));
  }, sw("if (VERSION != 'dev') { const copy = await saved(SMALL, key); if (copy) return copy; }", '')],
  ['a new release shows by itself, but not once the student has begun', async (p, s) => {
    await first(p, s); edit(s.dir, 'engine.js', t => t + '\nwindow.CHANGED = 1;'); release(s.dir, 'r2'); await visit(p, s); await p.waitForFunction(() => window.CHANGED == 1);
    edit(s.dir, 'engine.js', t => t + '\nwindow.CHANGED = 2;'); release(s.dir, 'r3'); await visit(p, s); await p.keyboard.press('Shift');
    for (let i = 0; i < 40 && (await names(p)).join() != 'small r3'; i++) await sleep(100);
    await sleep(400); eq.equal(await p.evaluate(() => window.CHANGED), 1); await visit(p, s); eq.equal(await p.evaluate(() => window.CHANGED), 2);
  }, ['offline.js', s => s.replace('if (!begun) location.reload();', '')]],
  ['a new release: old copies go, the new one works without internet', async (p, s) => {
    await first(p, s); eq.equal(await big(p), 4e5); eq.deepEqual(await names(p), ['big r1', 'small r1']);
    edit(s.dir, 'engine.js', t => t + '\nwindow.CHANGED = 1;'); release(s.dir, 'r2'); await visit(p, s);
    for (let i = 0; i < 40 && (await names(p)).join() != 'small r2'; i++) await sleep(100);
    eq.deepEqual(await names(p), ['small r2']); eq.equal(await big(p), 4e5); eq.equal(s.count['ocr/fake.js'], 2);
    await s.off(); await visit(p, s); eq.equal(await p.evaluate(() => window.CHANGED), 1); eq.equal(await big(p), 4e5);
  }, sw('n != SMALL && n != BIG', 'false')],
  ['a release that leaves the photo reader alone does not download it again', async (p, s) => {
    release(s.dir, 'r1', 'x'); await first(p, s); await big(p); release(s.dir, 'r2', 'x'); await visit(p, s);
    for (let i = 0; i < 40 && (await names(p)).join() != 'big x,small r2'; i++) await sleep(100);
    eq.deepEqual(await names(p), ['big x', 'small r2']); eq.equal(await big(p), 4e5); eq.equal(s.count['ocr/fake.js'], 1);
  }, sw("'big ' + READER", "'big ' + VERSION")],
  ['a big file is not fetched before it is used, then downloaded once', async (p, s) => {
    await first(p, s); eq.equal(s.count['ocr/fake.js'], undefined); await Promise.all([big(p), big(p)]); await visit(p, s); eq.equal(await big(p), 4e5); eq.equal(s.count['ocr/fake.js'], 1);
    await s.off(); await visit(p, s); eq.equal(await big(p), 4e5);
  }, sw("if (copy && VERSION != 'dev') return copy;", '')],
  ...['cut', 'cut chunked'].map(h => ['a broken-off download is not saved: ' + h, async (p, s) => {
    await first(p, s); s.how['ocr/fake.js'] = h; eq.equal(await big(p), 'error'); eq.equal(await isSaved(p, 'ocr/fake.js'), false);
    delete s.how['ocr/fake.js']; eq.equal(await big(p), 4e5); eq.equal(await isSaved(p, 'ocr/fake.js'), true);
  }, sw(/async function get\(url, redirect\) \{[^]*?\n\}/, `async function get(url) { const r = (await fetch(url)).body.getReader(), got = [];
    try { for (let x; !(x = await r.read()).done;) got.push(x.value); } catch {} return new Response(new Blob(got), {headers: {'content-type': 'text/javascript'}}); }`)]),
  ['a release that breaks off leaves the old copy whole', async (p, s) => {
    await first(p, s); edit(s.dir, 'index.html', t => t.replace('<body>', '<body data-new>')); release(s.dir, 'r2'); s.how['engine.js'] = 'cut'; const n = s.count['engine.js']; await visit(p, s); for (let i = 0; i < 60 && s.count['engine.js'] == n; i++) await sleep(100); eq.ok(s.count['engine.js'] > n, 'the new release was not tried'); await sleep(900);
    eq.deepEqual(await names(p), ['small r1']); await s.off(); await visit(p, s); eq.equal(await p.evaluate(() => document.body.hasAttribute('data-new')), false); await typeAll(p);
  }, sw("if (err.name != 'QuotaExceededError') throw err;", 'return;')],
  ['a file the page does not name is saved when it is first used', async (p, s) => {
    await first(p, s); fs.writeFileSync(path.join(s.dir, 'later.txt'), 'later'); const read = () => p.evaluate(async () => (await fetch('later.txt')).text());
    eq.equal(await read(), 'later'); await sleep(300); await s.off(); await visit(p, s); eq.equal(await read(), 'later');
  }, sw('const copy = res.clone(); ', 'await 0; await 0; await caches.keys(); const copy = res.clone(); ')],
  ['without a release number the newest files are used and saved', async (p, s) => {
    release(s.dir, 'dev'); await first(p, s); eq.equal(await big(p), 4e5); edit(s.dir, 'engine.js', t => t + '\nwindow.CHANGED = 1;'); edit(s.dir, 'ocr/fake.js', t => t.replace('QUJD', ''));
    await visit(p, s); eq.equal(await big(p), 4e5 - 4); await sleep(300); await s.off(); await visit(p, s); eq.equal(await p.evaluate(() => window.CHANGED), 1); eq.equal(await big(p), 4e5 - 4);
  }, sw("if (copy && VERSION != 'dev') return copy;", 'if (copy) return copy;')],
  ['a very slow or broken server: the saved copy after 3 seconds', async (p, s) => {
    await first(p, s); s.how['*'] = 'slow'; const t = Date.now(); await visit(p, s); eq.ok(await p.evaluate(() => PASSAGES.length)); eq.ok(Date.now() - t < 5000, 'took ' + (Date.now() - t));
    s.how['*'] = 'down'; await visit(p, s); eq.ok(await p.evaluate(() => PASSAGES.length));
  }, ['sw.js', s => s.replace('PAGE_WAIT = 3000', 'PAGE_WAIT = 60000').replace("if (VERSION != 'dev') { const", 'if (false) { const')]],
  ['storage full: the site and the photo reader still work', async (p, s, c) => {
    const cdp = await c.newCDPSession(p), quota = quotaSize => cdp.send('Storage.overrideQuotaForOrigin', { origin: new URL(s.url).origin, quotaSize });
    await first(p, s); await quota(1); eq.equal(await big(p), 4e5); eq.equal(await isSaved(p, 'ocr/fake.js'), false); await visit(p, s); await typeAll(p);
  }, sw("if (good(res, key)) try { await (await caches.open(BIG)).put(key, res.clone()); } catch {}", 'await (await caches.open(BIG)).put(key, res.clone());')],
  ['other hosts, other folders and parts of files are left alone', async (p, s) => {
    await first(p, s);
    const other = http.createServer((q, r) => r.writeHead(200, { 'access-control-allow-origin': '*' }).end('other')); await new Promise(r => other.listen(0, '127.0.0.1', r));
    fs.writeFileSync(path.join(s.dir, '../outside.js'), '1'); const o = `http://127.0.0.1:${other.address().port}/x.js`;
    eq.equal(await p.evaluate(async o => (await fetch(o)).text(), o), 'other'); eq.equal(await p.evaluate(async () => (await fetch('/outside.js')).text()), '1');
    eq.deepEqual(await p.evaluate(async () => { const r = await fetch('ocr/fake.js', { headers: { range: 'bytes=0-9' } }); return [r.status, await r.text()]; }), [206, 'window.FAK']);
    await sleep(200); other.close(); eq.deepEqual([await isSaved(p, o), await isSaved(p, '/outside.js'), await isSaved(p, 'ocr/fake.js')], [false, false, false]);
  }, sw("|| r.headers.has('range')", '')],
  ['install: button where the browser offers one, steps on an iPhone, nothing when installed', async (p, s, c) => {
    await visit(p, s);
    eq.deepEqual(await p.evaluate(async () => {
      const out = [Offline.canInstall()], e = new Event('beforeinstallprompt', { cancelable: true }); let told = 0; Offline.onchange = () => told++;
      e.prompt = async () => {}; e.userChoice = Promise.resolve({ outcome: 'accepted' }); dispatchEvent(e);
      return [...out, e.defaultPrevented, Offline.canInstall(), await Offline.install(), Offline.canInstall(), told, typeof await Offline.keep()];
    }), [null, true, 'button', true, null, 2, 'boolean']);
    for (const [on, how, text] of [[false, 'steps', /Share.*Add to Home Screen/], [true, null, /null/]]) {
      const q = await c.newPage(); await q.addInitScript(on => Object.defineProperty(navigator, 'standalone', { value: on }), on); await visit(q, s);
      eq.equal(await q.evaluate(() => Offline.canInstall()), how); eq.match(String(await q.evaluate(() => Offline.install())), text); await q.close();
    }
  }, ['offline.js', s => s.replace('navigator.standalone === false', 'false')]],
  ['Firefox is never asked to keep the data', async (p, s) => {
    await p.addInitScript(() => { window.asked = 0; if (navigator.storage) navigator.storage.constructor.prototype.persist = async () => { asked++; return true; }; });
    await visit(p, s); await p.evaluate(() => Offline.keep()); eq.equal(await p.evaluate(() => asked), 1);
    await p.addInitScript(() => Object.defineProperty(navigator, 'vendor', { value: '' })); await visit(p, s); eq.equal(await p.evaluate(() => Offline.keep()), false); eq.equal(await p.evaluate(() => asked), 0);
  }, ['offline.js', s => s.replace('/Google|Apple/.test(navigator.vendor)', 'true')]],
  ['file:// gives no error and does nothing', async (p, s, c, errors) => {
    p.on('console', m => m.type() == 'error' && !/FILE_NOT_FOUND/.test(m.text()) && errors.push(m.text()));
    await p.goto('file://' + path.join(s.dir, 'index.html')); await sleep(400);
    eq.deepEqual(await p.evaluate(async () => [Offline.canInstall(), await Offline.install(), await Offline.keep()]), [null, null, false]); await typeAll(p);
  }, ['offline.js', s => s.replace('worker = web &&', 'worker =').replace('.catch(() => {})', '')]],
  ['the browser accepts the manifest and finds every icon', async (p, s, c) => {
    await visit(p, s); const cdp = await c.newCDPSession(p), { errors, data } = await cdp.send('Page.getAppManifest'); eq.deepEqual(errors, []);
    const m = JSON.parse(data); eq.equal(new URL(m.start_url, s.url).href, s.url); eq.equal(new URL(m.scope, s.url).href, s.url);
    eq.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors.filter(e => e.errorId != 'in-incognito'), []);
    const links = await p.$$eval('link[rel~=icon],link[rel=apple-touch-icon]', l => l.map(x => x.getAttribute('href')));
    for (const [src, size] of [...m.icons.map(i => [i.src, i.sizes]), ...links.map(l => [l, ''])]) {
      const b = fs.readFileSync(path.join(s.dir, src)), real = b.readUInt32BE(16) + 'x' + b.readUInt32BE(20); if (size) eq.equal(real, size, src); eq.ok(b.length < 40000, src + ' is too big');
    }
  }, ['manifest.webmanifest', s => s.replace('"start_url": "./"', '"start_url": "/"')]]
];

(async () => {
  const b = await chromium.launch(), t = Date.now(); let bad = 0, next = 0;
  const one = async () => {
    while (next < checks.length) {
      const n = next++, [name, check, damage] = checks[n], errors = []; let c, s, wrong = '';
      try {
        s = await open(n, breaking && damage); c = await b.newContext(); const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.message));
        await check(p, s, c, errors); eq.deepEqual(errors, [], 'errors on the page');
      } catch (e) { wrong = e.message; }
      if (c) await c.close(); if (s) await s.off();
      if (!!wrong != breaking) bad++;
      console.log(!!wrong == breaking ? 'ok  ' : 'FAIL', name, wrong ? (breaking ? '-> noticed: ' : '\n     ') + wrong.replace(/\s+/g, ' ').slice(0, breaking ? 110 : 600) : breaking ? '-> NOT noticed' : '');
    }
  };
  await Promise.all([one(), one(), one(), one()]);
  await b.close(); console.log(`${checks.length - bad} of ${checks.length} ${breaking ? 'damages noticed' : 'checks passed'}, ${((Date.now() - t) / 1000).toFixed(0)} s`); process.exit(bad ? 1 : 0);
})();
