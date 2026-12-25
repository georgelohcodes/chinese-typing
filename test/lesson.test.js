// node --test test/lesson.test.js
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..');
const L = require('../lesson.js');
global.window = global.window || {};
require('../passages.js'); require('../hsk.js');
const { PASSAGES, HSK, PINYIN_FIXES, T2S } = window;
// Processor time in ms, so that a busy machine does not fail a test
const used = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
const len = s => [...s].length, han = s => (s.match(/\p{Script=Han}/gu) || []).length;

// Every list of a part has one entry for each character
function check(part) {
  const n = len(part.s);
  for (const k of ['t', 'k', 'p', 'w', 'alt']) assert.strictEqual([...part[k]].length, n, k + ' has another length in ' + part.s.slice(0, 30));
  assert.ok(part.own && part.id && part.title && part.level >= 1 && part.level <= 7);
  [...part.s].forEach((c, i) => {
    if (/\p{Script=Han}/u.test(c)) assert.match(part.p[i], /^[a-zàáǎāèéěēìíǐīòóǒōùúǔūǜǘǚǖüńňǹḿ\u0300-\u030c]+$/, c + ' has no reading');
    else assert.strictEqual(part.p[i], '', c + ' must have no reading');
    assert.ok(part.alt[i].every(r => /^[a-zêü]+$/.test(r)), 'alt of ' + c);
  });
  part.w.forEach((w, i) => assert.ok(i ? w === part.w[i - 1] || w === part.w[i - 1] + 1 : w === 0, 'word numbers go up by one'));
  assert.ok(part.hard.length <= 12 && part.hard.every(w => part.w.includes(w)));
  assert.doesNotMatch(part.s, /[<>&"'`]/);
}
const make = (text, title) => { const parts = L.make(text, title); parts.forEach(check); return parts; };
const say = text => make(text).map(p => p.p.filter(x => x).join(' ')).join(' ');
const words = text => { const [p] = make(text), out = []; [...p.s].forEach((c, i) => out[p.w[i]] = (out[p.w[i]] || '') + c); return out.filter(w => han(w)); };
// Lines as the reader gives them: [text, x, y, width], 0.03 of the page wide for each Chinese character
const size = (t, u) => [...t].reduce((a, c) => a + (/[\u2e80-\uffef“”…—]/.test(c) ? u : u * 0.55), 0);
const page = (...rows) => L.fromLines(rows.map(([text, x = 0.1, y, w, h = 0.025, score = 0.95], i) => ({ text, score, box: [x, y == null ? 0.05 + i * 0.04 : y, w || size(text, 0.03), h] })));

test('nothing to practise gives an empty list', () => {
  for (const t of ['', null, undefined, '   \n\n', 'Only English here. Nothing else!', '12345 678', '，。！？……', '🎉🎉🎉', '“”（）', 'ひらがな カタカナ', '한국어', 'русский', '\u0000\u200b\ufeff'])
    assert.deepStrictEqual(L.make(t), [], JSON.stringify(t));
  for (const l of [null, undefined, [], [null], [{}], [{ text: '' }], [{ text: 'Page 12', score: 1 }], [{ text: 5 }]]) assert.deepStrictEqual(L.fromLines(l), { title: '', text: '', blanks: 0 });
});

test('a simple sentence', () => {
  const [p, more] = make('我喜欢喝茶。', '第一课');
  assert.strictEqual(more, undefined);
  assert.strictEqual(p.s, '我喜欢喝茶。');
  assert.deepStrictEqual(p.p, ['wǒ', 'xǐ', 'huan', 'hē', 'chá', '']);
  assert.deepStrictEqual(p.w, [0, 1, 1, 2, 3, 4]);
  assert.strictEqual(p.title, '第一课');
  assert.strictEqual(p.level, 1);
  assert.strictEqual(p.titleEn, '');
});

test('emoji and rare characters outside the basic plane', () => {
  // A character without a known reading cannot be typed, so a box takes its place
  const [p] = make('我😀喜欢👨‍👩‍👧𠮷野家的饭🎉。');
  assert.strictEqual(p.s, '我喜欢□野家的饭。');
  assert.strictEqual(p.p.length, 9);
  assert.strictEqual(L.clean('𠮷野家'), '𠮷野家');
  assert.strictEqual(L.simple('𠮷野家開門'), '𠮷野家开门');
  make('𠀀𠀁𪚥龘靐齉㐀䶵字'); make('𰻝𰻝面很好吃。'); make('〇〇年');
});

test('Traditional text keeps its characters and is looked up as Simplified', () => {
  const [p] = make('他們後來學習漢語，頭髮很長。著名的老師看著我們。');
  assert.strictEqual(p.s, '他們後來學習漢語，頭髮很長。著名的老師看著我們。');
  assert.strictEqual(p.t, p.s);
  assert.strictEqual(p.k, '他们后来学习汉语，头发很长。著名的老师看着我们。');
  assert.strictEqual(p.p.join(' ').includes('zhù míng'), true);
  assert.strictEqual(p.p[[...p.s].lastIndexOf('著')], 'zhe');
  assert.strictEqual(p.level, L.make(p.k)[0].level);
  const bad = PASSAGES.map(x => { const a = [...L.simple(x.t)], b = [...x.s]; return a.filter((c, i) => c !== b[i] && /\p{Script=Han}/u.test(c)).length; });
  assert.strictEqual(bad.reduce((a, b) => a + b), 0, 'characters of our own passages that do not come back');
  assert.strictEqual(len(T2S[0]), len(T2S[1]));
  assert.strictEqual(L.simple('甚麼計畫？反覆練習。瞭解，藉口'), '什么计划？反复练习。了解，借口');
});

test('Simplified text is never changed', () => {
  for (const x of PASSAGES) assert.strictEqual(L.simple(x.s), x.s);
  for (const l in HSK) assert.strictEqual(L.simple(HSK[l]), HSK[l]);
});

test('10,000 characters pasted: at most 8 parts of about 150', () => {
  const one = '今天天气很好，我和朋友一起去公园玩儿。', text = one.repeat(Math.ceil(10000 / len(one))), at = used(), parts = make(text);
  assert.strictEqual(parts.length, 8);
  for (const p of parts) { assert.ok(han(p.s) >= 100 && han(p.s) <= 210, 'part of ' + han(p.s)); assert.match(p.s, /。$/); }
  assert.ok(used() - at < 1500, used() - at + ' ms');
  assert.ok(text.startsWith(parts.map(p => p.s).join('')));
  for (const t of ['我们学习汉语'.repeat(1700), '好'.repeat(10000), '好\n'.repeat(5000), '，好'.repeat(5000)]) assert.ok(make(t).length <= 8);
});

test('parts end where a sentence ends, and nothing is lost', () => {
  const text = PASSAGES.filter(p => p.level === 4).slice(0, 4).map(p => p.s).join('\n'), parts = make(text);
  assert.ok(parts.length > 2);
  assert.strictEqual(parts.map(p => p.s).join('').replace(/\n/g, ''), text.replace(/\n/g, ''));
  for (const p of parts) assert.match(p.s, /[。！？…][”’」』）》]*$/);
  assert.strictEqual(new Set(parts.map(p => p.id)).size, parts.length);
  assert.strictEqual(parts[1].titleEn, `Part 2 of ${parts.length}`);
  assert.deepStrictEqual(L.make(text).map(p => p.id), parts.map(p => p.id), 'the same text keeps its id');
});

test('script tags, quotes and other HTML', () => {
  const [p] = make('<script>alert("你好")</script>他说："我\'很\'好。" & <img src=x onerror=alert(1)>再见`$', '<b onclick="x">课文</b>');
  assert.ok(p.s.includes('你好') && p.s.includes('再见'));
  assert.doesNotMatch(p.s + p.title, /[<>"'&`$]|script|alert|img/);
  assert.doesNotMatch(L.clean('&lt;b&gt;你好&#39;&amp;'), /[<>&#]/);
  assert.doesNotMatch(page(['"><svg onload=alert(1)>我们学习汉语。']).text, /[<>"&]/);
});

test('line endings and punctuation', () => {
  assert.strictEqual(L.clean('你好！\r\n\r\n\r\n我是学生。\r再见。\n\n\u2028谢谢\u2029'), '你好！\n我是学生。\n再见。\n谢谢');
  assert.strictEqual(L.clean('你好,我是小明.你呢?很好!'), '你好，我是小明。你呢？很好！');
  assert.strictEqual(L.clean('他说:"好的."'), '他说：“好的。”');
  assert.strictEqual(L.clean('今天\u200b天\u00ad气\ufeff很 好'), '今天天气很好');
  assert.strictEqual(L.clean('等一下...'), '等一下……');
  assert.strictEqual(L.clean('现在8:30，3.5公里，2026年5月1日'), '现在8:30，3.5公里，2026年5月1日');
});

test('Latin text goes, short capitals that belong to the Chinese stay', () => {
  assert.strictEqual(L.clean('A：你好！\nB：你好吗？'), 'A：你好！\nB：你好吗？');
  assert.strictEqual(L.clean('我参加了HSK考试，也用APP。'), '我参加了HSK考试，也用APP。');
  assert.strictEqual(L.clean('我喜欢 (I like) 喝茶 hē chá 。'), '我喜欢喝茶。');
  assert.strictEqual(L.clean('Hello World 我们学习 Chinese language'), '我们学习');
});

test('cleaning twice changes nothing more', () => {
  const bits = ['你好', '学校', '。', '，', '？', '“', '”', '（', '）', '(', ')', ' ', '\n', '\r\n', 'A：', 'B', 'abc', 'nǐ hǎo', '1.', '（2）', '③', '3', '2026年', '___', '-', '—', '/', '...', '…', '😀', '𠮷', '<b>', '"', "'", '&amp;', '\t', ':', '.', '·', '～', '《', '》', '、', '\u200b', '長', 'HSK'];
  let seed = 7; const next = n => (seed = seed * 48271 % 2147483647) % n;
  for (let i = 0; i < 4000; i++) {
    const t = Array.from({ length: 1 + next(14) }, () => bits[next(bits.length)]).join(''), a = L.clean(t);
    assert.strictEqual(L.clean(a), a, JSON.stringify(t));
    assert.doesNotMatch(a, /[<>&"'`\t\r_＿]|\n\n|^\n|\n$|\p{Cf}/u, JSON.stringify(t));
    if (i % 4 === 0) make(t);
  }
});

test('readings that depend on the sentence', () => {
  for (const [text, want] of [
    ['他跑得很快。', 'tā pǎo de hěn kuài'], ['我得走了。', 'wǒ děi zǒu le'], ['他得了第一名。', 'tā dé le dì yī míng'],
    ['他高兴地说。', 'tā gāo xìng de shuō'], ['地上有水。', 'dì shàng yǒu shuǐ'], ['我睡不着。', 'wǒ shuì bù zháo'], ['他看着我。', 'tā kàn zhe wǒ'],
    ['一只猫。', 'yī zhī māo'], ['我只有一个。', 'wǒ zhǐ yǒu yī gè'], ['这种花很好看。', 'zhè zhǒng huā hěn hǎo kàn'], ['爷爷种花。', 'yé ye zhòng huā'],
    ['我去还书。', 'wǒ qù huán shū'], ['我还想去。', 'wǒ hái xiǎng qù'], ['我去银行。', 'wǒ qù yín háng'], ['不行！', 'bù xíng'], ['孩子长大了。', 'hái zi zhǎng dà le'], ['头发很长。', 'tóu fa hěn cháng'],
    ['音乐会很快乐。', 'yīn yuè huì hěn kuài lè'], ['我们一起玩儿吧。', 'wǒ men yī qǐ wánr ba'.replace('wánr', 'wán r')], ['朋友、东西、漂亮、告诉', 'péng you dōng xi piào liang gào su'],
    ['女儿和儿子', 'nǚ ér hé ér zi'], ['他重新写了一遍。', 'tā chóng xīn xiě le yī biàn'], ['这个很重要。', 'zhè ge hěn zhòng yào']
  ]) assert.strictEqual(say(text).replace(/zhè gè/, 'zhè ge'), want, text);
  // Other readings are accepted too, without tones
  const [p] = make('他得去。'); assert.ok(p.alt[1].includes('de'));
});

test('words', () => {
  assert.deepStrictEqual(words('我们都会说中文。'), ['我们', '都', '会', '说', '中文']);
  assert.deepStrictEqual(words('你好不好？'), ['你', '好', '不', '好']);
  assert.deepStrictEqual(words('这一道题很难。'), ['这', '一', '道', '题', '很', '难']);
  assert.deepStrictEqual(words('三个人高高兴兴地回家了。'), ['三', '个', '人', '高高兴兴', '地', '回家', '了']);
});

test('pinyin of our own passages', () => {
  let all = 0, ok = 0, same = 0, near = 0;
  for (const x of PASSAGES) {
    const parts = make(x.s), p = parts.flatMap(q => q.p);
    assert.strictEqual(parts.map(q => q.s).join(''), x.s, x.id);
    x.p.forEach((v, i) => { if (v) { all++; if (v === p[i]) ok++; } });
    const l = Math.max(...parts.map(q => q.level)); if (l === x.level) same++; if (Math.abs(l - x.level) < 2) near++;
  }
  assert.ok(ok / all > 0.99, `only ${ok} of ${all} readings`);
  assert.ok(same / PASSAGES.length > 0.7 && near / PASSAGES.length > 0.95, `level ${same} same, ${near} near of ${PASSAGES.length}`);
});

test('known', () => {
  assert.strictEqual(L.known('学校'), 1); assert.strictEqual(L.known('没有这个词'), 0); assert.strictEqual(L.known(''), 0); assert.strictEqual(L.known('constructor'), 0);
  for (const l in HSK) for (const w of HSK[l].split(' ').slice(0, 50)) assert.strictEqual(L.known(w), +l, w);
  for (const w in PINYIN_FIXES) assert.strictEqual(len(w), PINYIN_FIXES[w].length, w);
});

test('works in Safari 16.0: no lookbehind', () => {
  assert.strictEqual(fs.readFileSync(path.join(dir, 'lesson.js'), 'utf8').includes('(?' + '<'), false);
});

test('speed: a page of 1,200 characters', () => {
  const text = PASSAGES.filter(p => p.level > 3).map(p => p.s).join('').slice(0, 1400); L.make(text);
  const times = Array.from({ length: 9 }, (_, i) => { const at = used(); L.make(text.slice(i)); return used() - at; }).sort((a, b) => a - b);
  assert.ok(han(text) >= 1200 && times[4] < 50, times[4] + ' ms');
});

// ---- Workbook pages ----
test('a page with a title, instructions, numbers and pinyin above the characters', () => {
  const r = page(['第三课 去超市', 0.35, 0.04], ['Lesson 3 Going to the supermarket', 0.3, 0.08], ['一、看拼音写词语', 0.1, 0.13], ['wǒ men qù chāo shì', 0.12, 0.17], ['1. 我们去超市买东西。', 0.1, 0.2],
    ['tā xǐ huan chī píng guǒ', 0.12, 0.25], ['（2） 他喜欢吃苹果。', 0.1, 0.28], ['③ 苹果多少钱一斤？', 0.1, 0.33], ['12', 0.5, 0.95], ['第 12 页', 0.5, 0.97]);
  assert.strictEqual(r.title, '第三课 去超市');
  assert.strictEqual(r.text, '我们去超市买东西。\n他喜欢吃苹果。\n苹果多少钱一斤？');
});

test('a word list keeps one word on a line', () => {
  const r = page(['生词 New words'], ['学校 xuéxiào n. school'], ['1. 老师 lǎoshī (n.) teacher'], ['3 漂亮 piàoliang adj. pretty'], ['4 去 qù （动） to go']);
  assert.strictEqual(r.text, '学校\n老师\n漂亮\n去');
});

test('a dialogue', () => {
  const r = page(['A：你好！你叫什么名字？'], ['B: 我叫大卫。你呢？'], ['A：我叫小红。很高兴认识你！'], ['小明：我们走吧。']);
  assert.strictEqual(r.text, 'A：你好！你叫什么名字？\nB：我叫大卫。你呢？\nA：我叫小红。很高兴认识你！\n小明：我们走吧。');
});

test('blanks are shown to the student and never reach the exercises', () => {
  const r = page(['二、选词填空'], ['1. 他___喜欢喝茶，也喜欢喝咖啡。'], ['2. 我们（  ）去北京了。']);
  assert.strictEqual(r.blanks, 2);
  assert.strictEqual(r.text, '他＿＿喜欢喝茶，也喜欢喝咖啡。\n我们＿＿去北京了。');
  assert.strictEqual(make(r.text)[0].s, '他喜欢喝茶，也喜欢喝咖啡。\n我们去北京了。');
});

test('sentences over two or three printed lines are joined', () => {
  const r = page(['今天是星期六，天气非常好，我和我的好', 0.1, 0.1, 0.6], ['朋友一起去公园玩儿。公园里有很多人，有', 0.1, 0.14, 0.6], ['的在跑步，有的在唱歌。', 0.1, 0.18, 0.33], ['第二天我们又去了。', 0.16, 0.22, 0.27]);
  assert.strictEqual(r.text, '今天是星期六，天气非常好，我和我的好朋友一起去公园玩儿。公园里有很多人，有的在跑步，有的在唱歌。\n第二天我们又去了。');
});

test('real sentences that look like instructions stay', () => {
  for (const s of ['我每天听录音。', '看图书馆里有很多书。', '写汉字很难，但是很有意思。', '他选择了这个工作。', '老师让我们回答问题。', '请你完成这个工作吧。', '请坐，请喝茶。', '我看一看这本书。', '第二课我们没学过。', '她在银行工作。', '一、二、三，走！', '读书很有意思。'])
    assert.ok(page([s]).text.includes(s.replace(/^一、/, '')), s + ' -> ' + page([s]).text);
});

test('instructions go', () => {
  for (const s of ['一、看拼音写词语', '二、选词填空。', '（三）用下列词语造句', '4. 连词成句', '根据课文内容回答问题。', '读一读，写一写', '五、判断对错，对的打√，错的打×。', '完成下面的对话', '课文', '生词', '语法练习', '第 12 页', '- 35 -'])
    assert.strictEqual(page([s], ['我们学习汉语。']).text, '我们学习汉语。', s);
});

test('rubbish with a low score goes, good lines stay', () => {
  const r = L.fromLines([{ text: '口丨', score: 0.4, box: [0, 0, 0.1, 0.02] }, { text: '我们学习汉语。', score: 0.97, box: [0.1, 0.1, 0.3, 0.02] }, { text: '乱七八糟的字', score: 0.2, box: [0.1, 0.2, 0.3, 0.02] }]);
  assert.strictEqual(r.text, '我们学习汉语。');
  assert.strictEqual(L.fromLines([{ text: '我们学习汉语。' }]).text, '我们学习汉语。', 'without score and box');
});

// Lines that the site's own reader gave for test photos: [text, x, y, w, h]
const photo = (...rows) => L.fromLines(rows.map(([text, ...box]) => ({ text, score: 0.97, box })));

test('photo: tilted page, two paragraphs', () => {
  const r = photo(['第七課 去郵局', 0.117, 0.116, 0.247, 0.042], ['昨天下午，我去郵局寄一個包裹給在臺灣的奶奶。郵局裡', 0.174, 0.149, 0.618, 0.053], ['人很多，我等了二十分鐘。工作人員問我裡面是什麼東西，我', 0.129, 0.187, 0.664, 0.053],
    ['說是茶葉和一條圍巾。她幫我量了重量，告訴我大概一個星期', 0.129, 0.224, 0.666, 0.054], ['會到。', 0.123, 0.285, 0.079, 0.032], ['寄完包裹以後，我又買了幾張郵票。回家的路上，我給奶', 0.184, 0.298, 0.615, 0.053],
    ['奶打了電話。奶奶聽了非常高興，她說那邊最近天氣很冷，圍', 0.136, 0.335, 0.666, 0.055], ['巾來得正是時候。', 0.133, 0.396, 0.196, 0.03], ['一、回答問題', 0.135, 0.444, 0.158, 0.03], ['1. 他為什麼去郵局？', 0.138, 0.477, 0.216, 0.031]);
  assert.strictEqual(r.title, '第七課 去郵局');
  assert.deepStrictEqual(r.text.split('\n'), ['昨天下午，我去郵局寄一個包裹給在臺灣的奶奶。郵局裡人很多，我等了二十分鐘。工作人員問我裡面是什麼東西，我說是茶葉和一條圍巾。她幫我量了重量，告訴我大概一個星期會到。',
    '寄完包裹以後，我又買了幾張郵票。回家的路上，我給奶奶打了電話。奶奶聽了非常高興，她說那邊最近天氣很冷，圍巾來得正是時候。', '他為什麼去郵局？']);
});

test('photo: narrow column, words with wide spaces', () => {
  const r = photo(['周末快到了，马丽想约朋友们一起去公', 0.182, 0.196, 0.313, 0.0196], ['园。她先给小张打电话，小张说他星期六上', 0.145, 0.219, 0.35, 0.0198], ['午要去看牙医，下午才有时间。', 0.143, 0.243, 0.25, 0.0196], ['1.先……又……', 0.558, 0.199, 0.131, 0.0186],
    ['例：她先去银行，又去超市。', 0.559, 0.222, 0.228, 0.0196], ['2.才', 0.555, 0.246, 0.047, 0.0197], ['例：他十二点才睡觉。', 0.559, 0.271, 0.172, 0.017], ['约见面准备负责决定', 0.559, 0.557, 0.246, 0.0206]);
  assert.deepStrictEqual(r.text.split('\n'), ['周末快到了，马丽想约朋友们一起去公园。她先给小张打电话，小张说他星期六上午要去看牙医，下午才有时间。', '先……又……', '她先去银行，又去超市。', '才', '他十二点才睡觉。', '约、见面、准备、负责、决定']);
});

test('photo: choices, headings in front of a sentence, half brackets, room for answers', () => {
  const r = page(['热身 看图说一说，你怎么去学校？'], ['1. 他们打算怎么去机场？ A坐出租车 B 坐地铁'], ['我们明天去。'], ['盒 旧 黄讲婚糖珍 贵'], ['这件衣服太贵了，所以她没买。 ）'], ['大（） 多（ 早（'], ['D.听力Listening:男的买了什么？花了多少钱？'], ['第1页/共 6页']);
  assert.deepStrictEqual(r.text.split('\n'), ['你怎么去学校？', '他们打算怎么去机场？', '坐出租车、坐地铁', '我们明天去。', '盒、旧、黄、讲、婚、糖、珍、贵', '这件衣服太贵了，所以她没买。', '大、多、早', '男的买了什么？花了多少钱？']);
});

test('photo: blank before the end mark, speech after a comma, rows to trace, word tables', () => {
  assert.strictEqual(page(['A：好的，你叫什么 ?'], ['B：她什么时候 ？']).text, 'A：好的，你叫什么＿＿？\nB：她什么时候＿＿？');
  assert.strictEqual(page(['1. 为了保护环境，我们应该'], ['2. 如果每个人都节约用水，'], ['3. 我们都去。'], ['4. 天气']).text, '为了保护环境，我们应该＿＿\n如果每个人都节约用水，＿＿\n我们都去。\n天气');
  assert.match(page(['的时候，大家已经开始上课了。老师听了他的话，'], ['笑着说：“下次早一点儿出门吧。”']).text, /他的话，笑着说：“下次/);
  assert.strictEqual(page(['学生 学校 大学'], ['学学学'], ['学校 校长 高校'], ['校校校']).text, '学生、学校、大学\n学校、校长、高校');
  assert.strictEqual(page(['哈哈哈！']).text, '哈哈哈！');
  assert.strictEqual(page(['社会调查 生产实习'], ['社区服务 公益劳动'], ['勤工俭学 军事训练']).text, '社会调查、生产实习\n社区服务、公益劳动\n勤工俭学、军事训练');
  assert.strictEqual(page(['你种过花吗？请写一写你的经历，不少于一百五十个字。'], ['你迟到过吗？请和同学说一说。']).text, '你种过花吗？\n你迟到过吗？');
});
test('strange input does not take long', () => {
  const N = 20000, at = used();
  for (const t of ['好' + ' '.repeat(N) + '好', '（'.repeat(N) + '好', '好_'.repeat(N / 2), '-'.repeat(N) + '好', 'A好B好C好D好'.repeat(N / 8), '1.'.repeat(N / 2) + '好', '一'.repeat(N)]) { L.clean(t); L.make(t); L.fromLines([{ text: t, score: 1, box: [0, 0, 1, 0.02] }]); }
  assert.ok(used() - at < 6000, used() - at + ' ms');
  for (const box of [null, [], [NaN, NaN, NaN, NaN], [0, 0, 0, 0], [-1, -1, -1, -1]]) assert.match(L.fromLines([{ text: '我们学习汉语。', box }, { text: '他们也学习。', box }]).text, /我们学习汉语。[^]*他们也学习。/);
});
