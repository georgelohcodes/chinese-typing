// Usage: node --test test/meanings.test.js
const test=require('node:test'),eq=require('node:assert/strict'),fs=require('fs'),path=require('path');
const at=f=>path.join(__dirname,'..',f);
global.window={};require('../meanings.js');require('../passages.js');
const M=window.MEANINGS,all=Object.entries(M),HAN=/\p{Script=Han}/u;
const words=fs.readFileSync(at('data/hsk-words.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(l=>l.split(',')[0]);
const none=(what,bad)=>eq.deepEqual(bad.slice(0,10),[],`${bad.length} ${what}`);

test('every HSK word has a meaning',()=>{eq.equal(words.length,10896);none('words without a meaning',words.filter(w=>typeof M[w]!='string'||!M[w].trim()))});
test('every word in the passages has a meaning',()=>{const bad=new Set;
 for(const p of window.PASSAGES){const by={};[...p.s].forEach((c,i)=>by[p.w[i]]=(by[p.w[i]]||'')+c);for(const w of Object.values(by))if(HAN.test(w)&&!M[w])bad.add(w)}
 none('passage words without a meaning',[...bad])});
test('short: at most 45 characters and three senses',()=>none('too long',all.filter(([,m])=>m.length>45||m.split(';').length>3)));
test('safe plain text: one line, no HTML characters, no Chinese',()=>none('with a forbidden character',all.filter(([,m])=>/[<>&"'`\\\p{C}]|\p{Script=Han}/u.test(m)||m!=m.trim()||/  |;$|^;|;;|^\(/.test(m))));
test('no dictionary jargon',()=>none('with jargon',all.filter(([w,m])=>/\bsurname\b|variant|\bCL\b|classifier|bound form|abbr\b|see also|also written|also pr\.|\bsb\b|\bsth\b|\(idiom\)|\(coll\.|\(Tw\)|\(dialect\)|\blit\.|\bfig\.|[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/.test(m.replace('résumé','')))));
test('American spelling',()=>none('with British spelling',all.filter(([,m])=>/\b(mum|storey|petrol|lorry|pavement|towards|fulfil|skilful|grey|tyres?|cheque|programme|jewellery|licence|defence|practise|centre|metre|litre|theatre|fibre|\w*(colou|favou|honou|labou|neighbou|behaviou|flavou|humou|rumou|harbou|vapou)r\w*|\w+isation|(organ|real|recogn|apolog|critic|emphas|memor|summar|special)is(e|ed|ing)|analyse[ds]?|travell(ed|er|ing)|cancell(ed|ing)|modell(ed|ing))\b/i.test(m))));
test('words show the sense that the passages use',()=>{
 const want={点:/point/,口:/mouthful/,门:/languages/,把:/chairs/,着:/asleep/,上:/attend/,下:/rain/,分:/point/,到:/\bto, until/,多:/\bhow\b/,都:/even/,一:/as soon as/,出:/^out\b/,起:/\bup\b/,住:/firmly/,只:/animals, bowls/,投:/shoot/,理:/hair/,刷:/paint/,泥:/clay/,请:/to ask/,打:/light/,来:/since/,得:/able to/,倒:/actually/};
 none('without that sense',Object.entries(want).filter(([w,r])=>!r.test(M[w])).map(([w])=>w+': '+M[w]))});
test('the credit is in the file, and the file is small',()=>{const s=fs.readFileSync(at('meanings.js'),'utf8');eq.match(s.slice(0,600),/CC-CEDICT[\s\S]*CC BY-SA 4\.0/);eq.ok(s.length&&Buffer.byteLength(s)<450000,Buffer.byteLength(s)+' bytes')});
test('corrections are used',()=>{const f=JSON.parse(fs.readFileSync(at('data/meanings-fixes.json'),'utf8'));none('corrections not in meanings.js, run build-meanings.js',Object.keys(f).filter(w=>M[w]!=f[w].replaceAll("'",'’')))});
test('common words have their everyday sense first',()=>{
 const want={能:/^can\b/,会:/^can\b/,要:/^to want\b/,行:/^OK\b/,还:/^still\b/,都:/^all\b/,长:/^long\b/,了:/finished action/,过:/^to pass.*past experience/,着:/-ing\b/,把:/object before verb/,被:/^by\b/,
  的:/^’s, of/,地:/^-ly\b/,得:/how it is done/,吗:/question/,呢:/question/,吧:/suggestion/,就:/^then\b/,才:/^only\b/,打:/^to hit\b.*play/,点:/^o’clock/,学校:/^school$/,北京:/^Beijing$/,老师:/^teacher$/,
  东西:/^thing/,便宜:/^cheap/,大夫:/^doctor/,帅:/^handsome/,没有:/not have/,给:/^to give/,在:/^to be at/,是:/^to be/,干:/^to do/,只:/^only/,好:/^good/,花:/^flower/,请:/^please/,觉得:/^to think/};
 none('unexpected',Object.entries(want).filter(([w,r])=>!r.test(M[w]||'')).map(([w])=>w+': '+M[w]))});
