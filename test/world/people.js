// A made-up person at a device. The device runs the real files of the site (account.js, merge.js, progress.js, engine.js) against the real server.
// Only the typing itself is made up: which words go wrong, how fast, and who comes back on which day. Those are guesses, written in KINDS.
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '../..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const Progress = require('../../progress.js'), Merge = require('../../merge.js'), Engine = require('../../engine.js'), PASSAGES = new Function('window', read('passages.js') + ';return window.PASSAGES')({}), CODE = read('account.js') + ';return window.Account;', DAY = 864e5, HAN = /\p{Script=Han}/u, sum = l => l.reduce((a, b) => a + b, 0);
exports.PASSAGES = PASSAGES; exports.rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const WORDS = Object.fromEntries(PASSAGES.map(p => { const m = new Map; [...p.s].forEach((c, i) => { if (HAN.test(c)) { const w = m.get(p.w[i]) || { z: '', p: [] }; w.z += c; w.p.push(p.p[i]); m.set(p.w[i], w); } }); return [p.id, { all: [...m.values()], total: [...p.s].filter(c => HAN.test(c)).length, hard: p.hard.map(k => m.get(k)?.z).filter(Boolean) }]; }));

// come: chance to practise on a day (Monday to Sunday). fade: how much of that is left after a week. each: exercises on such a day. err: share of words that go wrong at first. back: chance that a reminder works
const KINDS = exports.KINDS = {
  curious: { say: 'Tries it once, seldom comes back', come: [.12, .12, .12, .12, .12, .15, .15], fade: .35, each: [1, 1], err: .15, cpm: 18, back: .1 },
  casual: { say: 'Two or three times a week', come: [.45, .3, .4, .3, .25, .3, .35], fade: .88, each: [1, 2], err: .13, cpm: 22, back: .35 },
  daily: { say: 'Almost every day', come: [.92, .92, .9, .9, .85, .75, .8], fade: .99, each: [2, 4], err: .1, cpm: 25, back: .7 },
  exam: { say: 'HSK exam in week 5, then stops', come: [.8, .8, .8, .8, .7, .9, .9], fade: 1, each: [3, 6], err: .12, cpm: 32, back: .6, until: 33 },
  heritage: { say: 'Speaks Chinese at home, types fast', come: [.5, .5, .5, .5, .4, .4, .4], fade: .92, each: [2, 4], err: .03, cpm: 60, back: .4 },
  diligent: { say: 'In a class, does the homework and more', come: [.7, .7, .7, .7, .5, .4, .7], fade: 1, each: [1, 3], err: .09, cpm: 26, back: .7, home: .97 },
  normal: { say: 'In a class, mostly the homework', come: [.3, .25, .3, .25, .15, .1, .3], fade: .97, each: [1, 2], err: .14, cpm: 20, back: .5, home: .8 },
  last: { say: 'In a class, homework at the last moment', come: [.08, .08, .08, .08, .05, .05, .2], fade: .95, each: [1, 1], err: .19, cpm: 18, back: .5, home: .6, late: true },
  lost: { say: 'In a class, stops after two weeks', come: [.4, .4, .3, .3, .2, .1, .2], fade: .45, each: [1, 1], err: .24, cpm: 14, back: .1, home: .35 },
  child: { say: 'Child with a card, practises in the lesson', come: [0, .95, 0, .95, 0, .06, .1], fade: 1, each: [1, 2], err: .2, cpm: 10, back: 0, home: .7 },
};
class Device {
  constructor(W, zone = 'Europe/London') { this.W = W; this.store = new Map; this.st = { game: Progress.clean(null), words: {}, book: {}, best: {}, top: {}, set: { met: true }, pages: [] }; this.boot(zone); }
  // The page opened again: everything in memory is gone, the storage stays
  boot(zone = this.zone) {
    this.zone = zone; const W = this.W, s = this.store, now = W.now;
    class Clock extends Date { constructor(...a) { a.length ? super(...a) : super(now()); } static now() { return now(); } }
    const localStorage = { getItem: k => s.has(k) ? s.get(k) : null, setItem: (k, v) => s.set(k, String(v)), removeItem: k => s.delete(k) }, window = { SERVER: { url: W.url, key: W.anon, push: 'x' } };
    const wait = (f, ms) => { if (ms == 15000) { const t = setTimeout(f, ms); t.unref(); return t; } return 0; };      // only the time limit of a request. Saving again later: the next visit does it
    this.A = new Function('window', 'localStorage', 'navigator', 'document', 'addEventListener', 'location', 'Merge', 'Date', 'setTimeout', 'Intl', CODE)(window, localStorage, { userAgent: 'x', maxTouchPoints: 0 }, { addEventListener() {} }, () => {}, { protocol: 'https:' }, Merge, Clock, wait, { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: this.zone }) }) });
    this.A.start({ get: () => JSON.parse(JSON.stringify(this.st)), put: d => { this.st = JSON.parse(JSON.stringify(d)); return true; }, clear: () => { this.st = { game: Progress.clean(null), words: {}, book: {}, best: {}, top: {}, set: { met: true }, pages: [] }; }, changed() {} });
  }
}
let n = 0;
exports.Person = class Person {
  constructor(W, R, o) { Object.assign(this, { W, R, zone: 'Europe/London', level: 1, first: 0, sure: {}, out: { points: 0, chars: 0, done: 0, days: new Set, refused: 0 }, done: 0, hist: [], reminders: [], hw: new Set, dev: [], groups: [] }, o); this.k = KINDS[this.kind]; this.mail = `${this.name.toLowerCase().replace(/[^a-z]/g, '')}${++n}@example.com`; this.eager = .7 + .6 * R(); this.dev.push(new Device(W, this.zone)); }
  get d() { return this.dev[0]; } get A() { return this.d.A; } get me() { return this.A.me; }
  any(l) { return l[Math.floor(this.R() * l.length)]; }
  async code() { for (let i = 0; i < 400; i++) { const m = this.W.mails.findLast(m => m.to.includes(this.mail) && !m.used); if (m) { m.used = true; return /\b\d{6}\b/.exec(m.text)[0]; } await new Promise(r => setTimeout(r, 25)); } throw Error('no mail for ' + this.mail); }
  async signUp(dev = this.d) { const a = await dev.A.code(this.mail); if (a) throw Error('code: ' + a); const b = await dev.A.enter(this.mail, await this.code()); if (b) throw Error('enter: ' + b); this.uid = dev.A.me.uid; }
  async signCard(code, dev = this.d) { const b = await dev.A.card(code); if (b) throw Error('card: ' + b); this.uid = dev.A.me.uid; this.card = code; }
  rpc(f, b) { return this.A.rpc(f, b); }
  // Does this person practise today? With no reminder or homework in mind
  comes(day, wd) { if (day < this.first || this.gone || day > (this.k.until ?? 1e9)) return false; const age = day - this.first; return age == 0 || this.R() < Math.min(.98, this.k.come[wd] * this.eager * this.k.fade ** (age / 7)); }
  // The app's own rule: finish the text, then the next one, weak texts again before the next level
  next() { const G = this.d.st.game, n = p => G.stars[p.id] || [0, 0, 0], now = PASSAGES.find(p => p.id == this.at), p = now && !n(now).every(Boolean) ? now : Progress.nextText(PASSAGES, G, { id: this.at, level: this.level }) || this.any(PASSAGES.filter(p => p.level == this.level)); this.at = p.id; this.level = p.level; return { id: p.id, ex: this.k.err > .18 && this.R() < .5 ? 0 : n(p).indexOf(Math.min(...n(p))) }; }
  // One exercise from beginning to end, saved as finish() in app.js does it
  type({ id, ex, words, kind = 'page', own = false }) {
    const now = this.W.now(), st = this.d.st, w = words || WORDS[id], bad = new Set, all = kind == 'words' ? w.all.concat(w.all) : ex == 1 ? w.all.filter((_, i) => i % 3 == this.done % 3) : w.all;
    const results = [], had = st.book; let slips = 0, total = 0, run = 0, row = 0;
    for (const x of all) { const p = this.k.err * .97 ** Math.min(40, this.done / 2) * .55 ** (this.sure[x.z] || 0) * (ex ? 1.5 : 1) * (w.hard.includes(x.z) ? 2 : 1); const miss = this.R() < p; total += x.z.length; if (miss) { slips++; bad.add(x.z); row = 0; this.sure[x.z] = Math.max(0, (this.sure[x.z] || 0) - .5); } else { row += x.z.length; run = Math.max(run, row); this.sure[x.z] = (this.sure[x.z] || 0) + .5; } }
    for (const x of new Map(all.map(x => [x.z, x])).values()) results.push({ ...x, ok: !bad.has(x.z) });
    st.book = Engine.updateBook(had, results, now); st.words = Progress.learn(st.words, results, { fresh: kind == 'page' ? w.hard.slice(0, 8) : [], memory: kind != 'page' || ex > 0 }, now);
    const fixed = results.filter(x => x.ok && x.z in had && !(x.z in st.book)).length, cpm = Math.round(this.k.cpm * (1 + Math.min(1.2, this.done * .012)) * (.9 + .2 * this.R()));
    const { state, won } = Progress.add(st.game, { kind, id: kind == 'page' ? id : '', ex, own, total, slips, run, fixed, cpm: ex == 0 ? cpm : 0 }, now); st.game = state; if (kind == 'page' && !ex) st.best[id] = Math.max(st.best[id] || 0, cpm);
    this.done++; this.out.points += won.points; this.out.chars += total; this.out.done++; this.out.days.add(Progress.day(now)); this.last = { a: Math.round(100 * total / (total + slips)), cpm, slips, total }; return this.last;
  }
  review() { const st = this.d.st, z = [...new Set([...Object.keys(st.book), ...Progress.due(st.words, this.W.now())])].slice(0, 12); if (!z.length) return false; this.type({ kind: 'words', ex: 2, words: { all: z.map(z => ({ z, p: (st.book[z] || st.words[z]).p })), hard: [] } }); return true; }
  // The day this person will do a piece of homework, or never
  planFor(h, today) { const left = Math.max(0, Math.round((Date.parse(h.due) - Date.parse(today)) / DAY)); if (this.R() >= Math.min(.99, this.k.home * (.6 + .4 * this.eager))) return null; const n = this.k.late ? left + this.any([-1, 0, 0, 0, 1, 3]) : this.kind == 'child' ? left : Math.floor(this.R() * (left + 1)); return Progress.day(Date.parse(today + 'T12:00Z') + Math.max(0, n) * DAY); }
  hasWork(today) { return Object.entries(this.plan || {}).some(([id, d]) => d && d <= today && !this.hw.has(id)); }
  // Does what is planned for today. bodies: the parts of the teachers' own texts
  async homework(today, bodies) {
    const did = []; this.plan ||= {};
    for (const h of this.me?.homework || []) {
      if (h.parts.length >= h.n || this.hw.has(h.id)) continue; if (!(h.id in this.plan)) this.plan[h.id] = this.planFor(h, today); if (!this.plan[h.id] || this.plan[h.id] > today) continue;
      for (let i = 1; i <= h.n; i++) if (!h.parts.includes(i)) { const r = this.type(h.ref ? { id: h.ref, ex: h.ex } : { id: `my${parseInt(h.id.slice(0, 8), 16)}-${i}`, ex: h.ex, own: true, words: bodies[h.title][i - 1] }); this.A.hand({ homework: h.id, part: i, a: r.a, day: today }); }
      this.hw.add(h.id); did.push(h);
    }
    return did;
  }
};
exports.Device = Device; exports.WORDS = WORDS;
