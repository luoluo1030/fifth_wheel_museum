/* 數據觀測站：每張圖的句子跟著資料變，資料不夠或已經不成立就跳過 */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../board.js'),'utf8');
const el=()=>({style:{},dataset:{},kids:[],append(...a){this.kids.push(...a)},prepend(...a){this.kids.unshift(...a)},setAttribute(){}});
const BOARD=new Function('document','Image','sprSrc','SITE',src+';return BOARD')({createElement:el},function(){return el()},n=>n,'');
const D={l:{m:422375,c:416,z:151},n:{m:155088,c:114,z:37},sim:[108,52],para:{m:129983,g:['Apex Legends','PUBG'],top:[['Apex Legends',72731],['PUBG',57252],['Enshrouded',16740]]},
  mj:{m:56280,o:15845,top:[['Enshrouded',10200]]},both:[94,19],one:{c:4,g:['甲','乙','丙']},perf:{c:5,g:[['Apex Legends',72731],['Family curse',93]]},
  card:{c:1085,p:[['皮卡丘',107],['伊布家族',68],['噴火龍',14]]},pet:[['小野獸','p_beast',5],['小橘','p_orange',5.5],['豆包','p_tofu',3.5]]};
const F=BOARD.facts(D);
assert.equal(F.length,10);assert.ok(F.every(f=>f&&f.t&&f.s&&f.q&&f.c));
assert.deepEqual(F.map(f=>f.t),['兩人加起來，玩了 401 天沒關機','珞珞的 416 款遊戲，有 151 款沒開過','模擬器擔當，還有 52 款模擬器沒模擬','珞珞有 90 天的人生都在跳傘','諾琳有 36% 的遊戲時間都在打雀魂',
  '一起買了 94 款，其中 19 款一起沒開','有 4 款遊戲，珞珞只玩了 1 分鐘','珞珞成就全解的遊戲有 5 款，付出不太平均','卡牌櫃裡，皮卡丘有 107 筆','三隻貓加起來 14 公斤']);
assert.equal(F[0].q,'從元旦連續玩，要玩到隔年 2 月 5 日才會停。');assert.match(F[4].q,/1,202 小時/);assert.match(F[7].q,/782 倍/);assert.match(F[8].q,/8 隻皮卡丘/);
assert.equal(F[6].c.kids.length,4,'不列名稱的那款也有一個時鐘');assert.equal(F[6].c.kids[3].kids[1].textContent,'（名稱保密）');
// 跨到第三年、改掉的資料、新來的寵物
const G=BOARD.facts({...D,l:{...D.l,m:1440*700},n:{...D.n,m:1440*100},pet:[...D.pet,['新來的','',9]]});assert.match(G[0].q,/第 3 年的 3 月 11 日/);assert.equal(G[9].t,'4 隻毛孩加起來 23 公斤');assert.equal(G[9].sp,null);
// 全部玩過、資料缺少：跳過，不會出現 0 款或 NaN
const E=BOARD.facts({l:{m:0,c:0,z:0},n:{m:0,c:0,z:0},sim:[0,0],both:[0,0],one:{c:0,g:[]},perf:{c:0,g:[]},card:{c:0,p:[['皮卡丘',0],['噴火龍',0]]},pet:[]});assert.ok(E.every(f=>f===null));
assert.ok(BOARD.facts({l:D.l,n:D.n}).filter(Boolean).length===2,'只有時數也能顯示');
console.log('數據觀測站測試通過');
