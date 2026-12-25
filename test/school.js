// The teacher's screens in the browser: a school from its first minute to a full class. Needs "node supabase/local.js" first; without it this test is skipped.
//   --shots=<folder> saves pictures
const eq = require('assert').strict, fs = require('fs'), { setup, PHONE, LAPTOP } = require('./help/browser.js'), Progress = require('../progress.js');
(async () => {
  const { post, code, mailOf, person, shot, open, heading, ask, body, wide, ok, end } = await setup();
  
  const [boss, ann, ...kids] = await Promise.all(['boss', 'ann', 'k', 'k', 'k', 'k', 'k', 'k', 'k'].map(person)); let b, a, link;
  await ok('a school and its first class in four answers', async () => {
    b = await open(boss, LAPTOP); await b.click('[data-area=me]'); await b.click('#teacher'); await ask(b, /school called/, 'Sunrise Mandarin School', 'Next'); await ask(b, /your name/, 'Ms Lin', 'Next'); await ask(b, /class called/, 'HSK 3, Monday', 'Make the class');
    await body(b, /No students yet/); eq.match(await b.textContent('.code b'), /^[A-Z2-9]{6}$/); link = '#class=' + await b.textContent('.code b'); await wide(b, 'empty class');
  });
  await ok('a new student opens the link, signs in, joins', async () => {
    const p = await open(null, PHONE, link); await ask(p, /born/, '1995', 'Next'); const mail = mailOf('new'); await ask(p, /email/, mail, 'Send'); await heading(p, /code/); await p.fill('#afield', await code(mail)); await heading(p, /HSK 3, Monday/); await shot(p, 's1-join'); eq.match(await p.textContent('#asay'), /Sunrise.*Not your email/); await ask(p, /your name/, 'Mei', 'Join'); await p.waitForFunction(() => /HSK 3, Monday, Sunrise Mandarin School, as Mei/.test(document.querySelector('#groups').textContent)); await shot(p, 's2-joined');
    const q = await open(kids[6], PHONE, '#class=AAAAAA'); await heading(q, /does not work/);
  });
  await ok('the class with students: who practised, who did not, what is hard', async () => {
    const c = link.slice(7), LIST = [['Anna', [0, 1, 2, 3, 5, 6], 1, '熊猫 动物园'], ['Ben', [0, 2, 4], 4, '熊猫 终于'], ['Chloe', [1, 2], 2, '熊猫'], ['David <b>x</b>', [5, 6], 9, '终于 太阳'], ['Emma', [], 0, ''], ['=1+1', [0], 3, '太阳']], P = {}; const w = global.window = {}; require('../passages.js');
    await Promise.all(LIST.map(async ([name, days, slips, words], i) => { let g = Progress.clean(null); for (const d of [...days].reverse()) g = Progress.add(g, { kind: 'page', id: '3-' + (1 + d % 5), ex: d % 3, total: 60, slips, run: 20, cpm: 30 }, Date.now() - d * 864e5 - (d ? 0 : 1000)).state; await post('/rest/v1/saves', { data: { game: g, book: Object.fromEntries(words.split(' ').filter(Boolean).map(z => [z, { left: 2, n: 1, at: 1, p: [...z].map(() => 'x') }])) } }, kids[i].token); eq.equal(await post('/rest/v1/rpc/join_class', { code: c, name }, kids[i].token), ''); }));
    await b.evaluate(() => { document.querySelector('#tclasses button:nth-child(2)').click(); }); await body(b, /3 of 7 practised today/); await body(b, /Not started yet: \d[\s\S]*Emma[\s\S]*Not seen for 3 days or more: \d[\s\S]*David[\s\S]*Doing well: \d[\s\S]*Anna/); await body(b, /Words the class misses/); eq.equal(await b.locator('.pupil').count(), 7); eq.match(await b.textContent('#tbody > .chips'), /^熊猫.*3 students/); eq.equal(await b.locator('.pupil b b').count(), 0, 'a name is text, never code');
    await wide(b, 'class'); await b.locator('.pupil', { hasText: 'Ben' }).locator('summary').click(); await shot(b, 't1-class'); const [d] = await Promise.all([b.waitForEvent('download'), b.click('text=Save as a table')]), csv = fs.readFileSync(await d.path(), 'utf8'); eq.ok(csv.includes('"\'=1+1"'), 'no formula'); eq.equal(csv.trim().split('\r\n').length, 8); eq.match(d.suggestedFilename(), /^HSK-3-Monday-\d{4}-/);
    await b.locator('.pupil', { hasText: '=1+1' }).locator('summary').click(); await b.locator('.pupil[open]', { hasText: '=1+1' }).locator('button').click(); await body(b, /of 6 practised/);
  });
  await ok('a second teacher: invited, sees only the own class, then shares one', async () => {
    await b.click('text=Whole school'); await body(b, /6 students, 30 seats/); await b.click('text=Invite a teacher'); await ask(b, /email address/, ann.mail, 'Invite'); await heading(b, /send them the link/); await b.click('#abuttons >> text=Done'); await body(b, /Invited, not here yet/);
    a = await open(ann, PHONE, '#teach'); await ask(a, /Join “Sunrise/, 'Mr Tan', 'Join'); await body(a, /no class yet/); eq.equal(await a.isVisible('text=Whole school'), false); await a.click('text=New class'); await ask(a, /class called/, 'Beginners', 'Make'); await body(a, /No students yet/); eq.equal(await a.locator('#tclasses button').count(), 2);
    await b.click('#tclasses >> text=HSK 3, Monday'); await body(b, /of 6 practised/); await b.click('#tbody >> text=Teachers'); await heading(b, /Who teaches/); await b.click('text=Mr Tan: no'); await b.waitForSelector('text=Mr Tan: yes'); await b.click('#abuttons >> text=Done'); await body(b, /of 6/);
    await a.click('#unteach'); await a.click('#teacher'); await a.waitForSelector('#teach'); await a.click('#tclasses >> text=HSK 3, Monday'); await body(a, /of 6 practised today/); await wide(a, 'phone'); await shot(a, 't2-phone'); await b.click('text=Whole school'); await body(b, /Mr Tan, Ms Lin/); await wide(b, 'school'); await shot(b, 't3-school');
  });
  await ok('the phone shows the school page too, and no internet is said plainly', async () => { await b.setViewportSize({ width: 340, height: 700 }); await wide(b, 'small'); await shot(b, 't4-school-small'); await b.context().setOffline(true); await b.locator('#tclasses button').nth(1).click(); await b.waitForSelector('#tbody button:has-text("Try again")', { timeout: 8000 }); await b.context().setOffline(false); await b.click('#tbody button:has-text("Try again")'); await body(b, /practised today|No students/); });
  await ok('a removed teacher sees nothing any more', async () => { await b.click('text=Whole school'); await body(b, /Mr Tan/); await b.locator('.lines div', { hasText: ann.mail }).locator('text=Remove').click(); await b.waitForFunction(m => !document.querySelector('#tbody').innerText.includes(m), ann.mail); await a.click('#unteach'); await a.click('#teacher'); await heading(a, /school called/); });
  await end();
})();
