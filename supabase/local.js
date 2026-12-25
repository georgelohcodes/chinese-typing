// A full copy of the server on this computer, for testing: database, sign-in, a pretend mailbox, the reminder sender. Needs Docker, no account.
//   node supabase/local.js          starts it (the first time it downloads about 2 GB) and prints what config.js needs
//   node supabase/local.js stop     stops it. Add "wipe" to delete its data too
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path'), { webcrypto } = require('crypto');
process.chdir(path.join(__dirname, '..'));
const ENV = 'supabase/functions/.env', b64 = b => Buffer.from(b).toString('base64url'), sleep = ms => new Promise(r => setTimeout(r, ms));
const supabase = (...a) => spawnSync('npx', ['--yes', 'supabase@3.8.0', ...a], { encoding: 'utf8', maxBuffer: 1e8, env: { ...process.env, DO_NOT_TRACK: '1', SUPABASE_TELEMETRY_DISABLED: '1' } });
const envOf = () => Object.fromEntries(fs.readFileSync(ENV, 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
// Keys for this computer only. The file is not in git
async function env() {
  if (fs.existsSync(ENV)) return;
  const k = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']), jwk = await webcrypto.subtle.exportKey('jwk', k.privateKey);
  fs.writeFileSync(ENV, Object.entries({ PUSH_PUBLIC: b64(await webcrypto.subtle.exportKey('raw', k.publicKey)), PUSH_PRIVATE: jwk.d, PUSH_CONTACT: 'mailto:test@example.com', REMIND_KEY: b64(webcrypto.getRandomValues(new Uint8Array(24))),
    SITE_URL: 'http://localhost:8123/', MAIL_URL: 'http://host.docker.internal:8991/emails', MAIL_KEY: 'test', MAIL_FROM: 'Chinese typing <reminder@example.com>', PUSH_TEST_HOST: 'host.docker.internal:8990' }).map(([a, b]) => a + '=' + b).join('\n') + '\n', { mode: 0o600 });
}
function status() { const r = supabase('status', '-o', 'json'), t = r.stdout; if (r.status || !t.includes('{')) return null; const k = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); return k.API_URL ? { url: k.API_URL, key: k.PUBLISHABLE_KEY || k.ANON_KEY, service: k.SERVICE_ROLE_KEY, db: k.DB_URL, mail: k.MAILPIT_URL || 'http://127.0.0.1:54324', env: envOf() } : null; }
async function start() {
  await env(); const r = supabase('start'); if (r.status) throw Error((r.stderr + r.stdout).slice(-1500));
  const s = status(); spawnSync('docker', ['restart', 'supabase_auth_chinese-typing']);      // it can start before the mail texts are there
  for (let i = 0; i < 60; i++) { try { if ((await fetch(s.url + '/auth/v1/health', { headers: { apikey: s.key } })).ok) break; } catch {} await sleep(500); }
  return s;
}
module.exports = { status, start };
if (require.main == module) (async () => {
  if (process.argv[2] == 'stop') return console.log((supabase('stop', ...(process.argv[3] == 'wipe' ? ['--no-backup'] : [])).stderr || 'Stopped.').trim().slice(-200));
  const s = await start(); console.log(`window.SERVER = ${JSON.stringify({ url: s.url, key: s.key, push: s.env.PUSH_PUBLIC, mail: true })};\nMailbox: ${s.mail}`);
})().catch(e => { console.error(e.message); process.exit(1); });
