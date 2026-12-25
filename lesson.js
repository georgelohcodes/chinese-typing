// Turns a student's own text (typed, pasted or read from a photo) into typing passages.
// Needs hsk.js and vendor/pinyin-pro.js. Both are looked up when first used.
(function (root) {
  const node = typeof module !== 'undefined';
  if (node && !globalThis.window) globalThis.window = {};
  const data = node ? require('./hsk.js') : root;
  const pro = () => node ? require('./vendor/pinyin-pro.js') : root.pinyinPro;

  const HAN = /\p{Script=Han}/u, END = /[。！？…]/;
  const SIZE = 150, PARTS = 8, HARD = 12;
  const isHan = c => HAN.test(c || '');
  const count = s => (s.match(/\p{Script=Han}/gu) || []).length;

  // ---- Words and levels ----
  let levels, words, longest, trad;
  function load() {
    levels = new Map(); trad = new Map();
    for (const l in data.HSK) for (const w of data.HSK[l].split(' ')) levels.set(w, +l);
    // words: what a sentence can be cut into, with a cost. Lower is better between equal cuts.
    words = new Map(levels);
    for (const w of Object.keys(data.PINYIN_FIXES)) if (!words.has(w)) words.set(w, 3);
    for (const w of data.MORE_WORDS.split(' ')) words.set(w, 2);
    // 面条儿 is listed, books also print 面条. One 块 is a word of its own.
    for (const [w, l] of levels) if (/..儿$/.test(w) && w !== '一块儿' && w !== '一点儿' && !words.has(w.slice(0, -1))) words.set(w.slice(0, -1), l);
    // Rare words that nearly always turn up as two common ones: 我们都|会, 一|道|题, 把|手
    for (const w of '都会 一行 一道 好不 得了 不下 不当 别看 别说 去向 把手 着手 着想 穿着 学说'.split(' ')) words.delete(w);
    longest = Math.max(...[...words.keys()].map(w => w.length)) + 1;
    const to = [...data.T2S[1]];
    [...data.T2S[0]].forEach((c, i) => trad.set(c, to[i]));
  }
  function known(word) { if (!levels) load(); return levels.get(word) || 0; }

  // Words that are written with another character in Simplified
  const REWRITE = { 甚么: '什么', 计画: '计划', 家俱: '家具', 反覆: '反复', 回覆: '回复', 答覆: '答复', 身分: '身份', 部份: '部分', 彷佛: '仿佛', 彷彿: '仿佛', 想像: '想象' };
  // Character by character, so the length never changes.
  function simple(text) {
    if (!trad) load();
    let out = '';
    for (const c of text) out += trad.get(c) || c;
    if (out === text) return out;
    // Only in a Traditional text: 看著 is 看着, but 著名 stays. 瞭解 is 了解, 藉口 is 借口.
    return out.replace(/[著瞭藉]/g, (c, at) => {
      const a = out[at - 1] || '', b = out[at + 1] || '';
      if (c === '著') return /[名显原编论译巨专土遗拙]/.test(a) || /[名作者述称书]/.test(b) && !/^书[包本架]/.test(out.slice(at + 1)) ? c : '着';
      return c === '瞭' ? (b === '望' ? c : '了') : /[慰狼]/.test(a) ? c : '借';
    }).replace(/甚么|计画|家俱|[反回答]覆|身分|部份|彷[佛彿]|想像/g, w => REWRITE[w]);
  }

  const NUMBER = /^[零〇一二三四五六七八九十百千万亿两]+$/;
  const CHILD = /^(?:[玩事花歌画味活空词字号门球猫狗鸟鱼鸡头包盆碗盘瓶块条根本份圈弯劲边角点]|.{2,3})儿$/;      // 玩儿, 小猫儿
  function cost(w, n) {
    const l = words.get(w);
    if (l) return l;
    if (n === 1) return 9;
    if (NUMBER.test(w)) return 1;
    if (n === 2 && w[0] === w[1] && known(w[0])) return 8;             // 看看
    if (n === 3 && /^(.)[不没]\1$/u.test(w)) return 1;                  // 好不好, cut in three later
    if (n === 4 && w[0] === w[1] && w[2] === w[3] && words.has(w[0] + w[2])) return 8;     // 高高兴兴
    return n < 5 && CHILD.test(w) && (n === 2 || words.has(w.slice(0, -1))) ? 8 : 0;
  }
  // Cuts a run of Chinese characters into words:
  // fewest words, then fewest single characters, then the most common words.
  function split(run) {
    if (!levels) load();
    const c = [...run], best = [0], step = [0];
    for (let i = 1; i <= c.length; i++) {
      let w = '';
      for (let n = 1; n <= longest && n <= i; n++) {
        w = c[i - n] + w;
        const k = cost(w, n);
        if (!k) continue;
        const total = best[i - n] + 1e6 + (n === 1 ? 1e3 : 0) + k;
        if (best[i] === undefined || total < best[i]) { best[i] = total; step[i] = n; }
      }
    }
    const out = [];
    for (let i = c.length; i > 0; i -= step[i]) out.push(c.slice(i - step[i], i).join(''));
    return out.reverse().flatMap((w, i, a) => {
      const last = a[i - 1] || '';
      // 三个|人, not 三|个人. 八点|十分 is a time.
      if (/^(.)[不没]\1$/u.test(w) || w === '个人' && /[一二两三四五六七八九十百几这那哪每半多]$/.test(last) || w === '十分' && last === '点') return [...w];
      return [w];
    });
  }

  // ---- Characters with several readings ----
  // Common verbs of one character: 看看 kàn kan, 去过 qù guo
  const VERB = '[看走坐尝试想听说读写问谈聊玩等找用数算跑跳唱笑讲练学查洗扫擦帮歇逛瞧猜比摸闻躺站穿吹换改转拍敲挑收补剪画做见去来吃喝买卖住打骑爬飞有当养拿送开到睡弄搬赶变记认吵哭借丢忘叫参教放拉推抓接答考修]';
  // [character, reading, words before, words after]. The first row that fits wins; words are separated by spaces.
  // Without a row the reading of the pinyin library stays.
  const WHO = '(?:^|.*[ ，。！？、；：“”\\n])(?:我|你|您|他|她|它|咱|谁|人|事|天|大家|\\S*们|也|都|就|还|又|总|可|才|刚|没|已经|一定|必须|可能|今天|明天|后天|早上|晚上|上午|下午|现在|以后|老师|学生|同学|妈妈|爸爸|哥哥|姐姐|弟弟|妹妹|爷爷|奶奶|孩子|朋友|医生|)';
  const COUNT = '(?:^|.* )(?:[零一二两三四五六七八九十百千万几半这那哪每各某多]+|\\d+|好几|许多|第\\S*|另)';
  const RULES = [
    ['得', 'dé', WHO, '(?:了|过|第|第一|奖|病|满分|冠军|分|\\d+|[一二三四五六七八九十百]+ 分)'],
    ['得', 'dé', '', '(?:了|过) (?:第|第一|奖|感冒|病|满分|冠军|金牌|\\d+|\\S*[百十] ?分)'],
    ['得', 'děi', WHO, '\\S*\\p{Script=Han}'],
    ['得', 'de'],
    ['过', 'guò', '', '(?:得|年|节|马路|生日|周末|春节|河|街|桥|去|来|日子)'],
    ['过', 'guo', '(?:|.* )(?:' + VERB + '|参加|经历|研究|学习|准备|发生|讨论|认识|介绍|听说|旅行|旅游|工作|检查|表演)'],
    ['谁', 'shéi'],
    ['切', 'qiē'],
    ['盛', 'chéng', '', '(?:饭|粥|汤|菜|水|了|满|一|好)'],
    ['地', 'de', '.*(\\S)\\1'],
    ['地', 'dì', '(?:|.* )(?:|的|在|扫|拖|擦|种|下|落|倒|满|块|片|这|那|此|到|从|着|把|对|往|是|有|和|两|个|每|各|外面|里面|教室|房间|家里|今天|昨天|[，。！？、；：“”\\n])'],
    ['地', 'dì', '', '(?:|上|里|下|中|是|很|有|太|都|也|真|比|离|的|面|[，。！？、；：“”\\n].*)'],
    ['地', 'de'],
    ['着', 'zháo', '.*\\p{Script=Han} (?:不|得)'],
    ['着', 'zhe'],
    ['了', 'liǎo', '(?!' + WHO + ' \\S+$).*\\p{Script=Han} (?:不|得)'],
    ['了', 'le'],
    ['教', 'jiāo'],
    ['只', 'zhī', COUNT],
    ['只', 'zhǐ'],
    ['种', 'zhǒng', COUNT],
    ['种', 'zhǒng', '.* (?:有|何|此)'],
    ['种', 'zhòng'],
    ['倒', 'dǎo', '.*[摔跌推病滑绊晕打吹拉累难昏撞翻]'],
    ['倒', 'dào', '', '(?:也|不|很|挺|还|真|有|去|觉得)'],
    ['倒', 'dào', '', '(?:了 |点 |点儿 |好 )?(?:[一两几半]|杯|水|茶|酒|咖啡|牛奶|果汁|可乐|开水|热水|饮料|垃圾|满|上|进|出|掉|给)'],
    ['倒', 'dào', '.*[水茶酒奶汁]'],
    ['长', 'zhǎng', '.*(?:部|校|市|班|队|院|处|局|组|船)'],
    ['长', 'zhǎng', '', '(?:高|得|出|满|成|胖|个子|在|了 [一两几半])'],
    ['还', 'huán', '', '(?:书|钱|回|清|车|债|东西|我|你|您|了 [这那我你书钱])'],
    ['还', 'huán', '.* 把 .*', '给'],
    ['还', 'huán', '', '给 \\S+(?: (?:[，。！？、；：“”\\n了吧吗].*)?)?'],
    ['还', 'hái'],
    ['空', 'kōng', '', '(?:房间|房|瓶|瓶子|盒子|杯子|气|车|地方)'],
    ['空', 'kòng', '.*(?:有|没|没有|抽)'],
    ['背', 'bēi', '', '(?:着 )?(?:书包|包|孩子|妹妹|弟弟|起)'],
    ['数', 'shǔ', '', '(?:钱|到|一|了|着|不|数|星星|清楚)'],
    ['系', 'jì', '', '(?:好|上|着|紧|安全带|鞋带|领带)'],
    ['发', 'fā'],
    ['假', 'jià', '.*(?:天|周|月|星期|了)'],
    ['弹', 'tán']
  ].map(([c, r, before = '', after = '']) => [c, r, before && new RegExp('^' + before + '$', 'u'), after && new RegExp('^' + after + '(?: .*)?$', 'u')]);
  const IS_VERB = new RegExp('^' + VERB, 'u');
  const TRICKY = new Set(RULES.map(r => r[0]));
  // A Traditional text becomes Simplified, but these characters of it say which reading is meant
  const EXACT = { 隻: 'zhī', 祇: 'zhǐ', 乾: 'gān', 幹: 'gàn', 髮: 'fà', 捲: 'juǎn', 鬥: 'dòu', 彆: 'biè', 繫: 'jì', 係: 'xì', 盪: 'dàng', 鍾: 'zhōng' };
  function choose(c, before, after) {
    const r = RULES.find(([x, , b, a]) => x === c && (!b || b.test(before)) && (!a || a.test(after)));
    return r && r[1];
  }

  // ---- Making passages ----
  const bare = p => p.normalize('NFD').replace(/u([\u0300-\u036f]*)\u0308/g, 'v$1').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // 一 and 不 keep their dictionary tone, as in the passages of the site
  const say = text => pro().pinyin(text, { type: 'array', toneType: 'symbol', toneSandhi: false });
  const cache = (make, m = new Map()) => k => { if (!m.has(k)) m.set(k, make(k)); return m.get(k); };
  const readings = cache(c => [...new Set(pro().pinyin(c, { type: 'array', toneType: 'none', multiple: true, v: true }))]);
  // A known word is read on its own, so its neighbours cannot spoil it
  const sayWord = cache(w => {
    const n = [...w].length, p = data.PINYIN_FIXES[w] || say(w);
    if (p.length !== n) return null;
    if (n === 4 && w[0] === w[1] && w[2] === w[3]) return p.map((x, i) => x === bare(x) ? say(w[i])[0] : x);     // 漂漂亮亮: liàng, not liang
    return /[^女婴幼少孤胎男健宠]儿$/.test(w) ? [...p.slice(0, -1), 'r'] : n === 2 && w[0] === w[1] && !known(w) && IS_VERB.test(w) ? [p[0], bare(p[0])] : p;
  });
  const canSay = cache(c => /^\p{Script=Latin}/u.test(say(c)[0] || ''));

  function passage(s) {
    const k = simple(s), own = [...s], p = [], w = [], alt = [], tokens = [];
    for (const x of k.match(/[^。！？\n]+|[。！？\n]+/g)) {
      const a = say(x), n = [...x].length;
      p.push(...(a.length === n ? a : [...x].map(c => say(c)[0] || '')));
    }
    for (const run of k.match(/\p{Script=Han}+|[\dA-Z]+|[^]/gu)) tokens.push(...(isHan(run) ? split(run) : [run]));
    tokens.forEach((word, t) => {
      const at = w.length, cs = [...word], many = cs.length > 1 && isHan(word) && sayWord(word);
      cs.forEach((c, j) => {
        w.push(t); alt.push([]);
        if (many) p[at + j] = many[j];
        if (!isHan(c)) p[at + j] = '';
      });
      if (cs.length > 1 || !isHan(word)) return;
      const near = (from, to) => tokens.slice(Math.max(0, from), to).join(' ');
      p[at] = EXACT[own[at]] || TRICKY.has(word) && choose(word, near(t - 6, t), near(t + 1, t + 5)) || p[at];
      // The choice can be wrong, so every other reading is accepted too
      alt[at] = readings(word).filter(r => r !== bare(p[at]));
    });
    const lv = tokens.map(known), run = lv.filter(l => l).sort((x, y) => x - y);
    const level = run.length ? run[Math.ceil(run.length * 0.9) - 1] : 7;
    const hard = tokens.map((x, i) => i).filter(i => lv[i] > level && tokens.indexOf(tokens[i]) === i).slice(0, HARD);
    return { level, s: k, k, p, w, alt, hard };      // always Simplified, whatever the text was
  }

  // Parts of about SIZE Chinese characters that end where a sentence or a line ends
  function cut(text) {
    let bits = text.match(/[^。！？…\n]*(?:[。！？…]+[”’」』）》]*\n*|\n+|$)/g).filter(b => b);
    // A very long sentence is cut at a comma, or else between two words
    bits = bits.flatMap(b => count(b) > SIZE * 1.4 ? b.match(/[^，、；：]*[，、；：]*/g) : [b]).flatMap(b => {
      if (count(b) <= SIZE * 1.4) return [b];
      const out = ['']; 
      for (const run of b.match(/\p{Script=Han}+|[^\p{Script=Han}]+/gu)) for (const w of isHan(run) ? split(run) : [run]) count(out[out.length - 1]) + count(w) > SIZE ? out.push(w) : out[out.length - 1] += w;
      return out;
    }).filter(b => b);
    const total = count(text), size = total / Math.max(1, Math.round(total / SIZE)), parts = [''];
    let used = 0;
    for (const b of bits) {
      const n = count(b);
      // The next part starts where this one is closest to its share
      if (parts[parts.length - 1] && used + n / 2 > size * parts.length && HAN.test(b)) { if (parts.length === PARTS) break; parts.push(b); } else parts[parts.length - 1] += b;
      used += n;
    }
    return parts.map(x => x.trim()).filter(x => HAN.test(x));
  }

  const hash = s => { let h = 5381; for (const c of s) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
  function make(text, title = '') {
    // A character nobody knows how to say cannot be typed either: show a box instead
    const all = clean(text).replace(/\p{Script=Han}/gu, c => canSay(simple(c)) ? c : '□'), parts = cut(all), id = 'own-' + hash(all);
    title = simple(heading(title)) || [...(simple(all).match(/[^，。！？\n]+/) || [''])[0]].slice(0, 12).join('');
    return parts.map((s, i) => ({
      id: id + '-' + (i + 1), title, titleEn: parts.length > 1 ? `Part ${i + 1} of ${parts.length}` : '', en: '', own: true, ...passage(s)
    }));
  }

  // ---- Cleaning ----
  // List numbers and bullets at the start of a line: 1.  2)  （3）  ④
  const NUMBERED = /^\s*(?:[（(]\s*\d{1,3}\s*[)）]|\d{1,3}\s*[.．、)）](?!\s*\d)|[①-⒛]|[•●○◆◇■□▪★☆※►▶*]+)\s*/;
  const ITEM = /^\s*(?:[（(]\s*\d{1,3}\s*[)）]|\d{1,3}\s*[.．、)）](?!\d)|[①-⒛]|[A-Ha-h]\s*[.．、)）](?!\w)|[•●○◆◇■□▪★☆※►▶*]+)\s*/;
  const INSIDE = /(^|[\s\p{Script=Han}。？！；）)])\s*(?:[（(]\s*\d{1,2}\s*[)）]|\d{1,2}\s*[.．、)）](?!\d)|[①-⒛]|[A-H]\s*[.．、)）])(?=\s*[（(_]*\s*[)）]?\s*\p{Script=Han})/gu;
  // No lookbehind in any pattern: Safari before 16.4 cannot read it.
  const MARKS = { ',': '，', '?': '？', '!': '！', ';': '；', ':': '：', '(': '（', ')': '）', '[': '（', ']': '）', '~': '～', '.': '。', '｡': '。', '､': '、', '｢': '「', '｣': '」', '•': '·', '‧': '·', '・': '·' };
  // Parts of characters that PDF files give instead of the character
  const PARTS_OF = new Map([...'⺍小⺠民⻄西⻅见⻆角⻉贝⻋车⻓长⻔门⻘青⻚页⻛风⻜飞⻝食⻢马⻥鱼⻦鸟⻩黄⻬齐⻰龙'].map((c, i, a) => i % 2 ? [] : [c, a[i + 1]]).filter(x => x.length));
  const GAP = '＿＿';                       // a place where a word is missing
  const LATIN = /[\p{Script=Latin}\p{M}ɑɡ][\p{Script=Latin}\p{M}'’ɑɡ-]*/gu;
  const LABEL = /(?:Lesson|Unit|Chapter|Part|Dialogue|Text|Page|Exercise|Week|Day)\s*\d+/gi;

  // Takes out brackets without their other half
  function pair(l) {
    const c = [...l], open = [];
    c.forEach((x, i) => { if (x === '（') open.push(i); else if (x === '）' && open.pop() === undefined) c[i] = ''; });
    for (const i of open) c[i] = '';
    return c.join('');
  }
  // Tested one by one: in Safari 16 a pattern with [^…] or \p{Cs} takes half of a rare character or emoji
  const KEEP = /[\p{Script=Han}\p{P}\dA-Z%℃°￥¥～+=×÷\u0003 ]/u, DROP = '&\'`*#@\\{}|$^＿';
  // One line of text without anything the exercises cannot use. Blanks stay only when asked for.
  function tidy(l, blanks) {
    l = l.replace(/[\p{Cf}\p{Co}\p{Cn}\ufe00-\ufe0f]/gu, '').replace(/[\s\p{Cc}]+/gu, ' ')
      .replace(/[０-９Ａ-Ｚａ-ｚ\u2f00-\u2fdf]/g, c => c.normalize('NFKC')).replace(/[\u2e80-\u2eff]/g, c => PARTS_OF.get(c) || c)
      .replace(/(\p{Script=Han})々/gu, '$1$1').replace(LABEL, ' ').replace(NUMBERED, '');
    // Capitals that belong to the Chinese stay: A：, HSK, T恤. Other Latin goes, with its brackets and full stops.
    l = l.replace(LATIN, (m, at) => {
      const before = l.slice(0, at), after = l.slice(at + m.length);
      return /^[A-Z]{1,5}$/.test(m) && !/^\s*\.?\s*[a-z]/.test(after) && !(m.length < 3 && after[0] === '.') &&
        (/\p{Script=Han}\s?$/u.test(before) || /^(?:\s?\d*\s?\p{Script=Han}|\s?[：:].*\p{Script=Han})/u.test(after)) ? m : '\u0001';
    });
    l = l.replace(/[（(\[【][^（(\[【)）\]】\p{Script=Han}]*[)）\]】]/gu, m => m.includes('\u0001') ? ' ' : m).replace(/\u0001(?:[\s\d.,;:!?'’/-]*\u0001)*[.,;:!?]?/g, ' ');
    l = l.replace(/[（(][\s_＿.…·—–-]*[)）]|[_＿]{2,}|[—–-]{3,}/g, '\u0003').replace(/_/g, (m, at) => isHan(l[at - 1]) && isHan(l[at + 1]) ? '\u0003' : '').replace(/[\s\u0003]*\u0003[\s\u0003]*/g, blanks ? '\u0003' : '');
    let open = false;
    l = l.replace(/["＂]/g, () => (open = !open) ? '“' : '”').replace(/<<|《</g, '《').replace(/>>|>》/g, '》').replace(/<(\p{Script=Han}[^<>]*)>/gu, '《$1》')
      .replace(/\.{2,}|。{2,}|…+|⋯+/g, '……').replace(/[-–—]{2,}/g, '——')
      .replace(/[,?!;:()[\]~.｡､｢｣•‧・/-]/g, (m, at) => {
        const a = l[at - 1], b = l[at + 1];
        if (/[-.:,~/]/.test(m) && /\d/.test(a) && /\d/.test(b)) return m;
        return m === '/' ? isHan(a) && isHan(b) ? '／' : '' : m === '-' ? isHan(a) && isHan(b) ? '—' : '' : MARKS[m];
      });
    l = [...l].filter(c => KEEP.test(c) && !DROP.includes(c)).join('');
    if (l.split('（').length !== l.split('）').length) l = pair(l);
    // 学校 老师 朋友 typed with spaces is a list
    const bits = l.trim().split(' ');
    if (bits.length > 1 && bits.every(x => /^\p{Script=Han}{2,5}$/u.test(x))) l = bits.join('、');
    l = l.replace(/ /g, '').replace(/（）|“”|‘’|《》|「」|『』|【】/g, '').replace(/^[，。？！；：、～·…—）”’」』》】/.:,~+=×÷-]+/, '')
      .replace(/[，、；：]+([。？！；])/g, '$1').replace(/([，。？！；：、])[，；：、]+/g, '$1').replace(/\u0003/g, GAP);
    return HAN.test(l) ? l : '';
  }
  const lines = t => String(t == null ? '' : t).normalize('NFC').split(/\r\n?|[\n\v\f\u0085\u2028\u2029]/);
  const settle = (l, blanks) => { for (let n = 0, was; n < 5 && was !== l; n++) { was = l; l = tidy(l, blanks); } return l; };
  const clean = text => lines(text).map(l => settle(l)).filter(l => l).join('\n');
  // Titles keep their spaces: 第三课 去超市
  const heading = t => Array.from(lines(t).join(' ').replace(/(\p{Script=Han}.*?)\s+\d+\s*$/u, '$1').replace(/[<>&"'`]/g, '').replace(/[\s\p{Cc}\p{Cf}\p{Co}\p{Cn}]+/gu, ' ').trim()).slice(0, 60).join('').trim();

  // ---- Workbook pages ----
  const TENS = '[一二三四五六七八九十]{1,3}';
  const LESSON = /^\s*第\s*(?:\d{1,3}|[一二三四五六七八九十百]{1,4})\s*(?:课|单元|章|节|讲|篇|回|册)(?!\p{Script=Han}{0,3}[，。？！]|\p{Script=Han}.*[，。]|.*。\s*$)/u;
  const SECTION = new RegExp(`^\\s*(?:${TENS}\\s*[、.．]|[（(]\\s*${TENS}\\s*[)）]|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]\\s*[、.．]?|第\\s*(?:${TENS}|\\d+)\\s*(?:部分|大?题)\\s*[：:、.]?|、)\\s*`);
  const SPEAKER = /^\s*(?:[A-Z][a-z]*|\p{Script=Han}{1,4})\s*[：:]/u;
  const EXAMPLE = /^\s*(?:例如|例句|例子|示例|例)\s*\d*\s*[：:]\s*/;
  const POS = /[（(\[【]\s*(?:名|动|動|形|副|代|数|數|量|介|连|連|助|叹|嘆|专名|專名|拟声|[名动動形副代数數量介连連助叹嘆][词詞])\s*[)）\]】]/g;
  // Lines that only name a part of the page
  const NAMES = /^(?:课文|生词表?|新?词语表?|词汇表?|生字表?|语法(?:重?点|注释|说明|知识)?|重点(?:词语?|词汇|生词|短语|句型|句子|语法)?|注释|练习题?|对话|会话|阅读|阅读理解|听力|口语|写作|作业|拼音|语音|声调|热身|复习|(?:课[后堂]|综合|单元|听力|口语|替换|语法|词汇|词语|汉字|拼音|发音|语音|阅读|写作|会话|对话|书写|复习|巩固|基础|扩展)练习|文化点?|补充生?词语?|专有?名词?|句型|日积月累|讨论|热身活动|小组活动|目录|参考答案|答案|例句|姓名|班级|日期|学号|分数|得分|我会[读写认填说]|注意(?:事项)?|提示)$/;
  // What a workbook asks the student to do. Checked at the start of a sentence.
  const ORDER = new RegExp('^(?:请|先|再|并|然后|大家)*(?:' + [
    '看拼音', '看图(?!书)', '看汉字', '选词', '选择(?:正确|合适|恰当|适当|填空|题|答案|下|括号)', '选出', '填空', '填[写上入]?(?:正确|合适|恰当|适当|下|汉字|拼音|空|词|括号|表)',
    '组词', '造句', '用(?:所给|下[面列]|括号|给出|给的|以下|指定|上面).*', '用.{1,10}(?:造句|填空)', '改错', '改病句', '连线', '连词成句',
    '[把将](?:下[面列]|词语|句子|括号|左[边右]|上面的[词句])', '完成(?:下|对话|句子|会话|练习|表格|课文|短文)', '回答(?:下|问题|课文)', '根据(?:课文|短文|图|实际|拼音|意思|例|录音|对话|所给|下|汉字|上下文|提示|内容)',
    '判断(?:$|对错|正误|下|句子|题)', '(?:正确|错误|对|错)的[打写画划]', '听(?:录音|后|对话|句子|短文|一听)', '听[力写](?:$|练习|理解|材料|部分|下|词|句|汉字|生词)', '朗读(?:$|课文|下|短文|对话|句子)',
    '[背抄默][诵写](?:$|课文|下|词|句|生[字词]|汉字|短文|对话)', '翻译(?:$|下|成|句子|课文|短文)', '给(?:下[面列]|汉字|加点|句子|词语|生词)', '按照?(?:例|要求|顺序|课文|图)', '仿照', '照(?:例|样子)', '模仿',
    '替换(?:$|练习|下|词|[画划]线)', '写(?:出|汉字|拼音|词语|句子|反义|近义|下[面列])', '注音', '标[出上]', '阅读(?:下|短文|课文|理解)', '读(?:下[面列]|课文|句子|短文|对话|生词|词语|拼音)',
    '在.{1,10}完成(?:下|作业|练习)', '写[一二两三四五六七八九十几\\d]+(?:句话|个句子|段话|篇)', '[说谈讲]一?[说谈讲]你',
    '[和跟与](?:你的)?同(?:学|桌|伴).{0,3}(?:练习|对话|讨论|互相|表演|分|说一说|说说|谈一谈|谈谈)', '写一写', '不少于.{1,9}字', '两人一组', '分组', '小组(?:活动|讨论|练习|合作)', '分角色', '在(?:括号|横线|空格|方格|下[面列]的?(?:括号|横线|空格|词|句|图))', '[找画圈划]出'
  ].join('|') + ')', 'u');
  const PLAY = /^(\p{Script=Han})一\1(?:[，、和]?(?:再|并|来)?(\p{Script=Han})一\2)*(?:[，：]|$|下[面列]|课文|短文|对话|句子|词语|生词|儿歌|故事)/u;
  const TASK = /填空|组词|造句|连线|词语|句子|对话|问题|汉字|拼音|课文|短文|录音|练习|正确|答案|括号|选择|判断|完成|朗读|抄写|翻译|改错|偏旁|笔画|声调|反义词|近义词|量词|部首/;
  // Last words of a complete instruction: the next line is a new paragraph
  // 社会调查 生产实习: a row of a word table never runs on into the next row
  const TABLE = /^\s*\p{Script=Han}{2,6}(?:\s+\p{Script=Han}{2,6})+\s*$/u;
  const DONE = /(?:造句|填空|词语|句子|问题|对话|会话|答案|练习|组词|拼音|汉字|连线|成句|改错|课文|短文|对错|正误|量词|反义词|近义词|一\p{Script=Han})$/u;
  // Signs of a real sentence. When unsure, the sentence stays.
  const REAL = /[我他她它咱很真太最]|[吗呢吧]$|了$|了，|的时候|以后/;

  const core = t => simple(t).replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, '');
  const isOrder = t => { t = core(t); return (ORDER.test(t) || PLAY.test(t)) && !REAL.test(t); };
  const isName = t => NAMES.test(simple(t).replace(/[^\p{Script=Han}]/gu, '').replace(/^(..+)[一二三四五六七八九十]$/, '$1'));
  const isTask = t => isOrder(t) || isName(t) || TASK.test(core(t)) && !REAL.test(core(t)) || !/[。？！]/.test(t) && count(t) < 15;

  const width = t => [...t].reduce((a, c) => a + (/[\p{Script=Han}\u3000-\u303f\uff00-\uffef“”‘’…—]/u.test(c) ? 1 : 0.55), 0);
  const median = a => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0;

  // OCR lines -> rows. Pieces beside each other become one row, with a tab where the space is wide.
  function rows(list) {
    const L = (Array.isArray(list) ? list : []).filter(l => l && typeof l.text === 'string' && l.text.trim()).map(l => ({ ...l, text: l.text.trim().replace(/\s+/g, ' ') }));
    const unit = median(L.filter(l => l.box && count(l.text) > 3).map(l => l.box[2] / width(l.text))) || 0.02;
    // Width of a character compared with its height. Much more than usual: words with wide spaces, 约 见面 准备
    const shape = l => l.box[2] / width(l.text) / l.box[3], usual = median(L.filter(l => l.box && l.box[3] && count(l.text) > 7).map(shape));
    const out = [];
    L.forEach((l, i) => {
      const text = l.text, han = count(text), score = l.score == null ? 1 : l.score;
      if (score < 0.3 || score < 0.6 && han < 4) return;
      const [x, y, w, h] = l.box || [0, i * 0.03, width(text) * unit, 0.02], me = { text, han, x, y, w, h, mid: y + h / 2, wide: !!usual && !!l.box && /^\p{Script=Han}{5,}$/u.test(text.replace(ITEM, '')) && shape(l) > usual * 1.4 && w / width(text) > unit * 1.2 };
      const last = out[out.length - 1];
      if (last && last.some(p => Math.abs(p.mid - me.mid) < Math.min(p.h, h) * 0.6) && last.every(p => x > p.x + p.w - unit || x + w < p.x + unit)) last.push(me); else out.push([me]);
    });
    return { unit, all: out.map(r => {
      r.sort((a, b) => a.x - b.x);
      let text = '', right = null, size = 0;
      for (const p of r) {
        text += (right == null || p.x - right < unit * 0.9 ? '' : '\t') + p.text; right = p.x + p.w;
        if (p.han) size = Math.max(size, p.w / width(p.text));
      }
      return { text, right, size, x: r[0].x, mid: r[0].mid, han: count(text), wide: r.every(p => p.wide) };
    }).filter(r => r.han) };
  }

  // Title: 第三课 去超市, or a first line in clearly bigger print. Takes it out of the rows.
  function takeTitle(all, unit) {
    const at = all.findIndex(r => LESSON.test(simple(r.text)));
    if (at > -1) {
      const t = all[at].text.trim(), n = simple(t).match(LESSON)[0].length, first = t.slice(0, n).replace(/\s/g, '');
      let rest = t.slice(n).replace(LABEL, ' ').replace(LATIN, ' ').replace(/^[\s:：.、·—-]+/, '').trim();
      const next = all[at + 1];
      if (!count(rest) && next && next.size > unit * 1.2 && next.han < 15 && !END.test(next.text) && !isOrder(next.text) && !isName(next.text)) rest = all.splice(at + 1, 1)[0].text.replace(LATIN, ' ');
      all.splice(at, 1);
      return first + ' ' + rest;
    }
    const r = all[0];
    if (all.length > 1 && r.size > unit * 1.25 && r.han < 16 && !/[。？！，：]/.test(r.text) && !ITEM.test(r.text) && !SECTION.test(r.text)) return all.shift().text.replace(LABEL, ' ').replace(LATIN, ' ');
    return '';
  }

  function fromLines(list) {
    const { unit, all } = rows(list);
    const title = heading(takeTitle(all, unit));
    for (const r of all) if (r.wide && !isOrder(r.text.replace(ITEM, '')) && !isName(r.text)) r.text = r.text.replace(/\p{Script=Han}{2,}/gu, m => split(m).join(' '));

    // Numbers without a dot (1 学校) are list numbers when the number before or after is near
    const bare = all.map(r => { const m = r.text.match(/^(\d{1,3})\s*(?=\p{Script=Han})/u); return m ? +m[1] : 0; });
    all.forEach((r, i) => { if (bare[i] && [-3, -2, -1, 1, 2, 3].some(d => bare[i + d] && Math.sign(bare[i + d] - bare[i]) === Math.sign(d) && Math.abs(bare[i + d] - bare[i]) <= Math.abs(d))) { r.text = r.text.replace(/^\d+\s*/, ''); r.item = true; } });

    // Blocks: rows below each other that start at about the same place. They share a right edge.
    const step = median(all.slice(1).map((r, i) => r.mid - all[i].mid).filter(d => d > 0)) || 1;
    let block = null;
    all.forEach((r, i) => {
      const up = all[i - 1];
      if (!up || r.mid < up.mid || r.mid - up.mid > step * 1.8 || Math.abs(r.x - block.side) > unit * 5) block = { side: r.x, edge: r.right };
      block.side = Math.min(block.side, r.x); block.edge = Math.max(block.edge, r.right); r.block = block;
    });

    // Wrapped lines become one paragraph again
    const paras = [];
    all.forEach((r, i) => {
      const up = all[i - 1];
      r.full = r.right > r.block.edge - unit * 2.5 && r.han > 7;
      // Two long lines that end at the same place: a narrow paragraph, also when another line is longer
      r.even = [up, all[i + 1]].some(n => n && n.block === r.block && n.han > 9 && r.han > 9 && Math.abs(n.right - r.right) < unit * 1.2);
      const starts = r.item || ITEM.test(r.text) || SECTION.test(r.text) || SPEAKER.test(r.text) || EXAMPLE.test(r.text) || isName(r.text);
      const same = up && up.block === r.block && r.size < up.size * 1.35 && r.size > up.size / 1.35;
      const order = up && (t => DONE.test(core(t)) && isOrder(t))(up.text.replace(SECTION, '').replace(ITEM, ''));
      const choices = up && /(?:^|[\s。？！?!)）])[B-D]\s*[.．、]?\s*\p{Script=Han}[^，。？！：]*$/u.test(up.text);
      const ended = up && /[。？！?!…][”’」』）)"]*\s*$/.test(up.text), comma = up && /[，、,]\s*$/.test(up.text);
      r.more = same && (!starts || up.full && /[，,]\s*$/.test(up.text) && /^\s*\p{Script=Han}{2,4}[：:]\s*[“"「]/u.test(r.text)) && !order && !choices && !TABLE.test(up.text) && !isName(up.text) && (ended ? up.full && r.x < r.block.side + unit * 1.2 && (r.full || up.more) : up.full || up.even || comma && r.han > 1);
      if (r.more) paras[paras.length - 1] += r.text; else paras.push(r.text);
    });

    const out = [];
    for (let t of paras) {
      t = t.replace(POS, ' ').replace(LABEL, ' ');
      if (/^\s*([^哈呵嘻嘿])\1{2,}\s*$/u.test(t)) continue;      // 学学学: a row to trace
      if (isName(t) && (!ITEM.test(t) || count(t) > 2) || /^[-—一\s·]*第?\s*\d*\s*[页頁]?[-—一\s·/／,，]*(?:共\s*\d+\s*[页頁])?$/.test(t)) continue;
      t = t.replace(/^\s*(?:[A-Z\d]{1,2}\s*[.．、]\s*)?(\p{Script=Han}{2,6})[\s：:\p{Script=Latin}]+(?=[^\s：:\p{Script=Latin}])/u, (m, n) => isName(n) ? '' : m);
      const names = t.split(/[\s：:_＿]+/).filter(HAN.test.bind(HAN));
      if (names.length > 1 && names.every(isName)) continue;
      const section = SECTION.test(t);
      // 1. 为了保护环境，我们应该 ____ 。: the reader does not see a blank at the end
      if ((ITEM.test(t) || SPEAKER.test(t)) && !section && /[，,](?:[^。？！?!]*\p{Script=Han})?\s*$/u.test(t)) t += '____';
      if (section) t = (t.replace(SECTION, '').match(/[^。？！]*[。？！]?[”’」』）]*/g) || []).filter(x => HAN.test(x) && !isTask(x)).join('');
      // More than one item or speaker in one line
      const parts = t.replace(INSIDE, '$1\n').replace(/\t(?=\s*(?:[A-Z]|\p{Script=Han}{1,4})\s*[：:])/gu, '\n').split('\n').map(p => p.replace(ITEM, '').replace(EXAMPLE, '')).filter(p => HAN.test(p));
      const short = parts.length > 1 && parts.every(p => count(p) < 6 && !/[，。？！：]/.test(p));
      for (const p of short ? [parts.join('\t')] : parts) out.push(...finish(p));
    }
    const text = out.filter(l => HAN.test(l)).join('\n');
    return { title, text, blanks: text.split(GAP).length - 1 };
  }

  // One paragraph -> lines ready to check
  function finish(t) {
    // Choices after a sentence get their own line: 前／后／里
    const c = t.match(/^(.*[\s。？！])?((?:\p{Script=Han}{1,5}\s*[/／|]\s*)+\p{Script=Han}{1,5})\s*$/u);
    if (c) return [...(HAN.test(c[1] || '') ? finish(c[1]) : []), c[2].replace(/\s*[/／|]\s*/g, '、')];
    // 大（ ） 多（ ） 早（ ）: a list of words, each with room for an answer
    if (/^(?:\s*\p{Script=Han}{1,4}\s*[（(](?:\s*[)）])?){2,}\s*$/u.test(t)) return [t.match(/\p{Script=Han}+/gu).join('、')];
    const abc = t.match(/^(.*[。？！?!)）])?\s*A\s*[.．、]?\s*(\p{Script=Han}[^A-D。？！：:]*)B\s*[.．、]?\s*(\p{Script=Han}[^A-D。？！：:]*)(?:C\s*[.．、]?\s*(\p{Script=Han}[^A-D。？！：:]*))?(?:D\s*[.．、]?\s*(\p{Script=Han}[^A-D。？！：:]*))?$/u);
    if (abc) return [...(HAN.test(abc[1] || '') ? finish(abc[1]) : []), settle(abc.slice(2).filter(x => x).map(x => x.trim()).join('、'))];
    // 我的 ____ (shēngrì) 是…: pinyin in brackets after a space stands for a missing word
    if (END.test(t)) t = t.replace(/(\p{Script=Han})[\s_＿]+[（(][\p{Script=Latin}\p{M}\s'’]+[)）]/gu, '$1' + GAP);
    t = t.replace(/(\p{Script=Han})[ \t\u3000]+([？。?.]\s*)$/u, '$1' + GAP + '$2');      // 你叫什么 ____ ？
    let bits = t.replace(LATIN, '\t').trim().split(/[\s.;:'’-]+/).filter(HAN.test.bind(HAN));
    const han = count(t);
    // 盒 旧 黄讲婚 贵: the reader missed some of the spaces
    if (bits.length > 2 && bits.every(b => /^\p{Script=Han}+$/u.test(b)) && bits.filter(b => count(b) === 1).length * 2 >= bits.length) bits = bits.flatMap(split);
    if (bits.length > 1) {
      const sentence = /[，。？！：；,?!]/.test(t);
      if (!sentence && bits.every(b => count(b) < 9 && !/[_＿（(]/.test(b))) {
        // 我 们 学 习 in wide print is a sentence, 盒 旧 黄 is a list
        const all = bits.join(''), joined = bits.every(b => count(b) === 1) && split(all).filter(w => count(w) > 1).join('').length * 2 > all.length;
        return [settle(bits.join(joined ? '' : '、'))].filter(l => l);
      }
      // A wide space between two words of a sentence is where a word is missing
      if (sentence && bits.length - 1 <= han / 4) t = t.trim().replace(/(\p{Script=Han})[ \t\u3000]+(?=[\p{Script=Han}？。，])/gu, '$1' + GAP);
    }
    // Leave out sentences that only say what to do. Of 看图说一说，你怎么去学校？ the question stays.
    const question = x => (x = x.match(/^[^，：]*[，：](.{4,}？.*)$/u)) && !isOrder(x[1]) ? x[1] : '';
    const kept = (settle(t, true).match(/[^。？！]*[。？！]?[”’」』）]*/g) || []).map(x => isOrder(x) ? question(x) : x).filter(x => HAN.test(x));
    return [kept.join('')].filter(l => l);
  }

  const api = { fromLines, clean, make, known, simple, split, read: sayWord };
  if (node) module.exports = api; else if (root.HSK && 'pinyinPro' in root) root.Lesson = api;      // without its lists it can do nothing
})(this);
