// The real server of the site, in small, with a clock that can be moved: Postgres, sign-in (Supabase Auth), PostgREST and the two functions.
// "node supabase/local.js" is the full copy, but its clock is the clock of the computer. Nothing here reaches the internet: mails and notifications are caught.
// Needs: Postgres 16 and libfaketime (apt install postgresql-16 libfaketime), and the two programs from Docker (fetched once into .temp).
const { spawn, spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), net = require('net'), crypto = require('crypto'), vm = require('vm');
const root = path.join(__dirname, '../..'), PG = '/usr/lib/postgresql/16/bin/', FAKE = '/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1', TOOLS = path.join(root, 'supabase/.temp/world');
const SECRET = 'only-for-this-computer-only-for-this-computer', b64 = o => Buffer.from(typeof o == 'string' ? o : JSON.stringify(o)).toString('base64url');
const jwt = role => { const t = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ role, iss: 'supabase', iat: 1700000000, exp: 2000000000 }); return t + '.' + crypto.createHmac('sha256', SECRET).update(t).digest('base64url'); };
const sleep = ms => new Promise(r => setTimeout(r, ms)), port = () => new Promise(r => { const s = net.createServer().listen(0, () => { const { port } = s.address(); s.close(() => r(port)); }); });
const run = (cmd, args, o = {}) => { const r = spawnSync(cmd, args, { encoding: 'utf8', ...o }); if (r.status) throw Error(`${cmd} ${args[0]}: ${(r.stderr || r.stdout || r.error || '').toString().slice(-600)}`); return r.stdout; };

function tools() {
  if (!fs.existsSync(PG + 'postgres') || !fs.existsSync(FAKE)) return 'apt install postgresql-16 libfaketime';
  fs.mkdirSync(TOOLS, { recursive: true });
  for (const [image, from, to] of [['postgrest/postgrest:v14.1', '/bin/postgrest', 'postgrest'], ['supabase/gotrue:v2.200.0', '/usr/local/bin/auth', 'auth'], ['supabase/gotrue:v2.200.0', '/usr/local/etc/auth/migrations', 'migrations']]) if (!fs.existsSync(path.join(TOOLS, to))) {
    const c = spawnSync('docker', ['create', image], { encoding: 'utf8' }); if (c.status) return 'Docker, to fetch ' + image; const id = c.stdout.trim().split('\n').pop(); run('docker', ['cp', id + ':' + from, path.join(TOOLS, to)]); run('docker', ['rm', id]);
  }
  return '';
}
exports.start = async ({ start }) => {
  const need = tools(); if (need) return { need };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'world-')), clock = path.join(dir, 'clock'), data = path.join(dir, 'db'), kids = [], [dbPort, authPort, restPort, mailPort, webPort] = [await port(), await port(), await port(), await port(), await port()];
  let offset = start - Date.now(); const now = () => Date.now() + offset, setClock = () => fs.writeFileSync(clock, `${offset < 0 ? '-' : '+'}${Math.abs(offset / 1000).toFixed(3)}s\n`); setClock();
  fs.chmodSync(dir, 0o777); const as = process.getuid() ? [] : ['-u', 'postgres', '--'], pg = (bin, args, env) => as.length ? run('runuser', [...as, 'env', ...Object.entries(env || {}).map(([a, b]) => a + '=' + b), PG + bin, ...args]) : run(PG + bin, args, { env: { ...process.env, ...env } });
  pg('initdb', ['-D', data, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-sync']);
  pg('pg_ctl', ['-D', data, '-w', '-l', path.join(dir, 'pg.log'), '-o', `-p ${dbPort} -k ${dir} -c listen_addresses=127.0.0.1 -c fsync=off -c max_connections=120 -c timezone=UTC -c wal_level=minimal -c max_wal_senders=0`, 'start'], { LD_PRELOAD: FAKE, FAKETIME_TIMESTAMP_FILE: clock, FAKETIME_NO_CACHE: '1', FAKETIME_DONT_FAKE_MONOTONIC: '1' });
  const url = (user = 'postgres') => `postgres://${user}@127.0.0.1:${dbPort}/postgres`;
  const sql = q => { const r = spawnSync(PG + 'psql', [url(), '-qAt', '-v', 'ON_ERROR_STOP=1'], { input: q, encoding: 'utf8', maxBuffer: 1e8 }); if (r.status) throw Error(r.stderr); return r.stdout.trim(); };
  // What a new Supabase project has before the first migration
  sql(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role authenticator login noinherit; grant anon, authenticated, service_role to authenticator;
    create role supabase_auth_admin login createrole; create schema auth authorization supabase_auth_admin; grant usage on schema auth to anon, authenticated, service_role; alter role supabase_auth_admin set search_path = auth; grant create on database postgres to supabase_auth_admin;
    create schema extensions; create extension pgcrypto with schema extensions; grant usage on schema extensions to anon, authenticated, service_role; grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role; alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`);
  // ---------- mails: a mailbox in memory
  const mails = [];
  const post = net.createServer(s => { let body = '', to = [], inData = false, line = ''; const say = t => s.write(t + '\r\n'); say('220 here'); s.on('error', () => {});
    s.on('data', d => { line += d; for (let i; (i = line.indexOf('\r\n')) >= 0;) { const l = line.slice(0, i); line = line.slice(i + 2);
      if (inData) { if (l == '.') { inData = false; mails.push({ to, text: body.replace(/=\r?\n/g, '') }); body = ''; to = []; say('250 ok'); } else body += l + '\n'; continue; }
      if (/^EHLO|^HELO/i.test(l)) say('250 here'); else if (/^RCPT/i.test(l)) { to.push(/<(.+?)>/.exec(l)[1].toLowerCase()); say('250 ok'); } else if (/^DATA/i.test(l)) { inData = true; say('354 go'); } else if (/^QUIT/i.test(l)) { say('221 bye'); s.end(); } else say('250 ok'); } }); }).listen(mailPort, '127.0.0.1');
  const template = fs.readFileSync(path.join(root, 'supabase/templates/code.html'), 'utf8');
  // ---------- the programs
  const env = { ...process.env, GOTRUE_JWT_SECRET: SECRET, GOTRUE_JWT_EXP: '864000', GOTRUE_JWT_AUD: 'authenticated', GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated', GOTRUE_JWT_ADMIN_ROLES: 'supabase_admin,service_role', GOTRUE_DB_DRIVER: 'postgres', DB_NAMESPACE: 'auth', DATABASE_URL: url('supabase_auth_admin'), GOTRUE_DB_MAX_POOL_SIZE: '50', GOTRUE_DB_MIGRATIONS_PATH: path.join(TOOLS, 'migrations'),
    API_EXTERNAL_URL: `http://127.0.0.1:${webPort}/auth/v1`, GOTRUE_API_HOST: '127.0.0.1', PORT: authPort, GOTRUE_SITE_URL: `http://127.0.0.1:${webPort}/`, GOTRUE_DISABLE_SIGNUP: 'false', GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true', GOTRUE_MAILER_AUTOCONFIRM: 'false', GOTRUE_MAILER_OTP_LENGTH: '6', GOTRUE_MAILER_OTP_EXP: '3600', GOTRUE_SMTP_HOST: '127.0.0.1', GOTRUE_SMTP_PORT: mailPort, GOTRUE_SMTP_ADMIN_EMAIL: 'test@example.com', GOTRUE_SMTP_SENDER_NAME: 'Test', GOTRUE_SMTP_MAX_FREQUENCY: '1ms',
    GOTRUE_MAILER_TEMPLATES_MAGIC_LINK: `http://127.0.0.1:${webPort}/template`, GOTRUE_MAILER_TEMPLATES_CONFIRMATION: `http://127.0.0.1:${webPort}/template`, GOTRUE_LOG_LEVEL: 'error', ...Object.fromEntries(['EMAIL_SENT', 'OTP', 'VERIFY', 'TOKEN_REFRESH', 'ANONYMOUS_USERS', 'SSO'].map(k => ['GOTRUE_RATE_LIMIT_' + k, '1000000'])) };
  const boot = (name, args, env) => { const p = spawn(path.join(TOOLS, name), args, { env, stdio: ['ignore', fs.openSync(path.join(dir, name + '.log'), 'a'), fs.openSync(path.join(dir, name + '.err'), 'a')] }); kids.push(p); return p; };
  // ---------- the front door: files of the site, sign-in, data, functions
  const anon = jwt('anon'), service = jwt('service_role'), TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', webmanifest: 'application/manifest+json' }, sent = [], functions = {}, keep = new http.Agent({ keepAlive: true, maxSockets: 60 }), slow = [];
  const pass = (q, r, to, url) => { const h = { ...q.headers, host: '127.0.0.1' }; if (!h.authorization) h.authorization = 'Bearer ' + (h.apikey || anon); const t0 = performance.now(), x = http.request({ host: '127.0.0.1', port: to, path: url, method: q.method, headers: h, agent: keep }, a => { const hh = { ...a.headers, 'access-control-allow-origin': '*' }; r.writeHead(a.statusCode, hh); a.pipe(r); a.on('end', () => slow.push([url.split('?')[0], performance.now() - t0, a.statusCode])); }); x.on('error', () => { if (!r.headersSent) r.writeHead(502); r.end(); }); q.pipe(x); };
  const web = http.createServer(async (q, r) => {
    const p = q.url.split('?')[0], cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (q.method == 'OPTIONS') return r.writeHead(200, { ...cors, 'access-control-allow-headers': q.headers['access-control-request-headers'] || '*' }).end();
    if (p == '/template') return r.end(template);
    if (p.startsWith('/auth/v1')) return pass(q, r, authPort, q.url.slice(8)); if (p.startsWith('/rest/v1')) return pass(q, r, restPort, q.url.slice(8));
    if (p.startsWith('/functions/v1/')) { let b = []; for await (const d of q) b.push(d); try { const a = await functions[p.slice(14)](new Request('http://127.0.0.1' + q.url, { method: q.method, headers: q.headers, body: b.length ? Buffer.concat(b) : undefined })); return r.writeHead(a.status, { ...cors, ...Object.fromEntries(a.headers) }).end(await a.text()); } catch (e) { return r.writeHead(500, cors).end(e.stack); } }
    const f = decodeURIComponent(p).replace(/\/$/, '/index.html'); if (f == '/config.js') return r.writeHead(200, { 'content-type': TYPES.js }).end(`window.SERVER = ${JSON.stringify({ url: `http://127.0.0.1:${webPort}`, key: anon, push: keys.PUSH_PUBLIC, mail: true })}; window.OWNER = { name: 'Site owner', mail: 'owner@example.com' };`);
    fs.readFile(path.join(root, f), (e, d) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream', 'cache-control': 'max-age=9' }).end(d));
  }); await new Promise(r => web.listen(webPort, r));
  const ec = crypto.createECDH('prime256v1'); ec.generateKeys(); const keys = { PUSH_PUBLIC: ec.getPublicKey('base64url'), PUSH_PRIVATE: ec.getPrivateKey('base64url'), PUSH_CONTACT: 'mailto:test@example.com', REMIND_KEY: 'k'.repeat(24), SITE_URL: `http://localhost:${webPort}/`, MAIL_KEY: 'x', MAIL_FROM: 'Chinese Typing Test <r@example.com>', SUPABASE_URL: `http://127.0.0.1:${webPort}`, SUPABASE_SERVICE_ROLE_KEY: service };
  // The functions see the internet, but only this one: what they send stays here
  const net2 = async (u, o = {}) => { u = String(u); if (u.startsWith(keys.SUPABASE_URL)) return fetch(u, o); if (u.startsWith('https://fcm.googleapis.com/')) { sent.push({ how: 'push', to: u, at: now() }); return new Response('', { status: 201 }); } if (u == 'https://api.resend.com/emails') { const m = JSON.parse(o.body); sent.push({ how: 'mail', to: m.to[0], subject: m.subject, text: m.text, at: now() }); return Response.json({}); } throw Error('The functions may not call ' + u); };
  for (const name of ['cards', 'remind']) { const d = path.join(root, 'supabase/functions', name), read = f => fs.readFileSync(path.join(d, f), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, ''), code = (name == 'remind' ? read('push.js') + '\n' + read('words.js') + '\n' : '') + `{ ${read('index.js')} }`;
    const g = { ...globalThis, crypto: globalThis.crypto, fetch: net2, Response, Request, URL, AbortSignal, TextEncoder, TextDecoder, Uint8Array, DataView, atob, btoa, console: { log: (...a) => sent.push({ how: 'log', text: a.join(' ') }) }, Date, Deno: { env: { get: k => keys[k] }, serve: f => functions[name] = f } }; vm.runInNewContext(code, g); }
  // First GoTrue makes its tables, then our own migrations run, then the data door opens
  boot('auth', [], env); for (let i = 0; ; i++) { try { if ((await fetch(`http://127.0.0.1:${authPort}/health`)).ok) break; } catch {} if (i > 150) throw Error('sign-in did not start: ' + fs.readFileSync(path.join(dir, 'auth.err'), 'utf8').slice(-900)); await sleep(100); }
  for (const f of fs.readdirSync(path.join(root, 'supabase/migrations')).sort()) sql(fs.readFileSync(path.join(root, 'supabase/migrations', f), 'utf8').replace(/^create extension.*(pg_cron|pg_net).*$/gm, '').replace(/^select cron\.schedule[\s\S]*?^\$\$\);$/m, ''));
  fs.writeFileSync(path.join(dir, 'rest.conf'), `db-uri = "${url('authenticator')}"\ndb-schemas = "public"\ndb-anon-role = "anon"\njwt-secret = "${SECRET}"\nserver-host = "127.0.0.1"\nserver-port = ${restPort}\ndb-pool = 40\nlog-level = "crit"\n`);
  boot('postgrest', [path.join(dir, 'rest.conf')], process.env); for (let i = 0; ; i++) { try { if ((await fetch(`http://127.0.0.1:${restPort}/rpc/is_owner`, { method: 'POST' })).status < 500) break; } catch {} if (i > 100) throw Error('PostgREST did not start'); await sleep(100); }
  const stop = () => { for (const k of kids) k.kill(); web.close(); web.closeAllConnections(); post.close(); try { pg('pg_ctl', ['-D', data, '-m', 'immediate', 'stop']); } catch {} fs.rmSync(dir, { recursive: true, force: true }); };
  // Two addresses, as on the real site: its service worker must not see what goes to the server
  return { url: `http://127.0.0.1:${webPort}`, site: `http://localhost:${webPort}/`, anon, service, sql, mails, sent, slow, now, stop, dir, moveTo: t => { offset = t - Date.now(); setClock(); }, remind: () => fetch(`http://127.0.0.1:${webPort}/functions/v1/remind`, { method: 'POST', headers: { 'x-remind-key': keys.REMIND_KEY } }).then(r => r.json()) };
};
if (require.main == module) (async () => {
  const t = Date.now(), W = await exports.start({ start: Date.UTC(2027, 0, 4, 9) }); if (W.need) return console.log('Needs: ' + W.need); console.log('up in', Date.now() - t, 'ms');
  try {
    const p = async (path, body, token) => { const r = await fetch(W.url + path, { method: 'POST', headers: { apikey: W.anon, 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) }), t = await r.text(); return [r.status, t.slice(0, 200), t]; };
    console.log(await p('/auth/v1/otp', { email: 'a@example.com', create_user: true }).then(r => r.slice(0, 2))); await sleep(300); const code = /\b\d{6}\b/.exec(W.mails.at(-1).text)[0]; const [, , t2] = await p('/auth/v1/verify', { email: 'a@example.com', token: code, type: 'email' }), me = JSON.parse(t2).access_token;
    console.log(await p('/rest/v1/rpc/make_school', { name: 'S', me: 'M' }, me).then(r => r.slice(0, 2)), await p('/rest/v1/rpc/make_school', { name: 'S', me: 'M' }).then(r => r.slice(0, 2))); console.log(W.sql('select now(), current_date')); W.moveTo(Date.UTC(2027, 1, 4, 18)); console.log(W.sql('select now()')); console.log(await W.remind());
  } finally { W.stop(); }
})();
