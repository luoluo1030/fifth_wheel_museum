/* 街機廳六款小遊戲：不開瀏覽器，直接用固定亂數跑規則。
   會玩的（bot）要能達標、放著不動不能達標、每局都會結束，分數和座標不能壞掉。 */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const A=require('../../../img/arcade/games.js'),dir=path.join(__dirname,'..');
const rng=s=>()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296};
const g2d=new Proxy({},{get:(o,k)=>k in o?o[k]:()=>{},set:(o,k,v)=>{o[k]=v;return true}});
function play(G,seed,skill,opt={}){const r=rng(seed*7919),bot=rng(seed*31+7),g=G.create({rnd:r,names:['測試遊戲'],sound(){},rm:false,...opt});let t=0,k=0,s0=0;
  while(!g.over&&t<600){if(k++%6===0&&bot()<skill)g.bot();g.update(1/120);if(k%30===0)g.draw(g2d);t+=1/120;assert.ok(Number.isInteger(g.score)&&g.score>=s0,G.id+' 分數只能是往上加的整數');s0=g.score;if(g.ball&&g.ball()){const b=g.ball();assert.ok(b.x>0&&b.x<A.W&&b.y>0&&b.y<A.H+40,'彈珠跑出檯面 '+[b.x,b.y])}}
  return {score:g.score,t,over:g.over,g}}
assert.equal(A.GAMES.length,6);
for(const G of A.GAMES){
  const runs=Array.from({length:12},(_,i)=>play(G,i+1,1)),scores=runs.map(r=>r.score).sort((a,b)=>a-b);
  assert.ok(scores[6]>=G.goal,`${G.id}：會玩的人一半以上的場次要達標（${scores}／${G.goal}）`);
  if(G.id!=='stars')for(const r of runs)assert.ok(r.over,G.id+' 要會結束');
  for(let i=1;i<=6;i++){const r=play(G,i,0);assert.ok(r.score<G.goal,G.id+' 放著不動不能達標');if(!['stars','pin'].includes(G.id))assert.ok(r.over,G.id+' 放著也要會結束')}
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
console.log('PASS: 六款小遊戲的規則、難度、結束條件與機台對應');
