const test=require('node:test'),eq=require('node:assert/strict');
const {Typer,plain,score,drill,HAN}=require('../engine.js');
global.window={};require('../passages.js');const all=window.PASSAGES;
const mk=(letters)=>new Typer([...'你好，绿茶。'],['nǐ','hǎo','','lǜ','chá',''],letters);
test('right characters advance and punctuation is skipped',()=>{const t=mk();eq.equal(t.feed('你好'),'');eq.equal(t.pos,3);t.feed('绿茶');eq.ok(t.done)});
test('typed punctuation is ignored',()=>{const t=mk();t.feed('你好，绿,茶。');eq.ok(t.done);eq.equal(t.mistakes,0)});
test('a wrong character stays, and counts once while it is deleted',()=>{const t=mk();eq.equal(t.feed('他他'),'他他');t.feed('他');eq.equal(t.mistakes,1);t.feed('');eq.equal(t.state,'ok');t.feed('她');eq.equal(t.mistakes,2)});
test('half-right phrase keeps the right half',()=>{const t=mk();eq.equal(t.feed('你号'),'号');eq.equal(t.pos,1);eq.equal(t.misses[1],1)});
test('letters left over before a character are dropped, a character is judged as always',()=>{const t=mk();t.feed('nihao');eq.equal(t.feed('nihao你'),'');eq.equal(t.pos,1);eq.equal(t.feed('x他'),'他');eq.equal(t.state,'wrong');eq.equal(t.mistakes,1)});
test('same: a character of the other script counts when the page says so',()=>{const one=s=>s.replace('學','学').replace('買','买'),go=(text,typed,o)=>{const t=new Typer([...text],[...text].map(()=>'x'),false,o);t.feed(typed);return [t.done,t.mistakes]},same=(a,b)=>one(a)===one(b);eq.deepEqual(go('學校','学校',{same}),[true,0]);eq.deepEqual(go('买学','買學',{same}),[true,0]);eq.deepEqual(go('學校','学校'),[false,1]);eq.deepEqual(go('我學你','我学你',{same,only:[false,false,true]}),[true,0])});
test('letters in character mode are not a mistake',()=>{const t=mk();t.feed('ni');eq.equal(t.state,'latin');eq.equal(t.mistakes,0)});
test('pinyin letters: any split, tone numbers, v and ü',()=>{for(const s of ['nihaolvcha','NI HAO LÜ CHA','ni3hao3 lu:4cha2',"ni'hao lv cha"]){const t=mk(true);t.feed(s);eq.ok(t.done,s);eq.equal(t.mistakes,0,s)}});
test('pinyin letters: a wrong key is a mistake',()=>{const t=mk(true);t.feed('n');eq.equal(t.state,'ok');t.feed('na');eq.equal(t.state,'wrong')});
test('score',()=>{eq.deepEqual(score(60,0,60000),{cpm:60,accuracy:100});eq.deepEqual(score(90,10,120000),{cpm:45,accuracy:90});eq.equal(score(5,0,0).cpm,0)});
test('drill repeats each missed word three times',()=>{const d=drill([...'我爸爸好'],['a','b','c','d'],[0,1,1,2],[1,2]);eq.equal(d.chars.join(''),'爸爸，爸爸，爸爸。')});
test('70 passages, 10 a level, all data lines up',()=>{eq.equal(all.length,70);for(let l=1;l<8;l++)eq.equal(all.filter(p=>p.level==l).length,10);
 for(const p of all){const s=[...p.s],t=[...p.t];for(const a of [t,p.p,p.w])eq.equal(a.length,s.length,p.id);s.forEach((c,i)=>{eq.equal(!!p.p[i],HAN.test(c),p.id+c);eq.equal(HAN.test(t[i]),HAN.test(c));if(p.p[i])eq.match(plain(p.p[i]),/^[a-zv]+$/)});eq.ok(p.en&&p.titleEn&&p.titleT)}});
test('every passage can be finished key by key in all ways',()=>{for(const p of all){
 for(const s of [p.s,p.t]){const t=new Typer([...s],p.p);for(const c of s)eq.equal(t.feed(c),'');eq.ok(t.done,p.id);eq.equal(t.mistakes,0)}
 const t=new Typer([...p.s],p.p,true);let b='';for(const k of p.p.map(plain).join(''))b=t.feed(b+k);eq.ok(t.done,p.id);eq.equal(t.mistakes,0,p.id)}});

// ---- Gap exercises, other readings, missed words ----
const vm=require('node:vm'),{gaps,results,updateBook,review}=require('../engine.js');
// '我[每天]早上' -> the characters, and true for those in brackets
const holes=s=>{const chars=[],only=[];let on=false;for(const c of s)if(c==='['||c===']')on=c==='[';else{chars.push(c);only.push(on)}return {chars,only}};
const gap=(s,p='',letters=false)=>{const {chars,only}=holes(s);return new Typer(chars,p?p.split(' '):chars.map(()=>''),letters,{only})};
const DAY='我[每天]早上[六点]起床。',DAY_P='wǒ měi tiān zǎo shang liù diǎn qǐ chuáng ';
const keys=(t,s)=>{let b='';for(const k of s)b=t.feed(b+k);return b};
const freeze=o=>{if(o&&typeof o==='object'){Object.values(o).forEach(freeze);Object.freeze(o)}return o};
const random=seed=>()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296};

test('gaps: only hidden characters are typed and counted',()=>{
 const t=gap(DAY);eq.equal(t.total,4);eq.equal(t.pos,1);t.feed('每');eq.equal(t.pos,2);t.feed('天');eq.equal(t.pos,5);t.feed('六点');eq.ok(t.done);eq.equal(t.mistakes,0);
 eq.equal(new Typer([...'好，A'],['hǎo','',''],false,{only:[true,true,true]}).total,1);
 eq.ok(gap('我们').done);eq.equal(new Typer([...'我们'],['wǒ','men'],false,{only:null}).total,2)});
test('gaps: shown text may be typed too',()=>{
 for(const parts of [['每天','六点'],['每天早上六点起床'],['我每天早上六点起床。'],['每天','上六点'],['我','每天早','六点'],['每天，早','上','六','点起床'],['每天','早上','早上六点'],[...'我每天早上六点']]){
  const t=gap(DAY);for(const x of parts){eq.equal(t.feed(x),'',parts.join('|'));eq.equal(t.state,'ok')}eq.ok(t.done,parts.join('|'));eq.equal(t.mistakes,0)}});
test('gaps: the expected character wins over a shown one, and the whole text still fits',()=>{
 const t=gap('天天[天]空[气]');t.feed('天');eq.equal(t.pos,4);for(const c of '天天空')eq.equal(t.feed(c),'');eq.equal(t.pos,4);t.feed('气');eq.ok(t.done);eq.equal(t.mistakes,0);
 const u=gap('天天[天]空[气]');u.feed('天气');eq.ok(u.done);eq.equal(u.mistakes,0)});
test('gaps: a wrong character is one mistake until it is deleted',()=>{
 const t=gap(DAY);eq.equal(t.feed('我每夜早上'),'夜早上');for(const x of ['夜早上','夜早','夜'])t.feed(x);eq.equal(t.mistakes,1);eq.equal(t.misses[2],1);
 t.feed('');eq.equal(t.state,'ok');t.feed('天');eq.equal(t.pos,5);
 for(const c of '起我每'){t.feed(c);eq.equal(t.state,'wrong',c);t.feed('')}eq.equal(t.misses[5],3);eq.equal(t.pos,5)});
test('gaps: pinyin letters for the hidden characters only',()=>{
 const t=gap(DAY,DAY_P,true);eq.equal(keys(t,'meitian liudian'),'');eq.ok(t.done);eq.equal(t.mistakes,0);
 const u=gap(DAY,DAY_P,true);u.feed('w');eq.equal(u.state,'wrong')});
test('gaps: the page can switch to letters and go on with a saved run',()=>{
 const a=gap(DAY,DAY_P);a.feed('每');a.letters=true;eq.equal(a.feed(''),'');a.feed('tian');eq.equal(a.pos,5);a.letters=false;a.feed('上六点');eq.ok(a.done);eq.equal(a.mistakes,0);
 const b=gap(DAY);b.pos=5;b.misses={1:1};b.feed('早上六');eq.equal(b.pos,6);b.feed('点');eq.ok(b.done);eq.equal(b.mistakes,1);
 const c=gap(DAY);c.pos=3;c.feed('六');eq.equal(c.pos,6)});
test('shown letters may be typed, 〇 can be typed',()=>{
 const t=gap('A：你[好]！B：[好]吗？');for(const c of 'A：你好！B：好')eq.equal(t.feed(c),'');eq.ok(t.done);eq.equal(t.mistakes,0);
 const u=new Typer([...'二〇'],['èr','líng']);u.feed('二〇');eq.ok(u.done);eq.equal(u.mistakes,0)});
test('other readings are accepted, also when one begins like another',()=>{
 const run=(z,p,alt,typed)=>{for(const go of [keys,(t,s)=>t.feed(s)]){const t=new Typer([...z],p.split(' '),true,{alt});go(t,typed);eq.ok(t.done,typed);eq.equal(t.mistakes,0,typed)}};
 for(const s of ['wodeyige','wodeiyige','wo dei yi ge','WO3 DEI3 yi2 ge4',"wo'dei'yige"])run('我得一个','wǒ de yí gè',[null,['dei','de'],[]],s);
 for(const s of ['nanning','naning','nan ning'])run('南宁','nán níng',[['na','nan']],s);
 for(const s of ['lv','shuai','LÜ','lǜ'])run('率','shuài',[['lv']],s);
 const t=new Typer(['得'],['dé'],true,{alt:[['dei','de']]});t.feed('du');eq.equal(t.state,'wrong');eq.equal(t.mistakes,1)});

// Everything gaps() promises about one text
function checkGaps(chars,words,can,round){
 const only=gaps(chars,words,can,round),list=[...new Set(words.filter((w,i)=>HAN.test(chars[i])))].map(w=>words.flatMap((v,i)=>v===w&&HAN.test(chars[i])?[i]:[]));
 eq.equal(only.length,chars.length);only.forEach((o,i)=>eq.ok(!o||HAN.test(chars[i])&&can[i]));
 const hid=list.map(ix=>{eq.ok(ix.every(i=>only[i]===only[ix[0]]),'whole words');return only[ix[0]]}),free=list.filter(ix=>ix.every(i=>can[i])).length,n=hid.filter(Boolean).length;
 hid.forEach((h,k)=>eq.ok(!(h&&hid[k+1]),'a shown word between two gaps'));
 eq.ok(n<=Math.max(1,Math.round(list.length/3)));if(free)eq.ok(n>0,'at least one gap');
 eq.deepEqual(gaps([...chars],[...words],[...can],round),only,'same again');
 if(free>1)eq.notDeepEqual(gaps(chars,words,can,round+1),only,'next round is different');
 return {n,all:list.length,only,list}}
test('gaps(): whole words, a third of them, apart, the same each time, others next round',()=>{
 for(const p of all)for(let r=0;r<4;r++){const c=[...p.s],g=checkGaps(freeze(c),freeze(p.w),c.map(()=>true),r);eq.equal(g.n,Math.round(g.all/3),p.id)}
 const rnd=random(5);for(let k=0;k<600;k++){const c=[],w=[],can=[];for(let n=0;n<1+rnd()*14;n++){const free=rnd()<.7,len=rnd()<.15?0:1+Math.floor(rnd()*3);for(let j=0;j<(len||1);j++){c.push(len?'天地人你我他'[Math.floor(rnd()*6)]:'，');w.push(n);can.push(free&&rnd()<.95)}}checkGaps(c,w,can,Math.floor(rnd()*6))}});
test('gaps(): longer words first, only where allowed, any round number',()=>{
 const c=[...'我每天去学校和他在一起'],w=[0,1,1,2,3,3,4,5,6,7,7],yes=c.map(()=>true);
 eq.equal(c.filter((x,i)=>gaps(c,w,yes)[i]).join(''),'每天学校一起');
 eq.equal(c.filter((x,i)=>gaps(c,w,c.map((x,i)=>i===3||i===4))[i]).join(''),'去');      // half of 学校 is not enough
 eq.ok(!gaps(c,w,c.map(()=>false)).includes(true));eq.deepEqual(gaps([],[],[]),[]);
 for(const r of [-1,2.5,NaN,Infinity,1e15,499,undefined])eq.ok(gaps(c,w,yes,r).includes(true),String(r))});

test('results: one entry per word typed',()=>{
 const text={chars:[...'我爱学校，学校爱我们。'],pinyin:['wǒ','ài','xué','xiào','','xué','xiào','ài','wǒ','men',''],words:[0,1,2,2,3,4,4,5,6,6,7]};
 const t=new Typer(text.chars,text.pinyin);eq.deepEqual(results(t,text),[]);
 t.feed('我爱学');eq.deepEqual(results(t,text).map(r=>r.z+r.ok),['我true','爱true','学校true']);
 t.feed('校学笑');t.feed('');t.feed('校爱');t.hint();t.feed('我们');eq.ok(t.done);
 eq.deepEqual(results(t,text),[{z:'我',p:['wǒ'],ok:true},{z:'爱',p:['ài'],ok:true},{z:'学校',p:['xué','xiào'],ok:false},{z:'我们',p:['wǒ','men'],ok:false}]);
 const only=text.chars.map((c,i)=>i===3||i===7),g=new Typer(text.chars,text.pinyin,false,{only});g.feed('我爱学校学校爱我们');eq.ok(g.done);
 eq.deepEqual(results(g,text),[{z:'学校',p:['xué','xiào'],ok:true},{z:'爱',p:['ài'],ok:true}]);
 const h=new Typer(text.chars,text.pinyin,false,{only});h.feed('笑');eq.deepEqual(results(h,text),[{z:'学校',p:['xué','xiào'],ok:false}])});
const miss=(z,ok=false)=>({z,p:[...z].map(()=>'x'),ok}),right=z=>miss(z,true),entry=(z,left,n,at)=>({[z]:{p:[...z].map(()=>'x'),left,n,at}});
test('updateBook: a missed word stays until it was right twice',()=>{
 let b=updateBook(null,freeze([miss('学校'),right('朋友')]),5);eq.deepEqual(b,entry('学校',2,1,5));
 b=updateBook(freeze(b),[right('学校')],6);eq.deepEqual(b,entry('学校',1,1,5));eq.deepEqual(updateBook(freeze(b),[right('学校')],7),{});
 b=updateBook(freeze(b),[miss('学校')],8);eq.deepEqual(b,entry('学校',2,2,8))});
test('updateBook: 300 words, the oldest go first',()=>{
 let b={};for(let i=0;i<310;i++)b=updateBook(freeze(b),[miss('学'+String.fromCodePoint(0x4e00+i))],1000+(i*7)%310);
 const at=Object.values(b).map(e=>e.at);eq.equal(at.length,300);eq.equal(Math.min(...at),1010);
 b=updateBook(b,[miss('新词')],5000);eq.equal(Object.keys(b).length,300);eq.ok(b['新词']);eq.equal(Math.min(...Object.values(b).map(e=>e.at)),1011)});
test('updateBook and review survive damaged data',()=>{
 for(const bad of [null,undefined,[],[1,null],'学校',5,true,{学校:null},{学校:5},{学校:[]},{学校:{}},{学校:{p:'xx'}},{学校:{p:['x']}},{学校:{p:['x',null]}},{学校:{p:['x','']}},{学校:{p:['x','x','x']}},{abc:{p:['a','b','c']}},{'':{p:[]}},JSON.parse('{"__proto__":{"p":["x"]}}')]){
  eq.deepEqual(updateBook(freeze(bad),[],1),{},JSON.stringify(bad));eq.deepEqual(review(freeze(bad)),{chars:[],pinyin:[],words:[]});eq.deepEqual(updateBook(bad,[miss('学校')],3),entry('学校',2,1,3))}
 for(const [left,n,at] of [[undefined,undefined,undefined],['a',null,{}],[-3,-5,NaN],[[],'7','x'],[99,0,Infinity]])eq.deepEqual(updateBook(freeze({学校:{p:['x','x'],left,n,at},朋友:7}),[],1),entry('学校',2,1,0));
 for(const r of [null,undefined,5,{},[null],[5],[{}],[{z:5,p:[]}],[{z:'学校'}],[{z:'学校',p:['x']}]])eq.deepEqual(updateBook(entry('学校',1,4,9),r,1),entry('学校',1,4,9))});
test('review: most missed first, each twice, never twice in a row',()=>{
 const b=freeze({...entry('学校',2,1,5),...entry('朋友',1,3,1),...entry('水',2,1,9),...entry('电影院',2,2,2)}),d=review(b);
 eq.equal(d.chars.join(''),'朋友，电影院，水，学校，朋友，电影院，水，学校。');eq.equal(d.pinyin.length,d.chars.length);d.chars.forEach((c,i)=>eq.equal(!!d.pinyin[i],HAN.test(c)));
 eq.equal(new Set(d.words).size,16);eq.deepEqual(review(b),d);eq.equal(review(b,2).chars.join(''),'朋友，电影院，朋友，电影院。');eq.equal(review(entry('水',2,1,1)).chars.join(''),'水，水。');
 const many=Object.assign({},...[...'一二三四五六七八九十百千万亿'].map((z,i)=>entry(z,2,1,i)));eq.equal(new Set(review(many).chars.filter(c=>HAN.test(c))).size,12);
 const t=new Typer(d.chars,d.pinyin);t.feed(d.chars.join(''));eq.ok(t.done);eq.deepEqual(results(t,d).map(r=>r.z+r.ok),['朋友true','电影院true','水true','学校true'])});
test('a drill of a drill keeps its words apart',()=>{
 const a=drill([...'我爸爸好'],['a','b','c','d'],[0,1,1,2],[1]),d=drill(a.chars,a.pinyin,a.words,[0,3]),t=new Typer(d.chars,d.pinyin);t.feed(d.chars.join(''));
 eq.deepEqual(results(t,d),[{z:'爸爸',p:['b','c'],ok:true}])});

test('4000 random sessions typed right: finished without a mistake',()=>{
 const rnd=random(1),pick=a=>a[Math.floor(rnd()*a.length)];let shown=0,twice=0;
 for(let k=0;k<4000;k++){
  const abc=[...'天地人你我他好是不了在有'].slice(0,2+Math.floor(rnd()*11)),chars=Array.from({length:1+Math.floor(rnd()*40)},()=>rnd()<.12?pick('，。\nB7'):pick(abc));
  const share=rnd(),only=rnd()<.2?null:chars.map(()=>rnd()<share),how=pick(['gaps','all','end','some']),t=new Typer(freeze(chars),chars.map(()=>''),false,{only:freeze(only)});
  // What the student types: every gap, and of the shown text nothing, all, the part before the next gap, or anything
  const typed=[];let show=how!=='gaps';
  chars.forEach((c,i)=>{if(HAN.test(c)&&(!only||only[i])){typed.push(c);show=how==='all'||how==='end'&&rnd()<.3;return}
   if(how==='end'&&rnd()<.4)show=true;if(how==='some')show=rnd()<.5;if(show){typed.push(c);if(HAN.test(c))shown++}});
  const at=JSON.stringify({text:chars.map((c,i)=>!only||only[i]?`[${c}]`:c).join(''),typed:typed.join('')});
  for(let i=0,was=t.pos;i<typed.length;){const n=1+Math.floor(rnd()*6);eq.equal(t.feed(typed.slice(i,i+=n).join('')+(rnd()<.1?'，':'')),'',at);eq.equal(t.state,'ok',at);eq.ok(t.pos>=was&&t.pos<=chars.length,at);was=t.pos}
  eq.ok(t.done,at);eq.equal(t.mistakes,0,at);if(only&&new Set(chars).size<chars.length)twice++}
 eq.ok(shown>5000&&twice>2000,'the sessions were too easy')});
test('gap exercises from every passage, typed whole in random chunks',()=>{
 const rnd=random(2);for(const p of all)for(let r=0;r<6;r++)for(const s of [p.s,p.t]){const c=[...s],t=new Typer(c,p.p,false,{only:gaps(c,p.w,c.map(()=>true),r)});
  for(let i=0;i<c.length;){const n=1+Math.floor(rnd()*8);eq.equal(t.feed(c.slice(i,i+=n).join('')),'',p.id)}eq.ok(t.done,p.id);eq.equal(t.mistakes,0,p.id)}});
test('3000 random pinyin sessions with other readings: finished without a mistake',()=>{
 const rnd=random(3),pick=a=>a[Math.floor(rnd()*a.length)],SOUNDS=[['de','dei'],['na','nan','nai','ne','nei'],['xi','xian'],['a'],['an','ang'],['ni'],['nin'],['r'],['lv','lve'],['o'],['hu','huo','he'],['n','ng','en'],['e'],['nao']];
 for(let k=0;k<3000;k++){
  const says=Array.from({length:1+Math.floor(rnd()*12)},()=>pick(SOUNDS)),only=rnd()<.5?null:says.map(()=>rnd()<.6),main=says.map(pick);
  const t=new Typer(says.map(()=>'字'),main,true,{only,alt:says});
  let s='';says.forEach((o,i)=>{if(!only||only[i])s+=(o[0]==='r'?pick(['r','er']):pick(o))+pick(['','','',' ',"'",'3'])});
  let b='';for(let i=0;i<s.length;){const n=1+Math.floor(rnd()*5);b=t.feed(b+s.slice(i,i+=n));eq.equal(t.state,'ok',says.join('|')+' '+s)}
  eq.ok(t.done,says.join('|')+' '+s);eq.equal(t.mistakes,0)}});
test('junk never hangs, never throws, and never goes past the end',()=>{
 const rnd=random(4),pick=a=>a[Math.floor(rnd()*a.length)],BITS=['天','地','人','〇','\u{20BB7}','的的的','abc','nǐ','u:','lü','ß','İ','é','д','ﬁ','ʼ','7','，',' ','\n','\0','😀','\uD800','\uDC00','\u0301','\u200d','\u202e','ㄅ','あ','한'];
 const sessions=()=>{
  for(let k=0;k<4000;k++){
   const chars=Array.from({length:Math.floor(rnd()*20)},()=>pick(BITS.slice(0,rnd()<.5?4:BITS.length))),some=()=>rnd()<.5;
   const t=new Typer(chars,chars.map(()=>pick(['','tiān','r','dì','x'])),some(),{only:some()?null:chars.map(some),alt:some()?null:chars.map(()=>pick([null,undefined,[],['de','dei'],['']]))});
   let b='';for(let j=0;j<12;j++){
    if(rnd()<.1)t.letters=!t.letters;if(rnd()<.1)t.hint();if(rnd()<.05)t.pos=Math.floor(rnd()*(chars.length+1));
    b=t.feed(rnd()<.03?pick([null,undefined,5,{},[]]):(some()?b:'')+Array.from({length:Math.floor(rnd()*6)},()=>pick(some()?BITS:chars.length?chars:BITS)).join(''));
    eq.equal(typeof b,'string');eq.ok(Number.isInteger(t.pos)&&t.pos>=0&&t.pos<=chars.length);eq.ok(Number.isInteger(t.mistakes));if(t.done)eq.equal(b,'')}
   results(t,{chars,pinyin:chars.map(()=>'x'),words:chars.map(()=>Math.floor(rnd()*9))})}
  const long=[...'天'.repeat(1500)],t=new Typer(long,long.map(()=>'tiān'),false,{only:long.map((c,i)=>i===1499)});t.feed('天'.repeat(3000));eq.ok(t.done);
  for(const junk of ['天'.repeat(1e5),'x'.repeat(1e5),'，'.repeat(1e5),'地'.repeat(1e5)])for(const letters of [true,false]){const u=new Typer(long,long.map(()=>'tiān'),letters);u.feed(junk);eq.equal(u.done,junk[0]==='天')}
 };
 vm.runInNewContext('sessions()',{sessions},{timeout:10000})});
