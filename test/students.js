// Pretend students use the real page. Usage: node test/students.js [runs per student] [seed] [--only=<text>] [--break]
// Time is simulated, so a five-minute session takes about a second. Every student keeps their own count (class Count) and the page
// must say the same: mistakes, characters a minute, accuracy, stars, points, days in a row, seals, missed words.
// --break spoils the page once for each line of DAMAGE and wants to see a student notice it.
// These find bugs. They do not tell you whether real students enjoy or learn from the site.
const { chromium } = require('./nav'), fs = require('fs'), path = require('path');
global.window = {}; require('../passages.js');
const ALL = window.PASSAGES, { plain, HAN } = require('../engine.js'), { SEALS } = require('../progress.js');      // of the rules only the names of the seals
const root = path.join(__dirname, '..'), home = 'file://' + root + '/', args = process.argv.slice(2), nums = args.filter(a => /^\d+$/.test(a));
const breaking = args.includes('--break'), runs = +nums[0] || 2, seed = +nums[1] || 1, only = (args.find(a => a.startsWith('--only=')) || '').slice(7);
const PATIENCE = 30000, DAY = 864e5, START = new Date('2026-01-05T09:00:00').getTime();

// ms: time per key. pick: time to choose a character. err: chance of a wrong pick. group: typed at once (a character, a word, a sentence).
// again: types a wrong word again without deleting it. does: what they come for (nothing: type a passage).
const students = [
  { name: 'Beginner, slow, pinyin letters', levels: [1], letters: true, ms: 420, pick: 0, err: .06, hint: .15 },
  { name: 'Beginner, new to the keyboard', levels: [1, 2], ms: 450, pick: 1500, err: .12, hint: .2 },
  { name: 'Forgot to turn keyboard on', levels: [2], ms: 300, pick: 900, err: .05, hint: .05, latinFirst: true },
  { name: 'Middle level, types whole words', levels: [3, 4], ms: 200, pick: 500, err: .05, hint: .03, group: 'word' },
  { name: 'Careless and fast', levels: [3, 4], ms: 90, pick: 120, err: .2, hint: 0, group: 'word', again: true },
  { name: 'Phone, keyboard open', levels: [3, 5], phone: true, ms: 240, pick: 500, err: .06, hint: .05, group: 'word' },
  { name: 'Types the punctuation too', levels: [4], ms: 180, pick: 300, err: .03, hint: 0, group: 'word', punct: true },
  { name: 'Advanced, fast and accurate', levels: [5, 6], ms: 80, pick: 120, err: .01, hint: 0, group: 'word' },
  { name: 'Leaves for ten minutes, comes back', levels: [2], ms: 250, pick: 500, err: .05, hint: 0, group: 'word', leaves: true },
  { name: 'Fills the gaps, then other gaps', levels: [2, 5], ms: 200, pick: 500, err: .1, hint: .1, group: 'word', does: async s => { await s.open(); await s.passage({ ex: 'gaps' }); await s.passage({ ex: 'gaps', again: true, group: 'sentence' }); } },
  { name: 'Types from pinyin', levels: [1, 3], ms: 220, pick: 600, err: .1, hint: .1, group: 'word', does: async s => { await s.open(); await s.passage({ ex: 'recall' }); } },
  { name: 'Practises an own page', levels: [1], ms: 220, pick: 500, err: .06, hint: .04, group: 'word', again: true, does: ownPage },
  { name: 'Reviews missed words until none is left', levels: [2], ms: 200, pick: 400, err: .12, hint: .05, group: 'word', does: reviews },
  { name: 'Plays Word rain', levels: [1, 3], ms: 170, pick: 350, err: 0, hint: 0, does: rain },
  { name: 'Plays Same sound', levels: [2, 4], ms: 300, pick: 1700, err: .15, hint: 0, does: sameSound },
  { name: 'Two devices with "Save a copy"', levels: [1, 2], ms: 150, pick: 200, err: .08, hint: .05, group: 'word', does: twoDevices },
  { name: 'Comes back every day for ten days', levels: [1], ms: 120, pick: 500, err: .1, hint: .05, group: 'sentence', does: tenDays },
  { name: 'A child who hits random keys', levels: [1], letters: true, ms: 90, pick: 0, err: 0, hint: 0, does: randomKeys },
];
// [student, file, old, new]
const DAMAGE = [
  ['Careless', 'engine.js', '(this.misses[this.pos] || 0) + 1', '(this.misses[this.pos] || 0) + 2'],
  ['Leaves', 'app.js', 'keepRun(); pause(); return;', 'keepRun(); return;'],
  ['Beginner, new', 'app.js', 'slips: ix.length, run', 'slips: typer.mistakes, run'],
  ['Forgot', 'engine.js', "state = han ? 'wrong' : 'latin'", "state = 'wrong'"],
  ['Phone, keyboard', 'app.js', 'if (typer.pos != before) { seeNow();', 'if (typer.pos != before) {'],
  ['Fills', 'progress.js', 'right * (memory ? 2 : 1)', 'right'],
  ['Careless', 'engine.js', '100 * total / (total + mistakes)', '100 * (total - mistakes) / total'],
  ['own page', 'app.js', 'own: page && !!P.own', 'own: false'],
  ['Reviews', 'engine.js', 'else if (old && !--old.left) delete out[r.z];', 'else if (old) delete out[r.z];'],
  ['Word rain', 'games.js', 's.row = ok ? s.row + 1 : 0;', 's.row += 2;'],
  ['Same sound', 'games.js', 'ok = shown[i] == w.z', 'ok = true'],
  ['Two devices', 'app.js', 'book: updateBook(o.book, [])', 'book: {}'],
  ['ten days', 'progress.js', 'if (since < 6 ||', 'if (true ||'],
  ['ten days', 'progress.js', 'g.streak = Math.max(g.streak, streak(g.days, today));', ''],
  ['random keys', 'engine.js', "state === 'wrong' && this.state !== 'wrong'", "state === 'wrong'"],
];

const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
// Same-sound characters: the mistake real pinyin typists make most
const same = {}; for (const p of ALL) [...p.s].forEach((c, i) => { if (p.p[i]) (same[plain(p.p[i])] ||= new Set).add(c); });
const sum = list => list.reduce((a, b) => a + b, 0), sleep = ms => new Promise(r => setTimeout(r, ms));
const dayKey = t => new Date(t).toLocaleDateString('sv');       // 2026-01-05

// ---------- what a student did, by the rules as the page tells them. Written a second time on purpose: change it here too when a rule changes.
class Count {
  constructor() { Object.assign(this, { points: 0, chars: 0, done: 0, full: 0, row: 0, run: 0, fixed: 0, own: 0, rain: 0, pick: 0, most: 0, stars: {}, book: {}, days: {} }); }
  typed(right) { this.row = right ? this.row + 1 : 0; this.run = Math.max(this.run, this.row); }
  // Right in two rounds, and a missed word is off the list
  study(words) {
    let off = 0;
    for (const [z, ok] of words) if (!ok) this.book[z] = 2; else if (z in this.book && !--this.book[z]) { delete this.book[z]; off++; }
    return off;
  }
  // Any practice makes a day. One missed day a week does not break the row, and today is still open
  get streak() {
    const ok = n => this.days[dayKey(this.now - n * DAY)] > 0; let days = 0, since = 9;
    for (let n = ok(0) ? 0 : 1; ; n++) if (ok(n)) { days++; since++; } else if (since > 5 && ok(n + 1)) since = 0; else return days;
  }
  get today() { return this.days[dayKey(this.now)] || 0; }
  win(points, words) {
    const off = this.study(words), had = this.today; this.fixed += off; points += 5 * off;
    if (had < 100 && had + points >= 100) points += 20;
    if (had + points) this.days[dayKey(this.now)] = had + points;
    this.points += points; this.done++; this.most = Math.max(this.most, this.streak);
    return points;
  }
  exercise({ id, ex = 0, own, words, total, slips }) {
    const n = slips.size, share = total / (total + n); let stars = 0, points = (total - n) * (id && ex ? 2 : 1);
    if (id) {
      stars = !n ? 5 : n == 1 || share >= .95 ? 4 : share >= .9 ? 3 : share >= .8 ? 2 : 1;
      const s = this.stars[id] ||= [0, 0, 0], more = Math.max(0, stars - s[ex]);
      s[ex] += more; points += more * (own ? Math.min(10, Math.ceil(total / 4)) : 10); this.full += !n; this.own += !!own;
    }
    this.chars += total;
    return { stars, points: this.win(points, words) };
  }
  get allStars() { return Object.entries(this.stars).filter(([id]) => !id.startsWith('my')); }
  get seals() {
    const all = sum(Object.values(this.stars).map(sum)), level = new Set(this.allStars.map(([id]) => id[0]).filter(l => l < 7));
    const has = { open: this.done, full: this.full, row: this.run >= 50, three: Object.values(this.stars).some(s => sum(s) == 15), hundred: this.chars >= 100, thousand: this.chars >= 1000, tenthousand: this.chars >= 10000,
      days3: this.most >= 3, days7: this.most >= 7, days30: this.most >= 30, fix: this.fixed >= 20, own: this.own, rain: this.rain >= 30, pick: this.pick >= 15, stars: all >= 150, all: level.size == 6 };
    return SEALS.filter(s => has[s.id]).map(s => s.en).join(', ');
  }
}

// ---------- a student at a device with a simulated clock
class Student {
  constructor(b, u, run, k, damage) { Object.assign(this, { b, u, run, damage, R: rng(seed * 1000 + k * 50 + run), t: 0, count: new Count, wrong: [], rows: [], where: '', all: [] }); this.now = START; }
  bad(text) { this.wrong.push(`${this.u.name}${this.where && ' / ' + this.where} / seed ${seed}: ${text}`); }
  same(what, page, own) { if (JSON.stringify(page) != JSON.stringify(own)) this.bad(`${what}: the page says ${JSON.stringify(page)}, the student did ${JSON.stringify(own)}`); }
  any(list) { return list[Math.floor(this.R() * list.length)]; }
  set now(t) { this.time = t; this.count.now = t; } get now() { return this.time; }

  // saved: what this browser kept from the last visit
  async open(saved) {
    const { u, damage } = this, c = await this.b.newContext(u.phone ? { viewport: { width: 390, height: 430 }, hasTouch: true, isMobile: true } : { viewport: { width: 1200, height: 800 } }), p = await c.newPage();
    this.all.push(c); this.p = p; this.count.row = 0;
    p.setDefaultTimeout(PATIENCE); p.on('pageerror', e => this.bad('page error ' + e.message)); p.on('dialog', d => d.accept().catch(() => {}));
    await c.route(/^https?:/, r => { this.bad('asked another host: ' + r.request().url()); return r.abort(); });
    if (damage) await c.route('**/' + damage[1], r => {
      const old = fs.readFileSync(path.join(root, damage[1]), 'utf8'), body = old.replace(damage[2], () => damage[3]); if (body == old) this.unfit = true;
      return r.fulfill({ contentType: 'text/javascript; charset=utf-8', body });
    });
    await p.clock.install({ time: this.now });
    if (saved) { await p.goto(home + 'package.json'); await p.evaluate(all => { for (const k in all) localStorage.setItem(k, all[k]); }, saved); }
    await p.goto(home + 'index.html'); await this.until(() => p.evaluate(() => document.readyState == 'complete' && !!document.querySelector('#sheet .now')));
    this.now += 60000; await p.clock.pauseAt(this.now);
    this.s = await c.newCDPSession(p);
  }
  async until(f) { for (const end = Date.now() + PATIENCE; ;) { const x = await f(); if (x) return x; if (Date.now() > end) throw Error('waited too long for ' + f); await sleep(20); } }
  async pass(ms) { ms = Math.max(1, Math.round(ms)); await this.p.clock.runFor(ms); this.t += ms; this.now += ms; }
  wait(ms) { return this.pass(ms * (.6 + .8 * this.R())); }
  async option(sel) { const { p } = this; if (!await p.isVisible(sel)) await p.click('#options'); await p.click(sel); }

  // ----- the keyboard
  key() { this.first ??= this.t; }
  half(t) { return this.s.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length }); }
  async compose(py, out) {
    const { u } = this;
    if (u.letters) { for (const ch of py) { await this.p.keyboard.type(ch); this.key(); this.last = this.t; await this.wait(u.ms); } return; }
    for (let i = 0; i < py.length; i += 3) { await this.half(py.slice(0, i + 3)); this.key(); await this.wait(u.ms * Math.min(3, py.length - i)); }
    if ((await this.look()).tip) this.bad('the tip about letters comes while choosing a character');
    await this.wait(u.pick); await this.s.send('Input.insertText', { text: out }); await this.pass(2); this.last = this.t;
  }
  async erase() { for (let n = 0; n < 40 && await this.p.inputValue('#box'); n++) { await this.p.keyboard.press('Backspace'); await this.wait(this.u.ms); } }

  // ----- the sheet
  look() {
    return this.p.evaluate(() => {
      const $ = id => document.getElementById(id), c = document.querySelector('#sheet .now'), r = c && c.getBoundingClientRect();
      return { at: c ? +c.dataset.i : -1, wrong: $('box').classList.contains('wrong'), tip: $('msg').className == 'tip', hidden: !!c && (r.top < 0 || r.bottom > $('bar').getBoundingClientRect().top + 1) };
    });
  }
  sheet() {
    return this.p.$$eval('#sheet > *', all => all.map(c => {
      if (c.className == 'br') return { z: '\n', py: '', ask: false };
      const z = c.querySelector('b').textContent; return { z, py: c.querySelector('i').textContent, ask: /\p{Script=Han}/u.test(z) && !c.classList.contains('given') };
    }));
  }
  // Types what is on the sheet to the end, with this student's speed and mistakes. w: the word number of each character
  async type(w, group = this.u.group) {
    const { p, u, R, count } = this, cells = await this.sheet(), slips = new Set, total = cells.filter(c => c.ask).length, text = cells.map(c => c.z).join('');
    let mistakes = 0, away = 0; this.first = this.last = null;
    const next = i => { while (i < cells.length && !cells[i].ask) i++; return i < cells.length ? i : -1; };
    if (u.latinFirst) { await p.keyboard.type('ni'); this.key(); await this.wait(800); if (!(await this.look()).tip) this.bad('no tip about the keyboard'); await this.erase(); }
    for (let i = 0; i < cells.length;) {
      if (group != 'sentence' && !cells[i].ask) { if (u.punct && /[^\s\p{Script=Han}]/u.test(cells[i].z) && next(i) >= 0) { await p.keyboard.insertText(cells[i].z); this.key(); await this.wait(u.ms); } i++; continue; }
      let n = 1;
      if (group == 'word') while (cells[i + n]?.ask && w[i + n] === w[i]) n++;
      if (group == 'sentence') while (i + n < cells.length && !/[。！？\n]/.test(cells[i + n - 1].z)) n++;
      const part = cells.slice(i, i + n), asked = part.flatMap((c, j) => c.ask ? [j] : []), passed = to => { for (const j of asked) if (j < to) count.typed(!slips.has(i + j)); };
      if (!asked.length) { i += n; continue; }
      if (R() < u.hint) {
        await p.click('#hint'); slips.add(i + asked[0]); count.row = 0;
        if (await p.$eval('#sheet .now', c => [...c.querySelectorAll('i, b span')].some(e => getComputedStyle(e).visibility != 'visible'))) this.bad('the hint did not show');
      }
      const py = part.map(c => plain(c.py)).join('');
      if (R() < u.err) {
        const j = this.any(asked), z = part[j].z;
        if (u.letters) await this.compose(py[0] == 'z' ? 'q' : 'z');      // a key that cannot be right
        else await this.compose(py, part.map((c, x) => x == j ? this.any([...same[plain(c.py)] || []].filter(x => !text.includes(x))) || '龘' : c.z).join(''));
        passed(j); mistakes++; slips.add(i + j); count.row = 0;
        const now = await this.look(); if (!now.wrong || now.at != i + j) this.bad(`a wrong ${z} at ${i + j}: the page is at ${now.at} and shows ${now.wrong ? 'a' : 'no'} mistake`);
        if (!u.again) await this.erase();
        i += j; continue;
      }
      if (u.leaves && i > cells.length / 2 && !away) {
        const hide = on => p.evaluate(on => { Object.defineProperty(document, 'hidden', { value: on, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, on);
        await hide(true); await this.pass(600000); away = 600000; await hide(false);
      }
      await this.compose(py, part.map(c => c.z).join('')); passed(n); i += n;
      const now = await this.look(); if (now.at != next(i)) this.bad(`the page is at ${now.at}, the student at ${next(i)}`); if (now.hidden) this.bad('cannot see the next character at ' + i);
    }
    // A word is right when it was right everywhere
    const words = new Map; for (const k of new Set(w)) { const ix = w.flatMap((x, i) => x === k ? [i] : []), mine = ix.filter(i => cells[i].ask), z = ix.map(i => cells[i].z).join(''); if (mine.length) words.set(z, words.get(z) !== false && !mine.some(i => slips.has(i))); }
    return { total, mistakes, slips, words, ms: this.last - this.first - away };
  }
  // The end screen against the student's own count
  async check(what, did) {
    const { p, count } = this, won = count.exercise({ ...what, ...did }), cpm = Math.round(did.total / (did.ms / 60000));
    if (!await p.isVisible('#end')) throw Error('did not finish');
    const got = await p.evaluate(() => {
      const $ = id => document.getElementById(id), num = s => +s.replace(/[^\d.]/g, '');
      return { mistakes: num($('miss').textContent), accuracy: num($('acc').textContent), stars: $('five').hidden ? 0 : parseInt($('five').firstChild.getAttribute('aria-label')), points: parseInt(document.querySelector('#won .plus').textContent.replace(/,/g, '')), 'in a row': num($('row').textContent), cpm: num($('cpm').textContent), drill: !$('drill').hidden, 'words listed': $('missed').children.length };
    });
    this.same('the exercise', { ...got, cpm: Math.abs(got.cpm - cpm) <= Math.max(2, cpm * .03) ? cpm : got.cpm }, { mistakes: did.mistakes, accuracy: Math.round(100 * did.total / (did.total + did.mistakes)), stars: won.stars, points: won.points, 'in a row': count.row, cpm, drill: did.slips.size > 0, 'words listed': [...did.words.values()].filter(ok => !ok).length });
    await this.top();
    this.rows.push({ student: this.u.name, what: this.where, 'chars/min': cpm, accuracy: got.accuracy + '%', mistakes: did.mistakes, stars: won.stars, points: won.points, time: Math.floor(did.ms / 60000) + ':' + String(Math.floor(did.ms / 1000) % 60).padStart(2, '0') });
  }
  // The line at the top of the page
  async top() {
    const { count } = this, got = await this.p.evaluate(() => { const [points, days] = [...document.querySelectorAll('#status b')].map(b => +b.textContent.replace(/,/g, '')); return { points, days: days || 0, today: parseInt(document.querySelector('#status .today').textContent) || 0, missed: (() => { const o = JSON.parse(localStorage.getItem('hanzi-typing-v1')) || {}, due = Progress.due(o.words || {}).filter(z => !(z in o.book)).length, all = Object.keys(o.book || {}).length + due, shown = document.querySelector('[data-area=book]').textContent.replace(/^Review ?/, ''); return shown == (all > 12 ? '12+' : all || '') ? all - due : 'wrong: ' + shown; })() }; });
    this.same('the top line', got, { points: count.points, days: count.streak, today: count.today < 100 ? count.today : 0, missed: Object.keys(count.book).length });
  }
  // The progress screen
  async progress() {
    const { p, count } = this; await p.click('#status'); await p.waitForSelector('#me:not([hidden])');
    const got = await p.evaluate(() => ({ numbers: [...document.querySelectorAll('#numbers b')].map(b => parseInt(b.textContent.replace(/,/g, '')) || 0).filter((n, i) => i != 2), full: document.querySelectorAll('.month .full').length, seals: [...document.querySelectorAll('#seals li:not(.off) > b')].map(b => b.textContent).join(', ') }));
    this.same('the progress screen', got, { numbers: [count.chars, sum(count.allStars.map(([, s]) => sum(s))), count.run], full: Object.values(count.days).filter(n => n >= 100).length, seals: count.seals });
    await this.top();
  }
  // One passage in one exercise
  async passage({ ex = 'copy', level = this.u.levels[this.run % this.u.levels.length], again = false, group, P = again ? this.P : this.any(ALL.filter(x => x.level == level)) } = {}) {
    const { p, u } = this; this.P = P; this.where = P.id + (ex == 'copy' ? '' : ' ' + ex);
    if (again) await p.click('#retry');
    else {
      await p.click('[data-area=learn]'); await p.click(`[data-area="${P.level}"]`); await p.click(`[data-id="${P.id}"]`);
      if (u.letters) await this.option('#letters'); else await p.click(`[data-ex=${ex}]`);
      if (await p.isVisible('#retry')) await p.click('#retry');
    }
    await p.focus('#box'); await this.pass(100);
    this.same('the text', (await this.sheet()).map(c => c.z).join(''), P.s);
    await this.check({ id: P.id, ex: ['copy', 'gaps', 'recall'].indexOf(ex) }, await this.type(P.w, group));
  }
}
const byComma = cells => { let k = 0; return cells.map(c => HAN.test(c.z) ? k : -++k); };      // word numbers when every word stands between commas

// ---------- what the others come for
async function ownPage(s) {
  await s.open(); const { p } = s, P = s.any(ALL.filter(x => x.level < 4)), text = P.s.replace(/。”?/, '$&\n'), title = '第三课';
  s.where = 'text of ' + P.id;
  await p.click('[data-area=mine]'); await p.click('#paste'); await p.fill('#pagetitle', title); await p.fill('#pagetext', text); await s.pass(400); await p.click('#make'); await p.waitForSelector('#sheet .now');
  const part = await p.evaluate(([t, n]) => Lesson.make(t, n)[0], [text, title]); s.same('the text', (await s.sheet()).map(c => c.z).join(''), text.trim());
  await s.check({ id: 'my1-1', own: true }, await s.type(part.w));
  await p.click('#retry'); await s.check({ id: 'my1-1', own: true }, await s.type(part.w));
  await s.progress(); await p.click('[data-area=mine]');
  const card = await p.textContent('#list [data-id]'), n = sum(s.count.stars['my1-1']); if (!card.includes(title) || !new RegExp(`\\b${n} of 15\\b`).test(card)) s.bad(`the card says "${card}", the page has ${n} stars`);
}
async function reviews(s) {
  await s.open(); await s.passage(); const { p, u, count } = s;
  if (await p.isVisible('#drill')) { s.where += ' missed words'; await p.click('#drill'); await s.check({}, await s.type(byComma(await s.sheet()))); }
  u.err = u.hint = .04;
  for (let round = 1; Object.keys(count.book).length; round++) {
    if (round > 40) return s.bad('the list never gets empty');
    s.where = 'review ' + round; await p.click('[data-area=book]'); const cells = await s.sheet(), words = [...new Set(cells.map(c => c.z).join('').split(/[，。]/).filter(Boolean))], book = Object.keys(count.book);
    if (words.some(z => !book.includes(z)) || words.length != Math.min(12, book.length)) s.bad(`the review has ${words}, the student missed ${book}`);
    await s.check({}, await s.type(byComma(cells)));
  }
  await p.click('[data-area=book]'); await p.waitForSelector('#empty:not([hidden])'); await s.progress();
}
async function openGame(s, n) {
  const { p, u } = s, level = u.levels[s.run % u.levels.length]; s.where = 'HSK ' + level;
  await p.click('[data-area=games]'); await p.locator('#gfrom button').nth(level - 1).click(); await p.locator('#glist .main').nth(n).click();
}
async function gameOver(s, name, right, run, words) {
  const { p, count } = s; for (let n = 0; !await p.isVisible('#gover'); n++) { if (n > 60) throw Error('the game does not end'); await s.pass(100); }
  count[name] = Math.max(count[name], name == 'pick' ? run : right); const points = count.win(right, words), lost = [...words.values()].filter(ok => !ok).length;
  const got = await p.evaluate(() => { const num = s => +document.querySelector(s).textContent.replace(/\D/g, ''); return { right: num('#gright'), 'in a row': num('#grun'), best: num('#gbest'), points: num('#gwon .plus'), 'words listed': document.getElementById('gmissed').children.length }; });
  s.same('the game', got, { right, 'in a row': run, best: right, points, 'words listed': lost });
  s.rows.push({ student: s.u.name, what: s.where, 'words right': right, 'words missed': lost, points });
  await s.progress();
}
async function rain(s) {
  await s.open(); await openGame(s, 0); const { p, u } = s, sound = {}, words = new Map; let right = 0, row = 0, run = 0, seen = 0;
  Object.assign(sound, await p.evaluate(l => Object.fromEntries(Games.levelWords({ level: l }, 1e5).map(w => [w.z, w.p.map(Engine.plain).join('')])), +s.where.slice(4)));
  await p.evaluate(() => { window.landed = []; new MutationObserver(all => { for (const { target: e } of all) if (e.classList.contains('g-lost') && !e.classList.contains('g-away') && !e.told) { e.told = true; landed.push(e.querySelector('.g-face').textContent); } }).observe(document.querySelector('.g-sky'), { subtree: true, attributes: true, attributeFilter: ['class'] }); });
  const see = async () => {
    const now = await p.evaluate(() => ({ landed, rest: !!document.querySelector('.g-rest:not([hidden])'), lives: document.querySelectorAll('.g-lives i:not(.g-gone)').length, over: !!document.querySelector('.g-won') || !document.getElementById('gover').hidden, falling: [...document.querySelectorAll('.g-word:not(.g-hit):not(.g-lost) .g-face')].map(e => e.textContent) }));
    for (const z of now.landed.slice(seen)) { row = 0; words.set(z, false); } seen = now.landed.length; return now;
  };
  for (let n = 0; n < 900; n++) {
    let now = await see(); if (now.over || !now.lives) break;
    if (now.rest) { await s.s.send('Input.insertText', { text: '1' }); await s.pass(100); continue; }       // a helper after each wave
    const z = now.falling[0], py = sound[z]; if (!z) { await s.pass(150); continue; }
    for (let i = 3; now.falling.includes(z) && i < py.length + 3; i += 3) { await s.half(py.slice(0, i)); await s.wait(u.ms * 3); now = await see(); }
    if (now.falling.includes(z)) { await s.wait(u.pick); now = await see(); }
    if (!now.falling.includes(z)) { await s.half(''); await s.pass(2); continue; }       // too late
    await s.s.send('Input.insertText', { text: z }); await s.pass(2); right++; run = Math.max(run, ++row); words.set(z, words.get(z) !== false);
  }
  await gameOver(s, 'rain', right, run, words);
}
async function sameSound(s) {
  await s.open(); await openGame(s, 1); const { p, u, R } = s, words = new Map; let right = 0, row = 0, run = 0;
  const ask = () => p.evaluate(() => {
    const t = document.querySelector('.g-text'), out = !document.getElementById('gover').hidden || !t; if (out) return { out };
    const all = [...t.childNodes], gap = all.findIndex(e => e.classList?.contains('g-gap')), text = list => list.map(e => e.textContent).join('');
    return { busy: !!document.querySelector('.g-yes'), late: parseInt(document.querySelector('.g-time').textContent) == 0, before: text(all.slice(0, gap)), after: text(all.slice(gap + 1)), choices: [...document.querySelectorAll('.g-choice:not([hidden]) b')].map(b => b.textContent) };
  });
  for (let n = 0; n < 60; n++) {
    let q = await ask(); for (let k = 0; q.busy && k < 40; k++) { await s.pass(100); q = await ask(); }
    if (q.out || q.late || q.busy) break;
    // The right one is the one that stands in a passage
    const fits = q.choices.filter(z => ALL.some(P => P.s.includes(q.before + z + q.after))); if (fits.length != 1) { s.bad(`${fits.length} right answers (${q.choices}) for ${q.before}…${q.after}`); break; }
    await s.wait(u.pick); if ((await ask()).late) break;
    const ok = R() >= u.err, i = ok ? q.choices.indexOf(fits[0]) : s.any(q.choices.flatMap((z, i) => z == fits[0] ? [] : [i]));
    await p.keyboard.press(String(i + 1)); row = ok ? row + 1 : 0; run = Math.max(run, row); right += ok; words.set(fits[0], ok && words.get(fits[0]) !== false); await s.pass(20);
  }
  await gameOver(s, 'pick', right, run, words);
}
async function twoDevices(s) {
  const give = async () => { const [d] = await Promise.all([s.p.waitForEvent('download'), s.p.click('#status').then(() => s.p.click('#savecopy'))]); return fs.readFileSync(await d.path()); };
  const take = async buffer => { await s.p.click('[data-area=me]'); await s.p.setInputFiles('#loadcopy', { name: 'copy.json', mimeType: 'application/json', buffer }); await s.until(async () => (await s.p.textContent('#status b')).replace(/,/g, '') == s.count.points); await s.progress(); };
  await s.open(); await s.passage(); const first = { p: s.p, s: s.s }, one = s.count.row, a = await give();
  await s.open(); await take(a); await s.passage({ level: 2 }); const b = await give();
  Object.assign(s, first); s.count.row = one; await s.p.clock.pauseAt(s.now += 60000); await take(b); await s.passage({ level: 1 }); await s.progress();
}
async function tenDays(s) {
  let saved; const gone = s.run % 2 ? [2, 5] : [3];      // one day off is free, a second one in the same week is not
  for (let day = 0; day < 10; day++) {
    s.now = START + day * DAY; if (gone.includes(day)) continue;
    await s.open(saved); await s.top();
    for (let n = 0; s.count.today < 100; n++) await s.passage({ P: ALL.filter(x => x.level == day % 6 + 1)[n + Math.floor(day / 6) * 3] });
    if (day == 9) await s.progress(); saved = await s.p.evaluate(() => ({ ...localStorage })); await s.all.pop().close();
  }
}
async function randomKeys(s) {
  await s.open(); const { p, count, R } = s, P = s.any(ALL.filter(x => x.level == 1 && !x.p.some(y => plain(y) == 'r'))), ask = P.p.flatMap((y, i) => y ? [i] : []), slips = new Set;
  let box = '', wrong = false, mistakes = 0, k = 0; s.where = P.id;
  await p.click(`[data-id="${P.id}"]`); await s.option('#letters'); await p.focus('#box'); s.first = s.last = null;
  // The rule in a few lines: letters count, other keys do nothing, and a wrong try is one mistake until it is deleted
  const hit = async key => {
    await p.keyboard.press(key); if (key == 'Backspace') box = box.slice(0, -1); else if (/^[a-z]$/.test(key)) box += key;
    if (/^.$/.test(key)) s.key(); let bad = false;
    while (box && k < ask.length) { const y = plain(P.p[ask[k]]); if (box.startsWith(y)) { count.typed(!slips.has(ask[k])); box = box.slice(y.length); k++; } else { bad = !y.startsWith(box); break; } }
    if (bad && !wrong) { mistakes++; slips.add(ask[k]); count.row = 0; } wrong = bad; s.last = s.t; await s.wait(s.u.ms);
  };
  const keys = [...'abcdefghijklmnopqrstuvwxyz1234567890,.;/-= ', ...Array(16).fill('Backspace'), 'Enter', 'Escape', 'Shift', 'F2'];
  for (let n = 0; n < 160 && k < ask.length; n++) await hit(R() < .35 ? plain(P.p[ask[k]])[box.length] || 'Backspace' : s.any(keys));
  if (k < ask.length) s.same('after random keys', { at: (await s.look()).at, wrong: (await s.look()).wrong, box: await p.inputValue('#box'), mistakes: +await p.textContent('#miss') }, { at: ask[k], wrong, box, mistakes });
  while (box) await hit('Backspace'); while (k < ask.length) await hit(plain(P.p[ask[k]])[box.length]);      // a parent helps
  const words = new Map; for (const n of new Set(P.w)) { const ix = P.w.flatMap((x, j) => x == n && P.p[j] ? [j] : []), z = ix.map(j => P.s[j]).join(''); if (z) words.set(z, words.get(z) !== false && !ix.some(j => slips.has(j))); }
  await s.check({ id: P.id }, { total: ask.length, mistakes, slips, words, ms: s.last - s.first }); await s.progress();
}

// ---------- run them
(async () => {
  const b = await chromium.launch(), began = Date.now(), problems = [], rows = [], picked = students.filter(u => u.name.includes(only));
  const one = async (u, run, damage) => {
    const s = new Student(b, { ...u }, run, students.indexOf(u), damage);
    try { if (u.does) await u.does(s); else { await s.open(); await s.passage(); await s.progress(); } } catch (e) { s.bad(e.message.split('\n').slice(0, 3).join(' ') + (/students.js:\d+/.exec(e.stack) || '')); }
    await Promise.all(s.all.map(c => c.close().catch(() => {}))); return s;
  };
  const jobs = breaking ? DAMAGE.filter(d => picked.some(u => u.name.includes(d[0]))).map(d => async () => {
    const s = await one(students.find(u => u.name.includes(d[0])), 0, d), ok = s.wrong.length && !s.unfit; if (!ok) problems.push(d.slice(0, 3).join(' | ') + (s.unfit ? ' is not in the file any more: write a new damage' : ' was not noticed'));
    console.log(ok ? 'noticed ' : 'NOT     ', `${d[1]}: "${d[2]}" -> "${d[3]}"\n          ${(s.wrong[0] || '').slice(0, 330)}`);
  }) : Array.from({ length: runs }, (_, r) => picked.map(u => async () => { const s = await one(u, r); rows.push(...s.rows); problems.push(...s.wrong.slice(0, 5)); })).flat();
  await Promise.all([1, 2, 3, 4].map(async () => { while (jobs.length) await jobs.shift()(); }));
  await b.close();
  if (!breaking) { const at = r => students.findIndex(s => s.name == r.student); console.table(rows.sort((a, z) => at(a) - at(z))); }
  console.log(problems.length ? 'PROBLEMS\n' + problems.join('\n') : breaking ? 'Every damage was noticed.' : `No problems in ${rows.length} exercises and games.`, `(${Math.round((Date.now() - began) / 1000)} s)`);
  process.exit(problems.length ? 1 : 0);
})();
