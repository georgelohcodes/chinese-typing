// Homework, student cards, the privacy page and the owner's page in the browser. Needs "node supabase/local.js" first; without it this test is skipped.
//   --shots=<folder> saves pictures
const eq = require('assert').strict, { spawnSync } = require('child_process'), { setup, PHONE, LAPTOP } = require('./help/browser.js');
const sql = q => { const r = spawnSync('docker', ['exec', '-i', 'supabase_db_chinese-typing', 'psql', '-U', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1'], { input: q, encoding: 'utf8' }); if (r.status) throw Error(r.stderr); return r.stdout.trim(); };
(async () => {
  const { post, person, shot, open, heading, ask, pick, body, wide, ok, end } = await setup('window.OWNER = {"name":"A. Person","mail":"hello@example.com"};');
  const [lin, amy, ben] = await Promise.all(['lin', 'amy', 'ben'].map(person)), rpc = (w, f, b) => post('/rest/v1/rpc/' + f, b, w.token), school = await rpc(lin, 'make_school', { name: 'Sunrise School', me: 'Ms Lin' }), id = await rpc(lin, 'make_class', { school, name: 'HSK 1, Monday' }), code = (await rpc(lin, 'my_classes', { school }))[0].code;
  for (const [w, name] of [[amy, 'Amy'], [ben, 'Ben']]) eq.equal(await rpc(w, 'join_class', { code, name }), '');
  let t, a, k, card; const type = async p => { await p.evaluate(() => { const $ = id => document.getElementById(id); for (let n = 0; n < 900 && $('end').hidden; n++) { const c = document.querySelector('.c.now b span'); if (!c) break; $('box').value = c.textContent; $('box').dispatchEvent(new InputEvent('input', { bubbles: true })); } }); await p.waitForSelector('#end:not([hidden])', { timeout: 5000 }); };
  await ok('the teacher gives a passage and an own text, in a few taps', async () => {
    t = await open(lin, LAPTOP, '#teach'); await body(t, /Homework/); await t.click('#tbody >> text=Give homework'); await pick(t, /Which text/, 'HSK 1'); await heading(t, /HSK 1/); await shot(t, 'h1-texts'); await t.locator('#abuttons button').first().click(); await pick(t, /Which exercise/, 'Copy it'); await heading(t, /due/); await shot(t, 'h2-due'); await pick(t, /due/, 'Due tomorrow'); await body(t, /0 of 2 done/);
    await t.click('#tbody >> text=Give homework'); await pick(t, /Which text/, 'Type or paste'); await ask(t, /paste the text/, 'hello', 'Next'); await t.waitForFunction(() => /no Chinese/.test(document.querySelector('#amsg').textContent)); await ask(t, /paste the text/, '我家有三口人。\n爸爸喜欢喝茶。', 'Next'); await pick(t, /Which exercise/, 'Fill the gaps'); await ask(t, /due/, '2020-01-01', 'Give homework'); await t.waitForFunction(() => /today on/.test(document.querySelector('#amsg').textContent)); await pick(t, /due/, 'Due tomorrow'); await body(t, /Fill the gaps/); await wide(t, 'class');
  });
  await ok('the student sees it first, does it, and it is handed in', async () => {
    a = await open(amy, PHONE); await a.waitForFunction(() => /Homework for HSK 1, Monday, due tomorrow/.test(document.querySelector('#go').innerText)); eq.equal(await a.locator('#hw button').count(), 1); await wide(a, 'home'); await shot(a, 'h3-student-home');
    await a.click('#go'); await a.waitForSelector('#work:not([hidden]),#choose:not([hidden])'); if (await a.isVisible('#choose')) await a.click('[data-mode=type]'); await type(a); eq.match(await a.textContent('#tip'), /^Homework done\./); await shot(a, 'h4-done');
    await a.click('#back'); await a.waitForFunction(() => /due tomorrow. Fill the gaps/.test(document.querySelector('#go').innerText) && document.querySelector('#hw').hidden);
    await t.click('#unteach'); await t.click('#teacher'); await body(t, /1 of 2 done/);
  });
  await ok('without internet it waits and is handed in later', async () => {
    await a.click('#go'); await a.waitForSelector('#work:not([hidden])'); await a.context().setOffline(true); await type(a); eq.match(await a.textContent('#tip'), /^Homework done\./); await a.waitForTimeout(500); eq.ok(JSON.parse(await a.evaluate(() => localStorage['hanzi-typing-handin'])).length); await a.context().setOffline(false);
    await a.waitForFunction(() => localStorage['hanzi-typing-handin'] == '[]', null, { timeout: 15000 }); await t.click('#unteach'); await t.click('#teacher'); await t.waitForFunction(() => (document.querySelector('#tbody').innerText.match(/1 of 2 done/g) || []).length == 2); await t.locator('.task summary').first().click(); await body(t, /Not done yet[\s\S]*Ben/); await shot(t, 'h5-teacher');
  });
  await ok('cards for children: made, shown once, a new one for a lost one', async () => {
    await t.click('text=Make student cards'); await heading(t, /Who needs/); await ask(t, /Who needs/, 'Tim\n\n Zoe \nMax', 'Make the cards'); await body(t, /3 student cards/); eq.equal(await t.locator('.cards code').count(), 3); await wide(t, 'cards'); await shot(t, 'c1-cards'); card = (await t.locator('.cards > div', { hasText: 'Tim' }).locator('code').textContent());
    await t.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await t.waitForTimeout(300); eq.equal(await t.locator('.cards code').count(), 3, 'coming back to the page keeps them'); await t.click('#tbody >> text=Done'); await body(t, /Students/); eq.ok(t.said.some(s => /only once/.test(s)));
    await t.locator('#pupils .pupil', { hasText: 'Zoe' }).locator('summary').click(); await t.locator('#pupils .pupil', { hasText: 'Zoe' }).locator('text=New card').click(); await body(t, /^Student card/); await t.click('#tbody >> text=Done'); await body(t, /Students/);
  });
  await ok('a child signs in with the card, without an email address', async () => {
    k = await open(null, PHONE); await k.click('#look'); await k.click('[data-area=me]'); await k.click('#card'); await ask(k, /code on your card/, 'ABCD', 'Sign in'); await k.waitForFunction(() => /You typed 4/.test(document.querySelector('#amsg').textContent)); await ask(k, /code on your card/, 'AAAA AAAA AAAA', 'Sign in'); await k.waitForFunction(() => /code is wrong/.test(document.querySelector('#amsg').textContent)); await shot(k, 'c2-child');
    await ask(k, /code on your card/, card.toLowerCase(), 'Sign in'); await k.waitForFunction(() => /Homework for HSK 1, Monday/.test(document.querySelector('#go').innerText)); await k.click('[data-area=me]'); await k.waitForFunction(() => /Student card of Tim/.test(document.querySelector('#minesay').textContent)); const all = await k.innerText('#me'); eq.ok(!/card\.invalid|Delete my account|Remind me|I teach|Leave/.test(all)); await k.locator('#mine').scrollIntoViewIfNeeded();
  });
  await ok('a child under 13 with a class link is told about the card', async () => { const p = await open(null, PHONE); await p.evaluate(() => localStorage['hanzi-typing-young'] = 1); await p.goto(p.url().split('#')[0] + '#class=' + code); await p.reload(); await heading(p, /student card/); });
  await ok('the next child on the same device starts fresh', async () => {
    const p = await open(null, PHONE); await p.evaluate(() => { const s = { met: true, game: { points: 50, done: 1, days: {}, log: [] } }; localStorage['hanzi-typing-v1'] = JSON.stringify(s); }); await p.reload(); await p.waitForFunction(() => window.Account); await p.click('[data-area=me]'); await p.click('#card'); await ask(p, /code on your card/, card, 'Sign in'); await pick(p, /Who did/, 'Somebody else'); await p.waitForFunction(() => /Homework for/.test(document.querySelector('#go').innerText)); eq.equal(await p.evaluate(() => JSON.parse(localStorage['hanzi-typing-v1']).game.points), 0);
  });
  await ok('the privacy page names who runs the site', async () => { await k.click('#toprivacy'); await k.waitForSelector('#privacy:not([hidden])'); eq.match(await k.textContent('#owner'), /A\. Person.*hello@example\.com/); await wide(k, 'privacy'); await shot(k, 'p1-privacy'); await k.click('#unprivacy'); await k.waitForSelector('#home:not([hidden])'); });
  await ok('the owner sets the seats of a school', async () => {
    sql(`insert into owners values ('${ben.d.user.id}')`); try { const o = await open(ben, LAPTOP, '#owner'); await body(o, /Sunrise School/); await shot(o, 'o1-owner'); await o.locator('.lines button', { hasText: lin.mail }).click(); await ask(o, /How many seats/, '250', 'Next'); await ask(o, /until which day/, '2030-06-30', 'Save'); await body(o, /of 250 seats, until 2030-06-30/); } finally { sql(`delete from owners where person = '${ben.d.user.id}'`); }
    await t.click('#tclasses >> text=Whole school'); await body(t, /250 seats, until 30 June 2030/);
  });
  await end();
})();
