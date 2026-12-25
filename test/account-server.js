// The server on its own: who may read what, sign-in, and who gets a reminder when. Needs "node supabase/local.js" first; without it this test is skipped.
const eq = require('assert').strict, http = require('http'), crypto = require('crypto'), { spawnSync } = require('child_process'), S = require('../supabase/local.js').status();
if (!S) { console.log('SKIPPED: no local server. Start it with: node supabase/local.js'); process.exit(0); }
if (!/127\.0\.0\.1|localhost/.test(S.url)) throw Error('Only for the local server');
const call = async (path, { method = 'POST', body, token, key = S.key, headers } = {}) => { const r = await fetch(S.url + path, { method, headers: { apikey: key, ...(token ? { authorization: 'Bearer ' + token } : {}), 'content-type': 'application/json', prefer: 'return=representation', ...headers }, body: body && JSON.stringify(body) }), t = await r.text(); let d = t; try { d = JSON.parse(t); } catch {} return { ok: r.ok, status: r.status, d }; };
const sql = q => { const r = spawnSync('docker', ['exec', '-i', 'supabase_db_chinese-typing', 'psql', '-U', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1'], { input: q, encoding: 'utf8' }); if (r.status) throw Error(r.stderr); return r.stdout.trim(); };
const code = async (mail, not) => { for (let i = 0; i < 50; i++) { const { messages } = await (await fetch(S.mail + '/api/v1/search?query=' + encodeURIComponent('to:' + mail))).json(); if (messages[0] && messages[0].ID != not) { const m = await (await fetch(S.mail + '/api/v1/message/' + messages[0].ID)).json(); return /\b\d{6}\b/.exec(m.Text)[0]; } await new Promise(r => setTimeout(r, 100)); } throw Error('no mail'); };
const signIn = async mail => { eq.ok((await call('/auth/v1/otp', { body: { email: mail, create_user: true } })).ok); const r = await call('/auth/v1/verify', { body: { email: mail, token: await code(mail), type: 'email' } }); eq.ok(r.ok, JSON.stringify(r.d)); return { mail, id: r.d.user.id, token: r.d.access_token }; };
const rpc = (who, name, body = {}) => call('/rest/v1/rpc/' + name, { body, token: who && who.token });
const run = Date.now(), name = n => `${n}${run}@example.com`, day = d => d.toISOString().slice(0, 10);
const due = async t => (await call('/rest/v1/rpc/due_reminders', { body: { moment: t.toISOString() }, key: S.service, token: S.service })).d;
const save = (who, data) => call('/rest/v1/saves?on_conflict=student', { body: { student: who.id, data }, token: who.token, headers: { prefer: 'resolution=merge-duplicates,return=representation' } });
// A pretend phone: opens the message as a browser would (RFC 8291), with Node's own crypto
function phone() {
  const e = crypto.createECDH('prime256v1'), auth = crypto.randomBytes(16); e.generateKeys();
  const hkdf = (salt, key, info, n) => Buffer.from(crypto.hkdfSync('sha256', key, salt, info, n));
  return { p256dh: e.getPublicKey('base64url'), auth: auth.toString('base64url'), open(b) {
    const salt = b.subarray(0, 16), n = b[20], theirs = b.subarray(21, 21 + n), body = b.subarray(21 + n), ikm = hkdf(auth, e.computeSecret(theirs), Buffer.concat([Buffer.from('WebPush: info\0'), e.getPublicKey(), theirs]), 32);
    const d = crypto.createDecipheriv('aes-128-gcm', hkdf(salt, ikm, 'Content-Encoding: aes128gcm\0', 16), hkdf(salt, ikm, 'Content-Encoding: nonce\0', 12)); d.setAuthTag(body.subarray(-16));
    const t = Buffer.concat([d.update(body.subarray(0, -16)), d.final()]); eq.equal(t.at(-1), 2); return JSON.parse(t.subarray(0, -1));
  } };
}
const TESTS = {
  'saves: only the own row, no sign-in means nothing': async ({ a, b }) => {
    eq.ok((await save(a, { game: { points: 5 } })).ok); eq.equal((await call('/rest/v1/saves?select=data', { method: 'GET', token: a.token })).d.length, 1);
    eq.deepEqual((await call('/rest/v1/saves?select=data', { method: 'GET', token: b.token })).d, []); eq.ok(!(await call('/rest/v1/saves?select=data', { method: 'GET' })).ok);
    eq.equal((await call('/rest/v1/saves', { body: { student: a.id, data: {} }, token: b.token })).ok, false);
    eq.deepEqual((await call('/rest/v1/saves?student=eq.' + a.id, { method: 'PATCH', body: { data: {} }, token: b.token })).d, []); eq.equal((await call('/rest/v1/saves?student=eq.' + a.id, { method: 'DELETE', token: a.token })).ok, false);
    eq.equal((await save(a, [1])).ok, false, 'not an object'); eq.equal((await save(a, { x: 'x'.repeat(3e6) })).ok, false, 'too big');
  },
  'reminders and devices: closed, only through the functions': async ({ a, b }) => {
    eq.ok((await rpc(a, 'set_reminder', { at: '18:30', zone: 'Asia/Singapore', mail: false })).ok); eq.deepEqual((await call('/rest/v1/reminders?select=at,zone,mail', { method: 'GET', token: a.token })).d, [{ at: '18:30:00', zone: 'Asia/Singapore', mail: false }]);
    eq.deepEqual((await call('/rest/v1/reminders?select=at', { method: 'GET', token: b.token })).d, []); eq.equal((await call('/rest/v1/reminders?select=stop', { method: 'GET', token: a.token })).ok, false);
    eq.equal((await call('/rest/v1/devices', { method: 'GET', token: a.token })).ok, false); eq.equal((await rpc(a, 'set_reminder', { at: '18:30', zone: 'Mars/Base', mail: false })).ok, false);
    for (const who of [null, a]) eq.equal((await rpc(who, 'due_reminders')).ok, false); for (const f of ['delete_me', 'end_reminder']) eq.equal((await rpc(null, f)).ok, false);
    eq.equal((await rpc(null, 'set_reminder', { at: '18:30', zone: 'UTC', mail: true })).ok, false);
  },
  'someone else cannot prepare an account for my address': async () => {
    const mail = name('victim'), password = 'Attacker-123'; await call('/auth/v1/signup', { body: { email: mail, password } });
    eq.equal((await call('/auth/v1/token?grant_type=password', { body: { email: mail, password } })).ok, false, 'before'); await call('/auth/v1/otp', { body: { email: mail, create_user: true } });
    let r = null; for (let i = 0; i < 30 && !(r && r.ok); i++) { r = await call('/auth/v1/verify', { body: { email: mail, token: await code(mail), type: 'email' } }); if (!r.ok) { await new Promise(r => setTimeout(r, 1000)); await call('/auth/v1/otp', { body: { email: mail, create_user: true } }); } }
    eq.ok(r.ok, 'the owner gets in'); eq.equal((await call('/auth/v1/token?grant_type=password', { body: { email: mail, password } })).ok, false, 'the other one does not');
  },
  'reminder rules: right hour, not after practice, 3 days, then weekly, then none': async ({ c }) => {
    const mine = async t => (await due(t)).find(x => x.student == c.id), at = (d, h, m = 0) => new Date(Date.UTC(2031, 0, d, h, m));     // the student's clock is 8 hours ahead: 20:00 is 12:00 UTC
    await rpc(c, 'set_reminder', { at: '20:00', zone: 'Asia/Singapore', mail: true }); await save(c, { game: { days: { '2030-12-31': { p: 5 } } }, book: { 茶: {} }, words: { 水: { due: '2031-01-01' }, 茶: { due: '2031-01-01' }, 火: { due: '2031-05-01' } } });
    eq.equal(await mine(at(1, 11, 59)), undefined); eq.equal(await mine(at(1, 15, 1)), undefined, '3 hours late'); let r = await mine(at(1, 12)); eq.equal(r.words, 2); eq.equal(r.ignored, 0); eq.equal(r.email, c.mail); eq.equal(await mine(at(1, 12, 5)), undefined, 'only once');
    await save(c, { game: { days: { '2031-01-02': { p: 5 } } } }); eq.equal(await mine(at(2, 12)), undefined, 'practised today'); r = await mine(at(3, 12)); eq.equal(r.ignored, 0, 'counts from the last practice'); eq.equal(r.words, 0);
    const got = []; for (let d = 4; d < 60; d++) if (await mine(at(d, 12, 2))) got.push(d); eq.deepEqual(got, [4, 5, 12, 19, 26, 33]);
    await save(c, { game: { days: { '2031-02-28': { p: 5 } } } }); eq.equal((await mine(at(60, 12))).ignored, 0, 'back after practice');
  },
  'damaged data of one student does not stop the others': async ({ a, c }) => {
    await save(a, { game: { days: 7 }, words: [1], book: 'x' }); await rpc(a, 'set_reminder', { at: '20:00', zone: 'Asia/Singapore', mail: false }); await rpc(c, 'set_reminder', { at: '20:00', zone: 'Asia/Singapore', mail: false });
    const l = await due(new Date(Date.UTC(2032, 0, 1, 12))); eq.ok(l.find(x => x.student == a.id)); eq.ok(l.find(x => x.student == c.id)); eq.equal(l.find(x => x.student == a.id).words, 0);
  },
  'the sender: notification, mail, stop link, dead device': async ({ a, c }) => {
    const p = phone(), got = [], mails = []; let answer = 201;
    const body = q => new Promise(r => { const b = []; q.on('data', x => b.push(x)).on('end', () => r(Buffer.concat(b))); });
    const s1 = http.createServer(async (q, r) => { got.push({ h: q.headers, b: await body(q) }); r.writeHead(answer).end(); }).listen(8990, '0.0.0.0'), s2 = http.createServer(async (q, r) => { mails.push(JSON.parse(await body(q))); r.writeHead(200).end('{}'); }).listen(8991, '0.0.0.0');
    const reset = () => sql(`update reminders set at = (now() at time zone 'UTC')::time - interval '1 minute', zone = 'UTC', sent = null, ignored = 0 where student in ('${a.id}', '${c.id}'); delete from reminders where student not in ('${a.id}', '${c.id}'); delete from saves where student in ('${a.id}', '${c.id}')`);
    const send = async (k = S.env.REMIND_KEY) => { const r = await fetch(S.url + '/functions/v1/remind', { method: 'POST', headers: { 'x-remind-key': k } }), t = await r.text(); return { status: r.status, d: t && r.ok ? JSON.parse(t) : t }; };
    try {
      sql('alter table devices drop constraint if exists devices_endpoint_check');       // the pretend phone has no https
      eq.ok((await rpc(a, 'add_device', { endpoint: 'http://host.docker.internal:8990/a', p256dh: p.p256dh, auth: p.auth })).ok); eq.ok((await rpc(a, 'add_device', { endpoint: 'http://169.254.169.254/x', p256dh: p.p256dh, auth: p.auth })).ok); await rpc(c, 'set_reminder', { at: '00:00', zone: 'UTC', mail: true }); reset();
      eq.equal((await send('wrong')).status, 401); eq.equal(got.length, 0); const r = await send(); eq.deepEqual(r.d, { push: 1, mail: 1, none: 0 });
      eq.deepEqual(p.open(got[0].b), { title: 'Your next passage is ready', body: 'About three minutes.' });
      const [, t, k] = /^vapid t=([^,]+), k=(.+)$/.exec(got[0].h.authorization), [x, y, z] = t.split('.'), raw = Buffer.from(k, 'base64url'); eq.equal(k, S.env.PUSH_PUBLIC); eq.equal(JSON.parse(Buffer.from(y, 'base64url')).aud, 'http://host.docker.internal:8990');
      eq.ok(crypto.verify('sha256', Buffer.from(x + '.' + y), { key: crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') }, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(z, 'base64url')), 'signature');
      eq.deepEqual(mails[0].to, [c.mail]); const link = /#stop=([\da-f-]{36})/.exec(mails[0].text)[1]; eq.deepEqual((await send()).d, { push: 0, mail: 0, none: 0 });
      answer = 410; reset(); await send(); eq.equal(sql(`select count(*) from devices where endpoint like '%8990/a'`), '0');
      eq.ok((await rpc(null, 'stop_reminder', { code: link })).ok); eq.equal(sql(`select count(*) from reminders where student = '${c.id}'`), '0');
      await rpc(c, 'set_reminder', { at: '00:00', zone: 'UTC', mail: true }); const again = sql(`select stop from reminders where student = '${c.id}'`); eq.equal((await fetch(S.url + '/functions/v1/remind?stop=' + again, { method: 'POST' })).status, 200); eq.equal(sql(`select count(*) from reminders where student = '${c.id}'`), '0');
    } finally { s1.close(); s2.close(); sql(`delete from devices; alter table devices drop constraint if exists devices_endpoint_check; alter table devices add constraint devices_endpoint_check check (endpoint like 'https://%' and length(endpoint) < 1000)`); }
  },
  'the clock in the database is set, and quiet without its secrets': async () => { eq.equal(sql(`select schedule from cron.job where jobname = 'remind'`), '*/5 * * * *'); eq.equal(sql(`select count(*) from vault.decrypted_secrets where name like 'remind%'`), '0'); },
  'a phone that changes hands gets only the new owner’s reminders; at most 10': async ({ a, c }) => {
    const add = (w, n) => rpc(w, 'add_device', { endpoint: 'https://fcm.googleapis.com/' + n, p256dh: 'x', auth: 'y' }); await add(a, 'same'); await add(c, 'same'); eq.equal(sql(`select student from devices where endpoint like '%/same'`), c.id);
    await rpc(a, 'drop_device', { endpoint: 'https://fcm.googleapis.com/same' }); eq.equal(sql(`select count(*) from devices where endpoint like '%/same'`), '1', 'not mine to remove'); for (let i = 0; i < 12; i++) await add(a, 'n' + i); eq.equal(sql(`select count(*) from devices where student = '${a.id}'`), '10');
  },
  'delete my account: everything goes, the others stay': async ({ a, c }) => {
    await save(a, {}); await save(c, {}); eq.ok((await rpc(a, 'delete_me')).ok); eq.equal(sql(`select (select count(*) from auth.users where id = '${a.id}') + (select count(*) from saves where student = '${a.id}') + (select count(*) from reminders where student = '${a.id}') + (select count(*) from devices where student = '${a.id}')`), '0');
    eq.equal(sql(`select count(*) from saves where student = '${c.id}'`), '1'); eq.equal((await save(a, {})).ok, false, 'an old key writes nothing');
  }
};
(async () => {
  const [a, b, c] = await Promise.all(['a', 'b', 'c'].map(n => signIn(name(n)))); let bad = 0;
  for (const [n, f] of Object.entries(TESTS)) try { await f({ a, b, c }); console.log('ok   ' + n); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + e.stack.split('\n').slice(0, 9).join('\n     ')); }
  console.log(bad ? bad + ' failed' : 'All passed'); process.exit(bad ? 1 : 0);
})();
