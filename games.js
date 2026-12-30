// Two small games. Word rain: type the falling words. Pick the word: words with the same pinyin letters, one fits.
// Needs engine.js, passages.js, hsk.js, meanings.js and vendor/pinyin-pro.js. The look is in games.css.
window.Games = (() => {
  const { HAN, plain, spellings } = Engine;
  const list = [
    { name: 'rain', zh: '词雨', title: 'Word rain', about: 'Type each word before it lands. Three lives, three waves. A gold word is a bonus: it falls fast, but costs no life.', keyboard: true },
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
    function note(w, ok) {
      s[ok ? 'right' : 'wrong']++;
      s.row = ok ? s.row + 1 : 0; s.run = Math.max(s.run, s.row);
      seen.set(w.z, { z: w.z, p: w.p, ok: ok && seen.get(w.z)?.ok !== false });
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

  function rain(opt) {
    const all = usable(opt.words), calm = still();
    let letters = !!opt.letters, queue = shuffle(all), drops = [], gone = [], step = 0, due = 300, hold = 0, pace = 4000, since = 0, W = 0, H = 0, big = 1;
    let composing = false, typing = '', raw = '', kept = '', asked = false, waiting = false, told = false;
    let away = 0, wave = 1, spared = 0, sun = 0, sunny = -1, resting = 0, rescued = false, goldAt = 4 + Math.floor(Math.random() * 4);
    const has = new Set(), left = () => LIVES - s.wrong + spared;
    const g = stage('rain', opt, { tick, layout, flow, typing: true }), { s, mid, on, later } = g;
    const lives = el('span', 'g-lives', ...[...Array(LIVES)].map(() => el('i'))), count = el('span', 'g-count'), row = el('span', 'g-row'), last = el('span', 'g-last');
    lives.setAttribute('role', 'img'); g.top.append(lives, count, row, last); last.lang = 'zh-Hans';
    const rest = el('div', 'g-rest'), kit = el('p', 'g-kit'), sky = el('div', 'g-sky'), fell = el('p', 'g-fell'), field = el('input', 'g-field'), swap = el('button', '', 'type pinyin letters');
    const tip = el('p', 'g-tip', 'These are letters, not characters. Turn on your Chinese keyboard, or ', swap);
    fell.hidden = tip.hidden = rest.hidden = true; s.goal = GOAL; swap.type = 'button'; sky.lang = 'zh-Hans';
    Object.assign(field, { type: 'text', autocomplete: 'off', spellcheck: false, enterKeyHint: 'go' });
    for (const [k, v] of [['autocorrect', 'off'], ['autocapitalize', 'off'], ['aria-label', 'Type the falling words']]) field.setAttribute(k, v);
    sky.append(kit); mid.prepend(sky, fell, rest); mid.after(el('div', 'g-type', tip, field));
    // kit lies in the sky, before the words: they fall in front of it
    const hint = () => { field.placeholder = letters ? 'Pinyin, like nihao' : 'Type the words here'; };

    // The pace follows the student: more and faster while words are cleared, slower after a miss
    // Each wave falls 6 % faster: that pays for the helpers. Tried with made-up students, 18 rounds each, without and with waves and helpers:
    // 4 seconds a word clears 18 and 18 rounds, 5.5 seconds 10 and 13, 7 seconds 1 and 8, 8.5 seconds 0 and 3.
    const fall = () => Math.max(6.5, 14 - step * .28) * (sun ? 1500 : 1000) * (1 - .06 * (wave - 1));
    const many = () => Math.min(H < 170 ? 3 : 4, 1 + Math.floor(step / 5));
    const gap = () => Math.min(fall() / many(), pace < 2500 ? pace : 1e9);         // for quick students the words come as fast as they type
    const clash = (a, b) => letters ? begins(a, b) : a.z == b.z;

    // Sizes are worked out here and when a word is added, never while the words move
    function shape(d) {
      const n = d.n, c = Math.min((W > 700 ? Math.max(46, Math.min(84, H / 9)) : H < 230 ? 38 : 46) * big, H * .4, (W - 16) / n);
      d.high = c + LINE; d.wide = n * c + 1; d.node.style.setProperty('--g', c + 'px');
    }
    function layout() {
      W = mid.clientWidth; H = mid.clientHeight; big = +getComputedStyle(g.box).getPropertyValue('--k') || 1;
      for (const d of drops) { const a = at(d); shape(d); d.from = a; d.since = g.now(); }
      flow(true);
      if (waiting && s.keys) { waiting = false; if (document.activeElement == field) g.go(); }       // the keyboard was only slow
    }
    // How far a word has fallen, 0 to 1
    const at = d => d.ms ? Math.min(1, d.from + (g.now() - d.since) / d.ms) : d.from;
    // The browser moves a word from where it is to the ground, without any script work in between. go false: it stands still.
    function place(d, go) {
      const spot = a => `translate3d(${d.left * (W - d.wide)}px,${calm ? d.slot * d.high : a * (H - d.high)}px,0)`, bar = a => `scaleX(${1 - a})`;
      const e = calm ? d.bar : d.node, way = calm ? bar : spot, old = d.run;
      d.from = at(d); d.since = g.now(); d.ms = go ? fall() * (d.gold ? .6 : 1) : 0;
      d.node.style.transform = spot(d.from); e.style.transform = way(d.from);
      d.run = go ? e.animate({ transform: [way(d.from), way(1)] }, { duration: Math.max(1, (1 - d.from) * d.ms), fill: 'forwards' }) : null;
      if (old) old.cancel();
    }
    function flow(go) { for (const d of drops) place(d, go && !s.paused && !s.over && !hold); }
    function add(gold = '') {
      if (!queue.length) queue = shuffle(all);
      const i = queue.findIndex(w => (!letters || ways(w).length) && drops.every(d => !clash(w, d.w)));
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
      } else near = [...drops, ...gone].filter(o => gold || at(o) * (H - o.high) < d.high + 6);
      const room = Math.max(1, W - d.wide), spot = [...Array(30)].map(() => Math.random() * room)
        .find(x => near.every(o => { const l = o.left * (W - o.wide); return x > l + o.wide + 6 || x + d.wide < l - 6; }));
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
      for (const d of drops) if (!d.help && at(d) > (sun || has.has('lantern') ? -1 : d.w.level == 1 ? .4 : d.w.level ? .6 : 1)) { d.help = true; mark(); }       // the pinyin comes to help on the way down, for beginners sooner
      for (const d of drops) if (!d.gold) d.node.classList.toggle('g-low', d.ms > 0 && (1 - at(d)) * d.ms < WARN);
      const down = drops.find(d => at(d) >= 1);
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
      if (has.has('wind') && drops.length) { const up = Math.min(.15, Math.max(0, Math.min(...drops.map(at)))); for (const o of drops) { o.from = at(o) - up; o.since = g.now(); } }
      flow(true);
      pace += (Math.min(8000, s.clock - since) - pace) * .3; since = s.clock;
      g.note(d.w, true);
      d.typed.textContent = d.w.p.join('');
      if (s.row > 2) {
        const e = combo(s.row, d.from * (H - d.high) < 30 ? 'g-under' : ''), mid = d.left * (W - d.wide) + d.wide / 2;
        d.node.append(e); const half = e.offsetWidth / 2 + 4;
        e.style.left = Math.max(half, Math.min(W - half, mid)) - mid + d.wide / 2 + 'px';       // at the edge it moves in, so that it can be read
      }
      if (has.has('thunder') && s.row % 5 == 0 && s.right < GOAL) { clouds(); g.sound('thunder'); move(sky, ['none', 'translateY(4px)', 'none'], 180); }
      last.replaceChildren(el('b', '', d.w.z), ` ${d.w.p.join('')} ${meaning(d.w)}`);
      paint(); bump(count);
      if (s.right >= GOAL) { mid.append(el('div', 'g-won', '雨过天晴')); g.end(1300); }
      else if (!drops.length) due = Math.min(due, s.clock + 250);
    }
    // Words go back up into the clouds. They count neither as right nor as missed, and come again later.
    function clouds() { for (const d of [...drops]) { leave(d, 'g-lost g-away', 350); queue.push(d.w); } typing = ''; }
    // After each wave: no words, no clock, and one of three helpers to pick
    function breathe() {
      wave++; clouds(); fell.hidden = tip.hidden = true; resting = s.clock; hold = Infinity;
      const can = shuffle(HELPERS.filter(h => !has.has(h.id) && (h.id != 'heart' || left() < LIVES))), three = can.slice(0, 3);
      rest.replaceChildren(el('p', '', el('b', '', `Wave ${wave - 1} done.`), ' Take a breath, then pick a helper.'), ...three.map((h, i) => {
        const b = el('button', '', el('b', '', h.zh), el('span', '', el('strong', '', `${i + 1} ${h.name}`), el('span', '', h.does))); b.type = 'button'; b.firstChild.lang = sky.lang;
        b.onclick = () => choose(h); return b;
      }));
      rest.pick = three; rest.hidden = false; field.placeholder = 'Tap one, or type 1, 2 or 3'; if (!composing) put('');       // a word still open in the keyboard is left alone: changing it now would confuse the keyboard
      g.sound('row');
      g.say.textContent = `Wave ${wave - 1} done. Type 1, 2 or 3. ` + three.map((h, i) => `${i + 1}: ${h.name}. ${h.does}.`).join(' ');
    }
    function choose(h) {
      if (!resting || s.paused) return;
      if (h.id == 'heart') spared++; else has.add(h.id);
      const gap = s.clock - resting; away += gap; if (sun) sun += gap;
      resting = 0; rest.hidden = true; hold = 0; since = s.clock; due = s.clock + 600; step += 2;       // each wave is harder than the last
      hint(); paint(); tools(); if (!composing) put(''); g.sound('right'); field.focus({ preventScroll: true });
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
      fell.style.bottom = d.high + 4 + 'px'; fell.style.left = Math.max(8, Math.min(W - wide - 8, d.left * (W - d.wide) + (d.wide - wide) / 2)) + 'px';
      const mine = fell.mine = {}; later(3000, () => { if (fell.mine == mine) fell.hidden = true; });
      g.say.textContent = `${d.w.z} ${d.w.p.join('')} ${meaning(d.w)}. ${lifes(left())}`;
      if (left() < 1) return g.end(2000);
      if (letters || !composing) read(true); else mark();
    }
    function paint() {
      [...lives.children].forEach((e, i) => { e.className = i < left() ? '' : 'g-gone'; });
      lives.setAttribute('aria-label', lifes(left()));
      count.replaceChildren(el('b', '', s.right), '/' + GOAL); row.replaceChildren(el('b', '', s.row), ' in a row');
    }
    // The yellow marker: the word being typed, else the lowest one. Under a word: the letters that match so far.
    function mark() {
      const way = d => letters && typing && ways(d.w).find(w => w.startsWith(typing)), now = drops.find(way) || drops.find(d => !d.gold) || drops[0];
      for (const d of drops) {
        const w = way(d);
        d.node.classList.toggle('g-now', d == now);
        d.typed.textContent = d.help ? d.w.p.join('') : w ? typing : ''; d.typed.style.setProperty('--p', w ? typing.length / w.length : 0);
      }
    }

    // ----- typing
    function put(v, old = field.value) { if (field.value != v) { raw = old; kept = v; field.value = v; } }
    const shake = () => move(field, ['none', 'translateX(-5px)', 'translateX(5px)', 'translateX(-3px)', 'none'], 280);
    function read(quiet) {
      if (s.over) return;
      if (resting) { const n = /[1-3]/.exec(field.value.normalize('NFKC')); put(''); if (n && rest.pick[n[0] - 1]) choose(rest.pick[n[0] - 1]); return; }
      if (letters) readLetters(quiet); else readHan(quiet); if (!s.over) mark(); }

    function readHan(quiet) {
      const v = field.value.replace(/[^\p{L}\p{N}]/gu, '').toUpperCase();
      const bare = /^[A-Z]{2,}$/.test(v);
      if (bare && !told) { told = true; hold = s.clock + 8000; flow(false); }                // the words wait while the student reads the tip
      else if (!bare && !tip.hidden && hold) { hold = 0; flow(true); }
      tip.hidden = !bare;
      if (!v || /^[A-Z]+$/.test(v) && !drops.some(d => d.w.z.toUpperCase().startsWith(v))) return;
      let rest = v, hit = false;
      for (const d of [...drops]) if (drops.includes(d) && v.includes(d.w.z.toUpperCase())) { rest = rest.split(d.w.z.toUpperCase()).pop(); hit = true; clear(d); if (s.over) return put(''); }
      // Typed one character at a time: the beginning of a longer word stays
      let keep = '';
      for (let i = 0; i < rest.length && !keep; i++) if (drops.some(d => d.w.z.toUpperCase().startsWith(rest.slice(i)))) keep = rest.slice(i);
      if (!hit && !keep && !quiet) shake();
      if (keep != v) put(keep);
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
      let bad = false; typing = '';
      for (const c of typed) {
        const t = typing + c, d = drops.find(d => ways(d.w).includes(t));
        if (d) { typing = ''; clear(d); if (s.over) break; }
        else if (drops.some(d => ways(d.w).some(w => w.startsWith(t)))) typing = t; else bad = true;
      }
      if (bad && !quiet) shake();
      if (typing != field.value.toLowerCase()) put(typing, old);
    }
    // A phone opens its keyboard only from a tap. No keyboard after a moment: ask for a tap, once. Then it has real keys.
    function ready() {
      g.go(); field.focus({ preventScroll: true });
      waiting = false; if (!s.plug) later(900, check);
    }
    function check() { if (s.over || s.plug || s.keys) return; if (asked) { s.plug = true; g.fit(); } else { asked = waiting = true; g.pause(); } }
    const back = () => { if (s.paused) g.go(); };
    on(field, 'compositionstart', () => { composing = true; back(); });
    on(field, 'compositionend', () => { composing = false; setTimeout(() => { if (!composing) read(); }, 0); });     // Safari is not finished with the field yet
    on(field, 'input', e => { back(); if (letters || !composing && !e.isComposing) read(); });
    on(field, 'click', back); on(field, 'blur', e => { if (!rest.contains(e.relatedTarget)) g.pause(); }); on(g.cover, 'click', ready);
    on(swap, 'click', () => { letters = true; opt.onLetters && opt.onLetters(); if (hold) { hold = 0; flow(true); } tip.hidden = true; hint(); field.focus({ preventScroll: true }); read(); });

    hint(); paint(); g.start(); ready();
    if (document.activeElement != field) g.pause();
    if (!all.length) g.end(0);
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

  return { list, words, levelWords, goal: GOAL, questions, start: (name, opt) => (name == 'pick' ? pick : rain)(opt) };
})();
