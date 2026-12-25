// Opens the site in WebKit (the engine family of Safari) and in Firefox, and types in it.
// Usage: node test/other-browsers.js [site folder or packed .html file] [photo]
// A folder is opened from a web server, a packed file the way a double-click opens it (file://).
// With a photo it also reads the photo and makes practice from it.
// SHOTS=folder saves screenshots. ONLY=Firefox runs one browser. LIMIT=300 allows more than 85 seconds on a busy machine.
// Needs WebKitWebDriver and Xvfb (Ubuntu packages webkit2gtk-driver and xvfb), or geckodriver and firefox.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { spawn, spawnSync } = require('child_process');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..')), packed = root.endsWith('.html'), photo = process.argv[3] && path.resolve(process.argv[3]);

const webkit = api => ({ 'webkitgtk:browserOptions': { binary: `/usr/lib/x86_64-linux-gnu/webkit2gtk-${api}/MiniBrowser`, args: ['--automation'] } });
const firefox = binary => dark => ({ 'moz:firefoxOptions': { ...(binary && { binary }), args: ['-headless'], prefs: { 'layout.css.prefers-color-scheme.content-override': dark ? 0 : 1 } } });
// Name, driver program, what to ask it for. The last two are the oldest versions the site must work in, unpacked by hand.
const engines = [
  ['WebKit', 'WebKitWebDriver', () => webkit('4.1')],
  ['Firefox', 'geckodriver', firefox()],
  ['WebKit 2.38, like Safari 16', '/opt/webkit-2.38/driver', () => webkit('4.0')],
  ['Firefox 113', '/opt/firefox-113/geckodriver', firefox('/opt/firefox-113/firefox')],
].filter(e => !process.env.ONLY || process.env.ONLY === e[0]);

const limit = +process.env.LIMIT || 85, sleep = ms => new Promise(r => setTimeout(r, ms));
const has = cmd => cmd.includes('/') ? fs.existsSync(cmd) : spawnSync('which', [cmd]).status === 0;
// Each program gets its own process group, so that its helpers stop with it.
const children = [], stop = c => { try { process.kill(-c.pid, 'SIGKILL') } catch {} };
const start = (cmd, args, opt) => { const c = spawn(cmd, args, { detached: true, stdio: 'ignore', ...opt }); children.push(c); c.on('error', () => {}); return c };
const temp = packed && fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
process.on('exit', () => { children.forEach(stop); if (temp) fs.rmSync(temp, { recursive: true, force: true }) });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));

// ---------- the site
// Runs before the page's own scripts. A missing file of our own counts as an error too.
const hook = '<script>try{sessionStorage.getItem("at")===null&&sessionStorage.setItem("at","work")}catch(e){}window.__errors=[];addEventListener("error",function(e){var u=e.target!==window&&(e.target.src||e.target.href);' +
  'if(!u)__errors.push(e.message+" ("+String(e.filename).split("/").pop()+":"+e.lineno+")");else if(u.indexOf(location.protocol+"//"+location.host)==0)__errors.push("cannot load "+u)},true);' +
  'addEventListener("unhandledrejection",function(e){__errors.push("promise: "+(e.reason&&e.reason.message||e.reason))})</script>';
const hooked = html => html.replace(/<head[^>]*>/i, m => m + hook);
const types = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', wasm: 'application/wasm' };
// Serves the site. It is also the browser's proxy: it refuses every other host and remembers its name.
function serve(others) {
  const server = http.createServer((q, r) => {
    if (q.url[0] !== '/') { others.add(new URL(q.url).hostname); return r.writeHead(403).end() }
    const file = path.join(root, path.normalize(decodeURIComponent(q.url.split('?')[0]))), ext = path.extname(file).slice(1);
    fs.readFile(file, (err, data) => {
      if (err) return r.writeHead(404).end();
      r.writeHead(200, { 'content-type': types[ext] || 'application/octet-stream', 'cache-control': 'no-store' });
      r.end(ext === 'html' ? hooked(data.toString()) : data);
    });
  });
  server.on('connect', (q, s) => { others.add(q.url.split(':')[0]); s.on('error', () => {}); s.end('HTTP/1.1 403 Forbidden\r\n\r\n') });
  server.on('clientError', (e, s) => { if (e.rawPacket?.[0] === 22) others.add('an https address'); s.destroy() });   // WebKit does not tell the name
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

// ---------- these run inside the page
const page = {
  // The passage on the sheet, as words. In a gap exercise some of its characters are hidden.
  passage: () => {
    const han = s => [...s].filter(c => /\p{Script=Han}/u.test(c)), seen = han(document.getElementById('sheet').textContent);
    for (const p of PASSAGES) for (const t of [p.s, p.t]) {
      let i = 0; for (const c of han(t)) if (c === seen[i]) i++;
      if (seen.length < 5 || i < seen.length) continue;
      const words = {}; [...t].forEach((c, k) => { if (p.p[k]) { const w = words[p.w[k]] = words[p.w[k]] || { z: '', p: [] }; w.z += c; w.p.push(Engine.plain(p.p[k])) } });
      return { id: p.id, words: Object.values(words) };
    }
  },
  shown: id => { const e = document.getElementById(id); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible' },
  ready: () => /\p{Script=Han}/u.test(document.getElementById('sheet').textContent),
  box: () => document.getElementById('box').value,
  end: () => document.getElementById('end').innerText,
  // What the list says about a passage: stars, best speed
  card: id => document.querySelector(`[data-id="${id}"]`).innerText.replace(/\s+/g, ' '),
  // Contrast of all text on screen with what is behind it, worst first: 1 cannot be seen, 21 is black on white.
  contrast: () => {
    const g = document.createElement('canvas').getContext('2d'), out = [], d = document.createElement('div');
    d.style.background = 'Canvas'; document.body.append(d); const base = getComputedStyle(d).backgroundColor; d.remove();   // white, or dark in dark mode
    const paint = list => { for (const c of [base, ...list]) { g.fillStyle = c; g.fillRect(0, 0, 1, 1) } return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3) };
    const light = c => { const [r, a, b] = c.map(v => (v /= 255) <= .04 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * a + .0722 * b };
    for (const e of document.body.querySelectorAll('*')) {
      const own = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join('').trim(), s = getComputedStyle(e);
      if (!own || !e.getClientRects().length || s.visibility !== 'visible') continue;
      const behind = []; for (let a = e; a; a = a.parentElement) behind.unshift(getComputedStyle(a).backgroundColor);
      const text = paint([...behind, s.color]), back = paint(behind), [hi, lo] = [light(text), light(back)].sort((x, y) => y - x);
      out.push({ ratio: +((hi + .05) / (lo + .05)).toFixed(1), text: `"${own.slice(0, 30)}": rgb(${text}) on rgb(${back})`, header: !!e.closest('header') });
    }
    return out.sort((a, b) => a.ratio - b.ratio);
  },
  // What a Chinese keyboard sends while the student picks a character. Browsers differ in how it ends.
  // Returns what the page says before the student is ready. It should say nothing.
  compose: (steps, out, order) => {
    const b = document.getElementById('box'), says = () => document.getElementById('bar').innerText.replace(/\d+/g, '').split('\n').map(t => t.trim()); b.focus();
    const before = says();
    const comp = (type, data) => b.dispatchEvent(new CompositionEvent(type, { data, bubbles: true }));
    const input = (value, isComposing, inputType) => { b.value = value; b.dispatchEvent(new InputEvent('input', { data: value, isComposing, inputType, bubbles: true })) };
    comp('compositionstart', '');
    for (const s of steps) { comp('compositionupdate', s); input(s, true, 'insertCompositionText') }
    const early = says().filter(t => !before.includes(t)).join(' ');
    if (order === 'Safari') { input('', false, 'deleteCompositionText'); input(out, false, 'insertFromComposition'); comp('compositionend', out) }
    if (order === 'Chrome') { input(out, true, 'insertCompositionText'); comp('compositionend', out) }
    if (order === 'Firefox') { b.value = out; comp('compositionend', out); input(out, false, 'insertCompositionText') }
    return early;
  },
};

// ---------- one browser. The dark run only looks at colours.
let failed = 0;
async function run([name, cmd, caps], display, dark) {
  const others = new Set, server = await serve(others), here = '127.0.0.1:' + server.address().port, errors = [];
  let driver, base;
  const call = async (method, to, body, seconds = 30) => {
    const r = await fetch(base + to, { method, body: body && JSON.stringify(body), headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(seconds * 1000) }).catch(() => { throw Error('no answer to ' + method + ' ' + to.slice(0, 40)) }), { value } = await r.json();
    if (!r.ok) throw Error(value.error + ' ' + value.message); return value;
  };
  const js = (f, ...args) => call('POST', '/execute/sync', { script: `return (${f}).apply(null,arguments)`, args });
  const find = async css => '/element/' + Object.values(await call('POST', '/element', { using: 'css selector', value: css }))[0];
  const press = async css => call('POST', await find(css) + '/click', {}).catch(e => { throw Error(`cannot click ${css}: ${e.message}`) });
  // The practice screen shows only the text: the other places are behind Back, most buttons behind Options
  const click = async id => { if (id == 'again' && !await js(page.shown, id)) await press('#options'); return press('#' + id) };
  const place = async css => { if (await js(() => document.body.classList.contains('focus'))) { await press('#back'); await until('Back does not lead home', 5, () => !document.body.classList.contains('focus')) } return press(css) };
  const type = async (text, css = '#box') => call('POST', await find(css) + '/value', { text });   // real key events; for a file input: the path of the file
  const mode = async id => { if (!await js(page.shown, id)) await click('options'); await click(id); await click('again') };   // on a phone the choice is in a panel
  const until = async (what, seconds, f, ...args) => { for (const t = Date.now(); Date.now() - t < seconds * 1000; await sleep(50)) if (await js(f, ...args)) return; throw Error(what) };
  const collect = async () => errors.push(...await js(() => __errors.splice(0)));
  const load = async (how = '/refresh', body = {}) => { await call('POST', how, body); await until('no Chinese characters on the sheet', 10, page.ready) };
  const ended = async right => {
    await until('', 10, page.shown, 'end').catch(async () => { throw Error(`the end panel did not open; still in the box: "${await js(page.box)}"`) });
    const a = +/(\d+)\s*%/.exec(await js(page.end))?.[1]; if (right ? a !== 100 : !(a > 80 && a < 100)) throw Error(`it shows ${a}% accuracy`); return a + '% right';
  };
  const shot = async n => process.env.SHOTS && fs.writeFileSync(path.join(process.env.SHOTS, `${name} ${n}.png`.replace(/[ ,]+/g, '-')), Buffer.from(await call('GET', '/screenshot'), 'base64'));
  const check = async (what, f) => {
    let why, extra; try { extra = await f() } catch (e) { why = e.message.split('\n')[0] || 'failed'; failed++ }
    console.log(`${why ? 'FAIL' : 'ok  '} ${name}: ${what}${why ? '. ' + why : extra ? ` (${extra})` : ''}`);
  };
  const colours = async () => {
    if (await js(() => matchMedia('(prefers-color-scheme:dark)').matches) !== dark) throw Error('the browser did not change its colours');
    const all = await js(page.contrast); await js(() => document.getElementById('back').click()); await until('Back does not lead home', 5, () => !document.body.classList.contains('focus')); all.push(...await js(page.contrast)); await shot('home' + (dark ? ' dark' : ''));
    await js(() => { document.getElementById('go').click(); if (!document.getElementById('choose').hidden) document.querySelector('[data-mode=type]').click() });
    const bad = all.filter(x => x.ratio < 3), head = all.find(x => x.header);
    if (!head) throw Error('no text in the header'); if (bad.length) throw Error(`${bad.length} of ${all.length} texts cannot be read, such as ${bad[0].text}`);
    return `lowest contrast ${all[0].ratio}, in the header ${head.ratio}`;
  };

  const open = async () => {
    const port = await new Promise(r => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)) }) });
    driver = start(cmd, ['--port=' + port], { env: { ...process.env, ...(display && { DISPLAY: display }), GTK_THEME: dark ? 'Adwaita:dark' : 'Adwaita' } }); base = `http://127.0.0.1:${port}`;
    for (let i = 0; ; i++) { try { await call('GET', '/status', null, 2); break } catch (e) { if (i > 50) throw e; await sleep(100) } }
    // WebKit's test browser sometimes crashes while it starts, and its driver then waits for ever. So watch whether the browser is still there.
    let waiting = /webkit/i.test(cmd), seen = false;
    const watch = async () => { for (; waiting; await sleep(100)) { const there = fs.readFileSync(`/proc/${driver.pid}/task/${driver.pid}/children`, 'utf8') !== ''; if (seen && !there) throw Error('the browser crashed while it started'); seen = seen || there } return new Promise(() => {}) };
    try {
      const proxy = { proxyType: 'manual', httpProxy: here, sslProxy: here, noProxy: ['127.0.0.1'] };
      const { sessionId, capabilities } = await Promise.race([call('POST', '/session', { capabilities: { alwaysMatch: { ...caps(dark), proxy } } }, 60), watch()]);
      base += '/session/' + sessionId; return capabilities;
    } finally { waiting = false }
  };

  try {
    let browserVersion;
    for (let i = 1; !browserVersion; i++) try { ({ browserVersion } = await open()) } catch (e) { stop(driver); if (i === 5) throw e }
    await call('POST', '/window/rect', { x: 0, y: 0, width: 390, height: 844 });   // a phone; browsers here stop at about 450 wide
    const site = ['/url', { url: packed ? 'file://' + temp + '/page.html' : `http://${here}/index.html` }];
    if (dark) { await call('POST', ...site); await shot('dark'); return await check('dark colours: all text can be read', colours) }

    let P, letters;
    await check('opens without script errors', async () => {
      await call('POST', ...site); await collect(); if (errors.length) throw Error(errors.join('; '));
      return `version ${browserVersion}, window ${await js(() => innerWidth + ' x ' + innerHeight)}`;
    });
    await check('the sheet of characters appears', async () => {
      await until('no Chinese characters on the sheet', 10, page.ready); await shot('start');
      const [w, h, wide] = await js(() => { const r = document.getElementById('sheet').getBoundingClientRect(); return [r.width, r.height, document.documentElement.scrollWidth - innerWidth] });
      if (w < 200 || h < 100) throw Error(`it is only ${w} x ${h}`); if (wide > 0) throw Error(`the page is ${wide} pixels wider than the window`);
      P = await js(page.passage); if (!P) throw Error('its text is not in passages.js'); letters = P.words.map(w => w.p.join('')); return 'passage ' + P.id;
    });
    await check('light colours: all text can be read', colours);
    if (P) {
      const before = await js(page.card, P.id), half = letters.length >> 1;
      await check('pinyin letters: a whole passage with one mistake', async () => {
        await mode('letters'); await type('x\uE003' + letters.join(''));   // x is wrong, \uE003 is Backspace
        const a = await ended(false); await shot('end'); return a;
      });
      await check('the result is still there after a reload', async () => {
        await collect(); await load(); const after = await js(page.card, P.id); if (after === before) throw Error(`the list still says "${after}"`);
        if (await js(() => document.getElementById('letters').getAttribute('aria-pressed')) !== 'true') throw Error('it forgot the choice of pinyin letters'); return after;
      });
      await check('a half-typed passage goes on after a reload', async () => {
        await click('again'); await type(letters.slice(0, half).join('')); await collect(); await load(); await type(letters.slice(half).join('')); return ended(true);
      });
      await check('Chinese keyboard: a whole passage of characters', async () => {
        await collect(); await load(); await mode('hanzi'); await type(P.words.map(w => w.z).join('')); return ended(true);
      });
      await check('Chinese keyboard: half-typed pinyin is not a mistake', async () => {
        await collect(); await load(); await mode('hanzi');
        for (const [i, w] of P.words.entries()) {
          const order = ['Safari', 'Chrome', 'Firefox'][i % 3], all = w.p.join(' ');
          const early = await js(page.compose, [...all].map((_, k) => all.slice(0, k + 1)), w.z, order);
          if (early) throw Error(`with "${all}" typed and no character chosen yet, the page says: ${early}`);
          await until(`${w.z} is not taken when the events come in the order of ${order}`, 2, () => document.getElementById('box').value === '');
        }
        return await ended(true) + ', events in the order of Safari, Chrome and Firefox';
      });
    }
    if (await js(() => !!document.querySelector('[data-area]'))) await check('the other screens open and can be read', async () => {
      await collect(); await load(); const names = await js(() => [...document.querySelectorAll('nav [data-area]')].map(b => b.dataset.area));
      for (const a of [...names, '#status']) {
        await place(a[0] === '#' ? a : `nav [data-area=${a}]`); await sleep(300);
        const wide = await js(() => document.documentElement.scrollWidth - innerWidth), bad = (await js(page.contrast)).find(x => x.ratio < 3); await shot('screen ' + a.replace('#', ''));
        if (wide > 0) throw Error(`${a} is ${wide} pixels wider than the window`); if (bad) throw Error(`${a}: cannot be read: ${bad.text}`);
      }
      return names.join(', ') + ', status';
    });
    if (await js(() => !!document.getElementById('glist'))) await check('the games start', async () => {
      await collect(); await load(); const open = async () => { await place('nav [data-area=games]'); await until('the list of games is empty', 10, () => document.querySelectorAll('#glist button').length > 0) };
      await open(); const n = await js(() => document.querySelectorAll('#glist button').length);
      for (let i = 1; i <= n; i++) {
        if (i > 1) await open(); await press(`#glist .game:nth-child(${i}) button`);
        await until(`game ${i} shows no Chinese characters`, 10, () => /\p{Script=Han}/u.test(document.getElementById('stage').innerText)); await sleep(500); await shot('game ' + i);
        await click('gquit'); await until(`game ${i} does not stop`, 5, () => !document.body.classList.contains('playing'));
      }
      return n + ' games';
    });
    if (photo) await check('a photo becomes practice', async () => {
      await collect(); await load(); const t = Date.now(); await type(photo, 'input[type=file]');   // works for a hidden file input too
      await until('no Chinese text came out of the photo', limit * .7, () => [...document.querySelectorAll('textarea')].some(a => /\p{Script=Han}/u.test(a.value)));
      const s = Math.round((Date.now() - t) / 1000), text = await js(() => [...document.querySelectorAll('textarea')].find(a => a.value).value); await shot('photo');
      await click('make'); await until('it did not become a sheet', 5, page.shown, 'sheet');
      if (!await js(t => [...document.getElementById('sheet').textContent].filter(c => /\p{Script=Han}/u.test(c)).every(c => t.includes(c)), text)) throw Error('the sheet shows other text');
      return `${s} seconds, ${[...text].filter(c => /\p{Script=Han}/u.test(c)).length} characters: ${text.replace(/\s+/g, ' ').slice(0, 24)}`;
    });
    await check('no script errors in the whole run', async () => { await collect(); if (errors.length) throw Error([...new Set(errors)].join('; ')) });
    await check('the page asks no other host', async () => { const o = [...others].filter(h => !/mozilla|firefox/.test(h)); if (o.length) throw Error('It asked ' + o.join(', ')) });   // Firefox itself asks Mozilla
  } catch (e) { failed++; console.log(`FAIL ${name}: ${e.message}`) }
  finally { if (/session/.test(base)) await call('DELETE', '').catch(() => {}); stop(driver); server.close(); server.closeAllConnections() }
}

(async () => {
  const t = Date.now(), found = engines.filter(e => has(e[1]) || console.log(`skip ${e[0]}: ${e[1]} is not installed`)), jobs = found.flatMap(e => [[e, false], [e, true]]);
  if (!found.length) { failed++; console.log('FAIL no other browser is installed') }
  setTimeout(() => { console.log(`FAIL it took more than ${limit} seconds`); process.exit(1) }, limit * 1000).unref();
  if (packed) fs.writeFileSync(temp + '/page.html', hooked(fs.readFileSync(root, 'utf8')));
  let display;
  if (has('Xvfb')) {   // WebKit needs a screen
    const x = start('Xvfb', ['-displayfd', '3', '-screen', '0', '1280x1024x24', '-nolisten', 'tcp'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe'] });
    display = ':' + await new Promise(r => x.stdio[3].once('data', d => r(String(d).trim())));
  }
  await Promise.all([0, 1].map(async () => { while (jobs.length) { const [e, dark] = jobs.shift(); await run(e, display, dark) } }));   // two at a time
  console.log(`${failed ? failed + ' failed' : 'All good'} in ${found.length} browsers, ${Math.round((Date.now() - t) / 1000)} seconds.`); process.exit(failed ? 1 : 0);
})();
