// Accounts and reminders in the browser, against the local server. Needs "node supabase/local.js" first; without it only the site without accounts is checked.
//   --shots=<folder> saves pictures of the screens
const { chromium } = require('playwright'), eq = require('assert').strict, http = require('http'), fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
const S = require('../supabase/local.js').status(), shots = (process.argv.find(a => a.startsWith('--shots=')) || '').slice(8), TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', webmanifest: 'application/manifest+json' };
let withServer = true, mail = true;
const server = http.createServer((q, r) => { const f = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'); if (f == '/config.js' && !withServer) return r.writeHead(200, { 'content-type': TYPES.js }).end('window.SERVER = null;'); if (f == '/config.js' && withServer && S) return r.writeHead(200, { 'content-type': TYPES.js }).end(`window.SERVER = ${JSON.stringify({ url: S.url, key: S.key, push: S.env.PUSH_PUBLIC, mail })};`); fs.readFile(path.join(root, f), (e, d) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' }).end(d)); });
const PHONE = { viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, LAPTOP = { viewport: { width: 1280, height: 800 } };
const mails = async mail => (await (await fetch(S.mail + '/api/v1/search?query=' + encodeURIComponent('to:' + mail))).json()).messages;
const code = async (mail, n = 1) => { for (let i = 0; i < 60; i++) { const l = await mails(mail); if (l.length >= n) return /\b\d{6}\b/.exec((await (await fetch(S.mail + '/api/v1/message/' + l[0].ID)).json()).Text)[0]; await new Promise(r => setTimeout(r, 100)); } throw Error('no mail'); };
const st = p => p.evaluate(() => JSON.parse(localStorage['hanzi-typing-v1'] || '{}')), points = async p => (await st(p)).game.points;
const on = (p, id) => p.waitForSelector('#' + id, { state: 'visible', timeout: 8000 });
const heading = (p, re) => p.waitForFunction(s => !document.querySelector('#account').hidden && new RegExp(s).test(document.querySelector('#accounth').textContent), re.source, { timeout: 8000 });
const click = (p, text) => p.locator('#account button', { hasText: text }).first().click();
const saved = p => p.waitForFunction(() => Account.state == 'saved' && Merge.same(JSON.parse(localStorage['hanzi-typing-base']).data.game, JSON.parse(localStorage['hanzi-typing-v1']).game), null, { timeout: 12000 });
let run = 0; const mailOf = () => `s${Date.now()}${run++}@example.com`;
(async () => {
  await new Promise(r => server.listen(0, r)); const home = `http://localhost:${server.address().port}/`, browser = await chromium.launch();
  const shot = async (p, n) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await p.waitForTimeout(250); await p.screenshot({ path: path.join(shots, n + '.png') }); } };
  // A device with some practice behind it: points come from the page's own rules
  async function device({ size = PHONE, played = ['1-1'], push = false, year = 0 } = {}) {
    const c = await browser.newContext(size), p = await c.newPage(); p.errors = []; p.on('pageerror', e => p.errors.push(e.message)); p.on('dialog', d => { p.asked = d.message(); d.accept(); });
    if (push) await p.addInitScript(() => { Object.defineProperty(Notification, 'permission', { get: () => window.may || 'default' }); Notification.requestPermission = async () => window.may = window.answer || 'granted';
      PushManager.prototype.getSubscription = async () => null; PushManager.prototype.subscribe = async () => ({ options: {}, unsubscribe: async () => true, toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/test' + Math.random(), keys: { p256dh: 'BP', auth: 'AA' } }) }); });
    await p.goto(home); await p.waitForFunction(() => window.Games && (window.Account !== undefined || !document.querySelector('script[src="account.js"]')));
    await p.evaluate(played => { let g = Progress.clean(null); for (const [i, id] of played.entries()) g = Progress.add(g, { kind: 'page', id, ex: 0, total: 20, slips: 0, run: 20, cpm: 30 }, Date.now() - 5000 + i + Math.floor(Math.random() * 3000)).state; const o = JSON.parse(localStorage['hanzi-typing-v1'] || '{}'); localStorage['hanzi-typing-v1'] = JSON.stringify({ ...o, met: true, id: played[0] || '1-1', game: g }); }, played);
    await p.reload(); await on(p, 'home'); await p.waitForFunction(() => window.Games); return p;
  }
  async function signIn(p, mail, n = 1) {
    await p.click('#keep button'); await heading(p, /born/); await p.fill('#afield', '1990'); await click(p, 'Next'); await heading(p, /email/); await p.fill('#afield', mail); await click(p, 'Send me a code'); await heading(p, /code/); await p.fill('#afield', await code(mail, n));
  }
  const more = (p, id) => p.evaluate(id => { const k = 'hanzi-typing-v1', o = JSON.parse(localStorage[k]); o.game = Progress.add(o.game, { kind: 'page', id, ex: 0, total: 20, slips: 0, run: 20, cpm: 30 }).state; localStorage[k] = JSON.stringify(o); dispatchEvent(new StorageEvent('storage', { key: k })); Account.touch(); }, id);
  const TESTS = {
    'without a server the site says nothing about accounts': async () => { withServer = false; try { const p = await device(); eq.equal(await p.isVisible('#keep button'), false); await p.click('[data-area=me]'); await on(p, 'me'); eq.equal(await p.isVisible('#mine'), false); eq.deepEqual(p.errors, []); } finally { withServer = true; } },
    'sign in on a phone, everything is on the laptop': async () => {
      const mail = mailOf(), a = await device({ played: ['1-1', '1-2'], push: true }), had = await points(a); await shot(a, '1-home'); await a.click('#keep button'); await heading(a, /born/); await shot(a, '2-year'); await click(a, 'Not now'); await on(a, 'home'); eq.equal(await a.isVisible('#keep button'), false);
      await a.click('[data-area=me]'); await a.click('#minedo button'); await heading(a, /born/); await a.fill('#afield', '19'); await click(a, 'Next'); eq.match(await a.textContent('#amsg'), /4 digits/); await a.fill('#afield', '1990'); await a.keyboard.press('Enter'); await heading(a, /email/); await shot(a, '3-email');
      await a.fill('#afield', 'nonsense'); await click(a, 'Send'); await a.waitForFunction(() => /does not work/.test(document.querySelector('#amsg').textContent)); await a.fill('#afield', mail.toUpperCase()); await click(a, 'Send'); await heading(a, /code/); await shot(a, '4-code');
      await a.fill('#afield', '000000'); await a.waitForFunction(() => /wrong or too old/.test(document.querySelector('#amsg').textContent)); await a.fill('#afield', await code(mail)); await heading(a, /remind you each day/); await shot(a, '5-reminder');
      eq.equal(await points(a), had); await a.fill('#afield', '18:40'); await click(a, 'Remind me'); await on(a, 'home'); await a.click('[data-area=me]'); await a.waitForFunction(() => /Saved\. Reminder at 18:40\./.test(document.querySelector('#minesay').textContent)); await a.locator('#mine').scrollIntoViewIfNeeded(); await shot(a, '6-progress');
      const b = await device({ size: LAPTOP, played: [] }); await b.click('[data-area=me]'); await b.click('#minedo button'); await b.fill('#afield', '1990'); await click(b, 'Next'); await b.fill('#afield', mail); await click(b, 'Send'); await b.waitForFunction(() => document.querySelector('#amsg').textContent || /code/.test(document.querySelector('#accounth').textContent));
      if (/Too many/.test(await b.textContent('#amsg'))) { await b.waitForTimeout(20500); await click(b, 'Send'); } await heading(b, /code/); await b.fill('#afield', await code(mail, 2)); await b.waitForFunction(() => /remind/.test(document.querySelector('#accounth').textContent) || !document.querySelector('#home').hidden); eq.equal(await points(b), had); eq.equal((await st(b)).id, (await st(a)).id);
      eq.deepEqual([...a.errors, ...b.errors], []);
      // both practise, one without internet
      await b.context().setOffline(true); await more(b, '1-4'); await b.waitForFunction(() => Account.state == 'offline', null, { timeout: 25000 }); await more(a, '1-5'); await saved(a); await b.context().setOffline(false); await saved(b); await a.evaluate(() => Account.save()); await saved(a);
      const [x, y] = [await st(a), await st(b)]; eq.equal(x.game.points, y.game.points); eq.equal(x.game.done, 4); eq.deepEqual(Object.keys(x.game.stars).sort(), ['1-1', '1-2', '1-4', '1-5']);
      // sign out: this device is empty, the account is not
      await b.click('[data-area=me]'); await b.locator('#minedo button', { hasText: 'Sign out' }).click(); await b.waitForFunction(() => !Account.me && /Sign in/.test(document.querySelector('#minedo').textContent)); eq.equal(await points(b), 0); await a.evaluate(() => Account.save()); eq.equal(await points(a), x.game.points);
      // delete: this device keeps its work
      await a.click('[data-area=learn]'); await a.click('[data-area=me]'); await a.locator('#minedo button', { hasText: 'Delete my account' }).click(); await heading(a, /Delete/); await shot(a, '7-delete'); await click(a, 'Delete my account'); await a.waitForFunction(() => !Account.me && !document.querySelector('#me').hidden); eq.equal(await points(a), x.game.points); eq.deepEqual([...a.errors, ...b.errors], []);
    },
    'the answer gets lost after saving: nothing counts twice': async () => {
      const mail = mailOf(), p = await device(); await signIn(p, mail); await p.waitForFunction(() => Account.state == 'saved'); let cut = 0;
      await p.route('**/rest/v1/saves?version*', async r => { if (cut++) return r.continue(); await r.fetch(); await r.abort(); }); await more(p, '1-3'); const want = await points(p); await p.waitForFunction(() => Account.state == 'offline', null, { timeout: 8000 }); await p.evaluate(() => Account.save()); await saved(p); eq.equal(cut >= 1, true); eq.equal(await points(p), want);
      const row = await p.evaluate(() => JSON.parse(localStorage['hanzi-typing-base'])); eq.equal(row.data.game.points, want); eq.deepEqual(p.errors, []);
    },
    'reload and practise signed in: real typing reaches the account': async () => {
      const mail = mailOf(), p = await device(); await p.evaluate(() => { const o = JSON.parse(localStorage['hanzi-typing-v1']); o.letters = true; localStorage['hanzi-typing-v1'] = JSON.stringify(o); }); await p.reload(); await signIn(p, mail); await p.waitForFunction(() => Account.state == 'saved'); await click(p, 'No, thanks').catch(() => {}); await on(p, 'home');
      await p.click('#go'); await p.click('[data-mode=type]'); await on(p, 'work'); await p.click('#box'); const id = (await st(p)).id;
      const letters = await p.evaluate(id => { const x = PASSAGES.find(x => x.id == id); return x.p.map((y, i) => /\p{Script=Han}/u.test([...x.s][i]) ? Engine.plain(y) : '').filter(Boolean); }, id); for (const l of letters) await p.keyboard.type(l);
      await on(p, 'end'); await saved(p); eq.equal((await st(p)).id, id); eq.ok(await p.isVisible('#end'), 'saving does not disturb the end screen'); eq.ok((await p.evaluate(() => JSON.parse(localStorage['hanzi-typing-base']).data.game.done)) == 2); await p.reload(); await p.waitForFunction(() => Account.state == 'saved'); eq.deepEqual(p.errors, []);
    },
    'born too late: no email question, practice goes on': async () => {
      const p = await device(), y = String(new Date().getFullYear() - 11); let asked = 0; p.on('request', r => { if (r.url().startsWith(S.url)) asked++; }); await p.click('#keep button'); await p.fill('#afield', y); await click(p, 'Next'); await heading(p, /without an account/); await shot(p, '8-young'); await click(p, 'Back to practice'); await on(p, 'home');
      eq.equal(await p.isVisible('#keep button'), false); await p.click('[data-area=me]'); eq.equal(await p.isVisible('#mine'), false); eq.equal(asked, 0); eq.ok(!JSON.stringify(await p.evaluate(() => ({ ...localStorage }))).includes('"' + y + '"'));
    },
    'the account is deleted on another device: practice goes on, sign in again': async () => {
      const mail = mailOf(), p = await device(); await signIn(p, mail); await p.waitForFunction(() => Account.state == 'saved'); const had = await points(p); await p.evaluate(async () => { const m = Account.me; await fetch(SERVER.url + '/rest/v1/rpc/delete_me', { method: 'POST', headers: { apikey: SERVER.key, authorization: 'Bearer ' + m.access, 'content-type': 'application/json' }, body: '{}' }); });
      await more(p, '1-3'); await p.waitForFunction(() => Account.state == 'again', null, { timeout: 9000 }); eq.ok(await points(p) > had); eq.equal(await p.evaluate(() => Account.enter('someone@example.com', '123456')), 'other'); eq.deepEqual(p.errors, []);
    },
    'notifications refused: the reminder comes by email; the link in it stops it': async () => {
      const mail = mailOf(), p = await device({ push: true }); await p.evaluate(() => window.answer = 'denied'); await signIn(p, mail); await heading(p, /remind you/); await p.evaluate(() => window.answer = 'denied'); await click(p, 'Remind me'); await p.waitForFunction(() => /by email/.test(document.querySelector('#amsg').textContent)); await click(p, 'Remind me by email'); await on(p, 'home'); eq.equal(await p.evaluate(() => Account.me.remind.mail), true);
      const { spawnSync } = require('child_process'), stop = spawnSync('docker', ['exec', 'supabase_db_chinese-typing', 'psql', '-U', 'postgres', '-Atc', `select stop from reminders r join auth.users u on u.id = r.student where email = '${mail}'`], { encoding: 'utf8' }).stdout.trim();
      const q = await device({ size: LAPTOP }); await q.goto(home + '#stop=' + stop); await heading(q, /No more reminders/); eq.equal(new URL(q.url()).hash, ''); await p.reload(); await p.waitForFunction(() => window.Account && Account.me && Account.me.remind === null); eq.deepEqual([...p.errors, ...q.errors], []);
    },
    'no mail service on the server: a reminder by email is never offered': async () => {
      mail = false; try { const p = await device({ push: true }); await signIn(p, mailOf()); await heading(p, /remind you/); await p.evaluate(() => window.answer = 'denied'); await click(p, 'Remind me'); await heading(p, /Notifications are blocked/); eq.doesNotMatch(await p.textContent('#account'), /email/i); await click(p, 'Go to practice'); await on(p, 'home');
        eq.equal(await p.evaluate(() => Account.me.remind), null); const q = await device(); await q.evaluate(() => Object.defineProperty(Notification, 'permission', { get: () => 'denied' })); await signIn(q, mailOf()); await on(q, 'home'); eq.deepEqual([...p.errors, ...q.errors], []); } finally { mail = true; }
    },
    'a notification arrives and is shown': async () => {
      const full = await chromium.launch({ channel: 'chromium' }), c = await full.newContext(); try { await c.grantPermissions(['notifications'], { origin: home.slice(0, -1) }); const p = await c.newPage(); await p.goto(home); const w = c.serviceWorkers()[0] || await c.waitForEvent('serviceworker'); await p.evaluate(() => navigator.serviceWorker.ready);
      const cdp = await c.newCDPSession(p), reg = new Promise(r => cdp.on('ServiceWorker.workerRegistrationUpdated', e => e.registrations[0] && r(e.registrations[0].registrationId))); await cdp.send('ServiceWorker.enable');
      const send = async data => cdp.send('ServiceWorker.deliverPushMessage', { origin: home.slice(0, -1), registrationId: await reg, data }), list = () => w.evaluate(async () => (await registration.getNotifications()).map(n => [n.title, n.body]));
      await send(JSON.stringify({ title: '12 words are ready to review', body: 'About two minutes.' })); for (let i = 0; i < 40 && !(await list()).length; i++) await p.waitForTimeout(50); eq.deepEqual(await list(), [['12 words are ready to review', 'About two minutes.']]);
      await send('damaged'); for (let i = 0; i < 40 && (await list())[0][0][0] == '1'; i++) await p.waitForTimeout(50); eq.deepEqual(await list(), [['Your next passage is ready', 'About three minutes.']]); } finally { await full.close(); }
    }
  };
  const names = Object.keys(TESTS), todo = S ? names : names.slice(0, 1); let bad = 0; if (!S) console.log('No local server: only the first check runs. Start it with: node supabase/local.js');
  const one = async n => { try { await TESTS[n](); console.log('ok   ' + n); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + e.stack.split('\n').slice(0, 12).join('\n     ')); } };
  await one(todo.shift()); const lane = async () => { while (todo.length) await one(todo.shift()); }; await Promise.all([lane(), lane(), lane()]);
  await browser.close(); server.close(); console.log(bad ? bad + ' failed' : 'All passed'); process.exit(bad ? 1 : 0);
})();
