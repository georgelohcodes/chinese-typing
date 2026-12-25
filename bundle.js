// Makes what you give to others. Usage: npm run bundle
//   dist/site                      a folder for any web host
//   dist/chinese-typing-site.zip   the same folder in one file
//   dist/chinese-typing.html       everything in one page, opens with a double-click
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib'), crypto = require('crypto');
process.chdir(__dirname);
const names = (dir, type) => fs.readdirSync(dir).filter(f => type.test(f)).map(f => dir + '/' + f);
const stop = why => { throw Error(why + '. Nothing was changed in dist.'); };

// Everything the site needs: what the page names, what the style sheets and the manifest name, the photo reader, the licences
const index = fs.readFileSync('index.html', 'utf8'), URLS = /url\(["']?(?!data:|#)([^"')]+)["']?\)/g;
const named = [...index.matchAll(/\b(?:src|href)="(?!data:|#|https?:|mailto:)([^"]+)"/g)].map(m => m[1]);
const reader = names('ocr', /\.js$/).filter(f => f != 'ocr/ocr.js');            // the big files, only for photos
const licences = ['CREDITS.md', ...names('ocr', /^LICENSE/), ...names('vendor', /LICENSE/)];
const all = [...new Set(['index.html', 'sw.js', ...named, ...reader, ...licences,
  ...named.filter(f => f.endsWith('.css')).flatMap(f => [...fs.readFileSync(f, 'utf8').matchAll(URLS)].map(m => m[1])),
  ...named.filter(f => f.endsWith('.webmanifest')).flatMap(f => JSON.parse(fs.readFileSync(f, 'utf8')).icons.map(i => i.src))])].sort();
const site = new Map(all.map(f => [f, fs.readFileSync(f)])), text = f => site.get(f).toString();

// The offline copy is replaced when any file changes, the big files only when they change themselves
const hash = list => { const h = crypto.createHash('sha256'); for (const f of list) h.update(f).update(site.get(f)); return h.digest('hex').slice(0, 12); };
const sw = text('sw.js').split('\n');
if (!/^const VERSION = /.test(sw[0]) || !/^const READER = /.test(sw[1])) stop('sw.js: lines 1 and 2 must hold VERSION and READER');
sw[0] = `const VERSION = '${hash(all)}';`; sw[1] = `const READER = '${hash(reader)}';`;
site.set('sw.js', Buffer.from(sw.join('\n')));

// The single page. One pass over index.html, so text in the code that looks like a tag is never taken for one.
const TAG = /<link rel="([^"]+)" href="([^"]+)"[^>]*>|<script(?: type="later")? src="([^"]+)"><\/script>|<\/body>/g;
const types = { woff2: 'font/woff2', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml' };
const inline = f => `data:${types[f.split('.').pop()] || stop('Which type is ' + f + '?')};base64,${site.get(f).toString('base64')}`;
const plainText = (attr, s) => /<\/script|<!--/i.test(s) ? stop('Cannot be put in a page: ' + attr) : `<script type="text/plain" ${attr}>${s}</script>\n`;
const big = () => reader.map(f => {
  const w = {}; w.window = w; vm.runInNewContext(text(f), w);
  return Object.entries(w.OCR_DATA).map(([name, b64]) => plainText(`data-ocr="${name}"`, b64)).join('');
}).join('');
const page = index.replace(TAG, (tag, rel, href, src) => {
  if (src) return `<script>\n${text(src).replace(/<(?=\/script|!--)/gi, '\\x3C')}</script>`;
  if (rel == 'stylesheet') return `<style>\n${text(href).replace(URLS, (m, f) => `url(${inline(f)})`).replace(/<(?=\/style)/gi, '\\3C ')}</style>`;
  if (rel) return rel == 'icon' ? `<link rel="icon" href="${inline(href)}">` : '';   // one file cannot be installed: no manifest
  return plainText('id="licences"', licences.map(text).join('\n\n')) + big() + tag;   // last, so that the first passage does not wait for it
});
const left = index.replace(TAG, '').match(/<(?:script|link|img)\b[^>]*\b(?:src|href)="(?!data:|#)[^"]*"|<a\b[^>]*\bhref="(?!data:|#|https?:|mailto:)[^"]*"/g);
if (left) stop('The single page would still need ' + left);

// A zip file: each file packed, then the list of all
function zip(files) {
  const d = new Date(), parts = [], list = []; let at = 0;
  for (const [name, body] of files) {
    const g = zlib.gzipSync(body, { level: 9 }), packed = g.subarray(10, -8), n = Buffer.from(name), about = Buffer.alloc(26), where = Buffer.alloc(14);
    about.writeUInt16LE(20, 0); about.writeUInt16LE(8, 4);
    about.writeUInt16LE(d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, 6); about.writeUInt16LE(d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate(), 8);
    g.copy(about, 10, g.length - 8, g.length - 4); about.writeUInt32LE(packed.length, 14); about.writeUInt32LE(body.length, 18); about.writeUInt16LE(n.length, 22);
    where.writeUInt32LE(at, 10);
    parts.push(Buffer.from('PK\x03\x04'), about, n, packed); list.push(Buffer.from('PK\x01\x02\x14\x00'), about, where, n);
    at += 30 + n.length + packed.length;
  }
  const end = Buffer.alloc(22), l = Buffer.concat(list);
  end.write('PK\x05\x06'); end.writeUInt16LE(files.size, 8); end.writeUInt16LE(files.size, 10); end.writeUInt32LE(l.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, l, end]);
}

// All is well: replace the old release
const zipped = zip(site), put = (f, body) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); return (fs.statSync(f).size / 1e6).toFixed(1) + ' MB'; };
fs.rmSync('dist', { recursive: true, force: true, maxRetries: 3 });
for (const [f, body] of site) put('dist/site/' + f, body);
const size = list => (list.reduce((n, f) => n + site.get(f).length, 0) / 1e6).toFixed(1) + ' MB';
console.log(`dist/site: ${site.size} files, ${size(all)}. A first visit loads ${size(all.filter(f => !reader.includes(f)))}, the first photo up to ${size(reader)} more.`);
console.log('dist/chinese-typing-site.zip:', put('dist/chinese-typing-site.zip', zipped));
console.log('dist/chinese-typing.html:', put('dist/chinese-typing.html', page));
