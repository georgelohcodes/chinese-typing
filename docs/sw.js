const VERSION = '05a22acb04b8';
const READER = '69eeeda2caa1';
// bundle.js puts a hash of all files in line 1 and a hash of the ocr folder in line 2. With 'dev' a saved copy is only used when the network fails.
// The page and its small files: the saved copy at once, so that opening never waits for the network. A new release is saved whole in the
// background, so old and new files never mix; app.js then shows it. Before the first copy, and with 'dev': network first.
// The photo reader's big files: saved when first used, then served from the saved copy until a release changes them.
const HOME = registration.scope, OURS = 'typing ' + HOME + ' ', SMALL = OURS + 'small ' + VERSION, BIG = OURS + 'big ' + READER;
const PAGE_WAIT = 3000, FILE_WAIT = 30000;   // ms before the saved copy is used on a bad connection
const fromCopy = new Set();   // open pages that came from the saved copy; their files come from there too
const loading = new Map();    // big files on their way, so that two requests make one download

const drop = async old => { for (const n of await caches.keys()) if (n.startsWith(OURS) && old(n)) await caches.delete(n); };
const saved = async (cache, key) => { try { return await (await caches.open(cache)).match(key, {ignoreVary: true}); } catch {} };

// The server's answer, read to the end. A download that broke off is an error, so half a file is never used or saved.
async function get(url, redirect) {
  const res = await fetch(url, {cache: 'no-cache', redirect});
  if (res.status != 200) return res;
  const headers = new Headers(res.headers), size = headers.get('content-length'), body = await res.arrayBuffer();
  if (size && !headers.get('content-encoding') && size != body.byteLength) throw Error('broke off: ' + url);
  headers.delete('content-encoding'); headers.delete('content-length');
  return new Response(body, {headers});
}
// Some hosts send a page in place of a missing script
const good = (res, key) => res.status == 200 && !(/\.js$/.test(key) && /html/.test(res.headers.get('content-type')));

// Saves the page and every file it names, all or nothing. Only a file the server does not have is skipped.
async function saveAll() {
  const got = new Map();
  const add = async url => {
    const key = url.split('?')[0];
    if (got.has(key)) return;
    got.set(key, null);
    const res = await get(url);
    if (!good(res, key)) { if (key == HOME || ![200, 404, 410].includes(res.status)) throw Error('not usable: ' + url); return; }
    got.set(key, res);
    if (!/html|css/.test(res.headers.get('content-type'))) return;
    const names = [...(await res.clone().text()).matchAll(/<(?:script|link|img)\b[^>]*?\b(?:src|href)="([^"]+)"|url\(["']?([^"')]+)/g)].map(m => new URL(m[1] || m[2], url));
    await Promise.all(names.filter(u => u.href.startsWith(HOME)).map(u => add(u.origin + u.pathname + u.search)));
  };
  await add(HOME);
  const cache = await caches.open(SMALL);
  for (const [key, res] of got) if (res) await cache.put(key, res);
}
addEventListener('install', e => {
  skipWaiting();
  e.waitUntil(saveAll().catch(async err => {
    if (err.name != 'QuotaExceededError') throw err;
    await drop(n => n.startsWith(OURS + 'big ') && n != BIG);   // storage is full: old reader files make room
    await saveAll();
  }).catch(async err => { if (VERSION != 'dev') await caches.delete(SMALL); throw err; }));
});
addEventListener('activate', e => e.waitUntil(drop(n => n != SMALL && n != BIG).then(() => clients.claim())));

addEventListener('fetch', e => {
  const r = e.request, url = new URL(r.url), key = (url.origin + url.pathname).replace(/\/index\.html$/, '/');
  // Not ours: other hosts and folders, sending data, parts of a file
  if (r.method != 'GET' || !key.startsWith(HOME) || key == HOME + 'sw.js' || r.headers.has('range')) return;
  e.respondWith(/^ocr\/(?!ocr\.js$)[^/]+\.js$/.test(key.slice(HOME.length)) ? big(key) : small(e, r, key));
});

async function big(key) {
  const copy = await saved(BIG, key);
  if (copy && VERSION != 'dev') return copy;
  if (!loading.has(key)) loading.set(key, get(key).then(async res => {
    if (good(res, key)) try { await (await caches.open(BIG)).put(key, res.clone()); } catch {}   // storage full: the reader still works this time
    return res;
  }).finally(() => loading.delete(key)));
  try { return (await loading.get(key)).clone(); } catch { return copy || Response.error(); }
}

async function small(e, r, key) {
  const page = r.mode == 'navigate';
  if (VERSION != 'dev') { const copy = await saved(SMALL, key); if (copy) return copy; }
  if (fromCopy.has(e.clientId)) { const copy = await saved(SMALL, key); if (copy) return copy; }
  const net = get(r.url, r.redirect);
  e.waitUntil(net.then(async res => {
    const copy = res.clone();   // now: a moment later the page has taken the content
    if (good(res, key) && (VERSION == 'dev' || !await saved(SMALL, key))) await (await caches.open(SMALL)).put(key, copy);
  }).catch(() => {}));
  const res = await Promise.race([net, new Promise(ok => setTimeout(ok, page ? PAGE_WAIT : FILE_WAIT))]).catch(() => {});
  if (res && res.status < 500) return res;
  const copy = await saved(SMALL, key);
  if (copy && page) fromCopy.add(e.resultingClientId);
  return copy || net;
}

// ---------- the daily reminder. Safari takes the permission away when a message comes and nothing is shown, so there is always a text
addEventListener('push', e => {
  let m = {}; try { m = e.data.json(); } catch {}
  e.waitUntil(registration.showNotification(m.title || 'Your next passage is ready', { body: m.body || 'About three minutes.', icon: HOME + 'icons/icon-192.png', tag: 'daily', lang: 'en' }));
});
addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => { const w = list.find(c => c.url.startsWith(HOME)); return w ? w.focus() : clients.openWindow(HOME); }));
});
