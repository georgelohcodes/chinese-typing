// Schools, teachers and classes on the server: who sees what, seats, invitations. Needs "node supabase/local.js" first; without it this test is skipped.
const eq = require('assert').strict, { spawnSync } = require('child_process'), S = require('../supabase/local.js').status();
if (!S) { console.log('SKIPPED: no local server. Start it with: node supabase/local.js'); process.exit(0); }
if (!/127\.0\.0\.1|localhost/.test(S.url)) throw Error('Only for the local server');
const call = async (path, body, token) => { const r = await fetch(S.url + path, { method: 'POST', headers: { apikey: S.key, ...(token ? { authorization: 'Bearer ' + token } : {}), 'content-type': 'application/json' }, body: JSON.stringify(body) }), t = await r.text(); return { ok: r.ok, status: r.status, d: t ? JSON.parse(t) : null }; };
const sql = q => { const r = spawnSync('docker', ['exec', '-i', 'supabase_db_chinese-typing', 'psql', '-U', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1'], { input: q, encoding: 'utf8' }); if (r.status) throw Error(r.stderr); return r.stdout.trim(); };
const run = Date.now(); let n = 0;
async function person() {
  const mail = `p${n++}.${run}@example.com`; eq.ok((await call('/auth/v1/otp', { email: mail, create_user: true })).ok);
  for (let i = 0; i < 80; i++) { const { messages: [m] } = await (await fetch(S.mail + '/api/v1/search?query=' + encodeURIComponent('to:' + mail))).json(); if (m) { const { Text } = await (await fetch(S.mail + '/api/v1/message/' + m.ID)).json(), r = await call('/auth/v1/verify', { email: mail, token: /\b\d{6}\b/.exec(Text)[0], type: 'email' }); eq.ok(r.ok); return { mail, id: r.d.user.id, token: r.d.access_token }; } await new Promise(r => setTimeout(r, 100)); }
  throw Error('no mail');
}
const rpc = (w, f, b = {}) => call('/rest/v1/rpc/' + f, b, w && w.token), yes = async (w, f, b) => { const r = await rpc(w, f, b); eq.ok(r.ok, f + ' ' + JSON.stringify(r.d)); return r.d; }, no = async (w, f, b) => eq.equal((await rpc(w, f, b)).ok, false, f + ' must be refused');
const names = l => l.map(x => x.name);
(async () => {
  const [boss, ann, bo, rival, s1, s2, s3] = await Promise.all(Array.from({ length: 7 }, person)); let bad = 0;
  const A = await yes(boss, 'make_school', { name: ' Sunrise\n School ', me: 'Boss' }), R = await yes(rival, 'make_school', { name: 'Rival', me: 'Rival' }); let a1, b1, code;
  const student = (w, days, book = {}) => call('/rest/v1/saves', { data: { game: { points: 9, days, log: [{ t: 1, id: '1-1', ex: 0, a: 90, c: 0 }] }, book, pages: [{ text: 'SECRET' }], set: {} } }, w.token);
  const TESTS = {
    'an invitation works for its address only, once': async () => {
      eq.equal((await yes(boss, 'my_schools'))[0].name, 'Sunrise School'); await no(ann, 'invite', { school: A, email: ann.mail, role: 'admin' }); await yes(boss, 'invite', { school: A, email: ann.mail.toUpperCase(), role: 'teacher' }); await yes(boss, 'invite', { school: A, email: bo.mail, role: 'teacher' });
      eq.deepEqual(await yes(rival, 'my_invites'), []); await no(rival, 'answer_invite', { school: A, me: 'X', yes: true }); eq.equal((await yes(ann, 'my_invites')).length, 1); await yes(ann, 'answer_invite', { school: A, me: 'Ann', yes: true }); await no(ann, 'answer_invite', { school: A, me: 'Ann', yes: true }); await yes(bo, 'answer_invite', { school: A, me: 'Bo', yes: true });
      eq.equal((await yes(ann, 'my_schools'))[0].role, 'teacher');
    },
    'teachers see their classes, the admin all, another school none': async () => {
      a1 = await yes(ann, 'make_class', { school: A, name: 'Ann 1' }); b1 = await yes(bo, 'make_class', { school: A, name: 'Bo 1' }); await no(rival, 'make_class', { school: A, name: 'x' }); await no(null, 'make_class', { school: A, name: 'x' });
      eq.deepEqual(names(await yes(ann, 'my_classes', { school: A })), ['Ann 1']); eq.deepEqual(names(await yes(boss, 'my_classes', { school: A })), ['Ann 1', 'Bo 1']); eq.deepEqual(await yes(rival, 'my_classes', { school: A }), []); code = (await yes(ann, 'my_classes', { school: A }))[0].code; eq.match(code, /^[A-HJKMNP-Z2-9]{6}$/);
    },
    'a student joins; the report holds the summary and nothing private': async () => {
      const today = new Date().toISOString().slice(0, 10); eq.ok((await student(s1, { [today]: { p: 5 } }, { 茶: {} })).ok); eq.ok((await student(s2, { '2020-01-01': { p: 5 } })).ok); eq.equal((await yes(s1, 'find_class', { code: code.toLowerCase() }))[0].school, 'Sunrise School'); await no(null, 'find_class', { code });
      eq.equal(await yes(s1, 'join_class', { code, name: 'Li' }), ''); eq.equal(await yes(s2, 'join_class', { code, name: 'Bob' }), ''); eq.equal(await yes(s1, 'join_class', { code: 'AAAAAA', name: 'x' }), 'code');
      const l = await yes(ann, 'class_report', { class: a1 }); eq.deepEqual(names(l), ['Bob', 'Li']); eq.deepEqual(l[1].words, ['茶']); eq.deepEqual(l[0].days, {}); eq.ok(!JSON.stringify(l).includes('SECRET') && !JSON.stringify(l).includes('@')); eq.deepEqual(Object.keys(l[0]).sort(), ['days', 'log', 'name', 'points', 'student', 'words']);
      eq.equal((await yes(boss, 'class_report', { class: a1 })).length, 2); for (const w of [bo, rival, s1]) eq.deepEqual(await yes(w, 'class_report', { class: a1 }), []); const [c] = await yes(ann, 'my_classes', { school: A }); eq.deepEqual([c.students, c.active, c.teachers], [2, 1, ['Ann']]);
    },
    'damaged data of a student does not break the report': async () => { sql(`update saves set data = '{"game": {"days": 3, "log": "x", "points": {}}, "book": [1]}' where student = '${s2.id}'`); eq.equal((await yes(ann, 'class_report', { class: a1 })).length, 2); eq.equal((await yes(ann, 'my_classes', { school: A })).length, 1); },
    'outsiders change nothing': async () => { for (const w of [bo, rival, s1, null]) { await no(w, 'end_class', { class: a1 }); await no(w, 'remove_student', { class: a1, student: s1.id }); await no(w, 'set_teacher', { class: a1, person: bo.id, yes: true }); } for (const w of [ann, rival]) { await no(w, 'set_role', { school: A, person: ann.id, role: 'admin' }); await no(w, 'remove_staff', { school: A, person: boss.id }); await no(w, 'drop_invite', { school: A, email: 'x' }); }
      for (const t of ['schools', 'staff', 'invites', 'classes', 'teaches', 'members']) eq.equal((await fetch(`${S.url}/rest/v1/${t}`, { headers: { apikey: S.key, authorization: 'Bearer ' + boss.token } })).ok, false, t); for (const f of ['is_admin', 'seats_of', 'used_by']) await no(boss, f, { school: A }); },
    'teachers do not see addresses, admins do': async () => { eq.ok((await yes(ann, 'staff_list', { school: A })).every(x => x.email == null)); eq.ok((await yes(boss, 'staff_list', { school: A })).every(x => x.email)); eq.deepEqual(await yes(rival, 'staff_list', { school: A }), []); },
    'two teachers for one class, never one of another school': async () => { await yes(ann, 'set_teacher', { class: a1, person: bo.id, yes: true }); eq.equal((await yes(bo, 'class_report', { class: a1 })).length, 2); await no(ann, 'set_teacher', { class: a1, person: rival.id, yes: true }); await yes(ann, 'set_teacher', { class: a1, person: bo.id, yes: false }); eq.deepEqual(await yes(bo, 'class_report', { class: a1 }), []); },
    'seats: one for each student, also at the same moment; after the paid time the free number counts': async () => {
      sql(`update schools set seats = 2 where id = '${A}'`); const other = (await yes(bo, 'my_classes', { school: A }))[0].code; eq.equal(await yes(s1, 'join_class', { code: other, name: 'Li' }), '', 'second class, same seat'); eq.equal(await yes(s3, 'join_class', { code, name: 'Cy' }), 'seats'); await yes(s2, 'leave_class', { class: a1 });
      eq.deepEqual((await Promise.all([s2, s3].map(w => yes(w, 'join_class', { code, name: 'N' })))).sort(), ['', 'seats'], 'one seat, two students'); sql(`update schools set seats = 500, until = current_date - 1 where id = '${A}'`); eq.equal((await yes(boss, 'my_schools'))[0].seats, 30); sql(`update schools set until = current_date where id = '${A}'`); eq.equal((await yes(boss, 'my_schools'))[0].seats, 500);
    },
    'a school keeps an admin; classes stay when a teacher goes': async () => {
      await no(boss, 'set_role', { school: A, person: boss.id, role: 'teacher' }); await yes(boss, 'remove_staff', { school: A, person: bo.id }); eq.deepEqual(await yes(bo, 'my_classes', { school: A }), []); eq.deepEqual((await yes(boss, 'my_classes', { school: A })).map(c => c.teachers), [['Ann'], []]);
      await yes(boss, 'delete_me'); eq.equal((await yes(ann, 'my_schools'))[0].role, 'admin', 'the next one takes over'); eq.equal((await yes(ann, 'my_classes', { school: A })).length, 2); await yes(ann, 'delete_me'); eq.equal(sql(`select (select count(*) from schools where id = '${A}') + (select count(*) from members where class = '${a1}')`), '0'); eq.equal((await yes(rival, 'my_schools')).length, 1); eq.equal(sql(`select count(*) from saves where student = '${s1.id}'`), '1', 'students keep their work');
    }
  };
  for (const [t, f] of Object.entries(TESTS)) try { await f(); console.log('ok   ' + t); } catch (e) { bad++; console.log('FAIL ' + t + '\n     ' + e.stack.split('\n').slice(0, 9).join('\n     ')); }
  console.log(bad ? bad + ' failed' : 'All passed'); process.exit(bad ? 1 : 0);
})();
