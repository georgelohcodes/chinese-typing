// The reading itself: numbers in, text lines out. No page, no canvas, so it also runs in a worker.
// A picture is {data: RGBA bytes, w, h}. A box is {x, y: centre, a: angle in radians, from, to: ends along the text,
// h: height across it, bend: heights of the middle line where a page is not flat}.

// Points on the middle line of a box and the direction across it, at n equal steps
function path(box, n) {
  const {x, y, a, from, to, bend} = box, cos = Math.cos(a), sin = Math.sin(a), out = [0, 0, 0, 0].map(() => new Float32Array(n));
  for (let i = 0; i < n; i++) {
    const u = from + (to - from) * (i + .5) / n; let c = 0, s = 0;
    if (bend) {
      const last = bend.v.length - 1, k = (u / bend.w + .5) * last, j = Math.max(0, Math.min(last - 1, Math.floor(k)));
      c = bend.v[j] + (bend.v[j + 1] - bend.v[j]) * (k - j);
      const soft = i => bend.v[Math.max(0, Math.min(last, i))];
      s = ((soft(j + 1) - soft(j)) * .5 + (k - j < .5 ? soft(j) - soft(j - 1) : soft(j + 2) - soft(j + 1)) * .5) * last / bend.w;
    }
    const l = Math.hypot(1, s);
    out[0][i] = x + u * cos - c * sin; out[1][i] = y + u * sin + c * cos;
    out[2][i] = (-s * cos - sin) / l; out[3][i] = (cos - s * sin) / l;
  }
  return out;
}

// Part of a picture as model input (blue, green, red planes), W x H
export function sample(im, box, W, H, mean, std) {
  const {data, w: iw, h: ih} = im, n = W * H, out = new Float32Array(3 * n);
  // Several points per output pixel when making smaller, so thin strokes stay
  const kx = Math.max(1, Math.round((box.to - box.from) / W)), ky = Math.max(1, Math.round(box.h / H)), all = kx * ky;
  const [px, py, nx, ny] = path(box, W * kx);
  for (let j = 0, o = 0; j < H; j++) for (let i = 0; i < W; i++, o++) {
    let r = 0, g = 0, b = 0;
    for (let q = 0; q < ky; q++) {
      const v = ((j + (q + .5) / ky) / H - .5) * box.h;
      for (let p = i * kx; p < (i + 1) * kx; p++) {
        let x = px[p] + v * nx[p] - .5, y = py[p] + v * ny[p] - .5;
        x = x < 0 ? 0 : x > iw - 1 ? iw - 1 : x; y = y < 0 ? 0 : y > ih - 1 ? ih - 1 : y;
        const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
        const A = (y0 * iw + x0) * 4, B = x0 < iw - 1 ? A + 4 : A, down = y0 < ih - 1 ? iw * 4 : 0;
        const s = (1 - fx) * (1 - fy), t = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy;
        r += data[A] * s + data[B] * t + data[A + down] * c + data[B + down] * d;
        g += data[A + 1] * s + data[B + 1] * t + data[A + down + 1] * c + data[B + down + 1] * d;
        b += data[A + 2] * s + data[B + 2] * t + data[A + down + 2] * c + data[B + down + 2] * d;
      }
    }
    out[o] = (b / all / 255 - mean[0]) / std[0];
    out[o + n] = (g / all / 255 - mean[1]) / std[1];
    out[o + 2 * n] = (r / all / 255 - mean[2]) / std[2];
  }
  return out;
}

// Smallest rectangle, at any angle, around the points of a convex outline. Its width runs along the text.
function tight(hull) {
  let best = null;
  hull.forEach((p, i) => {
    const q = hull[(i + 1) % hull.length], a = Math.atan2(q[1] - p[1], q[0] - p[0]);
    const r = around(hull, a);
    if (!best || r.w * r.h < best.w * best.h) best = r;
  });
  return best;
}
// Rectangle around points at a given angle, angle brought to -45..45 degrees
export function around(points, a) {
  a -= Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
  const cos = Math.cos(a), sin = Math.sin(a);
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (const [x, y] of points) {
    const u = x * cos + y * sin, v = y * cos - x * sin;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const u = (u0 + u1) / 2, v = (v0 + v1) / 2;
  return {x: u * cos - v * sin, y: u * sin + v * cos, w: u1 - u0, h: v1 - v0, a};
}
function outline(points) {
  points.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const half = list => {
    const h = [];
    for (const p of list) {
      while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (p[1] - h.at(-2)[1]) <= (h.at(-1)[1] - h.at(-2)[1]) * (p[0] - h.at(-2)[0])) h.pop();
      h.push(p);
    }
    h.pop(); return h;
  };
  return half(points).concat(half(points.reverse()));
}

// Text areas in the probability map of the first model
export function find(prob, W, H, {low = .3, high = .6, min = 3} = {}) {
  const seen = new Uint8Array(W * H), list = new Int32Array(W * H), left = new Int32Array(H), right = new Int32Array(H), out = [];
  for (let start = 0; start < W * H; start++) {
    if (seen[start] || prob[start] <= low) continue;
    let n = 1, sum = 0, y0 = start / W | 0, y1 = y0;
    left[y0] = W; right[y0] = -1; list[0] = start; seen[start] = 1;
    for (let i = 0; i < n; i++) {
      const at = list[i], y = at / W | 0, x = at - y * W;
      sum += prob[at];
      while (y > y1) { y1++; left[y1] = W; right[y1] = -1; }
      if (x < left[y]) left[y] = x;
      if (x > right[y]) right[y] = x;
      for (let v = Math.max(0, y - 1); v <= Math.min(H - 1, y + 1); v++)
        for (let u = Math.max(0, x - 1); u <= Math.min(W - 1, x + 1); u++) {
          const to = v * W + u;
          if (!seen[to] && prob[to] > low) { seen[to] = 1; list[n++] = to; }
        }
    }
    if (sum / n < high) continue;
    const points = [];
    for (let y = y0; y <= y1; y++) if (right[y] >= 0) points.push([left[y], y], [left[y], y + 1], [right[y] + 1, y], [right[y] + 1, y + 1]);
    const hull = outline(points), box = tight(hull);
    if (Math.min(box.w, box.h) < min) continue;
    out.push({...box, hull, p: sum / n, ...bent(list.subarray(0, n), W, box)});
  }
  return out;
}

// A long line on a page that is not flat: follow its middle, else its rectangle also holds parts of the next lines
function bent(list, W, {x, y, w, h, a}) {
  if (w < 6 * h && w < 200) return {};
  const cos = Math.cos(a), sin = Math.sin(a), n = Math.max(4, Math.min(24, Math.round(w / 40))), sum = new Float64Array(n), count = new Int32Array(n);
  for (const at of list) {
    const dx = at % W + .5 - x, dy = (at / W | 0) + .5 - y, k = Math.max(0, Math.min(n - 1, Math.floor(((dx * cos + dy * sin) / w + .5) * n)));
    sum[k] += dy * cos - dx * sin; count[k]++;
  }
  const mid = Array.from(sum, (s, k) => count[k] ? s / count[k] : null).filter(v => v !== null);
  const thick = Array.from(count).sort((p, q) => p - q)[Math.floor(n * .7)] / (w / n);
  if (mid.length < n || Math.max(...mid.map(Math.abs)) < thick * .15) return {};
  const soft = mid.map((v, k) => k && k < n - 1 ? (mid[k - 1] + 2 * v + mid[k + 1]) / 4 : v);
  // From the middles of the n parts to points at the ends
  const v = [soft[0] * 1.5 - soft[1] * .5, ...soft.slice(1).map((v, k) => (v + soft[k]) / 2), soft[n - 1] * 1.5 - soft[n - 2] * .5];
  return {h: thick, bend: {w, v}};
}

// Characters from the output of the second model: best guess per step, repeats and blanks (0) removed
export function decode(data, steps, size, keys) {
  let text = '', sum = 0, n = 0, last = 0; const at = [];
  for (let t = 0; t < steps; t++) {
    let best = 0, p = -1;
    for (let i = 0, o = t * size; i < size; i++) if (data[o + i] > p) { p = data[o + i]; best = i; }
    if (best && best != last) { text += keys[best - 1] ?? ' '; at.push((t + .5) / steps); sum += p; n++; }
    last = best;
  }
  return {text, score: n ? sum / n : 0, at};
}

const MEAN = [.485, .456, .406], STD = [.229, .224, .225], HALF = [.5, .5, .5];
const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1] || 0;

const middle = b => ({x: b.x, y: b.y, a: b.a, from: -b.w / 2, to: b.w / 2, h: b.h});
const width = b => b.to - b.from;

// All text boxes of a picture, sizes in picture pixels
export async function boxes(im, det, o = {}) {
  const k = Math.min(1, (o.side || 1280) / Math.max(im.w, im.h)) * Math.max(1, Math.min(3, (o.least || 0) / Math.max(im.w, im.h)));
  const W = Math.max(1, Math.round(im.w * k / 32)) * 32, H = Math.max(1, Math.round(im.h * k / 32)) * 32;
  const prob = await det(sample(im, middle({x: im.w / 2, y: im.h / 2, w: im.w, h: im.h, a: 0}), W, H, MEAN, STD), W, H);
  const fx = im.w / W, fy = im.h / H, found = find(prob, W, H, o);
  // A short word has no clear angle of its own: take the angle of the long lines
  const tilt = median(found.filter(b => b.w > 5 * b.h).map(b => b.a));
  const list = found.map(b => {
    if (b.w < 3 * b.h && b.h < 3 * b.w) b = {...b, ...around(b.hull, tilt)};
    // The model marks only the core of the text. Grow it again, by the amount used to train the model.
    const grow = b.w * b.h * 1.5 / (2 * (b.w + b.h)), a = Math.atan2(Math.sin(b.a) * fy, Math.cos(b.a) * fx);
    const box = {...middle({x: b.x * fx, y: b.y * fy, w: b.w * fx, h: (b.h + 2 * grow) * fy, a}), grow: grow * fx, p: b.p};
    if (b.bend) box.bend = {w: b.bend.w * fx, v: b.bend.v.map(v => v * fy)};
    return box;
  });
  // Side by side on one line: grow only up to the middle of the gap, so no character is read twice
  const ends = list.map(b => {
    let l = b.grow, r = b.grow;
    if (width(b) * 1.5 > b.h) for (const c of list) if (c != b) {
      const dx = c.x - b.x, dy = c.y - b.y, u = dx * Math.cos(b.a) + dy * Math.sin(b.a), v = dy * Math.cos(b.a) - dx * Math.sin(b.a);
      if (Math.abs(v) > Math.min(b.h, c.h) / 2) continue;
      const gap = Math.max(0, Math.abs(u) - (width(b) + width(c)) / 2) / 2;
      if (u > 0) r = Math.min(r, gap); else l = Math.min(l, gap);
    }
    return [l, r];
  });
  list.forEach((b, i) => { b.from -= ends[i][0]; b.to += ends[i][1]; });
  // A tall box: text on its side, read from top to bottom
  return list.map(b => b.h > 1.5 * width(b) ? {...b, tall: true, a: b.a + Math.PI / 2, from: -b.h / 2, to: b.h / 2, h: width(b)} : b);
}

export async function line(im, box, rec, keys) {
  if (box.done) return {...box.done, box};
  const W = Math.max(16, Math.round(width(box) * 48 / box.h)), r = await rec(sample(im, box, W, 48, HALF, HALF), W);
  return {...decode(r.data, r.steps, r.size, keys), box};
}

// The picture turned clockwise by 90, 180 or 270 degrees
export function turn({data, w, h}, by) {
  const from = new Uint32Array(data.buffer, data.byteOffset, w * h), to = new Uint32Array(w * h), W = by == 180 ? w : h, H = by == 180 ? h : w;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++)
    to[by == 90 ? x * W + W - 1 - y : by == 180 ? w * h - 1 - i : (H - 1 - x) * W + y] = from[i];
  return {data: new Uint8Array(to.buffer), w: W, h: H};
}

const HAN = /\p{Script=Han}/u;
const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);

// Lines in reading order: top to bottom, pieces of one row joined, clear columns one after another
export function order(lines) {
  if (!lines.length) return [];
  const tilt = median(lines.filter(l => !l.box.tall && width(l.box) > 3 * l.box.h).map(l => l.box.a)), cos = Math.cos(tilt), sin = Math.sin(tilt);
  const items = lines.map(l => {
    // Both ends of the line and its direction there, in turned coordinates: u along the page's lines, v down
    const {box} = l, n = 21, [px, py] = path(box, n), at = i => [px[i] * cos + py[i] * sin, py[i] * cos - px[i] * sin];
    const [p, p1, q1, q] = [0, 3, n - 4, n - 1].map(at), slope = (a, b) => width(box) > 3 * box.h ? (b[1] - a[1]) / (b[0] - a[0]) : null;
    if (box.tall) return {...l, left: p[0] - box.h / 2, right: p[0] + box.h / 2, v: p[1] + box.h / 2, end: p[1] + box.h / 2, h: box.h, in: null, out: null};
    return {...l, left: p[0], right: q[0], v: p[1], end: q[1], h: box.h, in: slope(p, p1), out: slope(q1, q)};
  });
  // Rows grow from left to right: a piece joins the row whose end points at it
  const rowsOf = list => {
    const rows = [];
    for (const it of list.slice().sort((a, b) => a.left - b.left)) {
      let best = null, least = .5;
      for (const row of rows) {
        const o = row.at(-1), high = Math.min(it.h, o.h), du = it.left - o.right;
        if (du < -high) continue;
        const far = Math.abs(it.v - o.end - ((o.out ?? it.in ?? 0) + (it.in ?? o.out ?? 0)) / 2 * du) / high;
        if (far < least) { least = far; best = row; }
      }
      if (best) best.push(it); else rows.push([it]);
    }
    return rows.sort((a, b) => a[0].v - b[0].v);
  };
  const size = list => Math.max(...list.map(i => i.right)) - Math.min(...list.map(i => i.left));
  const wide = size(items), gap = median(items.map(i => i.h)) / 2;
  // A column of text: at least four rows, wide enough, mostly filled, mostly Chinese. A table or a word list is none.
  const column = list => {
    const n = rowsOf(list).length;
    return n > 3 && size(list) > wide * .28 && sum(list, i => i.right - i.left) > .5 * n * size(list) && list.filter(i => HAN.test(i.text)).length > list.length / 2;
  };
  const number = i => i && +(/^\D?(\d+)/.exec(i.text) || [])[1], numbered = list => { const r = rowsOf(list); return r.filter(r => number(r[0])).length / r.length; };
  const columns = rows => {
    let best = null;
    for (const x of new Set(rows.flat().map(i => i.right + gap))) {
      let from = 0;
      for (let k = 0; k <= rows.length; k++) {
        if (k < rows.length && rows[k].every(i => i.right < x - gap / 2 || i.left > x + gap / 2)) continue;
        const all = rows.slice(from, k).flat(), L = all.filter(i => i.right < x), R = all.filter(i => i.left > x);
        // Read across when numbers run across (1 2, 3 4), or when only the left side has them (1. words to put in order)
        if (column(L) && column(R) && !(number(L[0]) + 1 == number(R[0]) && number(L[0]) + 2 == number(L[1])) && !(numbered(L) > .8 && numbered(R) < .3) &&
          (!best || all.length > best.n)) best = {n: all.length, from, to: k, L, R};
        from = k + 1;
      }
    }
    if (!best) return rows;
    return [...columns(rows.slice(0, best.from)), ...columns(rowsOf(best.L)), ...columns(rowsOf(best.R)), ...columns(rows.slice(best.to))];
  };
  return columns(rowsOf(items));
}

const flip = b => ({...b, a: b.a + Math.PI, from: -b.to, to: -b.from, bend: b.bend && {w: b.bend.w, v: b.bend.v.map(v => -v).reverse()}});

// Finds the text and turns the picture if it lies on its side or upside down
export async function look(im, det, rec, keys, o = {}) {
  let list = await boxes(im, det, o), turned = 0;
  if (list.length) {
    // Read the three longest lines. Only if that goes badly, read them from the other end too.
    const side = sum(list, b => b.tall ? width(b) : -width(b)) > 0, test = list.filter(b => !!b.tall == side).sort((a, b) => width(b) - width(a)).slice(0, 3);
    const score = async list => {
      for (const b of list) { const {text, score} = await line(im, b, rec, keys); b.done = {text, score}; }
      return sum(list, b => b.done.score * b.done.text.length) / (sum(list, b => b.done.text.length) || 1);
    };
    const first = await score(test);
    turned = side ? 270 : 0;
    if (first < .8 && await score(test.map(flip)) > first) turned = side ? 90 : 180;
  }
  if (turned) { im = turn(im, turned); list = await boxes(im, det, o); }
  return {im, turned, list};
}

// The answer for a page of w x h: lines in reading order, boxes as fractions
export function page(lines, w, h) {
  const clip = n => Math.min(1, Math.max(0, n));
  return order(lines.filter(l => l.score > .5 && l.text.trim())).map(row => {
    const x = [], y = [];
    for (const {box} of row) {
      const [px, py, nx, ny] = path(box, 40);
      for (const v of [-box.h / 2, box.h / 2]) px.forEach((_, i) => { x.push(px[i] + v * nx[i]); y.push(py[i] + v * ny[i]); });
    }
    const X = clip(Math.min(...x) / w), Y = clip(Math.min(...y) / h);
    return {text: row.map(l => l.text.trim()).join(' '), score: sum(row, l => l.score * l.text.length) / sum(row, l => l.text.length),
      box: [X, Y, clip(Math.max(...x) / w) - X, clip(Math.max(...y) / h) - Y]};
  });
}
