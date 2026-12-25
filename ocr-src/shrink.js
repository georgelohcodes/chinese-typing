// Makes an ONNX model about four times smaller: each big table of 32-bit weights becomes 8-bit whole numbers and one
// scale per channel. Added Cast and Mul steps turn them back, once, when the engine loads the model.
const varint = n => { const a = []; do { a.push(n % 128 + (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n); return Buffer.from(a); };
const num = (f, n) => Buffer.concat([varint(f * 8), varint(n)]);
const bin = (f, b) => { b = Buffer.from(b); return Buffer.concat([varint(f * 8 + 2), varint(b.length), b]); };
const cat = (...a) => Buffer.concat(a);

// Fields of a protobuf message: [field number, wire type, value, whole field as bytes]
function fields(b) {
  const out = []; let i = 0;
  const v = () => { let r = 0, m = 1, c; do { c = b[i++]; r += (c & 127) * m; m *= 128; } while (c > 127); return r; };
  while (i < b.length) {
    const at = i, k = v(), f = Math.floor(k / 8), w = k % 8; let x;
    if (w == 0) x = v(); else { const n = w == 2 ? v() : w == 5 ? 4 : 8; x = b.subarray(i, i + n); i += n; }
    out.push([f, w, x, b.subarray(at, i)]);
  }
  return out;
}
const pick = (list, f) => list.filter(x => x[0] == f).map(x => x[2]);
const tensor = (dims, type, bytes) => cat(...dims.map(d => num(1, d)), num(2, type), bin(9, bytes));
const constant = (name, t) => bin(1, cat(bin(2, name), bin(4, 'Constant'), bin(5, cat(bin(1, 'value'), bin(5, t), num(20, 4)))));
const node = (type, inputs, output, more = []) => bin(1, cat(...inputs.map(x => bin(1, x)), bin(2, output), bin(4, type), ...more));
const FLOAT = 1, INT8 = 3;

// Steps that make table `out` from 8-bit numbers, or null if t is not a big table of 32-bit weights
function small(t, out, least, keep) {
  let dims = pick(t, 1); const raw = pick(t, 9)[0];
  if (pick(t, 2)[0] != FLOAT || !raw || raw.length < least * 4) return null;
  let w = new Float32Array(new Uint8Array(raw).buffer);
  const all = dims.at(-1);
  if (keep && all == keep.all) {   // the last step of the reader: one column per character
    w = Float32Array.from({length: w.length / all * keep.list.length}, (_, i) => w[Math.floor(i / keep.list.length) * all + keep.list[i % keep.list.length]]);
    dims = [...dims.slice(0, -1), keep.list.length];
    if (dims.length == 1) return [constant(out, tensor(dims, FLOAT, Buffer.from(w.buffer)))];
  }
  // One scale per output channel: the first number of a convolution, the last of a matrix
  const axis = dims.length == 4 ? 0 : dims.length - 1, count = dims[axis], step = dims.slice(axis + 1).reduce((a, b) => a * b, 1);
  const top = new Float32Array(count), channel = i => Math.floor(i / step) % count;
  w.forEach((x, i) => { const c = channel(i); top[c] = Math.max(top[c], Math.abs(x)); });
  const scale = top.map(x => x / 127 || 1), q = Int8Array.from(w, (x, i) => Math.round(x / scale[channel(i)]));
  return [constant(out + '/q', tensor(dims, INT8, Buffer.from(q.buffer))),
    constant(out + '/s', tensor(dims.map((d, i) => i == axis ? d : 1), FLOAT, Buffer.from(scale.buffer))),
    node('Cast', [out + '/q'], out + '/f', [bin(5, cat(bin(1, 'to'), num(3, FLOAT), num(20, 2)))]),
    node('Mul', [out + '/f', out + '/s'], out)];
}

// keep: {all: how many characters the model knows, list: numbers of the ones to keep}
module.exports.shrink = (model, keep, least = 512) => cat(...fields(model).map(([f, , graph, all]) => {
  if (f == 14) return Buffer.alloc(0);   // notes, such as the character list
  if (f != 7) return all;
  const first = [], rest = [];
  for (const [g, , x, whole] of fields(graph)) {
    let made = null;
    if (g == 13) continue;   // sizes noted in the model, no longer true
    if (g == 12) { rest.push(bin(12, cat(bin(1, pick(fields(x), 1)[0]), bin(2, bin(1, num(1, FLOAT)))))); continue; }
    if (g == 5) { const t = fields(x); made = small(t, String(pick(t, 8)[0]), least, keep); }
    if (g == 1) {
      const n = fields(x);
      if (String(pick(n, 4)[0]) == 'Constant') made = small(fields(pick(fields(pick(n, 5)[0]), 5)[0]), String(pick(n, 2)[0]), least, keep);
    }
    if (made) first.push(...made); else rest.push(whole);
  }
  return bin(7, cat(...first, ...rest));
}));
// The character list that comes with the model
module.exports.characters = model => String(pick(pick(fields(model), 14).map(fields).find(f => String(pick(f, 1)[0]) == 'character'), 2)[0]).split('\n');
