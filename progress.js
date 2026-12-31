// The game rules: stars, points, ranks, days in a row, seals. No page code, so it can be tested on its own.
// Stars and points come from accuracy only. Speed is shown but never asked for.
(function (root) {
  const GOAL = 100;                       // points a day
  const LOG = 200;                        // finished exercises kept for the charts
  // The ranks of the old imperial exams. from: points needed. The last one takes a daily student about a year.
  const RANKS = [
    [0, '童生', 'tóngshēng', 'Beginner'], [200, '秀才', 'xiùcai', 'County scholar'], [800, '举人', 'jǔrén', 'Provincial scholar'],
    [2000, '贡士', 'gòngshì', 'Capital scholar'], [5000, '进士', 'jìnshì', 'Palace scholar'], [20000, '探花', 'tànhuā', 'Third in the palace exam'],
    [50000, '榜眼', 'bǎngyǎn', 'Second in the palace exam'], [120000, '状元', 'zhuàngyuan', 'First in the palace exam']
  ].map(([from, zh, py, en]) => ({ from, zh, py, en }));
  // Seals to collect. Each is a number the student has reached (see facts) and the number needed.
  const SEALS = [
    ['open', '开卷', 'kāijuàn', 'Opened the book', 'Type your first 5 characters', 'done', 1],     // app.js gives it while the student types
    ['full', '满分', 'mǎnfēn', 'Full marks', 'Finish an exercise with no mistake and no hint', 'full', 1],
    ['row', '连珠', 'liánzhū', 'String of pearls', '50 characters right in a row', 'run', 50],
    ['three', '三关', 'sānguān', 'Three gates', 'Five stars in all three exercises of one passage', 'three', 1],
    ['hundred', '百字', 'bǎi zì', 'Hundred characters', 'Type 100 characters', 'chars', 100],
    ['thousand', '千字文', 'qiānzìwén', 'Thousand characters', 'Type 1,000 characters', 'chars', 1000],
    ['tenthousand', '万字', 'wàn zì', 'Ten thousand characters', 'Type 10,000 characters', 'chars', 10000],
    ['days3', '三日', 'sān rì', 'Three days', 'Practise 3 days in a row', 'streak', 3],
    ['days7', '七日', 'qī rì', 'A full week', 'Practise 7 days in a row', 'streak', 7],
    ['days30', '满月', 'mǎnyuè', 'Full moon', 'Practise 30 days in a row', 'streak', 30],
    ['fix', '温故', 'wēngù', 'Review the old', 'Clear 20 missed words', 'fixed', 20],
    ['own', '自学', 'zìxué', 'Self-study', 'Finish a page from your own book', 'own', 1],
    ['rain', '词雨', 'cíyǔ', 'Word rain', 'Type 30 words in one Word rain', 'rain', 30],
    ['pick', '慧眼', 'huìyǎn', 'Sharp eye', '15 right in a row in Pick the word', 'pick', 15],
    ['stars', '满天星', 'mǎntiānxīng', 'Sky full of stars', 'Collect 150 stars', 'stars', 150],
    ['all', '通关', 'tōngguān', 'Through every level', 'Finish a passage in each HSK level, 1 to 6', 'levels', 6]
  ].map(([id, zh, py, en, how, fact, need]) => ({ id, zh, py, en, how, fact, need }));

  // The present for each day the goal is reached, always in this order: characters, pinyin, meaning
  const IDIOMS = `水滴石穿|shuǐ dī shí chuān|Dripping water wears through stone
日积月累|rì jī yuè lěi|Day by day and month by month, it adds up
熟能生巧|shú néng shēng qiǎo|Practice makes perfect
温故知新|wēn gù zhī xīn|Go over the old and learn something new
画龙点睛|huà lóng diǎn jīng|Painting the dragon's eyes: the last touch that brings it to life
胸有成竹|xiōng yǒu chéng zhú|The bamboo is ready in your mind before you paint it: you know what you will do
愚公移山|yú gōng yí shān|The old man who moved the mountains: keep going and it can be done
妙笔生花|miào bǐ shēng huā|Flowers grow from a wonderful brush: beautiful writing
一举两得|yī jǔ liǎng dé|One move, two gains
闻鸡起舞|wén jī qǐ wǔ|Up with the rooster to practise
开卷有益|kāi juàn yǒu yì|Open a book and you gain something
画蛇添足|huà shé tiān zú|Drawing a snake and adding feet: one touch too many
塞翁失马|sài wēng shī mǎ|The old man lost his horse: bad luck can turn out well
入木三分|rù mù sān fēn|Ink that sinks deep into the wood: strong brush writing
循序渐进|xún xù jiàn jìn|Step by step, in good order
雪中送炭|xuě zhōng sòng tàn|Sending charcoal in the snow: help when it is needed most
青出于蓝|qīng chū yú lán|Blue comes from the indigo plant and is deeper: students can become better than their teacher
对牛弹琴|duì niú tán qín|Playing music to a cow: speaking to the wrong listener
持之以恒|chí zhī yǐ héng|Keep at it, steadily
亡羊补牢|wáng yáng bǔ láo|Mending the fence after a sheep is lost: it is not too late to put it right
马到成功|mǎ dào chéng gōng|Success as soon as the horse arrives
狐假虎威|hú jiǎ hǔ wēi|The fox borrows the tiger's power
一鸣惊人|yī míng jīng rén|One call and everyone is amazed
铁杵成针|tiě chǔ chéng zhēn|An iron rod can be ground into a needle
名列前茅|míng liè qián máo|Among the first names on the list
学无止境|xué wú zhǐ jìng|There is no end to learning
锲而不舍|qiè ér bù shě|Keep carving and do not let go`.split('\n').map(l => l.split('|')).map(([zh, py, en]) => ({ zh, py: py.split(' '), en }));
  const goalDays = days => Object.values(days).filter(d => d.ok).length;

  const num = x => Number.isFinite(x) && x > 0 ? Math.floor(x) : 0;
  const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);

  // The day by the student's own clock: '2026-12-25'
  function day(time) {
    const d = new Date(time);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  const before = key => { const [y, m, d] = key.split('-').map(Number); return day(new Date(y, m - 1, d - 1, 12)); };

  // Saved data, or a fresh start. Damaged parts are dropped.
  function clean(g) {
    const out = { points: 0, goal: GOAL, chars: 0, done: 0, full: 0, run: 0, streak: 0, fixed: 0, own: 0, rain: 0, pick: 0, days: {}, stars: {}, seals: {}, log: [] };
    if (!isObj(g)) return out;
    for (const k of ['points', 'chars', 'done', 'full', 'run', 'streak', 'fixed', 'own', 'rain', 'pick']) out[k] = num(g[k]);
    if ([50, 100, 200].includes(g.goal)) out.goal = g.goal;
    if (isObj(g.days)) for (const k of Object.keys(g.days).filter(k => /^\d{4}-\d\d-\d\d$/.test(k)).sort().slice(-400)) { const d = g.days[k]; if (isObj(d) && num(d.p)) out.days[k] = { p: num(d.p), ok: !!d.ok }; }
    if (isObj(g.stars)) for (const k in g.stars) { const s = g.stars[k]; if (Array.isArray(s)) out.stars[k] = [0, 1, 2].map(i => Math.min(5, num(s[i]))); }
    if (Array.isArray(g.log)) out.log = g.log.filter(x => isObj(x) && typeof x.id === 'string' && num(x.t) && [0, 1, 2].includes(x.ex)).map(x => ({ t: num(x.t), id: x.id, ex: x.ex, a: Math.min(100, num(x.a)), c: num(x.c) })).slice(-LOG);
    if (isObj(g.seals)) for (const s of SEALS) if (num(g.seals[s.id])) out.seals[s.id] = num(g.seals[s.id]);
    return out;
  }

  // Five stars, for accuracy only. slips: characters missed or hinted.
  function stars(total, slips) {
    if (!total) return 0;
    const r = total / (total + slips);
    return slips === 0 ? 5 : slips === 1 || r >= .95 ? 4 : r >= .9 ? 3 : r >= .8 ? 2 : 1;
  }
  // How many slips fewer give the next star
  function toNext(total, slips) {
    const s = stars(total, slips);
    if (s === 5 || !total) return 0;
    let n = slips; while (stars(total, n) <= s) n--;
    return slips - n;
  }

  // Days in a row with any practice: one exercise or game keeps the row. The points goal is something extra. One free day in every seven does not break it. Today may still be open.
  function streak(days, today) {
    let key = today, n = 0, since = 7;
    if (!days[key]) key = before(key);
    for (let i = 0; i < 4000; i++, key = before(key)) {
      if (days[key]) { n++; since++; continue; }
      if (since < 6 || !days[before(key)]) break;
      since = 0;
    }
    return n;
  }

  function rank(points) {
    let i = 0; while (i + 1 < RANKS.length && points >= RANKS[i + 1].from) i++;
    const next = RANKS[i + 1] || null;
    return { ...RANKS[i], n: i, next, left: next ? next.from - points : 0, part: next ? (points - RANKS[i].from) / (next.from - RANKS[i].from) : 1 };
  }

  // Is a text practised enough to go on? copy: this student only copies or reads aloud, so only the first exercise counts.
  // Five stars or three tries; with all three exercises 12 of 15 stars or five tries. The tries are there so that nobody gets stuck.
  function firm(g, id, copy) {
    const s = g.stars[id] || [0, 0, 0], tries = g.log.filter(x => x.id === id && (!copy || x.ex === 0)).length;
    return copy ? s[0] === 5 || s[0] > 0 && tries > 2 : s.every(Boolean) && (s[0] + s[1] + s[2] > 11 || tries > 4);
  }
  // The text after this one: a new one of the level, then its weak ones again (fewest stars, then longest ago), only then the next level.
  // null: nothing left from this level on
  function nextText(list, g, { id = '', level, copy = false }) {
    const at = list.findIndex(p => p.id === id), sum = p => (g.stars[p.id] || [0]).slice(0, copy ? 1 : 3).reduce((a, b) => a + b, 0), last = p => g.log.reduce((t, x) => x.id === p.id ? x.t : t, 0);
    for (const l of [...new Set(list.map(p => p.level))].filter(l => l >= level).sort((a, b) => a - b)) {
      const here = list.filter(p => p.level === l && p.id !== id), fresh = here.filter(p => !(g.stars[p.id] || [0])[0]);
      const p = fresh.find(p => list.indexOf(p) > at) || fresh[0] || here.filter(p => !firm(g, p.id, copy)).sort((a, b) => sum(a) - sum(b) || last(a) - last(b))[0];
      if (p) return p;
    }
    return null;
  }

  // One finished exercise or game.
  // e: { kind: 'page' | 'words' | 'rain' | 'pick' | 'stack', id, ex: 0-2, own, total, slips, run, right, fixed }
  // Returns the new state and what was won: points by reason, stars, new seals, new rank.
  function add(saved, e, now = Date.now()) {
    const g = clean(saved), today = day(now), old = rank(g.points), won = { points: 0, why: [], stars: 0, better: 0, seals: [], rank: null, goal: false };
    const give = (n, text) => { n = num(n); if (n) { won.points += n; won.why.push([n, text]); } };
    const total = num(e.total), slips = num(e.slips), right = 'right' in e ? num(e.right) : Math.max(0, total - slips), memory = e.kind === 'page' && e.ex > 0;
    give(right * (memory ? 2 : 1), e.kind === 'page' || e.kind === 'words' ? memory ? 'for ' + right + ' right from memory' : 'right first time' : 'words right');
    if (e.kind === 'page') {
      won.stars = stars(total, slips);
      const s = g.stars[e.id] || [0, 0, 0], had = s[e.ex] || 0;
      won.better = Math.max(0, won.stars - had);
      if (won.better) { s[e.ex] = won.stars; g.stars[e.id] = s; give(won.better * (e.own ? Math.min(10, Math.ceil(total / 4)) : 10), won.better === 1 ? 'for 1 new star' : `for ${won.better} new stars`); }
      if (total && !slips) g.full++;
      if (e.own) g.own++;
      if (total) g.log = [...g.log, { t: now, id: e.id, ex: e.ex, a: Math.round(100 * total / (total + slips)), c: num(e.cpm) }].slice(-LOG);      // a: accuracy, c: characters a minute
    }
    if (num(e.fixed)) { g.fixed += num(e.fixed); give(num(e.fixed) * 5, num(e.fixed) === 1 ? 'for 1 missed word cleared' : `for ${num(e.fixed)} missed words cleared`); }
    if (e.kind === 'rain') g.rain = Math.max(g.rain, right);
    if (e.kind === 'pick') g.pick = Math.max(g.pick, num(e.run)); else if (e.kind !== 'rain' && e.kind !== 'stack') { g.run = Math.max(g.run, num(e.run)); g.chars += total; }
    g.done++;
    const d = g.days[today] || { p: 0, ok: false };
    d.p += won.points;
    if (!d.ok && d.p >= g.goal) { d.ok = true; won.goal = true; give(20, 'for reaching today’s goal'); d.p += 20; }
    if (d.p) g.days[today] = d;
    if (won.goal) won.idiom = IDIOMS[(goalDays(g.days) - 1) % IDIOMS.length];
    g.points += won.points;
    g.streak = Math.max(g.streak, streak(g.days, today));
    const f = facts(g);
    for (const s of SEALS) if (!g.seals[s.id] && f[s.fact] >= s.need) { g.seals[s.id] = now; won.seals.push(s); }
    if (rank(g.points).n > old.n) won.rank = rank(g.points);
    return { state: g, won };
  }
  // ---------- words that come back just before they are forgotten
  // words: { word: { p: pinyin, n: times right so far, due: day } }. Each time right on its day, the next wait is longer. A miss starts again tomorrow.
  const WAIT = [1, 3, 7, 14, 30, 90], WORDS = 2000;
  const later = (key, n) => { const [y, m, d] = key.split('-').map(Number); return day(new Date(y, m - 1, d + n, 12)); };
  function cleanWords(words) {
    const good = ([z, w]) => /\p{Script=Han}/u.test(z) && isObj(w) && Array.isArray(w.p) && w.p.length === [...z].length && w.p.every(x => typeof x === 'string') && /^\d{4}-\d\d-\d\d$/.test(w.due);
    return Object.fromEntries(Object.entries(isObj(words) ? words : {}).filter(good).map(([z, w]) => [z, { p: [...w.p], n: Math.min(WAIT.length - 1, num(w.n)), due: w.due }]).slice(-WORDS));
  }
  // results: [{ z, p, ok }] as Engine.results gives them. fresh: words to start with. memory: false where the student only copied
  function learn(words, results, { fresh = [], memory = true } = {}, now = Date.now()) {
    const out = cleanWords(words), today = day(now), add = new Set(fresh);
    for (const { z, p, ok } of results) {
      const w = out[z];
      if (!ok || !w && add.has(z)) out[z] = { p: [...p], n: 0, due: later(today, 1) };
      else if (w && memory && w.due <= today) { w.n = Math.min(WAIT.length - 1, w.n + 1); w.due = later(today, WAIT[w.n]); }
    }
    return cleanWords(out);
  }
  const due = (words, now = Date.now()) => { const today = day(now); return Object.keys(words).filter(z => words[z].due <= today).sort((a, b) => words[a].due < words[b].due ? -1 : words[a].due > words[b].due ? 1 : 0); };
  // How the newest results compare with the ones just before: the mean of each, up to five. null: too few.
  function trend(list) {
    const k = Math.min(5, list.length >> 1), mean = l => Math.round(l.reduce((a, b) => a + b, 0) / l.length);
    return k ? { now: mean(list.slice(-k)), before: mean(list.slice(-2 * k, -k)), k } : null;
  }
  // The numbers the seals ask for
  function facts(g) {
    const all = Object.values(g.stars);
    return { ...g, stars: all.reduce((n, s) => n + s[0] + s[1] + s[2], 0), three: all.filter(s => s.every(x => x === 5)).length,
      levels: new Set(Object.keys(g.stars).filter(k => /^[1-6]-\d+$/.test(k) && g.stars[k].some(Boolean)).map(k => k[0])).size };
  }

  // The prize closest to hand, for the end screen: today's goal first, then the rank or seal that is nearly there. part: 0 to 1.
  const UNITS = { chars: 'character', stars: 'star', fixed: 'cleared word', streak: 'day' };
  function next(saved, now = Date.now()) {
    const g = clean(saved), today = day(now), got = g.days[today] ? g.days[today].p : 0, r = rank(g.points), f = { ...facts(g), streak: streak(g.days, today) };
    const to = (left, unit, what) => `${left.toLocaleString('en')} ${unit}${left === 1 ? '' : 's'} to ${what}`;
    if (got < g.goal) return { id: 'goal', text: to(g.goal - got, 'point', 'today’s goal'), part: got / g.goal };
    const all = SEALS.filter(s => !g.seals[s.id] && UNITS[s.fact] && f[s.fact] < s.need).map(s => ({ id: s.id, text: to(s.need - f[s.fact], UNITS[s.fact], `the seal ${s.zh}, ${s.en}`), part: f[s.fact] / s.need }));
    if (r.next) all.push({ id: 'rank', text: to(r.left, 'point', `your next rank, ${r.next.zh}, ${r.next.en}`), part: r.part });
    return all.sort((a, b) => b.part - a.part)[0] || null;
  }

  const api = { RANKS, SEALS, IDIOMS, clean, day, before, stars, toNext, streak, rank, firm, nextText, add, facts, goalDays, next, trend, learn, due, cleanWords };
  if (typeof module !== 'undefined') module.exports = api; else root.Progress = api;
})(this);
