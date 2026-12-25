// Six weeks with all kinds of users, on the real server with a moving clock (server.js) and the real files of the site (people.js).
//   node test/world/world.js [--days=42] [--seed=1] [--json=file]
// Every number the server or a teacher's screen gives is compared with a second count, kept by the people themselves.
const eq = require('assert').strict, fs = require('fs'), { start } = require('./server.js'), { Person, Device, PASSAGES, WORDS, KINDS, rng } = require('./people.js'), Progress = require('../../progress.js'), DAY = 864e5, sum = l => l.reduce((a, b) => a + b, 0);
const arg = (n, or) => (process.argv.find(a => a.startsWith(`--${n}=`)) || `--${n}=${or}`).split('=')[1];
const NAMES = 'Aisha Alex Amir Ana Anton Bao Bella Carlos Chen Chloe Clara Daniel David Diego Elena Emma Eric Farah Felix Fatima Grace Hana Hugo Ibrahim Ines Ivan Jack Jamal Jin Jonas Julia Kai Karim Kenji Lara Leo Lena Lily Lucas Maria Marta Max Mei Mina Nadia Nina Noah Nora Olga Oliver Omar Paul Petra Priya Quinn Rafael Rosa Ryan Sam Sara Sofia Stefan Tara Theo Tim Tomas Uma Vera Victor Wei Will Yara Yuki Zara Zoe'.split(' ');
const OWN = [{ title: '我的新同学', text: '我们班来了一个新同学。他叫安东，是从德国来的。他的中文说得很好，因为他妈妈是中国人。下课以后，我们一起去操场踢足球。他跑得很快，大家都喜欢跟他一起玩。' }, { title: '学校的规定', text: '同学们请注意：图书馆的开放时间改了。从下个星期开始，图书馆每天早上八点开门，晚上九点关门。借书的时候，请带上你的学生卡。每个人最多可以借五本书，两个星期以内要还。如果你想多借几天，可以在网上申请。' }];
global.window = {}; const Lesson = (() => { Object.assign(global.window, require('../../hsk.js')); return require('../../lesson.js'); })();
const HAN = /\p{Script=Han}/u, BODIES = Object.fromEntries(OWN.map(o => { const parts = Lesson.make(Lesson.clean(o.text), o.title); o.n = parts.length; return [o.title, parts.map(p => { const m = new Map; [...p.s].forEach((c, i) => { if (HAN.test(c)) { const w = m.get(p.w[i]) || { z: '', p: [] }; w.z += c; w.p.push(p.p[i]); m.set(p.w[i], w); } }); return { all: [...m.values()], hard: [] }; })]; }));
const pool = async (list, f, n = 24) => { const it = list.values(); await Promise.all([...Array(n)].map(async () => { for (const x of it) await f(x); })); };

async function world({ days = 42, seed = 1, first = Date.UTC(2027, 0, 4), log = () => {}, cast = null } = {}) {
  const W = await start({ start: first + 4 * 36e5 }); if (W.need) return { need: W.need };
  const R = rng(seed), any = l => l[Math.floor(R() * l.length)], people = [], faults = [], checks = {}, events = [], daily = [], key = d => Progress.day(first + d * DAY + 12 * 36e5), say = (d, who, what) => events.push({ day: d, who, what });
  const check = (name, ok, more = '') => { const c = checks[name] ||= { n: 0, bad: 0 }; c.n++; if (!ok) { c.bad++; if (faults.length < 60) faults.push(`${name}: ${more}`); } };
  const person = o => { const p = new Person(W, rng(seed * 7919 + people.length), { name: any(NAMES), ...o }); people.push(p); return p; }, kinds = w => { const l = Object.entries(w).flatMap(([k, n]) => Array(n).fill(k)); return () => any(l); };
  const staff = async (name, mailName = name) => { const p = new Person(W, R, { name: mailName, kind: 'curious' }); p.name = name; await p.signUp(); return p; };
  const S = {};                                  // the schools

  // ---------- who there is
  const alone = kinds({ curious: 50, casual: 28, daily: 12, exam: 6, heritage: 4 });
  for (let i = 0; i < 130; i++) { const kind = alone(); person({ kind, group: 'alone', first: Math.floor(R() ** 1.4 * 28), level: kind == 'heritage' ? any([3, 4, 5]) : kind == 'exam' ? any([3, 4]) : any([1, 1, 1, 1, 2, 2, 3, 4]), wants: { account: kind == 'curious' ? R() < .12 : R() < .65, two: R() < .3, remind: R() < .5 && any(['push', 'push', 'mail']), young: R() < .06 } }); }
  const pupils = (school, cls, count, mix, level, more = {}) => { const k = kinds(mix); for (let i = 0; i < count; i++) person({ kind: k(), group: school, cls, level, first: Math.floor(R() * R() * 7), wants: { account: true, two: R() < .2, remind: R() < .35 && any(['push', 'mail']) }, ...more }); };
  const CLASS = { diligent: 25, normal: 45, last: 18, lost: 12 };
  pupils('tutor', 'Adults, Tuesday', 6, { diligent: 40, normal: 60 }, 2); pupils('tutor', 'HSK 4 exam', 3, { diligent: 100 }, 4);
  for (const [c, n, l] of [['Beginners A', 13, 1], ['Beginners B', 12, 1], ['HSK 2, Monday', 11, 2], ['HSK 3, evening', 10, 3], ['Business Chinese', 8, 5]]) pupils('language', c, n, CLASS, l);
  for (const c of ['Class 4a', 'Class 4b']) for (let i = 0; i < 24; i++) person({ kind: 'child', group: 'primary', cls: c, level: 1, first: 1, wants: { card: true } });
  for (const [c, n, l] of [['CHIN 101, group 1', 58, 1], ['CHIN 101, group 2', 55, 1], ['CHIN 201', 34, 3]]) pupils('university', c, n, { diligent: 20, normal: 50, last: 22, lost: 8 }, l);

  // ---------- what schools do. Everything through the same calls as the screens
  const school = async (id, name, me, mail) => { const b = await staff(me, mail); const sid = await b.rpc('make_school', { name, me }); return S[id] = { id: sid, name, boss: b, staff: { [me]: b }, classes: {}, work: [] }; };
  const newClass = async (s, who, name) => { const id = await who.rpc('make_class', { school: s.id, name }), c = (await who.rpc('my_classes', { school: s.id })).find(c => c.id == id); return s.classes[name] = { id, name, code: c.code, by: who, members: new Set, work: [] }; };
  const teacher = async (s, me, mail) => { const t = await staff(me, mail); await s.boss.rpc('invite', { school: s.id, email: t.mail, role: 'teacher' }); eq.equal((await t.rpc('my_invites')).length, 1); await t.rpc('answer_invite', { school: s.id, me, yes: true }); s.staff[me] = t; return t; };
  const give = async (d, s, c, h, inDays) => { const due = key(d + inDays), id = await c.by.rpc('add_homework', { class: c.id, ref: h.ref || null, title: h.title, body: h.body || null, n: h.n || 1, ex: h.ex, due }); const w = { id, ...h, n: h.n || 1, due, given: key(d), cls: c, done: new Map }; c.work.push(w); s.work.push(w); for (const p of c.members) (p.plan ||= {})[id] = p.planFor(w, key(d)); };
  const text = (level, i, ex) => { const l = PASSAGES.filter(p => p.level == level), p = l[i % l.length]; return { ref: p.id, title: p.title, ex }; };
  const owner = await staff('Site owner', 'owner'); W.sql(`insert into public.owners select id from auth.users where email = '${owner.mail}'`);
  const sell = async (d, s, seats, until) => { await owner.rpc('set_seats', { school: s.id, seats, until }); s.seats = seats; s.until = until; say(d, s.name, `The site owner sells ${seats} seats${until ? ' until ' + until : ''}`); };
  const places = (s, d) => s.seats && (!s.until || s.until >= key(d)) ? s.seats : 30, used = s => new Set(Object.values(s.classes).flatMap(c => [...c.members])).size;

  const PLAN = {
    0: async d => {
      const t = await school('tutor', 'Lin Mandarin', 'Ms Lin', 'lin'); await newClass(t, t.boss, 'Adults, Tuesday'); await newClass(t, t.boss, 'HSK 4 exam'); say(d, t.name, 'A private tutor opens a school of one and two classes');
      const l = await school('language', 'Sunrise Language School', 'Mr Okafor', 'okafor'); for (const [c, who] of [['Beginners A', 'Ms Weber'], ['Beginners B', 'Ms Weber'], ['HSK 2, Monday', 'Mr Tan'], ['HSK 3, evening', 'Mr Tan'], ['Business Chinese', 'Ms Rossi']]) await newClass(l, l.staff[who] || await teacher(l, who, who.split(' ')[1]), c); say(d, l.name, 'The manager invites 3 teachers, they make 5 classes');
      const u = await school('university', 'University, Chinese Department', 'Dr Novak', 'novak'); await sell(d, u, 200, key(120)); for (const [c, who] of [['CHIN 101, group 1', 'Dr Novak'], ['CHIN 101, group 2', 'Mr Haddad'], ['CHIN 201', 'Dr Sato']]) await newClass(u, u.staff[who] || await teacher(u, who, who.split(' ')[1]), c); say(d, u.name, '3 lecturers, 3 courses, 147 students');
      const e = await school('empty', 'Peng Private Lessons', 'Mr Peng', 'peng'); await newClass(e, e.boss, 'My first class'); say(d, e.name, 'Makes a class, sends the link to nobody');
    },
    1: async d => {
      const p = await school('primary', 'Hillside Primary School', 'Mrs Brown', 'brown'); await newClass(p, p.boss, 'Class 4a'); await newClass(p, await teacher(p, 'Mr Ito', 'ito'), 'Class 4b');
      for (const c of Object.values(p.classes)) { const kids = people.filter(x => x.group == 'primary' && x.cls == c.name), names = kids.map((k, i) => `${k.name} ${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i]}.`); let r = await c.by.A.cards({ class: c.id, names });
        if (r.bad) { check('a school without enough seats gets no cards', used(p) + names.length > places(p, d)); say(d, p.name, `${c.name}: 24 cards do not fit into the free 30 seats, so the school buys seats`); await sell(d, p, 60, key(200)); r = await c.by.A.cards({ class: c.id, names }); }
        check('cards for a whole class', r.cards?.length == names.length, JSON.stringify(r).slice(0, 80)); kids.forEach((k, i) => { k.code = r.cards[i].code; k.name = names[i]; c.members.add(k); k.groups.push(c); }); }
    },
    12: async d => { const p = S.primary, k = [...p.classes['Class 4a'].members][5], old = k.code; k.code = (await p.boss.A.cards({ class: p.classes['Class 4a'].id, student: await uidOf(k) })).code; const x = new Device(W); check('an old card stops working', await x.A.card(old) == 'card'); k.lostCard = true; say(d, p.name, `${k.name} loses the card. The new one opens the same progress`); },
    16: async d => { const l = S.language, r = l.staff['Ms Rossi'], c = l.classes['Business Chinese']; await l.boss.rpc('remove_staff', { school: l.id, person: r.me.uid }); check('a teacher who left sees nothing', !(await r.rpc('class_report', { class: c.id })).length); await l.boss.rpc('set_teacher', { class: c.id, person: l.staff['Mr Tan'].me.uid, yes: true }); c.by = l.staff['Mr Tan']; delete l.staff['Ms Rossi']; say(d, l.name, 'Ms Rossi leaves. Mr Tan takes over the class, the students notice nothing'); },
    24: async d => { const l = S.language, c = l.classes['Beginners B'], p = [...c.members].find(p => p.kind == 'lost') || [...c.members][0]; await p.rpc('leave_class', { class: c.id }); c.members.delete(p); await p.A.groups(); say(d, l.name, `${p.name} leaves Beginners B and keeps all progress`); },
    30: async d => { const p = people.find(p => p.group == 'alone' && p.uid && p.out.done > 3); await p.A.save(); const id = p.uid, pts = p.d.st.game.points; await p.A.erase(); p.gone = true; check('a deleted account leaves nothing on the server', W.sql(`select (select count(*) from auth.users where id='${id}') + (select count(*) from saves where student='${id}') + (select count(*) from reminders where student='${id}')`) == '0'); check('the device keeps its progress after deleting the account', p.d.st.game.points == pts); p.uid = null; p.deleted = true; say(d, 'On their own', `${p.name} deletes the account`); },
    36: async d => { const l = S.language, now = used(l), c = l.classes['HSK 2, Monday'], late = person({ kind: 'normal', group: 'language', cls: 'HSK 2, Monday', level: 2, first: 99, wants: {} }); await late.signUp(); const bad = await late.rpc('join_class', { code: c.code, name: late.name }); check('after the paid time nobody new comes in, nobody is thrown out', bad == 'seats' && (await l.boss.rpc('my_schools'))[0].used == now, bad); say(d, l.name, `The paid time is over: ${now} students stay, a new one cannot join`); await sell(d, l, 80, key(400)); check('after paying again the student gets in', await late.rpc('join_class', { code: c.code, name: late.name }) == ''); c.members.add(late); late.groups.push(c); },
  };
  const uidOf = async k => W.sql(`select student from members where class = '${k.groups[0].id}' and name = '${k.name}'`);
  // Homework of the week. Monday for the week, the tutor on Tuesday
  const work = async d => {
    const wk = Math.floor(d / 7), wd = d % 7;
    if (wd == 0 && d < 36) { let i = 0; for (const [s, name, l] of [['language', 'Beginners A', 1], ['language', 'Beginners B', 1], ['language', 'HSK 2, Monday', 2], ['language', 'HSK 3, evening', 3], ['language', 'Business Chinese', 5], ['university', 'CHIN 101, group 1', 1], ['university', 'CHIN 101, group 2', 1], ['university', 'CHIN 201', 3]]) await give(d, S[s], S[s].classes[name], text(l, wk, wk % 3), 6); }
    if (wd == 1 && d > 1) { for (const c of Object.values(S.tutor.classes)) await give(d, S.tutor, c, text(c.name[0] == 'H' ? 4 : 2, wk, (wk + 1) % 3), 7); }
    if (wd == 1 && d > 1) for (const c of Object.values(S.primary.classes)) await give(d, S.primary, c, text(1, wk, 0), 2);
    if (d == 9) await give(d, S.university, S.university.classes['CHIN 201'], { ...OWN[1], body: Lesson.clean(OWN[1].text), ex: 0 }, 8), say(d, S.university.name, 'Dr Sato gives a text of their own as homework');
    if (d == 22) await give(d, S.primary, S.primary.classes['Class 4b'], { ...OWN[0], body: Lesson.clean(OWN[0].text), ex: 0 }, 2);
  };

  // ---------- a visit
  const keys = require('crypto').createECDH('prime256v1'); keys.generateKeys(); const p256dh = keys.getPublicKey('base64url'), refusals = [];
  async function visit(p, d, again) {
    const today = key(d);
    if (p.wants.card) { if (!p.me) await p.signCard(p.code); } else if (!p.me && !p.gone && p.wants.account && !p.wants.young && !p.deleted && (p.cls || p.out.done >= 2 || d > p.first)) { await p.signUp(); p.signedUp = d; if (p.wants.remind == 'mail') await p.A.remind('18:00', true); if (p.wants.remind == 'push') { await p.rpc('add_device', { endpoint: 'https://fcm.googleapis.com/fcm/send/' + p.uid, p256dh, auth: 'AAAAAAAAAAAAAAAAAAAAAA' }); await p.rpc('set_reminder', { at: '18:00', zone: p.zone, mail: false }); } }
    if (p.lostCard && p.me && !p.newCard) { p.newCard = true; const x = new Device(W); const bad = await x.A.card(p.code); check('the new card opens the old progress', !bad && x.st.game.points == p.d.st.game.points, `${bad} ${x.st.game.points} ${p.d.st.game.points}`); p.dev[0] = x; }
    // Into the class with the code of the teacher
    if (p.cls && !p.wants.card && !p.groups.length && p.me) { const s = S[p.group], c = s.classes[p.cls], [k] = await p.rpc('find_class', { code: c.code.toLowerCase() }); check('the code shows the right class', k?.name == p.cls && k.school == s.name); const bad = await p.rpc('join_class', { code: c.code, name: p.name + ' ' + 'ABCDEFGHKLMNPRSTW'[p.mail.length % 17] + '.' });
      if (bad) { p.refused = (p.refused || 0) + 1; refusals.push([d, s.name]); s.full ||= d; } else { p.groups.push(c); c.members.add(p); p.name = p.name + ' ' + 'ABCDEFGHKLMNPRSTW'[p.mail.length % 17] + '.'; p.joined = d; await p.A.groups(); } if (bad) check('only a full school refuses a student', bad == 'seats' && W.sql(`select public.used_by('${s.id}') >= public.seats_of('${s.id}')`) == 't', `${s.name} day ${d} ${bad}`); }
    // The other device: phone and laptop of the same person
    if (p.wants.two && p.me && p.dev.length == 1 && p.out.done > 3 && !p.lostCard) { const x = new Device(W, p.zone); await p.signUp(x); check('a second device gets everything', x.st.game.points == p.d.st.game.points, p.name); p.dev.push(x); p.two = true; }
    if (p.dev.length > 1 && p.R() < .4) { p.dev.reverse(); await p.A.save(); p.switched = (p.switched || 0) + 1; }      // opened on the other device: it fetches first
    p.d.boot(p.zone); if (p.me) try { await p.A.homework(); } catch (e) { check('homework list', false, e.message); }
    const n = again ? 1 : p.k.each[0] + Math.floor(p.R() * (p.k.each[1] - p.k.each[0] + 1)), before = p.out.points;
    for (const h of p.me ? await p.homework(today, BODIES) : []) { const w = p.groups.flatMap(c => c.work).find(w => w.id == h.id); if (w) w.done.set(p, today); }
    if (p.out.points == before || p.k.each[1] > 1) { if (p.R() < .5 && p.review()) {} for (let i = 0; i < n; i++) p.type(p.next()); }
    p.visits = (p.visits || 0) + 1; if (p.me) { const ok = await p.A.save(); check('progress is saved', ok, p.name + ' ' + p.A.state); await p.A.homework(); }
    // Without a network on the other device: it does not know what was done here, practises, and saves later. Both must count, once
    if (p.dev.length > 1 && p.R() < .3) { p.dev.reverse(); p.d.boot(p.zone); p.type(p.next()); const ok = await p.A.save(), g = p.d.st.game; p.apart = (p.apart || 0) + 1; check('two devices, one without a network: both count once', ok && g.points == p.out.points && g.done == p.out.done, `${p.name} day ${d}: ${g.points} and ${p.out.points}`); }
    p.hist.push({ d, points: p.out.points, a: p.last.a, cpm: p.last.cpm });
  }

  // ---------- the second count
  async function audit(d) {
    const today = key(d);
    await pool(people.filter(p => p.me && !p.deleted), async p => { const g = p.d.st.game; check('points: the app and the person agree', g.points == p.out.points && g.chars == p.out.chars && g.done == p.out.done, `${p.name} ${p.kind} day ${d}: ${g.points} and ${p.out.points}`); });
    const saved = Object.fromEntries(W.sql(`select student || ' ' || coalesce(data->'game'->>'points','0') from saves`).split('\n').filter(Boolean).map(l => l.split(' ')));
    for (const p of people) if (p.uid && !p.deleted && p.visits) check('points: the server and the person agree', +saved[p.uid] == p.out.points, `${p.name} ${p.kind} day ${d}: ${saved[p.uid]} and ${p.out.points}`);
    for (const s of Object.values(S)) for (const c of Object.values(s.classes)) {
      const [list, hw, mine] = await Promise.all([c.by.rpc('class_report', { class: c.id }), c.by.rpc('class_homework', { class: c.id }), c.by.rpc('my_classes', { school: s.id })]), by = Object.fromEntries(list.map(r => [r.student, r]));
      check('the teacher sees each student of the class', list.length == c.members.size, `${c.name}: ${list.length} and ${c.members.size}`);
      for (const p of c.members) if (p.uid) { const r = by[p.uid]; check('the teacher sees the right points', (r?.points || 0) == p.out.points, `${c.name} ${p.name}: ${r?.points} and ${p.out.points}`); check('the teacher sees the right days', JSON.stringify(Object.keys(r?.days || {}).sort()) == JSON.stringify([...p.out.days].filter(k => k >= key(d - 35)).sort()), `${c.name} ${p.name}`); }
      check('"practised in the last 7 days" is right', mine.find(x => x.id == c.id)?.active == [...c.members].filter(p => p.uid && [...p.out.days].some(k => k > key(d - 7))).length, c.name);
      for (const w of c.work) { const h = hw.find(h => h.id == w.id), done = (h?.done || []).filter(x => x.parts >= w.n), real = [...w.done].filter(([p]) => c.members.has(p)); check('homework: who has done it', done.length == real.length && real.every(([p, day]) => done.find(x => x.student == p.uid)?.day == day), `${c.name} ${w.title}: ${done.length} and ${real.length}`); }
    }
    // Nobody sees what is not theirs
    const a = S.tutor.boss, b = S.language.classes['Beginners A']; check('a teacher of another school sees nothing', !(await a.rpc('class_report', { class: b.id })).length && !(await a.rpc('class_homework', { class: b.id })).length); const tan = S.language.staff['Mr Tan']; check('a teacher sees no class of a colleague', !(await tan.rpc('class_report', { class: b.id })).length); const st = [...b.members][0]; if (st) check('a student sees no report', !(await st.rpc('class_report', { class: b.id })).length);
    for (const s of Object.values(S)) { const [m] = await s.boss.rpc('my_schools'); check('the seats of a school are counted right', m.used == used(s) && m.seats == places(s, d), `${s.name} day ${d}: ${m.used} of ${m.seats}, ${used(s)} of ${places(s, d)}`); if (!s.until || s.until >= today) check('never more students than seats', m.used <= m.seats, s.name); }
  }

  // ---------- the days
  const t0 = Date.now(), api = { W, S, people, key, owner };
  for (let d = 0; d < days; d++) {
    const wd = d % 7; W.moveTo(first + d * DAY + 8 * 36e5); if (PLAN[d]) await PLAN[d](d); await work(d);
    if (S.language.full && !S.language.seats && d >= S.language.full + 2) { say(S.language.full, S.language.name, `The free 30 seats are taken: ${refusals.filter(r => r[1] == S.language.name).length} students cannot join`); await sell(d, S.language, 80, key(35)); }
    if (cast?.morning) await cast.morning(d, api);
    W.moveTo(first + d * DAY + 12 * 36e5); const now = people.filter(p => !(p.wants.card && !p.code) && (p.comes(d, wd) || d >= p.first && !p.gone && p.hasWork(key(d)) || p.refused && !p.groups.length && d % 2 == 0)); await pool(now, p => visit(p, d));
    if (cast?.noon) await cast.noon(d, api);
    // The evening: who has not practised and wanted a reminder gets one
    W.moveTo(first + d * DAY + 18 * 36e5 + 3e5); const at = W.sent.length; await W.remind(); await W.remind(); const got = W.sent.slice(at).filter(x => x.how != 'log'), who = new Map; for (const m of got) { const p = people.find(p => m.how == 'mail' ? p.mail == m.to : p.uid && m.to.endsWith(p.uid)); if (!p) { if (!cast?.owns?.(m)) check('a reminder goes to somebody we know', false, m.to); continue; } check('never two reminders on one day', !who.has(p), p.name); check('no reminder on a day with practice', !p.out.days.has(key(d)), p.name); who.set(p, m); p.reminders.push(d); }
    for (const l of W.sent.slice(at).filter(x => x.how == 'log')) check('the reminder sender has no errors', false, l.text);
    const back = [...who.keys()].filter(p => !p.gone && d <= (p.k.until ?? 1e9) && p.R() < p.k.back * .9 ** Math.max(0, p.reminders.filter(x => x > d - 7).length - 1)); W.moveTo(first + d * DAY + 19 * 36e5); await pool(back, p => visit(p, d, true));
    daily.push({ d, active: people.filter(p => p.out.days.has(key(d))).length, sent: who.size, back: back.length, accounts: +W.sql('select count(*) from auth.users') }); if (cast?.night) await cast.night(d, api);
    if (d % 7 == 6 || d == days - 1 || d == 2) await audit(d); log(d, daily.at(-1), Date.now() - t0);
  }
  for (const p of people) if (p.reminders.length > 3) { let run = 0, last = null; for (const d of p.reminders) { const between = last !== null && [...p.out.days].some(k => k >= key(last) && k <= key(d)); run = between ? 1 : run + 1; if (run > 3) check('after 3 ignored reminders: one a week', d - last >= 7, `${p.name} day ${last} and ${d}`); check('after 7 ignored reminders: none', run <= 7, p.name); last = d; } }
  const bad = W.slow.filter(x => x[2] >= 500), ms = W.slow.map(x => x[1]).sort((a, b) => a - b); check('no server error', !bad.length, JSON.stringify(bad.slice(0, 3)));
  return { W, S, people, checks, faults, events, daily, refusals, key, first, days, traffic: { requests: ms.length, half: ms[ms.length >> 1], slow: ms[Math.floor(ms.length * .99)], most: ms.at(-1) }, seconds: (Date.now() - t0) / 1000 };
}
module.exports = { world, KINDS };
if (require.main == module) (async () => {
  const r = await world({ days: +arg('days', 42), seed: +arg('seed', 1), log: process.argv.includes('--loud') ? (d, x, ms) => console.log(d, JSON.stringify(x), ms) : () => {} }); if (r.need) return console.log('SKIPPED: needs ' + r.need);
  try {
    for (const [n, c] of Object.entries(r.checks)) console.log(`${c.bad ? 'FAIL' : 'ok  '} ${n}: ${c.n} times${c.bad ? `, ${c.bad} wrong` : ''}`); for (const f of r.faults.slice(0, 15)) console.log('     ' + f);
    console.log(`${r.people.length} students, ${r.days} days, ${r.traffic.requests} requests (half under ${r.traffic.half.toFixed(0)} ms, 99% under ${r.traffic.slow.toFixed(0)} ms), ${r.seconds.toFixed(0)} s`);
  } finally { r.W.stop(); }
  process.exit(Object.values(r.checks).some(c => c.bad) ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
