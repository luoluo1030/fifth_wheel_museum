/* 八方向、走路圖、個人動作：方向判斷、預設資料、選圖後備順序、輸出計畫。 */
const assert=require('assert'),fs=require('fs'),path=require('path');
const A=require('../actor_anim.js'),C=require('../scene_core.js'),root=path.join(__dirname,'..');
// 八個方向：鍵盤斜走、沿著等角牆面（698,318）走都算斜向
for(const [v,d] of [[[1,0],'right'],[[1,1],'down_right'],[[0,1],'down'],[[-1,1],'down_left'],[[-1,0],'left'],[[-1,-1],'up_left'],[[0,-1],'up'],[[1,-1],'up_right'],[[698,318],'down_right'],[[-698,318],'down_left'],[[698,-318],'up_right'],[[-698,-318],'up_left']])assert.strictEqual(A.dirOf(...v),d,v.join());
// 防抖：在邊界附近小幅晃動不換方向，繞一圈八個方向都會出現
let dir='right',changes=0;const edge=Math.atan(Math.tan(22.5*Math.PI/180)/1.5);
for(let i=0;i<200;i++){const a=edge+(i%2?.03:-.03),n=A.dirOf(Math.cos(a),Math.sin(a),dir);if(n!==dir)changes++;dir=n}
assert(changes<=1,'邊界來回跳 '+changes);
const seen=new Set();dir='right';for(let a=0;a<Math.PI*2;a+=.02){dir=A.dirOf(Math.cos(a),Math.sin(a),dir);seen.add(dir)}assert.strictEqual(seen.size,8);

// 舊資料補齊：不改原物件、已設定的不覆蓋、空陣列保留
const base=JSON.parse(fs.readFileSync(root+'/rooms_base.json')),old=C.defaultActors(base),before=JSON.stringify(old),N=A.normalize(old);
assert.strictEqual(JSON.stringify(old),before);assert(N.visitor&&!N.visitor.slots.length);
for(const [id,a] of Object.entries(N)){assert(a.actions.length>=3&&a.actions.length<=5,id+' 要有 3～5 個動作');for(const x of a.actions)assert(x.name&&A.MOTIONS.some(m=>m[0]===x.motion)&&x.sec>0,id)}
assert.deepStrictEqual(A.normalize(N),N);assert.deepStrictEqual(A.normalize({x:{actions:[]}}).x.actions,[]);
for(const id of Object.keys(old))assert.deepStrictEqual(N[id].slots,old[id].slots,id+' 時間表不可變');

// 選圖後備
const V0=A.visual(N.luoluo),still=d=>A.pose(V0,{dir:d});
assert.deepStrictEqual(['down','left','right','up','down_left','up_left','down_right','up_right'].map(d=>still(d).src[1]),[0,1,2,3,1,1,2,2]);
const size=()=>[100,150],up={...N.luoluo,sprites:{down_left:'L'},walk:{down:['a','b','c'],left:['s']},actions:[{name:'x',motion:'none',sec:1,frames:['f','g']}]};
assert.deepStrictEqual(A.uploads(up).sort(),['L','a','b','c','f','g','s']);
const {actor,files}=A.bake('luoluo',up,id=>id==='b'?[100,300]:size());
assert.strictEqual(actor.spr,'c_luoluo','只加斜向時內建站立圖要保留');assert(!actor.sprites&&!actor.walk&&!actor.actions[0].frames);
assert.strictEqual(files.length,7);assert.strictEqual(new Set(files.map(f=>f.name)).size,7);
const hOf=s=>files.find(f=>f.src===s).h;assert.strictEqual(hOf('b'),300);assert.strictEqual(hOf('a'),150,'同一組走路圖共用比例');
const V=A.visual(actor),P=s=>A.pose(V,{speed:230,ms:0,...s});
assert.strictEqual(P({dir:'down_left'}).src[0],'x');assert.strictEqual(P({dir:'down_right'}).flip,true,'右下用左下鏡像');
const st=new Set();for(let ms=0;ms<1200;ms+=20)st.add(P({dir:'down',moving:true,ms}).src.join());assert.strictEqual(st.size,3,'走路圖要輪播');
assert.strictEqual(P({dir:'right',moving:true}).flip,true,'右走用左走鏡像');assert.strictEqual(P({dir:'up',moving:true}).frames,false,'沒有走路圖就維持原本晃動');
assert.strictEqual(P({dir:'up_left',moving:true}).src[0]==='x'&&P({dir:'up_left',moving:true}).frames,true,'斜向沒圖時借側面走路圖');
assert.strictEqual(P({dir:'down',act:{i:0,ms:0}}).act,true);
// 整組換圖（舊行為）：只給一張就四個方向都用、左右互相鏡像
const own=A.bake('npc_a',{sprites:{left:'l'},actions:[]},size);assert.strictEqual(own.actor.spr,'u_npc_a');assert.deepStrictEqual(own.files.map(f=>f.flip),[false,false,true,false]);
assert.strictEqual(A.bake('npc_b',{sprites:{left:'gone'},actions:[]},()=>null).files.length,0,'圖不見時不可壞掉');
// 寵物：平常、走路、睡覺
const T=A.visual(N.pet_tofu);assert.strictEqual(A.pose(T,{dir:'down'}).src[1],0);assert.strictEqual(A.pose(T,{dir:'down_right',moving:true,ms:0}).flip,true);assert.strictEqual(A.pose(T,{dir:'left',sleep:true}).src[1],2);
// 動作結束時回到原位
for(const [k] of A.MOTIONS){const m=A.motion(k,2,2);assert(Math.abs(m.dx)+Math.abs(m.dy)+Math.abs(m.rot)+Math.abs(m.sx-1)+Math.abs(m.sy-1)<.05,k+' 結束要回到原位')}
// actors.json 是最新的
const scene=JSON.parse(fs.readFileSync(root+'/scene.json')),cur=JSON.parse(fs.readFileSync(root+'/actors.json')),exp=A.normalize(scene.actors||old);
assert.deepStrictEqual(Object.keys(cur),Object.keys(exp));for(const id in exp)assert.deepStrictEqual(cur[id].actions.map(x=>x.name),exp[id].actions.map(x=>x.name),id+'：actors.json 要重建');
console.log('PASS: 八方向、防抖、預設動作、走路圖後備與輸出');
// 專屬動作：每張停留時間可調；剛開始那一格時間可能比動作早一點點，也要有圖
{const V3=A.visual(cur.guest1),f=(ms,fms)=>A.pose(V3,{dir:'down',act:{i:0,ms,fms}}).src?.join();
  assert.strictEqual(f(0,1000),f(900,1000));assert.notStrictEqual(f(900,1000),f(1100,1000));assert.strictEqual(f(-5,1000),f(0,1000))}
// 定點動作：站得到、離家具要做的點沒有被推走；互動點動作：互動點存在
{const Nav=require('../navigation.js'),M=require('../editor_model.js'),rooms=JSON.parse(fs.readFileSync(root+'/rooms.json')),hots=new Set(Object.values(rooms).flatMap(r=>r.hot.map(h=>h.id)));let n=0;
  for(const [id,a] of Object.entries(cur))for(const x of a.actions){
    for(const h of x.hot||[])assert(hots.has(h),id+'：找不到互動點 '+h);
    if(!x.at)continue;n++;assert(A.DIRS.some(d=>d[0]===x.at[2]),id+' '+x.name+' 方向');
    for(const s of a.slots){const p=new Nav.Room(M.roomFor(rooms[s.room]).mask,undefined).safePoint(x.at[0],x.at[1]);assert(p&&Math.hypot(p[0]-x.at[0],p[1]-x.at[1])<12,id+' '+x.name+' 在 '+s.room+' 站不到')}}
  console.log('PASS: '+n+' 個定點動作都站得到')}
// 角色圖網址要帶內容版本碼：同檔名換圖後，訪客不會看到「站立是舊圖、走路是新圖」
{const fs=require('fs'),path=require('path'),crypto=require('crypto'),R=path.join(__dirname,'../../..'),d=path.join(R,'img/spr'),sha=b=>crypto.createHash('sha256').update(b);
  const v=sha(Buffer.concat(fs.readdirSync(d).filter(f=>f.endsWith('.webp')).sort().map(f=>sha(fs.readFileSync(path.join(d,f))).digest()))).digest('hex').slice(0,10);
  assert(fs.readFileSync(path.join(R,'index.html'),'utf8').includes('.webp?v='+v+'`'),'角色圖換了要重跑 build.py');console.log('PASS: 角色圖網址帶內容版本碼')}
// 角色圖縮小：大小正確、純色不變、透明處維持透明、邊緣不長白邊
{const w=60,h=90,s=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=10;x<50;x++)s.set([120,60,30,255],(y*w+x)*4);
  const o=A.shrink(s,w,h,20,30),at=(x,y)=>[...o.slice((y*20+x)*4,(y*20+x)*4+4)];
  assert.strictEqual(o.length,20*30*4);assert.deepStrictEqual(at(10,15),[120,60,30,255]);assert.strictEqual(at(0,15)[3],0);
  for(let i=0;i<o.length;i+=4)if(o[i+3]>8)assert(Math.abs(o[i]-120)<4&&Math.abs(o[i+2]-30)<4,'邊緣顏色跑掉');console.log('PASS: 角色圖縮小後大小、顏色和透明邊緣正確')}
