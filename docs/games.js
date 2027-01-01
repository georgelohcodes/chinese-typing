// Three small games. Word rain: type the falling words. Sentence stack: type falling pieces of a sentence, out of order, until it is whole.
// Pick the word: words with the same pinyin letters, one fits.
// Needs engine.js, passages.js, hsk.js, meanings.js and vendor/pinyin-pro.js. The look is in games.css.
window.Games = (() => {
  const { HAN, plain, spellings } = Engine;
  const list = [
    { name: 'rain', zh: '词雨', title: 'Word rain', about: 'Type each word before it lands. Three lives, three waves. A gold word is a bonus: it falls fast, but costs no life.', keyboard: true },
    { name: 'stack', zh: '造句', title: 'Sentence stack', about: 'Pieces of a text fall out of order. Type each one and it drops into its place. A miss adds a layer of stone. Four layers end the game.', keyboard: true },
    { name: 'pick', zh: '选字', title: 'Pick the word', about: 'All have the same pinyin letters. Pick the one that fits.', keyboard: false }
  ];
  const LIVES = 3, GOAL = 30, ROUND = 20, SECONDS = 60;
  const WAVE = 10, SUN = 10000, WARN = 2000;        // words before a rest, how long the sun shines, how early a word warns that it will land
  // One of three to pick in each rest. Each changes how the next waves play. None of them types a word for the student.
  const HELPERS = [
    { id: 'umbrella', zh: '伞', name: 'Umbrella', does: 'One landing costs no life' },
    { id: 'wind', zh: '风', name: 'Wind', does: 'Each right word lifts the others' },
    { id: 'thunder', zh: '雷', name: 'Thunder', does: 'Every 5 in a row clears the sky' },
    { id: 'lantern', zh: '灯', name: 'Lantern', does: 'Pinyin from the start' },
    { id: 'heart', zh: '心', name: 'Heart', does: 'One life back' }
  ];
  const LAYERS = 4, PART = 22;           // Sentence stack: layers of stone that end it, characters in one line of play
  const lifes = n => n + (n == 1 ? ' life left' : ' lives left');

  const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
  const shuffle = list => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const any = list => list[Math.floor(Math.random() * list.length)];
  const meaning = w => w.en || window.MEANINGS?.[w.k] || '';
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const move = (e, frames, ms) => { if (!still()) e.animate?.({ transform: frames }, ms); };
  // The longer the row, the louder it looks
  const combo = (n, cls = '') => el('em', cls + (n > 9 ? ' g-ten' : n > 4 ? ' g-five' : ''), n + ' in a row');
  const bump = e => move(e, ['none', 'scale(1.3)', 'none'], 240);

  // ---------- words of the built-in passages
  function tokens(P) {
    const s = [...P.s], out = [];
    for (let i = 0, j; i < s.length; i = j) {
      for (j = i + 1; j < s.length && P.w[j] === P.w[i]; j++);
      if (HAN.test(s[i])) out.push({ k: s.slice(i, j).join(''), p: P.p.slice(i, j), at: i, end: j, P });
    }
    return out;
  }
  function words({ level }) {
    const out = new Map();
    for (const P of PASSAGES) if (P.level == level) for (const w of tokens(P)) {
      if (!out.has(w.k)) out.set(w.k, { z: w.k, k: w.k, p: w.p, en: meaning(w), level: P.level });
    }
    return [...out.values()];
  }
  // Word rain by level: only words of that level in the official list, new ones each round.
  function levelWords({ level }, n = 90) {
    return shuffle(HSK[level].split(' ')).slice(0, n).map(z => ({ z, k: z, p: Lesson.read(z), en: MEANINGS[z] || '', level })).filter(w => w.p);
  }
  // One of each, and only what can be typed
  const usable = list => [...new Map((list || []).filter(w => w && HAN.test(w.z) && Array.isArray(w.p)).map(w => [w.z, { ...w, k: w.k || w.z }])).values()];

  // ---------- what both games share: the frame, the score line, the cover, one clock, a clean end
  function stage(name, { root, play, onEnd }, { tick, layout, flow, typing }) {
    const off = new AbortController(), jobs = [], seen = new Map();
    const s = { right: 0, wrong: 0, row: 0, run: 0, ms: 0, clock: 0, goal: 0, paused: false, over: false, keys: false, tall: 0, wide: 0, plug: !typing || !matchMedia('(pointer: coarse)').matches };
    let last = performance.now(), timer = 0;
    const top = el('div', 'g-top'), cover = el('button', 'g-cover', 'Tap to go on'), mid = el('div', 'g-mid'), say = el('div', 'g-say');
    const box = el('div', 'g-box g-' + name, top, mid, cover, say);
    box.setAttribute('role', 'group'); box.setAttribute('aria-label', list.find(g => g.name == name).title); say.setAttribute('role', 'status');
    cover.type = 'button'; cover.hidden = true;
    root.append(box);

    const on = (target, type, fn) => target && target.addEventListener(type, fn, { signal: off.signal });
    const sound = (n, step = 0) => { try { play && play(n, step); } catch {} };
    // The game's own clock: it stops in a pause. The browser moves the words and bars by itself, so 20 looks a second are enough.
    const now = () => s.clock + (s.paused ? 0 : Math.min(500, performance.now() - last));
    const later = (ms, fn) => jobs.push({ at: now() + ms, fn });
    function catchUp() { s.clock = now(); last = performance.now(); }
    function beat() {
      catchUp();
      if (s.paused) return;
      for (const j of jobs.filter(j => j.at <= s.clock)) { jobs.splice(jobs.indexOf(j), 1); j.fn(); if (off.signal.aborted) return; }
      if (!s.over) tick();
    }
    // words: more than one when they were typed as one piece
    function note(w, ok, words = [w]) {
      if (ok) s.right += words.length; else s.wrong++;
      s.row = ok ? s.row + 1 : 0; s.run = Math.max(s.run, s.row);
      for (const x of words) seen.set(x.z, { z: x.z, p: x.p, ok: ok && seen.get(x.z)?.ok !== false });
      sound(ok ? 'right' : 'wrong', ok ? s.row - 1 : 0);       // each word in a row sounds higher
    }
    function stop() { if (off.signal.aborted) return; s.over = true; off.abort(); clearInterval(timer); jobs.length = 0; box.remove(); }
    function end(wait) {
      if (s.over) return;
      s.over = true; flow(false); sound('end');
      later(wait, finish);
      // Nobody has to wait for the last picture: a tap or Enter goes on. Not at once, so that the last answer is not taken for it.
      const from = now(), skip = () => { if (now() - from > 600) finish(); };
      on(box, 'click', skip); on(document, 'keydown', e => { if (e.key == 'Enter' && !e.isComposing && !e.repeat) { e.preventDefault(); skip(); } });
    }
    function finish() { stop(); onEnd && onEnd({ name, right: s.right, wrong: s.wrong, run: s.run, results: [...seen.values()], ms: Math.round(s.ms), goal: s.goal }); }
    // The page's Stop button: a round with at least one word played still counts. false: nothing was played.
    function quit() { if (off.signal.aborted || !(s.right + s.wrong)) return false; finish(); return true; }
    function pause() { if (s.over || s.paused) return; flow(false); catchUp(); s.paused = true; cover.hidden = false; }
    function go() { if (!s.paused) return; catchUp(); s.paused = false; cover.hidden = true; flow(true); }

    // Fill the part of the page the student can see. On an iPhone only visualViewport knows how much the keyboard covers.
    function fit() {
      const v = window.visualViewport || { width: innerWidth, height: innerHeight, offsetTop: 0, offsetLeft: 0, scale: 1 };
      if (v.scale > 1.05) return;                              // zoomed in by the student
      if (v.width != s.wide) { s.wide = v.width; s.tall = v.height + (s.keys ? 200 : 0); } else s.tall = Math.max(s.tall, v.height);
      s.keys = v.height < s.tall - 80;                         // a phone keyboard is open
      const full = v.width <= 900 || v.height < 560;
      // Until the keyboard is open the field waits in the upper half: then the phone does not push the page up to show it
      const high = s.plug || s.keys ? v.height : Math.max(Math.min(v.height, 230), v.height * .46);
      box.classList.toggle('g-full', full);
      box.classList.toggle('g-flat', !!typing && full && high < 270 && v.width > 520);
      box.style.cssText = full ? `top:${v.offsetTop}px;left:${v.offsetLeft}px;width:${v.width}px;height:${v.height}px;padding-bottom:${v.height - high}px`
        : `height:${Math.max(420, v.height - Math.max(0, root.getBoundingClientRect().top) - 34)}px`;
      layout();
    }
    on(window.visualViewport, 'resize', fit); on(window.visualViewport, 'scroll', fit); on(window, 'resize', fit);
    on(document, 'visibilitychange', () => { if (document.hidden) pause(); });
    // Tapping the game must not take the focus away from the typing field: that would close the phone's keyboard
    on(box, 'mousedown', e => { if (e.target.tagName != 'INPUT') e.preventDefault(); });
    function start() { fit(); if (!box.classList.contains('g-full')) box.scrollIntoView({ block: 'nearest' }); last = performance.now(); timer = setInterval(beat, 50); }
    return { s, box, top, mid, cover, say, on, now, later, sound, note, stop, quit, end, pause, go, fit, start };
  }

  // ---------- Word rain
  const readings = k => { try { return pinyinPro.pinyin(k, { type: 'array', toneType: 'none', multiple: true, v: true }); } catch { return []; } };
  // Every way to type a word in letters: lv or lu for 绿, dianr or dianer for 点儿, hai or huan for 还
  function spell({ z, k, p }) {
    const chars = [...z];
    let out = [''];
    p.forEach((y, i) => {
      const s = plain(y || '').replace(/[^a-z]/g, ''), c = chars[i] || '';
      let ways = s ? spellings(y) : /[a-z]/i.test(c) ? [c.toLowerCase(), ''] : [''];
      if (p.length == 1) ways.push(...readings(k).map(r => r.replace(/[^a-z]/g, '')));
      ways = ways.flatMap(x => /^[ln]v/.test(x) ? [x, x.replace('v', 'u')] : [x]);
      out = out.flatMap(a => ways.map(b => a + b));
    });
    return [...new Set(out)].filter(x => x);
  }
  const ways = w => w.ways || (w.ways = spell(w));
  const begins = (a, b) => ways(a).some(x => ways(b).some(y => x.startsWith(y) || y.startsWith(x)));
  const LINE = 20;                         // the letters under a word, in pixels

  // How far something has fallen, 0 to 1. The browser moves it from where it is to the ground, without any script work in between. ms 0: it stands still.
  const at = (g, d) => d.ms ? Math.min(1, d.from + (g.now() - d.since) / d.ms) : d.from;
  function glide(g, d, spot, calm, ms) {
    const bar = a => `scaleX(${1 - a})`, e = calm ? d.bar : d.node, way = calm ? bar : spot, old = d.run;
    d.from = at(g, d); d.since = g.now(); d.ms = ms;
    d.node.style.transform = spot(d.from); e.style.transform = way(d.from);
    d.run = ms ? e.animate({ transform: [way(d.from), way(1)] }, { duration: Math.max(1, (1 - d.from) * ms), fill: 'forwards' }) : null;
    if (old) old.cancel();
  }

  // ---------- typing what falls, for Word rain and Sentence stack: the field, the tip, the yellow marker
  // drops(): what falls now, each with w (the word), typed (the line under it) and help. clear(d): it was typed.
  // halt(ms): all stands still for so long, 0: goes on. other(): the field is used for something else now. inside: a part that may take the focus.
  function desk(g, opt, { drops, clear, halt, other, inside, label }) {
    const { s, on, later } = g, t = { letters: !!opt.letters, typing: '', composing: false, waiting: false, mark, put, read, ready, hint };
    const field = t.field = el('input', 'g-field'), swap = el('button', '', 'type pinyin letters'), tip = t.tip = el('p', 'g-tip', 'These are letters, not characters. Turn on your Chinese keyboard, or ', swap);
    let raw = '', kept = '', asked = false, told = false, turn = 0;
    tip.hidden = true; swap.type = 'button';
    Object.assign(field, { type: 'text', autocomplete: 'off', spellcheck: false, enterKeyHint: 'go' });
    for (const [k, v] of [['autocorrect', 'off'], ['autocapitalize', 'off'], ['aria-label', label]]) field.setAttribute(k, v);
    g.mid.after(el('div', 'g-type', tip, field));
    function hint() { field.placeholder = t.letters ? 'Pinyin, like nihao' : 'Type the words here'; }

    // The yellow marker: the word being typed, else the lowest one. Under a word: the letters that match so far.
    function mark() {
      const way = d => t.letters && t.typing && ways(d.w).find(w => w.startsWith(t.typing)), all = drops(), begun = all.filter(d => d.got).sort((a, b) => b.last - a.last)[0], now = all.find(way) || begun || all.find(d => !d.gold) || all[0];
      for (const d of all) {
        const w = way(d);
        d.node.classList.toggle('g-now', d == now);
        [...d.node.firstChild.children].forEach((e, i) => e.classList.toggle('g-got', i < (d.got || 0)));
        d.typed.textContent = d.help ? d.w.p.join('') : w ? t.typing : ''; d.typed.style.setProperty('--p', w ? t.typing.length / w.length : 0);
      }
      return now;
    }

    // ----- typing
    function put(v, old = field.value) { if (field.value != v) { raw = old; kept = v; field.value = v; } }
    const shake = () => move(field, ['none', 'translateX(-5px)', 'translateX(5px)', 'translateX(-3px)', 'none'], 280);
    function read(quiet) {
      if (s.over) return;
      if (other && other()) return;
      if (t.letters) readLetters(quiet); else readHan(quiet);
      if (!s.over) mark();
    }

    function readHan(quiet) {
      const v = field.value.replace(/[^\p{L}\p{N}]/gu, '').toUpperCase();
      const bare = /^[A-Z]{2,}$/.test(v);
      if (bare && !told) { told = true; halt(8000); }                // the words wait while the student reads the tip
      else if (!bare && !tip.hidden) halt(0);
      tip.hidden = !bare;
      if (!v || /^[A-Z]+$/.test(v) && !drops().some(d => d.w.z.toUpperCase().startsWith(v))) return;
      let hit = false;
      for (let i = 0; i < v.length;) { const n = step(v.slice(i)); if (s.over) return put(''); if (n) hit = true; i += n || 1; }
      if (!hit && !quiet) shake();
      put('');
    }
    // One step through the typed text: a whole word, the rest of a begun one, or only its next characters. Those stay lit on the word while it falls,
    // so that a word can be typed one character at a time, with others in between. Returns how many characters were used.
    function step(v) {
      const z = d => d.w.z.toUpperCase(), rest = d => z(d).slice(d.got || 0), all = drops(), long = (list, f) => list.sort((a, b) => f(b).length - f(a).length || (b.last || 0) - (a.last || 0))[0];
      // A character that began two words was for the one that goes on: the other gives it back
      const settle = d => { for (const o of all) if (o != d && o.got && o.last == d.last) { o.got = o.had; o.last = 0; } };
      const whole = long(all.filter(d => v.startsWith(z(d))), z), end = whole || long(all.filter(d => d.got && v.startsWith(rest(d))), rest);
      if (end) { const n = whole ? z(end).length : rest(end).length; if (end.got) settle(end); clear(end); return n; }
      const same = d => { const r = rest(d); let n = 0; while (n < r.length && r[n] == v[n]) n++; return n; }, most = Math.max(0, ...all.map(same)); if (!most) return 0;
      const on = all.filter(d => same(d) == most), begun = on.filter(d => d.got).sort((a, b) => b.last - a.last)[0]; turn++;
      if (begun) settle(begun);
      for (const d of begun ? [begun] : on) { d.had = d.got || 0; d.got = d.had + most; d.last = turn; }
      return most;
    }
    // Letters are read at once, also while the keyboard still composes them (Android). A wrong letter is dropped.
    function readLetters(quiet) {
      let v = field.value;
      // Some keyboards bring the old letters back, alone or behind the ones we kept
      let old = v;
      const at = raw && [kept + raw, raw].find(o => v.length > o.length && v.startsWith(o));
      if (at) { if (at != raw) old = v.slice(kept.length); v = kept + v.slice(at.length); }
      else if (v != kept) raw = '';      // the same as we left it: nothing typed yet, so the old letters may still come back
      const typed = plain(v.toLowerCase().replace(/u:/g, 'ü')).replace(/[^a-z]/g, '');
      let bad = false; t.typing = '';
      for (const c of typed) {
        const v = t.typing + c, d = drops().find(d => ways(d.w).includes(v));
        if (d) { t.typing = ''; clear(d); if (s.over) break; }
        else if (drops().some(d => ways(d.w).some(w => w.startsWith(v)))) t.typing = v; else bad = true;
      }
      if (bad && !quiet) shake();
      if (t.typing != field.value.toLowerCase()) put(t.typing, old);
    }
    // A phone opens its keyboard only from a tap. No keyboard after a moment: ask for a tap, once. Then it has real keys.
    function ready() {
      g.go(); field.focus({ preventScroll: true });
      t.waiting = false; if (!s.plug) later(900, check);
    }
    function check() { if (s.over || s.plug || s.keys) return; if (asked) { s.plug = true; g.fit(); } else { asked = t.waiting = true; g.pause(); } }
    const back = () => { if (s.paused) g.go(); };
    on(field, 'compositionstart', () => { t.composing = true; back(); });
    on(field, 'compositionend', () => { t.composing = false; setTimeout(() => { if (!t.composing) read(); }, 0); });     // Safari is not finished with the field yet
    on(field, 'input', e => { back(); if (t.letters || !t.composing && !e.isComposing) read(); });
    on(field, 'click', back); on(field, 'blur', e => { if (!inside || !inside.contains(e.relatedTarget)) g.pause(); }); on(g.cover, 'click', ready);
    on(swap, 'click', () => { t.letters = true; opt.onLetters && opt.onLetters(); halt(0); tip.hidden = true; hint(); field.focus({ preventScroll: true }); read(); });
    return t;
  }

  function rain(opt) {
    const all = usable(opt.words), calm = still();
    let queue = shuffle(all), drops = [], gone = [], step = 0, due = 300, hold = 0, pace = 4000, since = 0, W = 0, H = 0, big = 1, side = 0;
    let away = 0, wave = 1, spared = 0, sun = 0, sunny = -1, resting = 0, rescued = false, goldAt = 4 + Math.floor(Math.random() * 4);
    const has = new Set(), left = () => LIVES - s.wrong + spared;
    const g = stage('rain', opt, { tick, layout, flow, typing: true }), { s, mid, on, later } = g;
    const lives = el('span', 'g-lives', ...[...Array(LIVES)].map(() => el('i'))), count = el('span', 'g-count'), row = el('span', 'g-row'), last = el('span', 'g-last');
    lives.setAttribute('role', 'img'); g.top.append(lives, count, row, last); last.lang = 'zh-Hans';
    const rest = el('div', 'g-rest'), kit = el('p', 'g-kit'), sky = el('div', 'g-sky'), fell = el('p', 'g-fell');
    fell.hidden = rest.hidden = true; s.goal = GOAL; sky.lang = 'zh-Hans';
    sky.append(kit); mid.prepend(sky, fell, rest);
    const t = desk(g, opt, { drops: () => drops, clear, inside: rest, label: 'Type the falling words',
      halt(ms) { if (ms) { hold = s.clock + ms; flow(false); } else if (hold) { hold = 0; flow(true); } },
      other() { if (!resting) return false; const n = /[1-3]/.exec(field.value.normalize('NFKC')); put(''); if (n && rest.pick[n[0] - 1]) choose(rest.pick[n[0] - 1]); return true; } });
    const { field, tip, mark, put } = t;
    // kit lies in the sky, before the words: they fall in front of it

    // The pace follows the student: more and faster while words are cleared, slower after a miss
    // Each wave falls 6 % faster: that pays for the helpers. Tried with made-up students, 18 rounds each, without and with waves and helpers:
    // 4 seconds a word clears 18 and 18 rounds, 5.5 seconds 10 and 13, 7 seconds 1 and 8, 8.5 seconds 0 and 3.
    const fall = () => Math.max(6.5, 14 - step * .28) * (sun ? 1500 : 1000) * (1 - .06 * (wave - 1));
    const many = () => Math.min(H < 170 ? 3 : 4, 1 + Math.floor(step / 5));
    const gap = () => Math.min(fall() / many(), pace < 2500 ? pace : 1e9);         // for quick students the words come as fast as they type
    const clash = (a, b) => t.letters ? begins(a, b) : a.z == b.z;

    // Sizes are worked out here and when a word is added, never while the words move
    function shape(d) {
      const n = d.n, c = Math.min((W > 700 ? Math.max(46, Math.min(84, H / 9)) : H < 230 ? 38 : 46) * big, H * .4, (W - 16 - 2 * side) / n);
      d.high = c + LINE; d.wide = n * c + 1; d.node.style.setProperty('--g', c + 'px');
    }
    const x = d => side + d.left * (W - 2 * side - d.wide);
    function layout() {
      W = mid.clientWidth; H = mid.clientHeight; big = +getComputedStyle(g.box).getPropertyValue('--k') || 1;
      side = parseFloat(getComputedStyle(kit).right) || 0; if (side <= 8) side = 0;             // a phone's camera may cover the edge
      for (const d of drops) { const a = at(g, d); shape(d); d.from = a; d.since = g.now(); }
      flow(true);
      if (t.waiting && s.keys) { t.waiting = false; if (document.activeElement == field) g.go(); }       // the keyboard was only slow
    }
    function place(d, go) {
      glide(g, d, a => `translate3d(${x(d)}px,${calm ? d.slot * d.high : a * (H - d.high)}px,0)`, calm, go ? fall() * (d.gold ? .6 : 1) : 0);
    }
    function flow(go) { for (const d of drops) place(d, go && !s.paused && !s.over && !hold); }
    function add(gold = '') {
      if (!queue.length) queue = shuffle(all);
      const i = queue.findIndex(w => (!t.letters || ways(w).length) && drops.every(d => !clash(w, d.w)));
      if (i < 0) return false;
      const w = queue[i], face = el('span', 'g-face', ...[...w.z].map(c => el('b', '', c))), typed = el('i'), bar = el('u'), node = el('div', 'g-word', face, typed);
      const d = { w, node, typed, bar, n: [...w.z].length, from: 0, since: 0, ms: 0, left: 0, slot: 0, run: null };
      if (calm) node.append(bar);
      if (gold) { d.gold = gold; node.classList.add('g-gold'); node.append(el('span', 'g-tag', gold == 'life' ? '+1 life' : 'Sun')); }
      shape(d);
      // A place where it touches no other word. All fall at the same speed, so they never meet later. A gold one is faster: it needs a free way down.
      let near = drops;
      if (calm) {
        const free = [...Array(Math.max(1, Math.floor(H / d.high))).keys()].filter(r => !drops.some(o => o.slot == r));
        if (!free.length) return false;
        d.slot = any(free); near = [];
      } else near = [...drops, ...gone].filter(o => gold || at(g, o) * (H - o.high) < d.high + 6);
      const room = Math.max(1, W - 2 * side - d.wide), spot = [...Array(30)].map(() => Math.random() * room)
        .find(p => near.every(o => { const l = x(o) - side; return p > l + o.wide + 6 || p + d.wide < l - 6; }));
      if (spot == null) { queue.push(...queue.splice(i, 1)); return false; }
      queue.splice(i, 1); d.left = spot / room; if (!drops.length) since = s.clock; drops.push(d);
      sky.append(node); place(d, true); mark(); g.say.textContent = (gold ? 'Bonus: ' : '') + w.z;
      return true;
    }
    function tick() {
      if (resting) return;
      s.ms = s.clock - away;
      if (s.right >= wave * WAVE && s.right < GOAL) return breathe();
      if (sun) { const n = Math.ceil((sun - s.clock) / 1000); if (n < 1) { sun = 0; flow(true); mark(); } if (n != sunny) { sunny = n; tools(); } }
      if (hold) { if (s.clock < hold) return; hold = 0; flow(true); }
      for (const d of drops) if (!d.help && at(g, d) > (sun || has.has('lantern') ? -1 : d.w.level == 1 ? .4 : d.w.level ? .6 : 1)) { d.help = true; mark(); }       // the pinyin comes to help on the way down, for beginners sooner
      for (const d of drops) if (!d.gold) d.node.classList.toggle('g-low', d.ms > 0 && (1 - at(g, d)) * d.ms < WARN);
      const down = drops.find(d => at(g, d) >= 1);
      if (down) return land(down);
      if (drops.some(d => Math.abs((d.run?.currentTime || 0) - (s.clock - d.since)) > 150)) flow(true);        // the browser was held up
      if (s.clock >= due && drops.length < many()) { const gold = !rescued && left() == 1 ? 'life' : wave < 3 && s.right >= goldAt ? 'sun' : ''; if (gold && add(gold)) { if (gold == 'life') rescued = true; else goldAt += WAVE; due = s.clock + gap(); } else due = s.clock + (add() ? gap() : 250); }
    }
    // Take a word off the page, with what the student sees for it
    function leave(d, cls, ms) { place(d, false); drops = drops.filter(o => o != d); gone.push(d); d.node.className = 'g-word ' + cls; later(ms, () => { gone = gone.filter(o => o != d); d.node.remove(); }); }
    function clear(d) {
      leave(d, 'g-hit', 650);
      if (d.from < .8) step++;
      if (d.gold == 'sun') { sun = s.clock + SUN; g.sound('sun'); } else if (d.gold == 'life') { spared++; g.sound('sun'); }
      // The wind lifts all by the same amount, so that they still do not touch
      if (has.has('wind') && drops.length) { const up = Math.min(.15, Math.max(0, Math.min(...drops.map(d => at(g, d))))); for (const o of drops) { o.from = at(g, o) - up; o.since = g.now(); } }
      flow(true);
      pace += (Math.min(8000, s.clock - since) - pace) * .3; since = s.clock;
      g.note(d.w, true);
      d.typed.textContent = d.w.p.join('');
      if (s.row > 2) {
        const e = combo(s.row, d.from * (H - d.high) < 30 ? 'g-under' : ''), mid = x(d) + d.wide / 2;
        d.node.append(e); const half = e.offsetWidth / 2 + 4;
        e.style.left = Math.max(side + half, Math.min(W - side - half, mid)) - mid + d.wide / 2 + 'px';       // at the edge it moves in, so that it can be read
      }
      if (has.has('thunder') && s.row % 5 == 0 && s.right < GOAL) { clouds(); g.sound('thunder'); move(sky, ['none', 'translateY(4px)', 'none'], 180); }
      last.replaceChildren(el('b', '', d.w.z), ` ${d.w.p.join('')} ${meaning(d.w)}`);
      paint(); bump(count);
      if (s.right >= GOAL) { mid.append(el('div', 'g-won', '雨过天晴')); g.end(1300); }
      else if (!drops.length) due = Math.min(due, s.clock + 250);
    }
    // Words go back up into the clouds. They count neither as right nor as missed, and come again later.
    function clouds() { for (const d of [...drops]) { leave(d, 'g-lost g-away', 350); queue.push(d.w); } t.typing = ''; }
    // After each wave: no words, no clock, and one of three helpers to pick
    function breathe() {
      wave++; clouds(); fell.hidden = tip.hidden = true; resting = s.clock; hold = Infinity;
      const can = shuffle(HELPERS.filter(h => !has.has(h.id) && (h.id != 'heart' || left() < LIVES))), three = can.slice(0, 3);
      rest.replaceChildren(el('p', '', el('b', '', `Wave ${wave - 1} done.`), ' Take a breath, then pick a helper.'), ...three.map((h, i) => {
        const b = el('button', '', el('b', '', h.zh), el('span', '', el('strong', '', `${i + 1} ${h.name}`), el('span', '', h.does))); b.type = 'button'; b.firstChild.lang = sky.lang;
        b.onclick = () => choose(h); return b;
      }));
      rest.pick = three; rest.hidden = false; field.placeholder = 'Tap one, or type 1, 2 or 3'; if (!t.composing) put('');       // a word still open in the keyboard is left alone: changing it now would confuse the keyboard
      g.sound('row');
      g.say.textContent = `Wave ${wave - 1} done. Type 1, 2 or 3. ` + three.map((h, i) => `${i + 1}: ${h.name}. ${h.does}.`).join(' ');
    }
    function choose(h) {
      if (!resting || s.paused) return;
      if (h.id == 'heart') spared++; else has.add(h.id);
      const gap = s.clock - resting; away += gap; if (sun) sun += gap;
      resting = 0; rest.hidden = true; hold = 0; since = s.clock; due = s.clock + 600; step += 2;       // each wave is harder than the last
      t.hint(); paint(); tools(); if (!t.composing) put(''); g.sound('right'); field.focus({ preventScroll: true });
    }
    function tools() {
      kit.replaceChildren(...(sun ? [el('span', sun - s.clock <= 3000 ? 'g-sun g-soon' : 'g-sun', `Sun ${Math.max(1, Math.ceil((sun - s.clock) / 1000))}`)] : []), ...HELPERS.filter(h => has.has(h.id)).map(h => { const e = el('span', '', h.zh); e.title = h.name; e.lang = sky.lang; return e; }));
      sky.classList.toggle('g-sunny', !!sun);
    }
    function land(d) {
      if (d.gold) { leave(d, 'g-lost g-away', 350); queue.push(d.w); return mark(); }        // a bonus missed costs nothing
      const free = !!sun || has.delete('umbrella'); if (free) spared++;                    // still a missed word, but not a lost life
      leave(d, 'g-lost', 2400);
      step = Math.max(0, Math.floor(step / 2) - 1); hold = s.clock + 1400; due = Math.max(due, hold + 500); flow(false);
      queue = queue.filter(w => w != d.w); queue.splice(Math.min(4, queue.length), 0, d.w);       // it comes back soon
      g.note(d.w, false); paint(); tools(); move(sky, ['none', 'translateY(5px)', 'translateY(-2px)', 'none'], 220);
      fell.replaceChildren(el('b', '', d.w.z), ' ' + d.w.p.join('') + ' ', el('span', '', meaning(d.w) + (free ? '. No life lost' : '')));
      fell.firstChild.lang = sky.lang; fell.hidden = false;
      const wide = fell.offsetWidth;                                                 // just above the word that landed
      fell.style.bottom = d.high + 4 + 'px'; fell.style.left = Math.max(side || 8, Math.min(W - wide - (side || 8), x(d) + (d.wide - wide) / 2)) + 'px';
      const mine = fell.mine = {}; later(3000, () => { if (fell.mine == mine) fell.hidden = true; });
      g.say.textContent = `${d.w.z} ${d.w.p.join('')} ${meaning(d.w)}. ${lifes(left())}`;
      if (left() < 1) return g.end(2000);
      if (t.letters || !t.composing) t.read(true); else mark();
    }
    function paint() {
      [...lives.children].forEach((e, i) => { e.className = i < left() ? '' : 'g-gone'; });
      lives.setAttribute('aria-label', lifes(left()));
      count.replaceChildren(el('b', '', s.right), '/' + GOAL); row.replaceChildren(el('b', '', s.row), ' in a row');
    }
    t.hint(); paint(); g.start(); t.ready();
    if (document.activeElement != field) g.pause();
    if (!all.length) g.end(0);
    return { stop: g.stop, quit: g.quit };
  }

  // ---------- Sentence stack
  // A text as lines of play. A line: blocks in reading order, { piece, pre, post }. A piece: one or two words that are typed together.
  // pre and post are the punctuation beside it. It is there from the start: nobody has to type it.
  function lines(P) {
    const s = [...P.s], k = [...(P.k || P.s)], atoms = [], out = [], size = l => l.reduce((n, a) => n + a.n, 0);
    const words = new Map(tokens(P).map(w => [w.at, { z: w.k, k: k.slice(w.at, w.end).join(''), p: w.p, n: w.end - w.at }]));
    for (let i = 0; i < s.length;) { const w = words.get(i); if (w && ways(w).length) { atoms.push({ w, n: w.n }); i += w.n; } else { if (s[i].trim() || s[i] == '\n') atoms.push({ c: s[i], n: 1 }); i++; } }
    // Sentences; a very short one goes with the next. Then a long one is cut, at a comma where there is one.
    const whole = []; let now = [];
    atoms.forEach((a, i) => {
      now.push(a);
      if (/[。！？!?…\n]/.test(a.c || '') && !/[”’」』。！？!?…]/.test(atoms[i + 1]?.c || '') || /[”’」』]/.test(a.c || '') && /[。！？!?…]/.test(atoms[i - 1]?.c || '')) if (size(now) >= 8) { whole.push(now); now = []; }
    });
    if (now.length) { if (size(now) < 8 && whole.length) whole.at(-1).push(...now); else whole.push(now); }
    for (const l of whole) {
      const part = size(l) / Math.ceil(size(l) / PART); let n = [];
      l.forEach((a, i) => {
        if (a.w && size(n) + a.n > PART + 4) { out.push(n); n = []; }
        n.push(a);
        if (/[，；：、,;:]/.test(a.c || '') && !/[“‘「『]/.test(l[i + 1]?.c || '') && size(n) >= part * .7 && size(l.slice(i + 1)) >= 5) { out.push(n); n = []; }
      });
      if (n.length) out.push(n);
    }
    return out.map(l => {
      const blocks = []; let pre = '', open = false;
      for (const a of l) {
        const b = blocks.at(-1);
        if (a.c) { if (a.c == '\n') continue; if (/[“‘「『（(《]/.test(a.c) || !b) pre += a.c; else b.post += a.c; open = false; continue; }
        if (open && b.piece.words.length < 2 && b.piece.n + a.n < 6) { b.piece.words.push(a.w); b.piece.n += a.n; open = false; }
        else { blocks.push({ pre, post: '', piece: { words: [a.w], n: a.n } }); pre = ''; open = true; }
      }
      for (const { piece: p } of blocks) Object.assign(p, { z: p.words.map(w => w.z).join(''), k: p.words.map(w => w.k).join(''), p: p.words.flatMap(w => w.p) });
      return blocks;
    }).filter(l => l.length);
  }
  // The order in which the pieces of a line fall: the first one first, then never the next in the line when there is another.
  // Pieces fall in front of the lines above their place. That looks odd over words that are there already, so it is avoided where it can be.
  function order(blocks) {
    const left = blocks.slice(1), out = blocks.slice(0, 1);
    while (left.length) {
      const last = blocks.indexOf(out.at(-1)), over = b => out.filter(o => o.row < b.row && o.x < b.x + b.wide && b.x < o.x + o.wide).length;
      const cost = b => (blocks.indexOf(b) == last + 1 ? 10 : 0) + over(b), least = Math.min(...left.map(cost));
      out.push(...left.splice(left.indexOf(any(left.filter(b => cost(b) == least))), 1));
    }
    return out;
  }
  let played = null;                       // the last text, so that the next round has another one

  function stack(opt) {
    const texts = opt.texts || [], P = any(texts.filter(P => texts.length < 2 || P.s != played)), calm = still();
    const text = P ? lines(P) : []; played = P && P.s;
    let n = -1, line = [], queue = [], drops = [], stone = 0, missed = 0, clean = 0, step = 0, due = 400, hold = 0, pace = 4000, since = 0, moving = false, W = 0, H = 0, big = 1, c = 40, low = 10, floor = 0, side = 8;
    const g = stage('stack', opt, { tick, layout, flow, typing: true }), { s, mid, later } = g;
    const lives = el('span', 'g-lives', ...[...Array(LAYERS)].map(() => el('i'))), count = el('span', 'g-count'), row = el('span', 'g-row'), last = el('span', 'g-last');
    lives.setAttribute('role', 'img'); g.top.append(lives, count, row, last); last.lang = 'zh-Hans';
    const sky = el('div', 'g-sky'), kit = el('p', 'g-kit g-next'), base = el('div', 'g-base'), fell = el('p', 'g-fell');
    fell.hidden = true; sky.lang = 'zh-Hans'; sky.append(kit, base); mid.prepend(sky, fell);
    s.goal = text.flat().reduce((n, b) => n + b.piece.words.length, 0);
    const t = desk(g, opt, { drops: () => drops, clear, label: 'Type the falling pieces', halt(ms) { if (ms) { hold = s.clock + ms; flow(false); } else if (hold) { hold = 0; flow(true); } } });

    const fall = () => Math.max(8, 16 - step * .25) * 1000, many = () => Math.min(H < 170 ? 2 : 3, 1 + Math.floor(step / 4));
    const gap = () => Math.min(fall() / many(), pace < 2500 ? pace : 1e9);
    const top = b => floor - (line.rows - b.row) * (c + 6);

    // Where each block of the line stands. The squares get smaller until the line, the stone and a falling piece have room.
    function layout() {
      W = mid.clientWidth; H = mid.clientHeight; big = +getComputedStyle(g.box).getPropertyValue('--k') || 1;
      low = Math.max(8, Math.min(26, H * .045));
      side = parseFloat(getComputedStyle(kit).right) || 8;             // a phone's camera may cover the edge
      for (c = Math.round((W > 700 ? Math.max(46, Math.min(72, H / 8)) : 44) * big); ; c -= 2) {
        const cols = (W - 2 * side) / c; let x = 0, r = 0;
        for (const b of line) {
          b.wide = b.piece.n + (b.pre.length + b.post.length) * .5;
          if (x && x + b.wide > cols) { x = 0; r++; }
          b.x = x; b.row = r; x += b.wide;
        }
        line.rows = r + 1;
        if (c <= 24 || line.rows * (c + 6) + c + LINE + 3 * low <= H && line.every(b => b.wide <= cols)) break;
      }
      const wide = Math.max(0, ...line.map(b => b.x + b.wide)) * c;
      line.left = (W - wide) / 2; floor = H - 3 - stone * low;
      sky.style.setProperty('--g', c + 'px'); base.style.setProperty('--low', low + 'px'); base.classList.toggle('g-thin', low < 20);
      for (const b of line) b.slot.style.transform = `translate(${line.left + b.x * c}px,${top(b)}px)`;
      flow(true);
      if (t.waiting && s.keys) { t.waiting = false; if (document.activeElement == t.field) g.go(); }
    }
    const spot = d => a => `translate3d(${line.left + (d.b.x + d.b.pre.length * .5) * c}px,${calm ? 0 : a * Math.max(0, top(d.b))}px,0)`;
    function flow(go) { for (const d of drops) glide(g, d, spot(d), calm, go && !s.paused && !s.over && !hold ? fall() : 0); }

    // The next line: empty squares, and its pieces in a mixed order
    function next() {
      for (const b of line) b.slot.remove();
      line = text[++n]; missed = 0; moving = false;
      for (const b of line) { b.cells = [...b.piece.z].map(() => el('b')); b.slot = el('div', 'g-slot', ...[...b.pre].map(x => el('s', '', x)), ...b.cells, ...[...b.post].map(x => el('s', '', x))); sky.insertBefore(b.slot, base); }
      layout(); queue = order(line); since = s.clock; due = s.clock + 300; tools();
    }
    function add() {
      const clash = (a, b) => t.letters ? begins(a, b) : a.z.startsWith(b.z) || b.z.startsWith(a.z);
      // Two in the air never share a column, so they cannot touch
      const i = queue.findIndex(b => drops.every(d => !clash(b.piece, d.w) && (b.x + b.wide <= d.b.x || d.b.x + d.b.wide <= b.x)));
      if (i < 0) return false;
      const [b] = queue.splice(i, 1), typed = el('i'), bar = el('u'), node = el('div', 'g-word', el('span', 'g-face', ...[...b.piece.z].map(c => el('b', '', c))), typed);
      if (calm) node.append(bar);
      const d = { w: b.piece, b, node, typed, bar, from: 0, since: 0, ms: 0, run: null };
      if (!drops.length) since = s.clock;
      drops.push(d); sky.append(node); b.slot.classList.add('g-aim'); flow(true); mark(); tools(); g.say.textContent = b.piece.z;
      return true;
    }
    function tick() {
      s.ms = s.clock;
      if (moving) return;
      if (hold) { if (s.clock < hold) return; hold = 0; flow(true); }
      for (const d of drops) {
        if (!d.help && at(g, d) > (P.level == 1 ? .35 : .55)) { d.help = true; mark(); }
        d.node.classList.toggle('g-low', d.ms > 0 && (1 - at(g, d)) * d.ms < WARN);
      }
      const down = drops.find(d => at(g, d) >= 1); if (down) return land(down);
      if (drops.some(d => Math.abs((d.run?.currentTime || 0) - (s.clock - d.since)) > 150)) flow(true);
      if (s.clock >= due && drops.length < many()) due = s.clock + (add() ? gap() : 250);
    }
    function mark() { const now = t.mark(); for (const d of drops) d.b.slot.classList.toggle('g-here', d == now); }
    function off(d) { glide(g, d, spot(d), calm, 0); drops = drops.filter(o => o != d); d.b.slot.classList.remove('g-aim', 'g-here'); }

    // Typed: it drops the rest of the way at once and stands in its place
    function clear(d) {
      const b = d.b; off(d); if (d.from < .8) step++;
      const set = () => { d.node.remove(); [...b.piece.z].forEach((x, i) => { b.cells[i].textContent = x; }); b.slot.classList.add('g-set'); g.sound('thud'); };
      if (calm) set(); else { d.node.className = 'g-word g-drop'; d.node.animate({ transform: [spot(d)(d.from), spot(d)(1)] }, { duration: 130, easing: 'cubic-bezier(.6,0,1,.6)', fill: 'forwards' }); later(120, set); }
      pace += (Math.min(8000, s.clock - since) - pace) * .3; since = s.clock;
      g.note(d.w, true, d.w.words);
      last.replaceChildren(el('b', '', d.w.z), ` ${d.w.p.join('')} ${tell(d.w)}`);
      paint(); bump(count); mark();
      if (!drops.length && !queue.length) { moving = true; later(180, whole); }
      else if (!drops.length) due = Math.min(due, s.clock + 200);
    }
    // A whole line. Without a miss it takes a layer of stone away, and so does any line when only one layer is left before the end.
    function whole() {
      const close = stone == LAYERS - 1; clean = missed ? 0 : clean + 1;
      const off = stone && (close || !missed); if (off) { stone--; stones(); }
      const e = el('em', 'g-shout' + (clean > 2 ? ' g-ten' : clean > 1 ? ' g-five' : ''), (close ? 'Saved! ' : '') + (clean > 1 ? `${clean} clean lines in a row` : clean ? 'Clean line' : 'Line done') + (off ? ', one layer gone' : ''));
      for (const b of line) b.slot.classList.add('g-whole');
      sky.append(e); later(1000, () => e.remove()); g.sound('row', Math.max(0, clean - 1)); g.say.textContent = e.textContent; paint();
      if (n + 1 < text.length) return later(1000, next);
      g.sound('sun'); later(900, () => { mid.append(told()); g.end(60000); });
    }
    // The whole text to read once more, with its meaning
    function told() {
      const e = el('div', 'g-tale', el('b', '', P.title || ''), el('p', '', text.flat().map(b => b.pre + b.piece.z + b.post).join('')), ...(P.en ? [el('p', 'g-en', P.en)] : []), el('small', '', 'Tap or press Enter to go on'));
      e.firstChild.lang = e.children[1].lang = sky.lang; g.say.textContent = e.textContent; return e;
    }
    const tell = w => w.words.map(x => meaning(x).split(';')[0]).filter(x => x).join(' + ');
    function land(d) {
      stone++; missed++; off(d); d.node.className = 'g-word g-lost'; later(2000, () => d.node.remove());
      step = Math.max(0, Math.floor(step / 2) - 1); hold = s.clock + 1500; due = Math.max(due, hold + 300);
      queue.splice(Math.min(2, queue.length), 0, d.b);                                       // it comes back soon
      let n = 0; g.note(d.w, false, d.w.words.filter(w => (n += [...w.z].length) > (d.got || 0) && meaning(w))); stones(d.w.z); d.node.style.transform = spot(d)(1); paint(); tools(); move(sky, ['none', 'translateY(5px)', 'translateY(-2px)', 'none'], 220);
      fell.replaceChildren(el('b', '', d.w.z), ' ' + d.w.p.join('') + ' ', el('span', '', tell(d.w))); fell.firstChild.lang = sky.lang; fell.hidden = false;
      fell.style.bottom = Math.min(H - fell.offsetHeight - 4, H - top(d.b) + 8) + 'px'; fell.style.left = Math.max(side, Math.min(W - fell.offsetWidth - side, line.left + d.b.x * c)) + 'px';
      const mine = fell.mine = {}; later(3000, () => { if (fell.mine == mine) fell.hidden = true; });
      g.say.textContent = `${d.w.z} ${d.w.p.join('')} ${tell(d.w)}. ${room()}`;
      if (stone >= LAYERS) return g.end(2000);
      if (t.letters || !t.composing) t.read(true); else mark();
    }
    function stones(z) { if (z) base.prepend(el('div', '', z)); else base.firstChild?.remove(); sky.classList.add('g-shift'); layout(); later(300, () => sky.classList.remove('g-shift')); }
    const room = () => `Room for ${LAYERS - stone} more ${LAYERS - stone == 1 ? 'layer' : 'layers'} of stone`;
    function tools() { kit.replaceChildren(...(queue.length ? [el('small', '', 'Next'), ...queue.slice(0, 2).map(b => el('span', '', b.piece.z))] : [])); }
    function paint() {
      [...lives.children].forEach((e, i) => { e.className = i < LAYERS - stone ? '' : 'g-gone'; }); lives.setAttribute('aria-label', room());
      count.replaceChildren(el('b', '', s.right), '/' + s.goal); row.replaceChildren(el('b', '', s.row), ' in a row');
    }

    t.hint(); paint(); g.start(); if (text.length) next(); t.ready();
    if (document.activeElement != t.field) g.pause();
    if (!text.length) g.end(0);
    return { stop: g.stop, quit: g.quit };
  }

  // ---------- Pick the word
  // Characters that can both be right in the same place. They are never offered together.
  const TWINS = '他她它 做作 的地得 吗嘛 像象 带戴 分份 个各 变便 进近 有友 叫教 十拾 定订 傅父 工功 力利 决绝 度渡 账帐 轻青 代待 须需 映应 记技 忆艺'.split(' ');
  const NOT_HERE = /[屎尿粪尸妓奸]/;         // not for a school page
  function twins(a, b) {
    a = [...a]; b = [...b];
    return a.length == b.length && a.every((c, i) => c == b[i] || TWINS.some(t => t.includes(c) && t.includes(b[i])));
  }
  const letter = p => p.map(plain).join(' ');
  // Same-sound words by their letters.
  // Reading 11,000 words takes too long on a phone: sort them by the usual reading of each character, and read only what is asked for.
  let pooled = null;
  function pool() {
    if (pooled) return pooled;
    const all = new Map(), put = (key, o) => { const l = all.get(key); if (l) l.push(o); else all.set(key, [o]); };
    for (const P of PASSAGES) for (const w of tokens(P)) put(letter(w.p), { z: w.k, p: w.p, level: P.level });
    const chars = [...new Set(Object.values(HSK).join(''))].filter(c => c != ' ');
    const read = pinyinPro.pinyin(chars.join(' '), { type: 'array', toneType: 'none', v: true }), of = new Map(chars.map((c, i) => [c, read[2 * i]]));
    for (const l in HSK) for (const z of HSK[l].split(' ')) put([...z].map(c => of.get(c)).join(' '), { z, p: null, level: +l });
    return pooled = all;
  }
  function choices(w, level) {
    const key = letter(w.p), tone = w.p.join(' '), found = new Map();
    for (const o of pool().get(key) || []) {
      if (o.z == w.z || twins(o.z, w.z) || NOT_HERE.test(o.z)) continue;
      if (!o.p) o.p = PINYIN_FIXES[o.z] || pinyinPro.pinyin(o.z, { type: 'array' });
      if (letter(o.p) == key && !(found.get(o.z)?.level <= o.level)) found.set(o.z, o);
    }
    const cost = o => (o.p.join(' ') == tone ? 0 : 3) + Math.max(0, o.level - level);
    return [...found.values()].sort((a, b) => cost(a) - cost(b) || a.level - b.level).slice(0, 3);
  }
  // The sentence around a word, not longer than fits on a phone
  function sentence(w) {
    const text = [...w.P.s], stop = /[。！？\n]/, comma = /[，；：]/, close = /[”’」』]/;
    let a = w.at, b = w.end;
    while (a > 0 && !stop.test(text[a - 1])) a--;
    while (b < text.length && !stop.test(text[b - 1])) b++;
    while (b < text.length && close.test(text[b])) b++;
    while (a < w.at && close.test(text[a])) a++;
    while (b - a > 36) {
      const l = text.slice(a, w.at).findIndex(c => comma.test(c)), r = text.slice(w.end, b - 1).reverse().findIndex(c => comma.test(c));
      if (l > -1 && (r < 0 || w.at - a > b - w.end)) a += l + 1; else if (r > -1) b -= r + 1; else break;
    }
    return [text.slice(a, w.at).join(''), text.slice(w.end, b).join('')];
  }
  let places = null;
  // Every question a word can give: one for each place in the passages, else one with its meaning
  function questions(w) {
    if (!places) { places = new Map(); for (const P of PASSAGES) for (const t of tokens(P)) { const l = places.get(t.k); if (l) l.push(t); else places.set(t.k, [t]); } }
    const make = (level, text) => { const o = choices(w, level); return o.length ? { w, level, text, others: o.map(o => o.z) } : null; };
    const at = (places.get(w.k) || []).filter(t => t.p.join() == w.p.join());
    if (at.length) {
      const all = at.map(t => make(t.P.level, sentence(t))).filter(q => q);
      const good = all.filter(q => !q.text.join(' ').includes(w.z));       // the same word beside the gap would give it away
      return good.length ? good : all;
    }
    const q = meaning(w) && make(w.level || Lesson.known(w.k) || 3, null);
    return q ? [q] : [];
  }

  function pick(opt) {
    const g = stage('pick', opt, { tick, layout() {}, flow }), { s, mid, on, later } = g;
    const time = el('span', 'g-time'), count = el('span', 'g-count'), row = el('span', 'g-row'), sand = el('i'), line = el('div', 'g-line', sand);
    const text = el('p', 'g-text'), told = el('p', 'g-told'), bar = el('div', 'g-bar');
    g.top.append(time, count, row); g.top.after(line); mid.prepend(el('div', 'g-ask', text, told)); mid.after(bar);
    text.lang = 'zh-Hans'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Choices');
    const keys = [0, 1, 2, 3].map(i => { const b = el('button', 'g-choice', el('small', '', i + 1), el('b')); b.type = 'button'; b.lastChild.lang = text.lang; on(b, 'click', () => answer(i)); bar.append(b); return b; });

    // The student's words first. Too few with a same-sound partner: words of the same level fill the round.
    const own = usable(opt.words), deck = [], used = new Set();
    const take = list => { for (const w of shuffle(list)) if (deck.length < ROUND && !used.has(w.z)) { used.add(w.z); const q = questions(w); if (q.length) deck.push(any(q.some(x => x.level == w.level) ? q.filter(x => x.level == w.level) : q)); } };
    take(own);
    const levels = own.map(w => w.level || Lesson.known(w.k)).filter(l => l).sort((a, b) => a - b);
    for (let l = Math.min(7, levels[levels.length >> 1] || 1); l > 0 && deck.length < ROUND; l--) take(words({ level: l }));
    s.goal = deck.length;
    let n = -1, now = null, shown = [], left = SECONDS * 1000, from = 0, runs = null, busy = true, gap, sec = -1;

    function show() {
      now = deck[++n]; if (!now) return g.end(0);
      const w = now.w, en = meaning(w), pin = w.p.join('');
      shown = shuffle([w.z, ...now.others]);
      gap = el('span', 'g-gap', el('i', '', pin), el('b', '', '\u00a0')); gap.lastChild.style.minWidth = [...w.z].length * 1.15 + 'em';
      text.replaceChildren(...(now.text ? [now.text[0], gap, now.text[1]] : [gap]));
      told.textContent = now.text ? '' : en; told.className = now.text ? 'g-told' : 'g-told g-clue';
      bar.style.setProperty('--n', shown.length);
      keys.forEach((k, i) => { const z = shown[i] || ''; k.hidden = !z; k.className = 'g-choice'; k.lastChild.textContent = z; k.lastChild.style.setProperty('--len', [...z].length); });
      g.say.textContent = now.text ? `${now.text[0]} blank, ${pin}, ${now.text[1]}` : `${en}, ${pin}`;
      busy = false; flow(true); paint();
    }
    function answer(i) {
      if (busy || s.over || s.paused || !shown[i]) return;
      const w = now.w, ok = shown[i] == w.z, pin = w.p.join('');
      flow(false); busy = true; g.note(w, ok);
      keys.forEach((k, j) => { if (shown[j] == w.z) k.classList.add('g-yes'); else if (j == i) k.classList.add('g-no'); });
      gap.lastChild.textContent = w.z; gap.classList.add(ok ? 'g-hit' : 'g-shown');
      if (ok && s.row > 2) gap.append(combo(s.row));
      told.className = 'g-told'; told.replaceChildren(el('b', '', w.z), ` ${pin} `, el('span', '', meaning(w))); told.firstChild.lang = text.lang;
      g.say.textContent = `${ok ? 'Right.' : 'Not this one.'} ${w.z} ${pin} ${meaning(w)}`;
      paint(); if (ok) bump(count);
      if (n + 1 >= deck.length) g.end(ok ? 900 : 1700); else later(ok ? 500 : 1500, show);
    }
    // The time left. The clock stands still while an answer is shown.
    const rest = () => runs ? Math.max(0, left - (g.now() - from)) : left;
    function flow(go) {
      left = rest(); from = g.now(); if (runs) runs.cancel();
      const part = `scaleX(${left / SECONDS / 1000})`; sand.style.transform = part;
      runs = go && !busy && !s.paused && !s.over ? sand.animate({ transform: [part, 'scaleX(0)'] }, { duration: Math.max(1, left), fill: 'forwards' }) : null;
    }
    function tick() {
      const r = rest(); s.ms = SECONDS * 1000 - r;
      if (Math.ceil(r / 1000) != sec) time.replaceChildren(el('b', '', sec = Math.ceil(r / 1000)), ' s');
      if (!r && !busy) g.end(500);
    }
    function paint() { count.replaceChildren(el('b', '', s.right), '/' + deck.length); row.replaceChildren(el('b', '', s.row), ' in a row'); }
    on(document, 'keydown', e => {
      const m = !e.ctrlKey && !e.metaKey && !e.altKey && (/^(?:Digit|Numpad)([1-4])$/.exec(e.code) || /^([1-4])$/.exec(e.key));
      if (m) { e.preventDefault(); if (!e.repeat) answer(m[1] - 1); }
    });
    on(g.cover, 'click', g.go);
    g.start(); show();
    return { stop: g.stop, quit: g.quit };
  }

  return { list, lines, words, levelWords, goal: GOAL, questions, start: (name, opt) => ({ rain, stack, pick })[name](opt) };
})();
