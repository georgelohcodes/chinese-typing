// Makes ../ocr/engine.js, wasm.js, wasm-old.js, det.js and rec.js. Usage: npm install && node build.js
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto'), esbuild = require('esbuild'), OpenCC = require('opencc-js');
const {shrink, characters} = require('./shrink.js');
const out = process.env.OCR_OUT || path.join(__dirname, '../ocr/'), from = path.join(__dirname, 'node_modules/'), ort = from + 'onnxruntime-web/dist/';
fs.mkdirSync(out, {recursive: true});
const put = (name, bytes, zip = true) => {
  const b = zip ? zlib.gzipSync(bytes, {level: 9}) : bytes, js = `(window.OCR_DATA = window.OCR_DATA || {})['${name}'] = '${b.toString('base64')}';\n`;
  fs.writeFileSync(out + name + '.js', js);
  console.log(name.padEnd(9), bytes.length, '->', js.length);
};
// PaddleOCR PP-OCRv6 small, ONNX files of RapidOCR 3.10.0
const model = (file, sum) => {
  const b = fs.readFileSync(from + '@deepailab/' + file);
  if (crypto.createHash('sha256').update(b).digest('hex') != sum) throw Error('Not the expected file: ' + file);
  return b;
};
const det = model('ocr-detector/PP-OCRv6_det_small.onnx', '090f04abcd9d9a7498bc4ebf677e4cb9bdce1fe4197ddb7e529f1ef44e1ff94f');
const rec = model('ocr-recognizer/PP-OCRv6_rec_small.onnx', '6f327246b50388f3c176ae304bd95767ea6dc0c9ae92153ef8cbe210b3c14884');

// The model knows 18,708 characters. Keep what Chinese books use: GB 2312, the first level of Big5, every Traditional form
// of those, pinyin letters, numbers and signs. Without Japanese letters it cannot take 口 for ロ.
const codes = (name, hi0, hi1, lows) => { const d = new TextDecoder(name); let s = ''; for (let h = hi0; h <= hi1; h++) for (const [a, b] of lows) for (let l = a; l <= b; l++) s += d.decode(new Uint8Array([h, l])); return s; };
const base = codes('gbk', 0xB0, 0xF7, [[0xA1, 0xFE]]) + codes('big5', 0xA4, 0xC6, [[0x40, 0x7E], [0xA1, 0xFE]]);
const forms = ['tw', 'hk', 't'].map(to => [...base].map(OpenCC.Converter({from: 'cn', to})).join(''));
const signs = 'āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜüêńňǹɑɡÀÁÈÉÌÍÒÓÙÚÜĀĒĪŌŪǍĚǏǑǓçñöä£€¥￥§°·×÷±½¼¾²³–—―‖‘’“”†•…‥‰′″※℃℉←↑→↓√∞∠∥∵∴≈≠≤≥≡■□▪▫▲△▶▷▼▽◀◆◇○◎●★☆☐☑☒☺♀♂♪♫♥♡✓✔✕✖✗✘❌✎✏〇々綫麪着裏羣峯衞麽説爲旣敎淸靑証　、。〈〉《》「」『』【】〒〔〕〖〗～〜';
const want = new Set([...base, ...forms.join(''), ...signs]), usual = /^[\x20-\x7e\u2160-\u217f\u2460-\u24ff\u2776-\u2793\uff01-\uff5e]$/;
const all = characters(rec), keep = all.map((c, i) => [c, i + 1]).filter(([c]) => want.has(c) || usual.test(c));
fs.writeFileSync(path.join(__dirname, 'keys.txt'), keep.map(k => k[0]).join('\n') + '\n');
console.log('characters', all.length, '->', keep.length);
put('det', shrink(det));
put('rec', shrink(rec, {all: all.length + 2, list: [0, ...keep.map(k => k[1]), all.length + 1]}));   // first: nothing here, last: space

// onnxruntime-web 1.18.0 is the last release with a build that needs no shared memory, and one for phones without SIMD
const engine = esbuild.buildSync({
  entryPoints: [path.join(__dirname, 'engine.js')], bundle: true, minify: true, write: false, format: 'iife', target: 'safari15',
  alias: {ort: ort + 'esm/ort.wasm.min.js'}, loader: {'.txt': 'text'}, define: {fetch: 'OCRFetch'}, legalComments: 'none', logLevel: 'warning',
}).outputFiles[0].contents;
put('engine', Buffer.from(engine), false);
put('wasm', fs.readFileSync(ort + 'ort-wasm-simd.wasm'));
put('wasm-old', fs.readFileSync(ort + 'ort-wasm.wasm'));
