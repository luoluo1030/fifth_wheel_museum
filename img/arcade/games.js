/* 🕹 街機廳六款小遊戲（2F 街機廳）
   按下機台才由 museum2.html 的 AG 載入這個檔案，不會拖慢進館速度。
   放在 img/ 底下，是因為主網站的 sync-museum 只複製 index.html、img/、classic/。
   這個檔案是手寫的原始碼，可以直接改；改完要跑 build.py（網址上的版本碼會跟著換）和 npm test。

   每款遊戲＝{id,name,room,goal,how,create(o)}，create 回傳的物件只管規則和畫面：
     update(dt)、draw(g)、press(k,down)（k：left/right/a/1～8）、pointer(type,x,y,id)、score、lives、left（剩餘秒數）、over
   座標固定 360×400。o={rnd,names,sound,rm,side}，測試時可以不靠瀏覽器直接跑。

   畫面上的東西都是一格一格的「圖格」（slot）：畫的時候一律用 put()，有換過圖就畫新圖，沒有就畫內建的。
   站長在場景編輯器的「🕹 街機」分頁換圖，存在 scene.json 的 arcade，重建時輸出成 img/arcade/u_*.webp。
   圖格只影響畫面；碰撞和難度寫在規則裡，換圖不會變。 */
(function(root){
'use strict';
const W=360,H=400,TAU=Math.PI*2;
const clamp=(v,a,b)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t;
/* ---------- 畫圖小工具 ---------- */
const FONT='"Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif';
const box=(g,x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h))};
function txt(g,s,x,y,size,c,align='center',out='#1a1220'){g.font=`900 ${size}px ${FONT}`;g.textAlign=align;g.textBaseline='middle';
  if(out){g.lineJoin='round';g.lineWidth=Math.max(3,size/5);g.strokeStyle=out;g.strokeText(s,x,y)}g.fillStyle=c;g.fillText(s,x,y)}
const disc=(g,x,y,r,c)=>{g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,TAU);g.fill()};
const cut=(s,n)=>{const a=[...String(s)];return a.length>n?a.slice(0,n-1).join('')+'…':a.join('')};
// 角色圖：spr[名字_格]，由外框載入；還沒載好就先不畫
const SPR={};
function chr(g,name,x,foot,h,flip,rot){const i=SPR[name];if(!i||!i.width)return;const w=h*i.width/i.height;g.save();g.translate(x,foot);if(rot)g.rotate(rot);if(flip)g.scale(-1,1);g.imageSmoothingEnabled=true;g.drawImage(i,-w/2,-h,w,h);g.restore()}
/* ---------- 可以換的圖格 ----------
   slot(代號, 名稱, 範圍[x,y,寬,高]（以原點為準）, 內建畫法(g,o), 選項)
   選項：al:'b' 貼齊底部、cover 填滿範圍、tile 左右接續捲動、max 最多幾張（輪播）、fb 沒換圖時改用哪一格的新圖、round 圓形半徑、tip 給畫圖的人看的說明、demo 縮圖用的參數
   put 的 o：s 縮放、rot 旋轉、mir 左右翻（只翻新圖）、f 第幾張、scroll 捲動距離 */
const SLOTS=[],SLOT={},SKIN={},TINTS=[],TINT={};
function slot(key,name,b,draw,o){const s={key,game:key.split('.')[0],name,b,draw,...o};SLOTS.push(s);SLOT[key]=s}
function tint(key,name,def){TINTS.push({key,game:key.split('.')[0],name,def});TINT[key]=def}
const skinOf=key=>SKIN[key]||SKIN[SLOT[key].fb];
// 新圖要放大幾倍：背景填滿、捲動圖看高度、其他完整放進範圍（多張共用同一個倍率才不會忽大忽小）
function artScale(s,k,sizes){const mw=Math.max(...sizes.map(z=>z[0])),mh=Math.max(...sizes.map(z=>z[1])),[,,w,h]=s.b;return k*(s.tile?h/mh:s.cover?Math.max(w/mw,h/mh):Math.min(w/mw,h/mh))}
function put(g,key,x,y,o={}){const s=SLOT[key],a=o.raw?null:skinOf(key);g.save();
  if(!a){g.translate(s.exact?x:Math.round(x),s.exact?y:Math.round(y));s.draw(g,o);g.restore();return}
  const [bx,by,bw,bh]=s.b,im=a.ims[Math.floor(Math.abs(o.f||0))%a.ims.length],q=artScale(s,a.k,a.ims.map(i=>[i.width,i.height])),w=im.width*q,h=im.height*q,cx=bx+bw/2;
  g.translate(x,y);if(o.rot)g.rotate(o.rot);if(o.s)g.scale(o.s,o.s);if(o.mir){g.translate(cx,0);g.scale(-1,1);g.translate(-cx,0)}
  if(s.cover||s.tile){g.beginPath();g.rect(bx,by,bw,bh);g.clip()}
  if(s.round&&a.c){disc(g,0,0,s.round,'#1a1220');disc(g,0,0,s.round-1.5,s.color);g.beginPath();g.arc(0,0,s.round-1.5,0,TAU);g.clip()}
  g.imageSmoothingEnabled=true;
  if(s.tile){const y0=by+bh-h+a.y;for(let X=bx-(((o.scroll||0)-a.x)%w+w)%w;X<bx+bw;X+=w){if(a.flip){g.save();g.translate(X+w,0);g.scale(-1,1);g.drawImage(im,0,y0,w+.5,h);g.restore()}else g.drawImage(im,X,y0,w+.5,h)}}
  else{g.translate(cx+a.x,(s.al==='b'?by+bh-h/2:by+bh/2)+a.y);if(a.flip)g.scale(-1,1);g.drawImage(im,-w/2,-h/2,w,h)}
  g.restore()}
/* 換圖設定 {art:{圖格:{f:[圖…],k 大小,x,y 位移,flip,c 加圓底}},tint:{顏色格:'#rrggbb'}}
   f 在 scene.json 是上傳圖的代號，重建後是檔案路徑 */
const num=(v,a,b,d)=>Number.isFinite(+v)&&v!==null&&v!==''?clamp(+v,a,b):d;
function normArt(c){const out={art:{},tint:{}};
  for(const s of SLOTS){const a=c&&c.art&&c.art[s.key],f=a&&Array.isArray(a.f)?a.f.filter(x=>typeof x==='string'&&x).slice(0,s.max||1):[];if(!f.length)continue;
    const n=out.art[s.key]={f,k:num(a.k,.2,3,1),x:num(a.x,-200,200,0),y:num(a.y,-200,200,0)};if(a.flip)n.flip=1;if(a.c&&s.round)n.c=1}
  for(const t of TINTS){const v=c&&c.tint&&c.tint[t.key];if(/^#[0-9a-f]{6}$/i.test(v||'')&&v.toLowerCase()!==t.def)out.tint[t.key]=v.toLowerCase()}
  return out}
const artUploads=c=>Object.values(c&&c.art||{}).flatMap(a=>a&&a.f||[]);
// 重建用：算出每張新圖要輸出多大（畫面最多放大到約 3 倍）
function bakeArt(c,size){const out=normArt(c),files=[];
  for(const [key,a] of Object.entries(out.art)){const z=a.f.map(size);if(z.some(v=>!v))throw Error('街機圖片找不到：'+SLOT[key].name);const q=Math.min(1,artScale(SLOT[key],a.k,z)*3);
    a.f=a.f.map((src,i)=>{const file='u_'+key.replace('.','-')+'_'+i+'_'+src.replace(/^upload-/,'').replace(/[^A-Za-z0-9]/g,'')+'.webp';files.push({src,file,w:Math.max(1,Math.round(z[i][0]*q)),h:Math.max(1,Math.round(z[i][1]*q))});return 'img/arcade/'+file})}
  return {arcade:out,files}}
// 套用：images[代號或路徑]＝圖；少一張就整格用內建的
function setSkin(c,images,game){const n=normArt(c);
  for(const s of SLOTS){if(game&&s.game!==game)continue;const a=n.art[s.key],ims=a&&a.f.map(f=>images[f]);if(ims&&ims.every(i=>i&&i.width))SKIN[s.key]={...a,ims};else delete SKIN[s.key]}
  for(const t of TINTS)TINT[t.key]=n.tint[t.key]||t.def}
const PEOPLE=['c_visitor_3','p_orange_1','p_tofu_0','p_beast_0','p_orange_0','c_plum_0','c_cc_0','c_luoluo_0','c_luoluo_1','c_luoluo_2','c_noreen_0','c_noreen_1','c_noreen_2'];
const loadPeople=pic=>Promise.all(PEOPLE.map(n=>SPR[n]||pic('img/spr/'+n+'.webp').then(i=>{SPR[n]=i}).catch(()=>{})));
async function loadSkin(c,pic,game){const im={},f=[...new Set(Object.entries(normArt(c).art).filter(([k])=>SLOT[k].game===game).flatMap(([,a])=>a.f))];await Promise.all(f.map(p=>pic(p).then(i=>{im[p]=i}).catch(()=>{})));setSkin(c,im,game)}
// 浮字
function Pops(){const L=[];return {add(s,x,y,c='#ffe28a',size=14){L.push({s,x,y,c,size,t:0});if(L.length>14)L.shift()},update(dt){for(const p of L)p.t+=dt;while(L.length&&L[0].t>.9)L.shift()},draw(g){for(const p of L){if(p.t>.9)continue;g.globalAlpha=clamp((.9-p.t)*3,0,1);txt(g,p.s,clamp(p.x,40,W-40),p.y-p.t*30,p.size,p.c)}g.globalAlpha=1}}}

/* ---------- 1. 積灰侵略者（遊戲館） ---------- */
const CART=['#d9574a','#4f9d69','#4a7fc1','#c08a3e','#8a63b8','#3f9aa0'];
slot('dust.bg','背景',[0,0,W,H],(g,o)=>{box(g,0,0,W,H,'#241c33');for(let i=0;i<40;i++)box(g,(i*83)%W,(i*47+(o.t||0))%330,2,2,i%3?'#4b3d68':'#7a68a0')},{cover:1,tip:'整個畫面。上方 30 高會有分數浮字，留暗一點比較好讀。'});
slot('dust.floor','地板',[0,366,W,34],g=>{box(g,0,366,W,34,'#7a4a32');box(g,0,366,W,4,'#b67845');for(let i=0;i<W;i+=40)box(g,i,372,2,28,'#5d3626')},{cover:1,tip:'畫面最下面一條，下緣會顯示清出的遊戲名稱。'});
slot('dust.player','玩家（拿吹塵槍）',[-26,-72,52,72],g=>{chr(g,'c_visitor_3',0,0,52);box(g,-4,-66,8,16,'#3f9aa0');box(g,-8,-70,16,6,'#c9f3f0')},{al:'b',exact:1,tip:'畫背面，吹塵槍朝上，槍口在正中間。'});
['紅','綠','藍','金','紫','青'].forEach((n,i)=>slot('dust.cart'+i,'積灰卡匣・'+n,[-18,-17,36,31],g=>{box(g,-16,-12,32,24,'#17111f');box(g,-14,-10,28,20,CART[i]);box(g,-10,-7,20,10,'#f3e6c8');box(g,-6,-5,4,4,'#2a2030');box(g,2,-5,4,4,'#2a2030');box(g,-8,6,16,4,'#17111f');g.globalAlpha=.75;for(const [a,b] of [[-14,-13],[-4,-15],[8,-13]])disc(g,a+3,b+2,5,'#b7b0bd');g.globalAlpha=1},{tip:'很小一格，輪廓要清楚。'}));
slot('dust.ball','灰塵球',[-10,-9,20,18],g=>{disc(g,0,0,8,'#8d8496');disc(g,-4,3,5,'#aaa1b3');box(g,-3,-2,2,3,'#1b1520');box(g,2,-2,2,3,'#1b1520')},{exact:1});
slot('dust.shot','吹塵氣流',[-5,-12,10,18],g=>{box(g,-2,-8,4,12,'#bff4ff');box(g,-1,-12,2,4,'#fff')},{tip:'朝上飛。'});
slot('dust.cup','白金獎盃',[-16,-11,32,24],g=>{box(g,-10,-10,20,12,'#e8f3ff');box(g,-15,-8,30,5,'#bcd4ea');box(g,-3,2,6,6,'#bcd4ea');box(g,-8,8,16,4,'#e8f3ff')});
function dust(o){
  const names=o.names&&o.names.length?o.names:['神秘卡匣'];
  const S={score:0,lives:3,left:60,over:false},pop=Pops();
  let x=W/2,want=null,wave=0,foes=[],shots=[],dusts=[],dir=1,off=0,cool=0,drop=1.5,inv=0,news='',newsT=0,bonus=null,bonusT=12,shake=0;const hold={};
  function next(){wave++;foes=[];dir=1;off=0;const rows=Math.min(5,2+wave);for(let r=0;r<rows;r++)for(let c=0;c<6;c++)foes.push({x:55+c*50,y:72+r*32,c:(r+c+wave)%CART.length,n:names[Math.floor(o.rnd()*names.length)]})}
  next();
  const hurt=()=>{if(inv>0)return;S.lives--;inv=1.6;shake=.3;o.sound('hurt');if(S.lives<=0)S.over=true};
  S.update=dt=>{
    S.left-=dt;if(S.left<=0){S.left=0;S.over=true;return}
    pop.update(dt);inv-=dt;newsT-=dt;shake-=dt;
    const v=(hold.right?1:0)-(hold.left?1:0);if(v){want=null;x+=v*250*dt}else if(want!=null){const d=want-x;x+=clamp(d,-420*dt,420*dt)}
    x=clamp(x,20,W-20);
    cool-=dt;if(cool<=0){cool=.27;shots.push({x,y:312});o.sound('shoot')}
    const n=foes.length,sp=(16+wave*7)*(1+(1-n/30)*1.1);let edge=false;
    for(const f of foes){f.x+=dir*sp*dt;if(f.x<22||f.x>W-22)edge=true}
    if(edge){dir*=-1;for(const f of foes){f.x=clamp(f.x,22,W-22);f.y+=11}}
    for(const s of shots)s.y-=430*dt;
    for(const f of foes){for(const s of shots)if(!s.hit&&Math.abs(s.x-f.x)<18&&Math.abs(s.y-f.y)<14){s.hit=f.hit=true;S.score+=10;news=f.n;newsT=2;o.sound('hit');pop.add('+10',f.x,f.y);break}
      if(!f.hit&&f.y>318){f.hit=true;hurt()}}
    bonusT-=dt;if(bonusT<=0&&!bonus){bonus={x:-20,y:50};bonusT=14}
    if(bonus){bonus.x+=85*dt;for(const s of shots)if(bonus&&!s.hit&&Math.abs(s.x-bonus.x)<22&&Math.abs(s.y-bonus.y)<13){s.hit=true;S.score+=50;pop.add('白金獎盃 +50',bonus.x,bonus.y,'#fff3b0',15);o.sound('gem');bonus=null}if(bonus&&bonus.x>W+20)bonus=null}
    foes=foes.filter(f=>!f.hit);shots=shots.filter(s=>!s.hit&&s.y>30);
    drop-=dt;if(drop<=0&&foes.length){drop=Math.max(.55,1.5-wave*.2);const f=foes[Math.floor(o.rnd()*foes.length)];dusts.push({x:f.x,y:f.y+12,p:o.rnd()*6})}
    for(const d of dusts){d.y+=(95+wave*14)*dt;d.p+=dt*4;if(Math.abs(d.y-345)<22&&Math.abs(d.x-x)<17&&!d.hit){d.hit=true;hurt()}}
    dusts=dusts.filter(d=>!d.hit&&d.y<H);
    if(!foes.length&&!S.over){S.score+=50;pop.add('整排清空 +50',W/2,170,'#a7f0c0',18);o.sound('win');next()}
  };
  S.press=(k,down)=>{hold[k]=down};
  S.pointer=(t,px)=>{if(t!=='up')want=px;else want=null};
  S.draw=g=>{
    put(g,'dust.bg',0,0,{t:o.rm?0:Math.floor((60-S.left)*8)});
    g.save();if(shake>0&&!o.rm)g.translate(Math.sin(shake*90)*3,0);
    put(g,'dust.floor',0,0);
    for(const f of foes)put(g,'dust.cart'+f.c,f.x,f.y);
    if(bonus)put(g,'dust.cup',bonus.x,bonus.y);
    for(const s of shots)put(g,'dust.shot',s.x,s.y);
    for(const d of dusts)put(g,'dust.ball',d.x+Math.sin(d.p)*3,d.y);
    if(!(inv>0&&Math.floor(inv*10)%2))put(g,'dust.player',x,376);
    g.restore();pop.draw(g);if(newsT>0)txt(g,'清出《'+cut(news,16)+'》',W/2,386,13,'#ffe9bd');
  };
  S.bot=()=>{const danger=dusts.find(d=>d.y>240&&Math.abs(d.x-x)<30);const f=foes.reduce((a,b)=>!a||Math.abs(b.x-x)-b.y*.3<Math.abs(a.x-x)-a.y*.3?b:a,null);want=danger?(danger.x>x?x-60:x+60):f?f.x:null;if(want<20)want=x+60;if(want>W-20)want=x-60};
  return S;
}

/* ---------- 2. 行李箱大暴走（旅途館） ---------- */
const ICON={
  cone(g,x,y,s){g.fillStyle='#e8743b';g.beginPath();g.moveTo(x,y-46*s);g.lineTo(x+18*s,y-4*s);g.lineTo(x-18*s,y-4*s);g.fill();box(g,x-24*s,y-6*s,48*s,7*s,'#b34e22');box(g,x-10*s,y-24*s,20*s,7*s,'#fff2dc')},
  cart(g,x,y,s){box(g,x-28*s,y-26*s,56*s,16*s,'#8c5a3b');box(g,x-24*s,y-48*s,24*s,24*s,'#4a7fc1');box(g,x,y-42*s,22*s,18*s,'#d9574a');box(g,x-30*s,y-12*s,60*s,5*s,'#d8a84c');disc(g,x-18*s,y-3*s,6*s,'#2a2030');disc(g,x+18*s,y-3*s,6*s,'#2a2030')},
  sign(g,x,y,s){box(g,x-3*s,y-30*s,6*s,30*s,'#6b5140');box(g,x-26*s,y-54*s,52*s,28*s,'#5a3b2a');box(g,x-23*s,y-51*s,46*s,22*s,'#f0d28a');if(s>.35)txt(g,'施工中',x,y-39*s,12*s,'#5a2a1a','center',null)},
  puddle(g,x,y,s){g.fillStyle='#4aa3c9';g.beginPath();g.ellipse(x,y-4*s,34*s,10*s,0,0,TAU);g.fill();g.fillStyle='#bfeaf7';g.beginPath();g.ellipse(x-8*s,y-6*s,12*s,3*s,0,0,TAU);g.fill()},
  ticket(g,x,y,s){box(g,x-20*s,y-40*s,40*s,22*s,'#7a4a1c');box(g,x-18*s,y-38*s,36*s,18*s,'#ffd873');box(g,x+6*s,y-38*s,2*s,18*s,'#b98430');box(g,x-13*s,y-33*s,14*s,3*s,'#b98430');box(g,x-13*s,y-27*s,10*s,3*s,'#b98430')},
  globe(g,x,y,s){disc(g,x,y-34*s,17*s,'#2f6f9f');disc(g,x-5*s,y-38*s,7*s,'#6fc07a');disc(g,x+7*s,y-29*s,5*s,'#6fc07a');box(g,x-3*s,y-18*s,6*s,8*s,'#b98430');box(g,x-12*s,y-11*s,24*s,5*s,'#b98430')}};
slot('rush.far','遠景（天空和樹）',[0,0,W,110],(g,o)=>{box(g,0,0,W,110,'#8fd0e8');box(g,0,70,W,40,'#bfe6ef');disc(g,290,40,18,'#fff0b0');for(let i=0;i<5;i++){const x=((i*97-(o.t||0))%460+460)%460-50;box(g,x,30+i%3*14,46,9,'#eefaff');box(g,x+10,24+i%3*14,24,8,'#eefaff')}for(let i=0;i<9;i++)box(g,i*44-8,76+(i*13)%18,38,40,i%2?'#6fa37a':'#5b9170')},{cover:1,tip:'畫面最上面一條，下緣接著路的盡頭。'});
slot('rush.player','玩家和行李箱',[-36,-90,72,110],(g,o)=>{if(o.rot)g.rotate(o.rot);disc(g,-20,14,6,'#2a2030');disc(g,20,14,6,'#2a2030');box(g,-32,-22,64,34,'#5a2a1a');box(g,-29,-19,58,28,'#b8573c');box(g,-20,-19,5,28,'#e0b060');box(g,15,-19,5,28,'#e0b060');chr(g,'c_visitor_3',0,-12,76)},{al:'b',exact:1,tip:'畫背面，人坐在行李箱上。'});
[['cone','路障・三角錐',[-24,-48,48,50]],['cart','路障・行李推車',[-30,-50,60,54]],['sign','路障・施工牌',[-28,-56,56,56]],['puddle','路障・水窪',[-36,-18,72,22]],['ticket','票根（加分）',[-22,-42,44,26]],['globe','世界護照地球儀（加分）',[-18,-54,36,50]]].forEach(([k,n,b])=>slot('rush.'+k,n,b,(g,o)=>ICON[k](g,0,0,o.s||1),{al:'b',tip:k==='puddle'?'平躺在地上，畫成扁的。':'會從遠到近放大，正面畫。'}));
tint('rush.road','路面','#a98b6c');tint('rush.line','車道線','#f3e6c8');tint('rush.edge1','路緣 1','#e9e2cc');tint('rush.edge2','路緣 2','#c65a48');tint('rush.grass1','草地 1','#66a45a');tint('rush.grass2','草地 2','#77b569');
function rush(o){
  const S={score:0,lives:3,left:60,over:false},pop=Pops();
  let lane=1,px=1,list=[],gap=.6,free=1,inv=0,dist=0,tick=0,sx=null,shake=0;
  const speed=()=>.5+(60-S.left)*.0105;
  const P=z=>{const s=.2/(.2+z*1.6);return {s,y:lerp(104,356,s)}},LX=(l,s)=>W/2+(l-1)*112*s;
  const go=d=>{const n=clamp(lane+d,0,2);if(n!==lane){lane=n;o.sound('move')}};
  function row(){free=clamp(free+Math.floor(o.rnd()*3)-1,0,2);const two=o.rnd()<.25+(60-S.left)*.007;const others=[0,1,2].filter(l=>l!==free);if(!two)others.splice(o.rnd()<.5?0:1,1);
    for(const l of others)list.push({l,z:1,k:['cone','cart','sign','puddle'][Math.floor(o.rnd()*4)]});
    if(o.rnd()<.72)list.push({l:free,z:1,k:o.rnd()<.12?'globe':'ticket'})}
  S.update=dt=>{
    S.left-=dt;if(S.left<=0){S.left=0;S.over=true;S.score+=S.lives*30;return}
    pop.update(dt);inv-=dt;shake-=dt;const v=speed();dist+=v*dt;tick+=v*dt*18;while(tick>=1){tick--;S.score++}
    px+=clamp(lane-px,-9*dt,9*dt);gap-=dt;if(gap<=0){gap=Math.max(.52,.95-(60-S.left)*.008);row()}
    for(const e of list){e.z-=v*dt;if(!e.hit&&e.z<.035&&e.z>-.03&&Math.abs(px-e.l)<.5){
      if(e.k==='ticket'||e.k==='globe'){e.hit=true;const n=e.k==='globe'?40:10;S.score+=n;pop.add((n>10?'世界護照 +':'票根 +')+n,LX(e.l,1),300,n>10?'#a7f0ff':'#ffe28a');o.sound(n>10?'gem':'coin')}
      else if(inv<=0){e.hit=true;S.lives--;inv=1.5;shake=.3;o.sound('hurt');if(S.lives<=0)S.over=true}}}
    list=list.filter(e=>!e.hit&&e.z>-.08);
  };
  S.press=(k,down)=>{if(down&&k==='left')go(-1);if(down&&k==='right')go(1)};
  S.pointer=(t,x)=>{if(t==='down'){sx=x;go(x<W/2?-1:1)}};
  S.draw=g=>{
    put(g,'rush.far',0,0,{t:o.rm?0:dist*14});
    box(g,0,104,W,H,'#6fae62');
    g.save();if(shake>0&&!o.rm)g.translate(Math.sin(shake*90)*4,0);
    // 路面橫紋跟著距離往前跑
    const n=16,ph=(dist*6)%1;for(let i=n;i>=0;i--){const a=P((i-ph+1)/n),b=P(Math.max(0,(i-ph)/n));const odd=(i+Math.floor(dist*6))%2;const q=(c,x)=>{g.fillStyle=c;g.beginPath();g.moveTo(W/2-x*a.s,a.y);g.lineTo(W/2+x*a.s,a.y);g.lineTo(W/2+x*b.s,b.y);g.lineTo(W/2-x*b.s,b.y);g.fill()};
      g.fillStyle=odd?TINT['rush.grass1']:TINT['rush.grass2'];g.fillRect(-10,a.y,W+20,b.y-a.y+1);q(odd?TINT['rush.edge1']:TINT['rush.edge2'],186);q(TINT['rush.road'],172);if(odd)for(const l of [.5,1.5]){g.fillStyle=TINT['rush.line'];g.beginPath();g.moveTo(LX(l,a.s)-3*a.s,a.y);g.lineTo(LX(l,a.s)+3*a.s,a.y);g.lineTo(LX(l,b.s)+3*b.s,b.y);g.lineTo(LX(l,b.s)-3*b.s,b.y);g.fill()}}
    box(g,-10,356,W+20,50,TINT['rush.road']);
    for(const e of [...list].sort((a,b)=>b.z-a.z)){const p=P(Math.max(e.z,-.08));put(g,'rush.'+e.k,LX(e.l,p.s),p.y+8*p.s,{s:p.s})}
    if(!(inv>0&&Math.floor(inv*10)%2)){const x=LX(px,1),bob=o.rm?0:Math.sin(dist*60)*1.5,tilt=(lane-px)*.16;put(g,'rush.player',x,366+bob,{rot:tilt})}
    g.restore();pop.draw(g);
  };
  S.bot=()=>{const near=list.filter(e=>e.z<.5&&e.z>-.03),bad=l=>near.some(e=>e.l===l&&!['ticket','globe'].includes(e.k)&&e.z<.34);if(bad(lane)){const c=[lane-1,lane+1].filter(l=>l>=0&&l<=2);const s=c.find(l=>!bad(l))??(c.length?c[0]:lane);go(s-lane)}else{const t=near.find(e=>['ticket','globe'].includes(e.k));if(t&&Math.abs(t.l-lane)===1&&!bad(t.l))go(t.l-lane)}};
  return S;
}

/* ---------- 3. 歌回對決（音樂館） ---------- */
// 譜面：八分音符為單位，前面慢、後面密；最後一小節留白
function chart(rnd){const beat=60/116,L=[];let t=beat*4,side=0;const end=t+beat*72;const scale=[60,62,64,67,69,72,74,76];let m=3,i=0;
  while(t<end){const p=(t-beat*4)/(beat*72);if(rnd()<.68)side=1-side;m=clamp(m+Math.floor(rnd()*5)-2,0,7);L.push({t,side,note:scale[m]});const r=rnd();t+=beat*(p<.25?(r<.8?1:2):p<.6?(r<.4?.5:1):(r<.62?.5:1));i++}
  return {beat,notes:L,end:end+beat*2}}
slot('duel.bg','舞台',[0,0,W,172],(g,o)=>{const t=o.t||0;box(g,0,0,W,172,'#2b1830');for(let i=0;i<6;i++){g.globalAlpha=.16;g.fillStyle=['#ff6d8a','#ffd873','#7fd6ff'][i%3];g.beginPath();g.moveTo(i*72,0);g.lineTo(i*72-60+Math.sin(t+i)*24,170);g.lineTo(i*72+40+Math.sin(t+i)*24,170);g.fill()}g.globalAlpha=1;box(g,0,152,W,20,'#7a3f35');box(g,0,152,W,4,'#c47a4e')},{cover:1,tip:'畫面上半部。角色站在最下面 14 高的地方，上方 36 高是血條。'});
for(const [who,n] of [['luoluo','珞珞'],['noreen','諾琳']]){const idle='duel.'+who+'_idle',b=[-50,-106,100,106],tip='面向右邊畫；站到右邊時會自動翻面。';
  slot(idle,n+'・站著',b,g=>chr(g,'c_'+who+'_0',0,0,104),{al:'b',exact:1,tip});
  slot('duel.'+who+'_sing',n+'・出招',b,(g,o)=>chr(g,'c_'+who+'_'+(o.mir?1:2),0,0,104),{al:'b',exact:1,fb:idle,tip:tip+'沒放這張就用「站著」的新圖。'});
  slot('duel.'+who+'_hurt',n+'・被打中',b,g=>chr(g,'c_'+who+'_0',0,0,104),{al:'b',exact:1,fb:idle,tip:tip+'沒放這張就用「站著」的新圖。'})}
[['left','左邊音符','#ff86a8','◀'],['right','右邊音符','#73c8f0','▶']].forEach(([k,n,c,a])=>slot('duel.'+k,n,[-32,-10,64,20],g=>{box(g,-32,-10,64,20,'#170d1d');box(g,-30,-8,60,16,c);txt(g,a,0,0,13,'#170d1d','center',null)},{tip:'扁長形，要一眼看得出左右。'}));
function duel(o){
  const me=o.side==='noreen'?'noreen':'luoluo',foe=me==='noreen'?'luoluo':'noreen',NM={luoluo:'珞珞',noreen:'諾琳'};
  const C=chart(o.rnd),S={score:0,lives:null,left:C.end,over:false,me,hp:100,foeHp:100,notes:C.notes,win:false},pop=Pops();
  const total=C.notes.length,FALL=1.35,LINE=342,X=[120,240];
  let t=0,combo=0,flash=[0,0],punch=0,ouch=0,beatN=0;S.best=0;
  const miss=n=>{n.done='miss';combo=0;ouch=.35;S.hp=Math.max(0,S.hp-7);pop.add('漏拍',X[n.side],LINE-26,'#ff9a9a');if(S.hp<=0){S.over=true;o.sound('lose')}};
  function hit(side){flash[side]=.16;if(S.over)return;const n=C.notes.find(n=>!n.done&&n.side===side&&n.t-t<.17);if(!n)return;const d=Math.abs(n.t-t);n.done='hit';const good=d<.075;combo++;S.best=Math.max(S.best,combo);
    const pt=(good?15:10)+Math.min(10,Math.floor(combo/5)*2);S.score+=pt;S.hp=Math.min(100,S.hp+(good?1:0));S.foeHp=Math.max(0,S.foeHp-100/(total*.82)*(good?1.08:.92));punch=.18;o.sound('note',n.note);pop.add(good?'完美':'不錯',X[side],LINE-26,good?'#ffe28a':'#bfeaf7');
    if(S.foeHp<=0){S.win=true;S.over=true;const rest=C.notes.filter(n=>!n.done).length;S.score+=100+rest*10;o.sound('win')}}
  S.update=dt=>{t+=dt;S.left=Math.max(0,C.end-t);pop.update(dt);flash=flash.map(f=>f-dt);punch-=dt;ouch-=dt;
    while(t>=beatN*C.beat){o.sound(beatN%2?'snare':'kick');beatN++}
    for(const n of C.notes)if(!n.done&&t-n.t>.17){miss(n);if(S.over)return}
    if(t>=C.end){S.over=true;S.win=S.hp>=S.foeHp;if(S.win)S.score+=50}};
  S.press=(k,down)=>{if(!down)return;if(k==='left')hit(0);if(k==='right')hit(1)};
  S.pointer=(ty,x)=>{if(ty==='down')hit(x<W/2?0:1)};
  S.time=()=>t;
  S.draw=g=>{
    box(g,0,0,W,H,'#2b1830');put(g,'duel.bg',0,0,{t:o.rm?0:t});
    const beat=o.rm?0:Math.abs(Math.sin(t/C.beat*Math.PI))*4;
    put(g,'duel.'+me+(punch>0?'_sing':ouch>0?'_hurt':'_idle'),(punch>0?116:92)-(ouch>0?10:0),158-beat);put(g,'duel.'+foe+(ouch>0?'_sing':punch>0?'_hurt':'_idle'),(ouch>0?244:268)+(punch>0?10:0),158-beat,{mir:1});
    if(punch>0)for(let i=0;i<6;i++){const a=i*TAU/6;box(g,240+Math.cos(a)*18,100+Math.sin(a)*18,5,5,'#ffe28a')}
    const bar=(x,v,c,s,al)=>{box(g,x,8,150,12,'#160c18');box(g,x+2+(al==='right'?146*(1-v/100):0),10,146*v/100,8,c);txt(g,s,al==='right'?x+150:x,29,12,'#fff0d8',al)};
    bar(10,S.hp,'#74d680',NM[me]+'（你）','left');bar(200,S.foeHp,'#ff8a70',NM[foe],'right');
    box(g,72,172,216,228,'#170d1d');for(const s of [0,1]){box(g,X[s]-44,172,88,228,s?'#23324a':'#48243a');if(flash[s]>0)box(g,X[s]-44,172,88,228,s?'#36547a':'#74385a')}
    box(g,72,LINE-3,216,6,'#fff0d8');
    for(const n of C.notes){if(n.done)continue;const dt=n.t-t;if(dt>FALL)break;const y=lerp(LINE,172,dt/FALL);if(y>H)continue;const x=X[n.side];g.globalAlpha=y<184?clamp((y-168)/16,0,1):1;put(g,n.side?'duel.right':'duel.left',x,y);g.globalAlpha=1}
    txt(g,'◀',X[0],374,24,'#ffb3c8');txt(g,'▶',X[1],374,24,'#b3e4ff');
    if(combo>=3)txt(g,combo+' 連擊',W/2,190,16,'#ffe28a');
    if(t<C.beat*4)txt(g,t<C.beat*3?String(3-Math.floor(t/C.beat)):'開唱！',W/2,250,42,'#fff0d8');
    pop.draw(g)};
  S.bot=()=>{for(const n of C.notes)if(!n.done&&Math.abs(n.t-t)<.03)hit(n.side)};
  return S;
}

/* ---------- 4. 小橘夜巡（小夥伴起居室） ---------- */
slot('cat.bg','背景（牆、窗、書櫃）',[0,0,W,332],(g,o)=>{const d=o.d||0;box(g,0,0,W,332,'#2f2b52');box(g,0,240,W,92,'#3a3460');
  for(let i=0;i<4;i++){const x=((i*170-d*.25)%680+680)%680-120;box(g,x,60,86,120,'#6b4a3a');box(g,x+6,66,74,108,'#16204a');disc(g,x+54,96,13,'#fff0b0');disc(g,x+60,92,11,'#16204a');for(let k=0;k<4;k++)box(g,x+14+k*15,130+(k*17)%34,2,2,'#dfe6ff');box(g,x+41,66,4,108,'#6b4a3a');box(g,x+6,118,74,4,'#6b4a3a')}
  for(let i=0;i<5;i++){const x=((i*150-d*.5)%750+750)%750-120;box(g,x,212,70,100,'#5a3b46');box(g,x+4,216,62,5,'#85566a');for(let k=0;k<5;k++)box(g,x+8+k*11,224,8,30,CART[(i+k)%6]);for(let k=0;k<4;k++)box(g,x+8+k*13,268,10,28,CART[(i+k+2)%6])}
  box(g,0,310,W,24,'#4a3340')},{tile:1,tip:'會慢慢往左捲，左右兩邊要接得起來。寬一點比較不會重複（例如 720×332）。'});
slot('cat.floor','地板',[0,332,W,68],(g,o)=>{box(g,0,332,W,68,'#96613f');box(g,0,332,W,4,'#c98b58');for(let i=0;i<12;i++){const x=((i*50-(o.d||0))%600+600)%600-60;box(g,x,336,2,64,'#774a30')}},{tile:1,tip:'跟著小橘的腳步捲動，左右兩邊要接得起來。'});
const CATB=[-34,-50,68,50],ORANGE=(g,o)=>chr(g,'p_orange_1',0,0,48,true,o.rot);
slot('cat.run','小橘・跑步',CATB,ORANGE,{al:'b',exact:1,max:8,tip:'面向右邊畫。可以一次選最多 8 張，會照檔名順序輪播。'});
slot('cat.jump','小橘・跳躍',CATB,ORANGE,{al:'b',exact:1,fb:'cat.run',tip:'面向右邊畫。沒放這張就用跑步的新圖。'});
slot('cat.bucket','障礙・水桶',[-16,-38,32,38],g=>{box(g,-14,-32,28,32,'#1c2a3a');box(g,-12,-30,24,28,'#5a9ec4');box(g,-15,-32,30,6,'#8cc9e6');box(g,-9,-36,18,5,'#bfeaf7')},{al:'b'});
slot('cat.vase','障礙・花瓶',[-13,-48,26,48],g=>{box(g,-9,-26,18,26,'#2a1c30');box(g,-7,-24,14,22,'#c95f7a');box(g,-4,-30,8,6,'#c95f7a');disc(g,0,-40,7,'#ffd873');disc(g,-7,-34,5,'#ff9ab0');disc(g,7,-34,5,'#ff9ab0')},{al:'b'});
slot('cat.books','障礙・書堆',[-17,-30,34,30],g=>{box(g,-17,-10,34,10,'#4a7fc1');box(g,-15,-20,30,10,'#d9574a');box(g,-12,-30,24,10,'#4f9d69');for(const q of [-6,-16,-26])box(g,6,q,6,3,'#fff0d8')},{al:'b'});
slot('cat.yarn','障礙・毛線球',[-13,-26,26,26],g=>{disc(g,0,-13,13,'#b06ac0');g.strokeStyle='#dba6e6';g.lineWidth=2;for(let k=0;k<3;k++){g.beginPath();g.arc(0,-13,4+k*4,k,k+3.6);g.stroke()}},{al:'b'});
slot('cat.fish','小魚點心',[-14,-8,28,16],g=>{g.fillStyle='#ffd08a';g.beginPath();g.ellipse(-2,0,9,6,0,0,TAU);g.fill();g.beginPath();g.moveTo(5,0);g.lineTo(13,-6);g.lineTo(13,6);g.fill();box(g,-7,-2,2,2,'#4a2c1c')});
slot('cat.tofu','豆包（護身毛球）',[-30,-50,60,50],g=>chr(g,'p_tofu_0',0,0,50),{al:'b',exact:1});
slot('cat.beast','小野獸（幫叼點心）',[-30,-50,60,50],g=>chr(g,'p_beast_0',0,0,50),{al:'b',exact:1});
function cat(o){
  const S={score:0,lives:3,left:60,over:false},pop=Pops(),G=332;
  let y=G,vy=0,hold=0,holding=false,list=[],gap=1,dist=0,inv=0,tick=0,shield=0,magnet=0,buf=0,friend=9,which=0;
  const speed=()=>150+(60-S.left)*2.3;
  const CX=78;
  const jump=()=>{if(y>=G-.5){vy=-445;holding=true;hold=0;buf=0;o.sound('jump');return true}return false};
  function spawn(){const r=o.rnd(),x=W+40,late=60-S.left;
    if(friend<=0){friend=15;list.push({k:which++%2?'beast':'tofu',x,y:G,r:26});gap=.9;return}
    const k=r<.34?'bucket':r<.62?'vase':r<.85?'books':'yarn';list.push({k,x,y:G,w:{bucket:28,vase:22,books:34,yarn:26}[k],h:{bucket:32,vase:44,books:30,yarn:26}[k]});
    // 點心排成拱形，正好是跳過障礙的路線
    if(o.rnd()<.7)for(let i=-1;i<=1;i++)list.push({k:'fish',x:x+i*38,y:G-(i?86:112),r:16});
    else for(let i=1;i<=3;i++)list.push({k:'fish',x:x+90+i*28,y:G-18,r:16});
    gap=Math.max(.95,1.5-late*.009)+o.rnd()*.5}
  S.update=dt=>{
    S.left-=dt;if(S.left<=0){S.left=0;S.over=true;S.score+=S.lives*30;return}
    pop.update(dt);inv-=dt;magnet-=dt;buf-=dt;friend-=dt;const v=speed();dist+=v*dt;tick+=v*dt/28;while(tick>=1){tick--;S.score++}
    if(buf>0)jump();
    if(holding&&hold<.2&&vy<0){hold+=dt;vy-=1000*dt}vy+=1500*dt;y+=vy*dt;if(y>=G){y=G;vy=0}
    gap-=dt;if(gap<=0)spawn();
    for(const e of list){e.x-=v*dt;const cy=y-20;
      if(e.k==='fish'){if(magnet>0&&e.x<CX+130&&e.x>CX-20){e.x+=(CX-e.x)*8*dt;e.y+=(cy-e.y)*8*dt}if(Math.hypot(e.x-CX,e.y-cy)<e.r+16){e.hit=true;S.score+=10;o.sound('coin')}}
      else if(e.k==='tofu'||e.k==='beast'){if(!e.met&&Math.abs(e.x-CX)<30){e.met=true;S.score+=20;o.sound('gem');if(e.k==='tofu'){shield=1;pop.add('豆包給你護身毛球',CX+70,250,'#ffe28a',15)}else{magnet=7;pop.add('小野獸幫你叼點心',CX+70,250,'#ffe28a',15)}}}
      else if(inv<=0&&Math.abs(e.x-CX)<e.w/2+13&&y>G-e.h+5){inv=1.4;if(shield){shield=0;pop.add('毛球擋住了',CX+40,260,'#bfeaf7');o.sound('hit')}else{S.lives--;o.sound('hurt');if(S.lives<=0)S.over=true}}}
    list=list.filter(e=>!e.hit&&e.x>-50)};
  S.press=(k,down)=>{if(k!=='a'&&k!=='left'&&k!=='right')return;if(down){if(!jump())buf=.13}else holding=false};
  S.pointer=t=>{if(t==='down')S.press('a',true);if(t==='up')S.press('a',false)};
  S.draw=g=>{
    const d=o.rm?dist*.5:dist;put(g,'cat.bg',0,0,{d,scroll:d*.3});put(g,'cat.floor',0,0,{d,scroll:d});
    for(const e of list)put(g,'cat.'+e.k,e.x,e.k==='fish'?e.y:e.r?G+2:G);
    if(!(inv>0&&Math.floor(inv*10)%2)){const run=y>=G&&!o.rm?Math.sin(dist/11)*2.4:0;put(g,y<G?'cat.jump':'cat.run',CX,y+4+run*.6,{f:dist/20,rot:y<G?clamp(vy/1600,-.25,.25):run*.02})}
    if(shield){g.strokeStyle='#ffe28a';g.lineWidth=3;g.globalAlpha=.8;g.beginPath();g.arc(CX,y-20,34,0,TAU);g.stroke();g.globalAlpha=1}
    if(magnet>0)txt(g,'點心自動靠過來 '+Math.ceil(magnet),W/2,376,13,'#ffe9bd');pop.draw(g)};
  S.bot=()=>{const e=list.find(e=>e.w&&e.x>CX-e.w);if(e){const d=e.x-CX;if(y>=G&&d<speed()*.3&&d>0)S.press('a',true);if(holding&&d<speed()*.12)holding=false}};
  return S;
}

/* ---------- 5. 星空藏書閣（藏書閣） ---------- */
const STAR=[[70,120],[150,78],[240,96],[306,158],[266,238],[178,204],[104,262],[190,318]];
const BOOK=[['#e2665c','冒險'],['#efa04a','料理'],['#f0d264','星象'],['#76bd72','植物'],['#58b9b4','海洋'],['#6796dd','童話'],['#a07add','詩集'],['#df82b6','漫畫']];
slot('stars.bg','背景（星空）',[0,0,W,H],(g,o)=>{box(g,0,0,W,H,'#141a3a');box(g,0,200,W,200,'#1c2350');for(let i=0;i<70;i++){g.globalAlpha=o.t==null?.6:.35+.4*Math.abs(Math.sin(o.t+i));box(g,(i*71)%W,(i*113)%370,i%5?2:3,i%5?2:3,'#dfe6ff')}g.globalAlpha=1},{cover:1,tip:'整個畫面。上下各 40 高有文字，中間會疊星座連線。'});
BOOK.forEach(([c,n],i)=>slot('stars.b'+i,'第 '+(i+1)+' 本・'+n,[-21,-25,42,50],(g,o)=>{if(o.s)g.scale(o.s,o.s);box(g,-21,-25,42,50,'#0c1028');box(g,-18,-22,36,44,c);box(g,-18,-22,6,44,'#00000044');box(g,-8,-16,22,17,'#fff3d6');txt(g,String(i+1),3,-7,14,'#3a2a40','center',null);txt(g,n,2,12,11,'#fff','center','#1a1220');if(o.dim){g.globalAlpha=.42;box(g,-21,-25,42,50,'#0c1028');g.globalAlpha=1}},{exact:1,tip:'直式書本。編號會自動加在右上角，發光時會放大。八本顏色要分得開。'}));
function stars(o){
  const S={score:0,lives:2,left:null,over:false,round:0},pop=Pops();
  let seq=[],at=0,state='show',t=-.7,lit=-1,litT=0,idle=0,clock=0;S.seq=()=>seq;
  const step=()=>Math.max(.32,.62-S.round*.035);
  const add=()=>{let n;do n=Math.floor(o.rnd()*8);while(n===seq[seq.length-1]);seq.push(n)};
  add();add();
  function next(){S.round++;add();state='show';t=-.6;at=0}
  next();
  const glow=i=>{lit=i;litT=.28;o.sound('note',[60,62,64,67,69,72,74,76][i])};
  function pick(i){if(state!=='play'||S.over)return;idle=0;
    if(seq[at]===i){glow(i);at++;S.score+=10;if(at>=seq.length){S.score+=S.round*10;pop.add('第 '+S.round+' 回合完成 +'+S.round*10,W/2,200,'#a7f0c0',17);o.sound('coin');state='wait';t=0}}
    else{S.lives--;o.sound('hurt');pop.add('不是這本',STAR[i][0],STAR[i][1]-30,'#ff9a9a');if(S.lives<=0)S.over=true;else{state='show';t=-.9;at=0}}}
  S.update=dt=>{clock+=dt;pop.update(dt);litT-=dt;if(litT<=0)lit=-1;
    if(state==='show'){const a=Math.floor(t/step());t+=dt;const b=Math.floor(t/step());if(b!==a&&b>=0){if(b<seq.length)glow(seq[b]);else{state='play';at=0;idle=0}}}
    else if(state==='wait'){t+=dt;if(t>.8)next()}
    else{idle+=dt;if(idle>12){pop.add('再看一次',W/2,200,'#bfeaf7');state='show';t=-.5;at=0}}};
  S.press=(k,down)=>{if(down&&k>='1'&&k<='8')pick(+k-1)};
  S.pointer=(ty,x,y)=>{if(ty!=='down')return;let b=-1,bd=44;STAR.forEach(([a,c],i)=>{const d=Math.hypot(a-x,c-y);if(d<bd){bd=d;b=i}});if(b>=0)pick(b)};
  S.draw=g=>{
    put(g,'stars.bg',0,0,{t:o.rm?null:clock});
    g.strokeStyle='#5f6cae';g.lineWidth=2;g.setLineDash([4,6]);g.beginPath();STAR.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.stroke();g.setLineDash([]);
    STAR.forEach(([x,y],i)=>{const on=lit===i,c=BOOK[i][0];if(on){g.globalAlpha=.35;disc(g,x,y,42,c);g.globalAlpha=.5;disc(g,x,y,32,'#fff');g.globalAlpha=1}
      const k=on?1.18:1,dim=!on&&state==='show',own=skinOf('stars.b'+i);if(own&&dim)g.globalAlpha=.5;put(g,'stars.b'+i,x,y,{s:k,dim});g.globalAlpha=1;
      if(own){disc(g,x+18*k,y-22*k,9,'#0c1028');txt(g,String(i+1),x+18*k,y-21.5*k,12,'#fff3d6','center',null)}});
    txt(g,state==='show'?'看清楚書本發光的順序':state==='play'?`照順序點書（${at}／${seq.length}）`:'答對了！',W/2,376,16,state==='play'?'#ffe28a':'#cfe0ff');txt(g,'第 '+S.round+' 回合',W/2,42,14,'#cfe0ff');pop.draw(g)};
  S.bot=()=>{if(state==='play'&&idle>.3&&(o.skill==null||o.rnd()<o.skill))pick(seq[at]);else if(state==='play'&&idle>.3)pick((seq[at]+1)%8)};
  return S;
}

/* ---------- 6. 公仔合合樂（珍品館） ---------- */
// 由小到大八種；face＝[圖, 高度倍率, 腳底位置倍率]（以半徑為單位），線球用畫的
const FIGS=[['毛線球','#b06ac0',12],['豆包','#ffd9a0',17,['p_tofu_0',1.55,.75]],['小橘','#f6b26b',23,['p_orange_0',1.55,.75]],['小野獸','#b9d4a8',30,['p_beast_0',1.55,.75]],['大梅','#d9c3b0',38,['c_plum_0',3.6,2.75]],['CC','#c9b8ee',47,['c_cc_0',3.6,2.75]],['諾琳','#e7a0ae',57,['c_noreen_0',3.6,2.75]],['珞珞','#a9cfa0',68,['c_luoluo_0',3.6,2.75]]];
slot('merge.bg','背景',[0,0,W,H],g=>{box(g,0,0,W,H,'#5a2f3a');for(let i=0;i<9;i++)box(g,i*42,0,20,H,'#643643')},{cover:1,tip:'整個畫面，中間會被櫃子蓋住。最上面 30 高排著八隻小圖。'});
slot('merge.box','展示櫃',[26,90,308,294],g=>{box(g,26,90,308,298,'#2a1a20');box(g,30,90,300,290,'#c8924e');box(g,36,90,288,284,'#2b3a5e');box(g,36,330,288,44,'#33456e');box(g,26,374,308,10,'#8a5a34')},{cover:1,tip:'公仔會堆在裡面：左右內牆離邊 10，底板離下緣 10，上面是開口。內側不要太花。'});
FIGS.forEach(([n,c,r,face],k)=>slot('merge.f'+k,'公仔 '+(k+1)+'・'+n,[-r,-r,r*2,r*2],(g,o)=>{const q=r*(o.s||1),a=o.rot||0;disc(g,0,0,q,'#1a1220');disc(g,0,0,q-1.5,c);if(face){g.save();g.beginPath();g.arc(0,0,q-1.5,0,TAU);g.clip();g.rotate(a);chr(g,face[0],0,q*face[2],q*face[1]);g.restore();g.globalAlpha=.3;disc(g,-q*.4,-q*.5,q*.16,'#fff');g.globalAlpha=1}
    else{g.strokeStyle='#e6bdf0';g.lineWidth=2;for(let i=0;i<3;i++){g.beginPath();g.arc(0,0,3+i*3,a+i,a+i+3.4);g.stroke()}}},{exact:1,round:r,color:c,tip:'公仔是圓的，畫成圓形最貼合。去背的角色可以勾「加圓底」。'}));
function merge(o){
  const S={score:0,lives:null,left:75,over:false,top:0,full:false},pop=Pops(),L=36,R=324,B=374,LINE=104,DROP=66;
  let bs=[],x=W/2,want=null,cool=0,cur=0,nxt=1,t=0,uid=0,chain=0,chainT=0;const hold={};
  const roll=()=>{const r=o.rnd();return r<.36?0:r<.66?1:r<.88?2:3};cur=roll();nxt=roll();
  const rad=k=>FIGS[k][2],lim=()=>[L+rad(cur)+1,R-rad(cur)-1];
  function drop(){if(cool>0||S.over)return;const [a,b]=lim();x=clamp(x,a,b);bs.push({id:uid++,k:cur,r:rad(cur),x,y:DROP,px:x,py:DROP,age:0,up:0,a:0});cur=nxt;nxt=roll();cool=.42;o.sound('move')}
  function step(dt){
    for(const b of bs){const vx=(b.x-b.px)*.995,vy=(b.y-b.py)*.995;b.px=b.x;b.py=b.y;b.x+=clamp(vx,-6,6);b.y+=clamp(vy+900*dt*dt,-6,6);b.a+=vx/b.r;b.age+=dt}
    let join=null;
    for(let n=0;n<9;n++){
      for(let i=0;i<bs.length;i++)for(let j=i+1;j<bs.length;j++){const a=bs[i],b=bs[j],dx=b.x-a.x,dy=b.y-a.y,rr=a.r+b.r,d2=dx*dx+dy*dy;if(d2>=(rr+.6)*(rr+.6))continue;
        if(a.k===b.k&&!join)join=[a,b];
        if(d2<rr*rr){const d=Math.sqrt(d2)||.01,ma=a.r,mb=b.r,q=(rr-d)/d*.9,wa=mb/(ma+mb),nx=d2?dx:.01;a.x-=nx*q*wa;a.y-=dy*q*wa;b.x+=nx*q*(1-wa);b.y+=dy*q*(1-wa)}}
      for(const b of bs){if(b.x<L+b.r)b.x=L+b.r;if(b.x>R-b.r)b.x=R-b.r;if(b.y>B-b.r){b.y=B-b.r;b.px+=(b.x-b.px)*.06}}}
    // 擠壓修正不要變成彈射：往上的速度壓低
    for(const b of bs)if(b.py-b.y>1.2)b.py=b.y+1.2;
    if(join){const [a,b]=join,k=a.k,mx=(a.x+b.x)/2,my=(a.y+b.y)/2;bs=bs.filter(q=>q!==a&&q!==b);chain=chainT>0?chain+1:1;chainT=1;
      const n=k+1<FIGS.length;const pt=(k+2)*(k+1)*2+(chain>1?chain*5:0);S.score+=pt;S.top=Math.max(S.top,k+1);
      if(n){const r=rad(k+1),nx=clamp(mx,L+r,R-r),ny=Math.min(my,B-r);bs.push({id:uid++,k:k+1,r,x:nx,y:ny,px:nx,py:ny,age:.5,up:0,a:0,b:.2});pop.add((k>2?FIGS[k+1][0]+' ':'')+'+'+pt+(chain>1?' 連鎖'+chain:''),nx,ny-10,k>3?'#a7f0c0':'#ffe28a',k>3?18:14)}
      else{S.score+=200;pop.add('珞珞大集合 +'+(200+pt),mx,my,'#a7f0c0',20)}
      o.sound(k>3?'win':'note',60+k*3)}}
  S.update=dt=>{t+=dt;S.left-=dt;if(S.left<=0){S.left=0;S.over=true;return}pop.update(dt);cool-=dt;chainT-=dt;
    const v=(hold.right?1:0)-(hold.left?1:0),[a,b]=lim();if(v){want=null;x+=v*230*dt}else if(want!=null)x+=clamp(want-x,-700*dt,700*dt);x=clamp(x,a,b);step(dt);
    for(const q of bs){if(q.b>0)q.b-=dt;q.up=q.age>1&&q.y-q.r<LINE?q.up+dt:0;if(q.up>1.6){S.full=true;S.over=true;o.sound('lose');return}}};
  S.press=(k,down)=>{if(k==='a'){if(down)drop()}else hold[k]=down};
  S.pointer=(ty,px)=>{if(ty==='up'){if(want!=null){x=px;drop()}want=null}else want=px};
  S.balls=()=>bs;
  const fig=(g,k,x,y,r,a)=>put(g,'merge.f'+k,x,y,{s:r/rad(k),rot:a});
  S.draw=g=>{
    put(g,'merge.bg',0,0);put(g,'merge.box',0,0);
    const warn=bs.some(q=>q.up>.3);g.strokeStyle=warn?'#ff7a6a':'#e8d6b0';g.globalAlpha=warn&&!o.rm?.6+.4*Math.sin(t*16):.7;g.lineWidth=2;g.setLineDash([7,6]);g.beginPath();g.moveTo(L,LINE);g.lineTo(R,LINE);g.stroke();g.setLineDash([]);g.globalAlpha=1;
    if(!S.over){g.globalAlpha=.25;box(g,x-1,DROP,2,B-DROP,'#fff');g.globalAlpha=cool>0?.35:1;fig(g,cur,x,DROP-6,rad(cur),0);g.globalAlpha=1}
    for(const q of bs){const lean=clamp(Math.sin(q.a)*.5,-.5,.5);fig(g,q.k,q.x,q.y,q.r+(q.b>0?q.b*14:0),lean)}
    txt(g,'下一隻',30,14,12,'#ffe9bd');fig(g,nxt,30,42,Math.min(17,rad(nxt)),0);
    FIGS.forEach((f,i)=>{g.globalAlpha=i<=S.top||i<4?1:.35;fig(g,i,128+i*28,16,i?11:8,0);g.globalAlpha=1});
    if(warn)txt(g,'快滿出來了',W/2,LINE+16,15,'#ffb3a8');pop.draw(g)};
  S.bot=()=>{if(cool>0)return;const top=bs.filter(b=>!bs.some(c=>c!==b&&c.y<b.y&&Math.abs(c.x-b.x)<c.r*.8)),m=top.filter(b=>b.k===cur).sort((a,b)=>a.y-b.y)[0];
    if(m)x=m.x;else{let best=-1e9;const [a,b]=lim();for(let c=a;c<=b;c+=14){let y=B;for(const q of bs)if(Math.abs(q.x-c)<q.r+rad(cur)*.7)y=Math.min(y,q.y-q.r);const v=y-Math.abs(c-(L+20+(3-cur)*40))*.12;if(v>best){best=v;x=c}}}drop()};
  return S;
}

const GAMES=[
  {id:'dust',name:'積灰侵略者',icon:'👾',room:'game',goal:500,color:'#3d6fb0',how:'左右拖曳移動，吹塵槍會自動發射。把壓下來的積灰卡匣清掉，別被灰塵球碰到。',keys:'鍵盤：← → 移動',create:dust},
  {id:'rush',name:'行李箱大暴走',icon:'🧳',room:'travel',goal:900,color:'#c79a2e',how:'點畫面左邊或右邊換車道，閃開路障，撿起票根和世界護照。',keys:'鍵盤：← → 換車道',create:rush},
  {id:'duel',name:'歌回對決',icon:'🎤',room:'music',goal:900,color:'#b8433f',how:'音符碰到白線時，按對應的左邊或右邊出招。漏拍會被對方反擊。',keys:'鍵盤：← → 出招',sides:[['luoluo','幫珞珞唱'],['noreen','幫諾琳唱']],create:duel},
  {id:'cat',name:'小橘夜巡',icon:'🐈',room:'pets',goal:900,color:'#3f7d4e',how:'點一下跳，按住跳更高。躲開地上的東西，吃小魚點心；遇到豆包和小野獸會有幫手。',keys:'鍵盤：空白鍵或 ↑ 跳',create:cat},
  {id:'stars',name:'星空藏書閣',icon:'📚',room:'library',goal:400,color:'#7a4fb0',how:'記住書本發光的順序，再照順序點回去。每回合多一本，可以錯一次。',keys:'鍵盤：數字 1～8 選書',create:stars},
  {id:'merge',name:'公仔合合樂',icon:'🧸',room:'curio',goal:2500,color:'#b0623c',how:'左右移動，放開就丟下公仔。兩隻一樣的碰在一起，會合成更大隻。別堆過虛線，看能不能合出珞珞。',keys:'鍵盤：← → 移動，空白鍵丟下',create:merge}];

/* ---------- 音效（接在博物館的總音量上，靜音時一起靜音） ---------- */
function Sound(tap){return (n,m)=>{const t=tap&&tap();if(!t)return;const {ctx,master}=t,now=ctx.currentTime+.005;
  const tone=(f,d,v,type='square',to,at=0)=>{const q=ctx.createOscillator(),a=ctx.createGain();q.type=type;q.frequency.setValueAtTime(f,now+at);if(to)q.frequency.exponentialRampToValueAtTime(to,now+at+d);a.gain.setValueAtTime(v,now+at);a.gain.exponentialRampToValueAtTime(.0001,now+at+d);q.connect(a);a.connect(master);q.start(now+at);q.stop(now+at+d+.02);q.onended=()=>a.disconnect()};
  const hz=k=>440*Math.pow(2,(k-69)/12);
  switch(n){case 'shoot':return tone(720,.05,.018,'square',420);case 'hit':return tone(300,.09,.09,'square',120);case 'hurt':return tone(180,.28,.13,'sawtooth',60);case 'coin':tone(988,.07,.07);return tone(1319,.14,.07,'square',null,.06);
    case 'gem':return [784,988,1175,1568].forEach((f,i)=>tone(f,.12,.07,'triangle',null,i*.05));case 'move':return tone(340,.05,.05,'triangle',480);case 'jump':return tone(280,.14,.07,'square',620);
    case 'win':return [523,659,784,1047].forEach((f,i)=>tone(f,.18,.08,'square',null,i*.08));case 'lose':return [392,330,262].forEach((f,i)=>tone(f,.22,.08,'square',null,i*.13));
    case 'note':tone(hz(m),.26,.12,'triangle');return tone(hz(m)*2,.12,.03,'square');case 'kick':return tone(130,.13,.2,'sine',45);case 'snare':return tone(1900,.035,.022,'square',900)}}}

/* ---------- 機台外框 ---------- */
const CSS=`.ag{position:fixed;inset:0;z-index:60;display:grid;place-items:center;padding:10px;background:rgba(20,14,18,.84);overflow:auto;overscroll-behavior:contain;font-family:${FONT}}.ag[hidden],.ag [hidden]{display:none!important}
.ag-cab{--w:min(500px,100vw - 20px,(100dvh - 128px)*.9);width:var(--w);min-width:min(270px,100%);background:#33262a;color:#fff4dc;border:4px solid #1b1216;border-radius:14px 14px 10px 10px;box-shadow:0 0 0 3px var(--c),0 10px 0 #120b0e;overflow:hidden}
.ag-top{display:flex;align-items:center;gap:8px;padding:7px 8px 7px 12px;background:var(--c);border-bottom:4px solid #1b1216}.ag-top h2{flex:1;margin:0;font-size:18px;line-height:1.3;color:#fff;text-shadow:0 2px 0 #1b1216}
.ag button{min-height:44px;padding:6px 14px;border:2px solid #1b1216;border-radius:8px;background:#fff4dc;color:#33262a;font:800 15px/1.2 ${FONT};cursor:pointer;box-shadow:0 3px 0 #1b1216}.ag button:active{transform:translateY(2px);box-shadow:0 1px 0 #1b1216}.ag button:focus-visible{outline:3px solid #ffe28a;outline-offset:2px}
.ag .ag-x{width:44px;padding:0;font-size:22px}.ag-hud{display:flex;justify-content:space-between;gap:8px;padding:6px 12px;font-weight:800;font-size:14px;line-height:1.4;font-variant-numeric:tabular-nums;background:#1f1518}
.ag-scr{position:relative;aspect-ratio:9/10}.ag-scr canvas{display:block;width:100%;height:100%;touch-action:none;user-select:none;-webkit-user-select:none;background:#120b0e}
.ag-pan{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:14px 20px;text-align:center;background:rgba(24,15,22,.86);overflow:auto}.ag-pan h3{margin:0;font-size:24px;line-height:1.3;color:#ffe28a}.ag-pan p{margin:0;max-width:30em;font-size:15px;line-height:1.6}.ag-pan .s{font-size:13px;color:#e2cfb4}.ag-pan .big{font-size:40px;font-weight:900;line-height:1.1;color:#fff;font-variant-numeric:tabular-nums}
.ag-btns{display:flex;flex-wrap:wrap;justify-content:center;gap:10px}.ag .ag-go{background:#ffd873}
@media(min-width:761px) and (min-height:521px){.stage .ag{position:absolute;z-index:20;container-type:size}.stage .ag-cab{--w:min(500px,100cqw - 20px,(100cqh - 128px)*.9)}}
@media(max-height:520px) and (orientation:landscape){.ag{padding:3px}.ag-cab{--w:min(500px,(100dvh - 104px)*.9);min-width:0}.ag-top{padding:2px 4px 2px 10px}.ag-top h2{font-size:15px}.ag-hud{padding:2px 8px;font-size:12px}.ag-pan{gap:6px;padding:8px 10px}.ag-pan h3{font-size:18px}.ag-pan p{font-size:13px;line-height:1.45}.ag-pan .big{font-size:28px}}`;
function mount(env){
  let el=null,cv,g,game=null,run=null,raf=0,last=0,acc=0,state='',side=null,opener=null;
  const q=s=>el.querySelector(s),best=id=>Math.max(0,Math.floor(+(env.scores()[id])||0));
  const sound=Sound(env.tap);
  function build(){const st=document.createElement('style');st.textContent=CSS;document.head.appendChild(st);
    el=document.createElement('div');el.className='ag';el.id='arcade-game';el.hidden=true;el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-labelledby','ag-h');
    el.innerHTML=`<section class="ag-cab"><header class="ag-top"><h2 id="ag-h"></h2><button type="button" class="ag-x" data-ag="x" aria-label="離開機台">×</button></header><div class="ag-hud"><span data-h="s"></span><span data-h="l"></span><span data-h="t"></span></div><div class="ag-scr"><canvas aria-hidden="true"></canvas><div class="ag-pan" role="status"></div></div></section>`;
    (env.host||document.body).appendChild(el);cv=q('canvas');g=cv.getContext('2d');
    el.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const k=b.dataset.ag;if(k==='x')close();else if(k==='go')start(b.dataset.side||side);else if(k==='on')resume();else if(k==='room'){const r=game.room;close();env.visit(r)}});
    const P=t=>e=>{if(state!=='play'||!run)return;if(t!=='move'||e.pointerType!=='mouse'||e.buttons||['dust','merge'].includes(game.id)){e.preventDefault();const r=cv.getBoundingClientRect();run.pointer(t,(e.clientX-r.left)/r.width*W,(e.clientY-r.top)/r.height*H,e.pointerId)}};
    cv.addEventListener('pointerdown',e=>{try{cv.setPointerCapture(e.pointerId)}catch(x){}P('down')(e)});cv.addEventListener('pointermove',P('move'));cv.addEventListener('pointerup',P('up'));cv.addEventListener('pointercancel',P('up'));cv.addEventListener('contextmenu',e=>e.preventDefault());
    addEventListener('keyup',e=>{const k=KEY(e);if(k&&run&&isOpen())run.press(k,false)});
    addEventListener('blur',pause);document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});addEventListener('resize',()=>{if(isOpen()){fit();paint()}})}
  const KEY=e=>({ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',ArrowUp:'a',KeyW:'a',Space:'a'}[e.code])||(/^(?:Digit|Numpad)([1-8])$/.exec(e.code)||[])[1]||null;
  const isOpen=()=>!!el&&!el.hidden;
  function fit(){const r=cv.getBoundingClientRect(),d=Math.min(2,window.devicePixelRatio||1),w=Math.max(W,Math.round(r.width*d));if(cv.width!==w){cv.width=w;cv.height=Math.round(w*H/W)}}
  function paint(){if(!run)return;g.setTransform(cv.width/W,0,0,cv.height/H,0,0);run.draw(g);hud()}
  function hud(){const set=(k,v)=>{const n=q(`[data-h="${k}"]`);if(n.textContent!==v)n.textContent=v};set('s','得分 '+(run?run.score:0));set('l',run&&run.lives!=null?'♥'.repeat(Math.max(0,run.lives)):'');set('t',run&&run.left!=null?Math.ceil(run.left)+' 秒':'最高 '+best(game.id))}
  function panel(h){const p=q('.ag-pan');p.innerHTML=h;p.hidden=!h;if(h)p.querySelector('button')?.focus({preventScroll:true})}
  const roomBtn=()=>`<button type="button" data-ag="room">去${env.roomName(game.room)}看看</button>`;
  function title(){state='title';const b=best(game.id);panel(`<h3>${game.icon} ${game.name}</h3><p>${game.how}</p><p class="s">${env.coarse?'':game.keys+'<br>'}達標 ${game.goal} 分${b?`，你的最高分 ${b} 分${b>=game.goal?' ⭐':''}`:''}</p><div class="ag-btns">${game.sides?game.sides.map(([k,n])=>`<button type="button" class="ag-go" data-ag="go" data-side="${k}">${n}</button>`).join(''):'<button type="button" class="ag-go" data-ag="go">投幣開始</button>'}</div>`)}
  const make=()=>game.create({rnd:Math.random,names:env.names(),sound:state==='title'?()=>{}:sound,rm:env.rm,side});
  function start(s){side=s||null;state='play';panel('');run=make();if(game.id==='duel')env.music(false);acc=0;last=performance.now();fit();cancelAnimationFrame(raf);raf=requestAnimationFrame(loop);cv.focus?.()}
  function loop(now){if(state!=='play')return;acc+=Math.min(.1,Math.max(0,(now-last)/1000));last=now;while(acc>=1/120&&!run.over){run.update(1/120);acc-=1/120}paint();if(run.over)return end();raf=requestAnimationFrame(loop)}
  function end(){state='over';env.music(true);const old=best(game.id),s=run.score,rec=s>old,ok=s>=game.goal;if(rec)env.record(game.id,s);
    const head=game.id==='duel'?(run.win?'贏得這場歌回！':'這場歌回輸了'):ok?'達標了！':run.full?'櫃子滿出來了':'遊戲結束';
    panel(`<h3>${head}</h3><div class="big">${s}</div><p>${rec?'刷新最高分！':'最高分 '+old+' 分'}${ok?' ⭐ 已達標':`<br>達標還差 ${game.goal-s} 分`}</p><div class="ag-btns"><button type="button" class="ag-go" data-ag="go">再玩一次</button>${roomBtn()}</div>`);hud()}
  function pause(){if(!isOpen()||state!=='play')return;state='pause';cancelAnimationFrame(raf);for(const k of ['left','right'])run.press(k,false);panel('<h3>暫停中</h3><div class="ag-btns"><button type="button" class="ag-go" data-ag="on">繼續</button></div>')}
  function resume(){if(state!=='pause')return;state='play';panel('');last=performance.now();acc=0;raf=requestAnimationFrame(loop)}
  async function open(id){game=GAMES.find(x=>x.id===id);if(!game)return;if(!el)build();opener=document.activeElement;side=game.sides?game.sides[0][0]:null;state='title';el.style.setProperty('--c',game.color);q('#ag-h').textContent=game.icon+' '+game.name;el.hidden=false;run=make();fit();paint();title();
    await Promise.all([loadPeople(env.pic),loadSkin(env.art,env.pic,id)]);if(isOpen()&&state!=='play')paint()}
  function close(){if(!isOpen())return;cancelAnimationFrame(raf);state='';run=null;el.hidden=true;env.music(true);env.closed()}
  function key(e){if(e.code==='Escape'){e.preventDefault();close();return}
    if(e.code==='Tab'){const b=[...el.querySelectorAll('button')].filter(x=>x.offsetParent!==null),i=b.indexOf(document.activeElement);e.preventDefault();b[(i+(e.shiftKey?-1:1)+b.length)%b.length]?.focus();return}
    if(state!=='play')return;if(e.target.tagName==='BUTTON'&&(e.code==='Space'||e.code==='Enter'))return;const k=KEY(e);if(k){e.preventDefault();if(!e.repeat)run.press(k,true)}else if(e.code==='KeyP')pause()}
  return {open,close,key,isOpen,pause,get run(){return run},get state(){return state}};
}
const api={GAMES,mount,W,H,SPR,SLOTS,TINTS,put,setSkin,loadPeople,normArt,artUploads,bakeArt};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.FWArcade=api;
})(typeof window!=='undefined'?window:globalThis);
