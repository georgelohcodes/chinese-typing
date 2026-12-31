// The screens: lists, typing sheet, photo page, games, progress. Typing rules are in engine.js, text work in lesson.js,
// points and seals in progress.js. Keep the function wrapper: Safari 16 cannot run this file in a bare block.
(() => {
const { Typer, score, drill, HAN, gaps, results, updateBook, review } = Engine;
// This page opened from the saved copy, and a new release was saved meanwhile: show it now, but never once the student has begun.
// It stands here, in the first script, because offline.js comes so late that the signal can be over.
try {
  if (navigator.serviceWorker && navigator.serviceWorker.controller) {
    let begun = false; for (const n of ['pointerdown', 'keydown', 'input']) addEventListener(n, () => begun = true, { capture: true, once: true });
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!begun) location.reload(); }, { once: true });
  }
} catch {}
const $ = id => document.getElementById(id);
// Rows that scroll sideways fade out at the side where there is more
for (const id of ['areas']) {
  const e = $(id), look = () => { e.classList.toggle('before', e.scrollLeft > 2); e.classList.toggle('after', e.scrollLeft < e.scrollWidth - e.clientWidth - 2); };
  e.addEventListener('scroll', look, { passive: true }); new ResizeObserver(look).observe(e); new MutationObserver(look).observe(e, { childList: true });
}
const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const press = (e, on) => { e.setAttribute('aria-pressed', !!on); return e; };
const sr = textContent => el('span', { className: 'sr', textContent });        // words for screen readers only
// New buttons in a group: the keyboard focus stays at the same place
function fill(box, ...kids) {
  const at = [...box.querySelectorAll('button')].indexOf(document.activeElement); box.replaceChildren(...kids);
  const b = at >= 0 && box.querySelectorAll('button')[at]; if (b) b.focus({ preventScroll: true });
}
// The button that was pressed is gone: the keyboard goes on here
function land(e) { const a = document.activeElement; if (!a || a == document.body || !a.getClientRects().length) e.focus({ preventScroll: true }); }
const isObj = o => !!o && typeof o == 'object' && !Array.isArray(o);
const LEVELS = [1, 2, 3, 4, 5, 6, 7], levelName = l => l > 6 ? '7–9' : String(l);      // the syllabus has one list for 7 to 9
const plural = (n, word) => n.toLocaleString('en') + ' ' + word + (n == 1 ? '' : 's');

// The word lists, the pinyin tool, the games and the photo reader come after this file, so that the first passage is on screen early
// A tap before that is answered at once with "Loading", and done as soon as it can be
const ready = fn => {
  if (document.readyState == 'complete') return fn();
  if (!document.querySelector('.busy')) document.body.append(el('div', { className: 'busy', textContent: 'Loading…' })); document.querySelector('.busy').setAttribute('role', 'status');
  addEventListener('load', () => { for (const b of document.querySelectorAll('.busy')) b.remove(); fn(); }, { once: true });
};
// For all that needs Lesson. On a bad connection its files can be missing
const withWords = fn => ready(() => {
  if (window.Lesson) return fn();
  st.ex = 'copy'; P ? menus() : load(/^my/.test(st.id) ? '1-1' : st.id);
  alert('Part of this site did not load. Check your internet and open the page again.');
});
// Five times as big as the rest, so the browser is told of them only now: on a slow line they would hold up the first passage
document.addEventListener('DOMContentLoaded', () => { for (const s of document.querySelectorAll('script[type=later]')) document.body.append(el('script', { src: s.src, async: false })); });

// ---------- saved on this device
const KEY = 'hanzi-typing-v1', PAGES = 'hanzi-typing-pages';
const FAST = 500;                            // characters a minute: more is speech or a paste, not typing
const EX = { copy: 'Copy it', gaps: 'Fill the gaps', recall: 'From pinyin' }, ORDER = Object.keys(EX);
const fetchSaved = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
const wholeNumbers = o => Object.fromEntries(Object.entries(isObj(o) ? o : {}).filter(([, v]) => Number.isInteger(v) && v > 0));
// Any saved data, old or damaged, becomes something the page can use
function tidy(o) {
  o = isObj(o) ? o : {};
  return {
    id: typeof o.id == 'string' ? o.id : '1-1', ex: ORDER.includes(o.ex) ? o.ex : 'copy', size: [0, 1, 2].includes(o.size) ? o.size : 0,
    letters: !!o.letters, pinyin: !!o.pinyin, peek: typeof o.peek == 'boolean' ? o.peek : null, aloud: !!o.aloud, sound: o.sound !== false,
    mode: ['speak', 'both'].includes(o.mode) ? o.mode : 'type', words: Progress.cleanWords(o.words),
    best: Object.fromEntries(Object.entries(wholeNumbers(o.best)).filter(([, v]) => v <= FAST)), book: updateBook(o.book, []), runs: (Array.isArray(o.runs) ? o.runs : [o.run]).filter(r => isObj(r) && typeof r.id == 'string' && ORDER.includes(r.ex)).slice(-100), game: Progress.clean(o.game),
    later: !!o.later,                               // does not want an account now
    met: !!o.met,                                   // has answered the first question
    from: [...LEVELS, 'mine', 'book'].includes(o.from) ? o.from : 0, top: wholeNumbers(o.top)
  };
}
// No title: the first words of the first line, without the name of the speaker
const opening = text => {
  const line = text.split('\n').map(l => l.replace(/^[^：:]{1,6}[：:]\s*/, '').replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '')).find(l => HAN.test(l)) || text.replace(/\P{Script=Han}/gu, '');
  return [...line].length < 11 ? line : (/^.{4,10}?(?=[，。！？、；：,.!?;:])/u.exec(line) || [[...line].slice(0, 10).join('') + '…'])[0];
};
// A title is one line without invisible characters
const nameOf = (title, text) => [...(typeof title == 'string' ? title : '').replace(/\s+/g, ' ').replace(/\p{C}/gu, '').trim()].slice(0, 30).join('') || opening(text);
function tidyPages(list) {
  const ids = new Set;
  return (Array.isArray(list) ? list : []).filter(p => isObj(p) && /^my\d+$/.test(p.id) && typeof p.text == 'string' && HAN.test(p.text) && !ids.has(p.id) && ids.add(p.id))
    .map(p => ({ id: p.id, title: nameOf(p.title, p.text), text: p.text, n: Number.isInteger(p.n) ? Math.min(8, Math.max(1, p.n)) : 1 }));
}
let st = tidy(fetchSaved(KEY)), pages = tidyPages(fetchSaved(PAGES));
let kept = true;
const save = () => { kept = store(KEY, st); if (window.Account) Account.touch(); return kept; };
const bare = () => pages.map(({ id, title, text, n }) => ({ id, title, text, n }));       // without what is worked out from the text
const savePages = () => { const ok = store(PAGES, bare()); if (window.Account) Account.touch(); return ok; };

// ---------- what is open
let area = 'learn', level = 1, P = null, text = null, kind = 'page';   // kind: page, drill (words missed just now), book (all missed words)
let typer, only = null, round = 0, cells = [], composing = false, taken = 0, last = '', ms = 0, since = 0, race = 0, order = [];
let row = 0, longest = 0;                                              // characters right in a row, also from one exercise to the next
const mode = () => window.Speech && Speech.can && window.pinyinPro ? st.mode : 'type';       // type, speak, or both: read a sentence, then type it
const onlyCopy = () => st.letters || mode() != 'type';                 // a hidden character cannot be read aloud
const pinyinOn = () => kind == 'page' || st.peek == null ? st.pinyin : st.peek;
const exercise = () => onlyCopy() || kind == 'drill' ? 'copy' : kind == 'book' ? 'recall' : st.ex;
const now = () => performance.now();
const elapsed = () => ms + (since ? now() - since : 0);
const clock = m => { const s = Math.floor(m / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const go = () => { if (!since && !typer.done) since = now(); };
const pause = () => { ms = elapsed(); since = 0; };

function partsOf(page) {
  if (!page.parts) { page.title = Lesson.simple(page.title); page.parts = Lesson.make(page.text, page.title); page.n = page.parts.length; }      // an older version may have cut it differently
  return page.parts.map((p, i) => Object.assign(p, { id: page.id + '-' + (i + 1), page, title: page.title }));
}
function find(id) {
  const own = /^(my\d+)-(\d+)$/.exec(id);
  if (!own) return PASSAGES.find(p => p.id == id);
  const page = pages.find(p => p.id == own[1]), parts = page ? partsOf(page) : [];
  return parts[own[2] - 1] || parts[parts.length - 1];
}

// ---------- top of the page
function starRow(n) {
  const s = el('span', { className: 'stars' }, ...[1, 2, 3, 4, 5].map(i => el('i', { className: i <= n ? 'on' : '' })));
  s.setAttribute('role', 'img'); s.setAttribute('aria-label', n + ' of 5 stars');
  return s;
}
const seal = (zh, more = '') => el('span', { className: `seal n${[...zh].length} ${more}`, lang: 'zh-Hans' }, ...[...zh].map(c => el('span', { textContent: c })));
const zh = textContent => ({ textContent, lang: 'zh-Hans' });
const starsOf = id => st.game.stars[id] || [0, 0, 0];
const sum = list => list.reduce((a, b) => a + b, 0);
const P0 = id => /^my/.test(id);                 // an own page
function card(id, title, sub, on, act) {
  const n = id ? sum(starsOf(id)) : 0, b = press(el('button', { onclick: act }, el('b', id ? { ...zh(title), title: sub } : { textContent: title }), id ? P0(id) ? sr(`, ${sub}, `) : el('span', { className: 'en', textContent: ' ' + sub + ' ' }) : ' ', !id ? el('span', {}, sub) : n ? el('span', {}, el('i', { className: 'star on' }), n + ' of 15') : '', id && n ? sr(' stars') : ''), on);
  if (id) b.dataset.id = id;
  return b;
}
// Words for today: missed ones first, then those whose day has come
const SET = 12;                                  // words in one review
const toReview = () => [...new Set([...Object.keys(st.book), ...Progress.due(st.words)])];
function menus() {
  const missed = toReview().length, G = st.game, today = Progress.day(Date.now()), got = G.days[today] ? G.days[today].p : 0, days = Progress.streak(G.days, today);
  $('status').replaceChildren(seal(Progress.rank(G.points).zh), el('span', {}, el('b', { textContent: G.points.toLocaleString('en') }), G.points == 1 ? ' point' : ' points'),
    ...(days ? [el('span', {}, el('b', { textContent: days }), days == 1 ? ' day' : ' days')] : []), el('span', { className: 'today', textContent: got >= G.goal ? 'Goal reached today' : `${got} of ${G.goal} today` }));
  $('status').style.setProperty('--p', Math.min(100, 100 * got / G.goal) + '%');
  $('status').hidden = !G.done;                   // nothing to show yet
  press($('sound'), st.sound);
  const areas = [['learn', 'Learn'], ['mine', mineName()], ['book', 'Review' + (missed ? ' ' + (missed > SET ? SET + '+' : missed) : '')], ...(window.Games ? [['games', 'Games']] : []), ['me', 'Progress']];
  fill($('areas'), ...areas.map(([a, name]) => { const b = press(el('button', { textContent: name, onclick: () => openArea(a) }), a == area); b.dataset.area = a; return b; }));
  $('levels').hidden = $('go').hidden = area == 'mine'; $('homeh').hidden = area != 'mine'; if (area == 'mine') $('hi').hidden = $('warm').hidden = $('keep').hidden = true;
  fill($('levels'), el('span', { textContent: 'HSK' }), ...LEVELS.map(l => {
    const b = press(el('button', { textContent: levelName(l), onclick: () => { level = l; menus(); } }), l == level), list = PASSAGES.filter(p => p.level == l), n = sum(list.map(p => sum(starsOf(p.id)))), all = list.length * 15;
    b.dataset.area = l; b.setAttribute('aria-label', `HSK ${levelName(l)}, ${n} of ${all} stars`); b.style.setProperty('--p', 100 * n / (all || 1) + '%'); return b;
  }));
  const open = kind == 'page' && P ? P.id : '';
  let items = [];
  if (area == 'mine') {
    items = [card('', 'Add a page', 'photo or text', !$('add').hidden, () => addPage())];
    for (const p of pages) for (let i = 1; i <= p.n; i++) { const id = p.id + '-' + i; items.push(card(id, p.title + (p.n > 1 ? ' ' + i : ''), 'my page', id == open, () => practise(id))); }
  } else if (area == 'learn') items = PASSAGES.filter(p => p.level == level).map(p => card(p.id, p.title, p.titleEn, p.id == open, () => practise(p.id)));
  fill($('list'), ...items); $('list').hidden = !items.length;
  if (P && area == 'learn') today1();
  for (const b of $('mode').querySelectorAll('[data-mode]')) press(b, b.dataset.mode == st.mode);
  if ($('work').hidden || kind == 'page' && !P) return;      // still loading

  const page = kind == 'page', ex = exercise(), mine = page ? starsOf(P.id) : [];
  for (const [id, v] of [['hanzi', !st.letters], ['letters', st.letters], ['pinyin', st.pinyin], ['aloud', st.aloud]]) press($(id), v);
  for (const b of document.querySelectorAll('.sizes button')) press(b, b.dataset.size == st.size);
  $('aloud').hidden = mode() != 'type' || !Sound.voice();      // the microphone would hear it
  $('exercises').hidden = !page || onlyCopy();      // only what works now: a choice of one is no choice
  fill($('exercises'), ...ORDER.map((k, i) => { const b = press(el('button', { onclick: () => setExercise(k) }, EX[k], mine[i] ? starRow(mine[i]) : ''), k == ex); b.dataset.ex = k; return b; }));
  $('need').hidden = !st.letters || !page || mode() != 'type';
  $('work').dataset.mode = mode();
  document.documentElement.dataset.size = st.size;
  // Missed words: try first, then look. The button stands above the words and remembers its own answer
  const asks = !page && ex != 'recall'; $('pinyin').hidden = !page; $('pinyin').closest('.opt').hidden = !page && $('aloud').hidden; $('peek').hidden = !asks; $('peek').textContent = pinyinOn() ? 'Hide pinyin' : 'Show pinyin';
  $('sheet').className = pinyinOn() ? 'py' : '';
}
// ---------- the top of the home screen: one line about the student's days, one big button, at most one small one
const daysAway = (days, today) => { const last = Object.keys(days).sort().pop(); return last ? Math.round((new Date(today + 'T12:00') - new Date(last + 'T12:00')) / 864e5) : 0; };
function today1() {
  const G = st.game, today = Progress.day(Date.now()), days = Progress.streak(G.days, today), did = G.days[today], got = did ? did.p : 0, due = Math.min(SET, toReview().length), words = plural(due, 'word');
  const back = !did && daysAway(G.days, today) > 3, warm = back && due > 2, next = nextUp(), review = () => openArea('book');
  $('hi').hidden = !G.done;
  if (G.done) {
    const say = back ? `Welcome back, ${Progress.rank(G.points).zh}! Your points and stars are all still here.` : did ? got < G.goal ? `${plural(G.goal - got, 'point')} to today’s goal.` : days > 1 ? `Goal reached. ${plural(days, 'day')} in a row.` : 'Day 1 is done. Come back tomorrow for day 2.'
      : days ? `One exercise makes it ${plural(days + 1, 'day')} in a row.` : 'One exercise today starts a new row of days.';
    let key = today; const week = []; for (let i = 0; i < 7; i++, key = Progress.before(key)) week.unshift(el('i', { className: (G.days[key] ? 'on' : '') + (i ? '' : ' today') }));
    const w = el('span', { className: 'week' }, ...week); w.setAttribute('role', 'img'); w.setAttribute('aria-label', `Practised on ${week.filter(x => x.classList.contains('on')).length} of the last 7 days`);
    $('hi').replaceChildren(el('p', { textContent: say }), w);
  }
  const hero = (title, sub, act, text) => { fill($('go'), el('span', {}, el('b', title), el('small', { textContent: sub })), el('span', { className: 'cta', textContent: text })); $('go').onclick = act; };
  const work = homeworkOpen(), more = work.slice(1, 5);
  $('hw').hidden = !more.length; $('hw').replaceChildren(...more.map(h => el('button', { onclick: () => openHomework(h) }, el('b', zh(h.title)), el('span', { textContent: `Homework, ${dueText(h.due)}` }))));
  if (work[0]) hero(zh(work[0].title), `Homework for ${work[0].class_name}, ${dueText(work[0].due)}${work[0].ex ? '. ' + EX[ORDER[work[0].ex]] : ''}${work[0].n > 1 ? `. Part ${partOf(work[0])} of ${work[0].n}` : ''}`, () => openHomework(work[0]), 'Start');
  else if (warm) hero({ textContent: 'Warm up' }, words + ' you have met before', review, 'Start');
  else if (next) {
    const ex = exFor(next), on = !!lastRun(next.id);
    hero(zh(next.title), (next.level != level ? `HSK ${levelName(next.level)}. ` : '') + next.titleEn + (ex != 'copy' ? '. ' + EX[ex] : '') + (!on && starsOf(next.id)[ORDER.indexOf(ex)] ? '. Once more' : ''), () => practise(next.id, ex), on ? 'Continue' : 'Start');
  } else hero({ textContent: 'You have every star' }, 'Now a page from your own book', addPage, 'Add a page');
  $('warm').hidden = warm && !work.length || due < 5; $('warm').textContent = 'Review ' + words; $('warm').onclick = review;
  // An iPhone: Safari can delete what a site has saved after a week without a visit, an app on the home screen has its own count
  const join = G.done && window.Account && !Account.me && !young() && !st.later;
  const add = !join && G.done && Object.keys(G.days).length < 4 && window.Offline && Offline.canInstall && Offline.canInstall();
  $('keep').hidden = !add && !join;
  if (join) $('keep').replaceChildren(el('button', { textContent: 'Keep your progress on every device', onclick: () => openAccount() }));
  if (add == 'steps') $('keep').textContent = 'Keep your progress: tap Share, then Add to Home Screen. Safari can delete it after 7 days without a visit.';
  else if (add) $('keep').replaceChildren(el('button', { textContent: 'Install as an app', onclick: async () => { await Offline.install(); menus(); } }));
}
// ---------- homework, the student's side
const homeworkAll = () => window.Account && Account.me && Account.me.homework || [];
const homeworkOpen = () => homeworkAll().filter(h => h.parts.length < h.n);
const partOf = h => { for (let i = 1; i <= h.n; i++) if (!h.parts.includes(i)) return i; return 1; };
const dayName = (d, long) => new Date(d + 'T12:00').toLocaleDateString('en-GB', long ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' });
const dueText = d => { const n = Math.round((new Date(d + 'T12:00') - new Date(Progress.day(Date.now()) + 'T12:00')) / 864e5); return n < 0 ? 'late' : n == 0 ? 'due today' : n == 1 ? 'due tomorrow' : 'due ' + dayName(d); };
// A teacher's text becomes a page of the student's own, so it can be typed again later
function openHomework(h) {
  if (h.body && !window.Lesson) return withWords(() => openHomework(h));
  let id = h.ref; if (h.body) { const body = Lesson.clean(h.body), page = pages.find(p => p.text == body) || putPage(h.title, body); if (!page) return; partsOf(page); id = `${page.id}-${Math.min(partOf(h), page.n)}`; }
  st.ex = ORDER[h.ex]; if (!h.ex) return practise(id, 'copy');
  st.letters = false; st.mode = 'type'; save(); load(id); focusBox();
}
// After an exercise: is it homework? Gives a line for the student
function handIn(ex, a) {
  let say = ''; const own = P.own && +P.id.split('-')[1];
  for (const h of homeworkAll()) {
    if (h.ex != ex || (h.body ? !own || P.page.text != Lesson.clean(h.body) : h.ref != P.id)) continue;
    const part = own || 1, had = h.parts.length; Account.hand({ homework: h.id, part, a, day: Progress.day(Date.now()) }); const left = h.n - new Set([...h.parts, part]).size;
    if (had < h.n) say = left ? `Homework: ${plural(left, 'more part')} to go. ` : 'Homework done. ';
  }
  return say;
}
// The exercise to do next with a passage: the first without a star, else the one with the fewest
// Half-done exercises: one place for each text and exercise, the newest at the end
const lastRun = id => st.runs.filter(r => r.id == id && (!onlyCopy() || r.ex == 'copy')).at(-1);
const dropRun = (id, ex) => { st.runs = st.runs.filter(r => r.id != id || r.ex != ex); };
const exFor = p => { const n = starsOf(p.id), r = lastRun(p.id); if (r) return r.ex; return onlyCopy() ? 'copy' : ORDER[n.indexOf(Math.min(...n))]; };
const full = p => onlyCopy() ? starsOf(p.id)[0] > 4 : sum(starsOf(p.id)) > 14;
// The passage after this one, see nextText. When all is done: one that can still get stars, near this level
const following = (id, l) => Progress.nextText(PASSAGES, st.game, { id, level: l, copy: onlyCopy() }) || [...PASSAGES].sort((a, b) => (b.level >= l) - (a.level >= l) || (a.level < l ? b.level - a.level : 0)).find(p => p.id != id && !full(p));
// A weak text that was opened again but not done yet
const weakOpen = id => !Progress.firm(st.game, id, onlyCopy()) && (st.game.log.at(-1) || {}).id != id;
// The passage behind the big button: the one the student is in, else the one after it
function nextUp() {
  if (P && !P.own && P.level == level && (lastRun(P.id) || !full(P) && starsOf(P.id).includes(0) && !onlyCopy() || !starsOf(P.id)[0] || weakOpen(P.id))) return P;
  return following(P && !P.own && P.level == level ? P.id : '', level) || PASSAGES.find(p => !full(p));
}
// The very first visit: one question that finds the level. No account, no form.
const FIRSTS = [['1', '我是学生，我在学中文。'], ['3', '以前我不会做饭，每天都在外面吃。'], ['5', '很多人害怕失败，因此宁可不开始，也不愿意冒险。'], ['7', '每当截止日期逼近，我就会不由自主地收拾起书桌来。']];
function welcome() {
  const pick = (l, isNew) => () => { st.met = true; st.pinyin = st.letters = isNew; st.id = l + '-1'; st.ex = 'copy'; level = +l; save(); practise(st.id); };
  $('lines').replaceChildren(el('button', { onclick: pick('1', true) }, el('b', { textContent: 'I am new to Chinese' }), el('span', { textContent: 'You see the pinyin and type it. Any keyboard works.' })),
    ...FIRSTS.map(([l, line]) => el('button', { onclick: pick(l, false) }, el('b', { textContent: line, lang: 'zh-Hans' }), el('span', { textContent: 'HSK ' + levelName(+l) }))));
  $('look').onclick = () => { st.met = true; save(); goHome('learn'); };
  view('welcome');
}
let up = false;                                  // the first screen is there
// Two places: the home screen to choose, and the practice screen with nothing but the text. The browser's Back leads home too.
const setPlace = at => { try { at ? sessionStorage.setItem('at', at) : sessionStorage.removeItem('at'); } catch {} };
const placed = () => { try { return sessionStorage.getItem('at') == 'work'; } catch { return false; } };
function goHome(a = P && P.own && area != 'book' ? 'mine' : 'learn') {
  if (a == 'mine' && !pages.length) return addPage();
  area = a; if (a == 'learn' && P && !P.own) level = P.level;
  view('home'); menus(); scrollTo(0, 0);
}
function leaveWork() { if (history.state && history.state.work) history.back(); else goHome(); }
function shutOptions() { $('opts').classList.remove('open'); $('options').setAttribute('aria-expanded', false); }
function view(name) {
  const work = name == 'work', alone = work || name == 'choose' || name == 'welcome' || name == 'account'; document.body.classList.toggle('focus', alone); setPlace(work ? 'work' : '');
  if (alone && $(name).hidden) { shutOptions(); scrollTo(0, 0); if (up && name != 'welcome' && !(history.state && history.state.work)) try { history.pushState({ work: 1 }, ''); } catch {} }
  stopGame(); if (name != 'work') hush(); if (name != 'work' && typer) { keepRun(); pause(); } for (const v of ['wait', 'welcome', 'account', 'home', 'choose', 'work', 'add', 'empty', 'play', 'teach', 'privacy', 'me']) $(v).hidden = v != name;
}
// The first passage of a level that still needs a star
const todo = l => { const list = PASSAGES.filter(p => p.level == l); return (list.find(p => !starsOf(p.id)[0]) || list[0]).id; };
function openArea(a) {
  if (!P && document.readyState != 'complete') return ready(() => openArea(a));      // after the start
  if ((a == 'mine' || a == 'games') && !window.Lesson) return withWords(() => openArea(a));
  if (a == 'mine') { pages.forEach(partsOf); unfinished() ? addPage() : goHome('mine'); }
  else if (a == 'book') toReview().length ? choose('Review', openBook, st.letters ? 'copy' : 'recall') : openBook();
  else if (a == 'games') openGames();
  else if (a == 'me') openMe();
  else goHome('learn');
  if (!$('work').hidden) focusBox();
}

// ---------- one exercise
function load(id) {
  keepRun();
  P = find(id) || PASSAGES[0]; st.id = P.id; area = P.own ? 'mine' : 'learn'; if (!P.own) level = P.level; kind = 'page'; round = 0;
  text = { chars: [...P.s], pinyin: P.p, words: P.w, alt: P.alt };
  view('work'); start();
}
function openWords(k, words) { kind = k; text = words; view('work'); start(); }
function openBook() {
  area = 'book';
  const words = review({ ...Object.fromEntries(Progress.due(st.words).map((z, i) => [z, { p: st.words[z].p, left: 2, n: 1, at: -1 - i }])), ...st.book });
  if (words.chars.length) return openWords('book', words);
  kind = 'book'; view('empty'); menus();
}
const wordAt = i => { const w = text.words[i]; return text.words.flatMap((v, j) => v == w ? [j] : []); };
const wordText = i => { const ix = wordAt(i); return [ix.map(j => text.chars[j]).join(''), ix.map(j => text.pinyin[j]).join('')]; };
const meaning = z => window.MEANINGS && window.Lesson && MEANINGS[Lesson.simple(z)] || '';
// Hide only words we know: names and rare words stay visible, and 他 她 它 sound the same.
function canHide() {
  if (kind != 'page') return text.chars.map(c => HAN.test(c));
  const key = [...(P.k || P.s)], word = {};
  text.words.forEach((w, i) => word[w] = (word[w] || '') + key[i]);
  return text.words.map((w, i) => HAN.test(text.chars[i]) && !/[他她它]/.test(word[w]) && Lesson.known(word[w]) > 0);
}
// anew: from the beginning. Else a run that was stopped in this passage and exercise goes on.
function start({ run = null, against = 0, anew = against > 0 } = {}) {
  const ex = exercise(), old = kind == 'page' && st.runs.find(r => r.id == P.id && r.ex == ex), back = !anew && !run && kind == 'page' && !!old && old.n == text.chars.length && Number.isInteger(old.pos) && old.pos > 0;
  if (back) round = Number.isInteger(old.round) ? old.round : 0;
  only = ex == 'copy' ? null : ex == 'gaps' ? gaps(kind == 'page' ? [...P.s] : text.chars, text.words, canHide(), round) : canHide();
  if (only && !only.includes(true)) only = null;
  typer = new Typer(text.chars, text.pinyin, st.letters, { only, alt: text.alt, same: kind == 'page' || !window.Lesson ? undefined : (a, b) => a == b || Lesson.simple(a) == Lesson.simple(b) });
  typer.ex = ex;                               // st.ex changes before this run is kept
  order = text.chars.flatMap((c, i) => typer.asked[i] ? [i] : []);
  ms = 0; since = 0; composing = false; taken = 0; longest = row; race = against;
  if (back && order.some(i => i >= old.pos)) run = old;
  if (run) { typer.pos = run.pos; typer.skip(); typer.misses = wholeNumbers(run.misses); typer.hints = isObj(run.hints) ? run.hints : {}; ms = Math.max(0, Number(run.ms) || 0); } else if (anew && kind == 'page') dropRun(P.id, ex);
  if (kind == 'page') save();
  read = new Set; tell = '';
  calm(); $('box').value = ''; $('end').hidden = $('stamp').hidden = true; $('bar').hidden = false; hidePop();
  menus(); about();
  $('sheet').replaceChildren(...text.chars.map((c, i) => c == '\n' ? el('div', { className: 'br' }) : el('div', { className: 'c' }, el('i', { textContent: text.pinyin[i] }), el('b', {}, el('span', { textContent: c })))));
  cells = [...$('sheet').children];
  cells.forEach((c, i) => c.dataset.i = i);
  const en = kind == 'page' && P.en;
  $('trans').hidden = !en; $('trans').open = false; $('en').textContent = en || '';
  paint();
  readAgain();
  if (back && run) $('msg').textContent = 'You stopped here. Go on, or restart.';
}
function about() {
  const a = $('hard'), name = $('name'); $('own').replaceChildren(); name.textContent = kind == 'drill' ? 'Missed words' : 'Review';
  if (kind == 'drill') return a.replaceChildren('The words you missed, three times each.');
  if (kind == 'book') return a.replaceChildren('Words you missed, and words that are due today. Each one comes back later and later, just before you forget it.');
  const chars = [...P.s], hard = P.hard.slice(0, 8).flatMap((k, n) => {
    const ix = P.w.flatMap((w, i) => w == k ? [i] : []), z = ix.map(i => chars[i]).join(''), en = meaning(z);
    return [n ? ', ' : 'New words: ', el('b', zh(z)), ' ' + ix.map(i => P.p[i]).join('') + (en ? ' (' + en.split(/[;,(]/)[0].trim() + ')' : '')];
  });
  const h = el('strong', zh(P.title)); h.setAttribute('role', 'heading'); h.setAttribute('aria-level', 2);
  name.replaceChildren(h, el('span', { textContent: ' ' + (P.own ? `About HSK ${levelName(P.level)}` : P.titleEn) }));
  a.replaceChildren(...(hard.length ? [...hard, '.'] : []));
  if (P.own) $('own').append(el('span', { className: 'own' }, el('button', { id: 'edit', textContent: 'Edit', onclick: () => editPage(P.page) }), el('button', { id: 'link', hidden: location.protocol == 'file:', textContent: SEND + ' link', onclick: e => sendLink(P.page, e.target) }), el('button', { id: 'del', textContent: 'Delete', onclick: () => deletePage(P.page) })));
}
// What the word at the yellow square means: two senses at most, and none that shows Chinese characters, because those are the question
const sense = i => i < text.chars.length ? meaning(wordText(i)[0]).split(';').map(x => x.trim()).filter(x => x && !HAN.test(x)).slice(0, 2).join('; ') : '';
function paint() {
  cells.forEach((c, i) => {
    if (c.className == 'br') return;
    const typed = !only || only[i], han = HAN.test(text.chars[i]);
    c.className = 'c' + (typed && han && i < typer.pos ? ' done' : '') + (typer.misses[i] ? ' miss' : '') + (i == typer.pos ? ' now' : '') + (typer.hints[i] || typer.misses[i] && kind != 'page' ? ' show' : '') + (i >= typer.pos && read.has(i) ? ' read' : '') + (only ? typed && han ? ' hole' : ' given' : '');
  });
  $('sense').hidden = kind == 'page'; if (kind != 'page') $('sense').textContent = sense(typer.pos);
  const left = order.filter(i => i >= typer.pos).length;
  $('box').classList.toggle('wrong', typer.state == 'wrong');
  $('box').placeholder = st.letters && kind == 'page' && typer.pos == order[0] ? 'Type: ' + Engine.plain(text.pinyin[typer.pos]) : 'Type here';
  $('miss').textContent = typer.mistakes; $('time').textContent = clock(elapsed()); $('miss').parentNode.classList.toggle('none', !typer.mistakes);
  $('row').textContent = row; $('row').parentNode.classList.toggle('hot', row >= 10); $('row').parentNode.classList.toggle('none', row < 2);
  $('bar').style.setProperty('--p', 100 * (1 - left / (typer.total || 1)) + '%');
  const m = $('msg'); m.className = { wrong: 'wrong', latin: 'tip' }[typer.state] || '';
  if (typer.state == 'wrong' && otherScript()) m.replaceChildren(SCRIPT_TIP);
  else if (typer.state == 'wrong') m.textContent = st.letters ? 'Not quite. Delete it and try again.' : 'Not quite. Type it again, or ask for a hint.';
  else if (typer.state == 'latin') {
    const plain = el('button', { textContent: 'type pinyin letters', onclick: () => setLetters(true) });
    m.replaceChildren('These are letters, not characters. Turn on your Chinese keyboard', el('button', { textContent: 'How?', ariaLabel: 'How to add a Chinese keyboard', onclick: () => { m.replaceChildren(KEYBOARD + ' Or', plain); focusBox(); } }), ' or', plain);
  }
  else if (tell) m.textContent = tell;
  else m.textContent = !ms && !since ? hello() : !st.game.seals.open ? `${typer.total - left} of ${FIRST} for your first seal.` : '';
  ghost();
}
// Under the field before the first character: a welcome on a new day, else what to do
function hello() {
  const G = st.game, today = Progress.day(Date.now()), days = Progress.streak(G.days, today), name = Progress.rank(G.points);
  if (mode() != 'type') return micOn ? 'Read aloud from the yellow square.' : 'Press “Speak”, then read aloud.';
  if (race) return `The dashed square is you at your best: ${race} characters a minute.`;
  if (G.done && !G.days[today] && kind == 'page') return `Welcome back, ${name.zh}! ` + (only ? 'Type the words in the empty squares.' : days ? `One exercise today makes it ${plural(days + 1, 'day')} in a row.` : 'Your points, stars and seals are all still here.');
  if (only) return 'Type the words in the empty squares. The pinyin is above them.';
  if (!G.seals.open) return `${st.letters ? 'Type the pinyin of' : 'Type'} the yellow square. Your first seal is ${FIRST} characters away.`;
  return G.done > 2 ? '' : 'Punctuation is filled in for you.';
}
// The right character in its Traditional form: the keyboard does not fit the text
function otherScript() {
  const c = [...typer.buffer][0], want = text.chars[typer.pos];
  return kind == 'page' && !st.letters && !!window.Lesson && c != want && Lesson.simple(c) == want;
}
const SCRIPT_TIP = 'You typed the Traditional form. Set your keyboard to Simplified Chinese.';
// Racing against yourself: where you would be now at your best speed
function ghost() {
  const at = race && (ms || since) ? order[Math.min(order.length - 1, Math.floor(elapsed() / 60000 * race))] : -1;
  for (const c of $('sheet').querySelectorAll('.ghost')) c.classList.remove('ghost');
  if (at >= 0 && cells[at]) cells[at].classList.add('ghost');
  // How far ahead, in characters. While racing it stands where the time stands
  const n = at < 0 ? 0 : order.filter(i => i < typer.pos).length - order.indexOf(at);
  $('gap').parentNode.hidden = at < 0; $('time').parentNode.hidden = at >= 0;
  $('gap').textContent = Math.abs(n); $('gap').nextSibling.textContent = n < 0 ? ' behind' : n ? ' ahead' : ' even';
}

// A phone keyboard can keep plain letters "open" while it guesses the word. Then the field must not be changed,
// so "taken" remembers how many of its letters are used up. With a Chinese keyboard an open word is never judged.
function readBox() {
  const box = $('box'), v = box.value;
  if (typer.done || composing && !st.letters) return;
  if (taken > v.length) taken = v.length;
  if (taken && taken == last.length && !v.startsWith(last)) taken = v.length;     // the keyboard corrected a word that counts already
  last = composing ? v : '';
  let fresh = v.slice(taken);
  if (v) { go(); hidePop(); }
  // After a wrong character the student can simply type it again, without deleting
  const wrong = typer.state == 'wrong' && !st.letters ? typer.buffer : '';
  if (wrong && fresh.length > wrong.length && fresh.startsWith(wrong)) { fresh = fresh.slice(wrong.length); typer.state = 'ok'; }
  const before = typer.pos, bad = typer.mistakes, rest = typer.feed(fresh);
  if (composing) taken = Math.max(0, v.length - rest.length);
  else { taken = 0; if (rest !== v) box.value = rest; }
  advance(before, bad);
}
// After typing or reading: sounds, praise, colours, and the end
function advance(before, bad) {
  const typed = order.filter(i => i >= before && i < typer.pos);
  for (const i of typed) { row = typer.misses[i] || typer.hints[i] ? 0 : row + 1; longest = Math.max(longest, row); }
  if (typer.mistakes > bad) { row = 0; Sound.play('wrong'); }
  else if (typed.length) {
    const marks = [500, 200, 100, 50, 25, 10], k = marks.findIndex(n => row >= n && row - typed.length < n);
    if (!st.game.seals.open && typer.total - order.filter(i => i >= typer.pos).length >= FIRST) {
      const s = Progress.SEALS[0]; st.game.seals.open = Date.now(); Sound.play('seal'); cheer([seal(s.zh), 'Your first seal!'], 2);
    } else if (k >= 0) { Sound.play('row', 5 - k); cheer([marks[k] + ' in a row'], 5 - k); } else if (mode() != 'speak') Sound.play('right', row - 1);
    move($('row'), ['scale(1.5)', 'none'], 160); wave(typed);
  }
  paint();
  if (st.aloud && typed.length && mode() == 'type') sayWords(typed);
  if (typer.done) return finish();
  if (typer.pos != before) { seeNow(); keepRun(); }
  if (mode() == 'both') { if (micOn && !typer.done && !toRead() && read.has(typer.pos) && typed.length && nearEnd() && !Speech.on) listen(); turn(); }
}
const FIRST = 5;                              // characters to the first seal, so that a new student wins something in the first minute
const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const move = (e, transform, duration, delay = 0) => { if (e.animate && !still()) e.animate({ transform }, { duration, delay }); };
function cheer(kids, size) {
  const c = el('div', { className: 'cheer' }, ...kids), long = size > 1 ? 1900 : 1300;
  for (const old of document.querySelectorAll('.cheer')) old.remove();
  c.style.fontSize = 19 + 3 * size + 'px'; c.style.animationDuration = long + 'ms'; $('bar').append(c); setTimeout(() => c.remove(), long);
  requestAnimationFrame(aside);
}
// The banner must not cover the current square: it goes under it, or to the other half where there is no room
function aside() {
  const c = document.querySelector('.cheer'), now = document.querySelector('.c.now'); if (!c || !now) return;
  c.style.left = c.style.top = '';
  const n = now.getBoundingClientRect(), top = c.offsetTop, high = c.offsetHeight, half = c.offsetWidth * .65 + 8, wide = document.documentElement.clientWidth, x = n.left + n.width / 2;
  if (n.top > top + high + 24 || n.bottom < top - 24 || Math.abs(x - wide / 2) > half + n.width / 2) return;
  if (n.bottom + high + 36 < $('bar').getBoundingClientRect().top) c.style.top = n.bottom + 18 + 'px';
  else c.style.left = (x < wide / 2 ? wide - half : half) + 'px';
}
// A sentence without a slip: its characters hop one after the other
function wave(typed) {
  for (const end of typed) if (/[。！？]/.test(text.chars[end + 1] || '')) {
    let a = end; while (a > 0 && !/[。！？\n]/.test(text.chars[a - 1])) a--;
    const ix = order.filter(i => i >= a && i <= end);
    if (ix.length > 2 && !ix.some(i => typer.misses[i] || typer.hints[i])) ix.forEach((i, n) => move(cells[i].lastChild.firstChild, ['none', 'translateY(-8px)', 'none'], 300, n * 26));
  }
}
function sayWords(typed) {
  const done = [...new Set(typed.map(i => text.words[i]))].filter(w => !order.some(i => i >= typer.pos && text.words[i] == w));
  if (done.length) Sound.say(done.map(w => wordText(text.words.indexOf(w))[0]).join(''));
}
function keepRun() {
  if (kind != 'page' || !P || !typer || typer.done || !typer.pos || !elapsed()) return;
  st.game.run = Math.max(st.game.run, longest);
  dropRun(P.id, typer.ex); st.runs = [...st.runs, { id: P.id, ex: typer.ex, round, n: text.chars.length, pos: typer.pos, misses: typer.misses, hints: typer.hints, ms: Math.round(elapsed()) }].slice(-100);
  save();
}

// ---------- reading aloud
// read: characters that were heard. In "speak" they count as done at once, in "both" they are typed afterwards.
let read = new Set, tries = {}, tell = '', micOn = false, waiting = 0, slow = 0, part = '', anchor = 0;
const END = /[。！？\n]/;
const sentence = i => { let a = i, b = i; while (a > 0 && !END.test(text.chars[a - 1])) a--; while (b < text.chars.length - 1 && !END.test(text.chars[b])) b++; return [a, b]; };
// Both: the first character of this sentence that was not read yet
const toRead = () => { const [a, b] = sentence(typer.pos); return !typer.done && order.some(i => i >= Math.max(a, typer.pos) && i <= b && !read.has(i)); };
const place = () => { const i = order.find(i => i >= typer.pos && !read.has(i)); return i == null ? text.chars.length : i; };
const sounds = t => pinyinPro.pinyin(t, { type: 'array', toneType: 'none', v: true });
function readAgain() {
  micOff(); tries = {}; part = ''; anchor = typer.pos;
  if (mode() == 'type') { micOn = false; return; }
  if (micOn && (mode() == 'speak' || toRead())) listen();
  micView(); paint();
}
function micOff() { if (window.Speech) Speech.stop(); }
const hush = () => { micOff(); if ($('mic')) micView(); };
// Reading aloud needs no touch, so a phone would turn its screen off, and the microphone with it
let lamp = null, lampOn = false;
async function awake(v) {
  if (lampOn == v) return; lampOn = v;
  if (!v) { const l = lamp; lamp = null; if (l) try { await l.release(); } catch {} return; }
  try { const l = await navigator.wakeLock.request('screen'); if (!lampOn || lamp) return l.release(); lamp = l; l.addEventListener('release', () => { if (lamp == l) { lamp = null; lampOn = false; } }); } catch { lampOn = false; }
}
function micView() {
  const on = !!window.Speech && Speech.on, live = on && Speech.live; Sound.quiet(on); awake(on && !document.hidden);
  press($('mic'), live); $('mic').classList.toggle('wait', on && !live); $('mic').lastChild.textContent = live ? 'Listening' : on ? 'Getting ready' : 'Speak'; $('mic').setAttribute('aria-label', on ? 'Stop listening' : 'Speak');
}
// Every practice starts with one question: type, speak or both. Then there is only the text.
let chosen = null;
function choose(title, open, ex = 'copy') {
  if (!window.Speech || !Speech.can) { open(); return focusBox(); }
  chosen = open; $('what').replaceChildren(typeof title == 'string' ? title : el('span', zh(title.title)));
  // Say what each way leads to: reading aloud always has the whole text
  $('mode').querySelector('b').textContent = ex == 'copy' ? 'Type' : ex == 'gaps' ? 'Type the missing words' : 'Type from pinyin'; $('easy').hidden = ex == 'copy' || typeof title == 'string';
  const [type, speak] = $('mode').querySelectorAll('[data-mode] span'); type.textContent = ex == 'copy' ? 'Type what you read' : ex == 'gaps' ? 'Some words are hidden' : 'The words are hidden, you see only how they sound'; speak.textContent = ex == 'copy' ? 'Read it aloud' : 'Read everything aloud, nothing is hidden';
  view('choose'); menus(); $('chooseh').focus({ preventScroll: true });
}
// Each text has its own next exercise: a new text always starts with the whole text to copy, whatever was done with another text
function practise(id, ex) {
  const p = find(id); if (!p) return;
  ex = ex || exFor(p); if (ex != 'copy' && !window.Lesson) return withWords(() => practise(id, ex));
  st.ex = ex; choose(p, () => load(id), ex);
}
$('easy').onclick = () => { st.ex = 'copy'; setMode('type'); };
function setMode(m, late = false) {
  if (m != 'type' && !window.pinyinPro) return withWords(() => setMode(m, true));
  if (m != 'type') st.ex = 'copy';                 // a hidden character cannot be read aloud
  st.mode = m; micOn = m != 'type' && !late; save();      // late: the tap is over, and a browser starts the microphone only in a tap
  chosen(); if (m != 'speak') focusBox();
}
// Add #mic to the address: a list of what the microphone did, for finding a fault on a real phone. No words in it
function micLog() {
  if ($('miclog')) return;
  const out = el('pre'), box = el('div', { id: 'miclog' }, out, el('button', { textContent: 'Copy', onclick: e => { navigator.clipboard.writeText(navigator.userAgent + '\n' + lines(999)).then(() => e.target.textContent = 'Copied', () => {}); } })); document.body.append(box);
  const lines = n => Speech.log.slice(-n).map(([t, x]) => new Date(t).toTimeString().slice(0, 8) + '.' + String(t % 1000).padStart(3, '0') + ' ' + x).join('\n');
  setInterval(() => { const t = lines(6) || 'The microphone was not on yet.'; if (out.textContent != t) out.textContent = t; }, 300);
}
function listen() { if (!typer.done && !document.hidden) Speech.start({ text: heard, state: micState }); micView(); }
const WHY = { 'not-allowed': 'The microphone is blocked. Allow it for this site in your browser, then press “Speak”.', 'service-not-allowed': 'This browser does not allow speech here. On an iPhone, turn Siri on and open the site in Safari, not inside another app.', network: 'Speech needs the internet. Check your connection, then press “Speak”. Some browsers and networks block it: then try Safari or Edge, or type.', deaf: 'I hear a voice, but this browser gives me no words. Reload the page, or try another browser.',
  'audio-capture': 'No microphone was found.', 'language-not-supported': 'This browser cannot hear Chinese. Try Chrome or Safari.', lost: 'The phone or browser took the microphone away. Press “Speak” to go on.', silent: 'I stopped listening. Press “Speak” to go on.' };
function micState(state, why) {
  clearTimeout(waiting);
  if (state == 'wait') { tell = ms || since ? tell : 'Allow the microphone. Google or Apple turns your voice into text.'; waiting = setTimeout(() => { if (Speech.on && !Speech.live) { tell = 'The microphone is not on yet. Allow it, or press the button again.'; paint(); } }, 6000); paint(); }
  if (state == 'again') { clearTimeout(slow); slow = setTimeout(() => { if (Speech.on && !Speech.live) { tell = 'One moment. The microphone stopped, I start it again.'; paint(); } }, 900); }
  else clearTimeout(slow);
  if (state == 'on') { if (!ms && !since || /microphone/i.test(tell)) tell = 'Read aloud from the yellow square.'; paint(); }
  if (state == 'off') { micOn = false; pause(); tell = WHY[why] || 'Speech stopped. Press “Speak” to try again.'; paint(); }
  micView();
}
// Both: the last characters of a sentence are being typed. The microphone starts now, so that it is ready for the next one
const nearEnd = () => { const b = sentence(typer.pos)[1]; return order.filter(i => i >= typer.pos && i <= b).length < 3 && order[order.length - 1] > b; };
// Both: read, then type, then read the next sentence
function turn() {
  if (typer.done || !micOn) return;
  const r = toRead(); if (r == Speech.on || !r && Speech.on && nearEnd()) return;
  if (r) { tell = 'Now read the next sentence aloud.'; anchor = typer.pos; listen(); } else { hush(); tell = 'Good. Now type that sentence.'; }
  paint(); if (!r) focusBox();
}
// What the browser heard. Before it is final only an unbroken run counts, so that a guess is never a mistake.
function heard(guesses, final, id) {
  if (typer.done || $('work').hidden) return;
  if (mode() == 'both' && !toRead()) return;
  if (id != part) { part = id; anchor = place(); }
  let a = sentence(Math.min(anchor, text.chars.length - 1))[0]; if (a) a = sentence(a - 1)[0];      // from the sentence before: some browsers send old words again
  const limit = mode() == 'both' ? sentence(typer.pos)[1] : text.chars.length;
  let best = null;
  for (const g of guesses) {
    const t = Speech.tokens(g, sounds), ix = order.filter(i => i >= a && i <= limit), near = ix.slice(0, ix.filter(i => i < anchor).length + t.length + 12);
    const hits = t.length ? Speech.match(t, near.map(i => ({ c: window.Lesson ? Lesson.simple(text.chars[i]) : text.chars[i], s: Engine.spellings(text.pinyin[i], text.alt && text.alt[i]), done: i < anchor || read.has(i) }))).map(k => near[k]) : [];
    if (t.some(x => !/[嗯啊呃哦额唔]/.test(x.c)) && (!best || hits.length > best.length)) best = hits;
  }
  if (!best) return;
  go(); hidePop();
  // The microphone was away for a moment and the student read on: far ahead there is a clear match. That is no mistake
  if (final && mode() == 'speak') for (const g of guesses) {
    const t = Speech.tokens(g, sounds), ahead = order.filter(i => i >= place()), hits = t.length > 3 ? Speech.match(t, ahead.map(i => ({ c: window.Lesson ? Lesson.simple(text.chars[i]) : text.chars[i], s: Engine.spellings(text.pinyin[i], text.alt && text.alt[i]), done: true }))) : [];
    if (hits.length > 3 && hits.length >= t.length * .75 && hits.length >= 2 * best.length && hits[0] > 8 && hits[hits.length - 1] - hits[0] < t.length + 4) { tell = 'I lost you for a moment. Read on from the yellow square.'; return paint(); }
  }
  const at = place(), fresh = best.filter(i => i >= at), hit = new Set(best);
  if (!final) { for (const i of order) if (i >= at && !read.has(i)) { if (!hit.has(i)) break; read.add(i); } }
  else if (fresh.length || !best.length) {
    for (const i of fresh) read.add(i);
    const last = fresh.length ? fresh[fresh.length - 1] : place(), gap = order.find(i => i >= at && i <= last && !read.has(i));
    tell = ''; if (gap != null) again(gap);
  }
  forward();
}
// A word that was not heard: once more, then with help, then it is let go as a mistake
function again(i) {
  const ix = wordAt(i), w = text.words[i], z = ix.map(j => text.chars[j]).join(''), n = tries[w] = (tries[w] || 0) + 1, open = ix.filter(j => !read.has(j));
  if (n == 1) tell = `I did not hear ${z}. Say it again.`;
  else if (n == 2) { for (const j of open) { typer.misses[j] = (typer.misses[j] || 0) + 1; typer.hints[j] = true; } row = 0; Sound.play('wrong'); tell = `Listen: ${z}, ${ix.map(j => text.pinyin[j]).join('')}. Now you.`; sayIt(i); }
  else { for (const j of open) read.add(j); tell = `We go on. ${z} is in your review.`; }
}
// The microphone must not hear the device's own voice
function sayIt(i) { const on = Speech.on; micOff(); const back = () => { if (on && micOn && !typer.done) listen(); }; if (!Sound.say(wordText(i)[0], back)) back(); }
function forward() {
  const before = typer.pos;
  if (mode() == 'speak') { typer.pos = place(); typer.skip(); typer.state = 'ok'; advance(before, typer.mistakes); }
  else { paint(); turn(); }
}

// ---------- phones: the keyboard covers the bottom of the page, and on iPhones only visualViewport knows
const eye = window.visualViewport;
function fit() {
  const zoomed = eye && eye.scale > 1.05, high = eye && !zoomed ? eye.height : innerHeight;
  document.documentElement.style.setProperty('--kb', (eye && !zoomed ? Math.max(0, Math.round(innerHeight - eye.height - eye.offsetTop)) : 0) + 'px');
  document.documentElement.style.setProperty('--top', (eye && !zoomed ? Math.round(eye.offsetTop) : 0) + 'px');
  document.body.classList.toggle('low', high < 480); document.body.classList.toggle('tiny', high < 260);
  document.documentElement.style.setProperty('--room', Math.max(0, Math.round(innerHeight - high)) + 'px');      // unlike --kb it does not change while the page scrolls
}
// Keep the current character in sight, above the typing bar
function seeNow() {
  if ($('work').hidden || typer.done) return;
  const c = cells[typer.pos].getBoundingClientRect(), bar = $('bar').getBoundingClientRect(), top = eye ? eye.offsetTop : 0;
  if (c.top < top || c.bottom > bar.top - 8) scrollBy(0, c.top - Math.max(top + 8, top + (bar.top - top - c.height) / 3));
}
const settle = () => { fit(); seeNow(); aside(); };

// ---------- the end of an exercise
// Words that left the missed list because they were right. A full list drops old words too.
const cleared = (had, list) => new Set(list.filter(x => x.ok && x.z in had && !(x.z in st.book)).map(x => x.z)).size;
const weak = () => [...new Set([...Object.keys(typer.misses), ...Object.keys(typer.hints)].map(Number))].sort((a, b) => a - b);
const GRADE = [['加油', 'Keep going'], ['加油', 'Keep going'], ['加油', 'Keep going'], ['良', 'Good'], ['优', 'Excellent'], ['满分', 'Full marks']];
// The words of this passage that are worth keeping: those above its level, then those of its level. At most 8, so that a day stays short
function newWords() {
  const all = {}, key = [...(P.k || P.s)], word = {};
  P.w.forEach((w, i) => { if (HAN.test(text.chars[i])) { all[w] = (all[w] || '') + text.chars[i]; word[w] = (word[w] || '') + key[i]; } });
  const own = Object.keys(all).filter(w => window.Lesson && [...word[w]].length > 1 && Lesson.known(word[w]) == P.level);
  return [...new Set([...P.hard, ...own].map(w => all[w]))].filter(z => z && !(z in st.words)).slice(0, 8);
}
function wonView(won) {
  const why = won.why.map(([n, t]) => `${n} ${t}`).join(', '), out = [el('p', {}, el('b', { className: 'plus', textContent: '+' + plural(won.points, 'point') }), ' ' + why)];
  if (won.rank) out.push(el('div', { className: 'golden' }, seal(won.rank.zh, 'large drop'), el('div', {}, el('strong', { lang: 'zh', textContent: '金榜题名' }), el('b', { textContent: 'New rank: ' + won.rank.en }), `${won.rank.zh} ${won.rank.py}. Your name is on the golden list.`)));
  for (const s of won.seals) out.push(el('p', { className: 'new' }, seal(s.zh, 'drop'), el('span', {}, el('b', { textContent: 'New seal: ' + s.en }), ' ' + s.py)));
  if (won.idiom) out.push(el('div', { className: 'present' }, idiomView(won.idiom), el('p', {}, el('b', { textContent: 'Goal reached! Your idiom for today' }), won.idiom.en + '. Reach tomorrow’s goal for the next one.')));
  return out;
}
// Four characters that write themselves, one after the other
function idiomView({ zh, py }) {
  const box = el('div', { className: 'idiom', lang: 'zh-Hans' }, ...[...zh].map((c, i) => el('div', { className: 'c' }, el('i', { textContent: py[i] }), el('b', {}, el('span', { textContent: c })))));
  return box;
}
// The prize closest to hand, and a bar that fills from where it was
function nearView(was) {
  const n = Progress.next(st.game); if (!n) return [];
  const bar = el('span', { className: 'fill' }, el('i'));
  bar.style.setProperty('--a', was && was.id == n.id ? was.part : 0); bar.style.setProperty('--b', n.part);
  return [el('b', { textContent: n.text }), bar];
}
function wordList(list) {
  const seen = new Set, words = list.filter(([z]) => !seen.has(z) && seen.add(z));
  return words.map(([z, p]) => el('span', {}, el('span', zh(z)), ' ', el('small', { textContent: p + (meaning(z) ? ', ' + meaning(z).split(';')[0] : '') })));
}
// Quiet for what is common, loud for what is rare. Nothing to wait for or to click away: it all stops when the student goes on.
let party = [], ended = 0;
const soon = (ms, fn) => party.push(setTimeout(fn, ms));
function calm() { party.forEach(clearTimeout); party = []; for (const e of document.querySelectorAll('.scraps')) e.remove(); for (const id of ['won', 'gwon']) $(id).replaceChildren(); }
function celebrate(won, stars) {
  const after = 700 + stars * 130; ended = now();
  Sound.play('end');
  if (stars) soon(430, () => move($('page'), ['none', 'translateY(5px)', 'none'], 130));        // the stamp hits the paper
  for (let i = 0; i < stars; i++) soon(500 + i * 130, () => Sound.play('star', i));
  if (won.rank) soon(after, () => { Sound.play('crackers'); Sound.play('seal'); scraps(80); });
  else if (won.goal) soon(after, () => { Sound.play('goal'); scraps(36); });
  else if (won.seals.length) soon(after, () => Sound.play('seal'));
  else if (stars == 5) soon(after, () => scraps(14));
}
// Red paper, as on the ground after firecrackers
function scraps(n) {
  if (still()) return;
  const box = el('div', { className: 'scraps' }), any = (a, b) => (a + Math.random() * (b - a)).toFixed(2);
  for (let i = 0; i < n; i++) {
    const s = el('i', { className: i % 3 ? '' : 'gold' });
    s.style.cssText = `left:${any(0, 100)}%;width:${any(7, 13)}px;--x:${any(-90, 90)}px;--r:${any(-900, 900)}deg;animation-duration:${any(1.3, 2.2)}s;animation-delay:${any(0, .5)}s`; box.append(s);
  }
  document.body.append(box); soon(2800, () => box.remove());
}
function finish() {
  pause(); hush();
  const s = score(typer.total, typer.mistakes, ms); if (s.cpm > FAST || mode() != 'type') s.cpm = 0;
  const ex = exercise(), ix = weak(), page = kind == 'page', had = st.book, was = Progress.next(st.game);
  const done = results(typer, text);
  st.book = updateBook(had, done, Date.now());
  st.words = Progress.learn(st.words, done, { fresh: page ? newWords() : [], memory: !page || ex != 'copy' || mode() == 'speak' });
  const left = toReview().length, fixed = cleared(had, done);
  const { state, won } = Progress.add(st.game, { kind: page ? 'page' : 'words', id: page ? P.id : '', ex: ORDER.indexOf(ex), own: page && !!P.own, total: typer.total, slips: ix.length, run: longest, fixed, cpm: ex == 'copy' ? s.cpm : 0 });
  st.game = state; if (page) dropRun(P.id, ex);
  const best = page ? st.best[P.id] || 0 : 0, record = ex == 'copy' && page && s.cpm > best;
  if (record) st.best[P.id] = s.cpm;
  save();
  const stars = Progress.stars(typer.total, ix.length), more = Progress.toNext(typer.total, ix.length);
  $('endh').textContent = page ? race && record ? 'You beat your best' : GRADE[stars][1] : 'Finished';
  $('five').hidden = !page; $('five').replaceChildren(starRow(stars));
  $('tip').textContent = race && page && s.cpm ? record ? `${plural(s.cpm - best, 'character')} a minute faster than before.` : s.cpm < best ? `${plural(best - s.cpm, 'character')} a minute slower than your best.` : 'Exactly as fast as your best.' : page ? more ? `For ${plural(Progress.stars(typer.total, ix.length - more), 'star')}, ${mode() == 'speak' ? 'read' : 'type'} ${plural(more, 'more character')} right first time, without a hint.` : 'No mistake and no hint.' : left ? plural(left, 'word') + ' left to review.' : 'Nothing left to review today.';
  if (page) $('tip').prepend(handIn(ORDER.indexOf(ex), state.log.length ? state.log[state.log.length - 1].a : 0));
  if (!kept) $('tip').textContent += ' This browser does not keep your progress. Use “Save a copy” under Progress.';
  $('cpm').parentNode.hidden = mode() != 'type'; $('cpm').textContent = s.cpm || '–'; $('acc').textContent = s.accuracy + '%'; $('etime').textContent = clock(ms);
  $('cpmname').textContent = 'characters a minute' + (record && best ? ', new best' : best && ex == 'copy' ? `, best ${Math.max(best, s.cpm)}` : '');
  $('won').replaceChildren(...wonView(won)); $('near').replaceChildren(...nearView(was));
  $('missed').replaceChildren(...wordList(ix.map(wordText)));
  if (page) { const [zh, en] = GRADE[stars]; $('stamp').replaceChildren(seal(zh, 'drop')); $('stamp').setAttribute('aria-label', en); $('stamp').hidden = false; }
  // After the missed words the way leads back to the text they came from
  const again = kind == 'drill' && area != 'book' && starsOf(P.id)[onlyCopy() ? 0 : ORDER.indexOf(st.ex)] < 5, up = again ? st.ex : page && !onlyCopy() ? ORDER.slice(ORDER.indexOf(ex) + 1).find(k => (starsOf(P.id)[ORDER.indexOf(k)] || 0) < 5) : null;
  $('drill').hidden = !ix.length; $('retry').hidden = kind == 'book'; $('result').hidden = !page; $('result').textContent = SEND + ' result'; $('race').hidden = !(page && ex == 'copy' && mode() == 'type' && st.best[P.id]);
  $('up').hidden = !up; $('up').textContent = again ? 'Now the whole text again' : up == 'gaps' ? 'Now fill the gaps' : 'Now type from pinyin'; $('up').dataset.ex = up || '';
  $('next').textContent = area == 'book' ? left ? 'More words' : (find(st.id) || {}).own ? 'Back to my pages' : 'Back to passages' : !P.own ? ((q, k) => q && q.level > P.level ? `Go to HSK ${levelName(q.level)}` : q && starsOf(q.id)[k(q)] ? 'Repeat a passage' : 'Next passage')(following(P.id, P.level), q => ORDER.indexOf(exFor(q))) : nextId() ? 'Next page' : 'Add a page';
  $('race').textContent = race ? 'Race again' : 'Race your best';
  const main = race && !record ? 'race' : !$('drill').hidden && kind != 'drill' ? 'drill' : up ? 'up' : 'next';
  for (const b of ['drill', 'up', 'next', 'race']) $(b).classList.toggle('main', b == main);
  $('bar').hidden = true; $('end').hidden = false; menus(); celebrate(won, page ? stars : 0);
  $('endh').focus({ preventScroll: true });
  // The next step has to be in sight, then the heading, then the stamp
  const top = $('end').getBoundingClientRect(), next = $('end').querySelector('.main').getBoundingClientRect().bottom + 14 - innerHeight;
  scrollBy(0, Math.max(0, Math.min(top.top - 8, Math.max(next, Math.min(top.bottom - innerHeight, top.top - 130)))));
  if (window.Offline && Offline.keep) try { Offline.keep(); } catch {}
}
// The passage or page after this one. Own pages: '' when there is no other
function nextId() {
  const ids = P.own ? pages.flatMap(p => Array.from({ length: p.n }, (_, i) => p.id + '-' + (i + 1))) : PASSAGES.map(p => p.id), id = ids[(ids.indexOf(P.id) + 1) % ids.length];
  return id == P.id ? '' : id;
}
const resultLine = () => `${P.title} (${P.own ? 'my page' : 'HSK ' + levelName(P.level)}), ${EX[exercise()].toLowerCase()}: ${plural(Progress.stars(typer.total, weak().length), 'star')}, ${$('acc').textContent} accuracy, ${$('cpm').textContent == '–' ? '' : $('cpm').textContent + ' characters a minute, '}${$('etime').textContent}, ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;

// ---------- meaning of a tapped word
function hidePop() { $('pop').hidden = true; }
function showPop(i) {
  if (!HAN.test(text.chars[i])) return hidePop();
  const ix = wordAt(i), [z, p] = wordText(i), hidden = only && only[i] && i >= typer.pos && !typer.hints[i], lv = window.Lesson && Lesson.known(Lesson.simple(z));
  $('pop').replaceChildren(...(hidden ? [] : [el('b', { lang: 'zh', textContent: z }), ' ']), p, el('span', { textContent: meaning(z) || (window.Lesson ? 'No meaning found' : '') }), el('small', { textContent: lv ? 'HSK ' + (lv > 6 ? '7–9' : lv) : '' }));
  if (!hidden) $('pop').append(el('span', { className: 'row' }, ...(Sound.voice() ? [el('button', { textContent: 'Listen', onclick: () => Sound.say(z) })] : []),
    el('button', { textContent: z in st.book ? 'In review' : 'Add to review', disabled: z in st.book, onclick: e => {
      st.book = updateBook(st.book, [{ z, p: ix.map(j => text.pinyin[j]), ok: false }], Date.now());
      save(); e.target.textContent = 'In review'; e.target.disabled = true; menus();
    } })));
  $('pop').hidden = false;
  const c = cells[ix[0]], w = $('work').getBoundingClientRect(), r = c.getBoundingClientRect(), pop = $('pop');
  pop.style.left = Math.max(8, Math.min(r.left - w.left, w.width - pop.offsetWidth - 8)) + 'px';
  const end = $('bar').hidden ? innerHeight : $('bar').getBoundingClientRect().top;      // no room below: above the word
  pop.style.top = (r.bottom + 6 + pop.offsetHeight > end ? Math.max(4, r.top - pop.offsetHeight - 6) : r.bottom + 6) - w.top + 'px';
}

// ---------- settings
// How to get a Chinese keyboard on the device in the student's hand
const KEYBOARD = (u => /Android/.test(u) ? 'Open Settings, search for “keyboard” and open yours. Then Languages › Add keyboard › Chinese (Simplified) › Pinyin. Hold the space bar to switch.'
  : /iPhone|iPad/.test(u) || /Mac/.test(u) && navigator.maxTouchPoints > 1 ? 'Settings › General › Keyboard › Keyboards › Add New Keyboard › Chinese (Simplified) › Pinyin. Hold the globe key to switch.'
  : /Mac/.test(u) ? 'System Settings › Keyboard › Input Sources › Edit › + › Chinese, Simplified › Pinyin. Switch with Control + Space.'
  : /Windows/.test(u) ? 'Settings › Time & language › Language & region › Add a language › Chinese (Simplified, China). Switch with Windows key + Space.'
  : 'Add Chinese (Pinyin) as a keyboard in the settings of your device.')(navigator.userAgent);
function focusBox() { $('box').focus({ preventScroll: true }); setTimeout(settle, 60); }
function setLetters(on) {
  if (st.letters == on) return focusBox();
  if (!on && st.ex != 'copy' && !window.Lesson) return withWords(() => setLetters(on));
  const same = exercise(); st.letters = on; save();
  if (exercise() != same) start();             // gaps and pinyin need the Chinese keyboard
  else { typer.letters = on; composing = false; taken = 0; $('box').value = ''; typer.feed(''); if (typer.pos == order[0] && !typer.mistakes) ms = since = 0; menus(); paint(); }
  focusBox();
}
function setExercise(ex) { shutOptions(); if (ex != 'copy' && !window.Lesson) return withWords(() => setExercise(ex)); st.ex = ex; if (ex != 'copy') { st.mode = 'type'; micOn = false; } load(P.id); focusBox(); }      // a hidden character cannot be read aloud

// ---------- a page of the student's own book
let job = 0, editing = null, first = '';       // first: what the form showed when it opened
const DRAFT = 'hanzi-typing-draft';
const PROBLEM = {
  image: 'This picture does not open here. Choose a JPG or PNG picture, or take a new photo.',
  load: 'The photo reader did not load. Check your internet and try again, or type the text here.',
  none: 'No Chinese text found. Take the photo again: closer, straight from above, in good light. Or type the text here.'
};
const reading = () => !$('check').hidden && !$('reading').hidden;
const written = () => $('pagetitle').value + '\n' + $('pagetext').value;
const filled = () => !$('check').hidden && !reading() && !!$('pagetext').value.trim();
const changed = () => filled() && written() != first;
// A photo being read, or a text that is no page yet. It stays while the student looks at something else,
// and the text is saved too: phones close a page that is not on screen.
const unfinished = () => reading() || filled() && !(editing && written() == editing.title + '\n' + editing.text);
const keepDraft = () => store(DRAFT, unfinished() && !reading() ? { title: $('pagetitle').value, text: $('pagetext').value, id: editing ? editing.id : '' } : null);
function addPage() {
  area = 'mine'; view('add');
  if (!unfinished()) closeForm();
  menus(); if (filled()) showForm();
  setTimeout(() => Lesson.make('你好'), 400);      // its first call is slow: have it done before the text is there
}
function closeForm() { stopReading(); editing = null; $('pick').hidden = false; $('check').hidden = true; $('pic').width = $('pic').height = 0; keepDraft(); }
function stopReading() { job++; if (window.OCR) try { OCR.stop(); } catch {} }
function openCheck({ title = '', text = '', note = '', photo = false, reading = false }) {
  $('pick').hidden = true; $('check').hidden = false; $('shot').hidden = !photo; $('check').classList.toggle('two', photo);
  $('reading').hidden = !reading; $('form').hidden = reading; $('check').classList.toggle('busy', reading); $('meanwhile').hidden = $('mark').hidden = true; printed = [];
  $('pagetitle').value = title; $('pagetext').value = text; $('note').textContent = note; $('note').hidden = !note;
  $('photo2name').textContent = photo ? 'Other photo' : 'Use a photo';
  first = written(); pageInfo(); $('pagetext').style.height = ''; $('pagetext').setSelectionRange(0, 0); grow();
}
// The whole text is on the page, so that only one thing scrolls
function grow() { const t = $('pagetext'); if (t.scrollHeight > t.clientHeight) t.style.height = t.scrollHeight + 2 + 'px'; }

// The photo follows the text: it shows the printed line the cursor is in
let printed = [];                              // what the reader found: {han, box, score}
const onlyHan = s => [...s].filter(c => HAN.test(c)).join('');
function follow(line) {
  const t = $('pagetext'), at = t.selectionStart, before = t.value.slice(0, at), a = onlyHan(before.replace(/^[^]*\n/, '')), b = onlyHan(t.value.slice(at).replace(/\n[^]*$/, '')), here = at / (t.value.length || 1);
  let best = line ? { box: line.box, part: 0 } : null, most = 1;
  if (!line) printed.forEach((l, n) => {
    let i = 0, j = 0;                          // characters before and after the cursor that are in this line
    while (i < 9 && i < a.length && l.han.includes(a.slice(-i - 1))) i++;
    const left = i ? a.slice(-i) : '';
    while (j < 9 && j < b.length && l.han.includes(left + b.slice(0, j + 1))) j++;
    const fit = i + j * 1.1 - Math.abs(n / printed.length - here);
    if (fit > most) { most = fit; best = { box: l.box, part: (l.han.indexOf(left + b.slice(0, j)) + i) / l.han.length }; }
  });
  const m = $('mark'), f = $('frame'), W = $('pic').clientWidth, H = $('pic').clientHeight;
  if (!best || !W) return;
  const [x, y, w, h] = best.box;
  Object.assign(m.style, { left: x * W - 4 + 'px', top: y * H - 2 + 'px', width: w * W + 8 + 'px', height: h * H + 4 + 'px' }); m.hidden = false;
  f.scrollTo({ left: (x + w * best.part) * W - f.clientWidth / 2, top: (y + h / 2) * H - f.clientHeight / 2 });
}
// Puts the cursor on a printed line in the text
function goTo(l) {
  const t = $('pagetext'), v = t.value, at = [...v.matchAll(/\p{Script=Han}/gu)].map(m => m.index), all = onlyHan(v), k = all.indexOf(l.han);
  if (k < 0) return;
  t.focus({ preventScroll: true }); t.setSelectionRange(at[k], at[k + l.han.length - 1] + 1); follow(l);
}
const phone = matchMedia('(max-width:700px)');
// Tells a student who went on typing that the page is ready
let news = false;
const mineName = () => !$('add').hidden ? 'My pages' : reading() ? 'Reading…' : news ? 'Page ready' : 'My pages';
const tellMine = () => { const b = $('areas').querySelector('[data-area=mine]'); if (b) b.textContent = mineName(); };
function showForm() { news = false; tellMine(); if (phone.matches && printed.length) $('check').scrollIntoView(); grow(); follow(); }
async function openPhoto(file) {
  if (!file || changed() && !confirm('Replace the text you wrote with this photo?')) return;
  if (reading()) stopReading();                // else keep the reader that is ready
  const mine = ++job;
  editing = null; area = 'mine'; view('add'); menus();
  openCheck({ photo: true, reading: true });
  const began = now(); let doing = ''; $('prog').value = 0;
  const step = (f, name) => {
    if (mine != job) return;
    if (name == 'load' && doing == 'slow') name = doing;
    $('prog').value = Math.max(f, $('prog').value); if (doing != name) $('step').textContent = { load: 'Getting ready…', find: 'Finding the text…', read: 'Reading the characters…', slow: 'Getting ready… The first time, the reader (about 9 MB) has to load.' }[name] || '';
    doing = name;
  };
  step(0, 'load');
  // Loading reports only whole files, so the bar creeps in between
  const tick = setInterval(() => {
    if (mine != job || !reading()) return clearInterval(tick);
    const s = (now() - began) / 1000;
    if (doing == 'load' || doing == 'slow') step(.2 * (1 - Math.exp(-s / 20)), s > 3 ? 'slow' : 'load');
    if (s > 7) $('meanwhile').hidden = false;
  }, 400);
  let note = '', out = { lines: [], turned: 0 };
  try {
    await drawPhoto(file, 0);
    if (mine != job) return;
    out = await OCR.read(file, step);
  } catch (e) {
    if (mine != job || e && e.code == 'stopped') return;
    note = PROBLEM[e && e.code] || PROBLEM.load;
    if (e && e.code == 'image') $('shot').hidden = true;
  }
  if (mine != job) return;
  const found = Lesson.fromLines(out.lines);
  if (out.turned) await drawPhoto(file, out.turned).catch(() => {});
  if (mine != job) return;
  if (!note) {
    note = !found.text ? PROBLEM.none : 'Compare the text with your page and fix what is wrong.' + (found.blanks ? ' Write the missing words in place of ＿＿.' : '');
  }
  openCheck({ ...found, note, photo: !$('shot').hidden }); keepDraft();
  printed = out.lines.map(l => ({ han: onlyHan(l.text), box: l.box, score: l.score })).filter(l => l.han);
  const all = onlyHan(found.text), unsure = printed.filter(l => l.score < .9 && all.includes(l.han)).slice(0, 5);
  if (unsure.length) $('note').append(' Look closely at: ', ...unsure.map(l => el('button', { type: 'button', textContent: l.han.length > 8 ? [...l.han].slice(0, 7).join('') + '…' : l.han, onclick: () => goTo(l) })));
  zoom(phone.matches && !!found.text);
  if ($('add').hidden) { news = true; tellMine(); } else showForm();
}
// Shows the photo the right way up
function drawPhoto(file, turned) {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); no(Object.assign(Error('picture'), { code: 'image' })); };
    img.onload = () => {
      const c = $('pic'), k = Math.min(1, 1500 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(1, img.naturalWidth * k | 0), h = Math.max(1, img.naturalHeight * k | 0), side = turned % 180 != 0;
      c.width = side ? h : w; c.height = side ? w : h;
      const g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); g.rotate(turned * Math.PI / 180); g.drawImage(img, -w / 2, -h / 2, w, h);
      URL.revokeObjectURL(url); ok();
    };
    img.src = url;
  });
}
const count = s => [...s].filter(c => HAN.test(c)).length;
function pageInfo() {
  const t = Lesson.clean($('pagetext').value), all = count(t), made = Lesson.make(t, $('pagetitle').value), used = sum(made.map(p => count(p.s)));
  $('pageinfo').textContent = !made.length ? $('pagetext').value.trim() ? all ? 'These characters are too rare to practise here.' : 'There is no Chinese in this text yet. Only Chinese characters become practice.' : '' : `${plural(all, 'character')}, about HSK ${levelName(made[0].level)}` + (made.length > 1 ? `, in ${made.length} parts` : '') + (used < all ? `. Only the first ${used.toLocaleString('en')} are used.` : '.');
  $('make').disabled = !made.length;
}
function forget(page) { st.game.log = st.game.log.filter(x => !x.id.startsWith(page.id + '-')); for (let i = 1; i <= 8; i++) { delete st.game.stars[page.id + '-' + i]; delete st.best[page.id + '-' + i]; } }
function putPage(title, body, page) {
  const parts = Lesson.make(body, title);
  if (!parts.length) return null;
  title = Lesson.simple(nameOf(title, body));
  page = page && pages.find(p => p.id == page.id);
  if (!page) { let id = Date.now(); while (pages.some(p => p.id == 'my' + id)) id++; page = { id: 'my' + id }; pages.unshift(page); }
  else if (page.text != body) forget(page);
  Object.assign(page, { title, text: body, n: parts.length, parts });
  if (!savePages()) alert('This browser could not save the page. You can practise it now, but it will be gone when you close the site.');
  save();
  return page;
}
function editPage(page) {
  if (unfinished() && (editing && editing.id == page.id || !confirm('Another text is not finished. Throw it away?'))) return addPage();
  closeForm(); view('add'); editing = page; menus(); openCheck({ title: page.title, text: page.text }); $('pagetext').focus();
}
function deletePage(page) {
  if (!confirm(`Delete “${page.title}” and its stars?`)) return;
  pages = pages.filter(p => p.id != page.id); st.runs = st.runs.filter(r => !r.id.startsWith(page.id + '-')); forget(page);
  savePages(); save(); goHome('mine');
}

// ---------- games
let game = null;
function stopGame() { if (game) { game.stop(); game = null; } document.body.classList.remove('playing'); $('stage').replaceChildren(); $('stage').hidden = $('gquit').hidden = true; }
function gameWords(from, name) {
  if (from == 'book') return Object.entries(st.book).map(([z, e]) => ({ z, k: Lesson.simple(z), p: e.p, en: meaning(z) }));
  if (from != 'mine') return (name == 'rain' ? Games.levelWords : Games.words)({ level: from });
  const all = new Map;
  for (const page of pages) for (const p of partsOf(page)) {
    const s = [...p.s], k = [...p.k], words = {};
    p.w.forEach((w, i) => { if (HAN.test(s[i])) { const x = words[w] = words[w] || { z: '', k: '', p: [] }; x.z += s[i]; x.k += k[i]; x.p.push(p.p[i]); } });
    for (const x of Object.values(words)) if (Lesson.known(x.k)) all.set(x.z, { ...x, en: meaning(x.z) });
  }
  return [...all.values()];
}
// Whole texts, for Sentence stack. Missed words: the passages that hold the most of them.
function gameTexts(from) {
  if (from == 'mine') return pages.flatMap(partsOf);
  if (from != 'book') return PASSAGES.filter(p => p.level == from);
  const missed = Object.keys(st.book).map(Lesson.simple), has = new Map(PASSAGES.map(p => [p, missed.filter(z => p.s.includes(z)).length]));
  return PASSAGES.filter(p => has.get(p)).sort((a, b) => has.get(b) - has.get(a) || a.level - b.level).slice(0, 3);
}
// The best result is kept for each level. A round of Word rain with all its words clears the level.
const bestIn = (name, from) => st.top[name + '-' + from] || 0;
const fromName = from => from == 'mine' ? 'My pages' : from == 'book' ? 'Missed words' : 'HSK ' + levelName(from);
function bestText(g, from) {
  const n = bestIn(g.name, from);
  return !n ? g.keyboard ? 'Uses your keyboard.' : 'No keyboard needed.' : g.name == 'rain' && n >= Games.goal ? fromName(from) + ' cleared' : `Your best in ${fromName(from)}: ${n}`;
}
function openGames() {
  area = 'games'; view('play'); $('gmenu').hidden = false; $('gover').hidden = true; menus();
  const works = v => LEVELS.includes(v) || gameWords(v).length >= 3, from = works(st.from || level) ? st.from || level : level;      // only words that are enough for a game
  if (st.from && from != st.from) { st.from = 0; save(); }
  const choices = [...LEVELS, 'mine', 'book'].filter(works).map(v => [v, fromName(v)]);
  fill($('gfrom'), ...choices.map(([v, name]) => press(el('button', { textContent: name, onclick: () => { st.from = v; save(); openGames(); } }), v == from)));
  $('glist').replaceChildren(...Games.list.map(g => el('div', { className: 'game' }, seal(g.zh, 'large'), el('div', {}, el('h3', { textContent: g.title }), el('p', { textContent: g.about }), el('p', { className: 'soft', textContent: bestText(g, from) }), el('button', { className: 'main', textContent: 'Play', onclick: () => playGame(g.name) })))));
}
function playGame(name) {
  const from = st.from || level, words = gameWords(from, name), texts = name == 'stack' ? gameTexts(from) : [];
  if (words.length < 3) return openGames();
  view('play'); $('gmenu').hidden = $('gover').hidden = true; $('stage').hidden = $('gquit').hidden = false; document.body.classList.add('playing'); fit(); scrollTo(0, 0);
  game = Games.start(name, { root: $('stage'), words, texts: texts.length ? texts : PASSAGES.filter(p => p.level == level), letters: st.letters, play: Sound.play, onLetters: () => { st.letters = true; save(); }, onEnd: r => gameOver(name, r) });
}
// How near it was: this round, the best one and the goal on one line. Only true numbers.
function closeView(name, from, r, best) {
  if (!r.goal || r.right >= r.goal) return [];
  const beat = name != 'stack' && best >= r.right && best < r.goal, n = beat ? best - r.right + 1 : r.goal - r.right, clears = name == 'rain' && LEVELS.includes(from);
  const bar = el('span', { className: 'fill' }, el('i')); bar.style.setProperty('--a', 0); bar.style.setProperty('--b', r.right / r.goal);
  if (best > r.right && name != 'stack') { const t = el('u'); t.style.left = Math.min(1, best / r.goal) * 100 + '%'; bar.append(t); }
  return [el('b', { textContent: `${r.right} of ${r.goal}. ${plural(n, 'more word')} ${beat ? 'to beat your best' : clears ? `to clear ${fromName(from)}` : name == 'stack' ? 'to finish the text' : 'for a full round'}` }), bar];
}
function gameOver(name, r) {
  stopGame();
  const had = st.book, from = st.from || level, best = bestIn(name, from);
  st.book = updateBook(had, r.results, Date.now()); st.words = Progress.learn(st.words, r.results);
  const was = Progress.next(st.game), fixed = cleared(had, r.results), { state, won } = Progress.add(st.game, { kind: name, right: r.right, run: r.run, fixed });
  st.game = state; if (r.right > best) st.top[name + '-' + from] = r.right;
  save(); menus();
  const g = Games.list.find(g => g.name == name);
  const clear = name == 'rain' && LEVELS.includes(from) && r.right >= Games.goal, up = clear && LEVELS[LEVELS.indexOf(from) + 1];
  $('goh').textContent = clear ? fromName(from) + ' cleared' : name == 'stack' && r.right >= r.goal ? 'Text finished' : r.right > best && best ? 'New best' : g.title;
  $('gup').hidden = !up; $('gup').textContent = up ? 'Play ' + fromName(up) : ''; $('gup').onclick = () => { st.from = up; save(); playGame(name); };
  $('gagain').className = up ? '' : 'main';
  $('gright').textContent = r.right; $('grun').textContent = r.run; $('gbest').textContent = Math.max(best, r.right);
  if (won.why.length == 1) won.why = [];      // the number is there already, as words right
  $('gclose').replaceChildren(...closeView(name, from, r, best)); $('gwon').replaceChildren(...wonView(won)); $('gnear').replaceChildren(...nearView(was));
  $('gmissed').replaceChildren(...wordList(r.results.filter(x => !x.ok).map(x => [x.z, x.p.join('')])));
  $('gagain').onclick = () => playGame(name);
  $('gover').hidden = false; celebrate(won, 0); $('goh').focus({ preventScroll: true }); scrollTo(0, 0);
}

// ---------- progress
function openMe() {
  area = 'me'; view('me'); menus();
  const G = st.game, r = Progress.rank(G.points), today = Progress.day(Date.now()), got = G.days[today] ? G.days[today].p : 0, days = Progress.streak(G.days, today);
  $('rank').replaceChildren(seal(r.zh, 'large'), el('div', {}, el('h2', { textContent: r.en }), el('p', {}, el('span', zh(r.zh)), ` ${r.py}, ${plural(G.points, 'point')}`), meter(r.part), el('p', { className: 'soft' }, ...(r.next ? [`${plural(r.left, 'point')} to ${r.next.en}, `, el('span', zh(r.next.zh)), ' ' + r.next.py] : ['The highest rank']))));
  fill($('daily'), el('h3', { textContent: 'Today’s goal' }), el('p', { textContent: got >= G.goal ? `${plural(got, 'point')}. Goal reached.` : `${got} of ${G.goal} points` }), meter(got / G.goal),
    el('div', { className: 'seg' }, ...[[50, 'Easy 50'], [100, 'Normal 100'], [200, 'Hard 200']].map(([n, name]) => press(el('button', { textContent: name, onclick: () => { G.goal = n; if (got >= n) G.days[today].ok = true; save(); openMe(); } }), G.goal == n))));
  const d = new Date(), monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7 - 28), squares = [];
  for (let i = 0; i < 35; i++) {
    const t = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i), key = Progress.day(t), x = G.days[key];
    const c = el('span', { textContent: t.getDate(), className: (x ? x.ok ? 'full' : 'some' : '') + (key == today ? ' today' : key > today ? ' later' : ''), title: `${t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}: ${plural(x ? x.p : 0, 'point')}` }, x ? sr(`, ${plural(x.p, 'point')}${x.ok ? ', goal reached' : ''}. `) : '');
    squares.push(c);
  }
  $('calendar').replaceChildren(el('h3', { textContent: days ? `${plural(days, 'day')} in a row` : 'Days in a row' }), el('div', { className: 'month' }, ...['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(t => el('small', { textContent: t })), ...squares), el('p', { className: 'soft', textContent: 'One exercise a day is enough. You can miss one day a week.' }));
  const F = Progress.facts(G), speed = Math.max(0, ...Object.values(st.best));
  $('numbers').replaceChildren(...[[G.chars.toLocaleString('en'), 'characters typed'], [`${sum(PASSAGES.map(p => sum(starsOf(p.id))))} of ${PASSAGES.length * 15}`, 'stars in the HSK passages'], [speed || '–', 'most characters a minute'], [G.run, 'most characters right in a row']].map(([n, t]) => el('div', {}, el('b', { textContent: n }), t)));
  drawResults(); $('map').replaceChildren(...LEVELS.map(mapRow));
  $('sealsh').textContent = `Seals: ${Object.keys(G.seals).length} of ${Progress.SEALS.length}`;
  $('seals').replaceChildren(...Progress.SEALS.map(s => el('li', { className: G.seals[s.id] ? '' : 'off' }, seal(s.zh, 'large'), sr(G.seals[s.id] ? 'You have it: ' : 'Not yet: '), el('b', { textContent: s.en }), el('small', { textContent: s.how }), ...(G.seals[s.id] || s.need == 1 ? [] : [el('small', { className: 'soft', textContent: `${Math.min(F[s.fact], s.need).toLocaleString('en')} of ${s.need.toLocaleString('en')}` })]))));
  const idioms = Progress.IDIOMS.slice(0, Progress.goalDays(G.days));
  $('idiomswhy').hidden = !!idioms.length; $('idiomsh').textContent = `Idioms: ${idioms.length} of ${Progress.IDIOMS.length}`;
  $('idioms').replaceChildren(...idioms.map(i => el('div', {}, el('span', zh(i.zh)), el('small', { textContent: `${i.py.join(' ')}. ${i.en}.` }))));
  showAccount();
  const add = window.Offline && Offline.canInstall && Offline.canInstall();
  $('install').hidden = !add; $('install').textContent = add == 'button' ? 'Install as an app' : 'Add to home screen'; if (add) $('install').onclick = async () => { const steps = await Offline.install(); if (typeof steps == 'string') $('install').textContent = steps; else renew(); };
}
// One level of the map: a square for each passage, filled as far as its stars go
function mapRow(l) {
  const list = PASSAGES.filter(p => p.level == l), begun = list.filter(p => sum(starsOf(p.id))).length;
  return el('div', {}, el('h3', { textContent: `HSK ${levelName(l)}: ${begun} of ${list.length} done` }), el('div', { className: 'squares' }, ...list.map((p, i) => {
    const n = sum(starsOf(p.id)), b = el('button', { title: p.title, className: n ? n > 14 ? 'full' : 'some' : '', onclick: () => practise(p.id) }, String(i + 1), el('small', { textContent: n ? n > 14 ? '✓' : n + ' ★' : '' }));
    b.setAttribute('aria-label', `${p.titleEn}, ${n} of 15 stars`); return b;
  })));
}
// The last 30 results: accuracy and speed as lines, and all of them as a table
function drawResults() {
  const log = st.game.log.slice(-30), name = x => { const p = find(x.id); return p ? p.title : 'A page'; }, date = x => new Date(x.t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const tell = (x, value) => `${date(x)}, ${name(x)}, ${EX[ORDER[x.ex]].toLowerCase()}: ${value}`;
  $('charts').replaceChildren(...(log.length < 2 ? [el('p', { className: 'soft', textContent: 'Finish two exercises. Then you see here how you improve.' })] : [
    chart('Accuracy', log, x => x.a, v => v + '%', tell, 100), chart('Speed', log.filter(x => x.c), x => x.c, v => v + ' characters a minute', tell)]));
  $('results').hidden = !log.length;
  $('results').lastElementChild.replaceChildren(el('tr', {}, ...['Day', 'Passage', 'Exercise', 'Right', 'Speed'].map(t => el('th', { textContent: t }))), ...log.slice().reverse().map(x => el('tr', {}, ...[date(x), find(x.id) ? el('button', { textContent: name(x), onclick: () => practise(x.id) }) : name(x), EX[ORDER[x.ex]], x.a + '%', x.c || '–'].map(t => el('td', {}, t)))));
}
function chart(title, log, value, say, tell, top) {
  const box = el('figure', { className: 'chart' }, el('h3', { textContent: title })), v = log.map(value), t = Progress.trend(v);
  if (!t) { box.append(el('p', { className: 'soft', textContent: 'Finish two “Copy it” exercises to see your speed.' })); return box; }
  const W = 340, H = 130, L = 34, R = 10, step = top ? 10 : Math.max(10, Math.ceil(Math.max(...v) / 40) * 10), high = top || Math.ceil((Math.max(...v) + 1) / step) * step, low = top ? Math.min(90, Math.floor(Math.min(...v) / 10) * 10) : 0;
  const x = i => L + i * (W - L - R) / (v.length - 1), y = n => 10 + (high - n) / (high - low) * (H - 20);
  const s = (tag, o, text) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in o) e.setAttribute(k, o[k]); if (text != null) e.textContent = text; return e; };
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${title}: now ${say(t.now)}, before ${say(t.before)}` });
  for (const n of [low, (low + high) / 2, high]) svg.append(s('line', { x1: L, x2: W - R, y1: y(n), y2: y(n), class: 'grid' }), s('text', { x: L - 6, y: y(n) + 4, 'text-anchor': 'end' }, Math.round(n)));
  const at = s('line', { y1: 10, y2: H - 10, class: 'at' }), dot = s('circle', { r: 5 }), note = el('figcaption', { className: 'soft' });
  svg.append(at, s('polyline', { points: v.map((n, i) => x(i).toFixed(1) + ',' + y(n).toFixed(1)).join(' ') }), dot);
  const show = i => { dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(v[i])); at.setAttribute('x1', x(i)); at.setAttribute('x2', x(i)); note.textContent = tell(log[i], say(v[i])); };
  const near = e => { const r = svg.getBoundingClientRect(); show(Math.max(0, Math.min(v.length - 1, Math.round(((e.clientX - r.left) / r.width * W - L) / (W - L - R) * (v.length - 1))))); };
  svg.addEventListener('pointermove', near); svg.addEventListener('pointerdown', near); show(v.length - 1);
  box.append(el('p', {}, el('b', { textContent: say(t.now) }), ' ', el('span', { textContent: t.now > t.before ? `▲ ${t.now - t.before} better than before` : t.now < t.before ? `Before: ${say(t.before)}` : 'The same as before' })), svg, note);
  return box;
}
const meter = part => { const m = el('div', { className: 'meter' }, el('i')); m.firstChild.style.width = Math.max(0, Math.min(100, part * 100)) + '%'; return m; };
function saveCopy() {
  const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ app: KEY, st, pages: bare() })], { type: 'application/json' })), download: `chinese-typing-${Progress.day(Date.now())}.json` });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function loadCopy(file) {
  let o = null; try { if (file.size < 2e7) o = JSON.parse(await file.text()); } catch {}
  if (!isObj(o) || o.app != KEY || !isObj(o.st) || !Array.isArray(o.pages)) return alert('This file is not a copy from this site, or it is damaged. Nothing was changed. Choose a file that “Save a copy” made.');
  const copy = tidy(o.st), more = tidyPages(o.pages);
  if (!confirm(`Replace the progress on this device (${plural(st.game.points, 'point')}) with this copy (${plural(copy.game.points, 'point')}, ${plural(more.length, 'page')})? Your pages here stay.`)) return;
  st = copy; pages = tidyPages([...more, ...pages]); st.runs = []; Sound.on = st.sound;
  if (![save(), savePages()].every(Boolean)) alert('This browser could not save the copy. It will be gone when you close the site.'); P = null; load(find(st.id) ? st.id : '1-1'); openMe();
}

// ---------- account and reminders (account.js). The screens ask one thing at a time, so that they work with speech input too
const YOUNG = 'hanzi-typing-young', young = () => { try { return !!localStorage.getItem(YOUNG); } catch { return false; } };
const jsonOf = o => JSON.parse(JSON.stringify(o).replace(/\\u0000|\\ud[89a-f][\da-f]{2}/gi, ''));      // characters that a database refuses
const share = () => jsonOf({ game: st.game, words: st.words, book: st.book, best: st.best, top: st.top, set: { id: st.id, ex: st.ex, letters: st.letters, pinyin: st.pinyin, peek: st.peek, aloud: st.aloud, met: st.met, from: st.from }, pages: bare() });
// What the account has, after merging. In the middle of practice the open text and its settings stay as they are. letters: is this keyboard's matter
function take(d, fresh) {
  const { id, ex, letters, pinyin, aloud, from } = st, at = ['home', 'me', 'account'].find(v => !$(v).hidden), next = tidy({ ...st, ...d, ...d.set }), old = [st, pages];
  if (!at) Object.assign(next, { id, ex, pinyin, aloud, from });
  if (!at || !fresh) next.letters = letters;
  st = next; pages = tidyPages(d.pages);
  if (!store(KEY, st) || !store(PAGES, bare())) { [st, pages] = old; store(KEY, st); store(PAGES, bare()); return false; }
  if (at) reopen(at); else menus();
  return true;
}
function reopen(at) {
  const a = area, was = up; if (P && P.id == st.id && !P.own) return at == 'me' ? openMe() : menus();
  up = false; P = null; load(find(st.id) ? st.id : '1-1'); up = was;
  if (at == 'me') openMe(); else if (at == 'account') { view('account'); menus(); } else goHome(a == 'mine' && pages.length ? 'mine' : 'learn');
}
function emptyDevice() { const { size, sound } = st; st = tidy({ size, sound, met: true }); pages = []; store(KEY, st); store(PAGES, []); try { localStorage.removeItem(DRAFT); } catch {} P = null; reopen(['home', 'me', 'account'].find(v => !$(v).hidden) || 'home'); }
const LINE = { server: 'No answer from the server. Check your internet and try again.', wait: 'Too many tries. Wait a minute, then try again.', email: 'This address does not work. Check it and try again.', code: 'This code is wrong or too old. Check the newest mail.', card: 'This code is wrong. Check each letter. Your teacher can give you a new card.', other: 'The progress on this device is in another account. Use the same email address as before.' };
// One step: a heading, a line, at most one field, buttons. act gets the field's text and gives a line when something is wrong
function step({ title, say = '', field, buttons }) {
  const input = field && el(field.rows ? 'textarea' : 'input', { id: 'afield', ...field }), msg = $('amsg'); if (input) input.setAttribute('aria-labelledby', 'accounth');
  $('accounth').textContent = title; $('asay').replaceChildren(...[].concat(say)); $('afields').replaceChildren(...(input ? [input] : [])); msg.textContent = '';
  const run = async act => {
    const all = [...$('abuttons').children]; if (all.some(b => b.disabled)) return; all.forEach(b => b.disabled = true); msg.textContent = '';
    let bad = ''; try { bad = await act(input ? input.value.trim() : ''); } catch { bad = LINE.server; }
    if (bad) { msg.textContent = bad; if (input && input.isConnected) input.focus(); } all.forEach(b => b.disabled = false);
  };
  $('abuttons').replaceChildren(...buttons.map(([name, act, main]) => el('button', { type: 'button', className: main ? 'main' : '', onclick: () => run(act) }, name)));
  $('aform').onsubmit = e => { e.preventDefault(); run(buttons[0][1]); };
  if (input && field.auto) input.oninput = () => { if (field.auto.test(input.value.trim())) run(buttons[0][1]); };
  view('account'); (input || $('accounth')).focus();
}
let after = null;                                // what the student wanted when we asked to sign in first
const signedIn = go => { if (Account.me && Account.state != 'again') return go(); after = go; return openAccount(); };
const closeAccount = () => { after = null; if (history.state && history.state.work) history.back(); else goHome('learn'); };
const notNow = ['Not now', () => { st.later = true; save(); closeAccount(); }];
function openAccount() {
  const m = Account.me; if (m) return Account.isCard ? askCard() : askCode(m.email);
  // A neutral question, before anything else is asked. The year is not saved. Whoever may be under 13 keeps practising without an account
  step({ title: 'What year were you born?', say: 'An account saves your progress on all your devices. The year is not saved.', field: { inputMode: 'numeric', maxLength: 4, autocomplete: 'bday-year' }, buttons: [['Next', y => {
    const now = new Date().getFullYear(); if (!/^\d{4}$/.test(y) || +y > now || +y < now - 120) return 'Type the year with 4 digits.';
    if (now - y <= 13) { try { localStorage.setItem(YOUNG, 1); } catch {} step({ title: 'You can go on without an account', say: 'Your progress is saved on this device. For another device, ask a parent or your teacher to use “Save a copy” under Progress. Did your teacher give you a student card? Then sign in with it.', buttons: [['Back to practice', closeAccount, true], ['I have a student card', () => askCard()]] }); return; }
    askEmail();
  }, true], ['I have a student card', () => askCard()], notNow] });
}
const askEmail = (was = '') => step({ title: 'What is your email address?', say: [el('span', { textContent: 'We send you a code. There is no password. ' }), el('button', { type: 'button', className: 'plain', textContent: 'What is saved?', onclick: e => { e.target.replaceWith(el('span', { textContent: PRIVATE + ' ' }), el('button', { type: 'button', className: 'plain', textContent: 'Read all', onclick: openPrivacy })); } })],
  field: { type: 'email', autocomplete: 'email', autocapitalize: 'off', spellcheck: false, value: was }, buttons: [['Send me a code', async mail => { mail = mail.replace(/\s+/g, '').toLowerCase(); return /^[^@]+@[^@]+\.[^@.]{2,}$/.test(mail) && !/\.invalid$/.test(mail) ? askCode(mail) : LINE.email; }, true], notNow] });
const PRIVATE = 'Your email address, your points, stars, days and words, your settings and the texts you added yourself. Photos stay on your device. Only you can read it with your sign-in, and the people who run this site can reach it to keep it working. You can delete it all at any time under Progress.';
async function askCode(mail) {
  const bad = await Account.code(mail); if (bad) return LINE[bad];
  step({ title: 'Type the code from the mail', say: `We sent 6 digits to ${mail}. No mail? Look in the spam folder.`, field: { inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 12, auto: /^(\d\s*){6}$/ },
    buttons: [['Sign in', async c => { c = c.replace(/\D/g, ''); if (c.length != 6) return 'The code has 6 digits.'; const bad = await Account.enter(mail, c); if (bad) return LINE[bad]; const go = after; after = null; if (go) return go(); Account.me.remind || !canRemind() ? closeAccount() : askTime(true); }, true],
      ['Send a new code', async () => { const bad = await Account.code(mail); return bad ? LINE[bad] : 'A new code is on its way.'; }], ...(Account.me ? [] : [['Another address', () => askEmail(mail)]])] });
}
// A child signs in with the code on the card. On a school's device the last child's work may still be there
const askCard = () => step({ title: 'What is the code on your card?', say: 'It has 12 letters and digits.', field: { autocapitalize: 'characters', autocomplete: 'off', spellcheck: false, maxLength: 20 }, buttons: [['Sign in', async c => {
  c = c.replace(/[^\da-z]/gi, '').toUpperCase(); if (c.length != 12) return `The code has 12 letters and digits. You typed ${c.length}.`;
  const enter = async fresh => { if (fresh) emptyDevice(); const bad = await Account.card(c); if (bad) return LINE[bad]; after = null; st.met = true; save(); closeAccount(); };
  if (Account.me || !st.game.done) return enter(false);
  step({ title: 'Who did the practice on this device?', say: `There are ${plural(st.game.points, 'point')} here without an account.`, buttons: [['It was me. Keep it', () => enter(false)], ['Somebody else. Start new', () => enter(true)]] });
}, true], ['Back', () => closeAccount()]] });
const way = () => Account.way();
// Reminders by email need a mail service on the server (mail: true in config.js). Without it they are never offered
const byMailToo = () => !!(window.SERVER && SERVER.mail), canRemind = () => way() == 'push' || byMailToo() && way() != 'no';
// The same time tomorrow is when most people are free again. first: right after signing in
function askTime(first) {
  const r = Account.me && Account.me.remind, d = new Date(), w = way(), mail = w != 'push', two = n => String(n).padStart(2, '0');
  const why = { home: 'On this device the reminder comes by email. For a notification instead: tap Share, then Add to Home Screen, and sign in there.', denied: 'Notifications are blocked in this browser’s settings, so the reminder comes by email.' }[w] || '';
  const set = byMail => async at => {
    if (!/^\d\d:\d\d/.test(at)) return 'Choose a time.';
    const got = await Account.remind(at.slice(0, 5), byMail); if (got == 'push' || got == 'mail') { done(); return; }
    askTime(first); if (byMailToo()) $('amsg').textContent = 'No notifications, then. You can have the reminder by email.';
  };
  const done = () => first ? closeAccount() : openMe(), none = ['No more reminders', async () => { await Account.noReminder(); done(); }];
  if (mail && !byMailToo()) return step({ title: w == 'home' ? 'Reminders need the app on your home screen' : 'Notifications are blocked', say: w == 'home' ? 'Tap Share, then Add to Home Screen. Open the app from there, sign in and choose a time.' : 'Allow notifications for this site in your browser’s settings, then choose a time here.', buttons: [[first ? 'Go to practice' : 'Back', done, true], ...(r ? [none] : [])] });
  step({ title: first ? 'You are signed in. Shall we remind you each day?' : 'When shall we remind you?', say: ['At most once a day, and never on a day you have practised. ' + why], field: { type: 'time', value: r ? r.at : two(d.getHours()) + ':' + two(d.getMinutes() - d.getMinutes() % 5) },
    buttons: [[mail ? 'Remind me by email' : 'Remind me', set(mail), true], r ? none : [first ? 'No, thanks' : 'Back', done]] });
}
function showAccount() {
  const m = window.Account && Account.me; $('mine').hidden = !window.Account || !m && young();
  const card = !!m && Account.isCard, mail = m && (card ? 'Student card' + (m.groups && m.groups[0] ? ' of ' + m.groups[0].me : '') : m.email);
  $('class').hidden = !window.Account; $('join').hidden = $('teacher').hidden = card || !m && young(); $('card').hidden = !!m;
  $('groups').replaceChildren(...(m && m.groups || []).map(g => el('p', {}, el('b', { textContent: g.name }), `, ${g.school}, as ${g.me}. Your teachers see your practice. `, card ? '' : el('button', { className: 'plain', textContent: 'Leave', onclick: () => leaveClass(g) }))));
  $('where').textContent = m ? 'A copy as a file, for yourself.' : 'Everything is saved in this browser only. Save a copy to move it to another phone or computer.'; if (!window.Account) return;
  const r = m && m.remind, b = (textContent, onclick, className = '') => el('button', { textContent, onclick, className });
  $('minesay').textContent = !m ? 'Sign in, and your progress is on all your devices.' : { again: `Sign in again as ${mail} to go on saving.`, saving: 'Saving…', offline: `${mail}. Not saved yet: no connection. It is safe on this device and goes out later.`, full: 'This browser has no space left, so nothing new is shared.' }[Account.state] || `${mail}. Saved.`;
  if (r) $('minesay').append(` Reminder at ${r.at}${r.mail ? ' by email' : ''}.`);
  const gone = async force => { $('minesay').textContent = 'Signing out…'; if (await Account.leave(force)) return openMe(); if (confirm('Your newest progress is not in your account yet, because there is no connection. Sign out and lose it?')) gone(true); else openMe(); };
  fill($('minedo'), ...(!m ? [b('Sign in', () => openAccount(), 'main')] : [...(Account.state == 'again' ? [b('Sign in again', async () => { const bad = await openAccount(); if (bad) $('minesay').textContent = bad; }, 'main')] : way() == 'no' || card ? [] : [b(r ? 'Change reminder' : 'Remind me each day', () => askTime(false))]),
    b('Sign out', () => gone(false)), ...(card ? [] : [b('Delete my account', () => step({ title: 'Delete your account?', say: 'Your email address and everything saved in your account are deleted for good. What is on this device stays here.', buttons: [['Delete my account', async () => { await Account.erase(); openMe(); }], ['Keep it', () => openMe(), true]] }))])]));
}
// ---------- classes. A student joins with a code or a link, the teacher sees who practises
const oneLine = t => t.replace(/\s+/g, ' ').trim();
const SEES = 'Your teachers see your name in the class, your points, the days you practised, your results and the words you missed and your homework. Not your email address and not the texts you added. You can leave at any time under Progress.';
const joinClass = (code = '') => code ? tryCode(code) : step({ title: 'What is the class code?', say: 'Your teacher has it. It has 6 letters and digits.', field: { autocapitalize: 'characters', autocomplete: 'off', spellcheck: false, maxLength: 20 }, buttons: [['Next', tryCode, true], ['Back', () => openMe()]] });
async function tryCode(c) {
  c = c.replace(/[^\da-z]/gi, '').toUpperCase(); if (c.length != 6) return 'The code has 6 letters and digits.';
  const [k] = await Account.rpc('find_class', { code: c }); if (!k) return 'There is no class with this code. Ask your teacher for it again.';
  const had = (Account.me.groups || []).find(g => g.id == k.id);
  step({ title: `What is your name in “${k.name}”?`, say: `${k.school}. ${SEES}`, field: { autocomplete: 'name', maxLength: 40, value: had ? had.me : '' }, buttons: [['Join the class', async name => {
    name = oneLine(name); if (!name) return 'Type the name your teacher knows.';
    const bad = await Account.rpc('join_class', { code: c, name }); if (bad) return bad == 'seats' ? 'There is no free place in this class. Tell your teacher.' : 'There is no class with this code any more.';
    await Account.groups(); openMe(); $('class').scrollIntoView({ block: 'center' });
  }, true], ['Not now', () => openMe()]] });
}
async function leaveClass(g) { if (!confirm(`Leave “${g.name}”? Your teachers no longer see your practice.`)) return; try { await Account.rpc('leave_class', { class: g.id }); await Account.groups(); } catch { alert(LINE.server); } openMe(); }
async function openClass() {
  if (location.hash == '#mic' && window.Speech) return micLog();
  if (location.hash == '#privacy') { try { history.replaceState(history.state, '', location.href.split('#')[0]); } catch {} return openPrivacy(); }
  if (location.hash == '#owner' && window.Account && !young()) { try { history.replaceState(history.state, '', location.href.split('#')[0]); } catch {} return signedIn(() => openOwner().catch(() => alert(LINE.server))); }
  if (location.hash == '#teach' && window.Account && !young()) { try { history.replaceState(history.state, '', location.href.split('#')[0]); } catch {} st.met = true; save(); return signedIn(() => openTeach().catch(() => alert(LINE.server))); }
  const m = /^#class=([\da-z]{6})/i.exec(location.hash); if (!m || !window.Account) return;
  try { history.replaceState(history.state, '', location.href.split('#')[0]); } catch {}
  if (young() && !Account.me) return step({ title: 'Ask your teacher for a student card', say: 'With the code on the card you can join the class.', buttons: [['I have a student card', () => askCard(), true], ['Go to practice', closeAccount]] });
  st.met = true; save();
  const go = () => tryCode(m[1]).then(bad => { if (bad) step({ title: 'This link does not work', say: bad, buttons: [['Go to practice', closeAccount, true]] }); }, () => step({ title: 'This link did not open', say: LINE.server, buttons: [['Try again', go, true], ['Go to practice', closeAccount]] }));
  signedIn(go);
}
$('join').onclick = () => signedIn(joinClass); $('card').onclick = () => askCard();
$('teacher').onclick = () => signedIn(async () => { $('teacher').disabled = true; try { await openTeach(); } catch { alert(LINE.server); } finally { $('teacher').disabled = false; } });

// ---------- the teacher's side: school > classes > students. ALL is the school's own page, for its admins
const ALL = 'all'; let refresh = null, schools = [], school = null, classes = [], cls = '';
const admin = () => school && school.role == 'admin';
async function openTeach(sid = school && school.id, id = cls) {
  refresh = showTeach;
  const [list, open] = await Promise.all([Account.rpc('my_schools'), Account.rpc('my_invites')]); schools = list;
  if (open.length) return answerInvite(open[0]);
  school = schools.find(s => s.id == sid) || schools[0] || null; if (!school) return newSchool();
  classes = await Account.rpc('my_classes', { school: school.id });
  if (!classes.length && !admin()) cls = ''; else cls = classes.some(c => c.id == id) || id == ALL && admin() ? id : admin() && classes.length != 1 ? ALL : classes[0].id;
  if (admin() && !classes.length && school.used == 0 && !school.seen) { school.seen = true; if (!schools[1]) return newClass(); }
  area = 'me'; view('teach'); menus(); scrollTo(0, 0); await showTeach();
}
const answerInvite = o => step({ title: `Join “${o.name}” as a teacher?`, say: 'Type your name. Your students and the other teachers see it.', field: { autocomplete: 'name', maxLength: 40 }, buttons: [['Join', async me => {
  me = oneLine(me); if (!me) return 'Type your name.'; await Account.rpc('answer_invite', { school: o.id, me, yes: true }); await openTeach(o.id, '');
}, true], ['No', async () => { await Account.rpc('answer_invite', { school: o.id, me: '', yes: false }); openMe(); }]] });
const newSchool = () => step({ title: 'What is your school called?', say: 'Do you teach on your own? Then type your own name. If your school is here already, ask its admin to invite you instead.', field: { autocomplete: 'organization', maxLength: 80 }, buttons: [['Next', name => {
  name = oneLine(name); if (!name) return 'Type a name.';
  step({ title: 'What is your name?', say: `As your students in “${name}” know you.`, field: { autocomplete: 'name', maxLength: 40 }, buttons: [['Next', async me => { me = oneLine(me); if (!me) return 'Type your name.'; await openTeach(await Account.rpc('make_school', { name, me }), ''); }, true], ['Back', newSchool]] });
}, true], ['Back', () => openMe()]] });
const newClass = () => step({ title: 'What is the class called?', say: 'For example “HSK 3, Monday”. You get a code for your students.', field: { autocomplete: 'off', maxLength: 60 }, buttons: [['Make the class', async name => {
  name = oneLine(name); if (!name) return 'Type a name.'; const id = await Account.rpc('make_class', { school: school.id, name }); await openTeach(school.id, id);
}, true], ['Back', () => { school.seen = true; view('teach'); menus(); return showTeach(); }]] });
const tryDo = async (question, act) => { if (question && !confirm(question)) return; try { await act(); } catch { alert(LINE.server); } };
const btn = (textContent, onclick, className = '') => el('button', { textContent, onclick, className });
async function showTeach() {
  fill($('tschools'), ...(schools.length > 1 ? schools.map(s => press(btn(s.name, () => tryDo('', () => openTeach(s.id, ''))), s == school)) : []));
  const pick = id => () => { cls = id; $('tbody').replaceChildren(); showTeach(); };
  fill($('tclasses'), ...(admin() ? [press(btn('Whole school', pick(ALL)), cls == ALL)] : []), ...classes.map(c => press(btn(c.name, pick(c.id)), c.id == cls)), btn('New class', newClass));
  if (cls == ALL) return showSchool(); if (cls) return showClass();
  $('tbody').replaceChildren(el('h2', { textContent: school.name }), el('p', { textContent: 'You have no class yet. Make one, or ask a colleague to add you to theirs.' }), btn('Leave this school', leaveSchool, 'plain'));
}
const noAnswer = () => $('tbody').replaceChildren(el('p', { textContent: LINE.server }), btn('Try again', showTeach));
const leaveSchool = () => tryDo(`Leave “${school.name}”? You no longer see its classes.${admin() ? ' If you are the last person there, the school and its classes are deleted.' : ''}`, async () => { await Account.rpc('remove_staff', { school: school.id, person: Account.me.uid }); school = null; cls = ''; openMe(); });
async function showSchool() {
  const o = school; let staff; try { [staff, classes, schools] = await Promise.all([Account.rpc('staff_list', { school: o.id }), Account.rpc('my_classes', { school: o.id }), Account.rpc('my_schools')]); } catch { return noAnswer(); }
  if (school != o || cls != ALL) return; school = schools.find(s => s.id == o.id); if (!school) return openMe();
  const n = sum(classes.map(c => c.students)), did = sum(classes.map(c => c.active)), left = school.seats - school.used, again = () => showTeach();
  $('tbody').replaceChildren(el('h2', { textContent: school.name }), el('p', { textContent: `${plural(school.used, 'student')}, ${school.seats} seats${school.until ? `, until ${new Date(school.until + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}.${left <= 0 ? ' All seats are taken: no new student can join.' : left <= 5 ? ` Only ${left} left.` : ''}` }),
    el('h3', { textContent: 'Classes' }), ...(classes.length ? [el('div', { className: 'lines' }, ...classes.map(c => el('button', { onclick: () => { cls = c.id; $('tbody').replaceChildren(); showTeach(); } }, el('b', { textContent: c.name }), el('span', { textContent: c.teachers.join(', ') || 'No teacher' }), el('span', { textContent: c.students ? `${c.active} of ${c.students} practised in the last 7 days` : 'No students yet' }))))] : [el('p', { className: 'soft', textContent: 'No classes yet.' })]),
    ...(classes.length > 1 && n ? [el('p', { className: 'soft', textContent: `All classes together: ${did} of ${n} practised in the last 7 days.` })] : []),
    el('h3', { textContent: 'Teachers' }), el('div', { className: 'lines' }, ...staff.map(p => el('div', {}, el('b', { textContent: p.open ? p.email : p.name }), el('span', { textContent: p.open ? 'Invited, not here yet' : p.email }), el('span', { textContent: p.role == 'admin' ? 'Admin' : 'Teacher' }),
      p.open ? btn('Cancel', () => tryDo('', async () => { await Account.rpc('drop_invite', { school: o.id, email: p.email }); again(); }), 'plain')
        : p.person == Account.me.uid ? el('span', { textContent: 'You' })
          : el('span', { className: 'row' }, btn(p.role == 'admin' ? 'Make teacher' : 'Make admin', () => tryDo(p.role == 'admin' ? '' : `Make ${p.name} an admin? An admin sees every class and can remove people.`, async () => { await Account.rpc('set_role', { school: o.id, person: p.person, role: p.role == 'admin' ? 'teacher' : 'admin' }); again(); }), 'plain'), btn('Remove', () => tryDo(`Remove ${p.name} from the school? Their classes stay.`, async () => { await Account.rpc('remove_staff', { school: o.id, person: p.person }); again(); }), 'plain'))))),
    btn('Invite a teacher', inviteTeacher), btn('Leave this school', leaveSchool, 'plain last'));
}
const inviteTeacher = () => step({ title: 'What is the teacher’s email address?', say: 'They sign in here with this address and see your invitation.', field: { type: 'email', autocomplete: 'off', autocapitalize: 'off', spellcheck: false }, buttons: [['Invite', async mail => {
  mail = mail.replace(/\s+/g, '').toLowerCase(); if (!/^[^@]+@[^@]+\.[^@.]{2,}$/.test(mail)) return LINE.email; await Account.rpc('invite', { school: school.id, email: mail, role: 'teacher' });
  const url = location.href.split('#')[0] + '#teach'; step({ title: 'Now send them the link', say: `We do not send a mail. Send ${mail} this link: ${url}`, buttons: [[SEND + ' link', async () => { await send($('abuttons').firstChild, { title: school.name, url }); }, true], ['Done', () => openTeach(school.id, ALL)]] });
}, true], ['Back', () => openTeach(school.id, ALL)]] });
async function classTeachers(c) {
  const list = await Account.rpc('class_staff', { class: c.id });
  step({ title: `Who teaches “${c.name}”?`, say: 'They see this class and its students. Choose a name to change it.', buttons: [['Done', () => openTeach(school.id, c.id), true], ...list.map(p => [`${p.name}: ${p.teaches ? 'yes' : 'no'}`, async () => { await Account.rpc('set_teacher', { class: c.id, person: p.person, yes: !p.teaches }); await classTeachers(c); }])] });
}
// For Excel and Google Sheets. A name that starts like a formula gets a mark in front, so that it stays a name
function saveTable(c, all, today, work) {
  const cell = v => { v = String(v); if (/^[=+\-@\t]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  const rows = [['Name', 'Last practice', 'Days practised (last 7)', 'Points this week', 'Points in all', 'Accuracy % (last 10 texts)', `Homework done (of ${work.length})`, 'Missed words'], ...all.map(s => [s.name, s.last || '', s.week.filter(Boolean).length, s.sum, s.points, s.right == null ? '' : s.right, work.filter(h => h.done.some(d => d.student == s.id && d.parts >= h.n)).length, s.words.join(' ')])];
  const a = el('a', { href: URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })), download: `${c.name.replace(/[^\p{L}\p{N}]+/gu, '-')}-${today}.csv` });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
// ---------- homework, the teacher's side
const lateFor = (h, d) => d.day > h.due;
function homeworkPart(c, work, all) {
  const row = h => {
    const done = h.done.filter(d => d.parts >= h.n), who = id => (all.find(s => s.id == id) || {}).name || '', open = all.filter(s => !done.some(d => d.student == s.id));
    const some = s => { const d = h.done.find(d => d.student == s.id); return d ? `${s.name} (${d.parts} of ${h.n} parts)` : s.name; };
    return el('details', { className: 'pupil task' }, el('summary', {}, el('b', zh(h.title)), el('span', { textContent: EX[ORDER[h.ex]] }), el('span', { textContent: h.due < Progress.day(Date.now()) ? 'ended ' + dayName(h.due) : dueText(h.due) }), el('span', { textContent: `${done.length} of ${all.length} done` })),
      el('div', {}, ...(done.length ? [el('h3', { textContent: 'Done' }), el('ul', {}, ...done.map(d => el('li', { textContent: `${who(d.student)}, ${d.a}% right${lateFor(h, d) ? `, late: ${dayName(d.day)}` : ''}` })))] : []), ...(open.length ? [el('h3', { textContent: 'Not done yet' }), el('p', { textContent: open.map(some).join(', ') })] : []),
        btn('Delete this homework', () => tryDo(`Delete the homework “${h.title}” and its results?`, async () => { await Account.rpc('drop_homework', { homework: h.id }); showTeach(); }))));
  };
  return [el('h2', { textContent: 'Homework' }), ...(work.length ? [el('div', {}, ...work.slice(0, 5).map(row)), ...(work.length > 5 ? [el('details', { className: 'older' }, el('summary', { textContent: 'Older homework' }), ...work.slice(5).map(row))] : [])] : []), btn('Give homework', () => pickText(c), 'main'), ...(all.length ? [el('h2', { textContent: 'Students' })] : [])];
}
const toClass = c => ['Back', () => openTeach(school.id, c.id)];
const pickText = c => withWords(() => step({ title: 'Which text?', say: 'A photo from a book? Add it under My pages first, then choose it here.', buttons: [...(pages.length ? [['From my pages', () => pickPage(c)]] : []), ['Type or paste a text', () => pasteText(c)],
  ...LEVELS.map(l => ['HSK ' + levelName(l), () => step({ title: 'HSK ' + levelName(l), say: 'Which text?', buttons: [...PASSAGES.filter(p => p.level == l).map(p => [el('span', {}, el('b', zh(p.title)), ' ' + p.titleEn), () => pickEx(c, { ref: p.id, title: p.title, body: null, n: 1 })]), ['Back', () => pickText(c)]] })]), toClass(c)] }));
const pickPage = c => step({ title: 'Which page?', say: '', buttons: [...pages.slice(0, 40).map(p => [el('b', zh(p.title)), () => ownText(c, p)]), ['Back', () => pickText(c)]] });
function ownText(c, p) { partsOf(p); if (p.text.length > 6000) return 'This page is too long for homework. Cut it into two pages.'; pickEx(c, { ref: null, title: p.title, body: p.text, n: p.n }); }
const pasteText = c => step({ title: 'Type or paste the text', say: 'It is also saved under My pages.', field: { rows: 6, lang: 'zh', spellcheck: false }, buttons: [['Next', t => { const page = putPage('', Lesson.clean(t)); return page ? ownText(c, page) : 'There is no Chinese in this text yet.'; }, true], ['Back', () => pickText(c)]] });
const pickEx = (c, h) => step({ title: 'Which exercise?', say: [el('b', zh(h.title)), h.n > 1 ? `, in ${h.n} parts` : ''], buttons: [...[['Copy it', 'They see the text and type or read it'], ['Fill the gaps', 'Some words are hidden'], ['From pinyin', 'They see only the pinyin']].map(([n, t], ex) => [el('span', {}, el('b', { textContent: n }), ' ' + t), () => pickDue(c, { ...h, ex })]), ['Back', () => pickText(c)]] });
function pickDue(c, h) {
  const t = new Date, key = n => Progress.day(new Date(t.getFullYear(), t.getMonth(), t.getDate() + n, 12)), give = async due => { if (!/^\d{4}-\d\d-\d\d$/.test(due) || due < key(0) || due > key(365)) return 'Choose a day from today on.'; await Account.rpc('add_homework', { class: c.id, ...h, due }); await openTeach(school.id, c.id); };
  step({ title: 'When is it due?', say: '', field: { type: 'date', value: key(7), min: key(0), max: key(365) }, buttons: [['Give homework', give, true], ['Due tomorrow', () => give(key(1))], ['Back', () => pickEx(c, h)]] });
}
// ---------- student cards
const makeCards = c => step({ title: 'Who needs a card?', say: 'For children, or anyone without an email address. One name on each line, first names only. Your school must have the parents’ consent where the law asks for it.', field: { rows: 6, spellcheck: false, autocomplete: 'off' }, buttons: [['Make the cards', async t => {
  const names = t.split(/[\n,;，；、]+/).map(oneLine).filter(Boolean); if (!names.length) return 'Type at least one name.'; if (names.length > 60) return 'At most 60 names at once.';
  const r = await Account.cards({ class: c.id, names }); if (r.bad) return `There are not enough free seats for ${plural(names.length, 'student')}.`; showCards(c, r.cards, names.length - r.cards.length);
}, true], toClass(c)] });
const spaced = code => code.replace(/(.{4})(?=.)/g, '$1 ');
function showCards(c, list, lost = 0) {
  refresh = null; view('teach'); menus(); scrollTo(0, 0); fill($('tschools')); fill($('tclasses'));
  const site = location.href.split('#')[0].replace(/^https?:\/\//, '').replace(/index\.html$/, '');
  $('tbody').replaceChildren(el('h2', { textContent: list.length > 1 ? plural(list.length, 'student card') : 'Student card' }), el('p', { className: 'noprint', textContent: `Print them or copy them now. The codes are shown only once.${lost ? ` ${plural(lost, 'card')} could not be made. Try those again.` : ''}` }),
    el('div', { className: 'row noprint' }, btn('Print', () => print(), 'main'), btn('Copy all', async e => { const b = e.currentTarget, ok = await copyText(list.map(k => `${k.name}\t${spaced(k.code)}`).join('\n')); b.textContent = ok ? 'Copied' : 'Copying failed'; }), btn('Done', () => { if (confirm('Did you print or copy the codes? They are shown only once.')) openTeach(school.id, c.id).catch(() => openMe()); })),
    el('div', { className: 'cards' }, ...list.map(k => el('div', {}, el('b', { textContent: k.name }), el('span', { textContent: c.name }), el('code', { textContent: spaced(k.code) }), el('small', { textContent: `1. Open ${site}` }), el('small', { textContent: '2. Progress, “I have a student card”' }), el('small', { textContent: '3. Type the code. Do not show it to others.' })))));
}
// ---------- the page of whoever runs the site: which schools there are and what they have paid for
async function openOwner() {
  const list = await Account.rpc('all_schools'); if (!list.length) return openMe(); refresh = openOwner; area = 'me'; view('teach'); menus(); fill($('tschools')); fill($('tclasses'));
  $('tbody').replaceChildren(el('h2', { textContent: plural(list.length, 'school') }), el('div', { className: 'lines' }, ...list.map(s => el('button', { onclick: () => setSeats(s) }, el('b', { textContent: s.name }), el('span', { textContent: s.contact || '' }), el('span', { textContent: `${s.used} of ${plural(s.seats, 'seat')}${s.until ? ', until ' + s.until : ''}` }), el('span', { textContent: `${plural(s.teachers, 'teacher')}, ${s.active} active this week` })))));
}
const setSeats = s => step({ title: `How many seats for “${s.name}”?`, say: `${plural(s.used, 'student')} now.`, field: { inputMode: 'numeric', maxLength: 6, value: s.seats }, buttons: [['Next', n => { if (!/^\d+$/.test(n)) return 'Type a number.';
  step({ title: 'Paid until which day?', say: 'After it the free 30 seats count again. Nobody is thrown out.', field: { type: 'date', value: s.until || '' }, buttons: [['Save', async d => { if (!d) return 'Choose a day, or “No end”.'; await Account.rpc('set_seats', { school: s.id, seats: +n, until: d }); await openOwner(); }, true], ['No end', async () => { await Account.rpc('set_seats', { school: s.id, seats: +n, until: null }); await openOwner(); }], ['Back', () => setSeats(s)]] }); }, true], ['Back', () => openOwner()]] });
// One student of the report, as numbers. Everything is cleaned first: it comes from someone else's browser
function readStudent(r, today) {
  const g = Progress.clean({ points: r.points, days: r.days, log: r.log }), week = []; let key = today; for (let i = 0; i < 7; i++, key = Progress.before(key)) week.unshift(g.days[key] ? g.days[key].p : 0);
  const last = Object.keys(g.days).filter(k => k <= today).sort().pop(), away = last ? daysAway({ [last]: 1 }, today) : -1, ten = g.log.slice(-10);
  return { id: r.student, name: String(r.name), points: g.points, week, sum: sum(week), away, last, log: g.log, right: ten.length ? Math.round(sum(ten.map(x => x.a)) / ten.length) : null, words: (Array.isArray(r.words) ? r.words : []).filter(w => typeof w == 'string' && HAN.test(w)) };
}
const ago = n => n < 0 ? 'Not started yet' : n == 0 ? 'Today' : n == 1 ? 'Yesterday' : n + ' days ago';
async function showClass() {
  const c = classes.find(x => x.id == cls), box = $('tbody');
  let list, work, kids; try { [list, work, kids] = await Promise.all(['class_report', 'class_homework', 'class_cards'].map(f => Account.rpc(f, { class: c.id }))); } catch { if (c.id == cls) noAnswer(); return; }
  if (c.id != cls || refresh != showTeach) return;                       // another class was chosen meanwhile
  const today = Progress.day(Date.now()), all = list.map(r => readStudent(r, today)), did = all.filter(s => !s.away).length, rest = new Set(all);
  // Who needs the teacher comes first. Each student stands in one group only
  const take = (title, is, by) => { const l = [...rest].filter(is).sort(by); l.forEach(s => rest.delete(s)); return [title, l]; };
  const groups = [take('Not started yet', s => s.away < 0), take('Not seen for 3 days or more', s => s.away > 2, (a, b) => b.away - a.away), take('Less than 85% right', s => s.right != null && s.right < 85, (a, b) => a.right - b.right), take('Doing well', () => true)].filter(g => g[1].length);
  const link = location.href.split('#')[0] + '#class=' + c.code, code = el('div', { className: 'code' }, el('div', {}, el('small', { textContent: 'Class code' }), el('b', { textContent: c.code })), el('button', { textContent: SEND + ' link for students', onclick: e => send(e.currentTarget, { title: c.name, url: link }) }));
  const row = s => {
    const sq = el('span', { className: 'week' }, ...s.week.map((p, i) => el('i', { className: (p ? 'on' : '') + (i == 6 ? ' today' : '') }))); sq.setAttribute('role', 'img'); sq.setAttribute('aria-label', `Practised on ${s.week.filter(Boolean).length} of the last 7 days`);
    const names = s.log.slice(-5).reverse().map(x => { const p = PASSAGES.find(p => p.id == x.id); return el('li', {}, p ? el('span', zh(p.title)) : 'A page of their own', `, ${EX[ORDER[x.ex]].toLowerCase()}: ${x.a}% right`); });
    return el('details', { className: 'pupil' }, el('summary', {}, el('b', { textContent: s.name }), sq, el('span', { textContent: ago(s.away) }), el('span', { textContent: s.right == null ? '–' : s.right + '% right' }), el('span', { textContent: plural(s.sum, 'point') + ' this week' })),
      el('div', {}, ...(names.length ? [el('h3', { textContent: 'Last exercises' }), el('ul', {}, ...names)] : [el('p', { textContent: 'No finished text yet.' })]), ...(s.words.length ? [el('h3', { textContent: 'Missed words' }), wordChips(s.words.slice(0, 20).map(w => [w]))] : []),
        ...(kids.includes(s.id) ? [btn('New card', () => tryDo(`Make a new card for ${s.name}? The old code stops working.`, async () => { const { code } = await Account.cards({ class: c.id, student: s.id }); showCards(c, [{ name: s.name, code }]); }))] : []),
        el('button', { textContent: 'Remove from the class', onclick: async () => { if (!confirm(kids.includes(s.id) ? `Remove ${s.name} from “${c.name}”? A student card without a class is deleted, with all its progress.` : `Remove ${s.name} from “${c.name}”? Their progress stays theirs.`)) return; try { await Account.rpc('remove_student', { class: c.id, student: s.id }); } catch { alert(LINE.server); } showClass(); } })));
  };
  const count = {}; for (const s of all) for (const w of new Set(s.words)) count[w] = (count[w] || 0) + 1;
  const hard = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 12), open = new Set([...box.querySelectorAll('details[open]')].map(d => d.dataset.id));
  const rows = l => l.map(s => { const d = row(s); d.dataset.id = s.id; d.open = open.has(s.id); return d; });
  box.replaceChildren(...(all.length ? [el('h2', { textContent: `${did} of ${all.length} practised today` })] : [el('h2', { textContent: 'No students yet' }), el('p', { className: 'soft', textContent: 'Send the link, or write the code on the board. Students find “Join a class” under Progress. Children without an email address need student cards.' })]), code, ...homeworkPart(c, work, all),
    ...(all.length ? [el('div', { id: 'pupils' }, ...groups.flatMap(([title, l]) => [...(groups.length > 1 || l[0].away > 2 || l[0].away < 0 ? [el('h3', { textContent: `${title}: ${l.length}` })] : []), ...rows(l)]))] : []), ...(hard.length ? [el('h2', { textContent: 'Words the class misses' }), wordChips(hard)] : []),
el('div', { className: 'row foot' }, ...(all.length ? [btn('Save as a table', () => saveTable(c, all, today, work))] : []), btn('Make student cards', () => makeCards(c)), btn('Teachers', () => tryDo('', () => classTeachers(c))), btn('Delete this class', () => tryDo(kids.length ? `Delete “${c.name}”? ${plural(kids.length, 'student card')} and all their progress are deleted too.` : `Delete “${c.name}”? The students keep their progress.`, async () => { await Account.rpc('end_class', { class: c.id }); cls = ''; await openTeach(); }), 'plain')));
}
const wordChips = list => el('div', { className: 'chips' }, ...list.map(([w, n]) => el('span', {}, el('b', zh(w)), meaning(w) ? ' ' + meaning(w).split(';')[0] : '', n ? el('small', { textContent: ' ' + plural(n, 'student') }) : '')));
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('teach').hidden && refresh) refresh(); });
$('unteach').onclick = () => { if (refresh || confirm('Did you print or copy the codes? They are shown only once.')) refresh ? openMe() : openTeach().catch(() => openMe()); };
function openPrivacy() { const o = window.OWNER; $('owner').textContent = o ? `This site is run by ${o.name}. Write to ${o.mail}.` : ''; view('privacy'); menus(); scrollTo(0, 0); $('privacyh').focus({ preventScroll: true }); }
$('unprivacy').onclick = () => goHome('learn'); $('toprivacy').onclick = openPrivacy;
$('unaccount').onclick = closeAccount;
async function openStop() {
  const m = /^#stop=([\da-f-]{36})/.exec(location.hash); if (!m || !window.Account) return;
  try { history.replaceState(history.state, '', location.href.split('#')[0]); } catch {}
  const ok = await Account.stop(m[1]); step({ title: ok ? 'No more reminders' : 'That did not work', say: ok ? 'You can turn them on again under Progress.' : LINE.server, buttons: [['Go to practice', closeAccount, true]] });
}
ready(() => { if (!window.Account) return; Account.start({ get: share, put: take, clear: emptyDevice, changed: () => { if (!$('me').hidden) showAccount(); else if (!$('home').hidden) menus(); } }); renew(); openStop(); openClass(); });

// ---------- links and results to send
async function copyText(s) {
  try { await navigator.clipboard.writeText(s); return true; } catch {}
  const a = el('textarea', { value: s }); document.body.append(a); a.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch {}
  a.remove(); return ok;
}
// Phones have a "send to" sheet. Elsewhere the text is copied. The buttons say which.
const SEND = navigator.share && matchMedia('(pointer:coarse)').matches ? 'Send' : 'Copy';
async function send(button, data) {
  if (SEND == 'Send') try { return await navigator.share(data); } catch (e) { if (e && e.name == 'AbortError') return; }
  const ok = await copyText(data.url || data.text), t = button.dataset.name ||= button.textContent; button.textContent = ok ? 'Copied' : 'Copying failed'; setTimeout(() => button.textContent = t, 1600);
}
// The whole text travels in the link, so no server is needed. Four check letters catch a link that a chat app cut short.
const check = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h.toString(36).slice(-4).padStart(4, '0'); };
function sendLink(page, button) {
  let b = ''; for (const c of (page.title + '\n' + page.text).split('')) { const n = c.charCodeAt(0); b += String.fromCharCode(n >> 8, n & 255); }
  const code = btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  send(button, { title: page.title, url: location.href.split('#')[0] + '#page=' + code + '.' + check(code) });
}
function openLink() {
  let hash = location.hash, page = null;
  try { while (/%[\da-f]{2}/i.test(hash)) hash = decodeURIComponent(hash); } catch {}
  if (!hash.startsWith('#page')) return false;
  try {
    const [, code, sign] = /^#page=([\w-]+)\.([\da-z]{4})/.exec(hash);       // chat programs add a bracket or more at the end
    if (sign == check(code)) {
      const b = atob(code.replace(/-/g, '+').replace(/_/g, '/')); let s = '';
      for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode(b.charCodeAt(i) << 8 | b.charCodeAt(i + 1));
      const cut = s.indexOf('\n'), body = Lesson.clean(s.slice(cut + 1));
      page = pages.find(p => p.text == body) || putPage(s.slice(0, Math.max(0, cut)), body);
    }
  } catch {}
  try { history.replaceState(history.state, '', location.href.split('#')[0]); } catch {}
  if (page) practise(page.id + '-1'); else alert('Part of this link is missing. Ask for the link again.');
  return !!page;
}

// ---------- events
let ending;                                  // the next word can start before the last one is read
$('box').addEventListener('compositionstart', () => { clearTimeout(ending); composing = true; go(); });
$('box').addEventListener('compositionend', () => { ending = setTimeout(() => { composing = false; readBox(); }, 0); });
for (const n of ['paste', 'drop']) $('box').addEventListener(n, e => { e.preventDefault(); $('msg').textContent = 'Type it yourself. Text you paste does not count.'; });
$('box').addEventListener('input', () => { if (!composing || st.letters) readBox(); });
$('box').addEventListener('focus', () => setTimeout(settle, 60));
$('box').addEventListener('blur', () => { composing = false; });
addEventListener('resize', () => { hidePop(); settle(); });
if (eye) { eye.addEventListener('resize', settle); eye.addEventListener('scroll', fit); }
$('status').onclick = () => openArea('me');
$('sound').onclick = () => { st.sound = Sound.on = !st.sound; save(); press($('sound'), st.sound); Sound.play('row'); };
$('how').onclick = () => $('need').textContent = KEYBOARD;
$('hanzi').onclick = () => setLetters(false); $('letters').onclick = () => setLetters(true);
$('peek').onclick = () => { st.peek = !pinyinOn(); save(); menus(); focusBox(); };
$('pinyin').onclick = () => { st.pinyin = !st.pinyin; save(); menus(); focusBox(); };
$('aloud').onclick = () => { st.aloud = !st.aloud; save(); menus(); if (st.aloud) Sound.say('开始'); focusBox(); };
$('options').onclick = () => { const open = $('opts').classList.toggle('open'); $('options').setAttribute('aria-expanded', open); };
for (const b of document.querySelectorAll('.sizes button')) b.onclick = () => { st.size = +b.dataset.size; save(); menus(); focusBox(); };
$('hint').onclick = () => { typer.hint(); row = 0; if (mode() == 'speak' || mode() == 'both' && toRead()) sayIt(typer.pos); paint(); focusBox(); };
for (const b of $('mode').querySelectorAll('[data-mode]')) b.onclick = () => setMode(b.dataset.mode);
$('mic').onclick = () => { if (Speech.on && !Speech.live) micOff(); else micOn = !micOn; tell = ''; micOn ? listen() : hush(); micView(); paint(); if (mode() == 'both') focusBox(); };
$('back').onclick = $('unchoose').onclick = leaveWork;
addEventListener('popstate', () => { if (document.body.classList.contains('focus') && !(history.state && history.state.work)) goHome(); else if ($('work').hidden && history.state && history.state.work && P && !$('home').hidden) load(P.id); });
$('again').onclick = () => { shutOptions(); round++; kind == 'book' ? openBook() : start({ against: race, anew: true }); focusBox(); };
$('retry').onclick = () => { round++; kind == 'book' ? openBook() : start({ anew: true }); focusBox(); };
$('race').onclick = () => { start({ against: st.best[P.id] }); focusBox(); };
// At most five words: practice longer than the text itself makes people stop. The others are in Review.
$('drill').onclick = () => { const w = text.words, some = [...new Set(weak().map(i => w[i]))].slice(0, 5); openWords('drill', drill(text.chars, text.pinyin, w, weak().filter(i => some.includes(w[i])))); focusBox(); };
$('up').onclick = () => setExercise($('up').dataset.ex);
$('next').onclick = () => {
  if (area == 'book') { if (!toReview().length) return leaveWork(); openBook(); }
  else if (!P.own) { const q = following(P.id, P.level) || find(nextId()); st.ex = exFor(q); load(q.id); }
  else if (nextId()) load(nextId());
  else return addPage();
  focusBox();
};
// Enter goes on from the end screen
for (const id of ['endh', 'goh']) $(id).addEventListener('keydown', e => { if (e.key == 'Enter' && !e.repeat && now() - ended > 600) { e.preventDefault(); $(id).closest('.over').querySelector('.main').click(); } });
$('result').onclick = e => send(e.target, { text: resultLine() });
// A tap must not take the focus out of the field, or an Android keyboard closes and opens again
document.addEventListener('mousedown', e => { if (document.activeElement == $('box') && e.target != $('box') && e.target.closest('button,#sheet,#bar')) e.preventDefault(); });
$('sheet').onclick = e => {
  const c = e.target.closest('[data-i]');
  if (c) showPop(+c.dataset.i); else hidePop();
  if (!typer.done && matchMedia('(pointer:fine)').matches) $('box').focus({ preventScroll: true });
};
document.addEventListener('click', e => { if (!e.target.closest('#sheet,#pop')) hidePop(); });
addEventListener('keydown', e => { if (e.key == 'Escape') hidePop(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { keepRun(); pause(); hush(); return; } if (micOn && mode() != 'type' && !$('work').hidden && typer && !typer.done) listen(); renew(); if (typer && !typer.done && ms > 0 && !$('work').hidden) go(); });
addEventListener('pagehide', keepRun);
setInterval(() => { if (since) { $('time').textContent = clock(elapsed()); if (race) ghost(); } }, 250);

for (const id of ['camera', 'photo', 'photo2']) {
  $(id).addEventListener('click', () => { if (window.OCR) OCR.prepare().catch(() => {}); });     // load while the camera is open
  $(id).addEventListener('change', e => { const f = e.target.files[0]; if (f) openPhoto(f); e.target.value = ''; });
}
$('paste').onclick = () => { editing = null; openCheck({}); $('pagetext').focus(); };
$('cancel').onclick = () => { closeForm(); addPage(); };
$('leave').onclick = () => {
  if (changed() && !confirm('Throw this text away?')) return;
  const page = editing; closeForm(); page ? load(P && P.own && P.page.id == page.id ? P.id : page.id + '-1') : pages.length ? goHome('mine') : addPage();
};
let wait; const typing = () => { clearTimeout(wait); wait = setTimeout(() => { pageInfo(); keepDraft(); }, 250); };
$('pagetitle').oninput = typing; $('pagetext').oninput = () => { $('make').disabled = false; grow(); typing(); };
for (const e of ['click', 'keyup', 'focus']) $('pagetext').addEventListener(e, () => { if (printed.length) follow(); });
addEventListener('pagehide', () => { if (unfinished()) keepDraft(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && unfinished()) keepDraft(); });
$('make').onclick = () => {
  const page = putPage($('pagetitle').value, Lesson.clean($('pagetext').value), editing);
  if (!page) return pageInfo();
  const again = editing && P && P.own && P.page.id == page.id; closeForm(); practise(again ? P.id : page.id + '-1');
};
// A photo dropped anywhere: without this the browser leaves the site to show it
document.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
document.addEventListener('drop', e => { const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) { e.preventDefault(); if (!$('add').hidden) openPhoto(f); } });
// Word and Excel put a picture of the table next to its text. Then the text counts
document.addEventListener('paste', e => {
  const d = e.clipboardData, f = !$('add').hidden && d && d.files[0], t = f ? d.getData('text/plain') : '';
  if (f && !(HAN.test(t) && t != f.name)) { e.preventDefault(); openPhoto(f); }
});
const zoom = on => { $('shot').classList.toggle('zoomed', on); $('zoom').textContent = on ? 'Smaller' : 'Larger'; if (!$('mark').hidden) follow(); };
$('zoom').onclick = () => zoom(!$('shot').classList.contains('zoomed'));
$('gquit').onclick = () => { if (!game || !game.quit()) openGames(); };           // the words played so far still count
$('gother').onclick = () => openGames();
$('savecopy').onclick = saveCopy;
$('loadcopy').addEventListener('change', e => { const f = e.target.files[0]; if (f) loadCopy(f); e.target.value = ''; });
addEventListener('hashchange', () => { withWords(openLink); openStop(); openClass(); });
// The site is open in two tabs: take over what the other one saved
addEventListener('storage', e => { if (e.key == KEY || e.key == PAGES) sync(); });
addEventListener('pageshow', e => { if (e.persisted) sync(); });       // Back brings an old copy of the page
function sync() {
  const saved = fetchSaved(KEY), { id, ex, letters, pinyin, aloud, size, from, mode } = st;
  if (saved) st = Object.assign(tidy(saved), { id, ex, letters, pinyin, aloud, size, from, mode });
  Sound.on = st.sound; pages = tidyPages(fetchSaved(PAGES) || pages); renew();
}
function renew() { if (!game) area == 'me' && $('teach').hidden ? openMe() : menus(); }

// ---------- start: a link, else where the student stopped
// A new day does not start with the exercise that is finished already, but with the next one of that text, then with the next text
function moveOn() {
  const at = PASSAGES.findIndex(p => p.id == st.id), had = starsOf(st.id), k = onlyCopy() ? -1 : had.indexOf(0);
  if (lastRun(st.id)) return st.ex = lastRun(st.id).ex;
  if (at < 0 || st.game.days[Progress.day(Date.now())] || !had[onlyCopy() ? 0 : ORDER.indexOf(st.ex)]) return;
  if (k >= 0) return st.ex = ORDER[k];
  if (weakOpen(st.id)) return st.ex = exFor(PASSAGES[at]);
  const p = Progress.nextText(PASSAGES, st.game, { id: st.id, level: PASSAGES[at].level, copy: onlyCopy() });      // never back down to an easier level
  if (p) { st.id = p.id; st.ex = exFor(p); }
}
const work = placed();                             // asked now: the waiting screen clears it
function boot() {
  load(find(st.id) ? st.id : '1-1'); if (!work) goHome();
  up = true; if (!openLink() && !work && !st.met && !st.game.done && !st.runs.length && !pages.length) welcome();
}
Sound.on = st.sound; fit(); moveOn();
ready(() => { const d = fetchSaved(DRAFT); if (window.Lesson && isObj(d) && typeof d.text == 'string' && d.text.trim()) { editing = pages.find(p => p.id == d.id) || null; openCheck({ title: String(d.title || ''), text: d.text, note: 'You had not finished this text.' }); first = ''; } });
if (location.hash.startsWith('#page') || /^my/.test(st.id) || st.ex != 'copy' && !st.letters || st.mode != 'type') { view('wait'); menus(); withWords(boot); }
else { boot(); ready(() => { menus(); if (kind == 'page' && P) about(); }); }      // now with meanings
})();
