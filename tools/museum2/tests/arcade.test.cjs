/* 街機廳六款小遊戲：不開瀏覽器，直接用固定亂數跑規則。
   會玩的（bot）要能達標、放著不動不能達標、每局都會結束，分數和座標不能壞掉。 */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const A=require('../../../img/arcade/games.js'),dir=path.join(__dirname,'..');
const rng=s=>()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296};
const g2d=new Proxy({},{get:(o,k)=>k in o?o[k]:()=>{},set:(o,k,v)=>{o[k]=v;return true}});
function play(G,seed,skill,opt={}){const r=rng(seed*7919),bot=rng(seed*31+7),g=G.create({rnd:r,names:['測試遊戲'],sound(){},rm:false,...opt});let t=0,k=0,s0=0;
  while(!g.over&&t<600){if(k++%6===0&&bot()<skill)g.bot();g.update(1/120);if(k%30===0)g.draw(g2d);t+=1/120;assert.ok(Number.isInteger(g.score)&&g.score>=s0,G.id+' 分數只能是往上加的整數');s0=g.score;if(g.balls)for(const b of g.balls())assert.ok(b.x>30&&b.x<330&&b.y<380,'公仔跑出櫃子 '+[b.x,b.y])}
  return {score:g.score,t,over:g.over,g}}
assert.equal(A.GAMES.length,6);
for(const G of A.GAMES){
  const runs=Array.from({length:12},(_,i)=>play(G,i+1,1)),scores=runs.map(r=>r.score).sort((a,b)=>a-b);
  assert.ok(scores[6]>=G.goal,`${G.id}：會玩的人一半以上的場次要達標（${scores}／${G.goal}）`);
  if(G.id!=='stars')for(const r of runs)assert.ok(r.over,G.id+' 要會結束');
  for(let i=1;i<=6;i++){const r=play(G,i,0);assert.ok(r.score<G.goal,G.id+' 放著不動不能達標');if(G.id!=='stars')assert.ok(r.over,G.id+' 放著也要會結束')}
}
// 星空藏書閣：順序全對就一直加長；點錯兩次結束
{const G=A.GAMES.find(g=>g.id==='stars'),g=G.create({rnd:rng(3),sound(){}});const run=s=>{for(let i=0;i<s*120;i++)g.update(1/120)};
  assert.equal(g.seq().length,3);run(4);for(const n of g.seq().slice())g.press(String(n+1),true);assert.equal(g.score,40);run(1);assert.equal(g.seq().length,4);
  for(let i=0;i<2;i++){run(5);g.press(String((g.seq()[0]+1)%8+1),true)}assert.equal(g.over,true)}
// 歌回對決：可以選邊；完全不按會輸
{const G=A.GAMES.find(g=>g.id==='duel');assert.deepEqual(G.sides.map(s=>s[0]),['luoluo','noreen']);for(const [side] of G.sides){assert.equal(play(G,2,1,{side}).g.win,true);assert.equal(play(G,2,0,{side}).g.win,false);assert.equal(play(G,2,0,{side}).g.me,side)}}
// 行李箱大暴走：每一排至少留一條空車道，撿得到的東西不會跟路障重疊——由 bot 三顆心撐完全程來驗證
{const G=A.GAMES.find(g=>g.id==='rush');let full=0;for(let i=1;i<=10;i++)if(play(G,i,1).g.lives>0)full++;assert.ok(full>=8,'閃得過去：'+full+'/10')}
// 遊戲頁的清單、機台互動點和達標分數要跟遊戲檔一致
const html=fs.readFileSync(path.join(dir,'museum2.html'),'utf8'),list=new Function('return '+/const AG_LIST=(\[.*\]);/.exec(html)[1])(),rooms=JSON.parse(fs.readFileSync(path.join(dir,'rooms.json'),'utf8'));
assert.deepEqual(list,A.GAMES.map(g=>[g.id,g.name,g.goal]));
const hot=new Map(rooms.arcade.hot.map(h=>[h.id,h]));for(const G of A.GAMES){assert.ok(hot.get('g_'+G.id)?.lab.includes(G.name),G.name+' 要有機台');assert.ok(rooms[G.room],G.id+' 對應的展間');assert.ok(html.includes(`g_${G.id}(){AG.open('${G.id}')}`))}
const v=require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(dir,'../../img/arcade/games.js'))).digest('hex').slice(0,10);
assert.ok(fs.readFileSync(path.join(dir,'../../index.html'),'utf8').includes('img/arcade/games.js?v='+v),'改了 games.js 要重跑 build.py');
// 換圖：每款都有圖格、範圍和名稱正確；設定會整理成安全的值；換了圖規則和分數不變
{const ids=A.SLOTS.map(s=>s.key);assert.equal(new Set(ids).size,ids.length);for(const G of A.GAMES)assert.ok(A.SLOTS.filter(s=>s.game===G.id).length>=8,G.id+' 的圖格');
  for(const s of A.SLOTS){assert.ok(/^[a-z]+\.[a-z0-9_]+$/.test(s.key)&&s.name&&s.b[2]>0&&s.b[3]>0,s.key);if(s.fb)assert.ok(ids.includes(s.fb));A.put(g2d,s.key,0,0,{raw:true})}
  const f=['upload-a1','upload-b-2'],bad=A.normArt({art:{'cat.run':{f:[...f,3,''],k:99,x:'x',y:-999,flip:1,c:1},'no.slot':{f},'dust.bg':{f:[]},'dust.cup':{f}},tint:{'rush.road':'#ABCDEF','rush.line':'url(x)','rush.edge1':'#e9e2cc'}});
  assert.deepEqual(bad,{art:{'dust.cup':{f:['upload-a1'],k:1,x:0,y:0},'cat.run':{f,k:3,x:0,y:-200,flip:1}},tint:{'rush.road':'#abcdef'}});assert.deepEqual(A.normArt(undefined),{art:{},tint:{}});
  assert.deepEqual(A.artUploads(bad),['upload-a1',...f]);
  const {arcade,files}=A.bakeArt(bad,()=>[600,400]);assert.equal(arcade.art['cat.run'].f.length,2);for(const x of files){assert.ok(/^u_[a-z]+-[a-z0-9_]+_\d_[A-Za-z0-9]+\.webp$/.test(x.file),x.file);assert.ok(x.w>0&&x.w<=600&&x.h>0&&Math.abs(x.w/x.h-1.5)<.05)}
  assert.throws(()=>A.bakeArt(bad,()=>null),/圖片找不到/);
  const before=A.GAMES.map(G=>play(G,4,1).score),all={art:Object.fromEntries(ids.map(k=>[k,{f:['p'],k:1.4,flip:1,c:1}])),tint:{}};let used=0;const spy=new Proxy({},{get:(o,k)=>k==='drawImage'?()=>used++:k in o?o[k]:()=>{},set:(o,k,v)=>{o[k]=v;return true}});
  A.setSkin(all,{p:{width:300,height:200}});for(const k of ids){used=0;A.put(spy,k,0,0,{s:.5,rot:.2,mir:1,f:3,scroll:500});assert.ok(used>0,k+' 要畫新圖')}
  assert.deepEqual(A.GAMES.map(G=>play(G,4,1).score),before,'換圖不能影響難度');A.setSkin({},{})}
// scene.json 的換圖設定要和重建結果一致
{const sc=JSON.parse(fs.readFileSync(path.join(dir,'scene.json'),'utf8')),out=JSON.parse(fs.readFileSync(path.join(dir,'arcade.json'),'utf8')),want=A.normArt(sc.arcade);assert.deepEqual(Object.keys(out.art),Object.keys(want.art));assert.deepEqual(out.tint,want.tint);
  for(const a of Object.values(out.art))for(const p of a.f)assert.ok(fs.existsSync(path.join(dir,'../..',p)),p)}
// 編輯器引用的每個程式都要帶最新的版本碼
{const ed=path.join(dir,'../../editor'),refs=[...fs.readFileSync(path.join(ed,'index.html'),'utf8').matchAll(/<(?:script src|link rel="stylesheet" href)="([^"?]+)(?:\?v=([0-9a-f]+))?"/g)];assert.ok(refs.length>=10);
  for(const [,f,h] of refs)assert.equal(h,require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(ed,f))).digest('hex').slice(0,10),'改了 '+f+' 要重跑 build.py')}
console.log('PASS: 六款小遊戲的規則、難度、結束條件與機台對應');
