// Reads Chinese text from a photo, on the device. Up to two workers share the lines. Big files are made by ocr-src/build.js.
// OCR.read(file, (fraction, step) => …) -> {lines: [{text, score, box: [x, y, w, h]}], turned, ms}
// turned: degrees clockwise the picture was turned to read it. box: fractions of the turned picture.
window.OCR = (() => {
  const here = document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/[^/]*$/, '') : 'ocr/';
  const LONGEST = 2000;   // longest side in pixels the engine gets
  const fail = (code, text) => Object.assign(Error(text), {code});
  let team = null, job = null, idle;   // team: {first, second: promises of engines}. job: the read in progress

  // A big file: from the page itself, or from a script added now. Always base64.
  function get(name) {
    const inline = document.querySelector(`script[type="text/plain"][data-ocr="${name}"]`);
    if (inline) return Promise.resolve(inline.textContent.trim());
    return new Promise((ok, no) => {
      const s = document.createElement('script'), miss = () => { s.remove(); no(fail('load', 'Cannot load ' + name)); };
      s.src = here + name + '.js'; s.onerror = miss;
      s.onload = () => { const d = window.OCR_DATA && OCR_DATA[name]; if (!d) return miss(); delete OCR_DATA[name]; s.remove(); ok(d); };
      document.head.append(s);
    });
  }

  // iPhones before 16.4 have no SIMD, and 16.4 has it with a bug
  const simd = () => !/ OS 16_4|Version\/16\.4/.test(navigator.userAgent) && WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10,
    30, 1, 28, 0, 65, 0, 253, 15, 253, 12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 253, 186, 1, 26, 11]));

  // An engine: a worker, or the same code in the page itself where workers are not allowed. Every message gets one answer.
  let count = 0;
  // An engine that is silent for so long is dead: a phone short of memory stops it without a word
  const ask = (w, m) => new Promise((ok, no) => {
    const late = setTimeout(() => no(fail('load', 'The reader does not answer')), 90000), end = f => x => { clearTimeout(late); f(x); };
    m.id = ++count; w.waiting.set(m.id, {ok: end(ok), no: end(no)}); w.postMessage(m);
  });
  const give = (w, d) => { const p = w.waiting.get(d.id); w.waiting.delete(d.id); if (p) 'error' in d ? p.no(fail('load', d.error)) : p.ok(d.ok); };
  const drop = (w, e) => { for (const p of w.waiting.values()) p.no(e); w.waiting.clear(); w.terminate(); };
  function inPage(text) {
    if (!window.OCREngine) { const s = document.createElement('script'); s.textContent = new TextDecoder().decode(text); document.head.append(s); s.remove(); }
    if (!window.OCREngine) throw fail('load', 'Cannot start the reader');
    let off = false;   // the pause before each step lets the page draw
    const w = {inPage: true, waiting: new Map(), postMessage: m => setTimeout(() => off || OCREngine(m, d => give(w, d))), terminate() { off = true; }};
    return w;
  }
  const start = text => new Promise((ok, no) => {
    let w; const instead = () => { clearTimeout(late); if (w) w.terminate(); try { ok(inPage(text)); } catch (e) { no(e); } }, late = setTimeout(instead, 20000);
    try {
      const url = URL.createObjectURL(new Blob([text], {type: 'text/javascript'}));
      w = new Worker(url);
      w.waiting = new Map();
      w.onmessage = () => { clearTimeout(late); URL.revokeObjectURL(url); w.onmessage = e => give(w, e.data); w.onerror = e => { e.preventDefault(); drop(w, fail('load', e.message || 'The reader broke off')); }; ok(w); };
      w.onerror = e => { e.preventDefault(); instead(); };
    } catch (e) { instead(); }
  });

  function prepare() {
    rest();
    if (team) return team.ready;
    const mine = team = {all: [], got: 0}, old = simd() ? 'wasm' : 'wasm-old', load = ['engine', old, 'det', 'rec'].map(get);
    let files = Promise.all(load);
    for (const f of load) f.then(() => { mine.got++; if (mine.news) mine.news(); }, () => {});
    const hire = async helper => {
      const [js, wasm, det, rec] = await files, w = await start(Uint8Array.from(atob(js), c => c.charCodeAt(0)));
      if (team !== mine) { w.terminate(); throw fail('stopped', 'Stopped'); }
      if (helper && w.inPage) throw fail('load', 'No second worker');
      mine.all.push(w);
      await ask(w, {task: 'load', simd: old == 'wasm', wasm, rec, det: helper ? null : det});
      return w;
    };
    mine.first = hire(false);
    // A second reader, when the device has the cores and the memory for it
    mine.second = navigator.hardwareConcurrency > 3 && !(navigator.deviceMemory < 3) ? hire(true) : Promise.reject(fail('load', 'No second worker'));
    mine.ready = mine.first.then(() => {});
    mine.ready.catch(() => { if (team === mine) quit(); });
    mine.second.catch(() => {}).then(() => mine.ready).catch(() => {}).then(() => files = null);
    return mine.ready;
  }
  function quit() { const t = team; team = null; if (t) t.all.forEach(w => drop(w, fail('stopped', 'Stopped'))); }

  // Any picture source -> pixels, not too many, upright (the browser applies the camera's orientation), white behind transparent parts
  async function pixels(source) {
    let im = source, url;
    try {
      if (source instanceof Blob) { im = new Image(); im.src = url = URL.createObjectURL(source); }
      if (im.decode) await im.decode();
      let w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, c;
      const k = Math.min(1, LONGEST / Math.max(w, h)), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
      do {   // half by half keeps thin strokes
        w = Math.max(W, Math.ceil(w / 2)); h = Math.max(H, Math.ceil(h / 2));
        c = Object.assign(document.createElement('canvas'), {width: w, height: h});
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0, w, h);
        if (im !== source && im.getContext) im.width = 0;
        im = c;
      } while (w > W || h > H);
      const data = new Uint8Array(c.getContext('2d').getImageData(0, 0, W, H).data.buffer);
      c.width = 0;
      return {data, w: W, h: H};
    } catch (e) { throw fail('image', 'Cannot open this picture'); } finally { if (url) URL.revokeObjectURL(url); }
  }

  async function work(im, tell) {
    prepare();
    const {first, second} = team, news = team.news = () => tell(.04 * team.got, 'load');
    news();
    const chief = await first;
    tell(.2, 'find');
    const {turned, list} = await ask(chief, {task: 'look', im}), lines = [], missing = () => list.map((_, i) => i).filter(i => !lines[i]);
    let todo = missing();
    tell(.4, 'read');
    const reader = async w => {
      while (todo.length) {
        const i = todo.shift(); lines[i] = await ask(w, {task: 'line', box: list[i]});
        tell(1 - missing().length / list.length * .6, 'read');
      }
    };
    const help = second.then(async w => { if (todo.length) { await ask(w, {task: 'show', im, turned}); await reader(w); } }).catch(() => {});
    await reader(chief);
    // The other one may still have a line. If that takes too long, read it here.
    if (missing().length) { await Promise.race([help, new Promise(r => setTimeout(r, 20000))]); todo = missing(); await reader(chief); }
    return {turned, lines: await ask(chief, {task: 'page', lines})};
  }

  async function read(source, onProgress = () => {}) {
    if (job) throw fail('busy', 'Already reading a picture');
    clearTimeout(idle);
    const mine = job = {}, t = performance.now(), stopped = new Promise((ok, no) => mine.no = no);
    const tell = (part, name) => job === mine && onProgress(part, name);
    tell(0, 'load');
    const all = pixels(source).then(im => { if (job !== mine) throw fail('stopped', 'Stopped'); return work(im, tell); });
    all.catch(() => {});
    try {
      const r = await Promise.race([all, stopped]);
      return {lines: r.lines, turned: r.turned, ms: Math.round(performance.now() - t)};
    } catch (e) { if (job === mine && e.code == 'load') quit(); throw e; } finally { if (job === mine) { job = null; rest(); } }
  }

  // Not in use: keep the engine for the next page for a while, then give the memory back
  const rest = () => { clearTimeout(idle); idle = setTimeout(() => job || quit(), 90000); };
  // Breaks off a read at once
  function stop() {
    if (!job) return rest();
    const {no} = job; job = null; quit(); no(fail('stopped', 'Stopped'));
  }
  return {prepare, read, stop};
})();
