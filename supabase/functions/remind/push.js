// Sends one notification to a browser: RFC 8291 (encryption), RFC 8188 (format), RFC 8292 (who sends it). Only Web Crypto, so it runs in Deno and Node.
const bytes = s => new TextEncoder().encode(s);
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
export const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const EC = name => ({ name, namedCurve: 'P-256' });
async function hkdf(salt, key, info, length) {
  const k = await crypto.subtle.importKey('raw', key, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, length * 8));
}
export async function encrypt(text, p256dh, auth) {
  const theirs = un64(p256dh), pair = await crypto.subtle.generateKey(EC('ECDH'), true, ['deriveBits']), ours = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)), salt = crypto.getRandomValues(new Uint8Array(16));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, EC('ECDH'), false, []) }, pair.privateKey, 256));
  const ikm = await hkdf(un64(auth), shared, join(bytes('WebPush: info\0'), theirs, ours), 32);
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, bytes('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']), iv = await hkdf(salt, ikm, bytes('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(bytes(text), [2])));
  return join(salt, [0, 0, 16, 0], [ours.length], ours, body);
}
export async function sign(endpoint, keys, now = Date.now()) {
  const pub = un64(keys.public), key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64(pub.slice(1, 33)), y: b64(pub.slice(33)), d: keys.private }, EC('ECDSA'), false, ['sign']);
  const part = o => b64(bytes(JSON.stringify(o))), head = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: keys.contact });
  return `vapid t=${head}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes(head)))}, k=${keys.public}`;
}
export async function push(device, text, keys, ttl = 6 * 3600) {
  return fetch(device.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000), body: await encrypt(text, device.p256dh, device.auth),
    headers: { ttl: String(ttl), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', authorization: await sign(device.endpoint, keys) } });
}
