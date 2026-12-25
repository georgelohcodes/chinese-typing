// Draws the icons with Chromium. Usage: node icons/draw.js [woff2 font for the character]
// The pictures here use LXGW WenKai TC (open font licence), npm package @fontsource/lxgw-wenkai-tc, file lxgw-wenkai-tc-122-400-normal.woff2.
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
const font = process.argv[2] ? `@font-face{font-family:F;src:url(data:font/woff2;base64,${fs.readFileSync(process.argv[2]).toString('base64')})}` : '';
// file, size, width of the white square (share of the picture), round corners. A maskable icon may be cut to a circle of 80%: the square must fit in it.
const icons = [['icon-512', 512, .72, 1], ['icon-192', 192, .72, 1], ['maskable-512', 512, .56, 0], ['apple-touch-icon', 180, .72, 0], ['favicon', 48, .8, 1]];
const html = (size, part, round) => `<style>${font}*{margin:0}main{--a:${size * part}px;width:${size}px;height:${size}px;display:grid;place-items:center;background:#2141a8;border-radius:${round ? size * .2 : 0}px}
div{position:relative;width:var(--a);height:var(--a);background:#fff;border-radius:calc(var(--a)*.05);display:grid;place-items:center}
i{position:absolute;background:#e79a93}i:nth-of-type(1){left:5%;right:5%;top:calc(50% - var(--w)/2);height:var(--w)}i:nth-of-type(2){top:5%;bottom:5%;left:calc(50% - var(--w)/2);width:var(--w)}div{--w:max(1px,calc(var(--a)*.014))}
b{position:relative;color:#171a24;font:400 calc(var(--a)*.86)/1 F,"WenQuanYi Zen Hei";${font ? '-webkit-text-stroke:calc(var(--a)*.022) #171a24' : ''}}</style><main><div><i></i><i></i><b>字</b></div></main>`;
(async () => {
  const b = await chromium.launch();
  for (const [name, size, part, round] of icons) {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    await p.setContent('<!DOCTYPE html>' + html(size, part, round)); await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(__dirname, name + '.png'), omitBackground: true }); await p.close();
  }
  await b.close();
})();
