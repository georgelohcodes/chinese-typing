// data/meanings-source.csv + data/meanings-fixes.json -> meanings.js. Usage: node build-meanings.js
// The source is an unchanged copy of hsk-3.0-vocabulary.csv from github.com/bezlant/hsk-3-vocabulary
// (HSKStory, English from CC-CEDICT, CC BY-SA 4.0). To correct a meaning, edit the fixes file.
const fs=require('fs'),path=require('path'),at=f=>path.join(__dirname,f),read=f=>fs.readFileSync(at(f),'utf8');
const MAX=45,SENSES=3,han=/\p{Script=Han}/u;
const fixes=fs.existsSync(at('data/meanings-fixes.json'))?JSON.parse(read('data/meanings-fixes.json')):{};
const words=read('data/hsk-words.csv').trim().split(/\r?\n/).slice(1).map(l=>l.split(',')[0]);

// The columns up to the level never hold a comma, so only the last one can be quoted
const source={};
for(const l of read('data/meanings-source.csv').trim().split(/\r?\n/).slice(1)){
 const [,w,d]=l.match(/^([^,]+),[^,]*,[^,]*,[^,]*,(.*)$/);
 source[w]=(d[0]=='"'?d.slice(1,-1).replaceAll('""','"'):d);
}

// Notes for dictionary readers: the note goes, the sense stays
const note=/\((?:idiom|bound form|coll\.|fig\.|lit\. and fig\.|also fig\.|literary|formal|informal|loanword|attributive|transitive[^)]*|computing|math\.|onom\.|interj\.|honorific|PRC|TCM|adjective|classifier|suffix|prefix|noun suffix|linguistics|business|economics|abbr\.[^)]*|as in [^)]*|e\.g\.[^)]*|esp\.[^)]*|also[^)]*)\)/g;
// Senses that a learner does not need while a better one is left
const rare=/\((?:Tw|dialect|old|archaic|classical|slang|Internet slang|derog\.|Cantonese|Buddhism|Mainland|euphemism|regional)\)|^lit\. |surname|variant of|^abbr\.|^see |^also written|^also pr\.|^used in |^classifier|^CL:/;
const tidy=s=>s.replace(note,'').replace(/\bsb\b/g,'someone').replace(/\bsth\b/g,'something').replace(/\betc\b\.?/g,'etc.').replace(/\btowards\b/g,'toward').replace(/^(?:fig|lit)\. /,'')
 .replace(/\.\.\./g,'…').replace(/ & /g,' and ').replace(/'/g,'’').replace(/["<>&“”]/g,'').replace(/\s+/g,' ').replace(/ ([,;)])/g,'$1').replace(/^[\s,;:]+|[\s,;:]+$/g,'');
const bare=s=>s.replace(/ ?\([^()]*\)/g,'').replace(/\s+/g,' ').trim();

function shorten(text){
 const all=text.split(/;\s*/).filter(Boolean),good=all.filter(s=>!rare.test(s)&&!han.test(s.replace(note,'')));
 let parts=(good.length?good:all).map(tidy).map(s=>s.replace(/\([^()]*\p{Script=Han}[^()]*\)/gu,'').trim()).filter(Boolean);
 parts=parts.map(s=>s.length>30&&bare(s)?bare(s):s).filter((s,i,a)=>a.indexOf(s)==i);
 const out=[];
 for(const s of parts)if(out.length<SENSES&&[...out,s].join('; ').length<=MAX)out.push(s);
 return out.join('; ')||(parts[0]||'').split(', ').reduce((a,s)=>(a+', '+s).length<=MAX?a+', '+s:a);
}

if(require.main===module){
 const out={},none=[];
 for(const w of [...words,...Object.keys(fixes)])if(!out[w]){out[w]=(fixes[w]||shorten(source[w]||'')).replace(/'/g,'’');if(!out[w])none.push(w)}
 if(none.length)throw Error('no meaning for '+none.join(' '));
 fs.writeFileSync(at('meanings.js'),`// Made by build-meanings.js. To correct a meaning, edit data/meanings-fixes.json and run it again.
// English meanings from CC-CEDICT (www.mdbg.net/chinese/dictionary?page=cedict) and HSKStory
// (github.com/bezlant/hsk-3-vocabulary), shortened and corrected. Licence of this file: CC BY-SA 4.0,
// https://creativecommons.org/licenses/by-sa/4.0/
window.MEANINGS = ${JSON.stringify(out)};
`);
 console.log(`${Object.keys(out).length} meanings, ${Object.keys(fixes).length} written by hand, ${Math.round(fs.statSync(at('meanings.js')).size/1000)} KB`);
}
module.exports={shorten,source,words,fixes};
