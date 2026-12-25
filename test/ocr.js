// Reads real photos in Chromium, over http and over file://, and tries pictures that are no use. Usage: node test/ocr.js
// Photos and the text on them: test/photos/ (truth.json). Limits below; the numbers are printed.
const {chromium} = require('playwright'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = path.join(__dirname, '..'), photos = path.join(__dirname, 'photos');
const LIMIT = {real: 3, made: 1};   // percent of Chinese characters wrong
let bad = 0; const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) bad++; };
const han = s => [...s].filter(c => /\p{Script=Han}/u.test(c)).join('');
// Fewest wrong, missing or extra characters. With anywhere, a may stand at any place in b.
const errors = (a, b, anywhere) => {
  a = [...a]; b = [...b]; let p = b.map((_, j) => anywhere ? 0 : j + 1); p.unshift(0);
  a.forEach((c, i) => { const q = [i + 1]; b.forEach((d, j) => q.push(Math.min(p[j + 1] + 1, q[j] + 1, p[j] + (c != d)))); p = q; });
  return anywhere ? Math.min(...p) : p.at(-1);
};
const html = src => `<!doctype html><meta charset="utf-8"><title>OCR test</title><link rel="icon" href="data:,"><input type="file" id="f"><script src="${src}"></script>`;

(async () => {
  const start = Date.now(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ocr-test-'));
  const server = http.createServer((q, a) => {
    const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
    if (q.url == '/ocr-test') { a.setHeader('Content-Type', 'text/html'); return a.end(html('ocr/ocr.js')); }
    if (!f.startsWith(path.join(root, 'ocr')) || !fs.existsSync(f)) { a.statusCode = 404; return a.end(); }
    a.setHeader('Content-Type', 'text/javascript'); fs.createReadStream(f).pipe(a);
  }).listen(0);
  await new Promise(r => server.on('listening', r));
  const site = `http://localhost:${server.address().port}`, browser = await chromium.launch();
  fs.writeFileSync(path.join(dir, 'file.html'), html('file://' + path.join(root, 'ocr/ocr.js')));
  fs.writeFileSync(path.join(dir, 'lost.html'), html('ocr.js')); fs.copyFileSync(path.join(root, 'ocr/ocr.js'), path.join(dir, 'ocr.js'));

  const open = async (url, before) => {
    const page = await browser.newPage(); page.trouble = []; page.asked = [];
    page.on('pageerror', e => page.trouble.push(e.message)); page.on('console', m => { if (['error', 'warning'].includes(m.type())) page.trouble.push(m.text()); });
    page.on('request', r => { const u = r.url(); page.asked.push(u); if (!/^(file|blob|data):/.test(u) && !u.startsWith(site)) page.trouble.push('other host: ' + u); });
    if (before) await page.addInitScript(before);
    await page.goto(url);
    return page;
  };
  const read = async (page, file) => {
    await page.setInputFiles('#f', file);
    return page.evaluate(async () => {
      const steps = [], file = document.querySelector('#f').files[0];
      try { return {...await OCR.read(file, (part, name) => steps.push([part, name])), steps}; } catch (e) { return {code: e.code, message: e.message}; }
    });
  };

  // 1. Photos: half over http, half over file://, at the same time
  const truth = JSON.parse(fs.readFileSync(path.join(photos, 'truth.json'))), names = Object.keys(truth).filter(n => fs.existsSync(path.join(photos, n)));
  const total = {real: [0, 0, 0], made: [0, 0, 0]}; let ms = 0;
  const pages = await Promise.all([open(site + '/ocr-test'), open('file://' + path.join(dir, 'file.html'))]);
  await Promise.all(pages.map(async page => {
    while (names.length) {
      const n = names.shift(), t = truth[n], r = await read(page, path.join(photos, n));
      if (r.code) { check(false, `${n}: ${r.code} ${r.message}`); continue; }
      const got = han(r.lines.map(l => l.text).join('')), want = t.lines.map(han), e = want.reduce((s, l) => s + errors(l, got, true), 0), size = want.join('').length;
      const order = errors(want.join(''), got), s = total[t.kind]; s[0] += e; s[1] += size; s[2] += order; ms += r.ms;
      console.log(`     ${n.padEnd(24)} ${String(e).padStart(3)} wrong of ${String(size).padEnd(4)} ${order} with order  turned ${r.turned}  ${(r.ms / 1000).toFixed(1)} s`);
      const shape = r.lines.every(l => typeof l.text == 'string' && l.score > 0 && l.score <= 1 && l.box.length == 4 && l.box.every(x => x >= 0 && x <= 1));
      if (!shape) check(false, n + ': lines have the wrong form');
      if (!size && got) check(false, n + ': found Chinese where there is none: ' + got);
      if (r.steps.some(([p], i) => i && p < r.steps[i - 1][0]) || !r.steps.length || r.steps.at(-1)[0] < .99 && r.lines.length) check(false, n + ': progress goes back or stops early');
      const turn = /turned(\d+)/.exec(n); if (turn && !r.turned) check(false, n + ': not turned');
    }
  }));
  for (const k of ['real', 'made']) {
    const [e, n, o] = total[k];
    if (n) check(100 * e / n <= LIMIT[k], `${k} photos: ${(100 * e / n).toFixed(2)}% wrong (${e} of ${n}), ${(100 * o / n).toFixed(2)}% counting order too, limit ${LIMIT[k]}%`);
  }

  // 2. Pictures that are no use, and other sources, over file://
  const [web, page] = pages, put = (name, data) => { const f = path.join(dir, name); fs.writeFileSync(f, data); return f; };
  for (const [name, data] of [['text.jpg', 'not a picture'], ['empty.png', ''], ['photo.heic', Buffer.from('000000186674797068656963000000006d696631686569630000', 'hex')]])
    check((await read(page, put(name, data))).code == 'image', name + " gives the error 'image'");
  const odd = await page.evaluate(async () => {
    const draw = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); if (f) f(g); return c; };
    const text = r => r.lines.map(l => l.text).join('|'), out = {}, code = p => p.then(() => 'read', e => e.code);
    const write = (g, s, x, y) => { g.fillStyle = '#111'; g.font = '40px "WenQuanYi Zen Hei", sans-serif'; g.fillText(s, x, y); };
    out.nothing = await code(OCR.read(null));
    out.dot = (await OCR.read(draw(1, 1))).lines.length;
    out.white = (await OCR.read(draw(900, 700, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 900, 700); }))).lines.length;
    const clear = draw(700, 200, g => write(g, '我们去学校上课。', 60, 110)), blob = await new Promise(r => clear.toBlob(r));
    out.clear = text(await OCR.read(blob));
    const im = new Image(); im.src = clear.toDataURL(); out.element = text(await OCR.read(im));
    // A camera picture on its side, with a note that says so (Exif orientation 6)
    const side = draw(200, 700, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 200, 700); g.translate(0, 700); g.rotate(-Math.PI / 2); write(g, '他明天坐火车去北京。', 60, 110); });
    const jpg = new Uint8Array(await (await new Promise(r => side.toBlob(r, 'image/jpeg', .95))).arrayBuffer());
    const note = [0xff, 0xe1, 0, 34, 69, 120, 105, 102, 0, 0, 77, 77, 0, 42, 0, 0, 0, 8, 0, 1, 1, 18, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
    const r = await OCR.read(new Blob([jpg.slice(0, 2), new Uint8Array(note), jpg.slice(2)], {type: 'image/jpeg'})); out.camera = text(r) + ' ' + r.turned;
    const first = OCR.read(clear); out.busy = await code(OCR.read(clear)); out.first = text(await first);
    // Stop at each stage, then read again
    out.stops = [];
    for (const at of ['load', 'find', 'read']) { let hit = false; out.stops.push(await code(OCR.read(clear, (p, s) => { if (s == at && !hit) { hit = true; setTimeout(OCR.stop); } }))); }
    out.again = text(await OCR.read(clear));
    return out;
  });
  check(odd.nothing == 'image', "no picture at all gives the error 'image'");
  check(odd.dot === 0 && odd.white === 0, 'a picture of one dot and a white page have no lines');
  for (const k of ['clear', 'element', 'first', 'again']) check(odd[k] == '我们去学校上课。', {clear: 'transparent PNG', element: 'image element', first: 'the first of two reads', again: 'reading after stop()'}[k] + ': ' + odd[k]);
  check(odd.camera == '他明天坐火车去北京。 0', 'camera orientation is used: ' + odd.camera);
  check(odd.busy == 'busy', "a second read at the same time gives 'busy'");
  check(odd.stops.join() == 'stopped,stopped,stopped', "stop() gives 'stopped' at every stage: " + odd.stops);

  // 3. No workers allowed: the page itself reads. No engine files: error 'load', and it works once they are there.
  const line = path.join(photos, 'real-book-lines.jpg'), plain = await open('file://' + path.join(dir, 'file.html'), 'window.Worker = function () { throw Error("not allowed"); }');
  const slow = await read(plain, line); check(slow.lines && slow.lines.length == 3, 'reads without a worker');
  const lost = await open('file://' + path.join(dir, 'lost.html')); check((await read(lost, line)).code == 'load', "missing files give the error 'load'");
  for (const f of fs.readdirSync(path.join(root, 'ocr'))) if (f != 'ocr.js') fs.copyFileSync(path.join(root, 'ocr', f), path.join(dir, f));
  check((await read(lost, line)).lines, 'and it reads when the files are there');

  const old = [web, page].some(p => p.asked.some(u => /wasm-old/.test(u))); check(!old, 'the file for old phones is not loaded here');
  for (const [name, p] of [['http', web], ['file://', page], ['no worker', plain]]) check(!p.trouble.length, `${name}: no errors, no other host ${[...new Set(p.trouble)].join(' | ')}`);
  await browser.close(); server.close(); fs.rmSync(dir, {recursive: true});
  const size = fs.readdirSync(path.join(root, 'ocr')).reduce((n, f) => n + fs.statSync(path.join(root, 'ocr', f)).size, 0);
  console.log(`${(ms / 1000 / Object.keys(truth).length).toFixed(1)} s a photo, files ${(size / 1e6).toFixed(1)} MB, test took ${Math.round((Date.now() - start) / 1000)} s`);
  console.log(bad ? bad + ' FAILED' : 'all good'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
