// Every screen at every window size. Finds what is too wide, cut off, overlapping, too small to tap or read, too pale, hidden, or jumps.
// Usage: node test/viewports.js [http address]     exit code 1 when something is wrong
//   --only=<text>    only the screens whose name holds the text       --break   spoil the page first: the sweep must then find faults
//   --shots=<dir>    no checks, only pictures of every screen at the sizes in LOOK, or in --sizes=360x640,1280x720
// The page sits in a frame, because a frame changes its size at once. That makes 1,900 looks possible in about a minute.
const { chromium } = require('./nav'), fs = require('fs'), path = require('path'), http = require('http');
const flag = n => (process.argv.find(a => a.startsWith('--' + n + '=')) || '').slice(n.length + 3), root = path.join(__dirname, '..');
const shots = flag('shots'), only = flag('only').split(',').filter(Boolean), spoil = process.argv.includes('--break');
if (shots) fs.mkdirSync(shots, { recursive: true });
let url = process.argv.slice(2).find(a => /^http/.test(a));

// ---------- sizes in CSS pixels
const parse = s => s.trim().split(/\s+/).map(x => x.split('x').map(Number));
const TOUCH = parse(`280x653 320x568 344x882 360x640 375x667 390x844 412x915 430x932  568x320 667x375 844x390 932x430
  600x960 744x1133 768x1024 820x1180 1024x768 1180x820`);
const MOUSE = parse(`1280x600 1280x720 1366x768 1440x900 1536x864 1920x1080 2560x1440 3440x1440
  1024x819 853x683 640x512 320x256`);                                                      // the last line: 1280x1024 at 125, 150, 200 and 400 %
const LOOK = parse(flag('sizes').replace(/,/g, ' ') || '320x568 390x844 844x390 768x1024 1280x720 1920x1080');
// One pixel on each side of every breakpoint
const css = ['style.css', 'games.css'].map(f => { try { return fs.readFileSync(path.join(root, f), 'utf8'); } catch { return ''; } }).join('\n');
const EDGES = [...new Set([...css.matchAll(/\((max|min)-width:\s*(\d+)px\)/g)].flatMap(([, m, n]) => m == 'max' ? [+n, +n + 1] : [n - 1, +n]))].sort((a, b) => a - b).map(w => [w, 800]);
const KEYS = parse('390x400 390x300 390x260 320x300 320x260 280x300 360x280 430x260 844x260');     // what is left above an open phone keyboard
const NOTCH = [[844, 390, { left: 47, right: 47, bottom: 21, top: 0 }], [390, 844, { top: 47, bottom: 34, left: 0, right: 0 }]];
const SPOIL = `#exercises button{white-space:nowrap;min-width:210px}#again{margin-left:-14px}.soft,#hard{color:#aab}#msg{font-size:11px}.c b{height:calc(var(--c) - 6px)!important}
.c i{letter-spacing:.2em}#bar{padding:60px 0!important}.nums .hot{padding:0 30px}#list b{max-width:30px}#pop{width:600px;max-width:none}#list{grid-auto-columns:50%!important}h2{word-break:break-all;max-width:4em}
.g-top{padding-right:0!important}.tools button{min-height:20px!important}#sheet{width:calc(var(--c)*6.98)!important}`;

// ---------- students
const PASSAGES = new Function('window', fs.readFileSync(path.join(root, 'passages.js'), 'utf8') + ';return window.PASSAGES')({});
const dayKey = back => { const d = new Date(); d.setDate(d.getDate() - back); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
const days = n => Object.fromEntries([...Array(n)].map((_, i) => [dayKey(i + 1), { p: i % 6 == 4 ? 40 : 1220, ok: i % 6 != 4 }]).filter((_, i) => i % 13 != 5));
function missed(n) {
  const book = {};
  for (const P of PASSAGES) { const words = {}; P.w.forEach((w, i) => { if (/\p{Script=Han}/u.test([...P.s][i])) (words[w] = words[w] || []).push(i); }); for (const ix of Object.values(words)) if (ix.length > 1) book[ix.map(i => [...P.s][i]).join('')] = { p: ix.map(i => P.p[i]), left: 2, n: 2, at: 1 }; }
  return Object.fromEntries(Object.entries(book).slice(-n));
}
const LONG = '第三课课文朗读和生词练习第二部分请同学们回家以后认真复习吧', TALK = '今天下午，妈妈带我去超市买东西。\n超市里的人很多，我们买了苹果、牛奶和面包。\nA：你想喝什么？\nB：我想喝茶。';
const SEALS = ['open', 'full', 'row', 'three', 'hundred', 'thousand', 'tenthousand', 'days3', 'days7', 'days30', 'fix', 'own', 'rain', 'pick', 'stars', 'all'];
const some = { id: '1-2', game: { points: 640, chars: 812, done: 22, full: 3, run: 61, days: days(19), stars: { '1-1': [5, 4, 3], '1-2': [4, 0, 0], '2-1': [5, 5, 5] }, seals: { open: 1, full: 1, row: 1, hundred: 1, three: 1 } }, best: { '1-1': 34 }, book: missed(3) };
const most = { id: '6-10', game: { points: 120000, chars: 123456, done: 1480, full: 600, run: 1204, streak: 128, days: days(150), stars: Object.fromEntries(PASSAGES.map(p => [p.id, [5, 5, 5]])), seals: Object.fromEntries(SEALS.map(s => [s, 1])) }, best: { '1-1': 134, '6-10': 118 }, book: missed(120), top: { rain: 30, pick: 20 } };
const pages = (n, title) => [...Array(n)].map((_, i) => ({ id: 'my' + (100 + i), title: i ? '第' + (i + 1) + '课' : title, text: TALK, n: 1 }));
const photo = path.join(root, 'test/photos/made-dialogue.jpg');

// ---------- helpers inside the page
const inside = () => {
  const $ = s => document.querySelector(s), box = () => $('#box');
  const input = v => { box().value = v; box().dispatchEvent(new InputEvent('input', { data: v, bubbles: true })); };
  const han = () => [...document.querySelectorAll('#sheet .c')].map(c => c.querySelector('b').textContent).filter(c => /\p{Script=Han}/u.test(c));
  window.T = {
    click: s => { const e = $(s); if (!e) throw Error('no ' + s); e.click(); if (/^\[data-area="\d"\]$/.test(s)) $('#go').click(); }, input, han,      // a level, then its big button
    all: () => input(han().join('')),
    miss: n => { const all = han(); for (const [i, c] of all.entries()) { if (i % Math.ceil(all.length / n) == 0) { input('嗯'); input(''); } input(c); } },
    pop: where => {
      window.scrollTo(0, 0);
      const cells = [...document.querySelectorAll('#sheet .c')].filter(c => /\p{Script=Han}/u.test(c.textContent)), x = c => c.getBoundingClientRect();
      const pick = { left: c => x(c).left, right: c => -x(c).right, bottom: c => -x(c).top * 1e4 - x(c).left }[where];
      const c = cells.reduce((a, b) => pick(b) < pick(a) ? b : a), free = $('#bar').getBoundingClientRect().top;
      if (x(c).bottom > free - 4) window.scrollBy(0, x(c).bottom - free + 4);              // the student taps a square just above the bar
      $('#pop').hidden || document.body.click(); c.click();
    },
    size: (w, h, keys = 0) => {                       // keys: the part of the window an iPhone keyboard covers
      const f = window.frameElement; f.style.width = w + 'px'; f.style.height = h + keys + 'px'; f.offsetWidth;
      if (window.keyboard) keyboard(h); dispatchEvent(new Event('resize')); visualViewport.dispatchEvent(new Event('resize'));
    },
    around: (sizes, o, each) => sizes.map(([w, h, keys, name]) => { T.size(w, h, keys); if (each) T[each[0]](each[1]); return [name || w + 'x' + h, look(o)]; }),
    text: k => {
      const all = [...document.body.querySelectorAll('*')].filter(e => !e.closest('#sheet,.seal,.star,.stars,svg')), was = all.map(e => e.was || (e.was = parseFloat(getComputedStyle(e).fontSize)));
      all.forEach((e, i) => { e.style.fontSize = was[i] * k + 'px'; }); dispatchEvent(new Event('resize'));
    }
  };
};
// The visible part of the window on an iPhone. innerHeight does not change when the keyboard opens.
const iphone = () => {
  const v = new EventTarget(); Object.assign(v, { width: innerWidth, height: innerHeight, offsetTop: 0, offsetLeft: 0, pageTop: 0, scale: 1 }); Object.defineProperty(window, 'visualViewport', { value: v });
  window.keyboard = high => Object.assign(v, { width: innerWidth, height: high });
};

// ---------- the screens. go: how to get there. each: again at every size
const T = (p, f, a) => p.evaluate(([f, a]) => T[f](a), [f, a]), click = (p, ...s) => p.evaluate(s => s.forEach(T.click), s);
const over = p => p.evaluate(() => { Games.start = (name, o) => { setTimeout(() => o.onEnd({ name, right: 28, wrong: 3, run: 12, ms: 61000, results: Games.words({ level: 5 }).slice(0, 11).map((w, i) => ({ z: w.z, p: w.p, ok: i > 7 })) }), 0); return { stop() {} }; }; });
const SCREENS = {
  copy: { go: async () => {} },
  gaps: { go: p => click(p, '[data-area="3"]', '[data-ex=gaps]') },
  recall: { go: p => click(p, '[data-area="2"]', '[data-ex=recall]') },
  pinyin: { go: p => click(p, '#pinyin') },
  long: { seed: { ...some, id: '6-6', pinyin: true, size: 1 }, go: async () => {} },
  largest: { seed: { ...some, id: '6-9', pinyin: true, size: 2 }, go: p => T(p, 'input', '一只') },
  popleft: { go: p => click(p, '[data-area="4"]'), each: ['pop', 'left'] },
  popright: { go: p => click(p, '[data-area="5"]'), each: ['pop', 'right'] },
  popbottom: { go: p => click(p, '[data-area="6"]'), each: ['pop', 'bottom'] },
  wrong: { go: async p => { await click(p, '[data-area="2"]'); await p.evaluate(() => { T.input(T.han().slice(0, 12).join('')); T.input('嗯'); T.click('#hint'); T.input('嗯'); }); } },
  latin: { go: p => T(p, 'input', 'nihao') },
  options: { go: p => click(p, '[data-area="2"]', '#options') },
  five: { seed: { ...some, id: '1-1' }, go: async p => { await T(p, 'all'); await click(p, '#trans summary'); } },
  slips: { seed: { game: { points: 190, chars: 95 }, id: '3-8' }, go: p => T(p, 'miss', 24) },
  race: { seed: { ...some, id: '1-1' }, go: async p => { await T(p, 'all'); await click(p, '#race'); await p.evaluate(() => T.input(T.han().slice(0, 3).join(''))); } },
  welcome: { go: async p => { await p.evaluate(() => { window.asking = true; sessionStorage.clear(); localStorage.clear(); }); await p.evaluate(() => { location.reload(); }).catch(() => {}); await p.waitForTimeout(700); await p.evaluate(() => 1); } },
  choose: { go: async p => { await p.evaluate(() => { window.asking = true; T.click('#go'); }); } },
  home: { seed: { ...some, game: { ...some.game, days: days(3) } }, go: p => click(p, '#back') },
  homemost: { seed: most, go: p => click(p, '#back') },
  mine0: { go: p => click(p, '[data-area=mine]') },
  mine: { seed: { ...some, id: 'my100-1' }, pages: pages(9, LONG), go: async () => {} },
  paste: { go: async p => { await click(p, '[data-area=mine]', '#paste'); await p.fill('#pagetitle', LONG); await p.fill('#pagetext', TALK.repeat(6)); await p.waitForTimeout(320); } },
  photo: { go: async p => { await click(p, '[data-area=mine]'); await p.evaluate(t => { OCR.read = async () => ({ turned: 0, ms: 1, lines: t.split('\n').map((text, i) => ({ text, score: i ? .5 : .99, box: [.1, .1 * i, .8, .05] })) }); }, TALK); await p.setInputFiles('#photo', photo); await p.waitForSelector('#form:not([hidden]) #note:not([hidden])'); } },
  reading: { go: async p => { await click(p, '[data-area=mine]'); await p.evaluate(() => { OCR.read = (f, on) => { on(.4, 'read'); return new Promise(() => {}); }; }); await p.setInputFiles('#photo', photo); await p.waitForFunction(() => document.getElementById('prog').value > .3); } },
  book0: { go: p => click(p, '[data-area=book]') },
  book: { seed: most, go: p => click(p, '[data-area=book]') },
  games: { seed: some, go: p => click(p, '[data-area=games]') },
  rain: { moves: true, seed: { ...some, letters: true }, go: async p => { await click(p, '[data-area=games]'); await p.evaluate(() => document.querySelectorAll('#glist button')[0].click()); await p.waitForTimeout(900); } },
  stack: { moves: true, seed: { ...some, from: 6 }, go: async p => { await click(p, '[data-area=games]'); await p.evaluate(() => document.querySelectorAll('#glist button')[1].click()); await p.waitForTimeout(900); } },
  same: { seed: { ...some, from: 6 }, go: async p => { await click(p, '[data-area=games]'); await p.evaluate(() => document.querySelectorAll('#glist button')[2].click()); } },
  gameover: { seed: some, go: async p => { await click(p, '[data-area=games]'); await over(p); await p.evaluate(() => document.querySelectorAll('#glist button')[0].click()); await p.waitForSelector('#gover:not([hidden])'); } },
  me: { seed: some, go: p => click(p, '#status') },
  memost: { seed: most, pages: pages(3, LONG), go: p => click(p, '#status') }
};

// ---------- the checks. Runs in the page, returns [kind, element, numbers]
const look = o => {
  const out = [], root = document.documentElement, W = root.clientWidth, H = innerHeight, R = e => e.getBoundingClientRect(), n1 = n => Math.round(n * 10) / 10;
  const name = e => { const id = e.closest('[id]'), c = typeof e.className == 'string' && e.className.trim().split(/\s+/)[0]; return e.id ? '#' + e.id : (id ? '#' + id.id + ' ' : '') + e.tagName.toLowerCase() + (c ? '.' + c : '') + (e.dataset && (e.dataset.area || e.dataset.ex) ? `[${e.dataset.area || e.dataset.ex}]` : ''); };
  const say = (kind, e, more = '') => out.push([kind, e ? name(e) : 'page', more]);
  const seen = e => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }), CS = new Map, cs = e => CS.get(e) || (CS.set(e, getComputedStyle(e)), CS.get(e));
  const scrolls = v => v == 'auto' || v == 'scroll', cuts = v => v == 'hidden' || v == 'clip';

  if (root.scrollWidth > W + 1) say('page too wide', null, `${root.scrollWidth} in ${W}`);

  // Every piece of text, with the lines it takes
  const texts = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t; t = walk.nextNode();) {
    const e = t.parentElement; if (!t.data.trim() || /^(SCRIPT|STYLE|TEXTAREA|OPTION)$/.test(e.tagName) || !seen(e) || e.closest('.g-say,.sr') || cs(e).clipPath.startsWith('inset(50%')) continue;
    const r = document.createRange(); r.selectNodeContents(t);
    const lines = [...r.getClientRects()].filter(b => b.width > .5); if (!lines.length) continue;
    texts.push({ t, e, lines, size: parseFloat(cs(e).fontSize) });
  }
  const inBox = (e, b) => { for (let a = e; a && a != document.body; a = a.parentElement) if (cuts(cs(a).overflowX)) { const c = R(a); return { left: Math.max(b.left, c.left), right: Math.min(b.right, c.right), top: b.top, bottom: b.bottom, height: b.height }; } return b; };
  const layer = e => { for (; e && e != document.body; e = e.parentElement) if (/absolute|fixed|sticky/.test(cs(e).position)) return e; return null; };
  for (const x of texts) {
    const { e, lines, t } = x, words = t.data.trim(), what = `“${words.slice(0, 16)}”`;
    x.layer = layer(e);
    if (x.size < 12) say('text under 12 px', e, n1(x.size));
    const left = Math.min(...lines.map(b => b.left)), right = Math.max(...lines.map(b => b.right)), top = Math.min(...lines.map(b => b.top)), bottom = Math.max(...lines.map(b => b.bottom)), slack = Math.max(0, (lines[0].height - x.size * .9) / 2);
    let sideways = false;
    for (let a = e; a && a != document.body; a = a.parentElement) {
      const s = cs(a), b = R(a); if (scrolls(s.overflowX)) sideways = true; if (scrolls(s.overflowY) && !scrolls(s.overflowX) || a.matches('.g-ask')) break;
      if (cuts(s.overflowX) && !sideways && (left < b.left - 1 || right > b.right + 1)) { if (!e.closest('[title="my page"]')) say('text cut off', e, `${what} ${n1(Math.max(b.left - left, right - b.right))} px`); sideways = true; }
      if (cuts(s.overflowY) && (top + slack < b.top - 1 || bottom - slack > b.bottom + 1)) { say('text cut off', e, `${what} ${n1(Math.max(b.top - top, bottom - b.bottom))} px high`); break; }
      if (s.position == 'fixed') break;
    }
    if (!sideways && (left < -1 || right > W + 1)) say('outside the screen', e, `${what} ${n1(left)} to ${n1(right)} in ${W}`);
    const button = e.closest('button,.file');
    if (button && !button.matches('.g-cover') && cs(e).textOverflow != 'ellipsis') { const b = R(button); if (left < b.left + 1 || right > b.right - 1 || top + slack < b.top || bottom - slack > b.bottom) say('text wider than its button', button, what); }
    // One word on two lines, a counter on two lines
    if (lines.at(-1).top - lines[0].top > x.size / 2) {
      if (e.closest('#status,.nums,.sizes')) say('counter on two lines', e, what);
      else for (const m of t.data.matchAll(/[\p{L}\p{M}\d’'-]+/gu)) {
        if (/\p{Script=Han}/u.test(m[0]) && !e.closest('#hard b,.missed,#pop b,.game,.new,button')) continue;
        const r = document.createRange(); r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length);
        const l = [...r.getClientRects()].filter(b => b.width > .5); if (l.length > 1 && l.at(-1).top - l[0].top > x.size / 2 && m[0].length < 24) { say('word on two lines', e, `“${m[0]}”`); break; }
      }
    }
  }

  // Overlaps: text on text, button on button, text on a button it does not belong to
  const buttons = [...document.querySelectorAll('button,.file,summary,input:not([type=file]),textarea')].filter(e => seen(e) && !e.matches('.g-cover'));
  const things = [...texts.filter(x => !x.e.closest('#sheet i,.g-word,.g-fell,.cheer')).flatMap(x => x.lines.map(b => { b = inBox(x.e, b); const cut = Math.max(0, (b.height - x.size * .8) / 2); return { e: x.e, layer: x.layer, b: { left: b.left, right: b.right, top: b.top + cut, bottom: b.bottom - cut } }; })), ...buttons.map(e => ({ e, layer: layer(e), b: R(e) }))].sort((a, b) => a.b.top - b.b.top);
  for (let i = 0; i < things.length; i++) for (let j = i + 1; j < things.length; j++) {
    const p = things[i], q = things[j]; if (q.b.top > p.b.bottom) break;
    if (p.layer != q.layer || p.e == q.e || p.e.contains(q.e) || q.e.contains(p.e)) continue;
    const x = Math.min(p.b.right, q.b.right) - Math.max(p.b.left, q.b.left), y = Math.min(p.b.bottom, q.b.bottom) - Math.max(p.b.top, q.b.top);
    if (x > 1.5 && y > 2.5) say('overlap', p.e, `with ${name(q.e)}, ${n1(x)} x ${n1(y)}`);
  }
  const stop = document.getElementById('gquit');
  if (stop && seen(stop)) for (const x of texts) if (x.e.closest('.g-top') && x.lines.some(b => b.right > R(stop).left - 2 && b.bottom > R(stop).top)) say('overlap', x.e, 'with #gquit');

  // Fingers
  if (o.touch) for (const e of buttons) {
    const b = R(e); if (b.height < 43.5 || b.width < 39.5) say('small to tap', e, `${n1(b.width)} x ${n1(b.height)}`);
    if (e.matches('#del,#again,#gquit')) for (const f of buttons) { if (f == e || layer(e) != layer(f)) continue; const c = R(f), gap = Math.max(b.left - c.right, c.left - b.right, b.top - c.bottom, c.top - b.bottom); if (gap < 7.9) say('too close', e, `${n1(gap)} px from ${name(f)}`); }
  }

  // The practice grid
  const cells = [...document.querySelectorAll('#sheet .c')].filter(seen), sheet = document.getElementById('sheet');
  if (cells.length) {
    const s = cs(sheet), room = R(sheet).width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), wide = R(cells[0]).width, rows = new Map;
    for (const c of cells) { const k = Math.round(R(c).top); if (!rows.has(k)) rows.set(k, []); rows.get(k).push(c); }
    for (const c of cells) { const b = R(c.querySelector('b')); if (Math.abs(b.width - 1 - b.height) > 1.1) { say('square not square', c, `${n1(b.width - 1)} x ${n1(b.height)}`); break; } }
    const full = Math.max(...[...rows.values()].map(r => r.length)), fit = Math.floor((room + 1.5) / wide);
    if (rows.size > 1 && !sheet.querySelector('.br') && full < fit) say('one square too few on each line', sheet, `${full} of ${fit}, ${n1(fit * wide - room)} px missing`);
    if (wide * 5 > room) say('fewer than five squares on a line', sheet, `${n1(wide)} in ${n1(room)}`);
    let gap = 99, who = '';
    const read = c => { const i = c.querySelector('i'), t = i.firstChild; if (!t || cs(i).visibility == 'hidden') return null; const r = document.createRange(); r.selectNodeContents(t); return R(r); };
    for (const row of rows.values()) for (let i = 0; i + 1 < row.length; i++) { const a = read(row[i]), b = read(row[i + 1]); if (a && b && a.width && b.width && b.left - a.right < gap) { gap = b.left - a.right; who = row[i].querySelector('i').textContent + ' ' + row[i + 1].querySelector('i').textContent; } }
    if (gap < 1.5) say('pinyin touches', sheet, `${who} ${n1(gap)} px`);
  }

  // The typing bar and the current square
  const bar = document.getElementById('bar'), now = document.querySelector('#sheet .c.now'), pop = document.getElementById('pop'), v = visualViewport, end = v.offsetTop + v.height;
  if (seen(bar)) {
    const b = R(bar), h = document.getElementById('box'), box = R(h);
    if (v.height <= 500 && b.height > .405 * v.height) say('typing bar too high', bar, `${Math.round(b.height)} of ${Math.round(v.height)}`);
    if (now && !seen(pop)) { const c = R(now.querySelector('b')); if (c.top < v.offsetTop - 1 || c.bottom > Math.min(b.top, end) + 1) say('current square hidden', sheet, `${n1(c.top)} to ${n1(c.bottom)}, free: ${n1(v.offsetTop)} to ${n1(b.top)}`); }
    if (box.bottom > end + 1 || box.top < v.offsetTop) say('typing field hidden', bar, `${n1(box.top)} to ${n1(box.bottom)} of ${n1(end)}`);
    const g = Object.assign(document.createElement('canvas').getContext('2d'), { font: `${getComputedStyle(h, '::placeholder').fontSize} ${cs(h).fontFamily}` }), need = g.measureText(h.placeholder).width, free = h.clientWidth - parseFloat(cs(h).paddingLeft) * 2;
    if (need > free) say('text cut off', h, `“${h.placeholder}” ${n1(need - free)} px`);
  }
  if (seen(pop)) { const b = R(pop); if (b.left < 0 || b.right > W + .5 || b.top < 0 || b.bottom > end + .5) say('pop-up outside the screen', pop, `${n1(b.left)},${n1(b.top)} to ${n1(b.right)},${n1(b.bottom)} in ${W} x ${n1(end)}`); }

  // Rows that scroll sideways: a side that fades out, a card that is cut, or that reaches the edge of the screen, or a scroll bar, shows that there is more
  for (const e of document.querySelectorAll('#list,#areas,.seg')) if (seen(e) && scrolls(cs(e).overflowX) && e.scrollWidth > e.clientWidth + 1 && e.offsetHeight - e.clientHeight < 5) {
    const b = R(e), kids = [...e.children].map(R), faded = side => getComputedStyle(e).getPropertyValue(side).trim() == 'transparent', more = [e.scrollLeft > 2 && !faded('--a') && [b.left, 'left'], e.scrollLeft < e.scrollWidth - e.clientWidth - 2 && !faded('--b') && [b.right, 'right']].filter(Boolean);
    if (more.length && !more.some(([x]) => kids.some(k => k.left < x - 10 && k.right > x + 6 || (x < 1 || x > W - 1) && k.left < x + 8 && k.right > x - 8))) say('no sign that the row scrolls', e, more.map(m => m[1]).join(' and '));
  }

  // Notch: words and buttons stay out of it
  if (o.notch) for (const x of [...texts.map(x => ({ e: x.e, l: Math.min(...x.lines.map(b => b.left)), r: Math.max(...x.lines.map(b => b.right)) })), ...buttons.map(e => ({ e, l: R(e).left, r: R(e).right }))])
    if (!x.e.closest('#list,.g-choice') && (x.l < o.notch.left - 1 || x.r > W - o.notch.right + 1)) say('in the notch', x.e, `${n1(x.l)} to ${n1(x.r)}`);
  if (o.notch && seen(bar) && R(document.getElementById('box')).bottom > H - o.notch.bottom) say('in the notch', bar);

  // Contrast, WCAG AA
  if (o.colour) {
    const rgb = s => { const m = s.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m[3] ?? 1]; };
    const mix = (a, b, k) => [0, 1, 2].map(i => a[i] * k + b[i] * (1 - k)), lum = c => { const [r, g, b] = c.map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
    const under = e => { const list = []; for (let a = e; a; a = a.parentElement) { const c = rgb(cs(a).backgroundColor); if (c[3] > 0) { list.push(c); if (c[3] == 1) break; } } let c = o.colour == 'dark' ? [18, 18, 18] : [255, 255, 255]; for (const x of list.reverse()) c = mix(x, c, x[3]); return c; };
    const ratio = (e, colour) => { let k = 1; for (let a = e; a; a = a.parentElement) k *= +cs(a).opacity; const b = under(e), c = rgb(colour), f = mix(c, b, c[3] * k), [x, y] = [lum(f), lum(b)].sort((a, b) => b - a); return (x + .05) / (y + .05); };
    for (const { e, size } of texts) {
      if (e.closest('button:disabled,.g-cover')) continue;
      const need = size >= 24 || size >= 18.6 && +cs(e).fontWeight >= 700 ? 3 : 4.5, r = ratio(e, cs(e).color);
      if (r < need - .02) say(`pale text, ${o.colour}`, e, `${n1(r)} instead of ${need}`);
    }
    for (const e of buttons) if (e.placeholder) { const r = ratio(e, getComputedStyle(e, '::placeholder').color); if (r < 4.48) say(`pale text, ${o.colour}`, e, `placeholder ${n1(r)}`); }
  }
  return out;
};

// ---------- the sweep
const NAMES = Object.keys(SCREENS).filter(n => !only.length || only.some(o => n.includes(o))), also = n => !only.length || only.some(o => n.includes(o));
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, LAPTOP = { viewport: { width: 1280, height: 720 } };
const faults = new Map, errors = []; let looks = 0, count = 0, browser;
const book = (screen, found) => { for (const [where, list] of found) { looks++; for (const [kind, e, more] of list) { count++; const k = `${kind}|${screen}|${e}`, f = faults.get(k) || { kind, screen, e, more, at: [] }; if (!f.at.includes(where)) f.at.push(where); faults.set(k, f); } } };

async function open(options, S, { frame = true, before } = {}) {
  const c = await browser.newContext({ reducedMotion: S.moves ? 'no-preference' : 'reduce', ...options }), p = await c.newPage();
  p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(e.message));
  await p.addInitScript(([st, pages]) => { try { if (st) localStorage.setItem('hanzi-typing-v1', JSON.stringify(st)); if (pages) localStorage.setItem('hanzi-typing-pages', JSON.stringify(pages)); } catch {} }, [S.seed, S.pages]);
  await p.addInitScript({ content: `window.look = ${look}; (${inside})();` }); if (before) await p.addInitScript(before);
  let f = p;
  if (frame) {
    await p.goto(new URL('/a-page-for-the-frame', url).href);
    await p.evaluate(([src, v]) => new Promise(ok => { document.documentElement.innerHTML = '<body style="margin:0"><iframe style="border:0;display:block"></iframe>'; const f = document.querySelector('iframe'); f.style.width = v.width + 'px'; f.style.height = v.height + 'px'; f.onload = ok; f.src = src; }), [url, options.viewport]);
    f = p.frames()[1];
  } else await p.goto(url);
  await f.evaluate(() => document.fonts.ready); if (spoil) await f.addStyleTag({ content: SPOIL });
  if (S.go) await S.go(f);
  return [f, p, c];
}
const run = (f, sizes, o, each) => f.evaluate(([sizes, o, each]) => T.around(sizes, o, each), [sizes, o, each]);

async function screen(name, touch) {
  const S = SCREENS[name], at = touch ? [390, 844] : [1280, 720], big = touch ? [360, 640] : [1280, 720], fits = list => list.filter(s => !S.most || s[0] <= S.most);
  if (!touch && S.most) return;
  const [f, p, c] = await open(touch ? PHONE : LAPTOP, S), note = (list, more) => list.map(([w, l]) => [w + more, l]);
  book(name, await run(f, fits(touch ? [...TOUCH, ...EDGES] : MOUSE), { touch }, S.each));
  book(name, note(await run(f, [at], { touch, colour: 'light' }, S.each), ''));
  await p.emulateMedia({ colorScheme: 'dark' }); book(name, note(await run(f, [at], { touch, colour: 'dark' }, S.each), ' dark')); await p.emulateMedia({ colorScheme: 'light' });
  // Larger text: the setting in the browser (root font size), then all text 130 and 200 %
  for (const px of [20, 24, 32]) { await f.evaluate(px => document.documentElement.style.fontSize = px + 'px', px); book(name, note(await run(f, [big], { touch }, S.each), ` browser text ${px}`)); }
  await f.evaluate(() => document.documentElement.style.fontSize = '');
  if (!S.each && !S.moves) for (const k of [1.3, 2]) { await f.evaluate(([k, s]) => { T.size(...s); T.text(k); }, [k, big]); book(name, note(await run(f, [big], { touch }), ` text ${k * 100} %`)); }
  await c.close();
}
// Screen scale of Windows laptops and phones: the grid must stay even
async function scale(name, k) {
  const [f, , c] = await open({ ...LAPTOP, deviceScaleFactor: k }, SCREENS[name]);
  book(name, await run(f, [[1280, 720], [1366, 768], [1024, 768], [853, 683], [390, 844], [360, 640]].map(([w, h]) => [w, h, 0, `${w}x${h} at scale ${k}`]), {})); await c.close();
}
// Phones with a notch. Only a whole page can have one, so not in a frame
async function notch(name) {
  const [f, p, c] = await open(PHONE, SCREENS[name], { frame: false }), s = await c.newCDPSession(p);
  for (const [w, h, insets] of NOTCH) { await s.send('Emulation.setSafeAreaInsetsOverride', { insets }); await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(150); book(name, [[`${w}x${h} notch`, await f.evaluate(o => look(o), { touch: true, notch: insets })]]); }
  await c.close();
}
// The phone keyboard is open: Android makes the window smaller, an iPhone only the visible part of it
async function keyboard(apple, seed) {
  const name = `keyboard ${apple ? 'iPhone' : 'Android'}, text ${seed.size || 0}${seed.pinyin ? ', pinyin' : ''}`, [f, , c] = await open(PHONE, { seed }, { before: apple && iphone });
  const sizes = KEYS.filter(([w, h]) => !apple || w < 800 && h < 380);
  for (const place of ['first', 'last', 'wrong']) {
    await f.evaluate(place => { if (place == 'last') T.input(T.han().slice(0, -2).join('')); if (place == 'wrong') T.input('嗯'); }, place);
    book(name, (await run(f, sizes.map(([w, h]) => [w, h, apple ? 340 : 0, `${w}x${h} ${place}`]), { touch: true })).map(([w, l]) => [w, l.filter(x => /typing|current|wide|outside|overlap|cut/.test(x[0]))]));
  }
  await c.close();
}
// Nothing may move while the student types
async function still(w, h, touch) {
  const [f, , c] = await open({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch }, {});
  book('typing', await f.evaluate(([w, h]) => {
    T.size(w, h);
    const where = () => { const r = s => document.querySelector(s).getBoundingClientRect(), bar = r('#bar'); return { 'bar height': bar.height, 'field in the bar': r('#box').top - bar.top, 'field width': r('#box').width, 'sheet on the page': r('#sheet .c').top + scrollY, ...Object.fromEntries([...document.querySelectorAll('.nums span')].map(s => [s.querySelector('b').id, s.querySelector('b').getBoundingClientRect()]).map(([id, s]) => ['#' + id, s.width ? s.right : null])) }; };
    let was = where(); const list = [];
    const type = (what, f) => { f(); const is = where(); for (const k in is) { if (is[k] == null) is[k] = was[k]; else if (was[k] != null && Math.abs(is[k] - was[k]) > 1.5) list.push(['jumps while typing', k, `${what}: ${Math.round(is[k] - was[k])} px`]); } was = is; };
    type('first character', () => T.input(T.han()[0])); type('a wrong character', () => T.input('嗯')); type('right again', () => { T.input(''); T.input(T.han()[1]); });
    type('ten in a row', () => T.input(T.han().slice(2, 13).join(''))); type('a hint', () => T.click('#hint'));
    return [[`${w}x${h}`, list]];
  }, [w, h])); await c.close();
}
// Pictures, for people to look at
async function pictures(name) {
  const S = SCREENS[name], own = flag('sizes');
  for (const touch of [true, false]) {
    const list = LOOK.filter(s => (s[0] < 1200) == touch && (!S.most || s[0] <= S.most)); if (!list.length) continue;
    const [f, p, c] = await open(touch ? PHONE : LAPTOP, S, { frame: false }), snap = async (w, h, more = '') => { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(120); if (S.each) { await T(f, ...S.each); await p.waitForTimeout(60); } await p.screenshot({ path: `${shots}/${name}-${w}x${h}${more}.png` }); };
    for (const s of list) await snap(...s);
    if (!own) { await p.emulateMedia({ colorScheme: 'dark' }); await snap(...(touch ? [390, 844] : [1280, 720]), '-dark'); await p.emulateMedia({ colorScheme: 'light' }); if (!S.each && !S.moves) { await T(f, 'text', 2); await snap(...(touch ? [360, 640] : [1280, 720]), '-text200'); } }
    await c.close();
  }
}

(async () => {
  const began = Date.now(), type = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2' }, jobs = [];
  const server = url ? null : http.createServer((q, r) => fs.readFile(path.join(root, path.normalize(decodeURIComponent(q.url.split(/[?#]/)[0]))), (e, d) => { const t = type[q.url.split('.').pop()]; r.writeHead(e ? 404 : 200, { 'content-type': (t || 'text/html') + ';charset=utf-8' }); r.end(e ? 'none' : d); }));
  if (server) { await new Promise(ok => server.listen(0, '127.0.0.1', ok)); url = `http://127.0.0.1:${server.address().port}/index.html`; }
  browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
  if (shots) for (const n of NAMES) jobs.push([n, () => pictures(n)]);
  else {
    for (const n of NAMES) jobs.push([n, () => screen(n, true)], [n, () => screen(n, false)]);
    if (also('keyboard')) for (const i of [false, true]) for (const s of [{ id: '1-1' }, { id: '6-6', pinyin: true }, { id: '6-6', pinyin: true, size: 2 }]) jobs.push(['keyboard', () => keyboard(i, s)]);
    if (also('typing')) for (const s of [[320, 568, true], [360, 640, true], [390, 844, true], [390, 300, true], [844, 390, true], [768, 1024, true], [1280, 720, false], [1920, 1080, false]]) jobs.push(['typing', () => still(...s)]);
    if (also('scale')) for (const k of [1.25, 1.5, 2, 3]) for (const n of ['pinyin', 'me']) jobs.push([n, () => scale(n, k)]);
    for (const n of ['pinyin', 'options', 'five', 'photo', 'games', 'rain', 'stack', 'same', 'me']) if (NAMES.includes(n)) jobs.push([n, () => notch(n)]);
  }
  const work = async () => { for (let j; j = jobs.shift();) try { await j[1](); } catch (e) { errors.push(j[0] + ': ' + e.message.split('\n').slice(0, 2).join(' ')); } };
  await Promise.all([...Array(5)].map(work));
  await browser.close(); if (server) server.close();

  // The same element in several screens is one line
  const lines = new Map; for (const f of [...faults.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.e.localeCompare(b.e) || b.at.length - a.at.length)) { const k = f.kind + '|' + f.e, l = lines.get(k) || { ...f, screens: [], all: new Set }; l.screens.push(f.screen); f.at.forEach(a => l.all.add(a)); lines.set(k, l); }
  for (const l of lines.values()) { const at = [...l.all]; console.log(`${l.kind}: ${l.e} ${l.more}\n    in ${l.screens.slice(0, 5).join(', ')}${l.screens.length > 5 ? ` and ${l.screens.length - 5} more` : ''}; at ${at.slice(0, 7).join(', ')}${at.length > 7 ? ` and ${at.length - 7} more` : ''}`); }
  for (const e of new Set(errors)) console.log('error: ' + e);
  console.log(`${NAMES.length} screens, ${looks} looks, ${count} faults (${lines.size} different), ${errors.length} errors, ${Math.round((Date.now() - began) / 1000)} s`);
  process.exitCode = count || errors.length ? 1 : 0;
})();
