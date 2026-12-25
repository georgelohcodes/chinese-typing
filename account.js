// Accounts, saving to the server and daily reminders. Without a server in config.js nothing of this is there.
// The student's work is always saved on the device first; this file only shares it. The server is Supabase, called directly: no library to load.
window.Account = (() => {
  const S = window.SERVER, on = !!(S && S.url && S.key) && /^http/.test(location.protocol);
  if (!on) return null;
  const ME = 'hanzi-typing-account', BASE = 'hanzi-typing-base', LATE = 15000, { merge, same } = Merge;
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  const id = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(36).padStart(2, '0')).join('');
  let app = null, state = '', timer = 0, wait = 0, last = 0;      // state: '', saving, saved, offline, full, again (sign in again)
  const me = () => read(ME), tell = s => { state = s; app && app.changed(); };

  // ---------- the server
  class Stop extends Error {}                    // the sign-in is no longer valid
  async function call(path, { method = 'POST', body, token, headers } = {}) {
    const stop = new AbortController, t = setTimeout(() => stop.abort(), LATE);
    try {
      const res = await fetch(S.url + path, { method, signal: stop.signal, cache: 'no-store', headers: { apikey: S.key, ...(token ? { authorization: 'Bearer ' + token } : {}), 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
      const text = await res.text(); let data = null; try { data = JSON.parse(text); } catch {}
      return { ok: res.ok, status: res.status, data };
    } finally { clearTimeout(t); }
  }
  const remember = (d, old) => write(ME, { ...old, email: d.user.email, uid: d.user.id, access: d.access_token, refresh: d.refresh_token, until: Date.now() + d.expires_in * 1000, device: old && old.device || id(), out: false });
  // A key that still works for a minute. renew: the server has refused the one we have
  async function token(renew) {
    const m = me(); if (!m || m.out) throw new Stop; if (!renew && m.until > Date.now() + 60000) return m.access;
    const r = await call('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: m.refresh } });
    if (r.ok) { remember(r.data, me() || m); return r.data.access_token; }
    if (r.status >= 500 || r.status == 429) throw Error('server ' + r.status);
    write(ME, { ...m, out: true }); throw new Stop;
  }
  async function ask(path, o = {}) {
    let r = await call(path, { ...o, token: await token() });
    if (r.status == 401 || r.status == 403 || r.data && r.data.code == '23503') r = await call(path, { ...o, token: await token(true) });      // 23503: the account was deleted
    if (r.data && r.data.code == '23503') { write(ME, { ...me(), out: true }); throw new Stop; }
    return r;
  }
  const good = r => { if (!r.ok) throw Error('server ' + r.status); return r.data; };
  const rpc = async (name, body = {}) => good(await ask('/rest/v1/rpc/' + name, { body }));
  // One at a time, also when the site is open in two tabs
  let chain = Promise.resolve();
  const alone = fn => navigator.locks ? navigator.locks.request('typing account', fn) : chain = chain.catch(() => {}).then(fn);

  // ---------- saving. BASE: { version, data: what this device shared last, sent: what is on its way }
  const SAVES = '/rest/v1/saves', clear = { version: 0, data: null, sent: [] };
  const rowOf = async what => good(await ask(`${SAVES}?select=${what}`, { method: 'GET' }))[0] || null;
  async function share() {
    const m = me(); if (!m || m.out) throw new Stop;
    let b = { ...clear, ...read(BASE) }, row = null;
    for (let i = 0; i < 6; i++) {
      if (!row) {
        if (!i && b.version && !b.sent.length) { const v = await rowOf('version'); row = v && v.version == b.version ? { version: v.version, data: b.data } : null; }
        if (!row) row = await rowOf('version,data');
      }
      if (!row) b = { ...clear };                // nothing there: a new account
      // Did an earlier try arrive although its answer did not? Then the account has it already.
      const seen = row && row.data.seen || {}, there = b.sent.find(s => s.tag == seen[m.device]);
      if (there) b = { ...b, data: there.mine, sent: [] };
      const mine = app.get(), all = row ? { ...merge(b.data, mine, row.data), seen } : mine;
      if (row && same(all, { ...row.data, seen })) return settle(mine, row.data, row.version);
      const tag = id(), data = { ...all, seen: Object.fromEntries([...Object.entries(seen).filter(([k]) => k != m.device).slice(-19), [m.device, tag]]) }, version = (row ? row.version : 0) + 1;
      b.sent = [...b.sent.slice(-2), { tag, mine }]; if (!write(BASE, b)) throw Error('full');
      const r = await ask(SAVES + (row ? '?version=eq.' + row.version : '') + (row ? '&' : '?') + 'select=version', { method: row ? 'PATCH' : 'POST', headers: { prefer: 'return=representation' }, body: row ? { data, version, at: new Date().toISOString() } : { data, version } });
      if (r.status != 409) good(r);
      if (r.ok && r.data.length) return settle(mine, data, version);
      row = null;                                // another device was faster: read what it wrote
    }
    throw Error('busy');
  }
  // The student may have typed on meanwhile: that stays, on top of what the account has
  function settle(sent, data, version) {
    const old = read(BASE);
    if (!write(BASE, { version, data, sent: [] })) throw Error('full');
    const now = app.get(), all = merge(sent, now, data);
    if (!same(all, now) && !app.put(all, !old || !old.version)) { write(BASE, old); throw Error('full'); }
    last = Date.now(); write(ME, { ...me(), at: last });
  }
  async function save() {
    clearTimeout(timer); timer = 0; if (!me() || me().out) return false;
    tell('saving');
    try { await alone(share); wait = 0; tell('saved'); return true; }
    catch (e) {
      if (e instanceof Stop) { tell(me() ? 'again' : ''); return false; }
      tell(e.message == 'full' ? 'full' : 'offline'); wait = Math.min(300000, (wait || 5000) * 2); later(wait); return false;
    }
  }
  const later = ms => { clearTimeout(timer); timer = setTimeout(save, ms); };
  const touch = () => { if (me() && !me().out && !wait) later(2500); };

  // ---------- reminders
  const ZONE = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const APPLE = /iPhone|iPad/.test(navigator.userAgent) || /Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
  // 'push', or why not: 'home' (an iPhone, not on the home screen yet), 'denied', 'no'
  const way = () => !S.push ? 'no' : APPLE && !navigator.standalone ? 'home' : !(window.PushManager && window.Notification && navigator.serviceWorker) ? 'no' : Notification.permission == 'denied' ? 'denied' : 'push';
  const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  async function subscribe() {
    const w = await Promise.race([navigator.serviceWorker.ready, new Promise((ok, no) => setTimeout(() => no(Error('worker')), 10000))]), key = un64(S.push); let s = await w.pushManager.getSubscription();
    const had = s && s.options.applicationServerKey; if (had && String(new Uint8Array(had)) != String(key)) { await s.unsubscribe(); s = null; }
    s = s || await w.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const j = s.toJSON(); await rpc('add_device', { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth });
  }
  // Call it from a tap: the browser asks its question only then. Gives 'push', 'mail', or why nothing was set
  async function remind(at, mail) {
    if (!mail) { const w = way(); if (w != 'push') return w; if (await Notification.requestPermission() != 'granted') return 'denied'; await subscribe(); }
    await rpc('set_reminder', { at, zone: ZONE(), mail: !!mail }); write(ME, { ...me(), remind: { at, mail: !!mail, zone: ZONE() } }); return mail ? 'mail' : 'push';
  }
  async function noReminder() { await rpc('end_reminder'); write(ME, { ...me(), remind: null }); }
  // At each start: what the account says, and this browser's address, which can change. A student who has moved keeps their hour.
  async function check() {
    const r = good(await ask('/rest/v1/reminders?select=at,zone,mail', { method: 'GET' }))[0] || null, now = r && { at: r.at.slice(0, 5), mail: r.mail, zone: r.zone };
    write(ME, { ...me(), remind: now }); await groups(); await homework(); app.changed(); if (!now) return;
    if (way() == 'push' && Notification.permission == 'granted') await subscribe();
    if (now.zone != ZONE()) await remind0(now);
  }
  const remind0 = async r => { await rpc('set_reminder', { at: r.at, zone: ZONE(), mail: r.mail }); write(ME, { ...me(), remind: { ...r, zone: ZONE() } }); };
  async function dropDevice() { try { const w = await navigator.serviceWorker.getRegistration(), s = w && await w.pushManager.getSubscription(); if (s) { const { endpoint } = s; await s.unsubscribe(); await rpc('drop_device', { endpoint }); } } catch {} }

  // The classes this student is in
  // Homework: the list is kept for days without internet. What is finished waits in HAND until the server has it.
  const HAND = 'hanzi-typing-handin', same1 = (x, y) => x.homework == y.homework && x.part == y.part;
  async function homework() {
    await flush(); const list = await rpc('my_homework'), wait = read(HAND) || [];
    for (const h of list) h.parts = [...new Set([...h.parts, ...wait.filter(x => x.homework == h.id).map(x => x.part)])]; write(ME, { ...me(), homework: list }); return list;
  }
  function hand(x) {
    const m = me(); if (!m) return; write(HAND, [...(read(HAND) || []).slice(-200), x]);
    write(ME, { ...m, homework: (m.homework || []).map(h => h.id == x.homework ? { ...h, parts: [...new Set([...h.parts, x.part])] } : h) }); flush().catch(() => {});
  }
  let going = null;
  const flush = () => going ||= (async () => { for (let x; !me().out && (x = (read(HAND) || [])[0]);) { await rpc('hand_in', x); const now = JSON.stringify(x), list = read(HAND) || [], i = list.findIndex(y => JSON.stringify(y) == now); if (i >= 0) list.splice(i, 1); write(HAND, list); } })().finally(() => going = null);
  // Student cards: made by a teacher, for children without an email address
  async function cards(body) { const r = await ask('/functions/v1/cards', { body }); return good(r); }
  const isCard = () => /@card\.invalid$/.test((me() || {}).email || '');
  async function card(code) {
    const email = code.slice(0, 6).toLowerCase() + '@card.invalid', was = me(); if (was && was.email != email && !(was.out && isCard())) return 'other';
    const r = await call('/auth/v1/token?grant_type=password', { body: { email, password: code } });
    if (!r.ok) return r.status == 429 ? 'wait' : r.status < 500 ? 'card' : 'server';
    if (was && was.uid != r.data.user.id) return 'other'; return arrive(r.data);
  }
  async function groups() { const list = await rpc('my_groups'); write(ME, { ...me(), groups: list }); return list; }

  // ---------- signing in and out
  async function code(email) { const r = await call('/auth/v1/otp', { body: { email, create_user: true } }); return r.ok ? '' : r.status == 429 ? 'wait' : r.status == 400 || r.status == 422 ? 'email' : 'server'; }
  async function enter(email, digits) {
    const was = me(); if (was && was.email != email.toLowerCase()) return 'other';      // the work on this device is in another account
    const r = await call('/auth/v1/verify', { body: { email, token: digits, type: 'email' } });
    if (!r.ok) return r.status == 429 ? 'wait' : r.status < 500 ? 'code' : 'server';
    return arrive(r.data);
  }
  async function arrive(d) {
    await alone(async () => { const old = me(); if (!old || old.uid != d.user.id) { write(BASE, null); write(HAND, null); } remember(d, old && old.uid == d.user.id ? old : null); });
    await save(); try { await check(); } catch {} return '';
  }
  // The work stays in the account and leaves this device: it may belong to a school. force: also what is not saved yet
  async function leave(force) {
    if (!await save() && !force) return false;
    await dropDevice(); try { await call('/auth/v1/logout?scope=local', { token: await token() }); } catch {}
    await alone(async () => { clearTimeout(timer); write(ME, null); write(BASE, null); write(HAND, null); app.clear(); }); tell(''); return true;
  }
  // The account goes, the work on this device stays
  async function erase() { await dropDevice(); await rpc('delete_me'); await alone(async () => { clearTimeout(timer); write(ME, null); write(BASE, null); write(HAND, null); }); tell(''); }
  const stop = async code => { try { return (await call('/rest/v1/rpc/stop_reminder', { body: { code } })).ok; } catch { return false; } };

  function start(a) {
    app = a; if (me()) { state = me().out ? 'again' : ''; save(); if (!me().out) check().catch(() => {}); }
    addEventListener('online', () => { if (me()) { wait = 0; save(); homework().then(app.changed, () => {}); } });
    document.addEventListener('visibilitychange', () => { if (!me() || me().out) return; if (document.hidden) { if (timer) save(); } else if (Date.now() - last > 60000) { save(); homework().then(app.changed, () => {}); } });
    addEventListener('storage', e => { if (e.key == ME) { if (!me()) clearTimeout(timer); app.changed(); } });
  }
  return { rpc, groups, homework, hand, cards, card, get isCard() { return isCard(); }, start, touch, save, code, enter, leave, erase, remind, noReminder, way, stop, get me() { return me(); }, get state() { return me() ? state : ''; } };
})();
