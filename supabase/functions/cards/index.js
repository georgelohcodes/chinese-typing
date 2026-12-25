// Student cards: accounts without an email address, for children. A signed-in teacher asks, the database says whether they may.
//   { class, names: [...] }    makes a card for each name: [{ name, code }]
//   { class, student }         a new code for a lost card: { code }. The old one stops working.
// A code is shown once and not kept. 12 letters: the first 6 name the account, all 12 are the password.
const env = name => Deno.env.get(name) || '', SERVER = env('SUPABASE_URL'), KEY = env('SUPABASE_SERVICE_ROLE_KEY');
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type', 'access-control-allow-methods': 'POST' };
const answer = (o, status = 200) => Response.json(o, { status, headers: CORS });
const call = async (path, body, auth = 'Bearer ' + KEY, method = 'POST', key = KEY) => { const r = await fetch(SERVER + path, { method, headers: { apikey: key, authorization: auth, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }), t = await r.text(); return { ok: r.ok, status: r.status, d: t ? JSON.parse(t) : null }; };
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
// 248 = 8 * 31: a larger byte would make some letters more likely
const letters = n => { let s = ''; while (s.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n))) if (b < 248 && s.length < n) s += ABC[b % 31]; return s; };
const login = code => ({ email: code.slice(0, 6).toLowerCase() + '@card.invalid', password: code, email_confirm: true });

Deno.serve(async q => {
  if (q.method == 'OPTIONS') return new Response('', { headers: CORS });
  const who = q.headers.get('authorization') || '', key = q.headers.get('apikey') || KEY; let o; try { o = await q.json(); } catch { return answer({}, 400); }
  if (o.student) {
    const may = await call('/rest/v1/rpc/may_renew', { class: o.class, student: o.student }, who, 'POST', key); if (!may.ok || may.d !== true) return answer({}, 403);
    const code = letters(12), r = await call('/auth/v1/admin/users/' + encodeURIComponent(o.student), login(code), undefined, 'PUT'); return r.ok ? answer({ code }) : answer({}, 500);
  }
  const names = (Array.isArray(o.names) ? o.names : []).map(n => String(n).replace(/\s+/g, ' ').trim().slice(0, 40)).filter(Boolean); if (!names.length || names.length > 60) return answer({}, 400);
  const may = await call('/rest/v1/rpc/may_add', { class: o.class, n: names.length }, who, 'POST', key); if (!may.ok || may.d == 'no') return answer({}, 403); if (may.d) return answer({ bad: may.d });
  const cards = [];
  for (const name of names) {
    const code = letters(12), u = await call('/auth/v1/admin/users', login(code)); if (!u.ok) { console.log('user', u.status); break; }
    const p = await call('/rest/v1/rpc/place_card', { class: o.class, student: u.d.id, name });
    if (!p.ok || p.d) { await call('/auth/v1/admin/users/' + u.d.id, null, undefined, 'DELETE'); break; }
    cards.push({ name, code });
  }
  return cards.length ? answer({ cards }) : answer({}, 500);
});
