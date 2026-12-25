// Runs in workers made from this text, or, if workers are not allowed, in the page itself.
// One message in, one answer out: {id, ok} or {id, error}.
import * as ort from 'ort';
import {gunzipSync} from 'fflate';
import keyText from './keys.txt';
import {look, line, page, turn} from './core.js';

const bytes = b64 => { const s = atob(b64), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return gunzipSync(a); };
const keys = keyText.trim().split('\n');
let wasm, det, rec, im;
// The build script points the runtime's own fetch here, so nothing is ever requested
globalThis.OCRFetch = async () => new Response(wasm, {headers: {'Content-Type': 'application/wasm'}});
const open = b64 => ort.InferenceSession.create(bytes(b64), {executionProviders: ['wasm'], enableCpuMemArena: false, enableMemPattern: false});
const run = async (s, data, w, h) => (await s.run({[s.inputNames[0]]: new ort.Tensor('float32', data, [1, 3, h, w])}))[s.outputNames[0]];
const find = async (d, w, h) => (await run(det, d, w, h)).data;
const read = async (d, w) => { const o = await run(rec, d, w, 48); return {data: o.data, steps: o.dims[1], size: o.dims[2]}; };

const tasks = {
  async load(m) {
    if (rec) return;
    Object.assign(ort.env.wasm, {numThreads: 1, simd: m.simd, wasmPaths: 'x/'});
    wasm = bytes(m.wasm);
    if (m.det) det = await open(m.det);
    rec = await open(m.rec); wasm = null;
  },
  async look(m) { const r = await look(m.im, find, read, keys); im = r.im; return {turned: r.turned, list: r.list}; },
  show(m) { im = m.turned ? turn(m.im, m.turned) : m.im; },
  line: m => line(im, m.box, read, keys),
  page(m) { const r = page(m.lines, im.w, im.h); im = null; return r; }
};
async function answer(m, post) {
  try { post({id: m.id, ok: await tasks[m.task](m)}); } catch (e) { post({id: m.id, error: String(e && e.message || e)}); }
}
if (globalThis.document) globalThis.OCREngine = answer;
else { onmessage = e => answer(e.data, m => postMessage(m)); postMessage({ok: 'here'}); }
