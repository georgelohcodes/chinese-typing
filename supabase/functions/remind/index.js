// Called every 5 minutes by the database (see migrations). Sends the reminders that are due: a notification, or a mail where the student chose that.
import { push } from './push.js';
import { words } from './words.js';
const env = name => Deno.env.get(name) || '';
const SERVER = env('SUPABASE_URL'), KEY = env('SUPABASE_SERVICE_ROLE_KEY'), SITE = env('SITE_URL'), keys = { public: env('PUSH_PUBLIC'), private: env('PUSH_PRIVATE'), contact: env('PUSH_CONTACT') };
// The address comes from the student's browser. Only the real notification services are called, never any other address.
const HOSTS = ['fcm.googleapis.com', '.push.apple.com', '.push.services.mozilla.com', '.notify.windows.com', ...env('PUSH_TEST_HOST').split(',').filter(Boolean)];
const allowed = url => { try { const { host } = new URL(url); return HOSTS.some(h => h[0] == '.' ? host.endsWith(h) : host == h); } catch { return false; } };
const db = (path, method = 'POST', body) => fetch(SERVER + '/rest/v1/' + path, { method, headers: { apikey: KEY, authorization: 'Bearer ' + KEY, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
const same = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1)); return !d; };

async function mail(to, r, t) {
  const link = SITE + '#stop=' + r.stop;
  const res = await fetch(env('MAIL_URL') || 'https://api.resend.com/emails', { method: 'POST', signal: AbortSignal.timeout(10000), headers: { authorization: 'Bearer ' + env('MAIL_KEY'), 'content-type': 'application/json' },
    body: JSON.stringify({ from: env('MAIL_FROM'), to: [to], subject: t.title, text: `${t.body}\n\nPractise now: ${SITE}\n\nNo more reminders: ${link}\n`,
      headers: { 'List-Unsubscribe': `<${SERVER}/functions/v1/remind?stop=${r.stop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } }) });
  if (!res.ok) throw Error('mail ' + res.status);
}
async function one(r) {
  const t = words(r), text = JSON.stringify(t); let got = 0;
  for (const d of r.devices) {
    if (!allowed(d.endpoint)) continue;
    try { const res = await push(d, text, keys); if (res.ok) got++; else if (res.status == 404 || res.status == 410) await db('devices?endpoint=eq.' + encodeURIComponent(d.endpoint), 'DELETE'); else console.log('push', res.status); } catch (e) { console.log('push', e.name); }
  }
  if (got) return 'push';
  if (!r.mail || !env('MAIL_KEY')) return 'none';
  try { await mail(r.email, r, t); return 'mail'; } catch (e) { console.log(e.message); return 'none'; }
}
Deno.serve(async q => {
  const stop = new URL(q.url).searchParams.get('stop');
  if (q.method != 'POST') return new Response('', { status: 405 });
  if (stop) { const res = await db('rpc/stop_reminder', 'POST', { code: stop }); return new Response('', { status: res.ok ? 200 : 400 }); }      // the "Unsubscribe" button of a mail program
  if (!env('REMIND_KEY') || !same(q.headers.get('x-remind-key') || '', env('REMIND_KEY'))) return new Response('', { status: 401 });
  const res = await db('rpc/due_reminders', 'POST', {}); if (!res.ok) { console.log(await res.text()); return new Response('', { status: 500 }); }
  const list = await res.json(), sent = { push: 0, mail: 0, none: 0 };
  while (list.length) for (const how of await Promise.all(list.splice(0, 20).map(one))) sent[how]++;
  return Response.json(sent);
});
