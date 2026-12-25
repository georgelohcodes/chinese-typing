// passages.txt -> passages.js, and data/hsk-words.csv -> hsk.js. Usage: node build.js
const fs=require('fs'),{pinyin}=require('pinyin-pro'),OpenCC=require('opencc-js'),{plain}=require('./engine.js');
const tradPlain=OpenCC.Converter({from:'cn',to:'tw'});
// Corrections to the automatic Traditional conversion, found by proofreading
const tFix=[['臺詞','台詞'],['傢俱','家具'],['樓道里','樓道裡'],['嚐','嘗'],['是它的家人','是牠的家人'],['跟它一起玩','跟牠一起玩'],['給它準備','給牠準備'],['照顧它','照顧牠'],['它都會跑過來','牠都會跑過來'],['它真可愛','牠真可愛'],['它吃了點兒東西','牠吃了點兒東西'],['它終於起來了','牠終於起來了'],['它正在睡覺','牠正在睡覺'],['它也看','牠也看'],['它在家睡覺','牠在家睡覺'],['幹淨','乾淨'],['彆著急','別著急'],['地鐵里','地鐵裡'],['潮溼','潮濕'],['瞭解','了解'],['修表','修錶'],['修的不是表','修的不是錶'],['溼','濕'],['詆譭','詆毀'],['鬨堂','哄堂'],['揹','背'],['“','「'],['”','」']];
const toT=s=>tFix.reduce((a,[x,y])=>a.replaceAll(x,y),tradPlain(s));
const fixes=fs.existsSync('pinyin-fixes.json')?JSON.parse(fs.readFileSync('pinyin-fixes.json')):{};
const han=/\p{Script=Han}/u;
// HSK 3.0 syllabus, November 2025. To update: replace data/hsk-words.csv and run this again.
const lv={},chLv={};
const [head,...rows]=fs.readFileSync('data/hsk-words.csv','utf8').trim().split(/\r?\n/).map(l=>l.split(',')),W=head.indexOf('word'),V=head.indexOf('level');
for(const r of rows){const w=r[W]||'',l=+r[V];if(!han.test(w)||!(l>0&&l<8))throw Error('data/hsk-words.csv: no word and level from 1 to 7 in: '+r);lv[w]=Math.min(lv[w]||9,l);for(const c of w)chLv[c]=Math.min(chLv[c]||9,l)}
const names=new Set(['大卫','北京','英语','法语']);
const can=(c,v)=>v=='r'||pinyin(c,{type:'array',toneType:'none',multiple:true,v:true}).includes(plain(v));
const out=[];let n={};
for(const b of fs.readFileSync('passages.txt','utf8').replace(/\r/g,'').trim().split(/\n\n+/)){
 const [h,zh,en,more]=b.split('\n'),[l,title,titleEn]=h.slice(1).split('|').map(s=>s.trim()),L=+l;
 if(h[0]!='#'||!(L>0&&L<8)||!titleEn||!en||more||!han.test(zh)||han.test(en))throw Error('passages.txt: a passage is "# level | title | English title", a Chinese line and an English line. Not so: '+h);
 const words=zh.trim().split(/\s+/);
 const s=words.join(''),chars=[...s],p=pinyin(s,{type:'array',toneType:'symbol',toneSandhi:false});
 const t=[...toT(s)];
 if(p.length!=chars.length||t.length!=chars.length)throw Error('length mismatch '+title);
 let i=0;const w=[],over=[];
 words.forEach((x,k)=>{const cs=[...x],at=i;const fx=fixes[title+':'+k]||fixes[x]||[];
  if(fx.length&&(fx.length!=cs.length||!fx.every((v,j)=>can(cs[j],v))))throw Error(`pinyin-fixes.json: ${fx} is not ${x}, word ${k} of ${title}`);
  fx.forEach((v,j)=>p[at+j]=v);
  if(x.endsWith('儿')&&cs.length>1&&!/^(女|婴|幼|少|孤|胎|健|宠|新生|混血)儿$/.test(x))p[at+cs.length-1]='r';
  cs.forEach(()=>w.push(k));i+=cs.length;
  if(!han.test(x)){for(let j=at;j<i;j++)p[j]='';return}
  if(!names.has(x)&&(x in lv?lv[x]>L:!cs.every(c=>chLv[c]<=L))&&!over.includes(x))over.push(x)});
 const hard=over.map(x=>words.indexOf(x));
 n[L]=(n[L]||0)+1; out.push({id:L+'-'+n[L],level:L,title,titleT:toT(title),titleEn,en,s,t:t.join(''),p,w,hard});
 if(over.length)console.log(`${L}-${n[L]} ${title}: above level: ${over.join(' ')}`)}
const gone=Object.keys(fixes).filter(k=>k.includes(':')&&!out.some(o=>k.startsWith(o.title+':')&&o.w.includes(+k.split(':')[1])));
if(gone.length)throw Error('pinyin-fixes.json: no such place: '+gone);
fs.writeFileSync('passages.js','// Made by build.js from passages.txt. Edit that file, not this one.\nwindow.PASSAGES = [\n'+out.map(o=>JSON.stringify(o)).join(',\n')+'\n];\n');
console.log('\n'+out.length+' passages');
// One string per level keeps the file small
const by={};for(const w in lv)(by[lv[w]]=by[lv[w]]||[]).push(w);
// Traditional to Simplified, character by character: two strings of the same length.
// Characters of the word list stay as they are (OpenCC turns 么 into 幺). 著 has two uses, so lesson.js decides.
const s1=OpenCC.Converter({from:'t',to:'cn'}),s2=OpenCC.Converter({from:'tw',to:'cn'}),map={妳:'你',牠:'它',祂:'他'};
for(let i=0x3400;i<0xA000;i++){const c=String.fromCharCode(i),a=s1(c),b=a!=c?a:s2(c);if(!chLv[c]&&c!='著'&&b!=c&&b.length==1&&!map[c])map[c]=b}
// For students' own texts (lesson.js). Readings where the automatic pinyin differs from the syllabus of November 2025,
// mostly neutral tones. pinyin-fixes.json comes first.
const readings=`包子 bāo zi|不客气 bù kè qi|对不起 duì bu qǐ|饺子 jiǎo zi|名字 míng zi|哪个 nǎ ge|男朋友 nán péng you|女朋友 nǚ péng you|先生 xiān sheng|谢谢 xiè xie|裤子 kù zi|妻子 qī zi|舒服 shū fu|网上 wǎng shang|小时候 xiǎo shí hou|意思 yì si|有意思 yǒu yì si|右边 yòu bian|左边 zuǒ bian|爱人 ài ren|差不多 chà bu duō|大人 dà ren|裙子 qún zi|勺子 sháo zi|箱子 xiāng zi|月亮 yuè liang|窗户 chuāng hu|打招呼 dǎ zhāo hu|底下 dǐ xia|肚子 dù zi|费用 fèi yong|功夫 gōng fu|姑娘 gū niang|护士 hù shi|假日 jià rì|客气 kè qi|困难 kùn nan|来不及 lái bu jí|理发 lǐ fà|厉害 lì hai|例子 lì zi|留下 liú xia|麻烦 má fan|脾气 pí qi|葡萄 pú tao|葡萄酒 pú tao jiǔ|热闹 rè nao|商量 shāng liang|生意 shēng yi|实际上 shí jì shàng|收拾 shōu shi|受不了 shòu bu liǎo|熟悉 shú xi|小伙子 xiǎo huǒ zi|笑话 xiào hua|星星 xīng xing|月饼 yuè bing|早晨 zǎo chen|主意 zhǔ yi|玻璃 bō li|橙子 chéng zi|虫子 chóng zi|打扮 dǎ ban|打听 dǎ ting|大爷 dà ye|点心 diǎn xin|讲究 jiǎng jiu|橘子 jú zi|口袋 kǒu dai|老婆 lǎo po|粮食 liáng shi|了不起 liǎo bu qǐ|买卖 mǎi mai|玫瑰 méi gui|舍不得 shě bu de|视为 shì wéi|说不定 shuō bu dìng|太太 tài tai|运气 yùn qi|在乎 zài hu|种植 zhòng zhí|比方 bǐ fang|打交道 dǎ jiāo dao|大都 dà dū|大方 dà fang|耽误 dān wu|当天 dàng tiān|倒是 dào shì|恶心 ě xin|稿子 gǎo zi|工夫 gōng fu|规矩 guī ju|戒指 jiè zhi|金子 jīn zi|看不起 kàn bu qǐ|老实 lǎo shi|老太太 lǎo tài tai|轮子 lún zi|马虎 mǎ hu|眉毛 méi mao|名气 míng qi|脑袋 nǎo dai|脑子 nǎo zi|情形 qíng xing|人家 rén jia|率先 shuài xiān|岁数 suì shu|踏实 tā shi|外甥 wài sheng|媳妇 xí fu|下功夫 xià gōng fu|小气 xiǎo qi|薪水 xīn shui|心脏 xīn zàng|袖子 xiù zi|学问 xué wen|粘贴 zhān tiē|只得 zhǐ dé|中暑 zhòng shǔ|粽子 zòng zi|巴不得 bā bu dé|巴掌 bā zhang|把手 bǎ shou|靶子 bǎ zi|摆设 bǎi she|帮手 bāng shou|包袱 bāo fu|报酬 bào chou|本事 běn shi|比试 bǐ shi|剥夺 bō duó|不由得 bù yóu de|苍蝇 cāng ying|重组 chóng zǔ|抽屉 chōu ti|出息 chū xi|揣测 chuǎi cè|揣摩 chuǎi mó|凑合 còu he|粗心大意 cū xīn dà yì|打发 dǎ fa|大不了 dà bu liǎo|大为 dà wéi|逮捕 dài bǔ|耽搁 dān ge|当晚 dàng wǎn|倒计时 dào jì shí|倒退 dào tuì|凳子 dèng zi|提防 dī fang|嘀咕 dí gu|笛子 dí zi|垫子 diàn zi|动不动 dòng bu dòng|动静 dòng jing|豆子 dòu zi|对付 duì fu|哆嗦 duō suo|反倒 fǎn dào|分寸 fēn cun|疯子 fēng zi|福气 fú qi|斧子 fǔ zi|干事 gàn shi|告示 gào shi|格式 gé shi|哽咽 gěng yè|公道 gōng dao|供暖 gōng nuǎn|供养 gōng yǎng|固执 gù zhi|寡妇 guǎ fu|怪不得 guài bu de|怪物 guài wu|棺材 guān cai|官司 guān si|罐头 guàn tou|闺女 guī nü|过不去 guò bu qù|和气 hé qi|和尚 hé shang|核桃 hé tao|恨不得 hèn bu de|红火 hóng huo|厚道 hòu dao|忽悠 hū you|湖泊 hú pō|糊涂 hú tu|划不来 huá bu lái|豁出去 huō chu qu|火候 huǒ hou|豁达 huò dá|祸害 huò hai|机灵 jī ling|忌妒 jì du|记号 jì hao|记性 jì xing|架势 jià shi|嫁妆 jià zhuang|将就 jiāng jiu|交情 jiāo qing|脚踏实地 jiǎo tā shí dì|街坊 jiē fang|禁不住 jīn bu zhù|卷入 juǎn rù|口子 kǒu zi|窟窿 kū long|快活 kuài huo|宽敞 kuān chang|老人家 lǎo ren jia|老字号 lǎo zì hao|利索 lì suo|帘子 lián zi|两口子 liǎng kǒu zi|两下子 liǎng xià zi|量化 liàng huà|炉子 lú zi|路子 lù zi|啰唆 luō suo|麻将 má jiàng|忙活 máng huo|门路 mén lu|免不了 miǎn bu liǎo|苗条 miáo tiao|牡丹 mǔ dan|内脏 nèi zàng|能耐 néng nai|呕吐 ǒu tù|排行榜 pái háng bǎng|盘算 pán suan|屁股 pì gu|欺负 qī fu|蹊跷 qī qiao|千钧一发 qiān jūn yī fà|切换 qiē huàn|勤快 qín kuai|请帖 qǐng tiě|商贾 shāng gǔ|上司 shàng si|少不了 shǎo bu liǎo|使唤 shǐ huan|试探 shì tan|势头 shì tou|疏忽 shū hu|梳子 shū zi|爽快 shuǎng kuai|说不上 shuō bu shàng|泰斗 tài dǒu|毯子 tǎn zi|梯子 tī zi|挑剔 tiāo ti|挖苦 wā ku|为人 wéi rén|位子 wèi zi|蚊子 wén zi|呜咽 wū yè|稀罕 xī han|乡下 xiāng xia|嚣张 xiāo zhāng|心思 xīn si|猩猩 xīng xing|靴子 xuē zi|阎王 yán wang|秧歌 yāng ge|养活 yǎng huo|椰子 yē zi|一晃 yī huàng|一揽子 yī lǎn zi|一言一行 yī yán yī xíng|一应俱全 yī yīng jù quán|一针见血 yī zhēn jiàn xiě|应付 yìng fu|硬朗 yìng lang|尤为 yóu wéi|有朝一日 yǒu zhāo yī rì|冤枉 yuān wang|载体 zài tǐ|辗转 zhǎn zhuǎn|帐篷 zhàng peng|招牌 zhāo pai|朝三暮四 zhāo sān mù sì|正当 zhèng dàng|正经 zhèng jing|芝麻 zhī ma|知识分子 zhī shi fèn zǐ|指甲 zhǐ jia|状元 zhuàng yuan|自在 zì zai|祖宗 zǔ zong|钻空子 zuān kòng zi|琢磨 zuó mo|作料 zuò liao|那时候 nà shí hou|这时候 zhè shí hou|局长 jú zhǎng|老朋友 lǎo péng you|北边 běi bian|东边 dōng bian|西边 xī bian|南边 nán bian|前边 qián bian|后边 hòu bian|里边 lǐ bian|上边 shàng bian|下边 xià bian|池子 chí zi|桃子 táo zi|剪子 jiǎn zi|窗子 chuāng zi|管子 guǎn zi|鞋子 xié zi|忍不住 rěn bu zhù|离不开 lí bu kāi|做生意 zuò shēng yi|相片 xiàng piàn|画画 huà huà`;
// Common words that are not in the HSK list: places, languages, festivals, family, school, food, animals
const more=`北京 上海 广州 深圳 西安 南京 天津 重庆 成都 杭州 苏州 桂林 昆明 青岛 大连 哈尔滨 香港 澳门 台湾 台北 台中 台南 高雄 西藏 新疆 云南 四川 山东 广东 中国人 美国 美国人 英国 英国人 法国 法国人 德国 德国人 日本 日本人 韩国 韩国人 泰国 越南 印度 俄罗斯 加拿大 澳大利亚 意大利 西班牙 巴西 新加坡 马来西亚 印度尼西亚 菲律宾 新西兰 埃及 南非 墨西哥 纽约 伦敦 巴黎 东京 首尔 曼谷 悉尼 莫斯科 英语 英文 法语 德语 日语 韩语 俄语 泰语 西班牙语 阿拉伯语 葡萄牙语 意大利语 粤语 外文 长城 故宫 天安门 颐和园 黄河 长江 黄山 泰山 外滩 兵马俑 春节 中秋节 端午节 圣诞节 国庆节 元宵节 清明节 情人节 母亲节 父亲节 儿童节 教师节 感恩节 奥运会 世界杯 大卫 玛丽 马丽 安娜 小明 小红 小丽 小华 小王 小李 小张 小刘 王朋 李友 李月 丁力波 马大为 林娜 星期一 星期二 星期三 星期四 星期五 星期六 周一 周二 周三 周四 周五 周六 周日 礼拜 礼拜天 上周 下周 上次 下次 那时 那时候 这时 这时候 有时候 大前天 大后天 初一 月底 夜里 春季 夏季 秋季 冬季 晴天 阴天 下雪 小声 大声 第一 舅妈 姑妈 姨妈 表哥 表姐 表弟 表妹 堂哥 堂弟 堂姐 堂妹 大哥 大姐 宝宝 帅哥 美女 胖子 班长 班主任 同桌 组长 市长 部长 厂长 局长 警察局 服务员 售货员 科学家 外交官 摄影师 消防员 小狗 小猫 小鸟 小鸡 小兔子 老朋友 人们 好人 坏人 老头儿 北边 东边 西边 南边 前边 后边 里边 上边 下边 前头 后头 两边 楼上 楼下 国外 国内 海边 心中 途中 中部 教学楼 火车站 地铁站 公交站 公交车站 飞机场 体育场 菜市场 咖啡馆 咖啡店 花店 餐馆 教堂 大使馆 警局 公安局 高速公路 大楼 大门 大街 池子 南北 南极 唱歌 打球 吃饭 听写 听讲 填空 抄写 举手 分组 骑车 爬山 登山 午睡 刷牙 敲门 出汗 划船 聊天 转弯 上楼 下楼 上车 下车 回家 问路 交费 付款 抽烟 吸烟 戒烟 流泪 长大 剩下 摔倒 睡着 忍不住 离不开 接下来 做生意 太极拳 汉堡 汉堡包 薯条 比萨 热狗 三明治 面条 米粉 炒饭 炒面 牛肉 羊肉 猪肉 鸡肉 牛肉面 烤肉 烤鸭 白菜 胡萝卜 茄子 草莓 桃子 芒果 菠萝 可乐 可口可乐 雪碧 橙汁 凉水 红酒 糖葫芦 寿司 小笼包 宫保鸡丁 麻婆豆腐 鱼香茄子 书桌 书柜 铅笔盒 文具盒 剪子 刷子 窗子 管子 鞋子 球鞋 运动鞋 衬衣 毛线 外衣 皮包 钱包 车票 票价 衣架 行李箱 垃圾桶 塑料袋 纯净水 脸盆 电灯 电视机 照相机 摄像机 充电器 登机牌 贺卡 明信片 便条 日报 晚报 电子邮件 通知书 动画片 连续剧 演唱会 音乐会 微信 博客 相片 生词 药片 药水 树叶 礼拜一 熊猫 长颈鹿 小鸭子 青蛙 金鱼 斑马 松鼠 企鹅 鲸鱼 蜘蛛 小熊 胡须 胸部 双手 蓝色 粉色 粉红色 金色 银色 大海 海水 雪人 太阳系 多久 什么样 很多 不少 真的 没错 没用 慢慢 极了 哈哈 越来越 一方面 另一方面 一般来说 大部分 大多数 一部分 有点 差点 一会 女孩 男孩 小孩 好玩 干活 没法 小偷 大伙 全国 全家 全年 全世界 多年 分之 之一 比如说 积极性 一路平安 恭喜发财 新年快乐 生日快乐 万事如意 中小学 基督教 佛教 天主教 伊斯兰教 数学课 体育课 音乐课 中文课 汉语课 英语课 美术课 语文课 历史课 中文系 二手车 乒乓球拍 篮球场 足球场 足球赛 篮球赛 游泳池 公共汽车 摩托 看到 想到 买到 找到 拿到 接到 见到 听到 走进 走到 回到 来到 带来 拿走 醒来 买来 扔掉 关掉 记住 推开 会议室 陌生人 再也 臭豆腐 投篮 全场 各种各样 与此同时 事实上 支持者 创造性 反对者 毫无疑问 小事 更为 暴风雨 灯塔 木门 海风 单词 而是 台词 亲友 雷声 手电筒 老先生 满头大汗 歪歪扭扭 家常菜 窗外 水管 纸条 一家人 难喝 摇头 高楼 街区 好坏 看起来 好喝 画画 写字 看书 洗手 洗脸 圆珠笔 彩笔 蜡笔 书本 练习本 作业本 紫色 橙色 校车 消防车 警车 牙医 笔画 头疼 天气预报 刮风 多云 圣诞老人 圣诞树 生日蛋糕 故事书 图画书 课程表 白云 大树 小草 山上 山下 小河 小桥 小路 小船 妈咪 爹地 您好 早安 再会`;
const js=(name,v)=>`window.${name} = ${JSON.stringify(v)};\n`;
fs.writeFileSync('hsk.js','// Made by build.js from data/hsk-words.csv, pinyin-fixes.json and opencc-js (Apache-2.0)\n'
 +js('HSK',Object.fromEntries(Object.entries(by).map(([l,a])=>[l,a.join(' ')])))
 // Fixes for one passage, or for a single character, are not right in general
 +js('PINYIN_FIXES',{...Object.fromEntries(readings.split('|').map(x=>x.split(' ')).map(([w,...p])=>[w,p])),...Object.fromEntries(Object.entries(fixes).filter(([k])=>!k.includes(':')&&[...k].length>1))})
 +js('MORE_WORDS',more)
 +js('T2S',[Object.keys(map).join(''),Object.values(map).join('')])
 +"if (typeof module !== 'undefined') module.exports = window;\n");
// The browser needs its own copy of the pinyin library
fs.mkdirSync('vendor',{recursive:true});
fs.writeFileSync('vendor/pinyin-pro.js','/*! pinyin-pro '+require('pinyin-pro/package.json').version+'\n'+fs.readFileSync('node_modules/pinyin-pro/LICENSE','utf8').trim()+`
*/
// Setting it up takes a cheap phone a quarter of a second, so that happens when it is first used
(function (root, run) {
  if (typeof module !== 'undefined') return run(module.exports);
  let lib; Object.defineProperty(root, 'pinyinPro', { get() { if (!lib) run(lib = {}); return lib; } });
})(this, function (exports) { const module = {};
${fs.readFileSync('node_modules/pinyin-pro/dist/index.js','utf8')}});
`);
