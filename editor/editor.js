/* 伍輪博物館｜場景編輯器（底圖、擺物件、光源、碰撞、前後圖層、門與位置、試走）
   資料：tools/museum2/rooms_base.json（房間原始資料）＋ tools/museum2/scene.json（場景）
   共用核心：scene_core.js（碰撞、遮擋、綁定、打光都和遊戲重建用同一份程式） */
(()=>{
'use strict';
const C=MuseumSceneCore,W=1500,H=1000,$=id=>document.getElementById(id);
const ROOMS=[['lobby','博物館大廳',1],['atrium','中庭天井',1],['game','遊戲館',1],['music','音樂館',1],['curio','珍品館',1],['pets','小夥伴起居室',1],['cinema','影音館',1],['life','生活館',1],['travel','旅途館',1],['hall2','電梯廊廳',2],['studio','創作工坊',2],['lab','實驗室',2],['library','藏書閣',2],['arcade','街機廳',2],['e1','預留空房 A',2],['e2','預留空房 B',2],['e3','預留空房 C',2]];
const roomIds=ROOMS.map(r=>r[0]),roomName=id=>ROOMS.find(r=>r[0]===id)?.[1]||id;
const DB_NAME='fw-museum-scene-v2';
const cv=$('cv'),g=cv.getContext('2d');
// 畫布上面多留 PAD 給屋頂尖角；房間座標不變，(0,0) 仍是房間圖左上角
const PAD=60,CH=H+PAD;cv.height=CH;g.setTransform(1,0,0,1,0,PAD);let roofImg=null;
let BASELINE=null,REPO_FULL='',BASE=null,REPO=null,REPO_TEXTS='{}',REPO_ARCADE='',CATALOG=null,REPO_HASH='',project=null,rid='lobby',tab='objects',period=0,sel=null,tool='select',zoom=1,drawStyle='rect',draft=[],drag=null,space=false;
let history=[],future=[],db=null,saveTimer=0,toastTimer=0,derived=null,derivedTimer=0,litCache=new Map(),litPending=null,showOnion=false,onionAlpha=.5,editQuad=false,showFloor=true,greenKey=true,baseSlot=0,clipboard=null;
const view={mask:true,shapes:true,occ:false,markers:false,actor:true,grid:false,handles:true,ghost:true,others:false};
let actor={x:0,y:0,path:[]},held=new Set();
let evt=null,festWork={},focusPt=null;// evt：正在編輯的節慶；festWork：節慶版房間（存檔時只記和平常的差異）

/* ================= 小工具 ================= */
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=text;if(cls)n.className=cls;return n};
const btn=(text,fn,cls='small')=>{const b=el('button',text,cls);b.type='button';b.onclick=fn;return b};
const img=src=>new Promise((res,rej)=>{const i=new Image;i.onload=()=>res(i);i.onerror=()=>rej(Error('圖片讀取失敗：'+String(src).slice(0,60)));i.src=src});
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const env={canvas,image:img};
const hash=s=>{let h=5381;for(let i=0;i<s.length;i++)h=(h*33^s.charCodeAt(i))>>>0;return h.toString(36)};
function say(t,err=false){const n=$('toast');n.textContent=t;n.className='toast'+(err?' error':'');n.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>n.hidden=true,4200)}
function field(label,value,fn,{type='number',min,max,step=1}={}){const l=el('label',label,'field'),i=el('input');i.type=type;i.value=value;if(min!==undefined)i.min=min;if(max!==undefined)i.max=max;if(type==='number')i.step=step;
  i.onchange=()=>{const v=type==='number'?Number(i.value):i.value;if(type==='number'&&!Number.isFinite(v)){i.value=value;return}fn(type==='number'&&min!==undefined?C.clamp(v,min,max):v)};l.append(i);return l}
function range(label,value,fn,min=0,max=1,step=.05){const l=el('label',label+'：'+Math.round(value*100)/100,'field'),i=el('input');i.type='range';i.min=min;i.max=max;i.step=step;i.value=value;i.oninput=()=>{l.firstChild.textContent=label+'：'+i.value};i.onchange=()=>fn(Number(i.value));l.append(i);return l}
function choice(opts,cur,fn){const d=el('div',null,'choice');for(const [v,t] of opts)d.append(btn(t,()=>fn(v),'small'+(v===cur?' active':'')));return d}
function card(title,text){const c=el('div',null,'card');c.append(el('strong',title),document.createTextNode(text));return c}
function section(title,...kids){const s=el('section',null,'panel'),h=el('div',null,'panel-head');h.append(el('h3',title));s.append(h,...kids.filter(Boolean));return s}

/* ================= 資料：載入、草稿、復原 ================= */
function baseRoomOf(id){return project.rooms[id]??={layers:[],binds:{hot:{},fx:{}},collision:{},add:[],points:{},lights:[]}}
function roomOf(id){if(evt&&project.events?.[evt])return festWork[id]??=C.festRoom(baseRoomOf(id),project.events[evt].rooms?.[id]);return baseRoomOf(id)}
function room(){return roomOf(rid)}
function syncFest(){if(!evt||!project?.events?.[evt])return;const E=project.events[evt];E.rooms??={};for(const [id,w] of Object.entries(festWork)){const d=C.festDiff(project.rooms[id],w);if(d)E.rooms[id]=d;else delete E.rooms[id]}}
function base(){return BASE[rid]}
function editable(){return !room().legacy}
function snap(){syncFest();return JSON.stringify({r:project.rooms,t:project.texts||{},a:project.actors,m:project.music,e:project.events||{},l:project.lib||{},g:project.arcade||{},y:project.layout||{},k:project.ticket||{},n:project.guide||{},b:project.badge||{}})}
function restore(x){const v=JSON.parse(x);project.rooms=v.r;project.texts=v.t||{};if(v.a)project.actors=v.a;if(v.m)project.music=v.m;project.events=v.e||{};project.lib=v.l||{};project.arcade=v.g||{};project.layout=v.y||{};project.ticket=v.k||{};project.guide=v.n||{};project.badge=v.b||{};festWork={};if(evt&&!project.events[evt])setEvent(null)}
function mutate(fn,{soft=false}={}){const before=snap();fn();if(before===snap())return refresh();history.push(before);if(history.length>60)history.shift();future=[];changed(soft)}
function changed(soft){festControls();if($('festDialog')?.open)renderFest();syncMusic();scheduleSave();invalidate(soft);if(tab==='base')prepareDay();refresh()}
function stepHistory(from,to){if(!from.length)return;to.push(snap());restore(from.pop());sel=null;draft=[];drag=null;changed();say('已'+(from===history?'復原':'重做'))}
function idb(){return new Promise(res=>{try{const r=indexedDB.open(DB_NAME,1);r.onupgradeneeded=()=>{r.result.createObjectStore('kv');r.result.createObjectStore('versions',{keyPath:'id'})};r.onsuccess=()=>res(r.result);r.onerror=()=>res(null)}catch(e){res(null)}})}
function dbOp(store,mode,fn){return new Promise((res,rej)=>{if(!db)return rej(Error('瀏覽器不能儲存草稿'));const tx=db.transaction(store,mode),s=tx.objectStore(store),r=fn(s);tx.oncomplete=()=>res(r?.result);tx.onerror=()=>rej(tx.error)})}
function scheduleSave(){$('saveState').textContent='儲存中…';clearTimeout(saveTimer);saveTimer=setTimeout(saveDraft,400)}
let holdDraft=false; // 還沒選完要用哪一版之前不能存，不然舊草稿會被當成選好了
async function saveDraft(){if(holdDraft)return;try{await dbOp('kv','readwrite',s=>s.put({project,base:BASELINE,repo:REPO_HASH,t:Date.now()},'draft'));$('saveState').textContent=M3.same({...cleanShape(project),uploads:{}},BASELINE)?'與正式版相同':'草稿已存在本機'}catch(e){$('saveState').textContent='無法自動儲存，請匯出'}}
async function loadRepo(){
  const [b,s]=await Promise.all([fetch('../tools/museum2/rooms_base.json?t='+Date.now()).then(r=>{if(!r.ok)throw Error('讀不到 rooms_base.json');return r.json()}),fetch('../tools/museum2/scene.json?t='+Date.now()).then(r=>{if(!r.ok)throw Error('讀不到 scene.json');return r.text()})]);
  BASE=b;if(!roofImg)img('../img/rooms/roof.webp').then(i=>{roofImg=i;requestDraw();requestLay()}).catch(()=>{});const sc=JSON.parse(s);REPO_FULL=normScene(sc);REPO=JSON.stringify(sc.rooms);REPO_TEXTS=JSON.stringify(sc.texts||{});REPO_ARCADE=JSON.stringify(FA.normArt(sc.arcade));REPO_HASH=hash(s);BASELINE=C.clone(cleanShape(shapeOf(sc)));BASELINE.uploads={};// 要複製一份：和草稿共用的話，改了家具會被當成沒改過
 
  CATALOG=await fetch('../tools/museum2/texts_catalog.json?t='+Date.now()).then(r=>r.ok?r.json():null).catch(()=>null);return sc;
}

/* ================= 素材 ================= */
const packs=new Map(),packLoads=new Map(),assets=new Map(),bases=new Map(),luts=new Map();
const assetOf=id=>assets.get(id);
function packOf(id){return id.startsWith('upload-')?null:id.replace(/-\d+$/,'')}
async function pixelsOf(im){const c=canvas(im.naturalWidth||im.width,im.naturalHeight||im.height),x=c.getContext('2d',{willReadFrequently:true});x.drawImage(im,0,0);return {image:im,pixels:x.getImageData(0,0,c.width,c.height).data,pixelWidth:c.width}}
function loadPack(id){
  if(packs.has(id))return Promise.resolve(packs.get(id));if(packLoads.has(id))return packLoads.get(id);
  const p=(async()=>{
    if(!window.MuseumObjectPacks?.[id])await new Promise((res,rej)=>{const s=el('script');s.src='assets/packs/'+id+'.js';s.onload=res;s.onerror=()=>rej(Error('這間房的家具素材還沒上傳：'+roomName(id)));document.head.append(s)});
    const pk=window.MuseumObjectPacks[id],atlas=await img(pk.atlas),px=await pixelsOf(atlas);
    for(const o of pk.objects)assets.set(o.id,{...px,rect:o.rect,name:o.name,z:o.z,room:id});
    packs.set(id,pk);return pk;
  })();packLoads.set(id,p);p.catch(()=>packLoads.delete(id));return p;
}
async function loadUpload(id){
  const u=project.uploads[id];if(!u)return null;const src=u.data||'../'+u.src,a=assets.get(id);if(a&&a.src===src)return a;
  const im=await img(src),px=await pixelsOf(im),v={...px,rect:[0,0,px.pixelWidth,im.naturalHeight],name:u.name,room:'uploads',src};assets.set(id,v);return v;
}
async function ensureAssets(r){
  const ids=new Set((r.layers||[]).map(o=>o.asset));for(const b of r.background?.periods||[])if(b)ids.add(b);
  await Promise.all([...ids].map(id=>id.startsWith('upload-')?loadUpload(id):loadPack(packOf(id)).catch(()=>null)));
}
function baseImg(id,p){const k=id+'_'+p;if(!bases.has(k))bases.set(k,img('assets/bases/'+k+'.webp'));return bases.get(k)}
async function lutFor(id,p){const k=id+'_'+p;if(!luts.has(k))luts.set(k,(async()=>{const [D,T]=await Promise.all([baseImg(id,0),baseImg(id,p)]);const d=x=>{const c=canvas(W,H),q=c.getContext('2d');q.drawImage(x,0,0,W,H);return q.getImageData(0,0,W,H).data};return C.lutFrom(d(D),d(T))})());return luts.get(k)}
// 和 build_scene.cjs 的 baseImages 相同規則
async function baseInfo(id,r,p){
  const bg=r.background||{},per=bg.periods||[],up=async u=>u?(await loadUpload(u))?.image||null:null;
  const out={day:(await up(per[0]))||await baseImg(id,0),dayTf:per[0]?bg.tf?.[0]||null:null};
  if(!p)return out;
  const own=await up(per[p]);
  if(own){out.periodImg=own;out.periodTf=bg.tf?.[p]||null}
  else if(!per[0])out.periodImg=await baseImg(id,p);
  else{out.periodImg=null;out.tintOnly=true;out.lut=await lutFor(id,p)}
  return out;
}

/* ================= 衍生資料（遮罩、遮擋、位置） ================= */
function invalidate(soft){clearTimeout(derivedTimer);if(soft){derivedTimer=setTimeout(()=>{derive();refresh()},250)}else derive()}
function derive(){
  const r=room(),b=base();
  let baked;
  if(r.legacy)baked=C.clone(b);else baked=C.bakeRoom(rid,b,r,assetOf);
  if(window.MuseumText)MuseumText.roomTexts(baked,b,project.texts);
  const nav=new MuseumNav.Room(baked.mask,{});LY.apply(rid,baked,layPlan(),(x,y)=>nav.safePoint(x,y));
  const occ=MuseumDepth.room(baked,{});
  derived={baked,nav,occ,mask:nav.mask};
  const a=nav.safePoint(actor.x,actor.y)||nav.safePoint(...baked.center);if(a){actor.x=a[0];actor.y=a[1]}actor.path=[];
}

/* ================= 畫面 ================= */
let renderQueued=false;
function requestDraw(){if(!renderQueued){renderQueued=true;requestAnimationFrame(draw)}}
function litKey(){const r=room();return rid+'|'+period+'|'+hash(JSON.stringify([r.layers,r.lights,r.background]))}
function scheduleLit(){
  if(!period)return;const key=litKey();if(litCache.has(key)||litPending===key)return;litPending=key;$('busy').hidden=false;
  const id=rid,r=C.clone(room()),p=period;
  setTimeout(async()=>{try{await ensureAssets(r);const info=await baseInfo(id,r,p);const c=C.compose(env,info,r.layers||[],assetOf,r.lights,p);if(litCache.size>24)litCache.delete(litCache.keys().next().value);litCache.set(key,c)}catch(e){say(e.message,true)}
    if(litPending===key)litPending=null;$('busy').hidden=!litPending;requestDraw()},drag?400:60);
}
const dayInfo={};
async function prepareDay(){const r=room();dayInfo[rid]=await baseInfo(rid,r,0);requestDraw()}
function drawRoom(ctx,{live=false}={}){
  const r=room();ctx.clearRect(0,0,W,H);
  if(period&&!live&&!drag){const c=litCache.get(litKey());if(c){ctx.drawImage(c,0,0);return true}scheduleLit()}
  const info=dayInfo[rid];if(info)C.drawBase(ctx,info.day,info.dayTf);
  if(tab==='base'&&baseSlot&&period===baseSlot&&r.background?.periods?.[baseSlot]){const a=assetOf(r.background.periods[baseSlot]);if(a){ctx.clearRect(0,0,W,H);C.drawBase(ctx,a.image,curTf())}}
  if(r.legacy){const im=legacyImg[rid];if(im)ctx.drawImage(im,0,0,W,H);return}
  for(const o of r.layers||[])C.drawObject(ctx,o,assetOf(o.asset));
  C.drawLights(ctx,r.lights,period);
  if(period){ctx.save();ctx.globalCompositeOperation='multiply';ctx.fillStyle=['#fff','#e7c7a8','#6f7aa6','#a6a3c2'][period];ctx.globalAlpha=.6;ctx.fillRect(0,0,W,H);ctx.restore()}
}
const legacyImg={};
function poly(ctx,p,close=true){ctx.beginPath();p.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));if(close)ctx.closePath()}
// 遮擋輪廓的邊線：接洞用的來回重疊線不畫
function occEdge(ctx,p){const k=(a,b)=>a+'|'+b,seen=new Set(p.map((a,i)=>k(a,p[(i+1)%p.length])));ctx.beginPath();p.forEach((a,i)=>{const b=p[(i+1)%p.length];if(!seen.has(k(b,a))){ctx.moveTo(...a);ctx.lineTo(...b)}})}
// 真正會擋人的地方塗金色：照家具自己的圖，縫隙不塗
const tintCv=document.createElement('canvas');
function occTint(ctx,o,q){const m=C.glassMask(env,{...o,glass:false},assetOf(o.asset),q.p),x=Math.min(...q.p.map(p=>p[0])),y=Math.min(...q.p.map(p=>p[1])),t=tintCv.getContext('2d');tintCv.width=m.width;tintCv.height=m.height;t.drawImage(m,0,0);t.globalCompositeOperation='source-in';t.fillStyle='#f4bd6d';t.fillRect(0,0,m.width,m.height);ctx.save();ctx.globalAlpha=.36;ctx.drawImage(tintCv,x,y);ctx.restore()}
// 前後圖層選了一件時，只看這一件：別件的輪廓收起來、畫面變暗，這件整張畫在最上面（勾「顯示其他家具」就全部顯示）
function solo(){return tab==='depth'&&!view.others&&(selObj()||sel?.type==='add')}
function R(){return 5*W/(cv.getBoundingClientRect().width||W)}
function dot(ctx,p,r,fill,stroke='#2a2015'){ctx.beginPath();ctx.arc(p[0],p[1],r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();ctx.lineWidth=Math.max(1,r/3);ctx.strokeStyle=stroke;ctx.stroke()}
const maskCanvas=canvas(C.MW,C.MH);
function drawMask(ctx,mask,color=[40,225,125,90]){const x=maskCanvas.getContext('2d'),d=x.createImageData(C.MW,C.MH);for(let k=0;k<mask.length;k++)if(mask[k]){d.data[k*4]=color[0];d.data[k*4+1]=color[1];d.data[k*4+2]=color[2];d.data[k*4+3]=color[3]}x.putImageData(d,0,0);ctx.save();ctx.imageSmoothingEnabled=false;ctx.drawImage(maskCanvas,0,0,W,H);ctx.restore()}
function draw(){
  renderQueued=false;if(!project||!derived)return;
  g.clearRect(0,-PAD,W,CH);drawRoom(g);C.drawRoof(g,roofImg,C.roofOf(base(),room()),period);
  const r=room(),rr=R();g.lineJoin='round';
  if(view.grid){g.save();g.strokeStyle='rgba(255,255,255,.14)';g.beginPath();for(let x=0;x<W;x+=20){g.moveTo(x,0);g.lineTo(x,H)}for(let y=0;y<H;y+=20){g.moveTo(0,y);g.lineTo(W,y)}g.stroke();g.restore()}
  if(tab==='base'){
    if(showOnion&&baseImgCache.onion){g.save();g.globalAlpha=onionAlpha;g.drawImage(baseImgCache.onion,0,0,W,H);g.restore()}
    if(showFloor){const q=r.quad||base().quad;drawMask(g,C.floorMask(base(),r),[120,200,255,70]);g.save();g.lineWidth=rr/2.5;g.strokeStyle='#7fd0ff';g.setLineDash([rr*2,rr]);poly(g,q);g.stroke();g.restore();if(editQuad)q.forEach(p=>dot(g,p,rr*1.6,'#7fd0ff'))}
    const tf=curTf();if(tf&&r.background?.periods?.[baseSlot]){g.save();g.strokeStyle='#ffdcaa';g.lineWidth=rr/2.5;g.setLineDash([rr*2,rr]);g.strokeRect(tf.x,tf.y,tf.w,tf.h);g.restore();dot(g,[tf.x+tf.w,tf.y+tf.h],rr*1.5,'#ffdcaa')}
  }
  if(tab==='collision'||(view.mask&&tab==='preview')){
    if(view.mask)drawMask(g,derived.mask);
    if(view.shapes){for(const [cat,col] of [['walk','#4ed191'],['solid','#ff6676']])(r.collision?.[cat]||[]).forEach((p,i)=>{const on=sel?.type==='shape'&&sel.cat===cat&&sel.i===i;g.save();poly(g,p);g.fillStyle=col+(on?'55':'2e');g.fill();g.lineWidth=rr/(on?2:3);g.strokeStyle=col;g.stroke();g.restore();if(on)p.forEach(q=>dot(g,q,rr,'#fff'))})}
    const o=selObj();if(o&&tab==='collision'){const a=assetOf(o.asset);if(a){const cells=C.blockCells(o,a),m=new Uint8Array(C.MW*C.MH);for(const k of cells)m[k]=1;drawMask(g,m,[255,90,110,130]);
      if(o.col==='custom'){const cp=colPiece(),cv0=colSelV();(o.colPoly||[]).forEach((p,pi)=>{const w=p.map(n=>C.fromNorm(o,n)),on=pi===cp;g.save();poly(g,w);g.lineWidth=rr/(on?1.6:2.5);g.strokeStyle=on?'#ff8f5c':'#ffb0b8';g.stroke();g.restore();if(cp<0||on)w.forEach((q,i)=>{const hit=cv0?.pi===pi&&cv0.i===i;dot(g,q,hit?rr*1.3:rr,hit?'#ff8f5c':'#fff')})})}}}
  }
  if(solo()&&selObj()){const o=selObj();g.save();g.fillStyle='rgba(16,18,16,.6)';g.fillRect(0,-PAD,W,CH);g.restore();C.drawObject(g,o,assetOf(o.asset))}
  if(tab==='depth'||view.occ){
    for(const [i,o] of derived.occ.entries()){const s=sel?.type==='obj'&&derived.baked.occ[i]&&occOwner(i)===sel.id||sel?.type==='add'&&addIndex(i)===sel.i;if(!s&&solo()||s&&tool==='occRedo')continue;g.save();g.lineCap='round';poly(g,o.p);const own=s&&sel.type==='obj'&&selObj();if(own)occTint(g,own,o);else{g.fillStyle=s?'rgba(244,189,109,.32)':'rgba(244,189,109,.10)';g.fill()}occEdge(g,o.p);g.lineWidth=rr/(s?2:3.5);g.strokeStyle=o.front?'#c396ff':'#f4bd6d';g.stroke();
      if(o.depth&&!o.front&&!(s&&tool==='depthLine')){g.beginPath();o.depth.forEach(([x,y],k)=>k?g.lineTo(x,y):g.moveTo(x,y));g.lineWidth=rr/(s?1.6:3);g.strokeStyle='#77d5f0';g.stroke();if(s)o.depth.forEach(q=>dot(g,q,rr*.8,'#77d5f0'))}
      g.restore()}
    if((tab==='depth'||sel?.type==='add')&&tool!=='occRedo'){const v=occSelV(),pc=occPiece();occLoops().forEach((p,pi)=>{if(selObj()){g.save();poly(g,p);g.setLineDash([rr*1.4,rr]);g.lineWidth=rr/3;g.strokeStyle='#fff';g.stroke();g.restore()}if(pi===pc&&selObj()?.occPoly.length>1){g.save();poly(g,p);g.lineWidth=rr/1.6;g.strokeStyle='#ff8f5c';g.stroke();g.restore()}if(occDots(pi)&&tool==='select')p.forEach((q,i)=>{const on=v?.pi===pi&&v.i===i;dot(g,q,on?rr*1.3:rr,on?'#ff8f5c':'#fff')})})}
    const o=tab==='depth'&&selObj();if(o&&tool!=='occRedo'&&tool!=='glassRedo'){drawGlassGhost(o);if(o.glass==='poly')for(const w of glassPolys(o)){g.save();poly(g,w);g.fillStyle='rgba(150,230,255,.12)';g.fill();g.lineWidth=rr/2.5;g.strokeStyle='#96e6ff';g.stroke();g.restore();w.forEach(q=>dot(g,q,rr,'#fff'))}}
  }
  if(tab==='positions'||view.markers)drawMarkers(rr);
  if(tab==='lights')for(const l of r.lights||[]){const on=sel?.type==='light'&&sel.id===l.id;g.save();g.setLineDash([rr*2,rr]);g.lineWidth=rr/(on?2:3);g.strokeStyle=l.color||'#ffd68c';g.beginPath();g.ellipse(l.x,l.y,l.r,l.r*(l.flat??.55),0,0,Math.PI*2);g.stroke();g.restore();dot(g,[l.x,l.y],rr*1.4,l.color||'#ffd68c');if(on)dot(g,[l.x+l.r,l.y],rr*1.2,'#fff')}
  if(tab==='objects'){const o=selObj();if(o&&!o.hidden&&view.handles){const {c,top,rot,tilt}=handles(o);g.save();g.lineWidth=Math.max(1,rr/3);g.strokeStyle=o.locked?'#8da697':'#ffddad';g.setLineDash(o.locked?[rr,rr]:[]);poly(g,c);g.stroke();g.setLineDash([]);if(!o.locked){g.beginPath();g.moveTo(...top);g.lineTo(...rot);g.stroke();for(const p of [...c,rot])dot(g,p,rr,'#ffddad');tiltIcon(tilt,rr)}g.restore()}
    for(const [kind,map] of [['hot',r.binds?.hot],['fx',r.binds?.fx]])if(o)for(const [k,b] of Object.entries(map||{}))if(b.obj===o.id){const m=kind==='hot'?derived.baked.hot.find(h=>h.id===k):null;if(m)dot(g,[m.x,m.y],rr*1.1,'#fff2cb')}}
  if(tab==='actors'||tab==='preview')drawActors(rr);
  if(tab==='preview')drawActor();
  if(tab==='preview'&&actor.path.length){g.save();g.strokeStyle='#77d5f0';g.lineWidth=rr/2;g.setLineDash([rr*1.5,rr]);g.beginPath();g.moveTo(actor.x,actor.y);actor.path.forEach(p=>g.lineTo(...p));g.stroke();g.restore()}
  if(focusPt){const k=(performance.now()-focusPt.t)/2600;if(k>1)focusPt=null;else{g.save();g.strokeStyle='#ff5d6c';g.lineWidth=rr/1.4;for(const f of [0,.5]){const q=(k*2+f)%1;g.globalAlpha=1-q;g.beginPath();g.arc(focusPt.x,focusPt.y,rr*(3+q*16),0,Math.PI*2);g.stroke()}g.restore();requestDraw()}}
  if(draft.length||drag?.kind==='box'){g.save();g.lineWidth=rr/2.5;g.strokeStyle='#fff';g.setLineDash([rr*1.5,rr]);if(drag?.kind==='box'){const p=rectPts(drag.a,drag.b);poly(g,p);g.stroke()}else{poly(g,draft,tool!=='depthLine');g.stroke();draft.forEach(q=>dot(g,q,rr*.9,'#fff'))}g.restore()}
}
function curTf(){const r=room(),id=r.background?.periods?.[baseSlot];if(!id)return null;return r.background.tf?.[baseSlot]||{x:0,y:0,w:W,h:H}}
const baseImgCache={};
function occOwner(i){return derived.baked.occOwner?.[i]}
function addIndex(i){return i-(derived.occ.length-(room().add||[]).length)}
function markerList(){
  const b=derived.baked,out=[{key:'center',cat:'center',id:'center',kind:'x',label:'房間中心（出生點）',p:b.center,color:'#c396ff'}];
  for(const [d,v] of Object.entries(b.doors))out.push({key:'door:'+d+':x',cat:'doors',id:d,kind:'x',label:d+' 門口 → '+roomName(v.to),p:[v.x,v.y],color:'#77d5f0'},{key:'door:'+d+':sx',cat:'doors',id:d,kind:'sx',label:d+' 進房落點',p:[v.sx,v.sy],color:'#4fb6d6'});
  for(const h of b.hot)out.push({key:'hot:'+h.id+':x',cat:'hot',id:h.id,kind:'x',label:h.lab+'（展品）',p:[h.x,h.y],color:'#fff2cb'},{key:'hot:'+h.id+':a',cat:'hot',id:h.id,kind:'a',label:h.lab+'（站位）',p:[h.ax,h.ay],color:'#ffd27a'});
  for(const n of b.npc)out.push({key:'npc:'+n.id,cat:'npc',id:n.id,kind:'x',label:n.id+' 出生點',p:[n.x,n.y],color:'#ff9ecb'});
  for(const n of b.pets)out.push({key:'pets:'+n.name,cat:'pets',id:n.name,kind:'x',label:n.name+' 出生點',p:[n.x,n.y],color:'#ffb37a'});
  (b.fx||[]).forEach((f,i)=>{const fi=fxIndex(i);out.push({key:'fx:'+fi,cat:'fx',id:fi,kind:'x',label:fxLabel(base().fx[fi]),p:C.fxCenter(f).map(Math.round),color:'#9ae6b4',fx:f})});
  return out;
}
// baked.fx 會拿掉綁在已刪家具上的特效，所以要對回原始索引
function fxIndex(i){return derived.baked.fxIndex?.[i]??i}
function fxLabel(f){return ({anim:'動畫',sway:'搖擺',koi:'錦鯉',tv:'電視',arcade:'街機螢幕',film:'投影',scope:'示波器',leds:'燈號',glow:'光暈'}[f?.t]||'特效')+(f?.src?' '+f.src.split('/').pop():'')}
function drawMarkers(rr){
  for(const m of markerList()){const on=sel?.type==='marker'&&sel.key===m.key;
    if(m.cat==='fx'){const f=m.fx;g.save();g.strokeStyle='#9ae6b4';g.lineWidth=rr/(on?2:3.5);g.setLineDash([rr,rr]);if(f.poly){poly(g,f.poly);g.stroke()}else if(Array.isArray(f.r)){g.strokeRect(f.r[0],f.r[1],f.r[2]-f.r[0],f.r[3]-f.r[1])}else if(f.t==='anim')g.strokeRect(f.x,f.y,f.dw||f.w,f.dh||f.h);g.restore()}
    if(m.cat==='hot'&&m.kind==='a'){const h=derived.baked.hot.find(x=>x.id===m.id);g.save();g.strokeStyle='#ffd27a88';g.lineWidth=rr/4;g.beginPath();g.moveTo(h.x,h.y);g.lineTo(h.ax,h.ay);g.stroke();g.restore()}
    if(m.cat==='doors'&&m.kind==='sx'){const v=derived.baked.doors[m.id];g.save();g.strokeStyle='#77d5f088';g.lineWidth=rr/4;g.beginPath();g.moveTo(v.x,v.y);g.lineTo(v.sx,v.sy);g.stroke();g.restore()}
    dot(g,m.p,rr*(on?1.6:1.15),m.color,on?'#fff':'#2a2015');
  }
}
// 前後圖層：目前可以拖點的輪廓（家具自己描的 occPoly，或手畫的底圖遮擋）
const norm4=(o,p)=>C.toNorm(o,p).map(n=>Math.round(n*10000)/10000);
let occV=null;   // 選到的點 {key,pi,i}
const occKey=()=>sel?.type==='obj'?'obj:'+sel.id:sel?.type==='add'?'add:'+sel.i:'';
function occLoops(){const o=selObj();if(o)return (o.occ||'auto')!=='none'&&o.occPoly?.length?o.occPoly.map(p=>p.map(n=>C.fromNorm(o,n))):[];const a=sel?.type==='add'&&room().add?.[sel.i];return a?[a.p]:[]}
function occLoopRaw(pi){const o=selObj();return o?o.occPoly?.[pi]:room().add?.[sel.i]?.p}
function occSelV(){const p=occV?.key===occKey()&&occV.key&&occLoops()[occV.pi];return p&&p[occV.i]?occV:null}
function delOccV(){const v=occSelV();if(!v)return false;if(occLoopRaw(v.pi).length<=3){say('輪廓至少要留三個點',true);return true}mutate(()=>{occLoopRaw(v.pi).splice(v.i,1);occV=null});return true}
// 分塊：選到的是第幾塊（只有一塊時就是它；沒選回 -1）；每塊的接地線存在 o.occLine，和 occPoly 同順序
function occPiece(){const o=selObj(),n=o?.occPoly?.length||0;return n===1?0:n&&occV?.key===occKey()&&occV.pi<n?occV.pi:-1}
const occDots=pi=>{const c=occPiece();return c<0||c===pi};   // 選了一塊時只顯示那一塊的白點，才不會擠在一起
function setOccLine(o,pi,v){const l=o.occPoly.map((_,i)=>o.occLine?.[i]??null);l[pi]=v;if(l.some(Boolean))o.occLine=l;else delete o.occLine}
function delOccLoop(){const o=selObj(),pi=occPiece();if(pi>=0&&o.occPoly.length>1)mutate(()=>{const l=o.occPoly.map((_,i)=>o.occLine?.[i]??null);o.occPoly.splice(pi,1);l.splice(pi,1);if(l.some(Boolean))o.occLine=l;else delete o.occLine;occV=null})}
// 碰撞的自訂形狀：選到的點和塊 {id,pi,i}（i＝-1 表示整塊）
let colSel=null;
function colPiece(){const o=selObj(),n=o?.col==='custom'?o.colPoly?.length||0:0;return n===1?0:n&&colSel?.id===o.id&&colSel.pi<n?colSel.pi:-1}
function colSelV(){const o=selObj(),pi=colPiece();return pi>=0&&colSel?.id===o.id&&colSel.pi===pi&&o.colPoly[pi][colSel.i]?colSel:null}
function delColV(){const v=colSelV(),o=selObj();if(!v)return false;if(o.colPoly[v.pi].length<=3){say('形狀至少要留三個點',true);return true}mutate(()=>{o.colPoly[v.pi].splice(v.i,1);colSel=null});return true}
function delColLoop(){const o=selObj(),pi=colPiece();if(pi>=0&&o.colPoly.length>1)mutate(()=>{o.colPoly.splice(pi,1);colSel=null})}
function selObj(){return sel?.type==='obj'?(room().layers||[]).find(o=>o.id===sel.id)||null:null}
function handles(o){const c=C.corners(o),top=[(c[0][0]+c[1][0])/2,(c[0][1]+c[1][1])/2],cx=(c[0][0]+c[2][0])/2,cy=(c[0][1]+c[2][1])/2,dx=top[0]-cx,dy=top[1]-cy,L=Math.hypot(dx,dy)||1,rr=R()*4;
  // 傾斜圓鈕：放在沒傾斜時的下緣外面，拖的時候位置才不會跑掉；超出畫面就收進來
  const f=C.corners(C.flat(o)),bm=[(f[2][0]+f[3][0])/2,(f[2][1]+f[3][1])/2],ex=bm[0]-(f[0][0]+f[2][0])/2,ey=bm[1]-(f[0][1]+f[2][1])/2,E=Math.hypot(ex,ey)||1,k=R()*6;
  return {c,top,rot:[top[0]+dx/L*rr,top[1]+dy/L*rr],tilt:[C.clamp(bm[0]+ex/E*k,k/2,W-k/2),C.clamp(bm[1]+ey/E*k,k/2,H-k/2)]}}
function tiltIcon(p,rr){const r=rr*2.2,a=r*.62,h=r*.24;dot(g,p,r,'#2f7fd6','#fff');g.save();g.strokeStyle='#fff';g.lineWidth=rr/3;g.beginPath();for(const [x,y] of [[1,0],[-1,0],[0,1],[0,-1]]){const X=p[0]+x*a,Y=p[1]+y*a;g.moveTo(...p);g.lineTo(X,Y);g.moveTo(X-x*h+y*h,Y-y*h+x*h);g.lineTo(X,Y);g.lineTo(X-x*h-y*h,Y-y*h-x*h)}g.stroke();g.restore()}
// 角度：整數、限制在 ±75°，接近 0 就回正；0 不寫進存檔
function setTilt(o,k,v){v=Math.round(C.clamp(v,-C.TILT,C.TILT));if(Math.abs(v)<2)v=0;if(v)o[k]=v;else delete o[k]}
const actorCv=canvas(10,10),ax=actorCv.getContext('2d');
// 自己框的玻璃範圍（畫面座標）
function glassPolys(o){return (o.glassPoly||[]).map(p=>p.map(n=>C.fromNorm(o,n)))}
// 示範人物站哪裡：玻璃最多、最不會被展品擋住的位置（每個輪廓只算一次）
const ghostSpot=new WeakMap();
function glassSpot(o,a,q,w,h){
  const m=C.glassMask(env,{...o,glassSee:.5},a,q.p),d=m.getContext('2d').getImageData(0,0,m.width,m.height).data,W0=m.width,H0=m.height,see=(x,y)=>{const v=d[(y*W0+x)*4+3];return v>=4&&v<=110?1:0};
  let best=-1,at=[0,0];const X=Math.max(1,W0-w),Y=Math.max(1,H0-h);
  for(let y=0;y<Y;y+=8)for(let x=0;x<X;x+=8){let n=0;for(let j=2;j<h;j+=6)for(let i=2;i<w;i+=6)if(x+i<W0&&y+j<H0)n+=see(Math.floor(x+i),Math.floor(y+j));if(n>best){best=n;at=[x,y]}}
  return [Math.round(q.b[0]+at[0]),Math.round(q.b[1]+at[1])];
}
// 前後圖層：選到有玻璃的家具時，在玻璃後面放一個示範人物，調透明度馬上看得到
function drawGlassGhost(o){
  const a=assetOf(o.asset),me=project.actors?.[A.PLAYER];if(!a||!me||!view.ghost||o.hidden)return;
  const q=derived.occ.map((v,i)=>[v,occOwner(i)]).filter(([v,id])=>v.glass&&id===o.id).map(v=>v[0]).sort((x,y)=>(y.b[2]-y.b[0])*(y.b[3]-y.b[1])-(x.b[2]-x.b[0])*(x.b[3]-x.b[1]))[0],sp=q&&poseImg(A.PLAYER,{dir:'down',moving:false,ms:0,speed:me.speed});if(!sp)return;
  const h=sp.h*.5*(me.scale||1),w=sp.im.naturalWidth*h/sp.im.naturalHeight,own=o.glass==='poly'&&glassPolys(o)[0];let x,y;
  if(own){const xs=own.map(p=>p[0]),ys=own.map(p=>p[1]);x=Math.round((Math.min(...xs)+Math.max(...xs)-w)/2);y=Math.round((Math.min(...ys)+Math.max(...ys)-h)/2)}
  else{let s=ghostSpot.get(q.p);if(!s)ghostSpot.set(q.p,s=glassSpot(o,a,q,w,h));[x,y]=s}
  actorCv.width=Math.ceil(w);actorCv.height=Math.ceil(h);ax.drawImage(sp.im,0,0,w,h);ax.globalCompositeOperation='destination-out';ax.drawImage(C.glassMask(env,o,a,q.p),q.b[0]-x,q.b[1]-y);ax.globalCompositeOperation='source-over';
  g.drawImage(actorCv,x,y);
}
function drawActor(){
  const me=project.actors?.[A.PLAYER],sp=me&&poseImg(A.PLAYER,{dir:actor.dir||'down',moving:!!actor.moving,ms:actor.ms||0,speed:me.speed});if(!sp)return;
  const h=sp.h*.5*(me.scale||1),w=sp.im.naturalWidth*h/sp.im.naturalHeight,b=[Math.floor(actor.x-w/2-18),Math.floor(actor.y-h-24),Math.ceil(actor.x+w/2+18),Math.ceil(actor.y+18)],bob=actor.moving&&!sp.frames?Math.abs(Math.sin(actor.ms/110))*7:0;
  const occ=derived.occ.filter(o=>MuseumDepth.occludes(o,actor,b));
  g.save();g.fillStyle='rgba(0,0,0,.25)';g.beginPath();g.ellipse(actor.x,actor.y,16,6,0,0,Math.PI*2);g.fill();g.restore();
  const bw=b[2]-b[0],bh=b[3]-b[1];actorCv.width=bw;actorCv.height=bh;ax.clearRect(0,0,bw,bh);ax.save();ax.translate(actor.x-b[0],actor.y-bob-b[1]);if(sp.flip)ax.scale(-1,1);ax.drawImage(sp.im,-w/2,-h+6,w,h);ax.restore();
  if(occ.length){ax.save();ax.translate(-b[0],-b[1]);ax.globalCompositeOperation='destination-out';for(const o of occ){const own=(room().layers||[]).find(q=>q.id===occOwner(derived.occ.indexOf(o)));if(own){ax.drawImage(C.glassMask(env,own,assetOf(own.asset),o.p),o.b[0],o.b[1]);continue}ax.beginPath();o.p.forEach(([x,y],i)=>i?ax.lineTo(x,y):ax.moveTo(x,y));ax.closePath();ax.fill()}ax.restore()}
  g.drawImage(actorCv,b[0],b[1]);
}

/* ================= 分頁、工具列、左側面板、屬性 ================= */
const TABS={
  base:{title:'底圖',hint:'每個時段可以換一張空房底圖。只換白天時，其他時段會先自動調色。可以疊上原本的底圖對位，也能調整地板的四個角。',legend:[['#7fd0ff','地板範圍']]},
  objects:{title:'擺物件',hint:'點家具拖曳移動，角點縮放，上方圓點旋轉，下方藍色圓鈕 3D 傾斜。從左邊素材庫點一下或拖進畫面就能新增。',legend:[]},
  lights:{title:'光源',hint:'在傍晚、晚上、凌晨會亮的局部光（檯燈、窗光）。選「＋放一盞燈」再點畫面。',legend:[]},
  collision:{title:'碰撞',hint:'綠色是可以走的地方。點家具可以看它擋住的範圍（紅色），在右邊改擋路方式；也可以手動加阻擋區或通行區。',legend:[['#68d49c','可走'],['#ff7883','阻擋區'],['#4ed191','通行區']]},
  depth:{title:'前後圖層',hint:'金色是家具輪廓，人物腳底在青色接地線後面時會被家具擋住。點一件家具就只看那一件，可以改遮擋方式、自己描輪廓或重畫接地線；要換別件，點它或從左邊清單選。',legend:[['#f4bd6d','家具輪廓'],['#77d5f0','接地線'],['#c396ff','永遠在前面']]},
  positions:{title:'門與位置',hint:'拖曳圓點調整門口、進房落點、展品、站位、出生點與特效位置。綁在家具上的互動點會跟著家具走。',legend:[['#77d5f0','門'],['#fff2cb','展品'],['#ffd27a','站位'],['#9ae6b4','特效'],['#c396ff','中心']]},
  actors:{title:'人物',hint:'左邊選角色，右邊排時間表（台北時間）。上方拖時間看幾點每間房有誰。選到的時段在這間房時，可以直接在畫面上拖站位、畫閒晃範圍或點出路線。',legend:[['#ff9ecb','站位'],['#9ae6b4','閒晃範圍'],['#77d5f0','路線']]},
  music:{title:'音樂',hint:'左邊選房間或曲子。每間房可以指定一首歌，也能讓傍晚、晚上、凌晨換別首；內建的合成曲可以調速度、調性、樂器音量，或複製成新歌；也可以上傳 mp3／m4a／ogg 循環播放。按「▶ 試聽」聽目前時段。',legend:[]},
  texts:{title:'文字',hint:'遊戲裡所有的文字：房間和展品名稱、對話、角色台詞、按鈕與提示。改完右邊會預覽對話框。⟨1⟩ 這類記號是程式會自動填入的內容，請保留。',legend:[]},
  layout:{title:'全館配置',hint:'滾輪縮放，拖空白處移動畫面。點一間房選取，點兩下進去編輯。',legend:[['#68d49c','走得通'],['#ff5d6c','沒有門'],['#ff6bd6','對齊線']]},
  arcade:{title:'街機',hint:'換掉街機廳六款小遊戲的圖。點一格換圖，右邊會馬上看到；沒換的格子沿用現在的圖。',legend:[['#77d5f0','遊戲裡預留的大小']]},
  ticket:{title:'電子門票',hint:'點門票上的元件直接拖曳，右下角的方塊可以縮放，方向鍵微調。暱稱、日期、票號會自動帶入。',legend:[['#77d5f0','選取'],['#ff6bd6','對齊線']]},
  guide:{title:'樓層導覽',hint:'點地圖上的房間，在右邊改介紹、圖片和展品。房間的位置和路線會跟著「🗺 全館配置」。',legend:[]},
  preview:{title:'試走',hint:'點地板讓人物走過去，或用 WASD／方向鍵。想看真正的遊戲畫面，按上方「📱 手機預覽」。',legend:[]}
};
function setTab(t){if(!tabAllowed(t))t='objects';if(tab==='music'&&t!=='music')MA()?.stop();if(t==='actors'&&tab!=='actors'&&!actSel)actSel={id:Object.keys(project.actors).find(k=>k!==A.PLAYER),slot:0};if(t==='texts'&&tab!=='texts')tv.room=rid;tab=t;const tx=['texts','arcade','layout','ticket','guide'].includes(t);if(t==='guide'){gd.room=rid;gd.floor=BASE[rid].floor}$('textPane').replaceChildren();$('textPane').classList.remove('lay-pane','pr-pane');document.body.classList.toggle('lay-mode',t==='layout');if(t==='layout'){lay.floor=BASE[rid].floor;lay.view=null;setTimeout(layLoad)}if(t==='arcade')agStart(true);$('viewport').hidden=tx;document.querySelector('.zoom').hidden=tx&&t!=='layout';$('textPane').hidden=!tx;sel=null;draft=[];drag=null;tool=t==='preview'?'walk':'select';document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('active',b.dataset.tab===t));if(t==='lights'&&!period)setPeriod(2);refresh()}
// 前後圖層裡的玻璃設定：怎麼判斷玻璃、自己框範圍、透明度
function glassPanel(s,o){
  const a=assetOf(o.asset),see=C.hasGlass({...o,glass:undefined},a),cur=tool==='glassRedo'?'poly':o.glass===undefined?'auto':o.glass==='poly'?'poly':o.glass?'on':'off';
  s.append(el('p','人物站在後面時，透過玻璃看得到嗎：','sub'),choice([['auto','自動（'+(see?'有玻璃':'沒玻璃')+'）'],['on','透出人物'],['poly','自己框範圍'],['off','整件擋住']],cur,v=>{
    if(v==='poly')return setTool('glassRedo');mutate(()=>{if(v==='auto')delete o.glass;else o.glass=v==='on'});if(tool==='glassRedo')setTool('select')}));
  if(tool==='glassRedo'){s.append(el('p','從第一點開始框，舊的框不會帶進來。至少三點，點回起點或按「完成」；按「取消」就維持原本的設定。','sub'));return}
  if(cur==='poly')s.append(el('p','框起來的地方會透出後面的人物，實心的圖也可以；框外整件擋住。拖曳白點改形狀，雙擊邊線加頂點。框會跟著家具移動、縮放和傾斜。','sub'),btn('＋ 多框一塊',()=>setTool('glassPoly')));
  else s.append(el('p','依素材本身的透明度。圖是實心的，或只想讓一部分透出人物，就用「自己框範圍」。','sub'));
  if(!C.hasGlass(o,a))return;
  s.append(range('玻璃透明度 %',Math.round((o.glassSee??C.GLASS_SEE)*100),v=>mutate(()=>{if(v===Math.round(C.GLASS_SEE*100))delete o.glassSee;else o.glassSee=v/100}),0,100,5),el('p','數字越大，後面的人越清楚；0% 就是素材原本的透明度。預設 '+C.GLASS_SEE*100+'%。','sub'));
  if(o.glassSee!==undefined)s.append(btn('改回預設',()=>mutate(()=>delete o.glassSee)));
  s.append(btn(view.ghost?'✓ 顯示示範人物':'顯示示範人物',()=>{view.ghost=!view.ghost;refresh()}));
}
// 「自己描／自己畫／自己框範圍」都從零開始（occRedo／depthLine／glassRedo）：畫的時候先藏起舊的描點，按完成才換掉，按取消就還是原本的
function setTool(t){tool=t;draft=[];drag=null;refresh()}
function toolbar(){
  const tb=$('toolbar');tb.replaceChildren();if(tab==='texts')return textToolbar(tb);if(tab==='actors')return actorToolbar(tb);if(tab==='music')return musicToolbar(tb);if(tab==='arcade')return arcadeToolbar(tb);if(tab==='layout')return layoutToolbar(tb);if(tab==='ticket')return ticketToolbar(tb);if(tab==='guide')return guideToolbar(tb);const T=(id,label,cls='')=>{const b=btn(label,()=>setTool(id),'tool small'+(tool===id?' active':'')+(cls?' '+cls:''));return b};
  const sep=()=>el('span',null,'sep');
  if(tab==='objects'){tb.append(T('select','↖ 選取'),sep(),btn('↔ 水平鏡像',()=>editObj(o=>o.flipX=!o.flipX)),btn('↕ 垂直鏡像',()=>editObj(o=>o.flipY=!o.flipY)),btn('↶ 轉 90°',()=>editObj(o=>o.rotation=(o.rotation+270)%360)),btn('▣ 裁切',openCrop),btn('＋ 複製',duplicate),btn('刪除',removeObj,'small danger'),sep(),btn('套用其他房間配置…',applyRoomDialog))}
  if(tab==='base'){tb.append(btn(editQuad?'✓ 調整地板四個角中':'調整地板四個角',()=>{editQuad=!editQuad;refresh()},'small'+(editQuad?' active':'')),lbl('顯示地板範圍',showFloor,v=>{showFloor=v;requestDraw()}),lbl('疊上原本底圖',showOnion,v=>{showOnion=v;loadOnion()}),(()=>{const i=el('input');i.type='range';i.min=.1;i.max=.9;i.step=.05;i.value=onionAlpha;i.style.width='110px';i.oninput=()=>{onionAlpha=+i.value;requestDraw()};return i})())}
  if(tab==='lights')tb.append(T('select','↖ 選取'),T('addLight','＋ 放一盞燈'));
  if(tab==='collision'){tb.append(T('select','↖ 選取'),sep(),T('solid','＋ 阻擋區'),T('walk','＋ 通行區'),drawStyleBtns(),sep(),lbl('可走範圍',view.mask,v=>{view.mask=v;requestDraw()}),lbl('手畫區域',view.shapes,v=>{view.shapes=v;requestDraw()}))}
  if(tab==='depth'){tb.append(T('select','↖ 選取'),sep(),T('occ','＋ 底圖遮擋'),T('front','＋ 固定前景'),drawStyleBtns(),sep(),lbl('顯示其他家具',view.others,v=>{view.others=v;requestDraw()}))}
  if(tab==='positions')tb.append(lbl('顯示遮擋',view.occ,v=>{view.occ=v;requestDraw()}));
  if(tab==='preview'){tb.append(T('walk','點擊移動'),T('place','放置人物'),btn('回到中心',()=>{const p=derived.nav.safePoint(...derived.baked.center);if(p){actor.x=p[0];actor.y=p[1];actor.path=[];requestDraw()}}),sep(),lbl('可走範圍',view.mask,v=>{view.mask=v;requestDraw()}),lbl('遮擋輪廓',view.occ,v=>{view.occ=v;requestDraw()}),lbl('門與位置',view.markers,v=>{view.markers=v;requestDraw()}))}
  tb.append(el('span',null,'grow'),lbl('格線',view.grid,v=>{view.grid=v;requestDraw()}));
}
function drawStyleBtns(){const d=el('span',null,'row');d.append(btn('矩形框',()=>{drawStyle='rect';draft=[];refresh()},'small'+(drawStyle==='rect'?' active':'')),btn('多邊形',()=>{drawStyle='poly';draft=[];refresh()},'small'+(drawStyle==='poly'?' active':'')));return d}
function lbl(text,v,fn){const l=el('label',null,'row'),i=el('input');i.type='checkbox';i.checked=v;i.onchange=()=>fn(i.checked);l.append(i,document.createTextNode(text));l.style.fontSize='12px';return l}
// 家具遮擋輪廓：自動／自己描（o.occPoly，正規化座標，跟著家具移動、縮放、旋轉）
function outlinePanel(s,o){
  const own=!!o.occPoly?.length;
  s.append(el('p','遮擋輪廓（人物會被蓋住的範圍，不會改家具圖片）：','sub'),choice([[false,'自動'],[true,'自己描']],own||tool==='occRedo',v=>{if(v)return setTool('occRedo');if(!own)return tool==='occRedo'&&setTool('select');occV=null;mutate(()=>{delete o.occPoly;delete o.occLine});setTool('select')}));
  if(tool==='occRedo'){s.append(el('p','從第一點開始點，舊的描點不會帶進來。至少三點，點回起點或按「完成」；按「取消」就維持原本的輪廓。','sub'));return}
  if(!own)return;
  const n=o.occPoly.length,pi=occPiece();
  s.append(el('p','只有這件家具自己的圖會擋人，框到旁邊或別的圖層也不會算進去（白色虛線是你描的框，金色是真正會擋人的範圍）。拖曳框內移動整塊，拖曳白點改形狀，雙擊邊線加點，點一下白點再按「刪除這個點」或 Delete。輪廓會跟著家具走。一張圖裡有好幾件東西（沙發、桌子、椅子）時，每件描成一塊，前後才會分開算。','sub'));
  if(n>1)s.append(el('p','選一塊（也可以直接點畫面上的那一塊）：','sub'),choice(o.occPoly.map((_,i)=>[i,'第 '+(i+1)+' 塊']),pi,v=>{occV={key:occKey(),pi:v,i:-1};refresh()}));
  if(pi>=0){
    if((o.occ||'auto')==='auto'){const l=o.occLine?.[pi]||null,mode=Array.isArray(l)?'draw':l||'all';
      s.append(el('p',(n>1?'第 '+(pi+1)+' 塊的':'')+'接地線（人物腳底在青色線後面時會被擋住）：','sub'),choice([['own','這塊的下緣'],['draw',mode==='draw'?'重畫':'自己畫'],['all','整件家具的']],mode,v=>{if(v==='draw')setTool('depthLine');else mutate(()=>setOccLine(o,pi,v==='own'?'own':null))}))}
    if(occSelV())s.append(btn('刪除這個點',delOccV,'small'));
    if(n>1)s.append(btn('重描這一塊',()=>setTool('occPiece')),btn('刪除這一塊',delOccLoop,'small danger'))}
  s.append(btn('＋ 多描一塊',()=>setTool('occPoly')),btn('從自動輪廓開始改',()=>{occV=null;mutate(()=>{o.occPoly=C.autoOccPoly(o,assetOf(o.asset));delete o.occLine})}));
  s.append(el('p','描好後，到「碰撞」按「依描好的每一塊產生」，塊和塊中間就走得進去。','sub'));
}
function guidance(){
  const info=TABS[tab];$('opTitle').textContent=tool==='select'||tool==='walk'?info.title:{solid:'新增阻擋區',walk:'新增通行區',occ:'新增底圖遮擋',front:'新增固定前景',depthLine:'畫接地線',occPoly:'多描一塊輪廓',occRedo:'重描輪廓',occPiece:'重描這一塊',colRedo:'重畫碰撞',addLight:'放一盞燈',place:'放置人物',colPoly:'畫自訂碰撞',glassPoly:'框玻璃範圍',glassRedo:'框玻璃範圍'}[tool]||info.title;
  $('hint').textContent=['solid','walk','occ','front','colPoly','occPoly','occRedo','occPiece','colRedo','glassPoly','glassRedo'].includes(tool)?(drawStyle==='rect'&&['solid','walk','occ','front'].includes(tool)?'按住拖曳出矩形，放開完成。':'逐點點出輪廓，點回起點或按「完成」。'):tool==='depthLine'?'從零開始，沿著貼地的邊由左到右點，至少兩點，再按「完成」。':info.hint;
  const da=$('drawActions');da.replaceChildren();if(draft.length||['depthLine','colPoly','occPoly','occRedo','occPiece','colRedo','glassPoly','glassRedo'].includes(tool)||(drawStyle==='poly'&&['solid','walk','occ','front'].includes(tool)))da.append(btn('上一步',()=>{draft.pop();refresh()}),btn('完成',finishDraft,'small primary'),btn('取消',()=>setTool('select')));
  const lg=$('legend');lg.replaceChildren();for(const [c,t] of info.legend){const s=el('span'),d=el('i',null,'sw');d.style.background=c;s.append(d,document.createTextNode(t));lg.append(s)}
  if(tab==='music'){$('roomStat').textContent=`${roomLabel(rid)}・${C.PERIODS[period]}：♪ ${songName(roomSong(rid,period))}`;return}
  if(tab==='actors'){const n=actorsAt(rid).length;$('roomStat').textContent=`${clockLabel()} 這間房有 ${n} 位`;return}
  if(tab==='layout'){$('roomStat').textContent=lay.floor+'F・'+(lay.sel?roomLabel(lay.sel):layIds().length+' 間房');return}
  if(tab==='ticket'){$('roomStat').textContent=tkDoc().els.length+' 個元件・'+tkDoc().colors.length+' 種配色・'+tkDoc().avatars.filter(a=>!a.hide).length+' 個頭像';return}
  if(tab==='guide'){$('roomStat').textContent='改過 '+Object.keys(gdCfg().rooms).length+' 間房';return}
  if(tab==='arcade'){$('roomStat').textContent=agGame().name+'・共 '+agSlots().length+' 格';return}
  if(tab==='texts'){$('roomStat').textContent=`共 ${CATALOG?.items.length||0} 句・改過 ${Object.keys(project.texts||{}).length} 句`;return}
  const r=room();$('roomStat').textContent=(evt?'🎉 '+(project.events[evt]?.name||'節慶')+'・':'')+(r.legacy?'素材未齊，暫時只能檢視':`${(r.layers||[]).length} 件家具 · ${(r.lights||[]).length} 盞燈 · ${derived.occ.length} 個遮擋`);
  cv.dataset.cursor=['select'].includes(tool)?'move':'draw';
}
function refresh(){if(!project||!derived)return;toolbar();guidance();renderLeft();if(tab==='texts')renderTexts();if(tab==='arcade')renderArcade();if(tab==='ticket')renderTicketPane();if(tab==='guide')renderGuidePane();if(tab==='layout'){layPane();requestLay()}renderInspector();runValidation();$('undo').disabled=!history.length;$('redo').disabled=!future.length;requestDraw()}

/* ---------- 左側面板 ---------- */
function renderLeft(){
  const L=$('left');L.replaceChildren();const r=room();if(tab==='texts')return textLeft(L);if(tab==='actors')return actorLeft(L);if(tab==='music')return musicLeft(L);if(tab==='arcade')return arcadeLeft(L);if(tab==='layout')return layoutLeft(L);if(tab==='ticket')return ticketLeft(L);if(tab==='guide')return guideLeft(L);
  if(r.legacy){L.append(el('div','這間房的家具素材檔還沒上傳到 repo，暫時沿用現在遊戲裡的房間，只能檢視。補上素材後就能編輯。','banner'));return}
  if(tab==='objects'){L.append(libraryPanel(),layersPanel())}
  else if(tab==='base')L.append(basePanel());
  else if(tab==='lights'){const list=el('div',null,'list');for(const l of r.lights||[]){const b=btn('',()=>{sel={type:'light',id:l.id};refresh()},'item'+(sel?.id===l.id?' active':''));const d=el('i',null,'sw');d.style.background=l.color;b.append(d,el('span',l.name||'燈'),el('small','半徑 '+Math.round(l.r)));list.append(b)}
    if(!(r.lights||[]).length)list.append(el('p','還沒有燈。按上方「＋ 放一盞燈」再點畫面。','sub'));L.append(section('光源',list))}
  else if(tab==='collision'||tab==='depth'){const list=el('div',null,'list');
    for(const o of [...(r.layers||[])].reverse()){const tagTxt=tab==='collision'?{auto:'自動底座',full:'整個輪廓',none:'不擋路',custom:'自訂'}[o.col||'auto']:{auto:'自動',front:'永遠在前',none:'不遮擋'}[o.occ||'auto'];
      const b=btn('',()=>{if(sel?.id!==o.id)setTool('select');sel={type:'obj',id:o.id};refresh()},'item'+(sel?.id===o.id?' active':'')+(o.hidden?' dim':''));b.append(thumb(assetOf(o.asset)),el('span',o.name),el('small',tagTxt));list.append(b)}
    L.append(section('家具',list));
    const list2=el('div',null,'list');
    if(tab==='collision')for(const cat of ['solid','walk'])(r.collision?.[cat]||[]).forEach((p,i)=>{const b=btn((cat==='solid'?'阻擋區 ':'通行區 ')+(i+1),()=>{sel={type:'shape',cat,i};refresh()},'item'+(sel?.type==='shape'&&sel.cat===cat&&sel.i===i?' active':''));list2.append(b)});
    else (r.add||[]).forEach((a,i)=>list2.append(btn((a.name||(a.front?'固定前景 ':'底圖遮擋 ')+(i+1)),()=>{sel={type:'add',i};refresh()},'item'+(sel?.type==='add'&&sel.i===i?' active':''))));
    if(!list2.children.length)list2.append(el('p',tab==='collision'?'沒有手畫區域。':'沒有手畫遮擋（畫在底圖上的柱子、欄杆可以用這個）。','sub'));
    L.append(section(tab==='collision'?'手畫區域':'手畫遮擋',list2));
  }
  else if(tab==='positions'){const list=el('div',null,'list');for(const m of markerList()){const b=btn('',()=>{sel={type:'marker',key:m.key};refresh()},'item'+(sel?.key===m.key?' active':''));const d=el('i',null,'sw');d.style.background=m.color;b.append(d,el('span',m.label));const bd=bindingOf(m);if(bd)b.append(el('small','🔗'));list.append(b)}L.append(section('位置',list))}
  else if(tab==='preview')L.append(section('試走',card('怎麼用','點地板，人物會用遊戲的尋路走過去；WASD／方向鍵可以直接走。人物走到家具後面時會被擋住，可以檢查前後圖層。'),card('真正的遊戲','上方「📱 手機預覽」會用目前的草稿開一個真正的遊戲畫面，有搖桿、按鈕、對話框。')));
}
function thumb(a,w=34,h=28){const c=canvas(w*2,h*2);if(a){const x=c.getContext('2d'),[sx,sy,sw,sh]=a.rect,s=Math.min((c.width-4)/sw,(c.height-4)/sh);x.drawImage(a.image,sx,sy,sw,sh,(c.width-sw*s)/2,(c.height-sh*s)/2,sw*s,sh*s)}return c}
let libRoom='all',libQuery='',libCat='';
const isBaseUpload=id=>Object.values(project.rooms).some(r=>(r.background?.periods||[]).includes(id))||Object.values(project.actors||{}).some(a=>A.uploads(a).includes(id))||FA.artUploads(project.arcade).includes(id)||PR.uploads(project.ticket,project.guide).includes(id);
/* 共用素材庫：所有房間的家具＋上傳的圖，名稱、分類、收藏存在 scene.json 的 lib（{素材id:{n:名稱,c:分類,s:1}}） */
const LIB_CATS=[['furn','🪑 傢俱'],['plant','🌿 植物'],['deco','🖼 裝飾'],['light','💡 燈'],['fest','🎄 節慶'],['other','📦 未分類']];
function guessCat(n=''){if(/聖誕|禮物|雪人|南瓜|彩帶|拉炮|鞭炮|春聯|紅包|年糕/.test(n))return 'fest';if(/燈|燭|lamp|light/i.test(n))return 'light';if(/植|盆|花|樹|草|藤|葉|竹|仙人掌|多肉|plant/i.test(n))return 'plant';
  if(/椅|桌|櫃|床|沙發|架|凳|几|箱|台|chair|table|sofa|shelf|bed|desk|cabinet/i.test(n))return 'furn';return /^物件 \d+$|^Gemini_|^\d+$/.test(n)?'other':'deco'}
const libMeta=id=>project.lib?.[id]||{};
const libName=id=>libMeta(id).n||assetOf(id)?.name||project.uploads?.[id]?.name||id;
const libCatOf=id=>libMeta(id).c||guessCat(assetOf(id)?.name||project.uploads?.[id]?.name);
function setLib(id,fn){mutate(()=>{project.lib??={};const m={...(project.lib[id]||{})};fn(m);for(const k of Object.keys(m))if(m[k]==null||m[k]==='')delete m[k];if(Object.keys(m).length)project.lib[id]=m;else delete project.lib[id]})}
function libEdit(id){const a=assetOf(id),orig=a?.name||project.uploads?.[id]?.name||id,name=el('input'),cat=el('select');name.value=libName(id);name.maxLength=30;
  for(const [v,t] of LIB_CATS){const o=el('option',t);o.value=v;cat.append(o)}cat.value=libCatOf(id);
  const l1=el('label','名稱（原本：'+orig+'）','field');l1.append(name);const l2=el('label','分類','field');l2.append(cat);const pv=thumb(a,120,90);pv.className='lib-pv';
  roomDialog('素材：'+libName(id),[pv,l1,l2,el('p','改名只影響素材庫裡看到的名字和之後新放的家具；已經擺好的家具名稱不變。','sub')],()=>{const n=name.value.trim();setLib(id,m=>{m.n=n&&n!==orig?n:null;m.c=cat.value!==guessCat(orig)?cat.value:null})})}
function libraryPanel(){
  const s=section('共用素材庫');
  const sel2=el('select');const opt=(v,t)=>{const o=el('option',t);o.value=v;sel2.append(o)};opt('all','全部房間的素材');opt('star','⭐ 收藏');for(const [id,n,f] of ROOMS)opt(id,f+'F · '+roomLabel(id));opt('uploads','自訂上傳素材');sel2.value=libRoom;sel2.onchange=()=>{libRoom=sel2.value;fillLib()};
  const q=el('input');q.type='search';q.placeholder='搜尋名稱、分類、房間';q.value=libQuery;q.oninput=()=>{libQuery=q.value;fillLib()};
  const cats=el('div',null,'lib-cats');const grid=el('div',null,'assets');
  const up=btn('＋ 匯入圖片',()=>$('fileImage').click(),'small primary');
  s.append(up,lbl('自動去除綠幕（#00FF00）',greenKey,v=>greenKey=v),sel2,q,cats,grid);
  let all=null;
  async function load(){const want=libRoom==='uploads'?[]:libRoom==='all'||libRoom==='star'?roomIds:[libRoom];let n=0;
    const ups=libRoom==='all'||libRoom==='star'||libRoom==='uploads'?Object.keys(project.uploads||{}).filter(id=>!isBaseUpload(id)):[];
    const out=[];
    await Promise.all(want.map(r=>loadPack(r).then(pk=>{n++;grid.firstChild&&(grid.firstChild.textContent='載入中… '+n+'/'+want.length);for(const o of pk.objects)out.push({id:o.id,room:r})}).catch(()=>{})));
    for(const id of ups){const a=await loadUpload(id).catch(()=>null);if(a)out.push({id,room:'uploads'})}
    const ix=r=>{const i=roomIds.indexOf(r);return i<0?999:i};out.sort((x,y)=>ix(x.room)-ix(y.room));return out}
  async function fillLib(){grid.replaceChildren(el('p','載入中…','sub'));cats.replaceChildren();
    try{all=await load()}catch(e){grid.replaceChildren(el('p',e.message,'sub'));return}
    let list=all.filter(x=>assetOf(x.id));if(libRoom==='star')list=list.filter(x=>libMeta(x.id).s);
    const Q=libQuery.trim().toLowerCase();if(Q)list=list.filter(x=>[libName(x.id),assetOf(x.id)?.name,x.room==='uploads'?'上傳':roomLabel(x.room),LIB_CATS.find(c=>c[0]===libCatOf(x.id))?.[1]].join(' ').toLowerCase().includes(Q));
    const cnt={};for(const x of list)cnt[libCatOf(x.id)]=(cnt[libCatOf(x.id)]||0)+1;
    cats.append(btn('全部 '+list.length,()=>{libCat='';fillLib()},'tiny'+(!libCat?' on':'')));for(const [v,t] of LIB_CATS)if(cnt[v])cats.append(btn(t+' '+cnt[v],()=>{libCat=libCat===v?'':v;fillLib()},'tiny'+(libCat===v?' on':'')));
    if(libCat)list=list.filter(x=>libCatOf(x.id)===libCat);
    list.sort((x,y)=>(libMeta(y.id).s?1:0)-(libMeta(x.id).s?1:0));
    grid.replaceChildren();
    for(const {id,room:r} of list.slice(0,400)){const a=assetOf(id),b=btn('',()=>addAsset(id),'asset');b.title=libName(id)+'（'+(r==='uploads'?'上傳':roomLabel(r))+'）點一下加入，或拖進畫面';b.draggable=true;b.ondragstart=e=>e.dataTransfer.setData('text/x-museum-asset',id);
      const st=el('span',libMeta(id).s?'★':'☆','lib-star'+(libMeta(id).s?' on':''));st.title=libMeta(id).s?'取消收藏':'收藏';st.onclick=e=>{e.stopPropagation();setLib(id,m=>m.s=m.s?null:1)};
      const ed=el('span','✎','lib-edit');ed.title='改名、改分類';ed.onclick=e=>{e.stopPropagation();libEdit(id)};
      b.append(thumb(a,68,52),el('span',libName(id)),st,ed);if(libRoom==='all'||libRoom==='star')b.append(el('small',r==='uploads'?'上傳':roomLabel(r),'lib-room'));grid.append(b)}
    if(list.length>400)grid.append(el('p','只顯示前 400 個，請用搜尋或分類縮小範圍。','sub'));
    if(!list.length)grid.append(el('p',libRoom==='star'?'還沒有收藏。在素材上按 ☆ 收藏。':'沒有符合的素材。','sub'))}
  fillLib();return s;
}
function layersPanel(){
  const r=room(),list=el('div',null,'list');
  for(const o of [...(r.layers||[])].reverse()){const row=el('div',null,'layer-row'),b=btn('',()=>{sel={type:'obj',id:o.id};refresh()},'item'+(sel?.id===o.id?' active':'')+(o.hidden?' dim':''));b.append(thumb(assetOf(o.asset)),el('span',o.name));
    const eye=btn(o.hidden?'隱':'顯',()=>mutate(()=>o.hidden=!o.hidden),'tiny'+(o.hidden?' on':''));eye.title=o.hidden?'顯示':'隱藏';const lk=btn(o.locked?'🔒':'🔓',()=>mutate(()=>o.locked=!o.locked),'tiny'+(o.locked?' on':''));lk.title=o.locked?'解除鎖定':'鎖定';row.append(b,eye,lk);list.append(row)}
  if(!(r.layers||[]).length)list.append(el('p','這間房還沒有家具。可以從素材庫加，或用上方「套用其他房間配置」。','sub'));
  const s=section('圖層（上面的在最前）',list);const ord=el('div',null,'grid4');ord.append(btn('置頂',()=>reorder('front')),btn('上移',()=>reorder('up')),btn('下移',()=>reorder('down')),btn('置底',()=>reorder('back')));s.insertBefore(ord,list);return s;
}
function basePanel(){
  const r=room(),wrap=el('div'),grid=el('div',null,'grid2');
  for(const p of [0,1,2,3]){const id=r.background?.periods?.[p],s=el('div',null,'slot'+(baseSlot===p?' active':'')),c=canvas(300,200);s.append(el('strong',C.PERIODS[p]),c);
    const mode=id?'自訂底圖':p&&r.background?.periods?.[0]?'自動調色（依白天）':'原本的底圖';s.append(el('small',mode));
    (async()=>{try{const info=await baseInfo(rid,r,p);const x=c.getContext('2d');if(p&&!id&&info.tintOnly){const t=canvas(W,H),tx=t.getContext('2d');C.drawBase(tx,info.day,info.dayTf);const d=tx.getImageData(0,0,W,H);C.applyLut(d.data,info.lut);tx.putImageData(d,0,0);x.drawImage(t,0,0,300,200)}else{const t=canvas(W,H);C.drawBase(t.getContext('2d'),p?info.periodImg:info.day,p?info.periodTf:info.dayTf);x.drawImage(t,0,0,300,200)}}catch(e){}})();
    const row=el('div',null,'row');row.append(btn('換圖',()=>{baseSlot=p;setPeriod(p);$('fileBase').click()}),btn('調整',()=>{baseSlot=p;setPeriod(p);refresh()},'small'+(baseSlot===p?' active':'')));if(id)row.append(btn('還原',()=>mutate(()=>{r.background.periods[p]=null;if(r.background.tf)r.background.tf[p]=null}),'small danger'));s.append(row);grid.append(s)}
  wrap.append(section('四個時段的底圖',grid,el('p','底圖要是同一個角度的空房間（沒有家具）。換了白天、沒換其他時段時，傍晚／晚上／凌晨會用原本底圖的色調自動調色。','sub')));
  const knock=lbl('匯入時去掉房間外的底色（讓房間能接在一起）',baseKnock,v=>baseKnock=v);
  wrap.append(section('匯入設定',knock));
  const q=section('地板範圍',el('p',r.quad?'目前用四個角圍出地板（再扣掉家具）。':'目前用原本房間的地板範圍。換了底圖、地板形狀不一樣時，按上方「調整地板四個角」。','sub'));
  if(r.quad)q.append(btn('改回原本的地板範圍',()=>mutate(()=>delete r.quad),'small danger'));wrap.append(q);
  return wrap;
}
let baseKnock=true;

/* ---------- 右側屬性 ---------- */
function renderInspector(){
  const box=$('inspector');box.replaceChildren();const r=room();if(tab==='texts')return textInspector(box);if(tab==='actors')return actorInspector(box);if(tab==='music')return musicInspector(box);if(tab==='arcade')return arcadeInspector(box);if(tab==='layout')return layoutInspector(box);if(tab==='ticket')return ticketInspector(box);if(tab==='guide')return guideInspector(box);
  if(r.legacy){box.append(section(roomName(rid),card('素材未齊','這間房的家具素材檔（assets/packs/'+rid+'.js）還沒進 repo。補上之後重新轉換，就能在這裡編輯。')));return}
  if(tab==='objects'){const o=selObj();if(!o){box.append(section('物件屬性',card('選取家具','點畫面上的家具，或左邊圖層清單。可以拖曳、縮放、旋轉；方向鍵微調，Shift＋方向鍵一次 10px。')));return}
    const s=section('物件屬性');s.append(field('名稱',o.name,v=>editObj(x=>x.name=String(v).slice(0,150)||'未命名'),{type:'text'}));
    const g1=el('div',null,'grid2');g1.append(field('X',Math.round(o.x),v=>editObj(x=>x.x=v),{min:-500,max:2000}),field('Y',Math.round(o.y),v=>editObj(x=>x.y=v),{min:-500,max:1500}),field('寬',Math.round(o.w),v=>editObj(x=>{if(lockAspect)x.h=x.h*v/x.w;x.w=v}),{min:4,max:4500}),field('高',Math.round(o.h),v=>editObj(x=>{if(lockAspect)x.w=x.w*v/x.h;x.h=v}),{min:4,max:4500}),field('旋轉 °',Math.round(o.rotation*10)/10,v=>editObj(x=>x.rotation=((v%360)+360)%360),{min:-3600,max:3600}),field('不透明度 %',Math.round((o.opacity??1)*100),v=>editObj(x=>x.opacity=v/100),{min:0,max:100}));
    s.append(g1,lbl('等比例縮放',lockAspect,v=>lockAspect=v));
    s.append(el('h4','3D 傾斜'),tiltRange(o,'tiltY','左右傾斜'),tiltRange(o,'tiltX','前後傾斜'));
    if(C.tilted(o))s.append(btn('取消傾斜',()=>editObj(x=>{delete x.tiltX;delete x.tiltY})));
    s.append(el('p','也可以直接拖家具下方的藍色圓鈕；按住 Shift 每 15° 一格。整張圖會像紙板一樣斜過去。','sub'));
    const g2=el('div',null,'grid2');g2.append(btn(o.flipX?'✓ 水平鏡像':'水平鏡像',()=>editObj(x=>x.flipX=!x.flipX)),btn(o.flipY?'✓ 垂直鏡像':'垂直鏡像',()=>editObj(x=>x.flipY=!x.flipY)),btn('重設變形',()=>editObj(x=>{const a=assetOf(x.asset);if(a){x.w=a.rect[2];x.h=a.rect[3]}x.rotation=0;x.flipX=x.flipY=false;x.opacity=1;delete x.tiltX;delete x.tiltY})),btn('裁切',openCrop),btn(o.locked?'解除鎖定':'鎖定',()=>mutate(()=>o.locked=!o.locked)),btn(o.hidden?'顯示':'隱藏',()=>mutate(()=>o.hidden=!o.hidden)),btn('複製到其他房間',copyToRoomDialog),btn('刪除',removeObj,'small danger'));s.append(g2);
    const bound=boundTo(o);s.append(el('h4','跟著這件家具走的東西'));
    if(!bound.length)s.append(el('p','沒有。可以在「門與位置」把展品或特效綁到這件家具。','sub'));
    for(const b of bound){const row=el('div',null,'row');row.append(el('span',b.label,'sub'),el('span',null,'grow'),btn('解除',()=>unbind(b.kind,b.key)));s.append(row)}
    s.append(el('p',`碰撞：${{auto:'自動底座',full:'整個輪廓',none:'不擋路',custom:'自訂形狀'}[o.col||'auto']}・遮擋：${{auto:'自動',front:'永遠在前',none:'不遮擋'}[o.occ||'auto']}（在「碰撞」「前後圖層」分頁修改）`,'sub'));
    box.append(s);return}
  if(tab==='base'){const tf=curTf(),id=r.background?.periods?.[baseSlot];const s=section(C.PERIODS[baseSlot]+'底圖');
    if(!id){s.append(card('使用原本的底圖','按左邊「換圖」選一張同角度的空房間圖片。換完可以在這裡調整位置和大小。'))}
    else{s.append(el('p','拖曳畫面上的底圖移動，拖右下角圓點縮放（保持比例）。打開「疊上原本底圖」對齊牆角和地板。','sub'));const g1=el('div',null,'grid2');
      const set=(k,v)=>mutate(()=>{r.background.tf??=[null,null,null,null];const t=r.background.tf[baseSlot]??{x:0,y:0,w:W,h:H};t[k]=v;r.background.tf[baseSlot]=t});
      g1.append(field('X',Math.round(tf.x),v=>set('x',v),{min:-1500,max:1500}),field('Y',Math.round(tf.y),v=>set('y',v),{min:-1000,max:1000}),field('寬',Math.round(tf.w),v=>set('w',v),{min:100,max:4500}),field('高',Math.round(tf.h),v=>set('h',v),{min:100,max:3000}));s.append(g1,btn('重設成整張',()=>mutate(()=>{if(r.background.tf)r.background.tf[baseSlot]=null})));
      if(baseSlot>0)s.append(btn('套用白天的位置',()=>mutate(()=>{r.background.tf??=[null,null,null,null];r.background.tf[baseSlot]=C.clone(r.background.tf[0])})))}
    box.append(s);return}
  if(tab==='lights'){const l=sel?.type==='light'&&(r.lights||[]).find(x=>x.id===sel.id);if(!l){box.append(section('光源',card('放一盞燈','選上方「＋ 放一盞燈」再點畫面。燈只會在你設定的時段亮，白天預設不亮。')));return}
    const s=section('燈');const E=fn=>mutate(()=>fn(l));
    s.append(field('名稱',l.name||'',v=>E(x=>x.name=String(v).slice(0,40)),{type:'text'}));const c=el('label','顏色','field'),ci=el('input');ci.type='color';ci.value=l.color||'#ffd68c';ci.onchange=()=>E(x=>x.color=ci.value);c.append(ci);s.append(c);
    const g1=el('div',null,'grid2');g1.append(field('X',Math.round(l.x),v=>E(x=>x.x=v),{min:0,max:W}),field('Y',Math.round(l.y),v=>E(x=>x.y=v),{min:0,max:H}),field('半徑',Math.round(l.r),v=>E(x=>x.r=v),{min:10,max:900}));s.append(g1);
    s.append(range('亮度',l.strength??.7,v=>E(x=>x.strength=v)),range('扁平（等角地面）',l.flat??.55,v=>E(x=>x.flat=v),.2,1));
    s.append(el('h4','各時段亮度'));const per=l.periods||[0,.55,1,.8];for(const p of [0,1,2,3])s.append(range(C.PERIODS[p],per[p],v=>E(x=>{x.periods=[...(x.periods||[0,.55,1,.8])];x.periods[p]=v}),0,1.5));
    s.append(btn('複製這盞燈',()=>mutate(()=>{const n={...C.clone(l),id:C.uid('light'),x:l.x+30,y:l.y+20};r.lights.push(n);sel={type:'light',id:n.id}})),btn('刪除',()=>mutate(()=>{r.lights=r.lights.filter(x=>x!==l);sel=null}),'small danger'));
    box.append(s);return}
  if(tab==='collision'){const o=selObj();
    if(o){const s=section(o.name);s.append(el('p','這件家具怎麼擋路：','sub'),choice([['auto','自動底座'],['full','整個輪廓'],['none','不擋路'],['custom','自訂形狀']],o.col||'auto',v=>mutate(()=>{if(v==='custom'&&!o.colPoly?.length)o.colPoly=C.autoPoly(o,assetOf(o.asset));o.col=v})));
      s.append(el('p',{auto:'從家具的去背輪廓推算踩在地上的範圍，家具移動、縮放時自動重算。',full:'整個家具的輪廓都不能走（適合很矮、很寬的家具）。',none:'可以踩過去（地毯、地板上的圖案）。',custom:'用白色頂點自己調形狀。形狀跟著家具移動、縮放、旋轉。拖曳框內移動整塊，拖曳頂點修改，雙擊邊線加頂點。'}[o.col||'auto'],'sub'));
      if(o.col==='custom'){s.append(btn('重新從自動底座開始',()=>mutate(()=>o.colPoly=C.autoPoly(o,assetOf(o.asset)))),btn('＋ 多畫一塊',()=>{setTool('colPoly');drawStyle='poly'}),btn('整個重畫',()=>setTool('colRedo')));
        if(colSelV())s.append(btn('刪除這個點',delColV,'small'));if(colPiece()>=0&&o.colPoly.length>1)s.append(btn('刪除這一塊',delColLoop,'small danger'))}
      if(o.occPoly?.length)s.append(btn('依描好的每一塊產生',()=>{const p=C.pieceBlocks(o,assetOf(o.asset));if(!p.length){say('描的範圍裡沒有家具，算不出底座',true);return}colSel=null;mutate(()=>{o.col='custom';o.colPoly=p})},'small primary'),el('p','「前後圖層」描的每一塊各自擋住自己的底部，中間的地毯可以走。產生後還能拖點微調。','sub'));
      const cells=C.blockCells(o,assetOf(o.asset)).length;s.append(el('p','擋住 '+cells+' 格（一格 4×4px）','sub'));box.append(s);return}
    if(sel?.type==='shape'){const p=r.collision[sel.cat][sel.i];if(!p){sel=null;return renderInspector()}const s=section(sel.cat==='solid'?'阻擋區':'通行區');s.append(choice([['solid','阻擋'],['walk','通行']],sel.cat,v=>mutate(()=>{if(v===sel.cat)return;r.collision[sel.cat].splice(sel.i,1);(r.collision[v]??=[]).push(p);sel={type:'shape',cat:v,i:r.collision[v].length-1}})),el('p','手畫區域不會跟著家具走，適合畫在底圖上的東西（柱子、樓梯口）或門口通道。拖曳框內移動，拖曳白點改形狀，雙擊邊線加頂點。','sub'),btn('刪除',()=>mutate(()=>{r.collision[sel.cat].splice(sel.i,1);sel=null}),'small danger'));box.append(s);return}
    box.append(section('碰撞',card('怎麼修正卡住？','點家具看它擋住的範圍（紅色）。太大就改「自訂形狀」縮小，地毯改「不擋路」。門口或通道被擋住時，也可以用「＋ 通行區」直接打開。')));return}
  if(tab==='depth'){const o=selObj();
    if(o){const s=section(o.name);s.append(el('p','人物和這件家具的前後關係：','sub'),choice([['auto','依腳底前後'],['front','永遠在人物前面'],['none','不遮擋']],o.occ||'auto',v=>mutate(()=>o.occ=v)));
      if((o.occ||'auto')==='auto'&&!o.occPoly?.length){s.append(el('p',o.depthLine?.length?'接地線是你畫的，會跟著家具移動。':'接地線是自動算的（家具貼地的下緣）。人物腳底在這條線後面時會被家具擋住。','sub'),btn(o.depthLine?.length?'重畫接地線':'自己畫接地線',()=>setTool('depthLine'),'small primary'));if(o.depthLine?.length)s.append(btn('改回自動',()=>mutate(()=>delete o.depthLine)))}
      if(o.occ!=='none')outlinePanel(s,o);
      if(o.occ!=='none')glassPanel(s,o);
      box.append(s);return}
    if(sel?.type==='add'){const a=r.add[sel.i];if(!a){sel=null;return renderInspector()}const s=section(a.name||'手畫遮擋');s.append(field('名稱',a.name||'',v=>mutate(()=>a.name=String(v).slice(0,60)),{type:'text'}),choice([[false,'依腳底前後'],[true,'永遠在前面']],!!a.front,v=>mutate(()=>a.front=v)));
      s.append(el('p','拖曳框內移動，拖曳白點改形狀，雙擊邊線加點。','sub'));if(occSelV())s.append(btn('刪除這個點',delOccV,'small'));
      if(!a.front){if(a.depth?.length)s.append(el('p','接地線是你畫的，人物腳底在青色線後面時會被擋住。','sub'));else s.append(field('接地 Y',a.y,v=>mutate(()=>a.y=v),{min:0,max:H}),el('p','斜放的東西改用接地線，前後會更準。','sub'));
        s.append(btn(a.depth?.length?'重畫接地線':'畫接地線',()=>setTool('depthLine'),'small primary'));if(a.depth?.length)s.append(btn('改回單一高度',()=>mutate(()=>delete a.depth)))}
      s.append(btn('刪除',()=>mutate(()=>{r.add.splice(sel.i,1);sel=null}),'small danger'));box.append(s);return}
    box.append(section('前後圖層',card('家具會自己處理','每件家具都會自動產生遮擋輪廓和接地線，不合的話點家具，把輪廓改成「自己描」。畫在底圖上的東西（柱子、欄杆）才需要用「＋ 底圖遮擋」手畫。')));return}
  if(tab==='positions'){const m=sel?.type==='marker'&&markerList().find(x=>x.key===sel.key);if(!m){box.append(section('門與位置',card('拖曳圓點','門口、進房落點、展品、站位、NPC 與寵物出生點、特效都可以拖。展品和特效可以綁在家具上，家具搬家時一起走。')));return}
    const s=section(m.label);const [x,y]=m.p;
    if(['center','doors','npc','pets'].includes(m.cat)||(m.cat==='hot'&&m.kind==='a')){const ok=derived.nav.localNode(x,y)>=0;s.append(el('p',ok?'✓ 站得到':'⚠ 站不到，遊戲會吸附到最近能走的地方',ok?'good':'bad'))}
    if(m.cat==='hot'&&CATALOG)s.append(btn('📝 編輯這個展品的文字',()=>{tv.room=rid;tv.q='';tv.group='room';tv.jump=m.id;setTab('texts')},'small primary'));
    if(m.cat==='hot'&&!BG.LOCK.includes(m.id))s.append(badgePick('hot',rid+'.'+m.id,'點這個展品會打開誰的工作證'));
    if(m.cat==='hot'||m.cat==='fx'){const kind=m.cat,key=m.id,bd=room().binds?.[kind]?.[key],objs=(r.layers||[]).filter(o=>!o.hidden);
      const se=el('select');const n0=el('option','不綁定（固定位置）');n0.value='';se.append(n0);for(const o of objs){const op=el('option',o.name);op.value=o.id;se.append(op)}se.value=bd?.obj||'';se.onchange=()=>bindTo(kind,key,se.value,m);
      const l=el('label','跟著哪件家具走','field');l.append(se);s.append(l,btn('自動找所在的家具',()=>{const o=C.objectAt(r,m.p,assetOf)||C.objectAt(r,m.p,assetOf,{opaque:false});if(!o)return say('這個位置沒有家具',true);bindTo(kind,key,o.id,m)}))}
    const g1=el('div',null,'grid2');g1.append(field('X',Math.round(x),v=>moveMarker(m,[v,y],true),{min:0,max:W}),field('Y',Math.round(y),v=>moveMarker(m,[x,v],true),{min:0,max:H}));s.append(g1,btn('還原原本位置',()=>resetMarker(m)));
    box.append(s);return}
  if(tab==='preview'){box.append(section('試走',el('p',`人物在 (${Math.round(actor.x)}, ${Math.round(actor.y)})`,'sub'),btn('📱 手機預覽',()=>openPhone('390x844'),'small primary'),btn('🖥 用遊戲試玩',()=>openPhone('1280x800'))))}
}
let lockAspect=true;
function boundTo(o){const r=room(),out=[];for(const [k,b] of Object.entries(r.binds?.hot||{}))if(b.obj===o.id){const h=base().hot.find(x=>x.id===k);out.push({kind:'hot',key:k,label:'互動點：'+(h?.lab||k)})}
  for(const [k,b] of Object.entries(r.binds?.fx||{}))if(b.obj===o.id)out.push({kind:'fx',key:k,label:'特效：'+fxLabel(base().fx[k])});return out}
function bindingOf(m){return (m.cat==='hot'||m.cat==='fx')&&room().binds?.[m.cat]?.[m.id]}
function absHot(id){return derived.baked.hot.find(h=>h.id===id)}
function bindTo(kind,key,objId,m){mutate(()=>{const r=room();r.binds??={hot:{},fx:{}};r.binds[kind]??={};
  if(kind==='hot'){const h=absHot(key);if(!objId){delete r.binds.hot[key];(r.points??={}).hot??={};r.points.hot[key]={x:h.x,y:h.y,ax:h.ax,ay:h.ay};return}
    const o=r.layers.find(x=>x.id===objId);r.binds.hot[key]={obj:o.id,ref:C.refOf(o),pts:{x:C.toNorm(o,[h.x,h.y]),a:C.toNorm(C.flat(o),[h.ax,h.ay])}};if(r.points?.hot)delete r.points.hot[key];return}
  // 特效：綁定後以「綁定時」家具的位置為準
  const j=derived.baked.fx.findIndex((x,i)=>fxIndex(i)==key),f=j>=0?derived.baked.fx[j]:base().fx[key];const bf=base().fx[key];
  if(!objId){const c=C.fxCenter(f),c0=C.fxCenter(bf);delete r.binds.fx[key];(r.points??={}).fx??={};r.points.fx[key]={dx:Math.round(c[0]-c0[0]),dy:Math.round(c[1]-c0[1])};return}
  const o=r.layers.find(x=>x.id===objId);const c=C.fxCenter(f),c0=C.fxCenter(bf);
  // 讓目前位置不跳：ref 取「把原始特效移到目前位置」時家具應有的位置
  r.binds.fx[key]={obj:o.id,ref:{...C.refOf(o),x:o.x-(c[0]-c0[0]),y:o.y-(c[1]-c0[1])}};if(r.points?.fx)delete r.points.fx[key]})}
function unbind(kind,key){const m=markerList().find(x=>x.cat===kind&&String(x.id)===String(key));bindTo(kind,key,'',m)}
function moveMarker(m,p,commit){const r=room(),P=p.map(v=>Math.round(C.clamp(v,0,v===p[0]?W:H)));
  const apply=()=>{r.points??={};
    if(m.cat==='center')r.points.center=P;
    else if(m.cat==='doors'){(r.points.doors??={})[m.id]??={};const q=r.points.doors[m.id];if(m.kind==='x'){q.x=P[0];q.y=P[1]}else{q.sx=P[0];q.sy=P[1]}}
    else if(m.cat==='npc'||m.cat==='pets'){(r.points[m.cat]??={})[m.id]={x:P[0],y:P[1]}}
    else if(m.cat==='hot'){const bd=r.binds?.hot?.[m.id],o=bd&&r.layers.find(x=>x.id===bd.obj);if(o){bd.pts??={};const h=absHot(m.id);bd.pts.x??=C.toNorm(o,[h.x,h.y]);bd.pts.a??=C.toNorm(C.flat(o),[h.ax,h.ay]);bd.pts[m.kind==='a'?'a':'x']=C.toNorm(m.kind==='a'?C.flat(o):o,P)}
      else{(r.points.hot??={})[m.id]??={};const q=r.points.hot[m.id];if(m.kind==='a'){q.ax=P[0];q.ay=P[1]}else{q.x=P[0];q.y=P[1]}}}
    else if(m.cat==='fx'){(r.points.fx??={})[m.id]??={dx:0,dy:0};const q=r.points.fx[m.id];q.dx+=P[0]-m.p[0];q.dy+=P[1]-m.p[1]}};
  if(commit)mutate(apply);else{apply();invalidate(true);requestDraw()}}
function resetMarker(m){mutate(()=>{const r=room(),p=r.points||{};
  if(m.cat==='center')delete p.center;else if(m.cat==='doors'){const q=p.doors?.[m.id];if(q){for(const k of m.kind==='x'?['x','y']:['sx','sy'])delete q[k]}}
  else if(m.cat==='npc'||m.cat==='pets')delete p[m.cat]?.[m.id];
  else if(m.cat==='hot'){const bd=r.binds?.hot?.[m.id];if(bd?.pts)delete bd.pts[m.kind==='a'?'a':'x'];else if(p.hot?.[m.id]){for(const k of m.kind==='a'?['ax','ay']:['x','y'])delete p.hot[m.id][k]}}
  else if(m.cat==='fx')delete p.fx?.[m.id]})}

/* ================= 物件操作 ================= */
// 傾斜滑桿＋角度輸入：拉的時候先畫給你看，放開才記一步復原
function tiltRange(o,k,label){const w=el('div',null,'row'),v=o[k]||0,l=el('label',label+' °','field'),i=el('input'),n=el('input');i.type='range';n.type='number';for(const x of [i,n]){x.min=-C.TILT;x.max=C.TILT;x.step=1;x.value=v;x.disabled=!!o.locked;x.setAttribute('aria-label',label)}n.style.width='72px';l.style.flex='1';
  const done=t=>{setTilt(o,k,v);editObj(x=>setTilt(x,k,t))};
  i.oninput=()=>{n.value=i.value;setTilt(o,k,+i.value);requestDraw()};i.onchange=()=>done(+i.value);n.onchange=()=>{const t=Number(n.value);if(Number.isFinite(t))done(t);else n.value=v};l.append(i);w.append(l,n);return w}
function editObj(fn){const o=selObj();if(o&&!o.locked)mutate(()=>fn(o))}
function reorder(where){const o=selObj();if(!o)return;mutate(()=>{const L=room().layers,i=L.indexOf(o);L.splice(i,1);const to=where==='front'?L.length:where==='back'?0:C.clamp(i+(where==='up'?1:-1),0,L.length);L.splice(to,0,o)})}
function newObj(id,p=[750,650]){const a=assetOf(id),[,,w,h]=a.rect,s=Math.min(1,550/Math.max(w,h));return {id:C.uid('obj'),asset:id,name:libName(id)||'物件',x:Math.round(p[0]),y:Math.round(p[1]),w:Math.max(4,Math.round(w*s)),h:Math.max(4,Math.round(h*s)),rotation:0,flipX:false,flipY:false,opacity:1,crop:[0,0,1,1],locked:false,hidden:false,col:'auto',occ:'auto'}}
async function addAsset(id,p){if(!editable())return;try{if(id.startsWith('upload-'))await loadUpload(id);else await loadPack(packOf(id))}catch(e){return say(e.message,true)}
  const o=newObj(id,p);mutate(()=>{room().layers.push(o);sel={type:'obj',id:o.id}});say('已加入 '+o.name)}
function duplicate(){const o=selObj();if(!o)return;mutate(()=>{const d={...C.clone(o),id:C.uid('obj'),name:o.name+' 副本',x:o.x+25,y:o.y+25,locked:false};room().layers.push(d);sel={type:'obj',id:d.id}})}
function removeObj(){const o=selObj();if(!o||o.locked)return;const b=boundTo(o);if(b.length&&!confirm(`這件家具綁了 ${b.length} 個互動點或特效。刪除後互動點會停在原地，綁定的特效會一起拿掉。確定刪除？`))return;
  mutate(()=>{const r=room();for(const x of b)if(x.kind==='hot'){const h=absHot(x.key);delete r.binds.hot[x.key];(r.points??={}).hot??={};r.points.hot[x.key]={x:h.x,y:h.y,ax:h.ax,ay:h.ay}}r.layers=r.layers.filter(x=>x!==o);sel=null})}

/* ================= 畫布操作 ================= */
function pt(e){const r=cv.getBoundingClientRect();return [(e.clientX-r.left)*W/r.width,(e.clientY-r.top)*CH/r.height-PAD]}
const near=(a,b,r)=>Math.hypot(a[0]-b[0],a[1]-b[1])<=r;
function rectPts(a,b){const l=Math.min(a[0],b[0]),r=Math.max(a[0],b[0]),t=Math.min(a[1],b[1]),bo=Math.max(a[1],b[1]);return [[l,t],[r,t],[r,bo],[l,bo]].map(p=>p.map(Math.round))}
function hitObj(p,list){const r=room();for(const o of [...(list||r.layers||[])].reverse()){if(o.hidden)continue;const a=assetOf(o.asset);if(!a)continue;const q=C.local(o,p),[l,t,rr,b]=C.cropBox(o);if(q[0]<l||q[0]>rr||q[1]<t||q[1]>b)continue;const u=q[0]/o.w+.5,v=q[1]/o.h+.5,[sx,sy,sw,sh]=a.rect;if((a.pixels[(Math.floor(sy+v*sh)*a.pixelWidth+Math.floor(sx+u*sw))*4+3]||0)>24)return o}return null}
function vertexHit(p,pts,r){return pts.findIndex(q=>near(p,q,r))}
function edgeHit(p,pts,r){for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length],dx=b[0]-a[0],dy=b[1]-a[1],L=dx*dx+dy*dy||1,t=C.clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dy)/L,0,1);if(Math.hypot(a[0]+t*dx-p[0],a[1]+t*dy-p[1])<r)return i}return -1}
cv.addEventListener('pointerdown',e=>{
  if(!derived)return;const p=pt(e),rr=R()*1.8,r=room();
  if(space||e.button===1){const v=$('viewport');drag={kind:'pan',id:e.pointerId,c:[e.clientX,e.clientY],l:v.scrollLeft,t:v.scrollTop};cv.setPointerCapture(e.pointerId);return}
  if(e.button!==0)return;
  if(tab==='preview'){if(tool==='place'){const q=derived.nav.safePoint(...p);if(q){actor.x=q[0];actor.y=q[1];actor.path=[]}}else{const path=derived.nav.path(actor.x,actor.y,...p);actor.path=path||[];if(!path)say('走不到那裡',true)}requestDraw();return}
  const start=(o)=>{drag={...o,pointer:e.pointerId,before:snap(),start:p,changed:false};cv.setPointerCapture(e.pointerId)};
  if(tab==='actors')return actorPointer(p,rr,start);
  if(r.legacy)return;
  // 繪圖工具
  if(['solid','walk','occ','front'].includes(tool)){if(drawStyle==='rect'){drag={kind:'box',a:p,b:p,pointer:e.pointerId};cv.setPointerCapture(e.pointerId)}else{if(draft.length>=3&&near(p,draft[0],rr))return finishDraft();draft.push(p.map(Math.round));refresh()}return}
  if(['depthLine','colPoly','occPoly','occRedo','occPiece','colRedo','glassPoly','glassRedo'].includes(tool)){if(tool!=='depthLine'&&draft.length>=3&&near(p,draft[0],rr))return finishDraft();draft.push(p.map(Math.round));refresh();return}
  if(tool==='addLight'){const l={id:C.uid('light'),name:'燈 '+((r.lights||[]).length+1),x:Math.round(p[0]),y:Math.round(p[1]),r:120,color:'#ffd68c',strength:.7,flat:.55,periods:[0,.55,1,.8]};mutate(()=>{(r.lights??=[]).push(l);sel={type:'light',id:l.id}});setTool('select');return}
  if(tab==='objects'){let o=selObj(),kind=null,corner=-1;
    if(o&&!o.locked&&!o.hidden){const h=handles(o);if(near(p,h.tilt,rr*1.5))kind='tilt';else if(near(p,h.rot,rr))kind='rotate';else{corner=h.c.findIndex(q=>near(p,q,rr));if(corner>=0)kind='scale'}}
    if(!kind){o=hitObj(p);sel=o?{type:'obj',id:o.id}:null;refresh();if(!o||o.locked)return;kind='move'}
    start({kind,id:o.id,orig:C.clone(o),corner,angle:Math.atan2(p[1]-o.y,p[0]-o.x)});return}
  if(tab==='base'){
    if(editQuad){const q=r.quad||base().quad,i=vertexHit(p,q,rr*1.2);if(i>=0){start({kind:'quad',i});return}}
    const tf=curTf();if(tf){if(near(p,[tf.x+tf.w,tf.y+tf.h],rr*1.2)){start({kind:'bgScale',orig:{...tf}});return}if(p[0]>=tf.x&&p[0]<=tf.x+tf.w&&p[1]>=tf.y&&p[1]<=tf.y+tf.h){start({kind:'bgMove',orig:{...tf}});return}}return}
  if(tab==='lights'){const l=sel?.type==='light'&&(r.lights||[]).find(x=>x.id===sel.id);if(l&&near(p,[l.x+l.r,l.y],rr)){start({kind:'lightR',id:l.id});return}
    const hit=[...(r.lights||[])].reverse().find(x=>near(p,[x.x,x.y],rr*1.5));sel=hit?{type:'light',id:hit.id}:null;refresh();if(hit)start({kind:'light',id:hit.id,orig:{x:hit.x,y:hit.y}});return}
  if(tab==='collision'){
    const o=selObj();if(o?.col==='custom')for(const [pi,pp] of (o.colPoly||[]).entries()){const w=pp.map(n=>C.fromNorm(o,n)),cp=colPiece(),i=cp<0||cp===pi?vertexHit(p,w,rr):-1;if(i>=0){colSel={id:o.id,pi,i};refresh();start({kind:'colV',pi,i});return}}
    if(o?.col==='custom'){const w=(o.colPoly||[]).map(p=>p.map(n=>C.fromNorm(o,n))),cur=colPiece(),onE=w.findIndex(q=>edgeHit(p,q,R()*1.4)>=0),pi=onE>=0?onE:cur>=0&&C.inPoly(w[cur],...p)?cur:w.findIndex(q=>C.inPoly(q,...p));if(pi>=0){colSel={id:o.id,pi,i:-1};refresh();start({kind:'colMove',pi,pts:w[pi]});return}}
    colSel=null;
    if(sel?.type==='shape'){const pp=r.collision[sel.cat][sel.i],i=vertexHit(p,pp,rr);if(i>=0){start({kind:'shapeV',i});return}if(C.inPoly(pp,...p)){start({kind:'shapeMove',orig:C.clone(pp)});return}}
    for(const cat of ['solid','walk']){const i=(r.collision?.[cat]||[]).findIndex(pp=>C.inPoly(pp,...p));if(i>=0&&view.shapes){sel={type:'shape',cat,i};refresh();start({kind:'shapeMove',orig:C.clone(r.collision[cat][i])});return}}
    const ob=hitObj(p);sel=ob?{type:'obj',id:ob.id}:null;refresh();return}
  if(tab==='depth'){
    const go=selObj();if(go?.glass==='poly')for(const [pi,w] of glassPolys(go).entries()){const i=vertexHit(p,w,rr);if(i>=0){start({kind:'glassV',pi,i});return}}
    for(const [pi,w] of occLoops().entries()){const i=occDots(pi)?vertexHit(p,w,rr):-1;if(i>=0){occV={key:occKey(),pi,i};refresh();start({kind:'occV',pi,i});return}}
    const W=occLoops(),onE=W.findIndex(w=>edgeHit(p,w,R()*1.4)>=0),cur=occPiece(),hit=onE>=0?onE:cur>=0&&W[cur]&&C.inPoly(W[cur],...p)?cur:W.findIndex(w=>C.inPoly(w,...p)),oo=selObj();
    if(oo&&hit>=0){occV={key:occKey(),pi:hit,i:-1};refresh();const l=oo.occLine?.[hit];start({kind:'occMove',pi:hit,pts:W[hit],line:Array.isArray(l)?l.map(n=>C.fromNorm(oo,n)):null});return}   // 框內或邊線：選那一塊，拖曳就整塊移動
    occV=null;if(onE>=0){refresh();start({kind:'addMove',orig:C.clone(r.add[sel.i])});return}
    if(sel?.type==='add'&&C.inPoly(r.add[sel.i].p,...p)){refresh();start({kind:'addMove',orig:C.clone(r.add[sel.i])});return}
    const ai=(r.add||[]).findIndex(a=>C.inPoly(a.p,...p));if(ai>=0&&!(solo()&&oo)){sel={type:'add',i:ai};refresh();start({kind:'addMove',orig:C.clone(r.add[ai])});return}
    if(oo&&solo()&&hitObj(p,[oo])){refresh();return}   // 點在選到的這件上：不要跳到疊在它上面的家具
    const ob=hitObj(p);sel=ob?{type:'obj',id:ob.id}:null;refresh();return}
  if(tab==='positions'){const ms=markerList().filter(m=>m.cat!=='npc'&&m.cat!=='pets');const m=[...ms].reverse().find(x=>near(p,x.p,rr*1.2));sel=m?{type:'marker',key:m.key}:null;refresh();if(m)start({kind:'marker',m});return}
});
cv.addEventListener('pointermove',e=>{
  const p=pt(e);$('coord').textContent='X '+Math.round(p[0])+'　Y '+Math.round(p[1]);
  if(!drag)return;if(drag.kind==='pan'){if(drag.id!==e.pointerId)return;const v=$('viewport');v.scrollLeft=drag.l-(e.clientX-drag.c[0]);v.scrollTop=drag.t-(e.clientY-drag.c[1]);return}
  if(drag.pointer!==e.pointerId)return;const r=room(),dx=p[0]-drag.start?.[0],dy=p[1]-drag.start?.[1],sn=v=>view.grid?Math.round(v/20)*20:Math.round(v*10)/10;
  if(drag.kind==='box'){drag.b=p;requestDraw();return}
  drag.changed=true;
  switch(drag.kind){
    case 'move':{const o=r.layers.find(x=>x.id===drag.id);o.x=sn(drag.orig.x+dx);o.y=sn(drag.orig.y+dy);break}
    case 'scale':{const o=r.layers.find(x=>x.id===drag.id),d=drag.orig;if(C.tilted(d)){const w=C.corners(d)[drag.corner],vx=w[0]-d.x,vy=w[1]-d.y,s=C.clamp(((p[0]-d.x)*vx+(p[1]-d.y)*vy)/(vx*vx+vy*vy||1),.05,20);o.w=Math.round(C.clamp(d.w*s,4,4500)*10)/10;o.h=Math.round(C.clamp(d.h*s,4,4500)*10)/10;break}const q=C.local(d,p),[l,t,rr,b]=C.cropBox(d),[cx,cy]=[[l,t],[rr,t],[rr,b],[l,b]][drag.corner];let sx=Math.abs(cx)>1?C.clamp(q[0]/cx,.05,20):1,sy=Math.abs(cy)>1?C.clamp(q[1]/cy,.05,20):1;if(lockAspect!==e.shiftKey){const s=C.clamp((q[0]*cx+q[1]*cy)/(cx*cx+cy*cy||1),.05,20);sx=sy=s}o.w=Math.round(C.clamp(d.w*sx,4,4500)*10)/10;o.h=Math.round(C.clamp(d.h*sy,4,4500)*10)/10;break}
    case 'rotate':{const o=r.layers.find(x=>x.id===drag.id);let a=drag.orig.rotation+(Math.atan2(p[1]-drag.orig.y,p[0]-drag.orig.x)-drag.angle)*180/Math.PI;if(e.shiftKey)a=Math.round(a/15)*15;o.rotation=Math.round((((a%360)+360)%360)*10)/10;break}
    case 'tilt':{const o=r.layers.find(x=>x.id===drag.id),k=3/R(),sn15=v=>e.shiftKey?Math.round(v/15)*15:v;setTilt(o,'tiltY',sn15((drag.orig.tiltY||0)+dx*k));setTilt(o,'tiltX',sn15((drag.orig.tiltX||0)-dy*k));$('coord').textContent=`左右 ${o.tiltY||0}°　前後 ${o.tiltX||0}°`;break}
    case 'quad':{r.quad??=C.clone(base().quad);r.quad[drag.i]=p.map(Math.round);break}
    case 'bgMove':{const t=bgTf();t.x=Math.round(drag.orig.x+dx);t.y=Math.round(drag.orig.y+dy);break}
    case 'bgScale':{const t=bgTf(),s=Math.max(.1,(p[0]-drag.orig.x)/drag.orig.w);t.w=Math.round(drag.orig.w*s);t.h=Math.round(drag.orig.h*s);break}
    case 'light':{const l=r.lights.find(x=>x.id===drag.id);l.x=Math.round(drag.orig.x+dx);l.y=Math.round(drag.orig.y+dy);break}
    case 'lightR':{const l=r.lights.find(x=>x.id===drag.id);l.r=Math.round(C.clamp(Math.hypot(p[0]-l.x,(p[1]-l.y)/(l.flat??.55)),10,900));break}
    case 'colV':{const o=selObj();o.colPoly[drag.pi][drag.i]=C.toNorm(o,p).map(n=>Math.round(n*10000)/10000);break}
    case 'glassV':{const o=selObj();o.glassPoly[drag.pi][drag.i]=C.toNorm(o,p).map(n=>Math.round(n*10000)/10000);break}
    case 'shapeV':{r.collision[sel.cat][sel.i][drag.i]=p.map(Math.round);break}
    case 'shapeMove':{r.collision[sel.cat][sel.i]=drag.orig.map(q=>[Math.round(q[0]+dx),Math.round(q[1]+dy)]);break}
    case 'occMove':{const o=selObj(),mv=q=>norm4(o,[q[0]+dx,q[1]+dy]);o.occPoly[drag.pi]=drag.pts.map(mv);if(drag.line)o.occLine[drag.pi]=drag.line.map(mv);break}
    case 'colMove':{const o=selObj();o.colPoly[drag.pi]=drag.pts.map(q=>norm4(o,[q[0]+dx,q[1]+dy]));break}
    case 'occV':{const o=selObj();occLoopRaw(drag.pi)[drag.i]=o?norm4(o,p):p.map(Math.round);break}
    case 'addMove':{const a=r.add[sel.i];a.p=drag.orig.p.map(q=>[Math.round(q[0]+dx),Math.round(q[1]+dy)]);a.y=Math.round(drag.orig.y+dy);if(drag.orig.depth)a.depth=drag.orig.depth.map(q=>[Math.round(q[0]+dx),Math.round(q[1]+dy)]);break}
    case 'actPt':{const s=curSlot();if(!s)break;const q=p.map(Math.round);if(drag.what==='stand'){s.x=q[0];s.y=q[1]}else if(drag.what==='area')s.area[drag.i]=q;else s.route[drag.i]=[q[0],q[1],s.route[drag.i][2]||0];break}
    case 'marker':{const m=drag.m;drag.last=p;drag.preview=true;moveMarkerLive(m,p);break}
  }
  if(drag.kind!=='marker')invalidate(true);requestDraw();
});
function bgTf(){const r=room();r.background.tf??=[null,null,null,null];return r.background.tf[baseSlot]??=({x:0,y:0,w:W,h:H})}
let markerSnap=null;
function moveMarkerLive(m,p){restore(drag.before);const r=room();sel={type:'marker',key:m.key};moveMarker(m,p,false)}
function endDrag(e,cancel){
  if(!drag)return;if(drag.kind==='pan'){if(drag.id===e.pointerId)drag=null;return}if(drag.pointer!==e.pointerId)return;const d=drag;drag=null;
  if(d.kind==='box'){const pts=rectPts(d.a,d.b);if(Math.abs(d.a[0]-d.b[0])<6||Math.abs(d.a[1]-d.b[1])<6){say('框太小了，再拖大一點',true);return requestDraw()}draft=pts;finishDraft();return}
  if(cancel){restore(d.before);invalidate();refresh();return}
  if(d.changed&&d.before!==snap()){history.push(d.before);if(history.length>60)history.shift();future=[];changed()}else requestDraw();
}
cv.addEventListener('pointerup',e=>endDrag(e));cv.addEventListener('pointercancel',e=>endDrag(e,true));
cv.addEventListener('dblclick',e=>{const p=pt(e),rr=R()*1.4,r=room();
  if(tab==='collision'&&sel?.type==='shape'){const pp=r.collision[sel.cat][sel.i],i=edgeHit(p,pp,rr);if(i>=0)mutate(()=>pp.splice(i+1,0,p.map(Math.round)))}
  if(tab==='collision'){const o=selObj();if(o?.col==='custom')for(const pp of o.colPoly||[]){const w=pp.map(n=>C.fromNorm(o,n)),i=edgeHit(p,w,rr);if(i>=0){mutate(()=>pp.splice(i+1,0,C.toNorm(o,p).map(n=>Math.round(n*10000)/10000)));break}}}
  if(tab==='depth'&&tool==='select'){const o=selObj();if(o?.glass==='poly')for(const [pi,w] of glassPolys(o).entries()){const i=edgeHit(p,w,rr);if(i>=0){mutate(()=>o.glassPoly[pi].splice(i+1,0,C.toNorm(o,p).map(n=>Math.round(n*10000)/10000)));return}}}
  if(tab==='depth'&&tool==='select'){const o=selObj();for(const [pi,w] of occLoops().entries()){if(vertexHit(p,w,rr)>=0)break;const i=edgeHit(p,w,rr);if(i>=0){mutate(()=>{occLoopRaw(pi).splice(i+1,0,o?norm4(o,p):p.map(Math.round));occV={key:occKey(),pi,i:i+1}});break}}}});
cv.addEventListener('dragover',e=>e.preventDefault());
cv.addEventListener('drop',e=>{e.preventDefault();const id=e.dataTransfer.getData('text/x-museum-asset');if(id)addAsset(id,pt(e));else if(e.dataTransfer.files.length)importImages(e.dataTransfer.files,pt(e))});
$('viewport').addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey){e.preventDefault();setZoom(zoom*(e.deltaY<0?1.15:1/1.15))}},{passive:false});
function finishDraft(){
  const r=room(),pts=draft.slice();
  if(tool==='area'){const s=curSlot();if(!s||pts.length<3){say('至少要三個點',true);return}mutate(()=>{s.mode='wander';s.area=pts});draft=[];setTool('select');return}
  if(tool==='depthLine'){const o=selObj();const q=pts.sort((a,b)=>a[0]-b[0]).filter((p,i,a)=>i===0||p[0]!==a[i-1][0]);const a=sel?.type==='add'&&r.add?.[sel.i];if(!o&&!a||q.length<2){say('接地線至少要兩個不同 X 的點',true);return}mutate(()=>{if(a){a.depth=q;a.y=Math.max(...q.map(p=>p[1]))}else if(o.occPoly?.length)setOccLine(o,Math.max(0,occPiece()),q.map(p=>norm4(o,p)));else o.depthLine=q.map(p=>C.toNorm(o,p).map(n=>Math.round(n*10000)/10000))});setTool('select');return}
  if(pts.length<3){say('至少要三個點',true);return}
  if(tool==='colPoly'){const o=selObj();if(o)mutate(()=>{o.col='custom';(o.colPoly??=[]).push(pts.map(p=>C.toNorm(o,p).map(n=>Math.round(n*10000)/10000)))});setTool('select');return}
  if(tool==='occPoly'||tool==='occRedo'){const o=selObj(),q=o&&pts.map(p=>norm4(o,p));if(o)mutate(()=>{let pi=0;if(tool==='occRedo'){o.occPoly=[q];delete o.occLine}else{pi=o.occPoly?.length||0;(o.occPoly??=[]).push(q)}setOccLine(o,pi,'own');occV={key:occKey(),pi,i:-1}});setTool('select');return}
  if(tool==='occPiece'){const o=selObj(),pi=occPiece();if(pi>=0)mutate(()=>{o.occPoly[pi]=pts.map(p=>norm4(o,p));if(!Array.isArray(o.occLine?.[pi]))setOccLine(o,pi,'own')});setTool('select');return}
  if(tool==='colRedo'){const o=selObj();if(o){colSel=null;mutate(()=>{o.col='custom';o.colPoly=[pts.map(p=>norm4(o,p))]})}setTool('select');return}
  if(tool==='glassPoly'||tool==='glassRedo'){const o=selObj();if(o)mutate(()=>{o.glass='poly';if(tool==='glassRedo')o.glassPoly=[];(o.glassPoly??=[]).push(pts.map(p=>C.toNorm(o,p).map(n=>Math.round(n*10000)/10000)))});setTool('select');return}
  if(tool==='solid'||tool==='walk'){mutate(()=>{r.collision??={};(r.collision[tool]??=[]).push(pts);sel={type:'shape',cat:tool,i:r.collision[tool].length-1}})}
  if(tool==='occ'||tool==='front'){mutate(()=>{(r.add??=[]).push({name:tool==='front'?'固定前景':'底圖遮擋',p:pts,y:Math.round(Math.max(...pts.map(q=>q[1]))),...(tool==='front'?{front:true}:{})});sel={type:'add',i:r.add.length-1}})}
  draft=[];tool='select';refresh();
}



/* ================= 人物 ================= */
// 舊存檔補上玩家與預設動作
const A=MuseumActors,fullActors=x=>A.normalize(x||C.defaultActors(BASE));
let actSel=null;const clock={h:14,weekend:false};
const HOURS=[...Array(49).keys()].map(i=>i/2);
const hh=h=>{const H=Math.floor(h),M=Math.round((h-H)*60);return String(H).padStart(2,'0')+':'+String(M).padStart(2,'0')};
const clockLabel=()=>(clock.weekend?'週末 ':'平日 ')+hh(clock.h);
const DAYS=[['all','每天'],['weekday','平日'],['weekend','週末']],MODES=[['stand','站定'],['wander','閒晃'],['route','照路線走']],DIRS=A.DIRS;
function actorName(id){const a=project.actors[id];if(!a)return id;if(a.builtin){const n=a.name;return project.texts?.[n]??n}return a.name||id}
function slotLabel(s){return (DAYS.find(d=>d[0]===(s.days||'all'))||DAYS[0])[1]+' '+hh(s.from)+'–'+hh(s.to)}
function curActor(){return actSel&&project.actors[actSel.id]}
function curSlot(){const a=curActor();return a?.slots?.[actSel.slot]||null}
function actorsAt(room){const out=[];for(const [id,a] of Object.entries(project.actors||{})){const s=C.slotAt(a,clock.h,clock.weekend);if(s&&s.room===room)out.push([id,a,s])}return out}
// 角色圖：內建用 img/spr，自訂用上傳圖
const sprCache=new Map();
// 圖晚一點才載好時，左邊名單和右邊的縮圖也要補畫
let sprT=0;const sprLoaded=()=>{requestDraw();clearTimeout(sprT);sprT=setTimeout(()=>{if(tab==='actors'&&!$('inspector').contains(document.activeElement))refresh()},120)};
const visOf=a=>A.sources(a,u=>!!project.uploads[u]);
// 目前姿勢 → 圖片。h：角色縮放前的高度（人物 300、寵物 200；同一組走路圖／動作圖共用比例）
function poseImg(id,st){const a=project.actors[id];if(!a)return null;const V=visOf(a),p=A.pose(V,st);if(!p||p.src===undefined)return null;const H=a.pet?200:300;
  if(typeof p.src==='string'){const as=assetOf(p.src);if(!as){loadUpload(p.src).then(sprLoaded).catch(()=>{});return null}
    const grp=(p.act?V.acts[st.act.i]:Object.values(V.walk).find(f=>f.some(x=>x.src===p.src)))||[p],mx=Math.max(...grp.map(x=>project.uploads[x.src]?.h||0),1);
    return {im:as.image,flip:p.flip,frames:p.frames,h:H*(as.image.naturalHeight||as.image.height)/(grp.some(x=>x.src===p.src)?mx:as.image.naturalHeight)*(p.act&&a.actions[st.act.i].k||1)}}
  const k=(a.spr||'c_'+id)+'_'+p.src;if(!sprCache.has(k)){const im=new Image;im.onload=sprLoaded;im.src='../img/spr/'+k+'.webp';sprCache.set(k,im)}const im=sprCache.get(k);return im.complete&&im.naturalWidth?{im,flip:p.flip,frames:p.frames,h:im.naturalHeight}:null}
const sprImg=(id,dir='down')=>poseImg(id,{dir});
function drawActorSprite(id,x,y,dir,alpha=1){const a=project.actors[id],sp=sprImg(id,dir);
  g.save();g.globalAlpha=alpha*.5;g.fillStyle='#000';g.beginPath();g.ellipse(x,y,a.pet?20:24,a.pet?6:8,0,0,Math.PI*2);g.fill();g.restore();if(!sp)return;
  const k=(a.pet?.36:.5)*(a.scale||1),h=sp.h*k,w=sp.im.naturalWidth*h/sp.im.naturalHeight;
  g.save();g.globalAlpha=alpha;g.translate(x,y);if(sp.flip)g.scale(-1,1);g.drawImage(sp.im,-w/2,-h+6,w,h);g.restore()}
function drawActors(rr){
  for(const [id,a,s] of actorsAt(rid)){const p=C.slotPos(s),on=actSel?.id===id;drawActorSprite(id,p[0],p[1],s.dir||'down',tab==='preview'||on?1:.85);
    g.save();g.font=`bold ${Math.round(rr*2.4)}px sans-serif`;g.textAlign='center';g.lineWidth=rr/1.4;g.strokeStyle='#1b1712';g.fillStyle=on?'#ffe2b4':'#fff';const ty=p[1]+rr*4.5;g.strokeText(actorName(id),p[0],ty);g.fillText(actorName(id),p[0],ty);g.restore()}
  if(tab!=='actors')return;const s=curSlot();if(!s||s.room!==rid)return;
  g.save();g.lineWidth=rr/2.5;
  if(s.mode==='wander'){if(s.area?.length>2){poly(g,s.area);g.fillStyle='rgba(154,230,180,.15)';g.fill();g.strokeStyle='#9ae6b4';g.setLineDash([rr*1.5,rr]);g.stroke();g.setLineDash([]);s.area.forEach(q=>dot(g,q,rr,'#9ae6b4'))}
    else{g.strokeStyle='#9ae6b4';g.setLineDash([rr*1.5,rr]);g.strokeRect(s.x-130,s.y-80,260,160);g.setLineDash([]);dot(g,[s.x,s.y],rr*1.3,'#ff9ecb')}}
  else if(s.mode==='route'){const pts=s.route||[];if(pts.length){g.strokeStyle='#77d5f0';g.setLineDash([rr*1.5,rr]);g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));if(s.loop!=='pingpong'&&pts.length>2)g.closePath();g.stroke();g.setLineDash([]);
      pts.forEach((q,i)=>{dot(g,q,rr*1.5,'#77d5f0');g.font=`bold ${Math.round(rr*2)}px sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillStyle='#10202a';g.fillText(String(i+1),q[0],q[1])})}}
  else dot(g,[s.x,s.y],rr*1.5,'#ff9ecb');
  g.restore();
}
function actorPointer(p,rr,start){
  const s=curSlot();
  if(tool==='route'&&s&&s.room===rid){mutate(()=>{s.mode='route';(s.route??=[]).push([Math.round(p[0]),Math.round(p[1]),0])});return}
  if(tool==='area'){if(draft.length>=3&&near(p,draft[0],rr))return finishDraft();draft.push(p.map(Math.round));refresh();return}
  if(s&&s.room===rid){
    if(s.mode==='route'){const i=(s.route||[]).findIndex(q=>near(p,q,rr*1.3));if(i>=0)return start({kind:'actPt',what:'route',i})}
    else if(s.mode==='wander'&&s.area?.length>2){const i=s.area.findIndex(q=>near(p,q,rr*1.3));if(i>=0)return start({kind:'actPt',what:'area',i})}
    else if(near(p,[s.x,s.y],rr*1.6))return start({kind:'actPt',what:'stand'})}
  // 點角色選取
  const hit=actorsAt(rid).reverse().find(([id,a,sl])=>{const q=C.slotPos(sl);return Math.abs(p[0]-q[0])<40*(a.scale||1)&&p[1]<q[1]+15&&p[1]>q[1]-(a.pet?80:160)*(a.scale||1)});
  if(hit){actSel={id:hit[0],slot:hit[1].slots.indexOf(hit[2])};refresh();if(hit[2].mode!=='route'&&!(hit[2].mode==='wander'&&hit[2].area?.length>2))start({kind:'actPt',what:'stand'})}
}
function actorToolbar(tb){
  const r=el('input');r.type='range';r.min=0;r.max=23.5;r.step=.5;r.value=clock.h;r.style.width='240px';const lab=el('strong',clockLabel());
  r.oninput=()=>{clock.h=+r.value;lab.textContent=clockLabel();renderLeft();guidance();requestDraw()};r.onchange=()=>refresh();
  tb.append(btn('📊 全館時間軸',openTimeline,'small primary'),el('span',null,'sep'),el('span','時間','sub'),r,lab,choice([[false,'平日'],[true,'週末']],clock.weekend,v=>{clock.weekend=v;refresh()}),btn('現在',()=>{const n=new Date(),f=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',hour:'numeric',minute:'numeric',weekday:'short',hourCycle:'h23'}).formatToParts(n),gp=k=>f.find(x=>x.type===k).value;clock.h=Math.floor(((+gp('hour'))%24+(+gp('minute'))/60)*2)/2;clock.weekend=['Sat','Sun'].includes(gp('weekday'));refresh()}));
  const s=curSlot();if(s&&s.room===rid){tb.append(el('span',null,'sep'));
    if(s.mode==='route')tb.append(btn(tool==='route'?'✓ 點畫面加路線點':'＋ 加路線點',()=>setTool(tool==='route'?'select':'route'),'small'+(tool==='route'?' active':'')),btn('清空路線',()=>mutate(()=>s.route=[]),'small danger'));
    if(s.mode==='wander')tb.append(btn(tool==='area'?'✓ 點出範圍中':'畫閒晃範圍',()=>setTool(tool==='area'?'select':'area'),'small'+(tool==='area'?' active':'')),s.area?.length?btn('改回自動範圍',()=>mutate(()=>delete s.area),'small'):el('span'))}
}
function actorLeft(L){
  const list=el('div',null,'list');
  for(const [id,a] of Object.entries(project.actors)){const s=C.slotAt(a,clock.h,clock.weekend),b=btn('',()=>{actSel={id,slot:Math.max(0,a.slots?.indexOf(s)??0)};if(s&&s.room!==rid)chooseRoom(s.room);else refresh()},'item'+(actSel?.id===id?' active':''));
    const c=canvas(56,56),sp=sprImg(id);if(sp){const x=c.getContext('2d'),k=Math.min(52/sp.im.naturalWidth,52/sp.im.naturalHeight);x.drawImage(sp.im,(56-sp.im.naturalWidth*k)/2,(56-sp.im.naturalHeight*k)/2,sp.im.naturalWidth*k,sp.im.naturalHeight*k)}
    b.append(c,el('span',actorName(id)+(/^guest\d$/.test(id)?' '+id.slice(5):'')+(a.pet?' 🐾':'')),el('small',id===A.PLAYER?'玩家':s?roomLabel(s.room):'不在館內'));list.append(b)}
  const add=el('div',null,'grid2');add.append(btn('＋ 新增人物',()=>newActor(false),'small primary'),btn('＋ 新增寵物',()=>newActor(true),'small'));
  L.append(section('角色（'+clockLabel()+'）',add,list));
  const who=el('div',null,'list');for(const [id,,f] of ROOMS){const n=actorsAt(id);if(n.length)who.append(btn(f+'F・'+roomLabel(id)+'：'+n.map(x=>actorName(x[0])).join('、'),()=>chooseRoom(id),'item'+(id===rid?' active':'')))}
  if(!who.children.length)who.append(el('p','這個時間館內沒有人。','sub'));L.append(section('這個時間每間房有誰',who));
  L.append(section('🪪 工作證在館內的樣式',choice([['px','像素風'],['retro','復古證件']],BG.full(project.badge).style,v=>mutate(()=>project.badge=BG.set(project.badge,'style',v))),el('p','工作證的內容（職稱、技能、連結、照片）在伍輪後台的「🪪 館員證」分頁改。哪個展品會打開工作證，在「門與位置」點展品設定。','sub')));
}
// 誰的工作證：kind 是 npc（角色）或 hot（房間.展品）
function badgePick(kind,key,label){const l=el('label',label,'field'),x=el('select');for(const [k,t] of [['','不用'],...Object.entries(BG.WHO)]){const o=el('option',t);o.value=k;x.append(o)}
  x.value=BG.full(project.badge)[kind][key]||'';x.onchange=()=>mutate(()=>project.badge=BG.set(project.badge,kind,key,x.value));l.append(x);return l}
function newActor(pet){const id=(pet?'pet_':'npc_')+Math.random().toString(36).slice(2,7),c=base().center;
  mutate(()=>{project.actors[id]={name:pet?'新寵物':'新角色',pet,scale:1,speed:pet?65:70,talk:true,sprites:{},actions:A.defaultActions('',{pet}),lines:pet?[]:[['你好！']],slots:[{days:'all',from:9,to:18,room:rid,mode:'wander',x:Math.round(c[0]),y:Math.round(c[1]),dir:'down'}]};actSel={id,slot:0}});say('已新增，右邊上傳角色圖')}
function actorInspector(box){
  const a=curActor();if(!a){box.append(section('人物',card('選一個角色','左邊點角色，或在畫面上點人物。')));return}
  const id=actSel.id,E=fn=>mutate(()=>fn(a)),s=section(actorName(id));
  // 名字
  if(a.builtin)s.append(field('名字',actorName(id),v=>mutate(()=>{project.texts??={};const t=String(v).trim();if(!t||t===a.name)delete project.texts[a.name];else project.texts[a.name]=t}),{type:'text'}));
  else s.append(field('名字',a.name||'',v=>E(x=>x.name=String(v).slice(0,20)||'角色'),{type:'text'}));
  // 圖片
  const me=id===A.PLAYER;
  s.append(el('h4','角色圖與走路動畫'));
  if(a.pet){const pics=el('div',null,'grid3');for(const [k,lab] of [['idle','平常'],['walk','走路'],['sleep','睡覺']])pics.append(sprCell(id,k,lab));s.append(pics,el('p','三張：平常、走路、睡覺。沒給的用「平常」。','sub'))}
  s.append(compass(id),el('p',(a.pet?'八個方向都可以不傳，沒有就用上面三張。':'前後左右是站立圖；斜向沒傳會先用側面圖。只給左或右會自動鏡像。')+'「走路」可以一次選最多 '+A.MAX_WALK+' 張，依檔名順序播放；沒傳就用原本的上下晃動。綠幕（#00FF00）會自動去背。點方向的圖可以在中間預覽那個方向。','sub'));
  s.append(range('大小',a.scale||1,v=>E(x=>x.scale=v),.4,2,.05),range('走路速度',a.speed||70,v=>E(x=>x.speed=v),20,me?360:220,5));
  if(!me)s.append(lbl(a.pet?'可以摸':'可以說話',a.talk!==false,v=>E(x=>x.talk=v)));
  if(!me&&!a.pet)s.append(badgePick('npc',id,'對話時多一個「看工作證」選項'),btn('📝 改選項文字',()=>{tv.q='看工作證';setTab('texts')},'small'));
  if(a.pet)s.append(lbl('怕生（人靠近會躲開）',!!a.shy,v=>E(x=>x.shy=v)));
  else if(!me)s.append(field('Twitch 帳號（直播中會說直播台詞）',a.twitch||'',v=>E(x=>{const t=String(v).trim();if(t)x.twitch=t;else delete x.twitch}),{type:'text'}));
  if(!a.pet&&!a.builtin){const ta=el('textarea');ta.rows=6;ta.value=(a.lines||[]).map(d=>d.join('\n')).join('\n\n');ta.onchange=()=>E(x=>x.lines=ta.value.split(/\n\s*\n/).map(b=>b.split('\n').map(l=>l.trim()).filter(Boolean)).filter(d=>d.length));
    const l=el('label','台詞（每段是一次對話，段落之間空一行；每次隨機選一段）','field');l.append(ta);s.append(l)}
  else if(a.builtin&&!me)s.append(btn('📝 編輯台詞（文字分頁）',()=>{tv.q='';tv.group='角色台詞';setTab('texts')},'small'));
  box.append(s,actionSection(id,a));
  if(me)return;// 玩家沒有時間表
  // 時間表
  const t=section('時間表（台北時間）');t.append(timeline(a,false),timeline(a,true));
  (a.slots||[]).forEach((sl,i)=>{const on=actSel.slot===i,row=el('div',null,'slot-card'+(on?' active':''));row.onclick=e=>{if(e.target.closest('select,input,button'))return;actSel.slot=i;if(sl.room!==rid)chooseRoom(sl.room);else refresh()};
    const sel2=(opts,v,fn)=>{const x=el('select');for(const [k,lab] of opts){const o=el('option',lab);o.value=k;x.append(o)}x.value=v;x.onchange=()=>fn(x.value);return x};
    const S=fn=>mutate(()=>fn(sl));
    const hours=HOURS.map(h=>[String(h),hh(h)]);
    const r1=el('div',null,'row');r1.append(sel2(DAYS,sl.days||'all',v=>S(x=>x.days=v)),sel2(hours.slice(0,48),String(sl.from),v=>S(x=>x.from=+v)),el('span','到'),sel2(hours.slice(1),String(sl.to),v=>S(x=>x.to=+v)));
    const r2=el('div',null,'row');r2.append(sel2(ROOMS.map(([k])=>[k,roomLabel(k)]),sl.room,v=>S(x=>{x.room=v;const c=BASE[v].center;x.x=Math.round(c[0]);x.y=Math.round(c[1]);delete x.area;x.route=[]})),sel2(MODES,sl.mode||'stand',v=>S(x=>{x.mode=v;if(v==='route'&&!x.route?.length)x.route=[[x.x,x.y,2]]})));
    const r3=el('div',null,'row');
    if((sl.mode||'stand')==='stand')r3.append(sel2(DIRS,sl.dir||'down',v=>S(x=>x.dir=v)));
    if(sl.mode==='route'){r3.append(sel2([['loop','繞圈'],['pingpong','來回']],sl.loop||'loop',v=>S(x=>x.loop=v)));
      (sl.route||[]).forEach((q,k)=>{const w=el('input');w.type='number';w.min=0;w.max=600;w.value=q[2]||0;w.title='第 '+(k+1)+' 點停留秒數';w.style.width='56px';w.onchange=()=>S(x=>x.route[k][2]=Math.max(0,+w.value||0));const lab=el('span',(k+1)+'停','sub');r3.append(lab,w)})}
    r3.append(el('span',null,'grow'),btn('刪除',()=>mutate(()=>{a.slots.splice(i,1);actSel.slot=Math.max(0,Math.min(actSel.slot,a.slots.length-1))}),'tiny'));
    row.append(r1,r2,r3);t.append(row)});
  t.append(btn('＋ 新增時段',()=>mutate(()=>{const last=a.slots?.at(-1),from=last?last.to%24:9,c=base().center;(a.slots??=[]).push({days:'all',from,to:Math.min(24,from+3),room:rid,mode:'stand',x:Math.round(c[0]),y:Math.round(c[1]),dir:'down'});actSel.slot=a.slots.length-1}),'small primary'));
  if(!a.slots?.length)t.append(el('p','沒有時段的角色不會出現在館內。','sub'));
  box.append(t);
  if(!a.builtin||a.pet)box.append(section('刪除',btn('刪除這個角色',()=>{if(confirm('刪除「'+actorName(id)+'」？可以用復原找回。'))mutate(()=>{delete project.actors[id];actSel={id:Object.keys(project.actors).find(k=>k!==A.PLAYER),slot:0}})},'small danger')));
}
// 24 小時時間軸：拖曳時段兩端改時間
const SLOT_COLORS=['#d7a75a','#77d5f0','#9ae6b4','#ff9ecb','#c396ff','#ffb37a'];
function timeline(a,weekend){
  const wrap=el('div',null,'tl'),bar=el('div',null,'tl-bar');wrap.append(el('small',weekend?'週末':'平日','tl-lab'),bar);
  for(let h=0;h<=24;h+=6){const m=el('i',null,'tl-tick');m.style.left=(h/24*100)+'%';m.dataset.h=h;bar.append(m)}
  const now=el('i',null,'tl-now');now.style.left=(clock.h/24*100)+'%';if(clock.weekend===weekend)bar.append(now);
  (a.slots||[]).forEach((s,i)=>{if(!(!s.days||s.days==='all'||s.days===(weekend?'weekend':'weekday')))return;
    const segs=s.from<=s.to?[[s.from,s.to]]:[[s.from,24],[0,s.to]];
    for(const [f,t] of segs){const d=el('div',null,'tl-seg'+(actSel.slot===i?' active':''));d.style.left=(f/24*100)+'%';d.style.width=((t-f)/24*100)+'%';d.style.background=SLOT_COLORS[i%SLOT_COLORS.length];d.title=roomLabel(s.room)+' '+slotLabel(s);d.textContent=roomLabel(s.room);
      d.onclick=()=>{actSel.slot=i;if(s.room!==rid)chooseRoom(s.room);else refresh()};
      for(const side of ['from','to']){if((side==='from'&&f!==s.from)||(side==='to'&&t!==s.to))continue;const hd=el('b',null,'tl-h '+side);d.append(hd);
        hd.onpointerdown=e=>{e.stopPropagation();e.preventDefault();hd.setPointerCapture(e.pointerId);const before=snap(),rb=bar.getBoundingClientRect();
          hd.onpointermove=ev=>{let h=Math.round(C.clamp((ev.clientX-rb.left)/rb.width*24,0,24)*2)/2;if(side==='from')h=Math.min(h,23.5);else h=Math.max(h,.5);s[side]=h;d.title=slotLabel(s);clockTip.textContent=hh(h);clockTip.style.left=(h/24*100)+'%'};
          hd.onpointerup=()=>{hd.onpointermove=null;if(before!==snap()){history.push(before);future=[];scheduleSave();refresh()}}}}
      bar.append(d)}});
  const clockTip=el('span',null,'tl-tip');bar.append(clockTip);
  return wrap;
}
/* ---------- 八方向圖、走路圖 ---------- */
function sprThumb(c,sp){if(!sp)return;const x=c.getContext('2d'),q=Math.min((c.width-4)/sp.im.naturalWidth,(c.height-4)/sp.im.naturalHeight);x.save();x.translate(c.width/2,c.height/2);if(sp.flip)x.scale(-1,1);x.drawImage(sp.im,-sp.im.naturalWidth*q/2,-sp.im.naturalHeight*q/2,sp.im.naturalWidth*q,sp.im.naturalHeight*q);x.restore()}
function sprCell(id,k,lab,dir){const a=project.actors[id],cell=el('div',null,'spr-slot'),c=canvas(60,72),own=a.sprites?.[k],n=dir?a.walk?.[k]?.length||0:0;
  sprThumb(c,own?poseImg(id,dir?{dir:k}:{dir:'down',moving:k==='walk',sleep:k==='sleep'}):dir&&a.pet&&!n?null:poseImg(id,dir?{dir:k}:{dir:'down',moving:k==='walk',sleep:k==='sleep'}));
  if(dir){c.style.cursor='pointer';c.title='預覽這個方向';c.onclick=()=>{prev.dir=prev.dir===k&&prev.act==null?null:k;prev.act=null;prev.t0=performance.now()}}
  if(dir&&!own&&(a.pet||A.DIAG.includes(k)))c.style.opacity=.4;
  cell.append(c,el('small',lab),btn(own||!dir||!a.pet&&A.MAIN.includes(k)?'換圖':'＋ 站立圖',()=>pickSprite(id,k),'tiny'));
  if(own)cell.append(btn('移除',()=>mutate(()=>{delete a.sprites[k]}),'tiny'));
  if(dir){cell.append(btn(n?'走路 '+n+' 張':'＋ 走路圖',()=>pickFrames(id,a.walk?.[k],A.MAX_WALK,ids=>{(a.walk??={})[k]=ids},lab+'走路'),'tiny'+(n?' active':'')));
    if(n)cell.append(btn('清除走路',()=>mutate(()=>{delete a.walk[k]}),'tiny'))}
  return cell}
// 九宮格：周圍是八個方向，中間是動態預覽
function compass(id){const L=Object.fromEntries(A.DIRS),box=el('div',null,'compass');
  for(const k of ['up_left','up','up_right','left',null,'right','down_left','down','down_right']){
    if(k)box.append(sprCell(id,k,{up:'↑ 後',down:'↓ 前',left:'← 左',right:'右 →',up_left:'↖ 左上',up_right:'右上 ↗',down_left:'↙ 左下',down_right:'右下 ↘'}[k]||L[k],true));
    else{const c=canvas(180,240),cell=el('div',null,'spr-slot live');c.id='actPreview';c.dataset.id=id;cell.append(c,el('small','預覽'),btn('▶ 走一圈',()=>{prev.act=null;prev.dir=null;prev.t0=performance.now()},'tiny'));box.append(cell)}}
  return box}
const prev={act:null,dir:null,t0:0};
// 和遊戲用同一套 pose／motion 畫，看到的就是遊戲裡的樣子
function drawPreview(t){const c=$('actPreview');if(!c)return;const id=c.dataset.id,a=project.actors[id];if(!a)return;const x=c.getContext('2d'),ms=Math.max(0,t-prev.t0),y=prev.act!=null?a.actions[prev.act]:null;
  if(prev.act!=null&&(!y||ms>y.sec*1000+300)){prev.act=null;prev.t0=t}
  const dir=prev.dir||(y?'down':A.RING[Math.floor(ms/1100)%8]),m=y?A.motion(y.motion,ms/1000,y.sec):null;
  const sp=poseImg(id,{dir:m?.dir||dir,side:/right/.test(dir)?'right':'left',moving:!y||!!(a.pet&&m?.dir),ms,speed:a.speed,act:y?{i:prev.act,ms,fms:y.ms}:null,sleep:m?.sleep});
  x.clearRect(0,0,c.width,c.height);if(!sp)return;const k=(a.pet?.8:.62),h=sp.h*k,w=sp.im.naturalWidth*h/sp.im.naturalHeight,ph=ms/110,free=!y&&!sp.frames;
  x.save();x.translate(90+(m?m.dx:0),222+(m?m.dy:free?-Math.abs(Math.sin(ph))*7:0));x.rotate(m?m.rot:free&&!a.pet?Math.sin(ph)*.05:0);x.scale((sp.flip?-1:1)*(m?m.sx:1),m?m.sy:1);x.drawImage(sp.im,-w/2,-h,w,h);x.restore();
  if(y?.icon){x.font='30px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';x.textAlign='center';x.fillText(y.icon,150,36)}}
/* 一組圖一起處理：去綠幕後用共同的範圍裁切，走路時身體才不會跳來跳去 */
async function prepSprites(files){const list=[];
  for(const f of files){if(!['image/png','image/webp','image/jpeg'].includes(f.type)||f.size>30e6)throw Error('請用 30 MB 以內的 PNG、WebP 或 JPG');
    const im=await img(await fileData(f)),c=canvas(im.naturalWidth,im.naturalHeight),x=c.getContext('2d',{willReadFrequently:true});x.drawImage(im,0,0);const d=x.getImageData(0,0,c.width,c.height),keyed=C.isGreenScreen(d.data,c.width,c.height);
    if(keyed){C.chromaKey(d.data);x.putImageData(d,0,0)}list.push({c,keyed,box:C.trimBox(d.data,c.width,c.height)||[0,0,c.width,c.height]})}
  const same=list.every(l=>l.c.width===list[0].c.width&&l.c.height===list[0].c.height);
  if(same&&list.length>1){const X=Math.min(...list.map(l=>l.box[0])),Y=Math.min(...list.map(l=>l.box[1])),R=Math.max(...list.map(l=>l.box[0]+l.box[2])),B=Math.max(...list.map(l=>l.box[1]+l.box[3]));for(const l of list)l.box=[X,Y,R-X,B-Y]}
  const q=Math.min(1,600/Math.max(...list.map(l=>Math.max(l.box[2],l.box[3]))));
  return list.map(({c,keyed,box:[X,Y,w,h]})=>{const t=canvas(Math.max(1,Math.round(w*q)),Math.max(1,Math.round(h*q)));t.getContext('2d').drawImage(c,X,Y,w,h,0,0,t.width,t.height);return {data:t.toDataURL('image/webp',.92),w:t.width,h:t.height,keyed}})}
async function addSprites(files,label){const out=[],us=await prepSprites(files);for(const [i,u] of us.entries()){const uid='upload-'+C.uid('spr').slice(4);project.uploads[uid]={name:(label+(us.length>1?' '+(i+1):'')).slice(0,150),w:u.w,h:u.h,data:u.data};await loadUpload(uid);out.push(uid)}return {ids:out,keyed:us.some(u=>u.keyed)}}
function askFiles(multiple,fn){const inp=el('input');inp.type='file';inp.accept='image/png,image/webp,image/jpeg';inp.multiple=multiple;inp.onchange=async()=>{const fs=[...inp.files].sort((a,b)=>a.name.localeCompare(b.name,'zh-TW',{numeric:true}));if(!fs.length)return;try{await fn(fs)}catch(e){say(e.message,true)}};inp.click()}
function pickSprite(id,k){askFiles(false,async fs=>{const {ids,keyed}=await addSprites(fs.slice(0,1),actorName(id)+' '+k);mutate(()=>{const a=project.actors[id];(a.sprites??={})[k]=ids[0]});say(keyed?'已去除綠幕並換圖':'已換圖')})}
function pickFrames(id,cur,max,set,label){if(cur?.length&&!confirm('已經有 '+cur.length+' 張，要換成新選的圖嗎？'))return;
  askFiles(true,async fs=>{const {ids}=await addSprites(fs.slice(0,max),actorName(id)+' '+label);mutate(()=>set(ids));prev.t0=performance.now();say('已加入 '+ids.length+' 張'+(fs.length>max?'（最多 '+max+' 張，其餘沒有加入）':''))})}
/* ---------- 個人動作 ---------- */
function actionSection(id,a){const L=a.actions||[],me=id===A.PLAYER,s=section('個人動作（'+L.length+'／'+A.MAX_ACTIONS+'）');
  s.append(el('p',me?'玩家按左下角 😊 或數字鍵 1～5 做動作，順序就是按鍵順序。':'停下來時會隨機做「待機」的動作；玩家來互動時會做「互動」的動作。','sub'));
  L.forEach((y,i)=>{const row=el('div',null,'slot-card act-card'),E=fn=>mutate(()=>fn(a.actions[i]));
    const inp=(v,title,fn,w,max)=>{const x=el('input');x.type='text';x.value=v||'';x.title=title;x.setAttribute('aria-label',title);x.maxLength=max;x.style.width=w;x.onchange=()=>fn(x.value.trim());return x};
    const mv=d=>mutate(()=>{const [q]=a.actions.splice(i,1);a.actions.splice(i+d,0,q)}),up=btn('↑',()=>mv(-1),'tiny'),dn=btn('↓',()=>mv(1),'tiny');up.disabled=!i;dn.disabled=i===L.length-1;up.title='往前移';dn.title='往後移';
    const r1=el('div',null,'row');r1.append(el('b',String(i+1)),inp(y.icon,'頭上圖示（表情符號，可留空）',v=>E(x=>x.icon=v),'44px',8),inp(y.name,'動作名稱',v=>E(x=>x.name=v||'動作'),'100px',10),el('span',null,'grow'),btn('▶',()=>{prev.act=i;prev.t0=performance.now();$('actPreview')?.scrollIntoView({block:'nearest'})},'tiny'),up,dn);
    const sel=el('select');sel.setAttribute('aria-label','動態');for(const [k,lab] of A.MOTIONS){const o=el('option',lab);o.value=k;sel.append(o)}sel.value=y.motion||'none';sel.onchange=()=>E(x=>x.motion=sel.value);
    const sec=el('input');sec.type='number';sec.min=.5;sec.max=20;sec.step=.1;sec.value=y.sec;sec.style.width='58px';sec.setAttribute('aria-label','秒數');sec.onchange=()=>E(x=>x.sec=C.clamp(+sec.value||2.4,.5,20));
    const r2=el('div',null,'row');r2.append(sel,sec,el('span','秒','sub'));row.append(r1,r2);
    if(!me){const r3=el('div',null,'row');r3.append(lbl('待機時',y.idle!==false,v=>E(x=>x.idle=v)),lbl(a.pet?'被摸時':'互動時',y.touch!==false,v=>E(x=>x.touch=v)));row.append(r3)}
    const n=y.frames?.length||0,r4=el('div',null,'row');r4.append(btn(n?'🖼 動作圖 '+n+' 張':'＋ 動作圖（選填）',()=>pickFrames(id,y.frames,A.MAX_FRAMES,ids=>{const x=a.actions[i];x.frames=ids;x.motion='none'},y.name),'tiny'+(n?' active':'')));
    if(n)r4.append(btn('清除圖',()=>E(x=>{delete x.frames;delete x.k}),'tiny'));
    r4.append(el('span',null,'grow'),btn('刪除',()=>mutate(()=>a.actions.splice(i,1)),'tiny'));row.append(r4);
    if(n)row.append(range('動作圖大小',y.k||1,v=>E(x=>x.k=v),.5,1.6,.05),range('每張停幾秒',(y.ms||160)/1000,v=>E(x=>x.ms=Math.round(v*1000)),.1,2,.05));
    if(!me&&!a.pet){const r5=el('div',null,'row');r5.append(lbl('走到定點做',!!y.at,v=>E(x=>{if(v){const q=a.slots?.[0]||{};x.at=[q.x||750,q.y||700,q.dir||'down']}else delete x.at})));
      if(y.at){for(const [j,t] of [[0,'X'],[1,'Y']]){const q=el('input');q.type='number';q.step=5;q.value=y.at[j];q.style.width='62px';q.setAttribute('aria-label','定點 '+t);q.onchange=()=>E(x=>x.at[j]=C.clamp(+q.value||0,0,1500));r5.append(el('span',t,'sub'),q)}
        const ds=el('select');ds.setAttribute('aria-label','定點方向');for(const [k,t] of A.DIRS){const o=el('option',t);o.value=k;ds.append(o)}ds.value=y.at[2]||'down';ds.onchange=()=>E(x=>x.at[2]=ds.value);r5.append(ds)}row.append(r5)}
    s.append(row)});
  const r=el('div',null,'row'),add=btn('＋ 新增動作',()=>mutate(()=>(a.actions??=[]).push({name:'新動作',motion:'sway',icon:'✨',sec:2,idle:true,touch:true})),'small primary');add.disabled=L.length>=A.MAX_ACTIONS;
  r.append(add,btn('還原預設動作',()=>mutate(()=>a.actions=A.defaultActions(id,a)),'small'));s.append(r,el('p','上傳動作圖後，「動態」會先改成「不動」，圖會輪流播放；想要邊播邊動可以再選。','sub'));return s}
function actorValidation(box){
  const bad=[],warn=[];
  for(const [id,a] of Object.entries(project.actors||{})){
    const ov=C.slotOverlaps(a);if(ov.length){const [wk,h]=ov[0];bad.push(actorName(id)+'：'+(wk?'週末':'平日')+' '+hh(h)+' 同時排在兩個地方')}
    for(const s of a.slots||[]){if(s.room!==rid)continue;const nav=derived.nav;
      const pts=s.mode==='route'?(s.route||[]).map(q=>q.slice(0,2)):s.mode==='wander'&&s.area?.length>2?[C.slotPos(s)]:[[s.x,s.y]];
      pts.forEach((q,k)=>{const sp=nav.safePoint(...q);if(!sp||Math.hypot(sp[0]-q[0],sp[1]-q[1])>40)bad.push(actorName(id)+' '+slotLabel(s)+(s.mode==='route'?' 第 '+(k+1)+' 點':'')+'：站不到')});
      if(s.mode==='route'&&(s.route||[]).length<2)warn.push(actorName(id)+' '+slotLabel(s)+'：路線至少要兩個點')}
    if(a.actions&&a.actions.length&&a.actions.length<3)warn.push(actorName(id)+'：個人動作只有 '+a.actions.length+' 個（建議 3～5 個）');
    if(!a.pet&&!a.builtin&&!Object.values(a.sprites||{}).some(Boolean))warn.push(actorName(id)+'：還沒有角色圖')}
  if(!Object.keys(derived.baked.doors||{}).length)warn.push('這間房沒有門，角色只能在時間到時直接出現');
  box.className='message'+(bad.length?' error':warn.length?' warn':'');box.replaceChildren(el('strong',bad.length?`${bad.length} 個問題`:warn.length?`${warn.length} 個提醒`:'✓ 時間表沒有問題'));
  for(const m of bad)box.append(el('div','✗ '+m));for(const m of warn)box.append(el('div','⚠ '+m));
}
// 手機預覽用：自訂角色圖轉成遊戲尺寸
async function previewActors(urls){const out=C.clone(project.actors);
  await Promise.all(Object.values(out).flatMap(a=>A.uploads(a)).map(u=>loadUpload(u).catch(()=>null)));
  for(const [id,a] of Object.entries(out)){const {actor:b,files}=A.bake(id,a,u=>{const x=assetOf(u);return x?[x.image.naturalWidth,x.image.naturalHeight]:null});out[id]=b;
    for(const f of files){const c=canvas(f.w,f.h),x=c.getContext('2d');if(f.flip){x.translate(f.w,0);x.scale(-1,1)}x.drawImage(assetOf(f.src).image,0,0,f.w,f.h);
      urls['img/spr/'+f.name+'.webp']=await new Promise(r=>c.toBlob(b=>r(URL.createObjectURL(b)),'image/webp',.9))}}
  return out}


/* ================= 音樂 ================= */
const MA=()=>typeof MuseumAudio!=='undefined'?MuseumAudio:null;let BUILTIN_SONGS=null;let musSel={song:null};let musicKey='';
const MUS_INSTR={box:'音樂盒',boxlo:'低音音樂盒',celesta:'鋼片琴',piano:'鋼琴',keys:'電鋼琴',organ:'風琴',flute:'長笛',pluck:'撥弦',uke:'烏克麗麗',sq:'方波（電玩）',pulse:'脈衝波',tri8:'三角波',vibe:'顫音琴',marimba:'木琴',bleep:'嗶嗶聲',bass:'貝斯',upright:'低音提琴',sub:'重低音',pad:'鋪底和聲'};
const MUS_AMB={birds:'鳥叫',water:'水聲',rain:'雨聲',crackle:'黑膠沙沙聲',hum:'低鳴'};
const MUS_SFX={step:'腳步',stamp:'蓋章',chest:'開寶箱',warp:'隨機傳送',ding:'電梯叮',ach:'成就解鎖',talk:'對話嗶嗶'};
const MUS_KEYS=['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
const MUS_SCALES={major:'大調',minor:'小調',harm:'和聲小調',pent:'五聲音階',dor:'多利安'};
function builtinSongs(){return BUILTIN_SONGS||=(MA()?.builtin||{})}
function allSongs(){return {...builtinSongs(),...(project.music?.songs||{})}}
function songName(id){return allSongs()[id]?.name||id}
function roomSong(r,p){const c=project.music?.rooms?.[r]||{};const def={e1:'empty',e2:'empty',e3:'empty'}[r]||r;return (p!=null&&c.periods?.[p])||c.song||def}
function editSong(id,fn){mutate(()=>{const M=project.music;M.songs??={};if(!M.songs[id])M.songs[id]=C.clone(builtinSongs()[id]);fn(M.songs[id])})}
function roomC(r=rid){const M=project.music;M.rooms??={};return M.rooms[r]??={}}
function cleanMusic(){const m=C.clone(project.music||{});for(const [k,v] of Object.entries(m.rooms||{})){if(v.periods&&!v.periods.some(Boolean))delete v.periods;if(!Object.keys(v).length)delete m.rooms[k]}for(const [k,v] of Object.entries(m.sfx||{}))if(!v.off&&(v.v??1)===1)delete m.sfx[k];return m}
function previewMusic(){return evt&&project.events?.[evt]?C.festMusic(cleanMusic(),project.events[evt],roomIds):cleanMusic()}
function syncMusic(){const A=MA();if(!A||!project?.music)return;const k=JSON.stringify([project.music,evt,evt&&project.events?.[evt]?.music]);if(k===musicKey)return;musicKey=k;const playing=A.playing,forced=musSel.forced;A.configure(previewMusic(),{base:'../'});if(playing){if(forced)A.preview(forced,period);else{A.preview(null,period);A.room(rid,period)}}}
function musicToolbar(tb){const A=MA();
  tb.append(btn('▶ 試聽這間房（'+C.PERIODS[period]+'）',()=>{syncMusic();musSel.forced=null;A.preview(null,period);A.room(rid,period);refresh()},'small primary'),
    musSel.song?btn('▶ 試聽「'+songName(musSel.song)+'」',()=>{syncMusic();musSel.forced=musSel.song;A.preview(musSel.song,period);refresh()},'small'):el('span'),
    btn('■ 停止',()=>{A.stop();refresh()},'small'),el('span',null,'sep'),el('span',A?.playing?'正在播：'+songName(A.playing):'沒有在播','sub'));}
function musicLeft(L){
  const list=el('div',null,'list');
  for(const [id,,f] of ROOMS){const c=project.music.rooms?.[id]||{},b=btn('',()=>{musSel.song=null;chooseRoom(id)},'item'+(id===rid&&!musSel.song?' active':''));
    const extra=(c.periods||[]).some(Boolean)?'・分時段':'';b.append(el('span',f+'F・'+roomLabel(id)),el('small','♪ '+songName(roomSong(id))+extra+(c.vol!=null&&c.vol!==1?'・音量 '+Math.round(c.vol*100)+'%':'')));list.append(b)}
  L.append(section('每間房的音樂',list));
  const sl=el('div',null,'list'),S=allSongs(),B=builtinSongs();
  for(const [id,sg] of Object.entries(S)){const b=btn('',()=>{musSel.song=id;refresh()},'item'+(musSel.song===id?' active':''));
    b.append(el('span',(sg.file?'🎧 ':'🎹 ')+sg.name),el('small',(B[id]?(project.music.songs?.[id]?'內建・已調整':'內建'):'自訂')+(sg.file?'・音檔':'・'+sg.bpm+' BPM')));sl.append(b)}
  const add=el('div',null,'grid2');add.append(btn('＋ 上傳音檔',()=>uploadSong(null),'small primary'),btn('＋ 新合成曲',()=>newSong(),'small'));
  L.append(section('曲庫',add,sl));
}
function newSong(from){const base=C.clone(allSongs()[from||'lobby']);delete base.file;const id='s_'+Math.random().toString(36).slice(2,7);base.name=(from?songName(from)+' 複製':'新曲子');base.seed=base.seed||from||'lobby';
  mutate(()=>{(project.music.songs??={})[id]=base;musSel.song=id})}
function uploadSong(id){const inp=el('input');inp.type='file';inp.accept='audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/ogg,.mp3,.m4a,.ogg';inp.onchange=async()=>{const f=inp.files[0];if(!f)return;
  if(f.size>12e6)return say('音檔超過 12 MB，請先壓縮（建議 128 kbps mp3，3 MB 以內）',true);
  const data=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(f)});
  let mime=/^data:([^;]+);/.exec(data)?.[1]||'';if(!/^audio\/(mpeg|mp3|mp4|x-m4a|aac|ogg)$/.test(mime)){const ext=f.name.split('.').pop().toLowerCase(),m={mp3:'audio/mpeg',m4a:'audio/mp4',ogg:'audio/ogg'}[ext];if(!m)return say('請用 mp3、m4a 或 ogg',true);mime=m}
  const file=data.replace(/^data:[^;]+;/,'data:'+mime+';');
  mutate(()=>{const M=project.music;M.songs??={};const sid=id||'f_'+Math.random().toString(36).slice(2,7);M.songs[sid]={...(M.songs[sid]||{}),name:M.songs[sid]?.name||f.name.replace(/\.[^.]+$/,'').slice(0,40),file,vol:M.songs[sid]?.vol??1,size:f.size};musSel.song=sid});
  say(f.size>3e6?'已加入，但檔案 '+(f.size/1e6).toFixed(1)+' MB 偏大，手機載入會比較慢':'已加入音檔')};inp.click()}
function songSelect(v,fn,blank){const x=el('select');if(blank){const o=el('option',blank);o.value='';x.append(o)}for(const [id,sg] of Object.entries(allSongs())){const o=el('option',(sg.file?'🎧 ':'🎹 ')+sg.name);o.value=id;x.append(o)}x.value=v||'';x.onchange=()=>fn(x.value||null);return x}
function musicInspector(box){
  if(musSel.song&&allSongs()[musSel.song])return songInspector(box,musSel.song);
  const c=project.music.rooms?.[rid]||{},s=section(roomLabel(rid)+' 的音樂');
  const l1=el('label','這間房的歌','field');l1.append(songSelect(roomSong(rid),v=>mutate(()=>{const r=roomC();const def={e1:'empty',e2:'empty',e3:'empty'}[rid]||rid;if(!v||v===def)delete r.song;else r.song=v})));s.append(l1);
  s.append(el('h4','不同時段換歌（沒選就用上面那首）'));
  for(const p of [1,2,3]){const l=el('label',C.PERIODS[p],'field');l.append(songSelect(c.periods?.[p],v=>mutate(()=>{const r=roomC();r.periods??=[null,null,null,null];r.periods[p]=v}),'（不換，用上面那首）'));s.append(l)}
  s.append(range('這間房的音量',c.vol??1,v=>mutate(()=>{roomC().vol=Math.round(v*100)/100}),0,1.5,.05),range('換房淡入淡出（秒）',c.fade??1.5,v=>mutate(()=>{roomC().fade=v}),0,6,.5));
  s.append(btn('🎹 編輯「'+songName(roomSong(rid,period))+'」',()=>{musSel.song=roomSong(rid,period);refresh()},'small'));
  box.append(s);
  const fx=section('音效');for(const [k,lab] of Object.entries(MUS_SFX)){const cfg=project.music.sfx?.[k]||{},row=el('div',null,'row');
    row.append(lbl(lab,!cfg.off,v=>mutate(()=>{const S=(project.music.sfx??={})[k]??={};S.off=!v})),el('span',null,'grow'));
    const r=el('input');r.type='range';r.min=0;r.max=2;r.step=.1;r.value=cfg.v??1;r.style.width='110px';r.onchange=()=>mutate(()=>{((project.music.sfx??={})[k]??={}).v=+r.value});
    row.append(r,btn('▶',()=>{const A=MA();A.unlock();syncMusic();A.sfx(k)},'tiny'));fx.append(row)}
  box.append(fx);
}
function songInspector(box,id){
  const sg=allSongs()[id],B=builtinSongs()[id],custom=!B,E=fn=>editSong(id,fn),s=section((sg.file?'🎧 ':'🎹 ')+sg.name);
  s.append(btn('← 回到房間設定',()=>{musSel.song=null;refresh()},'small'));
  s.append(field('曲名',sg.name,v=>E(x=>x.name=String(v).slice(0,40)||x.name),{type:'text'}));
  s.append(range('整首音量',sg.vol??1,v=>E(x=>x.vol=v),0,1.5,.05));
  if(sg.file){s.append(el('p','上傳的音檔，會一直循環播放。'+(sg.size?'大小 '+(sg.size/1e6).toFixed(1)+' MB。':'')+(sg.size>3e6?' 超過 3 MB，手機載入較慢。':''),sg.size>3e6?'bad':'sub'),btn('換檔案',()=>uploadSong(id),'small'))}
  else{
    const grid=el('div',null,'grid2');
    grid.append(field('速度（BPM）',sg.bpm,v=>E(x=>x.bpm=v),{min:40,max:200}));
    const kl=el('label','調性','field'),ks=el('select');MUS_KEYS.forEach((k,i)=>{const o=el('option',k);o.value=i;ks.append(o)});ks.value=sg.key;ks.onchange=()=>E(x=>x.key=+ks.value);kl.append(ks);grid.append(kl);
    const sl=el('label','音階','field'),ss=el('select');for(const [k,v] of Object.entries(MUS_SCALES)){const o=el('option',v);o.value=k;ss.append(o)}ss.value=sg.scale;ss.onchange=()=>E(x=>x.scale=ss.value);sl.append(ss);grid.append(sl);
    const bl=el('label','拍子','field'),bs=el('select');for(const [k,v] of [[3,'三拍（圓舞曲）'],[4,'四拍']]){const o=el('option',v);o.value=k;bs.append(o)}bs.value=sg.beats;bs.onchange=()=>E(x=>x.beats=+bs.value);bl.append(bs);grid.append(bl);
    s.append(grid);
    const part=(k,lab)=>{if(!sg[k])return;const row=el('div',null,'row'),is=el('select');for(const [n,t] of Object.entries(MUS_INSTR)){const o=el('option',t);o.value=n;is.append(o)}is.value=sg[k].i;is.onchange=()=>E(x=>x[k].i=is.value);
      row.append(el('strong',lab),is);s.append(row,range(lab+'音量',sg[k].v,v=>E(x=>x[k].v=Math.round(v*100)/100),0,.8,.01))};
    s.append(el('h4','樂器'));part('lead','主旋律');part('acc','伴奏');part('bass','低音');part('pad','鋪底');
    if(sg.drums)s.append(range('鼓組音量',sg.dv??1,v=>E(x=>x.dv=v),0,2,.05));
    if(sg.lead)s.append(range('旋律密度',sg.lead.den,v=>E(x=>x.lead.den=v),.2,.95,.01));
    s.append(range('殘響',sg.rev??.2,v=>E(x=>x.rev=v),0,.8,.01));
    s.append(el('h4','環境音'));const am=el('div',null,'row');for(const [k,t] of Object.entries(MUS_AMB))am.append(lbl(t,(sg.amb||[]).includes(k),v=>E(x=>{const a=new Set(x.amb||[]);v?a.add(k):a.delete(k);x.amb=[...a]})));s.append(am);
    if(sg.amb?.length)s.append(range('環境音音量',sg.av??1,v=>E(x=>x.av=v),0,2,.05));
    s.append(btn('🎲 換一段旋律',()=>E(x=>x.seed=Math.random().toString(36).slice(2,8)),'small'));
  }
  const used=ROOMS.filter(([r])=>[0,1,2,3].some(p=>roomSong(r,p)===id)).map(([r])=>roomLabel(r));
  s.append(el('p',used.length?'用在：'+used.join('、'):'還沒有房間用這首。','sub'));
  const act=el('div',null,'row');
  act.append(btn('▶ 試聽',()=>{syncMusic();musSel.forced=id;MA().preview(id,period);refresh()},'small primary'));
  if(!sg.file)act.append(btn('複製成新歌',()=>newSong(id),'small'));
  act.append(btn('套用到這間房',()=>mutate(()=>{roomC().song=id}),'small'));
  if(B&&project.music.songs?.[id])act.append(btn('還原內建',()=>mutate(()=>{delete project.music.songs[id]}),'small'));
  if(custom)act.append(btn('刪除',()=>{if(!confirm('刪除「'+sg.name+'」？用到它的房間會改回原本的歌。'))return;mutate(()=>{delete project.music.songs[id];for(const r of Object.values(project.music.rooms||{})){if(r.song===id)delete r.song;if(r.periods)r.periods=r.periods.map(x=>x===id?null:x)}musSel.song=null})},'small danger'));
  s.append(act);box.append(s);
}
function musicValidation(box){const warn=[],S=allSongs();
  for(const [id,sg] of Object.entries(project.music.songs||{}))if(sg.file&&sg.size>3e6)warn.push('「'+sg.name+'」音檔 '+(sg.size/1e6).toFixed(1)+' MB，建議壓到 3 MB 以內');
  for(const [r,c] of Object.entries(project.music.rooms||{}))for(const x of [c.song,...(c.periods||[])])if(x&&!S[x])warn.push(roomLabel(r)+'：找不到曲子 '+x);
  if(!MA()?.supported)warn.push('這個瀏覽器不支援 Web Audio，無法試聽');
  box.className='message'+(warn.length?' warn':'');box.replaceChildren(el('strong',warn.length?warn.length+' 個提醒':'✓ 音樂設定沒有問題'));for(const m of warn)box.append(el('div','⚠ '+m))}

/* ================= 街機（換小遊戲的圖） =================
   圖格清單、畫法都在 img/arcade/games.js（遊戲用同一份），這裡只負責換圖和調整。
   project.arcade＝{art:{圖格:{f:[上傳圖代號],k,x,y,flip,c}},tint:{顏色格:'#rrggbb'}} */
const FA=window.FWArcade,ag={game:'dust',key:'dust.player',run:null,auto:true,side:null,acc:0,overT:0,cv:null,n:0};
const agGame=()=>FA.GAMES.find(x=>x.id===ag.game),agSlots=(id=ag.game)=>FA.SLOTS.filter(s=>s.game===id);
const agArt=key=>project.arcade?.art?.[key]||null;
const agBack=s=>!!(s.cover||s.tile);
const agSize=s=>{const [,,w,h]=s.b,f=agBack(s)?3:Math.max(3,Math.ceil(360/Math.max(w,h)));return [w*f,h*f]};
const cleanArcade=()=>FA.normArt(project.arcade);
function agEdit(fn){mutate(()=>{const c=FA.normArt(project.arcade);fn(c);project.arcade=FA.normArt(c)})}
function agSkin(cfg=project.arcade){const im={},need=[];for(const u of FA.artUploads(cfg)){const a=assetOf(u);if(a)im[u]=a.image;else if(project.uploads[u])need.push(u)}FA.setSkin(cfg,im);
  if(need.length)Promise.all(need.map(u=>loadUpload(u).then(()=>1).catch(()=>0))).then(r=>{if(r.some(Boolean)&&tab==='arcade'){agSkin();agThumbs()}})}
let agPeople=null;const loadAgPeople=()=>agPeople||=FA.loadPeople(p=>img('../'+p)).then(()=>{if(tab==='arcade')agThumbs()});
// 縮圖：照實際範圍畫；raw＝只畫內建的圖
function agThumb(c,s,raw){const x=c.getContext('2d'),[bx,by,bw,bh]=s.b,pad=agBack(s)?0:.12,k=Math.min(c.width/(bw*(1+pad*2)),c.height/(bh*(1+pad*2)));x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,c.width,c.height);
  x.setTransform(k,0,0,k,c.width/2-(bx+bw/2)*k,c.height/2-(by+bh/2)*k);if(agBack(s)){x.beginPath();x.rect(bx,by,bw,bh);x.clip()}
  FA.put(x,s.key,0,0,{raw,f:raw?0:performance.now()/90});if(!agBack(s)&&!raw){x.strokeStyle='#77d5f0aa';x.lineWidth=1/k;x.setLineDash([4/k,4/k]);x.strokeRect(bx,by,bw,bh)}}
function agThumbs(only){for(const c of document.querySelectorAll('canvas[data-ag]')){const s=FA.SLOTS.find(q=>q.key===c.dataset.ag);if(s&&(!only||s.key===only))agThumb(c,s,c.dataset.raw==='1')}}
async function agUpload(s,files){files=[...files].slice(0,s.max||1);if(!files.length)return;
  let ids=[],keyed=false;const label=agGame().name+' '+s.name;
  if(agBack(s)){const u=await prepImage(files[0],{key:true,max:1600}),id='upload-'+C.uid('arc').slice(4);project.uploads[id]={name:label.slice(0,150),w:u.w,h:u.h,data:u.data};await loadUpload(id);ids=[id];keyed=u.keyed}
  else({ids,keyed}=await addSprites(files,label));
  ag.key=s.key;agEdit(c=>{const old=c.art[s.key]||{};c.art[s.key]={k:1,x:0,y:0,flip:old.flip,c:old.c,f:ids}});say((keyed?'已去除綠幕，':'')+'換好「'+s.name+'」'+(ids.length>1?'，共 '+ids.length+' 張':''))}
function agPick(s){askFiles((s.max||1)>1,fs=>agUpload(s,fs))}
// 參考圖：把內建的圖照建議大小存成透明 PNG，拿去當底稿
function agRef(s){const [w,h]=agSize(s),c=canvas(w,h),x=c.getContext('2d'),k=w/s.b[2];x.setTransform(k,0,0,k,-s.b[0]*k,-s.b[1]*k);FA.put(x,s.key,0,0,{raw:true});c.toBlob(b=>download(b,'街機_'+agGame().name+'_'+s.name.replace(/[^\p{L}\p{N}]+/gu,'-')+'_'+w+'x'+h+'.png'),'image/png')}
function arcadeToolbar(tb){const n=agSlots().filter(s=>agArt(s.key)).length;
  tb.append(el('strong',agGame().icon+' '+agGame().name),el('span','換了 '+n+'／'+agSlots().length+' 格','sub'),el('span',null,'grow'),
    btn('這款全部還原',()=>{if(confirm('把「'+agGame().name+'」的圖和顏色全部換回內建的？可以用復原找回。'))agEdit(c=>{for(const s of agSlots())delete c.art[s.key];for(const t of FA.TINTS)if(t.game===ag.game)delete c.tint[t.key]})},'small danger'))}
function arcadeLeft(L){const list=el('div',null,'list ag-games');
  for(const G of FA.GAMES){const all=agSlots(G.id),n=all.filter(s=>agArt(s.key)).length,b=btn('',()=>{ag.game=G.id;ag.key=all[0].key;ag.side=null;agStart(true);$('textPane').scrollTop=0;refresh()},'item'+(G.id===ag.game?' active':''));b.append(el('span',G.icon+' '+G.name),el('small',n+'／'+all.length));list.append(b)}
  L.append(section('六台機台',list),section('怎麼換圖',el('p','一格一格換就好，還沒換的會沿用現在的圖。','sub'),el('p','角色和物件請用去背 PNG，或把背景塗成純綠色 #00FF00，會自動去背並裁掉空白。','sub'),el('p','換圖不會改變碰撞範圍和難度。虛線框是遊戲裡預留的大小。','sub')))}
function renderArcade(){agSkin();loadAgPeople();const P=$('textPane'),top=P.scrollTop,grid=el('div',null,'ag-grid');
  for(const s of agSlots()){const a=agArt(s.key),box=el('div',null,'ag-slot'+(s.key===ag.key?' active':'')+(a?' own':'')+(agBack(s)?' wide':'')),[w,h]=agSize(s),pics=el('div',null,'ag-pics');box.dataset.slot=s.key;
    const mk=(raw,cw,ch)=>{const c=canvas(cw,ch);c.dataset.ag=s.key;if(raw)c.dataset.raw='1';return c},r=s.b[2]/s.b[3],cw=agBack(s)?480:220,ch=agBack(s)?Math.round(480/r):200;pics.append(mk(false,cw,ch));
    if(a){const o=mk(true,agBack(s)?160:80,agBack(s)?Math.round(160/r):80);o.className='ag-old';o.title='原本的圖';pics.append(o)}
    const row=el('div',null,'row');row.append(btn(a?'換一張':'＋ 換圖',e=>{e.stopPropagation();agPick(s)},'small primary'),btn('參考圖',e=>{e.stopPropagation();agRef(s)},'small'));if(a)row.append(btn('還原',e=>{e.stopPropagation();agEdit(c=>delete c.art[s.key])},'small'));
    box.append(pics,el('strong',s.name),el('small',(s.max>1?'最多 '+s.max+' 張・':'')+'建議 '+w+'×'+h),row);
    box.onclick=()=>{if(ag.key!==s.key){ag.key=s.key;refresh()}};
    box.ondragover=e=>{e.preventDefault();box.classList.add('over')};box.ondragleave=()=>box.classList.remove('over');box.ondrop=e=>{e.preventDefault();box.classList.remove('over');agUpload(s,[...e.dataTransfer.files].filter(f=>f.type.startsWith('image/'))).catch(x=>say(x.message,true))};
    grid.append(box)}
  const kids=[grid],T=FA.TINTS.filter(t=>t.game===ag.game);
  if(T.length){const row=el('div',null,'ag-tints');for(const t of T){const l=el('label',null,'row'),i=el('input');i.type='color';i.value=project.arcade?.tint?.[t.key]||t.def;i.oninput=()=>{const c=C.clone(cleanArcade());c.tint[t.key]=i.value;agSkin(c)};i.onchange=()=>agEdit(c=>{c.tint[t.key]=i.value});l.append(i,document.createTextNode(t.name));row.append(l)}kids.push(el('h3','顏色（路面會動，由程式畫，只換顏色）'),row)}
  P.replaceChildren(...kids);P.scrollTop=top;agThumbs()}
function agSlider(label,v,min,max,step,set){const l=el('label',null,'field'),t=el('span',label+'：'+v),i=el('input');i.type='range';i.min=min;i.max=max;i.step=step;i.value=v;
  i.oninput=()=>{t.textContent=label+'：'+i.value;const c=C.clone(cleanArcade());if(c.art[ag.key]){set(c.art[ag.key],+i.value);agSkin(c);agThumbs(ag.key)}};i.onchange=()=>{ag.focus=label;agEdit(c=>{if(c.art[ag.key])set(c.art[ag.key],+i.value)})};if(ag.focus===label){ag.focus=null;queueMicrotask(()=>i.focus({preventScroll:true}))}// 用方向鍵微調時，重畫後焦點留在同一條
  l.append(t,i);return l}
function arcadeInspector(box){const G=agGame(),s=FA.SLOTS.find(x=>x.key===ag.key),a=agArt(ag.key);if(!ag.run)agStart(true);
  const p=section('試玩'),row=el('div',null,'row');row.append(btn(ag.auto?'▶ 自己玩':'↻ 重來',e=>{e.currentTarget.blur();agStart(false);refresh()},'small primary'),btn(ag.auto?'✓ 自動示範':'自動示範',()=>{agStart(true);refresh()},'small'+(ag.auto?' active':'')));
  if(G.sides)row.append(choice(G.sides,ag.side||G.sides[0][0],v=>{ag.side=v;agStart(ag.auto);refresh()}));
  p.append(agCanvas(),row,el('p',ag.auto?'電腦自己玩，換圖會馬上看到。':G.how+G.keys,'sub'));box.append(p);
  if(!s)return;const q=section('調整：'+s.name);if(s.tip)q.append(el('p',s.tip,'sub'));
  if(!a){q.append(el('p','這格還是內建的圖。換圖之後可以在這裡調大小、位置和左右翻面。','sub'),btn('＋ 換圖',()=>agPick(s),'small primary'));box.append(q);return}
  const mx=agBack(s)?120:Math.max(20,Math.round(Math.max(s.b[2],s.b[3])/2));
  q.append(agSlider('大小',a.k??1,.3,2.5,.05,(x,v)=>x.k=v),agSlider('左右',a.x??0,-mx,mx,1,(x,v)=>x.x=v),agSlider('上下',a.y??0,-mx,mx,1,(x,v)=>x.y=v),lbl('左右翻面',!!a.flip,v=>agEdit(c=>c.art[s.key].flip=v)));
  if(s.round)q.append(lbl('加圓底（去背的角色用）',!!a.c,v=>agEdit(c=>c.art[s.key].c=v)));
  q.append(btn('大小位置歸零',()=>agEdit(c=>Object.assign(c.art[s.key],{k:1,x:0,y:0,flip:0})),'small'));box.append(q)}
function agStart(auto){const G=agGame();ag.auto=auto;ag.acc=0;ag.overT=0;ag.n=0;ag.run=G.create({rnd:Math.random,names:['測試遊戲'],sound(){},rm:false,side:ag.side||G.sides?.[0][0]})}
function agCanvas(){if(ag.cv)return ag.cv;const c=ag.cv=canvas(720,800);c.className='ag-play';c.setAttribute('aria-label','小遊戲試玩畫面');
  const P=t=>e=>{if(ag.auto||!ag.run||ag.run.over)return;if(t==='move'&&e.pointerType==='mouse'&&!e.buttons&&!['dust','merge'].includes(ag.game))return;e.preventDefault();const r=c.getBoundingClientRect();ag.run.pointer(t,(e.clientX-r.left)/r.width*FA.W,(e.clientY-r.top)/r.height*FA.H,e.pointerId)};
  c.onpointerdown=e=>{try{c.setPointerCapture(e.pointerId)}catch(x){}P('down')(e)};c.onpointermove=P('move');c.onpointerup=c.onpointercancel=P('up');return c}
function agTick(dt){const R=ag.run;if(!R||!ag.cv)return;
  if(!document.querySelector('dialog[open]')){if(R.over){ag.overT+=dt;if(ag.auto&&ag.overT>1500)return agStart(true)}else{ag.acc+=dt/1000;while(ag.acc>=1/120&&!R.over){if(ag.auto&&ag.n++%6===0&&Math.random()<.85)R.bot();R.update(1/120);ag.acc-=1/120}}}
  const x=ag.cv.getContext('2d');x.setTransform(2,0,0,2,0,0);R.draw(x);
  if(R.over){x.fillStyle='#180f16cc';x.fillRect(0,160,FA.W,80);x.fillStyle='#ffe28a';x.font='900 24px sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText('結束　'+R.score+' 分',FA.W/2,200)}
  const s=FA.SLOTS.find(q=>q.key===ag.key);if(s?.max>1&&agArt(s.key)?.f.length>1)agThumbs(s.key)}
const AG_KEY={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',ArrowUp:'a',KeyW:'a',Space:'a'};
function agKey(e,down){if(tab!=='arcade'||ag.auto||!ag.run)return false;const k=AG_KEY[e.code]||(/^(?:Digit|Numpad)([1-8])$/.exec(e.code)||[])[1];if(!k||down&&e.target.tagName==='BUTTON'&&e.code==='Space')return false;e.preventDefault();if(!e.repeat)ag.run.press(k,down);return true}
// 檢查：找不到圖、太小會糊、比例差太多
function agIssues(){const bad=[],warn=[];for(const s of FA.SLOTS){const a=agArt(s.key);if(!a)continue;const G=FA.GAMES.find(x=>x.id===s.game),nm='「'+G.name+'」的'+s.name,us=a.f.map(u=>project.uploads[u]);
    if(us.some(u=>!u)){bad.push({art:s.key,text:nm+'：圖片找不到，請重新換圖'});continue}
    const [,,w,h]=s.b,u=us[0],need=agBack(s)?1.5:2;if(u.w<w*need&&u.h<h*need)warn.push({art:s.key,text:nm+'：圖只有 '+u.w+'×'+u.h+'，放大會糊（建議 '+agSize(s).join('×')+'）'});
    const r=(u.w/u.h)/(w/h);if(s.cover&&(r>1.6||r<.62))warn.push({art:s.key,text:nm+'：比例和畫面差很多，會被裁掉不少（建議 '+agSize(s).join('×')+'）'})}
  return {bad,warn}}
function arcadeValidation(box){const {bad,warn}=agIssues(),n=FA.SLOTS.filter(s=>agArt(s.key)).length;box.className='message'+(bad.length?' error':warn.length?' warn':'');
  box.replaceChildren(el('strong',bad.length?bad.length+' 個問題':warn.length?warn.length+' 個提醒':'✓ 六台共換了 '+n+'／'+FA.SLOTS.length+' 格'));for(const m of bad)box.append(el('div','✗ '+m.text));for(const m of warn)box.append(el('div','⚠ '+m.text))}
// 手機預覽用：上傳圖直接當遊戲圖
async function previewArcade(urls){await Promise.all(FA.artUploads(project.arcade).map(u=>loadUpload(u).catch(()=>null)));const c=cleanArcade();for(const [k,a] of Object.entries(c.art))if(!a.f.every(assetOf))delete c.art[k];
  const {arcade,files}=FA.bakeArt(c,u=>{const i=assetOf(u).image;return [i.naturalWidth,i.naturalHeight]});for(const f of files)urls['img/arcade/'+f.file]=new URL(assetOf(f.src).src,location.href).href;return arcade}

/* ================= 電子門票 =================
   排版、畫法、預設內容都在 tools/museum2/print_core.js（遊戲同一份）。
   project.ticket＝整份門票；和預設一樣時是 {}。上傳的圖重建時輸出到 img/ticket。 */
const PR=MuseumPrint,BG=MuseumBadge,GD_HEAD={title:'標題',sub:'副標題',f1:'1F 名稱',f2:'2F 名稱'};
const tk={panel:'bg',sel:null,name:'珞珞',color:null,avatar:null,live:null,drag:null,cv:null,snap:[]};
const TK_NAME={brand1:'館名（英）',brand2:'館名（英）副標',brand3:'館名（中）',line1:'上方線條',avatar:'頭像框',title:'標題',visitor:'「訪客」小字',name:'暱稱',line2:'暱稱底線',dateLabel:'「參觀日期」小字',date:'日期',serialLabel:'「票號」小字',serial:'票號',line3:'下方線條',slogan:'標語',seal:'印章',stubDate:'票根日期',stubSerial:'票根票號',line4:'票根線條'};
const TK_COL=[['dark','深色（跟配色）'],['light','淺色（跟配色）'],['paper','紙色'],['ink','墨色'],['muted','次要文字'],['rule','線條色']];
const tkDoc=()=>tk.live||(tk.cache?.src===project.ticket?tk.cache.doc:(tk.cache={src:project.ticket,doc:PR.ticket(project.ticket)}).doc);
const tkEl=(d=tkDoc())=>d.els.find(e=>e.id===tk.sel);
const tkName=e=>e.name||TK_NAME[e.id]||(e.t==='text'?(e.bind?PR.BIND[e.bind]:e.text||'（空白文字）'):{rect:'色塊',img:'圖片',seal:'印章',avatar:'頭像框'}[e.t]);
function tkEdit(fn){tk.live=null;mutate(()=>{const d=PR.ticket(project.ticket);fn(d);project.ticket=PR.cleanTicket(d)||{}})}
const tkSet=(k,v)=>tkEdit(d=>{const e=tkEl(d);if(e)if(v===undefined)delete e[k];else e[k]=v});
const today0=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const tkInfo=(name=tk.name)=>{const date=today0();return {name,date,serial:'FW-'+date.replaceAll('-','')+'-0A1B2C',color:tk.color,avatar:tk.avatar}};
// 圖片：還沒讀進來的先讀，讀好再畫一次
const tkImgs=new Map();
function tkImg(id){const a=assetOf(id);if(a)return a.image;if(tkImgs.get(id))return tkImgs.get(id)===1?null:tkImgs.get(id);tkImgs.set(id,1);
  const p=project.uploads[id]?loadUpload(id).then(()=>tkImgs.delete(id)):/^img\//.test(id)?img('../'+id).then(i=>tkImgs.set(id,i)):null;p?.then(()=>{if(tab==='ticket'){tkDraw();tkThumbs()}}).catch(()=>{});return null}
function tkFace(a){if(!a)return null;if(a.src)return tkImg(a.src);if(a.actor)return project.actors[a.actor]?sprImg(a.actor)?.im||null:null;return tkImg('img/spr/'+a.id+'_0.webp')}
function tkThumbs(){for(const c of document.querySelectorAll('canvas[data-av]')){const a=tkDoc().avatars.find(x=>x.id===c.dataset.av),im=tkFace(a),x=c.getContext('2d');x.clearRect(0,0,c.width,c.height);if(!im){if(a?.actor)setTimeout(()=>{if(c.isConnected&&project.actors[a.actor]&&!c.dataset.n){c.dataset.n=1;tkThumbs();tkDraw()}},600);continue}const w=im.naturalWidth||im.width,h=im.naturalHeight||im.height,k=Math.min(c.width/w,c.height/h);x.imageSmoothingEnabled=!!a.src;x.drawImage(im,(c.width-w*k)/2,(c.height-h*k)/2,w*k,h*k)}}
const tkThumb=id=>{const c=canvas(60,72);c.dataset.av=id;return c};
const tkCur=()=>{const d=tkDoc(),vis=d.avatars.filter(a=>!a.hide);if(!vis.some(a=>a.id===tk.avatar))tk.avatar=(vis[0]||d.avatars[0]).id;if(!d.colors.some(c=>c.id===tk.color))tk.color=d.colors[0].id};
const tkB=(e,info=tkInfo())=>PR.bounds(tk.cv.getContext('2d'),tkDoc(),e,info);
const tkHandle=(e,b)=>e.t==='text'||e.t==='seal'||e.t==='rect'||e.t==='img'||e.t==='avatar'?[b[0]+b[2],b[1]+b[3]]:null;
function tkDraw(){if(!tk.cv)return;tkCur();const g=tk.cv.getContext('2d'),d=tkDoc(),av=d.avatars.find(a=>a.id===tk.avatar);PR.draw(g,d,tkInfo(),{face:tkFace(av),smooth:!!av.src,im:tkImg});
  const e=tkEl(d);if(e){const b=tkB(e),h=tkHandle(e,b);g.save();g.strokeStyle='#77d5f0';g.lineWidth=2;g.setLineDash([8,5]);g.strokeRect(b[0]-3,b[1]-3,b[2]+6,b[3]+6);g.setLineDash([]);if(h){g.fillStyle='#fff';g.fillRect(h[0]-5,h[1]-5,14,14);g.strokeRect(h[0]-5,h[1]-5,14,14)}
    g.strokeStyle='#ff6bd6';g.lineWidth=1.5;for(const [ax,v] of tk.snap){g.beginPath();if(ax==='x'){g.moveTo(v,0);g.lineTo(v,PR.TH)}else{g.moveTo(0,v);g.lineTo(PR.TW,v)}g.stroke()}g.restore()}}
function tkCanvas(){if(tk.cv)return tk.cv;const c=tk.cv=canvas(PR.TW,PR.TH);c.className='tk-cv';c.tabIndex=0;c.setAttribute('aria-label','電子門票編輯畫面');
  const P=e=>{const r=c.getBoundingClientRect();return [(e.clientX-r.left)/r.width*PR.TW,(e.clientY-r.top)/r.height*PR.TH]};
  c.onpointerdown=e=>{const [x,y]=P(e),cur=tkEl(),pad=e.pointerType==='touch'?16:8;let mode=null;
    if(cur&&!cur.hide){const b=tkB(cur),h=tkHandle(cur,b);if(h&&Math.abs(x-h[0]-2)<pad+4&&Math.abs(y-h[1]-2)<pad+4)mode='size'}
    if(!mode){const inside=q=>{const b=tkB(q),m=q.t==='rect'?6:2;return !q.hide&&x>=b[0]-m&&x<=b[0]+b[2]+m&&y>=b[1]-m&&y<=b[1]+b[3]+m};const hit=[...tkDoc().els].reverse().find(inside);
      tk.sel=hit?.id||null;tk.panel=hit?'el':tk.panel==='el'?'bg':tk.panel;if(hit)mode='move'}
    refresh();c.focus({preventScroll:true});if(!mode)return;e.preventDefault();try{c.setPointerCapture(e.pointerId)}catch(_){}
    const el0=C.clone(tkEl());tk.drag={mode,x,y,e:el0,b:tkB(el0),moved:false}};
  c.onpointermove=e=>{const D=tk.drag;if(!D)return;const [x,y]=P(e);let dx=x-D.x,dy=y-D.y;if(!D.moved&&Math.hypot(dx,dy)<3)return;D.moved=true;tk.live??=PR.ticket(project.ticket);const q=tkEl();if(!q)return;tk.snap=[];const o=D.e;
    if(D.mode==='move'){if(e.shiftKey)Math.abs(dx)>Math.abs(dy)?dy=0:dx=0;if(!e.altKey)[dx,dy]=tkSnap(D.b,dx,dy,o.id);q.x=Math.round(o.x+dx);q.y=Math.round(o.y+dy)}
    else if(o.t==='text')q.size=C.clamp(Math.round(o.size*Math.max(.1,(D.b[3]+dy)/D.b[3])),6,300);
    else if(o.t==='seal'){q.r=C.clamp(Math.round(o.r+Math.max(dx,dy)/1),8,300);q.size=C.clamp(Math.round(o.size*q.r/o.r),6,200)}
    else{q.w=Math.max(1,Math.round(o.w+dx));q.h=Math.max(1,Math.round(o.h+dy));if(o.t==='img'&&!e.shiftKey)q.h=Math.max(1,Math.round(q.w*o.h/o.w))}
    tkDraw()};
  const up=()=>{const D=tk.drag;if(!D)return;tk.drag=null;tk.snap=[];const live=tk.live;if(D.moved&&live){const q=C.clone(tkEl(live));tkEdit(d=>{const i=d.els.findIndex(x=>x.id===q.id);if(i>=0)d.els[i]=q})}else tkDraw()};
  c.onpointerup=up;c.onpointercancel=()=>{tk.drag=null;tk.live=null;tk.snap=[];tkDraw()};return c}
// 靠近其他元件的邊或中線、票面中線時吸過去（按住 Alt 不吸）
function tkSnap(b,dx,dy,id){const xs=[449,PR.TW/2,1044],ys=[PR.TH/2];for(const e of tkDoc().els){if(e.id===id||e.hide)continue;const q=tkB(e);xs.push(q[0],q[0]+q[2]/2,q[0]+q[2]);ys.push(q[1],q[1]+q[3]/2,q[1]+q[3])}
  const near=(list,a,w,ax)=>{let best=null;for(const v of list)for(const o of [0,w/2,w]){const d=v-(a+o);if(Math.abs(d)<6&&(!best||Math.abs(d)<Math.abs(best[0])))best=[d,v]}if(best)tk.snap.push([ax,best[1]]);return best?.[0]||0};
  return [dx+near(xs,b[0]+dx,b[2],'x'),dy+near(ys,b[1]+dy,b[3],'y')]}
function ticketKeys(e,k){if(!tkEl())return;const d={arrowleft:[-1,0],arrowright:[1,0],arrowup:[0,-1],arrowdown:[0,1]}[k];if(d){e.preventDefault();const n=e.shiftKey?10:1;tkEdit(q=>{const o=tkEl(q);o.x+=d[0]*n;o.y+=d[1]*n})}else if(k==='delete'||k==='backspace'){e.preventDefault();tkRemove()}}
function tkRemove(){const e=tkEl();if(!e)return;const n=tkName(e);tkEdit(d=>{d.els=d.els.filter(x=>x.id!==tk.sel)});tk.sel=null;tk.panel='bg';refresh();say('已刪除「'+n+'」，可以用復原找回')}
function tkAdd(e){e.id=C.uid('el').replace(/[^A-Za-z0-9_-]/g,'');tk.sel=e.id;tk.panel='el';tkEdit(d=>d.els.push(e))}
async function tkUpload(f,label,{key=true,max=1200}={}){const u=await prepImage(f,{key,max}),id='upload-'+C.uid('tk').slice(3).replace(/[^A-Za-z0-9-]/g,'');project.uploads[id]={name:label.slice(0,150),w:u.w,h:u.h,data:u.data};await loadUpload(id);if(u.keyed)say('已去除綠幕');return {id,w:u.w,h:u.h}}
const tkAddImage=()=>askFiles(false,async([f])=>{const u=await tkUpload(f,'門票圖片 '+f.name),k=Math.min(1,260/Math.max(u.w,u.h));tkAdd({t:'img',src:u.id,x:470,y:200,w:Math.round(u.w*k),h:Math.round(u.h*k)})});
function ticketToolbar(tb){if(!tk.drag)tk.live=null;const P=(id,t)=>btn(t,()=>{tk.panel=id;if(id!=='el')tk.sel=null;refresh()},'tool small'+(tk.panel===id?' active':''));
  tb.append(btn('＋ 文字',()=>tkAdd({t:'text',text:'新的文字',x:480,y:300,size:28,color:'ink',weight:800})),btn('＋ 圖片',tkAddImage),btn('＋ 線條／色塊',()=>tkAdd({t:'rect',x:400,y:300,w:200,h:4,color:'rule'})),el('span',null,'sep'),
    P('bg','🖼 底圖與紙張'),P('colors','🎨 配色'),P('avatars','🙂 頭像'),el('span',null,'grow'),
    btn('整張還原成預設',()=>{if(confirm('把門票的文字、位置、圖片、配色和頭像全部還原成預設？可以用復原找回。')){tk.sel=null;tk.panel='bg';tk.live=null;mutate(()=>project.ticket={})}},'small danger'))}
function ticketLeft(L){const list=el('div',null,'list');
  for(const e of [...tkDoc().els].reverse()){const b=btn('',()=>{tk.sel=e.id;tk.panel='el';refresh()},'item'+(e.id===tk.sel?' active':'')+(e.hide?' dim':''));b.append(el('span',{text:'Ｔ',rect:'▬',img:'🖼',seal:'◎',avatar:'🙂'}[e.t]+'　'+tkName(e),'grow'),el('small',e.hide?'已隱藏':e.bind?'自動帶入':''));list.append(b)}
  const add=el('select');add.append(new Option('＋ 加一個自動帶入的欄位…',''));for(const [k,n] of Object.entries(PR.BIND))add.append(new Option(n,k));add.onchange=()=>{if(add.value)tkAdd({t:'text',bind:add.value,x:480,y:300,size:28,color:'ink',weight:800})};
  L.append(section('元件（上面的蓋住下面的）',list,add),section('票券製作視窗',el('p','視窗上的標題、說明和按鈕文字，在「📝 文字」分頁的「數位門票」裡改。','sub'),btn('到文字分頁',()=>setTab('texts'),'small')))}
function renderTicketPane(){const P=$('textPane');P.classList.add('pr-pane');tkCur();if(!P.contains(tk.cv)||!tk.test?.isConnected){tk.test=el('div',null,'tk-test');tk.avs=el('div',null,'tk-test');P.replaceChildren(tkCanvas(),tk.test,tk.avs)}
  const d=tkDoc(),i=el('input');i.type='text';i.maxLength=18;i.value=tk.name;i.placeholder='參觀者';i.setAttribute('aria-label','試試看的暱稱');i.oninput=()=>{tk.name=i.value;tkDraw()};
  tk.test.replaceChildren(el('strong','試試看'),i,btn('最長的暱稱',()=>{tk.name='這是一個剛剛好十八個字的超長暱稱測試';i.value=tk.name;tkDraw()}),btn('不填暱稱',()=>{tk.name='';i.value='';tkDraw()}),...d.colors.map(c=>{const b=btn('',()=>{tk.color=c.id;refresh()},'tk-sw'+(c.id===tk.color?' active':''));b.style.background=c.dark;b.title=c.name;b.setAttribute('aria-label','配色：'+c.name);return b}));
  tk.avs.replaceChildren((()=>{const w=el('div',null,'tk-av');for(const a of d.avatars.filter(a=>!a.hide)){const b=btn('',()=>{tk.avatar=a.id;refresh()},a.id===tk.avatar?'active':'');b.title=a.name;b.setAttribute('aria-label','頭像：'+a.name);b.append(tkThumb(a.id));w.append(b)}return w})(),el('span','這一排只是預覽用，不會改到門票。','sub'));tkDraw();tkThumbs()}
function colorIn(v,fn,label,live){const i=el('input');i.type='color';i.value=v;if(label)i.setAttribute('aria-label',label);if(live)i.oninput=()=>live(i.value);i.onchange=()=>fn(i.value);return i}
function tkColor(label,e,key){const w=el('label',label,'field'),r=el('div',null,'row'),s=el('select'),v=e[key],own=!PR.TOKENS.includes(v),pal=tkDoc().colors.find(c=>c.id===tk.color)||tkDoc().colors[0];for(const [k,n] of TK_COL)s.append(new Option(n,k));s.append(new Option('自訂顏色','own'));s.value=own?'own':v;s.onchange=()=>tkSet(key,s.value==='own'?PR.paint(v,pal):s.value);r.append(s);if(own)r.append(colorIn(v,x=>tkSet(key,x),label));w.append(r);return w}
// 打字、拉滑桿時先畫在畫面上，放開才記一次復原
function tkText(label,v,key,max){const w=el('label',label,'field'),i=el('input');i.type='text';i.maxLength=max;i.value=v;i.oninput=()=>{tk.live??=PR.ticket(project.ticket);const e=tkEl();if(e)e[key]=i.value;tkDraw()};i.onchange=()=>tkSet(key,i.value);w.append(i);return w}
function moveIn(a,i,d){const j=i+d;if(j<0||j>=a.length)return;[a[i],a[j]]=[a[j],a[i]]}
function ticketInspector(box){const d=tkDoc(),e=tkEl(d);
  if(tk.panel==='el'&&e){const s=section(tkName(e)),n=(l,k,o={})=>field(l,e[k]??'',v=>tkSet(k,v),o),row=(...x)=>{const r=el('div',null,'row');r.append(...x);return r};
    if(e.t==='text'){if(e.bind)s.append(el('p','這裡會自動填入：'+PR.BIND[e.bind]+'。只能改位置和樣式。','sub'));else s.append(tkText('文字',e.text,'text',120));
      s.append(row(n('字級','size',{min:6,max:300}),(()=>{const l=el('label','粗細','field'),q=el('select');for(const [v,t] of [[400,'一般'],[500,'中等'],[700,'粗'],[800,'特粗'],[900,'最粗']])q.append(new Option(t,v));q.value=[400,500,700,800,900].reduce((a,b)=>Math.abs(b-e.weight)<Math.abs(a-e.weight)?b:a);q.onchange=()=>tkSet('weight',+q.value);l.append(q);return l})()),tkColor('顏色',e,'color'),
        choice([['left','靠左'],['center','置中'],['right','靠右']],e.align||'left',v=>tkSet('align',v==='left'?undefined:v)),field('最大寬度（0＝不限制，超過會自動壓窄）',e.max||0,v=>tkSet('max',v||undefined),{min:0,max:1200}))}
    if(e.t==='rect')s.append(row(n('寬','w',{min:1,max:2400}),n('高','h',{min:1,max:1240})),tkColor('顏色',e,'color'));
    if(e.t==='img')s.append(row(n('寬','w',{min:1,max:2400}),n('高','h',{min:1,max:1240})),btn('換一張圖',()=>askFiles(false,async([f])=>{const u=await tkUpload(f,'門票圖片 '+f.name);tkEdit(q=>{const o=tkEl(q);o.src=u.id;o.h=Math.max(1,Math.round(o.w*u.h/u.w))})})),el('p','拖角落會等比例縮放，按住 Shift 可以自由拉。','sub'));
    if(e.t==='avatar')s.append(row(n('寬','w',{min:20,max:1200}),n('高','h',{min:20,max:620})),lbl('顯示外框和名字',!e.plain,v=>tkSet('plain',v?undefined:1)));
    if(e.t==='seal'){s.append(n('半徑','r',{min:8,max:300}));if(!e.src)s.append(tkText('印章文字',e.text,'text',12),n('字級','size',{min:6,max:200}),tkColor('圈的顏色',e,'color'),tkColor('文字顏色',e,'tcolor'));
      const r=row(btn(e.src?'換印章圖':'＋ 用自己的印章圖',()=>askFiles(false,async([f])=>{const u=await tkUpload(f,'門票印章 '+f.name);tkSet('src',u.id)}),'small primary'));if(e.src)r.append(btn('改回內建印章',()=>tkSet('src',undefined)));s.append(r,el('p','去背 PNG 或純綠色背景都可以。','sub'))}
    s.append(row(n('左右 X','x',{min:-600,max:1800}),n('上下 Y','y',{min:-600,max:1200})),range('不透明度',e.op??1,v=>tkSet('op',v>=1?undefined:v),.1,1,.05));
    const o=row(btn('↑ 往前',()=>tkEdit(q=>moveIn(q.els,q.els.findIndex(x=>x.id===e.id),1))),btn('↓ 往後',()=>tkEdit(q=>moveIn(q.els,q.els.findIndex(x=>x.id===e.id),-1))),btn(e.hide?'顯示':'隱藏',()=>tkSet('hide',e.hide?undefined:1)));
    if(e.t!=='avatar')o.append(btn('＋ 複製',()=>tkAdd({...C.clone(e),x:e.x+20,y:e.y+20})));o.append(btn('刪除',tkRemove,'small danger'));s.append(o);
    const def=PR.TICKET.els.find(x=>x.id===e.id);if(def&&JSON.stringify(PR.ticket({...d,els:[def]}).els[0])!==JSON.stringify(e))s.append(btn('這個元件還原成預設',()=>tkEdit(q=>{q.els[q.els.findIndex(x=>x.id===e.id)]=C.clone(def)})));
    box.append(s);return}
  if(tk.panel==='colors'){const s=section('配色（訪客選其中一種）');d.colors.forEach((c,i)=>{const r=el('div',null,'pr-row'),nm=el('input');nm.type='text';nm.maxLength=16;nm.value=c.name;nm.setAttribute('aria-label','配色名稱');nm.onchange=()=>tkEdit(q=>q.colors[i].name=nm.value.trim()||c.name);const live=k=>v=>{tk.live??=PR.ticket(project.ticket);tk.live.colors[i][k]=v;tk.color=c.id;tkDraw()};
      r.append(colorIn(c.dark,v=>{tk.color=c.id;tkEdit(q=>q.colors[i].dark=v)},c.name+' 深色',live('dark')),colorIn(c.light,v=>{tk.color=c.id;tkEdit(q=>q.colors[i].light=v)},c.name+' 淺色',live('light')),nm,btn('↑',()=>tkEdit(q=>moveIn(q.colors,i,-1)),'tiny'),btn('↓',()=>tkEdit(q=>moveIn(q.colors,i,1)),'tiny'));const x=btn('✕',()=>tkEdit(q=>q.colors.splice(i,1)),'tiny');x.disabled=d.colors.length<2;x.setAttribute('aria-label','刪除 '+c.name);r.append(x);s.append(r)});
    const add=btn('＋ 新增配色',()=>{const id='c'+C.uid('x').replace(/[^A-Za-z0-9]/g,'');tk.color=id;tkEdit(q=>q.colors.push({id,name:'新配色',dark:'#4a4458',light:'#e8e2ee'}))},'small primary');add.disabled=d.colors.length>=24;s.append(add,el('p','左邊是深色（色帶、標題、票根），右邊是淺色（頭像底、票根小字）。第一種是預設。','sub'));box.append(s);return}
  if(tk.panel==='avatars'){const s=section('頭像（訪客選其中一個）');d.avatars.forEach((a,i)=>{const r=el('div',null,'pr-row'+(a.hide?' dim':'')),nm=el('input');nm.type='text';nm.maxLength=16;nm.value=a.name;nm.setAttribute('aria-label','頭像名稱');nm.onchange=()=>tkEdit(q=>q.avatars[i].name=nm.value.trim()||a.name);const x=btn('✕',()=>tkEdit(q=>q.avatars.splice(i,1)),'tiny');x.disabled=d.avatars.length<2;x.setAttribute('aria-label','刪除 '+a.name);
      const v=lbl('',!a.hide,on=>tkEdit(q=>{if(on)delete q.avatars[i].hide;else q.avatars[i].hide=1}));v.title='開放給訪客選';r.append(v,tkThumb(a.id),nm,btn('↑',()=>tkEdit(q=>moveIn(q.avatars,i,-1)),'tiny'),btn('↓',()=>tkEdit(q=>moveIn(q.avatars,i,1)),'tiny'),x);s.append(r)});
    const add=el('select');add.append(new Option('＋ 從人物名冊加入…',''));for(const id of Object.keys(project.actors))if(!d.avatars.some(a=>a.actor===id))add.append(new Option(actorName(id),id));add.onchange=()=>{const id=add.value;if(!id)return;const nid='a'+C.uid('x').replace(/[^A-Za-z0-9]/g,'');tk.avatar=nid;tkEdit(q=>q.avatars.push({id:nid,actor:id,name:actorName(id)}))};
    s.append(add,btn('＋ 上傳頭像',()=>askFiles(true,async fs=>{const {ids,keyed}=await addSprites(fs.slice(0,10),'門票頭像');tkEdit(q=>ids.forEach((u,i)=>{const id='u'+C.uid('x').replace(/[^A-Za-z0-9]/g,'');q.avatars.push({id,src:u,name:fs[i].name.replace(/\.[^.]+$/,'').slice(0,16)});tk.avatar=id}));say((keyed?'已去除綠幕，':'')+'已加入 '+ids.length+' 個頭像')}),'small primary'),
      d.avatars.length<PR.TICKET.avatars.length||PR.TICKET.avatars.some(a=>!d.avatars.some(x=>x.id===a.id))?btn('把刪掉的內建頭像加回來',()=>tkEdit(q=>{for(const a of PR.TICKET.avatars)if(!q.avatars.some(x=>x.id===a.id))q.avatars.push(C.clone(a))})):'',el('p','打勾的才會出現在遊戲裡，第一個是預設。從名冊加入的頭像會跟著「👥 人物」換圖。','sub'));box.append(s);setTimeout(tkThumbs);return}
  const s=section('底圖與紙張');if(d.bg){const i=el('img',null,'pr-img');i.alt='門票底圖';const u=project.uploads[d.bg];if(u)i.src=u.data||'../'+u.src;s.append(i)}
  const r=el('div',null,'row');r.append(btn(d.bg?'換底圖':'＋ 換成自己的底圖',()=>askFiles(false,async([f])=>{const u=await tkUpload(f,'門票底圖 '+f.name,{key:false,max:1600});tkEdit(q=>q.bg=u.id);say('已換底圖。底圖上已經有邊框或色帶的話，可以關掉下面的裝飾')}),'small primary'));if(d.bg)r.append(btn('改回內建底圖',()=>tkEdit(q=>q.bg=null)));s.append(r,el('p','建議 1200×620 或同比例的大圖，比例不同會裁掉邊緣。','sub'));
  if(!d.bg){const l=el('label','紙張顏色','field');l.append(colorIn(d.paper,v=>tkEdit(q=>q.paper=v),'紙張顏色',v=>{tk.live??=PR.ticket(project.ticket);tk.live.paper=v;tkDraw()}));s.append(l)}
  for(const [k,n] of [['frame','外框線'],['corners','四角記號'],['band','左側色帶'],['stub','右側票根底色'],['tear','撕線和缺口']])s.append(lbl(n,!!d.deco[k],v=>tkEdit(q=>q.deco[k]=v?1:0)));box.append(s)}
// 檢查：缺圖、沒有可選頭像＝嚴重；超出票面、跨過撕線、文字被壓太窄＝提醒
function tkIssues(){const bad=[],warn=[],d=PR.ticket(project.ticket),g=(tk.cv||tkCanvas()).getContext('2d'),miss=s=>s&&!project.uploads[s]&&s.startsWith('upload-'),B=(a,text,x)=>a.push({tab:'ticket',text:'門票：'+text,...x});
  if(miss(d.bg))B(bad,'底圖的圖片找不到，請重新換圖',{panel:'bg'});if(!d.avatars.some(a=>!a.hide))B(bad,'至少要開放一個頭像',{panel:'avatars'});
  for(const a of d.avatars){if(miss(a.src))B(bad,'頭像「'+a.name+'」的圖片找不到',{panel:'avatars'});if(a.actor&&!project.actors[a.actor])B(warn,'頭像「'+a.name+'」的角色已經刪除，會顯示 FW 字樣',{panel:'avatars'})}
  const info={...tkInfo('這是一個剛剛好十八個字的超長暱稱測試'),color:d.colors[0].id,avatar:d.avatars[0].id};
  for(const e of d.els){if(miss(e.src)){B(bad,'「'+tkName(e)+'」的圖片找不到',{el:e.id});continue}if(e.hide)continue;const b=PR.bounds(g,d,e,info),n=e.bind==='name'?'暱稱最長時，':'';
    if(b[0]<0||b[1]<0||b[0]+b[2]>PR.TW||b[1]+b[3]>PR.TH)B(warn,n+'「'+tkName(e)+'」超出票面，會被切掉',{el:e.id});
    else if(e.t==='text'&&d.deco.tear&&b[0]<884&&b[0]+b[2]>892)B(warn,n+'「'+tkName(e)+'」跨過撕線',{el:e.id});
    if(e.t==='text'&&e.max){const w=PR.bounds(g,d,{...e,max:0},info)[2];if(w>e.max*1.6)B(warn,n+'「'+tkName(e)+'」太長，會被壓得很窄',{el:e.id})}
    if(e.t==='text'&&!e.bind&&!e.text.trim())B(warn,'有一個空白文字，可以刪掉',{el:e.id})}
  return {bad,warn}}
function prValidation(box,{bad,warn}){box.className='message'+(bad.length?' error':warn.length?' warn':'');box.replaceChildren(el('strong',bad.length?bad.length+' 個問題':warn.length?warn.length+' 個提醒':'✓ 沒有問題'));for(const [l,c] of [[bad,'✗ '],[warn,'⚠ ']])for(const m of l)box.append(el('div',c+m.text))}

/* ================= 樓層導覽 =================
   畫面用遊戲的同一份 guide_view.js，樣式和 HTML 從遊戲頁讀進來，預覽才會一樣。
   project.guide＝{head,colors,rooms:{房:{name,intro,img,items:[{hot,text?}]}}}，只存改過的。 */
const gd={room:'lobby',floor:1,host:null,root:null,err:''};
const gdCfg=()=>PR.guide(project.guide);
function gdEdit(fn){mutate(()=>{const c=PR.guide(project.guide);fn(c);project.guide=PR.cleanGuide(c)})}
const gdRoomEdit=(id,fn)=>gdEdit(c=>{const r=c.rooms[id]??={};fn(r)});
function gdRooms(){const plan=layPlan(),out={};for(const id of roomIds){const b=BASE[id],r=C.clone({name:b.name,floor:b.floor,row:b.row,col:b.col,reserved:b.reserved,doors:b.doors,hot:b.hot});MuseumText.roomTexts(r,b,project.texts);out[id]=LY.apply(id,r,plan)||r}return out}
const gdImg=id=>{const s=gdCfg().rooms[id]?.img,u=s&&project.uploads[s];return u?u.data||'../'+u.src:'../img/rooms/scene-'+id+'.webp'};
function gdLoad(){if(gd.loading)return;gd.loading=fetch('../index.html?t='+Date.now()).then(r=>{if(!r.ok)throw Error();return r.text()}).then(t=>{const a=t.indexOf('/* 館內導覽台 */'),b=t.indexOf('/* 大廳數位入場券 */',a),dom=new DOMParser().parseFromString(t,'text/html').getElementById('guide');if(a<0||b<0||!dom)throw Error();
    gd.host=el('div',null,'gd-host');gd.root=gd.host.attachShadow({mode:'open'});const st=el('style',':host{display:block;font-family:"Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif;line-height:1.6;color-scheme:light}*{box-sizing:border-box}'+t.slice(a,b)),g=document.importNode(dom,true);g.hidden=false;gd.root.append(st,g);
    gd.root.getElementById('guide-close').disabled=true;for(const f of [1,2])gd.root.getElementById('guide-f'+f).onclick=()=>{gd.floor=f;gd.room=f===1?'lobby':'hall2';refresh()};if(tab==='guide')renderGuidePane()})
  .catch(()=>{gd.loading=null;gd.err='讀不到遊戲畫面，請重新整理';if(tab==='guide')$('textPane').replaceChildren(el('p',gd.err,'sub'))})}
function gdPaint(live){if(!gd.root)return;const R=gdRooms(),cfg=PR.guideFull(live||project.guide),here=gd.floor===1?'lobby':'hall2',$g=id=>gd.root.getElementById(id);MuseumGuideView.head({$:$g,cfg});
  MuseumGuideView.render({$:$g,ROOMS:R,ST_ROOMS:roomIds.filter(k=>!R[k].reserved),cfg,floor:gd.floor,selected:gd.room,here,dest:null,preview:R[gd.room].reserved?[]:MuseumGuideView.path(R,here,gd.room)||[],stamped:id=>['atrium','music','library'].includes(id),img:gdImg,onRoom:id=>{gd.room=id;refresh()},onStart(){say('在遊戲裡按這個按鈕會開始帶路')}})}
function renderGuidePane(){const P=$('textPane');P.classList.add('pr-pane');if(!gd.root){P.replaceChildren(el('p','載入中…','sub'));gdLoad();return}if(!P.contains(gd.host))P.replaceChildren(gd.host);gdPaint()}
function guideToolbar(tb){tb.append(choice([[1,'1F'],[2,'2F']],gd.floor,f=>{gd.floor=f;gd.room=f===1?'lobby':'hall2';refresh()}),el('span',null,'sep'),btn('🗺 改房間位置',()=>setTab('layout')),el('span',null,'grow'),btn('導覽全部還原',()=>{if(confirm('把導覽的標題、顏色和每間房的介紹全部還原成預設？可以用復原找回。'))mutate(()=>project.guide={})},'small danger'))}
function gdText(label,cur,def,max,set,area){const w=el('label',label,'field'),i=el(area?'textarea':'input',null,area?'pr-ta':'');if(!area)i.type='text';i.maxLength=max;i.value=cur;i.placeholder=def;const upd=live=>{const c=PR.guide(project.guide);set(c,i.value);if(live)gdPaint(c);else gdEdit(q=>set(q,i.value))};i.oninput=()=>upd(true);i.onchange=()=>upd(false);w.append(i);return w}
function guideLeft(L){const cfg=gdCfg(),R=gdRooms();for(const f of [1,2]){const list=el('div',null,'list');for(const id of roomIds.filter(k=>R[k].floor===f).sort((a,b)=>R[a].row-R[b].row||R[a].col-R[b].col)){const b=btn('',()=>{gd.room=id;gd.floor=f;refresh()},'item'+(id===gd.room?' active':''));b.append(el('span',(cfg.rooms[id]?.name||roomLabel(id)+(R[id].reserved?' '+(R[id].col+1):'')),'grow'),el('small',cfg.rooms[id]?'改過':''));list.append(b)}L.append(section(f+'F',list))}
  L.append(section('其他文字',el('p','「目前位置」「設定目的地」這類按鈕和狀態文字，在「📝 文字」分頁的「樓層導覽」裡改。','sub')))}
function guideInspector(box){const id=gd.room,full=PR.guideFull(project.guide),own=gdCfg().rooms[id]||{},r=gdRooms()[id],s=section(r.floor+'F '+roomLabel(id));
  s.append(gdText('導覽上的名稱（空白＝用房間原本的名稱）',own.name||'',r.name,24,(c,v)=>{(c.rooms[id]??={}).name=v}),gdText('介紹',full.rooms[id]?.intro||PR.GUIDE.closed,'',200,(c,v)=>{(c.rooms[id]??={}).intro=v},true));
  const im=el('img',null,'pr-img');im.src=gdImg(id);im.alt='導覽圖片';const rr=el('div',null,'row');rr.append(btn(own.img?'換圖片':'＋ 換成自己的圖片',()=>askFiles(false,async([f])=>{const u=await tkUpload(f,'導覽圖片 '+roomLabel(id),{key:false,max:900});gdRoomEdit(id,x=>x.img=u.id)}),'small primary'));if(own.img)rr.append(btn('改回房間畫面',()=>gdRoomEdit(id,x=>delete x.img)));s.append(im,rr);
  if(!r.reserved){const by=Object.fromEntries(r.hot.map(h=>[h.id,h])),items=own.items||PR.defItems(r),set=fn=>gdRoomEdit(id,x=>{x.items=C.clone(items);fn(x.items)});s.append(el('h4','展品（'+items.length+'／'+PR.MAXITEMS+'）'));
    items.forEach((it,i)=>{const w=el('div',null,'pr-row'),n=el('input');n.type='text';n.maxLength=30;n.value=it.text||'';n.placeholder=by[it.hot]?.lab||'（展品已經不在了）';n.setAttribute('aria-label','展品名稱');n.onchange=()=>set(a=>{if(n.value.trim())a[i].text=n.value.trim();else delete a[i].text});const x=btn('✕',()=>set(a=>a.splice(i,1)),'tiny');x.setAttribute('aria-label','不列出這個展品');w.append(n,btn('↑',()=>set(a=>moveIn(a,i,-1)),'tiny'),btn('↓',()=>set(a=>moveIn(a,i,1)),'tiny'),x);s.append(w)});
    const rest=r.hot.filter(h=>!['secret','chest','exit'].includes(h.id)&&!items.some(x=>x.hot===h.id));if(rest.length&&items.length<PR.MAXITEMS){const a=el('select');a.append(new Option('＋ 加一個展品…',''));for(const h of rest)a.append(new Option(h.lab,h.id));a.onchange=()=>{if(a.value)set(q=>q.push({hot:a.value}))};s.append(a)}}
  if(Object.keys(own).length)s.append(btn('這間房還原成預設',()=>gdEdit(c=>delete c.rooms[id]),'small danger'));
  const h=section('標題與樓層名稱');for(const [k,n] of Object.entries(GD_HEAD))h.append(gdText(n,full.head[k],PR.GUIDE.head[k],40,(c,v)=>{c.head[k]=v}));
  const q=section('配色');for(const [k,n] of Object.entries(PR.GCOLOR)){const l=el('div',null,'pr-row');l.append(colorIn(full.colors[k],v=>gdEdit(c=>c.colors[k]=v),n,v=>{const c=gdCfg();c.colors[k]=v;gdPaint(c)}),el('span',n,'grow'));if(full.colors[k]!==PR.GUIDE.colors[k])l.append(btn('還原',()=>gdEdit(c=>delete c.colors[k]),'tiny'));q.append(l)}
  box.append(s,h,q)}
const lum=h=>{const v=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(c=>c<=.03928?c/12.92:((c+.055)/1.055)**2.4);return .2126*v[0]+.7152*v[1]+.0722*v[2]},contrast=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)};
function gdIssues(){const bad=[],warn=[],cfg=gdCfg(),col={...PR.GUIDE.colors,...cfg.colors};
  for(const [id,r] of Object.entries(cfg.rooms)){if(!BASE[id])continue;const x={room:id,tab:'guide'};if(r.img?.startsWith('upload-')&&!project.uploads[r.img])bad.push({...x,text:'導覽圖片找不到，請重新換圖'});for(const it of r.items||[])if(!BASE[id].hot.some(h=>h.id===it.hot))warn.push({...x,text:'導覽列的展品「'+(it.text||it.hot)+'」已經不在房間裡，遊戲會略過'});if((r.name||'').length>9)warn.push({...x,text:'導覽上的名稱比較長，地圖格子裡可能會換行'})}
  if(contrast(col.main,col.mainText)<3)warn.push({tab:'guide',text:'樓層導覽：標題列的底色和文字顏色太接近，會看不清楚'});if(Math.min(contrast(col.ink,col.paper),contrast(col.ink,'#fff8e9'))<3)warn.push({tab:'guide',text:'樓層導覽：文字顏色和底色太接近，會看不清楚'});return {bad,warn}}
// 手機預覽：和重建用同一份 bake，上傳圖直接當遊戲圖
async function previewPrint(urls){await Promise.all(PR.uploads(project.ticket,project.guide).map(u=>loadUpload(u).catch(()=>null)));const b=PR.bake(project.ticket,project.guide,u=>{const i=assetOf(u)?.image;return i?[i.naturalWidth,i.naturalHeight]:null});for(const f of b.files)urls[f.path]=new URL(assetOf(f.src).src,location.href).href;return {ticket:b.ticket,guide:PR.cleanGuide(b.guide)}}

/* ================= 文字 ================= */
const tv={group:'room',room:'lobby',q:'',onlyChanged:false,focus:null,jump:null};
const T=window.MuseumText;
const TEXT_GROUPS=['角色台詞','成就與護照','樓層導覽','數位門票','畫面與按鈕','系統與介面','像素塗鴉板','興趣基因圖譜','數據觀測站','館員工作證'];
const SUB_NAME={name:'房間名稱',guide:'樓層導覽介紹'};
const curText=it=>project.texts?.[it.raw]??it.text;
const isChanged=it=>project.texts?.[it.raw]!=null&&project.texts[it.raw]!==it.text;
function textItems(){
  if(!CATALOG)return [];let list=CATALOG.items;
  if(tv.q){const q=tv.q.toLowerCase();list=list.filter(it=>it.text.toLowerCase().includes(q)||curText(it).toLowerCase().includes(q))}
  else if(tv.group==='room')list=list.filter(it=>it.uses.some(u=>u.group==='room'&&u.room===tv.room));
  else list=list.filter(it=>it.uses.some(u=>u.group===tv.group));
  if(tv.onlyChanged)list=list.filter(isChanged);return list;
}
function useOf(it){return (tv.q?null:it.uses.find(u=>tv.group==='room'?u.group==='room'&&u.room===tv.room:u.group===tv.group))||it.uses[0]}
function useLabel(u){if(u.group==='room'){const h=CATALOG.rooms[u.room];const t=s=>project.texts?.[s]??s;
    return roomLabel(u.room)+'・'+(SUB_NAME[u.sub]||(h?.hot[u.sub]?'展品「'+t(h.hot[u.sub])+'」':u.sub))}
  return u.group+(u.sub?'・'+u.sub:'')}
function roomLabel(id){const n=CATALOG?.rooms[id]?.name||roomName(id);return project.texts?.[n]??n}
function textToolbar(tb){
  const q=el('input');q.type='search';q.placeholder='搜尋全部文字';q.value=tv.q;q.style.minWidth='220px';q.oninput=()=>{tv.q=q.value;renderTexts();renderLeft()};
  const n=Object.keys(project.texts||{}).length;
  tb.append(q,lbl('只看改過的',tv.onlyChanged,v=>{tv.onlyChanged=v;renderTexts()}),el('span',null,'grow'),el('span','改過 '+n+' 句','sub'),
    btn('全部還原',()=>{if(n&&confirm('把改過的 '+n+' 句全部還原成原文？可以用復原找回。'))mutate(()=>project.texts={})},'small danger'));
}
function textLeft(L){
  if(!CATALOG){L.append(el('div','讀不到文字清單（tools/museum2/texts_catalog.json）。','banner'));return}
  const count=f=>CATALOG.items.filter(it=>it.uses.some(f)&&isChanged(it)).length;
  const item=(label,on,fn,c)=>{const b=btn('',fn,'item'+(on?' active':''));b.append(el('span',label));if(c)b.append(el('small','改 '+c));return b};
  const rooms=el('div',null,'list');
  for(const [id,,f] of ROOMS)rooms.append(item(f+'F・'+roomLabel(id),!tv.q&&tv.group==='room'&&tv.room===id,()=>{tv.q='';tv.group='room';tv.room=id;refresh()},count(u=>u.group==='room'&&u.room===id)));
  const others=el('div',null,'list');
  for(const g of TEXT_GROUPS)if(CATALOG.items.some(it=>it.uses.some(u=>u.group===g)))others.append(item(g,!tv.q&&tv.group===g,()=>{tv.q='';tv.group=g;refresh()},count(u=>u.group===g)));
  L.append(section('房間（名稱、展品、對話）',rooms),section('其他文字',others));
}
let textBefore=null;
function renderTexts(){
  const P=$('textPane');if(!P||P.hidden)return;P.replaceChildren();
  const list=textItems();
  const title=tv.q?'搜尋「'+tv.q+'」':tv.group==='room'?roomLabel(tv.room):tv.group;
  P.append(el('h2',title+'（'+list.length+' 句）','text-title'));
  if(!list.length){P.append(el('p',tv.onlyChanged?'這裡還沒有改過的文字。':'沒有符合的文字。','sub'));return}
  // 依小標分段
  const order=tv.group==='room'&&!tv.q?['name','guide',...Object.keys(CATALOG.rooms[tv.room]?.hot||{})]:[];
  const groups=new Map();for(const it of list){const u=useOf(it),k=tv.q?useLabel(u):u.sub||'';(groups.get(k)||groups.set(k,[]).get(k)).push(it)}
  const keys=[...groups.keys()].sort((a,b)=>{const ia=order.indexOf(a),ib=order.indexOf(b);return (ia<0?999:ia)-(ib<0?999:ib)});
  for(const k of keys){const sec=el('section',null,'text-sec');sec.dataset.sub=k;
    const h=tv.group==='room'&&!tv.q?(SUB_NAME[k]||('展品「'+(project.texts?.[CATALOG.rooms[tv.room].hot[k]]??CATALOG.rooms[tv.room].hot[k]??k)+'」')):k||'';
    if(h)sec.append(el('h3',h));for(const it of groups.get(k))sec.append(textCard(it));P.append(sec)}
  if(tv.jump){const t=P.querySelector(`[data-sub="${CSS.escape(tv.jump)}"]`);tv.jump=null;if(t){t.scrollIntoView({block:'start'});t.classList.add('flash')}}
}
const KIND={data:'名稱',html:'畫面',attr:'提示',tpl:'含自動內容',str:'文字'};
function textCard(it){
  const c=el('div',null,'text-card'+(isChanged(it)?' changed':'')+(tv.focus===it.raw?' focus':''));
  const head=el('div',null,'text-head');head.append(el('span',KIND[it.kind]||'文字','tag'));
  if(it.uses.length>1){const u=el('span','共用 '+it.uses.length+' 處','tag warn');u.title='這句原文出現在：\n'+it.uses.map(useLabel).join('\n')+'\n改一處會一起改';head.append(u)}
  head.append(el('span',null,'grow'));
  if(isChanged(it))head.append(btn('還原',()=>mutate(()=>{delete project.texts[it.raw];if(it.kind==='data')invalidate()}),'tiny'));
  const ta=el('textarea');ta.value=curText(it);ta.rows=Math.min(8,Math.max(1,Math.ceil(ta.value.length/38)+(ta.value.match(/\n/g)||[]).length));
  if(it.kind==='data'||it.kind==='attr')ta.maxLength=60;
  const err=el('div',null,'text-err');
  const show=()=>{const e=T.check(it,ta.value);err.textContent=e.join('；');c.classList.toggle('bad',!!e.length)};
  ta.onfocus=()=>{textBefore=snap();tv.focus=it.raw;document.querySelectorAll('.text-card.focus').forEach(x=>x.classList.remove('focus'));c.classList.add('focus');renderInspector()};
  ta.oninput=()=>{const v=ta.value;project.texts??={};if(v===it.text)delete project.texts[it.raw];else project.texts[it.raw]=v;show();c.classList.toggle('changed',isChanged(it));renderInspector()};
  ta.onchange=()=>{if(textBefore&&textBefore!==snap()){history.push(textBefore);if(history.length>60)history.shift();future=[];textBefore=snap();scheduleSave();if(it.kind==='data'){invalidate();roomOptionsKeep()}toolbar();guidance();renderLeft();runValidation();$('undo').disabled=false}};
  c.append(head,ta,err);if(isChanged(it))c.append(el('div','原文：'+it.text,'text-orig'));show();return c;
}
function roomOptionsKeep(){const v=$('room').value;roomOptions($('room'));$('room').value=v}
function speakerOf(it){const u=useOf(it);if(u.group==='角色台詞'&&['珞珞','諾琳','參觀者'].includes(u.sub))return u.sub;if(u.group==='角色台詞'&&u.sub==='CC／大梅')return 'CC';if(u.group==='room'&&!SUB_NAME[u.sub])return '告示';return null}
function textInspector(box){
  const it=CATALOG?.items.find(x=>x.raw===tv.focus);
  if(!it){box.append(section('預覽',card('點一句文字','右邊會用遊戲的對話框預覽，看看手機上會不會太長。')));return}
  const s=section('預覽'),txt=curText(it).replace(/⟨(\d+)⟩/g,'〔自動〕'),u=useOf(it);
  s.append(el('p',useLabel(u),'sub'));
  if(['str','tpl'].includes(it.kind)&&!['畫面與按鈕'].includes(u.group)){
    const d=el('div',null,'dlg-preview'),who=speakerOf(it);if(who)d.append(el('span',who,'nm'));const t=el('div',txt,'tx');d.append(t);s.append(d);
    requestAnimationFrame(()=>{const lh=parseFloat(getComputedStyle(t).lineHeight)||22,lines=Math.round(t.scrollHeight/lh);s.append(el('p',lines>3?`⚠ 手機上約 ${lines} 行，超過三行時對話框會變高`:`手機上約 ${lines} 行`,lines>3?'bad':'good'))});
  }else{const d=el('div',null,'btn-preview');d.textContent=txt;s.append(d)}
  if(it.tokens?.length)s.append(el('p','〔自動〕是遊戲執行時會填入的內容（例如數字、遊戲名稱），請保留 '+it.tokens.join(' ')+'。','sub'));
  if(it.uses.length>1){s.append(el('h4','這句也用在'));for(const x of it.uses)s.append(el('p','・'+useLabel(x),'sub'))}
  if(isChanged(it))s.append(el('h4','原文'),el('p',it.text,'sub'));
  box.append(s);
}
function textValidation(box){
  const bad=[];for(const it of CATALOG?.items||[])if(isChanged(it)){const e=T.check(it,curText(it));if(e.length)bad.push([it,e])}
  box.className='message'+(bad.length?' error':'');box.replaceChildren(el('strong',bad.length?`${bad.length} 句需要修正`:'✓ 文字都沒問題'));
  for(const [it,e] of bad){const b=btn('✗ '+curText(it).slice(0,18)+'：'+e[0],()=>{tv.q=it.text.slice(0,12);tv.focus=it.raw;refresh()},'linkish');box.append(b)}
}

/* ================= 縮放、房間、時段 ================= */
function fit(){const v=$('viewport'),w=Math.max(80,v.clientWidth-24),h=Math.max(80,v.clientHeight-24),b=Math.min(w,h*W/CH);cv.style.width=Math.round(b*zoom)+'px';cv.style.height=Math.round(b*zoom*CH/W)+'px';$('zoomVal').textContent=Math.round(zoom*100)+'%';requestDraw()}
function setZoom(z){zoom=C.clamp(z,.4,5);fit()}
function setPeriod(p){period=p;if(tab==='music'){if(MA()?.playing)MA().room(rid,p);refresh()}document.querySelectorAll('[data-period]').forEach(b=>b.classList.toggle('active',+b.dataset.period===p));if(tab==='base')baseSlot=p;requestDraw();if(tab==='base')renderInspector()}
async function chooseRoom(id){
  rid=id;sel=null;draft=[];drag=null;$('room').value=id;$('prevRoom').disabled=roomIds.indexOf(id)===0;$('nextRoom').disabled=roomIds.indexOf(id)===roomIds.length-1;
  const r=room();if(r.legacy&&!legacyImg[id])img('../'+BASE[id].img).then(i=>{legacyImg[id]=i;requestDraw()});
  await ensureAssets(r);await prepareDay();actor={x:BASE[id].center[0],y:BASE[id].center[1],path:[]};derive();loadOnion();refresh();
}
function roomOptions(select){select.replaceChildren();for(const fl of [1,2])for(const [id,n,f] of ROOMS.filter(x=>x[2]===fl)){const o=el('option',f+'F · '+(project?.texts?.[n]??n)+(project?.rooms[id]?.legacy?'（素材未齊）':''));o.value=id;select.append(o)}}
async function loadOnion(){if(!showOnion){requestDraw();return}baseImgCache.onion=await baseImg(rid,period);requestDraw()}

/* ================= 匯入圖片（綠幕去背） ================= */
function fileData(f){return new Promise((res,rej)=>{const r=new FileReader;r.onload=()=>res(r.result);r.onerror=()=>rej(Error('讀不到檔案'));r.readAsDataURL(f)})}
async function prepImage(f,{key=false,knock=false,max=1800}={}){
  if(!['image/png','image/webp','image/jpeg'].includes(f.type)||f.size>30e6)throw Error('請用 30 MB 以內的 PNG、WebP 或 JPG');
  const im=await img(await fileData(f));let c=canvas(im.naturalWidth,im.naturalHeight),x=c.getContext('2d',{willReadFrequently:true});x.drawImage(im,0,0);
  let d=x.getImageData(0,0,c.width,c.height),keyed=false;
  if(key&&C.isGreenScreen(d.data,c.width,c.height)){C.chromaKey(d.data);keyed=true;x.putImageData(d,0,0);const b=C.trimBox(d.data,c.width,c.height);if(b){const t=canvas(b[2],b[3]);t.getContext('2d').drawImage(c,b[0],b[1],b[2],b[3],0,0,b[2],b[3]);c=t}}
  if(knock){C.knockOutside(d.data,c.width,c.height);x.putImageData(d,0,0)}
  const s=Math.min(1,max/Math.max(c.width,c.height));if(s<1){const t=canvas(Math.round(c.width*s),Math.round(c.height*s));t.getContext('2d').drawImage(c,0,0,t.width,t.height);c=t}
  return {data:c.toDataURL('image/webp',.92),w:c.width,h:c.height,name:f.name.replace(/\.[^.]+$/,'').slice(0,150),keyed};
}
async function importImages(files,p){if(!editable())return;for(const f of [...files].slice(0,20)){try{const u=await prepImage(f,{key:greenKey});const id='upload-'+C.uid('img').slice(4);project.uploads[id]={name:u.name,w:u.w,h:u.h,data:u.data};await loadUpload(id);const o=newObj(id,p);mutate(()=>{room().layers.push(o);sel={type:'obj',id:o.id}});say(u.keyed?'已去除綠幕並加入 '+u.name:'已加入 '+u.name);libRoom='uploads'}catch(e){say(e.message,true)}}refresh()}
$('fileImage').onchange=e=>{importImages(e.target.files);e.target.value=''};
$('fileBase').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f||!editable())return;try{const u=await prepImage(f,{knock:baseKnock,max:3000});const id='upload-'+C.uid('base').slice(5);project.uploads[id]={name:'底圖 '+C.PERIODS[baseSlot]+' '+u.name,w:u.w,h:u.h,data:u.data};await loadUpload(id);
  mutate(()=>{const r=room();r.background??={periods:[null,null,null,null],tf:[null,null,null,null]};r.background.periods[baseSlot]=id;r.background.tf??=[null,null,null,null];r.background.tf[baseSlot]=null});await prepareDay();showOnion=true;loadOnion();say('已換'+C.PERIODS[baseSlot]+'底圖，可以疊上原本底圖對位');refresh()}catch(err){say(err.message,true)}};

/* ================= 裁切、對話框 ================= */
const cropCv=$('cropCanvas'),cropX=cropCv.getContext('2d');let crop=null,cropDrag=null;
function openCrop(){const o=selObj(),a=o&&assetOf(o.asset);if(!o||o.locked||!a)return;const [,,w,h]=a.rect,s=Math.min(520/w,380/h);cropCv.width=Math.round(w*s);cropCv.height=Math.round(h*s);crop={id:o.id,c:[...(o.crop||[0,0,1,1])],a};$('cropDialog').showModal();drawCrop()}
function drawCrop(){const [x,y,w,h]=crop.a.rect,[l,t,r,b]=crop.c,Cw=cropCv.width,Ch=cropCv.height;cropX.clearRect(0,0,Cw,Ch);cropX.drawImage(crop.a.image,x,y,w,h,0,0,Cw,Ch);cropX.fillStyle='rgba(0,0,0,.6)';cropX.fillRect(0,0,Cw,t*Ch);cropX.fillRect(0,b*Ch,Cw,(1-b)*Ch);cropX.fillRect(0,t*Ch,l*Cw,(b-t)*Ch);cropX.fillRect(r*Cw,t*Ch,(1-r)*Cw,(b-t)*Ch);cropX.strokeStyle='#ffdb9f';cropX.lineWidth=2;cropX.strokeRect(l*Cw,t*Ch,(r-l)*Cw,(b-t)*Ch)}
const cp=e=>{const r=cropCv.getBoundingClientRect();return [C.clamp((e.clientX-r.left)/r.width,0,1),C.clamp((e.clientY-r.top)/r.height,0,1)]};
cropCv.onpointerdown=e=>{const p=cp(e),[l,t,r,b]=crop.c,cs=[[l,t],[r,t],[r,b],[l,b]],R2=cropCv.getBoundingClientRect(),i=cs.findIndex(q=>Math.hypot((q[0]-p[0])*R2.width,(q[1]-p[1])*R2.height)<18);cropDrag={s:p,o:[...crop.c],i,k:i>=0?'c':p[0]>l&&p[0]<r&&p[1]>t&&p[1]<b?'m':'n'};cropCv.setPointerCapture(e.pointerId)};
cropCv.onpointermove=e=>{if(!cropDrag)return;const p=cp(e),d=cropDrag,[l,t,r,b]=d.o;let q=[...d.o];if(d.k==='m'){const dx=C.clamp(p[0]-d.s[0],-l,1-r),dy=C.clamp(p[1]-d.s[1],-t,1-b);q=[l+dx,t+dy,r+dx,b+dy]}else if(d.k==='n')q=[Math.min(p[0],d.s[0]),Math.min(p[1],d.s[1]),Math.max(p[0],d.s[0]),Math.max(p[1],d.s[1])];else{if(d.i===0||d.i===3)q[0]=Math.min(p[0],r-.01);else q[2]=Math.max(p[0],l+.01);if(d.i<2)q[1]=Math.min(p[1],b-.01);else q[3]=Math.max(p[1],t+.01)}if(q[2]-q[0]>.01&&q[3]-q[1]>.01){crop.c=q;drawCrop()}};
cropCv.onpointerup=()=>cropDrag=null;
$('cropReset').onclick=()=>{crop.c=[0,0,1,1];drawCrop()};$('cropApply').onclick=()=>{const o=(room().layers||[]).find(x=>x.id===crop.id);if(o)mutate(()=>o.crop=crop.c.map(v=>Math.round(v*1e4)/1e4));$('cropDialog').close()};
document.querySelectorAll('dialog [data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
function roomDialog(title,body,ok){$('roomDlgTitle').textContent=title;$('roomDlgBody').replaceChildren(...body);$('roomDlgOk').onclick=async()=>{if(await ok()!==false)$('roomDialog').close()};$('roomDialog').showModal()}
function roomSelect(exclude){const s=el('select');for(const [id,n,f] of ROOMS){if(id===exclude||project.rooms[id]?.legacy)continue;const o=el('option',f+'F · '+n+'（'+(project.rooms[id]?.layers?.length||0)+' 件）');o.value=id;s.append(o)}return s}
function applyRoomDialog(){if(!editable())return;const s=roomSelect(rid),mode=el('select');for(const [v,t] of [['replace','取代這間房的所有家具'],['append','加在現有家具後面']]){const o=el('option',t);o.value=v;mode.append(o)}const lights=el('input');lights.type='checkbox';lights.checked=true;
  const l1=el('label','從哪間房複製','field');l1.append(s);const l2=el('label','方式','field');l2.append(mode);const l3=el('label',null,'row');l3.append(lights,document.createTextNode('一起複製光源'));
  roomDialog('套用其他房間的配置',[el('p','把另一間房的家具（位置、大小、碰撞設定）複製過來當起點。房間的門和展品不會複製。','sub'),l1,l2,l3],async()=>{const src=project.rooms[s.value];await ensureAssets(src);
    mutate(()=>{const r=room(),copy=(src.layers||[]).map(o=>({...C.clone(o),id:C.uid('obj')}));r.layers=mode.value==='replace'?copy:[...(r.layers||[]),...copy];if(mode.value==='replace'){r.binds={hot:{},fx:{}}}if(lights.checked)r.lights=[...(mode.value==='replace'?[]:r.lights||[]),...(src.lights||[]).map(l=>({...C.clone(l),id:C.uid('light')}))];sel=null});say('已套用 '+roomName(s.value)+' 的配置')})}
function copyToRoomDialog(){const o=selObj();if(!o)return;const s=roomSelect(rid),l=el('label','複製到','field');l.append(s);roomDialog('複製到其他房間',[l],()=>{const d={...C.clone(o),id:C.uid('obj')};mutate(()=>{const t=roomOf(s.value);(t.layers??=[]).push(d)});say('已複製到 '+roomName(s.value))})}

/* ================= 檢查 ================= */
function runValidation(){
  const box=$('validation'),r=room(),b=derived.baked,nav=derived.nav,issues=[],warns=[];let count=0;if(tab==='texts')return textValidation(box);if(tab==='actors')return actorValidation(box);if(tab==='music')return musicValidation(box);if(tab==='arcade')return arcadeValidation(box);if(tab==='layout')return layoutValidation(box);if(tab==='ticket')return prValidation(box,tkIssues());if(tab==='guide')return prValidation(box,gdIssues());
  if(r.legacy){box.className='message warn';box.textContent='素材未齊，沿用現在遊戲的房間。';return}
  const c=nav.safePoint(...b.center);if(!c){box.className='message error';box.textContent='房間沒有可以走的地方';return}
  const check=(label,pos,{strict=false}={})=>{count++;const q=nav.safePoint(...pos);if(!q){issues.push(label+'：沒有可以站的地方');return null}const d=Math.hypot(pos[0]-q[0],pos[1]-q[1]);if(d>(strict?.5:24))(d>40?issues:warns).push(label+'：被擋住，會吸附 '+Math.round(d)+'px');const path=nav.path(...c,...q);if(!path)issues.push(label+'：從房間中心走不到');return q};
  for(const [d,v] of Object.entries(b.doors)){const a=check(d+' 門口（往'+roomName(v.to)+'）',[v.x,v.y]),s=check(d+' 進房落點',[v.sx,v.sy]);if(a&&s&&!nav.path(...a,...s))issues.push(d+' 門口到落點走不過去');if(a&&Math.hypot(a[0]-v.x,a[1]-v.y)>8)warns.push(d+' 門口附近有家具擋著')}
  for(const h of b.hot)check(h.lab+' 的站位',[h.ax,h.ay]);
  for(const [id,ac] of Object.entries(project.actors||{}))(ac.slots||[]).forEach(s=>{if(s.room===rid)check(actorName(id)+' '+slotLabel(s),C.slotPos(s))});
  const objs=new Set((r.layers||[]).filter(o=>!o.hidden).map(o=>o.id));
  for(const [k,bd] of Object.entries(r.binds?.hot||{}))if(!objs.has(bd.obj))warns.push('互動點「'+(base().hot.find(h=>h.id===k)?.lab||k)+'」綁的家具已隱藏或刪除');
  for(const [k,bd] of Object.entries(r.binds?.fx||{}))if(!objs.has(bd.obj))warns.push(fxLabel(base().fx[k])+' 綁的家具已隱藏或刪除，特效不會出現');
  for(const [k,bd] of Object.entries(r.binds?.fx||{})){const o=(r.layers||[]).find(x=>x.id===bd.obj);if(o&&(Math.abs(((o.rotation-bd.ref.rotation)%360+540)%360-180)>2||o.flipX!==bd.ref.flipX||(o.tiltX||0)!==(bd.ref.tiltX||0)||(o.tiltY||0)!==(bd.ref.tiltY||0)))warns.push(fxLabel(base().fx[k])+'：家具旋轉、傾斜或鏡像過，動畫不會跟著轉')}
  box.className='message'+(issues.length?' error':warns.length?' warn':'');box.replaceChildren(el('strong',issues.length?`發現 ${issues.length} 個問題`:warns.length?`${count} 個位置都走得到，有 ${warns.length} 個提醒`:`✓ ${count} 個位置都走得到`));
  for(const m of issues)box.append(el('div','✗ '+m));for(const m of warns)box.append(el('div','⚠ '+m));
}
$('validateBtn').onclick=()=>{derive();refresh()};

/* ================= 匯出、匯入、版本 ================= */
function sceneFile(){const used=new Set([...FA.artUploads(cleanArcade()),...PR.uploads(project.ticket,project.guide)]);for(const a of Object.values(project.actors||{}))for(const u of A.uploads(a))used.add(u);for(const r of Object.values(project.rooms)){for(const o of r.layers||[])used.add(o.asset);for(const b of r.background?.periods||[])if(b)used.add(b)}
  for(const e of Object.values(project.events||{}))for(const d of Object.values(e.rooms||{}))for(const o of d.layers||[])if(o.asset)used.add(o.asset);
  const uploads={};for(const [id,u] of Object.entries(project.uploads))if(used.has(id))uploads[id]=u;const texts={};for(const [k,v] of Object.entries(project.texts||{}))if(v!=null)texts[k]=v;const out={version:2,rooms:project.rooms,uploads,texts,actors:project.actors,music:cleanMusic()};
  const ev=cleanEvents();if(Object.keys(ev).length)out.events=ev;const lib={};for(const [k,v] of Object.entries(project.lib||{}))if(v&&Object.keys(v).length)lib[k]=v;if(Object.keys(lib).length)out.lib=lib;const ar=cleanArcade();if(Object.keys(ar.art).length||Object.keys(ar.tint).length)out.arcade=ar;const ly=cleanLayout();if(Object.keys(ly).length)out.layout=ly;const tk=PR.cleanTicket(project.ticket),gc=PR.cleanGuide(project.guide);if(tk)out.ticket=tk;if(Object.keys(gc).length)out.guide=gc;const bd=BG.clean(project.badge);if(Object.keys(bd).length)out.badge=bd;return out}
function cleanEvents(){const out={};for(const [k,e] of Object.entries(project.events||{})){const x={name:e.name||'節慶',from:e.from||'',to:e.to||''};if(e.off)x.off=1;
    const rooms={};for(const [r,d] of Object.entries(e.rooms||{}))if(d&&Object.keys(d).length)rooms[r]=d;if(Object.keys(rooms).length)x.rooms=rooms;
    const mu={};for(const [r,v] of Object.entries(e.music||{}))if(v)mu[r]=v;if(Object.keys(mu).length)x.music=mu;out[k]=x}return out}
function download(blob,name){const u=URL.createObjectURL(blob),a=el('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000)}
$('exportBtn').onclick=()=>{download(new Blob([JSON.stringify(sceneFile(),null,1)],{type:'application/json'}),'scene.json');say('已匯出 scene.json（放到 tools/museum2/ 後執行重建）')};
$('importBtn').onclick=()=>$('fileScene').click();
$('fileScene').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>60e6)throw Error('檔案太大');const j=JSON.parse(await f.text());await saveVersion('匯入前自動備份');
  if(j.version===2&&j.rooms){project={rooms:j.rooms,uploads:{...project.uploads,...j.uploads},texts:j.texts||{},actors:fullActors(j.actors),music:j.music||{songs:{},rooms:{},sfx:{}},events:j.events||{},lib:j.lib||project.lib||{},arcade:j.arcade||{},layout:j.layout||{},ticket:j.ticket||{},guide:j.guide||{},badge:j.badge||{}}}
  else if(j.version===1&&j.rooms&&j.uploads){// 舊版物件配置工作室：家具位置換掉，碰撞與綁定沿用目前
    for(const [id,u] of Object.entries(j.uploads))project.uploads[id]={name:u.name,w:u.w,h:u.h,data:u.data};
    for(const [id,r] of Object.entries(j.rooms)){const cur=project.rooms[id];if(!cur||cur.legacy)continue;cur.layers=r.layers.map(o=>({...o,col:'auto',occ:'auto'}));await ensureAssets(cur);cur.binds=C.autoBind(BASE[id],cur,assetOf)}}
  else throw Error('不是場景檔');history=[];future=[];await chooseRoom(rid);scheduleSave();say('已匯入')}catch(err){say('匯入失敗：'+err.message,true)}};
async function saveVersion(name){try{await dbOp('versions','readwrite',s=>s.put({id:Date.now()+'-'+Math.random().toString(36).slice(2,6),t:Date.now(),name:name||'未命名版本',rooms:project.rooms,uploads:project.uploads,texts:project.texts||{},actors:project.actors,music:project.music,arcade:project.arcade||{},events:cleanEvents(),lib:project.lib||{},layout:project.layout||{},ticket:project.ticket||{},guide:project.guide||{},badge:project.badge||{}}))}catch(e){say('版本沒有存成功：'+e.message,true)}}
async function listVersions(){try{return (await dbOp('versions','readonly',s=>s.getAll())||[]).sort((a,b)=>b.t-a.t)}catch(e){return []}}
async function renderVersions(){const list=$('versionList');list.replaceChildren();const vs=await listVersions();
  const repo=el('div',null,'version');repo.append(el('strong','網站上的正式版'),el('span',null,'grow'),btn('比較',()=>compare({name:'正式版',rooms:JSON.parse(REPO),texts:JSON.parse(REPO_TEXTS),arcade:JSON.parse(REPO_ARCADE),layout:BASELINE.layout,ticket:BASELINE.ticket,guide:BASELINE.guide,badge:BASELINE.badge,uploads:project.uploads})));list.append(repo);
  for(const v of vs){const row=el('div',null,'version');row.append(el('strong',v.name),el('small',new Date(v.t).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})),el('span',null,'grow'),btn('比較',()=>compare(v)),btn('刪除',async()=>{await dbOp('versions','readwrite',s=>s.delete(v.id));renderVersions()},'small danger'));list.append(row)}
  if(!vs.length)list.append(el('p','還沒有存過版本。','sub'))}
$('versionsBtn').onclick=()=>{$('compare').hidden=true;renderVersions();$('versionsDialog').showModal()};
$('versionSave').onclick=async()=>{await saveVersion($('versionName').value.trim()||new Date().toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}));$('versionName').value='';renderVersions();say('已存成一版')};
let cmp=null;
async function compare(v){cmp=v;$('compare').hidden=false;$('compareTitle').textContent='比較：'+v.name;roomOptions($('compareRoom'));$('compareRoom').value=rid;await drawCompare()}
$('compareRoom').onchange=drawCompare;
async function drawCompare(){const id=$('compareRoom').value;for(const [cvId,rooms,ups] of [['cmpA',cmp.rooms,cmp.uploads],['cmpB',project.rooms,project.uploads]]){const c=$(cvId),x=c.getContext('2d');x.clearRect(0,0,c.width,c.height);const r=rooms[id];if(!r){x.fillStyle='#888';x.fillText('這一版沒有這間房',20,30);continue}
  const saved=project.uploads;project.uploads={...saved,...ups};try{await ensureAssets(r);const info=await baseInfo(id,r,0);const t=canvas(W,H),tx=t.getContext('2d');C.drawBase(tx,info.day,info.dayTf);for(const o of r.layers||[])C.drawObject(tx,o,assetOf(o.asset));x.drawImage(t,0,0,c.width,c.height)}finally{project.uploads=saved}}}
$('compareClose').onclick=()=>$('compare').hidden=true;
$('compareRestore').onclick=async()=>{if(!confirm('把整份場景還原成「'+cmp.name+'」？目前狀態會先自動存一版。'))return;await saveVersion('還原前自動備份');const before=snap();project.rooms=C.clone(cmp.rooms);project.texts=C.clone(cmp.texts||{});if(cmp.actors)project.actors=fullActors(cmp.actors);if(cmp.music)project.music=C.clone(cmp.music);if(cmp.arcade)project.arcade=C.clone(cmp.arcade);if(cmp.lib)project.lib=C.clone(cmp.lib);if(cmp.layout)project.layout=C.clone(cmp.layout);if(cmp.ticket)project.ticket=C.clone(cmp.ticket);if(cmp.guide)project.guide=C.clone(cmp.guide);if(cmp.badge)project.badge=C.clone(cmp.badge);if(cmp.events){project.events=C.clone(cmp.events);festWork={};if(evt&&!project.events[evt])await setEvent(null)}project.uploads={...project.uploads,...cmp.uploads};history.push(before);future=[];await chooseRoom(rid);scheduleSave();$('versionsDialog').close();say('已還原')};
$('compareRestoreRoom').onclick=async()=>{const id=$('compareRoom').value;await saveVersion('還原前自動備份');const before=snap();project.rooms[id]=C.clone(cmp.rooms[id]);project.uploads={...project.uploads,...cmp.uploads};history.push(before);future=[];await chooseRoom(rid);scheduleSave();say('已還原 '+roomName(id))};

/* ================= 手機預覽（真正的遊戲） ================= */
async function openPhone(size){
  $('phoneSize').value=size;const [w,h]=size.split('x').map(Number),f=$('phoneFrame');f.classList.toggle('desk',w>900);
  const s=Math.min(1,(innerHeight*.72)/(h+24),(innerWidth*.9)/(w+24));f.style.width=w+'px';f.style.height=h+'px';f.style.transform=s<1?`scale(${s})`:'';f.style.transformOrigin='top center';f.parentElement.style.height=Math.round((h+24)*s)+'px';
  $('phoneTitle').textContent=(w>900?'🖥 用遊戲試玩':'📱 手機預覽')+'：'+roomLabel(rid);$('phoneDialog').showModal();
  $('phoneIframe').removeAttribute('srcdoc');$('phoneIframe').src='about:blank';
  try{const r=room(),urls={};if(!r.legacy){const info0=await baseInfo(rid,r,0);for(const p of [0,1,2,3]){const info=p?await baseInfo(rid,r,p):info0;const c=C.compose(env,info,r.layers||[],assetOf,r.lights,p);urls['preview/scene-'+rid+(p?'_'+p:'')+'.webp']=await new Promise(res=>c.toBlob(b=>res(URL.createObjectURL(b)),'image/webp',.85))}}
    const baked={...C.clone(derived.baked),img:r.legacy?BASE[rid].img:'preview/scene-'+rid+'.webp'};delete baked.ground;
    if(!r.legacy){const at=C.glassAtlas(env,r,derived.baked.occ,derived.baked.occOwner,assetOf),src='preview/scene-'+rid+'-glass.webp';C.setGlass(baked,at,src);if(at)urls[src]=await new Promise(res=>at.canvas.toBlob(b=>res(URL.createObjectURL(b)),'image/png'))}
    const actors=await previewActors(urls),arcade=await previewArcade(urls),print=await previewPrint(urls);const E=evt&&project.events[evt];const lp=layPlan();window.__fwScenePreview={rooms:{[rid]:baked},layout:Object.fromEntries(roomIds.map(id=>[id,LY.apply(id,{},lp)])),img:urls,actors,arcade,print,badge:BG.clean(project.badge),music:previewMusic(),time:{h:clock.h,weekend:clock.weekend},fest:evt,festivals:E?{[evt]:{name:E.name,from:E.from,to:E.to,music:E.music||{},rooms:{}}}:null};const fr=$('phoneIframe');fr.dataset.scenePreview='1';fr.dataset.room=rid;
    if(Object.keys(project.texts||{}).length){// 文字改過：讀遊戲頁、套上新文字，用 srcdoc 開
      let html=await fetch('../index.html?t='+Date.now()).then(r=>r.text());html=MuseumText.apply('index.html',html,project.texts);
      fr.removeAttribute('src');fr.srcdoc=html.replace(/<head[^>]*>/i,m=>m+'<base href="'+new URL('../',location.href).href+'">')}
    else{fr.removeAttribute('srcdoc');fr.src='../index.html?scenePreview=1&room='+rid+'&t='+Date.now()}}catch(e){say('預覽失敗：'+e.message,true)}
}
$('phoneBtn').onclick=()=>openPhone('390x844');$('playBtn').onclick=()=>openPhone('1280x800');$('phoneSize').onchange=()=>openPhone($('phoneSize').value);

/* ================= 試走 ================= */
let last=0;
function tick(t){const dt=Math.min(50,t-(last||t));last=t;
  if(tab==='actors'&&project)drawPreview(t);if(tab==='arcade'&&project)agTick(dt);
  if(tab==='preview'&&derived){let moved=false;const px=actor.x,py=actor.y;const sp=.22*dt;
    const dx=(held.has('ArrowRight')||held.has('KeyD'))-(held.has('ArrowLeft')||held.has('KeyA')),dy=(held.has('ArrowDown')||held.has('KeyS'))-(held.has('ArrowUp')||held.has('KeyW'));
    if(dx||dy){const L=Math.hypot(dx,dy);const [x,y]=derived.nav.move(actor.x,actor.y,dx/L*sp,dy/L*sp*.6);moved=x!==actor.x||y!==actor.y;actor.x=x;actor.y=y;actor.path=[]}
    else if(actor.path.length){let rem=sp;while(rem>0&&actor.path.length){const [X,Y]=actor.path[0],d=Math.hypot(X-actor.x,Y-actor.y);if(d<=rem){actor.x=X;actor.y=Y;actor.path.shift();rem-=d}else{actor.x+=(X-actor.x)/d*rem;actor.y+=(Y-actor.y)/d*rem;rem=0}}moved=true}
    if(moved)actor.dir=A.dirOf(dx||actor.x-px,dy||(dx?0:actor.y-py),actor.dir);const was=actor.moving;actor.moving=moved;actor.ms=moved?(actor.ms||0)+dt:0;
    if(moved||was)requestDraw()}
  requestAnimationFrame(tick)}
requestAnimationFrame(tick);

/* ================= 鍵盤與按鈕 ================= */
window.addEventListener('keydown',e=>{if(e.target.matches?.('input,select,textarea')||document.querySelector('dialog[open]'))return;const k=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
  if(mod&&k==='z'){e.preventDefault();e.shiftKey?stepHistory(future,history):stepHistory(history,future);return}if(mod&&k==='y'){e.preventDefault();stepHistory(future,history);return}
  if(!mod&&agKey(e,true))return;
  if(tab==='preview'&&['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d'].includes(k)){held.add(e.code);e.preventDefault();return}
  if(e.key===' '){space=true;cv.dataset.pan='true';e.preventDefault();return}
  if(k==='escape'){if(draft.length||tool!=='select'&&tool!=='walk')setTool(tab==='preview'?'walk':'select');else{sel=null;refresh()}return}
  if(tab==='layout'){layoutKey(e,k);return}if(tab==='ticket'){ticketKeys(e,k);return}
  if(k==='enter'&&draft.length){finishDraft();return}
  if(tab==='objects'){if(mod&&k==='d'){e.preventDefault();duplicate();return}if(mod&&k==='c'&&selObj()){clipboard=C.clone(selObj());say('已複製物件');return}if(mod&&k==='v'&&clipboard){e.preventDefault();const d={...C.clone(clipboard),id:C.uid('obj'),x:clipboard.x+20,y:clipboard.y+20};addClip(d);return}
    if(k==='delete'||k==='backspace'){e.preventDefault();removeObj();return}const d={arrowleft:[-1,0],arrowright:[1,0],arrowup:[0,-1],arrowdown:[0,1]}[k];if(d&&selObj()){e.preventDefault();editObj(o=>{o.x+=d[0]*(e.shiftKey?10:1);o.y+=d[1]*(e.shiftKey?10:1)})}}
  if(tab==='lights'&&(k==='delete'||k==='backspace')&&sel?.type==='light'){mutate(()=>{room().lights=room().lights.filter(l=>l.id!==sel.id);sel=null})}
  if(tab==='collision'&&(k==='delete'||k==='backspace')&&colSelV()){e.preventDefault();delColV();return}
  if(tab==='collision'&&(k==='delete'||k==='backspace')&&sel?.type==='shape'){mutate(()=>{room().collision[sel.cat].splice(sel.i,1);sel=null})}
  if(tab==='depth'&&(k==='delete'||k==='backspace')&&occSelV()){e.preventDefault();delOccV();return}
  if(tab==='depth'&&(k==='delete'||k==='backspace')&&sel?.type==='add'){mutate(()=>{room().add.splice(sel.i,1);sel=null})}
});
async function addClip(d){try{await ensureAssets({layers:[d]});mutate(()=>{room().layers.push(d);sel={type:'obj',id:d.id}})}catch(e){say(e.message,true)}}
window.addEventListener('keyup',e=>{held.delete(e.code);agKey(e,false);if(e.key===' '){space=false;cv.dataset.pan='false'}});window.addEventListener('blur',()=>{held.clear();space=false});
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>setTab(b.dataset.tab));
document.querySelectorAll('[data-period]').forEach(b=>b.onclick=()=>setPeriod(+b.dataset.period));
$('room').onchange=e=>chooseRoom(e.target.value);$('prevRoom').onclick=()=>chooseRoom(roomIds[Math.max(0,roomIds.indexOf(rid)-1)]);$('nextRoom').onclick=()=>chooseRoom(roomIds[Math.min(roomIds.length-1,roomIds.indexOf(rid)+1)]);
$('undo').onclick=()=>stepHistory(history,future);$('redo').onclick=()=>stepHistory(future,history);
$('zoomIn').onclick=()=>tab==='layout'?layZoom(1.25):setZoom(zoom*1.25);$('zoomOut').onclick=()=>tab==='layout'?layZoom(.8):setZoom(zoom/1.25);$('zoomFit').onclick=()=>{if(tab==='layout'){layFit();requestLay()}else setZoom(1)};
$('resetRoom').onclick=()=>{if(evt){if(!confirm('拿掉「'+roomName(rid)+'」的節慶佈置，回到平常的樣子？可以用復原找回。'))return;mutate(()=>{delete festWork[rid];delete project.events[evt].rooms?.[rid];sel=null});chooseRoom(rid);return}
  if(!confirm('把「'+roomName(rid)+'」還原成網站上的正式版？可以用復原找回。'))return;const repo=JSON.parse(REPO);mutate(()=>{project.rooms[rid]=repo[rid];sel=null});chooseRoom(rid)};
$('reloadRepo').onclick=async()=>{if(!confirm('重新載入網站上的正式版？目前的草稿會先自動存成一版。'))return;await saveVersion('重新載入前自動備份');const sc=await loadRepo();project=shapeOf(sc);history=[];future=[];await chooseRoom(rid);scheduleSave();say('已載入正式版')};
if(typeof ResizeObserver!=='undefined')new ResizeObserver(fit).observe($('viewport'));else addEventListener('resize',fit);

/* ================= 💾 存到網站（直接寫進 GitHub 的博物館 repo） =================
   沿用伍輪後台「用 GitHub 登入」的憑證（同一個網域 luoluo1030.github.io 的 localStorage fw-gh-auth）。
   存檔＝一個 commit：scene.json＋新上傳的圖片（editor/assets/uploads/）＋音檔（audio/）。
   推上去後「重建場景」Action 會自動重建遊戲，這裡輪詢 Action 的結果。 */
const GH={owner:'luoluo1030',repo:'fifth_wheel_museum',branch:'main',api:'https://api.github.com',auth:'https://fw-live.cheryl-hsieh-1030.workers.dev',admin:'https://luoluo1030.github.io/fifth_wheel_v2/admin/'};
/* 草稿和網站版本合併（規則在 tools/museum2/scene_merge.js）。
   草稿會記住 BASELINE（開始編輯時的網站版本），打開編輯器和存到網站時都用它判斷是誰改的，舊草稿不會再蓋掉網站的新內容。 */
const M3=MuseumMerge;
function shapeOf(sc){return {music:sc.music||{songs:{},rooms:{},sfx:{}},rooms:sc.rooms,uploads:sc.uploads||{},texts:sc.texts||{},actors:fullActors(sc.actors),events:sc.events||{},lib:sc.lib||{},arcade:sc.arcade||{},layout:sc.layout||{},ticket:sc.ticket||{},guide:sc.guide||{},badge:sc.badge||{}}}
function cleanShape(p){const keep=project;project=p;try{return {...p,music:cleanMusic(),events:cleanEvents(),arcade:cleanArcade(),layout:cleanLayout(),ticket:PR.cleanTicket(p.ticket)||{},guide:PR.cleanGuide(p.guide),badge:BG.clean(p.badge)}}finally{project=keep}}
const UNIT={rooms:k=>'🏠 '+roomLabel(k),texts:k=>'📝 '+k.slice(0,24),actors:k=>'👥 '+(project.actors[k]?actorName(k):k),events:k=>'🎉 '+(project.events[k]?.name||k),lib:k=>'📦 素材 '+libName(k),'music.songs':k=>'🎵 '+songName(k),'music.rooms':k=>'🎵 '+roomLabel(k)+'的音樂','music.sfx':k=>'🔔 音效 '+k,'arcade.art':k=>'🕹 街機圖 '+k,'arcade.tint':k=>'🕹 街機顏色 '+k,'':k=>k==='ticket'?'🎫 電子門票（整份）':k==='badge'?'🪪 工作證設定（整份）':'🗺 全館配置（整份）','guide.head':k=>'🧭 導覽的'+GD_HEAD[k],'guide.colors':k=>'🧭 導覽顏色：'+PR.GCOLOR[k],'guide.rooms':k=>'🧭 導覽介紹：'+roomLabel(k)};
const unitName=c=>(UNIT[c.map]||(k=>c.map+' '+k))(c.key);
// 兩邊都改過的地方一項一項選；關掉視窗回 false
function askConflicts(list,saving){return new Promise(res=>{const d=$('pubDialog');$('pubTitle').textContent='這些地方網站上的版本和你的草稿不一樣';
  const b=$('pubBody');b.replaceChildren(el('p','每一項選要用哪一版。你的草稿已經先自動存成一版，選錯可以從「🕘 版本」找回來。','pub-text'));
  const pick=list.map(()=>null),box=el('div',null,'chk-list'),rows=[];
  const paint=()=>{ok.disabled=pick.includes(null);rows.forEach((r,i)=>r.replaceChildren(el('span',unitName(list[i]),'grow'),choice([['mine',list[i].mine===undefined?'我的（刪除）':'我的草稿'],['site',list[i].site===undefined?'網站的（刪除）':'網站的版本']],pick[i],v=>{pick[i]=v;paint()})))};
  for(const c of list){const r=el('div',null,'row merge-row');rows.push(r);box.append(r)}b.append(box);
  const a=$('pubActions');let done=false;const fin=v=>{if(done)return;done=true;d.close();if(v){list.forEach((c,i)=>{if(pick[i]==='site')M3.useSite(project,c)});festWork={}}res(v)};
  a.replaceChildren(btn('全部用我的',()=>{pick.fill('mine');paint()}),btn('全部用網站的',()=>{pick.fill('site');paint()}),el('span',null,'grow'));if(saving)a.append(btn('先取消',()=>fin(false)));const ok=btn('確定',()=>fin(true),'primary');a.append(ok);paint();
  d.onclose=()=>fin(false);d.showModal()})}
// 存檔時網站已經有更新的版本：先合併，再回到編輯器裡的狀態
async function adoptSite(remote){syncFest();const m=M3.merge(BASELINE,cleanShape(project),cleanShape(shapeOf(remote)));await saveVersion('合併網站新版前的草稿');
  const before=project;clearTimeout(saveTimer);holdDraft=true;try{project=m.scene;festWork={};if(m.conflicts.length&&!await askConflicts(m.conflicts,true)){project=before;festWork={};return false}holdDraft=false;
  REPO_FULL=normScene(remote);markSaved(remote);history=[];future=[];if(evt&&!project.events[evt])await setEvent(null);await chooseRoom(rid);scheduleSave();return true}finally{holdDraft=false}}
function normScene(x){return JSON.stringify({r:x.rooms||{},t:x.texts||{},a:x.actors||null,m:x.music||null,e:x.events&&Object.keys(x.events).length?x.events:null,l:x.lib&&Object.keys(x.lib).length?x.lib:null,g:x.arcade||null,y:x.layout&&Object.keys(x.layout).length?x.layout:null,k:PR.cleanTicket(x.ticket),n:PR.cleanGuide(x.guide),b:BG.clean(x.badge)})}
const lsGet=k=>{try{return localStorage.getItem(k)}catch(e){return null}};
async function ghToken(){
  // 在後台分頁裡開的話，交給後台續期（同一個續期憑證不能兩邊各用一次）
  try{if(window.parent!==window&&window.parent.FW?.gh?.token){const t=await window.parent.FW.gh.token();if(t)return t}}catch(e){}
  let S=null;try{S=JSON.parse(lsGet('fw-gh-auth')||'null')}catch(e){}
  if(S?.t){if(!S.exp||S.exp-5*60e3>Date.now())return S.t;
    if(!S.r||(S.rexp&&S.rexp<Date.now()))return '';
    const r=await fetch(GH.auth+'/gh/refresh',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({r:S.r}),cache:'no-store'}).catch(()=>null);
    const d=r&&await r.json().catch(()=>({}));if(!r?.ok||!d?.t)return '';
    const N={t:d.t,exp:+d.exp||0,r:d.r||S.r,rexp:+d.rexp||S.rexp};try{localStorage.setItem('fw-gh-auth',JSON.stringify(N))}catch(e){}return N.t}
  return lsGet('fw-gh-token')||''}
async function ghApi(tok,path,{method='GET',body,raw}={}){
  const h={Accept:raw?'application/vnd.github.raw+json':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};if(tok)h.Authorization='Bearer '+tok;if(body)h['Content-Type']='application/json';
  let r;try{r=await fetch(GH.api+path,{method,headers:h,body:body?JSON.stringify(body):undefined,cache:'no-store'})}catch(e){throw Object.assign(Error('連不上 GitHub，請檢查網路'),{status:0})}
  if(!r.ok){let m='';try{m=(await r.json()).message||''}catch(e){}
    const msg=r.status===401?'GitHub 登入過期了，請到伍輪後台重新登入':r.status===403||r.status===404&&method!=='GET'?'這個帳號沒有博物館 repo 的寫入權限（「伍輪後台登入」App 需要也裝在 fifth_wheel_museum）':m||'GitHub 回應 '+r.status;
    throw Object.assign(Error(msg),{status:r.status})}
  return raw?r.text():r.status===204?null:r.json()}
const R_=p=>`/repos/${GH.owner}/${GH.repo}${p}`;
const b64=s=>{const b=new TextEncoder().encode(s);let o='';for(let i=0;i<b.length;i+=0x8000)o+=String.fromCharCode(...b.subarray(i,i+0x8000));return btoa(o)};
// 要上傳的檔案：data URL 的圖片和音檔各自存成檔案，scene.json 只記路徑
function publishFiles(){const sc=sceneFile(),files=[],out=C.clone(sc);
  for(const [id,u] of Object.entries(out.uploads||{}))if(u.data){const m=/^data:image\/(webp|png|jpeg);base64,(.+)$/.exec(u.data);if(!m)continue;const rel='editor/assets/uploads/'+id+'.'+(m[1]==='jpeg'?'jpg':m[1]);files.push({path:rel,b64:m[2]});out.uploads[id]={name:u.name,w:u.w,h:u.h,src:rel}}
  const EXT={mpeg:'mp3',mp3:'mp3',mp4:'m4a','x-m4a':'m4a',aac:'m4a',ogg:'ogg'};
  for(const [id,sg] of Object.entries(out.music?.songs||{}))if(typeof sg.file==='string'&&sg.file.startsWith('data:')){const m=/^data:audio\/([\w.+-]+);base64,(.+)$/.exec(sg.file);if(!m||!EXT[m[1]])continue;const rel='audio/'+id+'.'+EXT[m[1]];files.push({path:rel,b64:m[2]});sg.file=rel}
  files.push({path:'tools/museum2/scene.json',b64:b64(JSON.stringify(out,null,1)+'\n')});return {files,scene:out}}
function changeList(remote){const out=[],rr=remote.rooms||{};
  for(const [id] of ROOMS){if(JSON.stringify(project.rooms[id]??null)!==JSON.stringify(rr[id]??null))out.push('🏠 '+roomLabel(id))}
  const t0=remote.texts||{},t1=project.texts||{},tk=new Set([...Object.keys(t0),...Object.keys(t1)]);const tn=[...tk].filter(k=>t0[k]!==t1[k]).length;if(tn)out.push('📝 文字 '+tn+' 句');
  const a0=fullActors(remote.actors),a1=project.actors||{},ak=new Set([...Object.keys(a0),...Object.keys(a1)]);const an=[...ak].filter(k=>JSON.stringify(a0[k]??null)!==JSON.stringify(a1[k]??null));if(an.length)out.push('👥 人物：'+an.map(k=>a1[k]?actorName(k):(a0[k].name||k)+'（刪除）').join('、'));
  if(JSON.stringify(remote.music||{songs:{},rooms:{},sfx:{}})!==JSON.stringify(cleanMusic())&&JSON.stringify(remote.music||null)!==JSON.stringify(cleanMusic()))out.push('🎵 音樂設定');
  if(JSON.stringify(remote.events||{})!==JSON.stringify(cleanEvents()))out.push('🎉 節慶佈置');
  if(JSON.stringify(LY.clean(BASE,remote.layout))!==JSON.stringify(cleanLayout()))out.push('🗺 全館配置');
  if(JSON.stringify(PR.cleanTicket(remote.ticket))!==JSON.stringify(PR.cleanTicket(project.ticket)))out.push('🎫 電子門票');
  if(JSON.stringify(BG.clean(remote.badge))!==JSON.stringify(BG.clean(project.badge)))out.push('🪪 工作證設定');
  {const a=PR.guide(remote.guide),b=PR.guide(project.guide),ch=[];if(JSON.stringify([a.head,a.colors])!==JSON.stringify([b.head,b.colors]))ch.push('標題與配色');for(const id of roomIds)if(JSON.stringify(a.rooms[id])!==JSON.stringify(b.rooms[id]))ch.push(roomLabel(id));if(ch.length)out.push('🧭 樓層導覽：'+ch.join('、'))}
  if(JSON.stringify(remote.lib||{})!==JSON.stringify(sceneFile().lib||{}))out.push('📦 素材庫名稱與分類');
  if(JSON.stringify(FA.normArt(remote.arcade))!==JSON.stringify(cleanArcade())){const g0=FA.normArt(remote.arcade),g1=cleanArcade(),ch=FA.GAMES.filter(G=>[...FA.SLOTS.map(s=>['art',s]),...FA.TINTS.map(s=>['tint',s])].some(([k,s])=>s.game===G.id&&JSON.stringify(g0[k][s.key])!==JSON.stringify(g1[k][s.key])));out.push('🕹 街機：'+ch.map(G=>G.name).join('、'))}
  return out}
let pubBusy=false;
async function publish(){if(pubBusy)return;pubBusy=true;const btnP=$('publishBtn');btnP.disabled=true;
  try{
    const ck=await checkAll((i,n)=>{$('saveState').textContent='全館檢查 '+i+'/'+n});saveDraft();
    if(ck.bad.length||ck.warn.length){const go=await checkDialog(ck,true);if(go!==0)return}
    const tok=await ghToken();if(!tok){pubDialog('需要先登入','請先到伍輪後台按「用 GitHub 登入」，登入後回到這裡再按一次「💾 存到網站」。',[['打開伍輪後台',()=>window.open(GH.admin,'_blank')]]);return}
    for(let attempt=0;attempt<3;attempt++){
      say('讀取網站上的版本…');
      const ref=await ghApi(tok,R_('/git/ref/heads/'+GH.branch)),head=ref.object.sha,cm=await ghApi(tok,R_('/git/commits/'+head));
      const remoteTxt=await ghApi(tok,R_('/contents/tools/museum2/scene.json?ref='+head),{raw:true}),remote=JSON.parse(remoteTxt);
      const {files,scene}=publishFiles(),mine=normScene(scene),rn=normScene(remote);
      if(rn===mine&&!files.some(f=>f.path!=='tools/museum2/scene.json')){REPO_FULL=rn;markSaved(remote);say('網站上已經是這個版本了');return}
      // 網站在你編輯時更新過，或草稿裡有舊的 legacy 房間：先合併，再重新檢查一次
      if(rn!==REPO_FULL||roomIds.some(k=>project.rooms[k]?.legacy&&remote.rooms?.[k]&&!remote.rooms[k].legacy)){
        if(!await adoptSite(remote))return;say('已合併網站上的新內容，重新檢查後再存');pubBusy=false;return await publish()}
      if(attempt===0){
        const list=changeList(remote),big=files.filter(f=>f.path!=='tools/museum2/scene.json'),mb=big.reduce((t,f)=>t+f.b64.length*.75,0)/1e6;
        const go=await pubAsk('存到網站',(ck.bad.length||ck.warn.length?'':'✓ 全館檢查通過（'+ck.rooms+' 個房間版本）\n\n')+'這次會更新：\n'+(list.length?list.map(x=>'・'+x).join('\n'):'・（只有圖片或音檔）')+(big.length?'\n\n另外上傳 '+big.length+' 個檔案（'+mb.toFixed(1)+' MB）':'')+'\n\n存完後遊戲會自動重建，主網站的博物館也會一起更新，全部大約 3～5 分鐘，進度會顯示在畫面上方。',['💾 存到網站','取消'],true);
        if(go!==0)return}
      say('上傳中…');
      const tree=[];for(const f of files){const b=await ghApi(tok,R_('/git/blobs'),{method:'POST',body:{content:f.b64,encoding:'base64'}});tree.push({path:f.path,mode:'100644',type:'blob',sha:b.sha})}
      const t=await ghApi(tok,R_('/git/trees'),{method:'POST',body:{base_tree:cm.tree.sha,tree}});
      const msg='場景編輯器：'+(pubAsk.note||changeList(remote).join('、')||'更新圖片與音檔').slice(0,200);
      const c=await ghApi(tok,R_('/git/commits'),{method:'POST',body:{message:msg,tree:t.sha,parents:[head]}});
      try{await ghApi(tok,R_('/git/refs/heads/'+GH.branch),{method:'PATCH',body:{sha:c.sha,force:false}})}
      catch(e){if(e.status===422&&attempt<2){say('剛好有人也在存，重試中…');continue}throw e}
      REPO_FULL=mine;markSaved(scene);await saveVersion('存到網站 '+new Date().toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false}));
      watchBuild(c.sha,await notifySite(tok,c.sha));return}
    throw Error('網站一直有新的修改，請稍後再試')
  }catch(e){console.error(e);say('存到網站失敗：'+e.message,true);setBuild('fail','存檔失敗：'+e.message)}
  finally{pubBusy=false;btnP.disabled=false}}
function markSaved(sc){BASELINE=C.clone(cleanShape(shapeOf(sc)));BASELINE.uploads={};REPO=JSON.stringify(sc.rooms);REPO_TEXTS=JSON.stringify(sc.texts||{});REPO_ARCADE=JSON.stringify(FA.normArt(sc.arcade));saveDraft()}
function setBuild(st,text,link,name='看紀錄'){const b=$('buildState');b.hidden=false;b.className='build-state '+st;b.replaceChildren(document.createTextNode(text));if(link){const a=el('a',' '+name);a.href=link;a.target='_blank';a.rel='noopener';b.append(a)}}
// 主網站的博物館：請 fifth_wheel_data 轉發給 fifth_wheel_v2，等重建完就同步（這裡關掉也會照跑）
const SITE={repo:'fifth_wheel_data',log:'../../fifth_wheel_v2/museum/source.json',page:'https://luoluo1030.github.io/fifth_wheel_v2/#museum',runs:'https://github.com/luoluo1030/fifth_wheel_v2/actions/workflows/sync-museum.yml'};
async function notifySite(tok,sha){for(let i=0;i<3;i++){try{await ghApi(tok,`/repos/${GH.owner}/${SITE.repo}/dispatches`,{method:'POST',body:{event_type:'museum-saved',client_payload:{sha}}});return true}catch(e){console.warn('通知主網站同步失敗',e);if(e.status&&e.status<500)return false;await new Promise(r=>setTimeout(r,2000))}}return false}
// source.json 的 saved＝這次存檔；如果別人緊接著又存，會直接跳到比較新的那次
async function watchSite(sha,at,seq){setBuild('busy','✅ 重建完成・⏳ 主網站更新中…',SITE.runs);const t0=Date.now();
  while(Date.now()-t0<10*60e3){await new Promise(r=>setTimeout(r,8000));if(seq!==watchSeq)return;
    const s=await fetch(SITE.log+'?t='+Date.now(),{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null);
    if(s&&(s.saved===sha||s.saved&&Date.parse(s.at)>at)){setBuild('ok','✅ 主網站已經更新，重新整理博物館就看得到',SITE.page,'打開博物館');say('主網站已經更新');return}}
  setBuild('fail','⚠️ 主網站還沒更新（你的修改已經存好），最晚 6 小時內會自動補上',SITE.runs)}
let watchSeq=0;
async function watchBuild(sha,told){const seq=++watchSeq,at=Date.now();setBuild('busy','✅ 已存到網站・⏳ 遊戲重建中…');const t0=Date.now();
  while(Date.now()-t0<12*60e3){await new Promise(r=>setTimeout(r,12000));
    if(seq!==watchSeq)return;let runs=null;try{runs=(await ghApi('',R_('/actions/runs?head_sha='+sha+'&per_page=10'))).workflow_runs||[]}catch(e){continue}
    const run=runs.find(r=>/rebuild-scene/.test(r.path||'')||r.name==='重建場景');if(!run)continue;
    if(run.status!=='completed'){setBuild('busy','✅ 已存到網站・⏳ 遊戲重建中…',run.html_url);continue}
    if(run.conclusion==='cancelled'&&told)return watchSite(sha,at,seq);// 後面又有一次存檔，這次併進那一次
    if(run.conclusion==='success'){if(told)return watchSite(sha,at,seq);setBuild('ok','✅ 重建完成。主網站沒有收到通知，最晚 6 小時內會自動更新',run.html_url);say('遊戲已重建完成');return}
    setBuild('fail','❌ 重建失敗，網站沒有更新（你的修改已經存進 repo）',run.html_url);say('重建失敗，請看紀錄',true);return}
  setBuild('busy','⏳ 重建還沒結束，可以稍後到 GitHub 看',`https://github.com/${GH.owner}/${GH.repo}/actions`)}
function pubAsk(title,text,opts,note){return new Promise(res=>{const d=$('pubDialog');$('pubTitle').textContent=title;const b=$('pubBody');b.replaceChildren(el('p',text,'pub-text'));pubAsk.note='';
  if(note){const l=el('label','說明（選填，會寫進 GitHub 紀錄）','field'),i=el('input');i.maxLength=120;i.oninput=()=>pubAsk.note=i.value.trim();l.append(i);b.append(l)}
  const a=$('pubActions');a.replaceChildren(el('span',null,'grow'));let done=false;const fin=v=>{if(done)return;done=true;d.close();res(v)};
  opts.forEach((o,i)=>a.append(btn(o,()=>fin(i),i===0?'primary':'')));d.onclose=()=>fin(-1);d.showModal()})}
function pubDialog(title,text,extra=[]){const d=$('pubDialog');$('pubTitle').textContent=title;$('pubBody').replaceChildren(el('p',text,'pub-text'));const a=$('pubActions');a.replaceChildren(el('span',null,'grow'));for(const [t,f] of extra)a.append(btn(t,()=>{f();d.close()},'primary'));a.append(btn('關閉',()=>d.close()));d.onclose=null;d.showModal()}
/* ================= 全館檢查（存到網站前自動跑，也可以從「更多」開） ================= */
const ALL_MD=(()=>{const o=[];for(let m=1;m<=12;m++)for(let d=1;d<=new Date(2024,m,0).getDate();d++)o.push(String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0'));return o})();
async function checkAll(progress){
  const bad=[],warn=[],evs=project.events||{},S=allSongs();let rooms=0;
  const evName=k=>'🎉 '+(evs[k]?.name||'節慶');
  for(const [k,e] of Object.entries(evs)){
    if(!C.MMDD.test(e.from||'')||!C.MMDD.test(e.to||''))bad.push({ev:k,fest:1,text:evName(k)+'：日期要寫成 月-日（例如 12-20）'});
    if(!Object.keys(e.rooms||{}).length&&!Object.values(e.music||{}).some(Boolean))warn.push({ev:k,fest:1,text:evName(k)+'：還沒有佈置任何房間，也沒換音樂'});
    for(const v of Object.values(e.music||{}))if(v&&!S[v])warn.push({ev:k,fest:1,text:evName(k)+'：找不到曲子 '+v})}
  const okEv=Object.entries(evs).filter(([,e])=>!e.off&&C.MMDD.test(e.from||'')&&C.MMDD.test(e.to||''));
  for(let i=0;i<okEv.length;i++)for(let j=i+1;j<okEv.length;j++){const d=ALL_MD.find(md=>C.inDates(okEv[i][1],md)&&C.inDates(okEv[j][1],md));if(d)warn.push({ev:okEv[j][0],fest:1,text:evName(okEv[i][0])+' 和 '+evName(okEv[j][0])+' 的日期重疊（例如 '+d.replace('-','/')+'），重疊時用開始日較早的'})}
  for(const [id,a] of Object.entries(project.actors||{})){const ov=C.slotOverlaps(a);if(ov.length){const [wk,h,ss]=ov[0];bad.push({room:ss[1].room,actor:id,slot:a.slots.indexOf(ss[1]),text:actorName(id)+'：'+(wk?'週末':'平日')+' '+hh(h)+' 同時排在兩個地方'})}
    for(const s of a.slots||[])if(s.room&&!BASE[s.room])bad.push({actor:id,slot:a.slots.indexOf(s),text:actorName(id)+' '+slotLabel(s)+'：房間不存在'})}
  const plan=layPlan();for(const id of LY.unreachable(plan))bad.push({room:id,tab:'layout',text:'從大廳走不到這間房（到「🗺 全館配置」換回來，或加一個出入口）'});
  const variants=[null,...Object.keys(evs)],total=variants.length*roomIds.length;let n=0;
  for(const ev of variants)for(const id of roomIds){n++;progress?.(n,total);if(n%3===0)await new Promise(r=>setTimeout(r));
    const src=project.rooms[id];if(!src||src.legacy)continue;if(ev&&!evs[ev].rooms?.[id])continue;// 節慶沒動的房間和平常一樣
    const r=ev?C.festRoom(src,evs[ev].rooms[id]):src,tag=ev?'（'+(evs[ev].name||'節慶')+'）':'',P=(arr,text,pos,{door,...x}={})=>arr.push({room:id,ev,text:text+tag,pos,tab:'positions',...x});rooms++;
    await ensureAssets(r);
    for(const o of r.layers||[])if(!assetOf(o.asset))P(bad,'家具「'+(o.name||o.asset)+'」的圖片找不到',[o.x,o.y],{tab:'objects'});
    for(const u of r.background?.periods||[])if(u&&!assetOf(u))P(bad,'自訂底圖的圖片找不到',[W/2,H/2],{tab:'base'});
    let b;try{b=C.bakeRoom(id,BASE[id],r,assetOf)}catch(e){P(bad,'房間算不出來：'+e.message,null,{tab:'objects'});continue}
    const nav=new MuseumNav.Room(b.mask,{}),c=nav.safePoint(...b.center);LY.apply(id,b,plan,(x,y)=>nav.safePoint(x,y));if(!c){P(bad,'房間沒有可以走的地方',b.center,{tab:'collision'});continue}
    const chk=(label,pos,x={})=>{const q=nav.safePoint(...pos);if(!q){P(bad,label+'：沒有可以站的地方',pos,x);return null}const d=Math.hypot(pos[0]-q[0],pos[1]-q[1]);
      if(d>40&&x?.door)P(bad,label+'：被家具擋住（離可走的地方 '+Math.round(d)+'px），玩家會穿不過這扇門',pos);else if(d>24)P(warn,label+(d>40?'：被家具擋住，遊戲會把人移到 '+Math.round(d)+'px 外':'：有點擠，會吸附 '+Math.round(d)+'px'),pos,x);
      if(!nav.path(...c,...q)){P(bad,label+'：從房間中間走不到',pos,x);return null}return q};
    for(const [d,v] of Object.entries(b.doors)){const a=chk('往'+roomLabel(v.to)+'的門口',[v.x,v.y],{door:1}),t=chk('從'+roomLabel(v.to)+'進來的落點',[v.sx,v.sy]);if(a&&t&&!nav.path(...a,...t))P(bad,'往'+roomLabel(v.to)+'的門口到落點走不過去',[v.x,v.y])}
    for(const h of b.hot)chk('展品「'+h.lab+'」的站位',[h.ax,h.ay]);
    for(const [aid,a] of Object.entries(project.actors||{}))(a.slots||[]).forEach((s,i)=>{if(s.room!==id)return;
      const pts=s.mode==='route'?(s.route||[]).map(q=>q.slice(0,2)):[C.slotPos(s)];
      pts.forEach((q,k)=>chk(actorName(aid)+' '+slotLabel(s)+(s.mode==='route'?' 路線第 '+(k+1)+' 點':''),q,{tab:'actors',actor:aid,slot:i}))});
  }
  for(const gi of [agIssues(),tkIssues(),gdIssues()]){bad.push(...gi.bad);warn.push(...gi.warn)}
  for(const [id,u] of Object.entries(sceneFile().uploads||{})){const mb=(u.data?.length||0)*.75/1e6;if(mb>2.5)warn.push({text:'圖片「'+(u.name||id)+'」有 '+mb.toFixed(1)+' MB，遊戲會載比較久（建議 1 MB 以內）'})}
  for(const [id,sg] of Object.entries(project.music?.songs||{})){if(!sg.file)continue;const mb=(sg.size||(typeof sg.file==='string'&&sg.file.startsWith('data:')?sg.file.length*.75:0))/1e6;
    if(mb>8)bad.push({song:id,text:'音檔「'+sg.name+'」有 '+mb.toFixed(1)+' MB，太大了（請壓到 3 MB 以內）'});else if(mb>3)warn.push({song:id,text:'音檔「'+sg.name+'」有 '+mb.toFixed(1)+' MB，建議壓到 3 MB 以內'})}
  for(const [r,cf] of Object.entries(project.music?.rooms||{}))for(const x of [cf.song,...(cf.periods||[])])if(x&&!S[x])warn.push({room:r,tab:'music',text:roomLabel(r)+'：找不到曲子 '+x});
  return {bad,warn,rooms};
}
function checkLine(it){const b=btn('',()=>{},'chk-item');const where=[it.room?roomLabel(it.room):'',it.ev&&!it.fest?'🎉 '+(project.events[it.ev]?.name||''):''].filter(Boolean).join('・');
  if(where)b.append(el('strong',where));b.append(el('span',it.text));return b}
function checkDialog(ck,forSave){return new Promise(res=>{const d=$('pubDialog'),nb=ck.bad.length,nw=ck.warn.length;
  $('pubTitle').textContent=nb?`有 ${nb} 個問題要先修好`:nw?`全館檢查：${nw} 個提醒`:'全館檢查通過';
  const body=$('pubBody');body.replaceChildren(el('p',nb?'這些問題會讓遊戲卡住或缺圖，修好才能存到網站。點一下會跳到那個位置。':nw?'這些不會讓遊戲壞掉，但建議看一下。點一下會跳到那個位置。':'✓ '+ck.rooms+' 個房間版本、門口、展品、人物站位、圖片和音檔都沒有問題。','pub-text'));
  let done=false;const fin=v=>{if(done)return;done=true;d.close();res(v)};
  for(const [list,cls,ic] of [[ck.bad,'bad','✗'],[ck.warn,'warn','⚠']]){if(!list.length)continue;const box=el('div',null,'chk-list '+cls);
    for(const it of list.slice(0,80)){const b=checkLine(it);b.prepend(el('i',ic));b.onclick=()=>{fin(-1);jumpTo(it)};box.append(b)}
    if(list.length>80)box.append(el('p','…還有 '+(list.length-80)+' 個','sub'));body.append(box)}
  const a=$('pubActions');a.replaceChildren(el('span',null,'grow'));
  const opts=nb?['回去修改']:nw&&forSave?['仍然存檔','回去修改']:['關閉'];if(nb||!forSave)opts.forEach(o=>a.append(btn(o,()=>fin(1),'primary')));else opts.forEach((o,i)=>a.append(btn(o,()=>fin(i),i===0?'primary':'')));
  d.onclose=()=>fin(-1);d.showModal()})}
async function jumpTo(it){
  if(it.fest){openFest();return}
  if(it.art){if(evt)await setEvent(null);ag.key=it.art;ag.game=it.art.split('.')[0];setTab('arcade');document.querySelector('[data-slot="'+it.art+'"]')?.scrollIntoView({block:'center'});say(it.text);return}
  if(it.song){setTab('music');musSel.song=it.song;refresh();say(it.text);return}
  if((it.ev||null)!==evt)await setEvent(it.ev||null);
  if(it.tab==='ticket'){setTab('ticket');tk.sel=it.el||null;tk.panel=it.panel||(it.el?'el':'bg');refresh();say(it.text);return}
  if(it.room&&it.room!==rid)await chooseRoom(it.room);
  if(it.actor){actSel={id:it.actor,slot:Math.max(0,it.slot||0)};const s=project.actors[it.actor]?.slots?.[actSel.slot];if(s){clock.h=s.from;if(s.days==='weekend')clock.weekend=true;else if(s.days==='weekday')clock.weekend=false}setTab('actors')}
  else if(it.tab&&TABS[it.tab])setTab(it.tab);
  if(it.pos){focusPt={x:it.pos[0],y:it.pos[1],t:performance.now()};requestAnimationFrame(()=>{const v=$('viewport');v.scrollLeft=it.pos[0]/W*cv.clientWidth-v.clientWidth/2;v.scrollTop=(it.pos[1]+PAD)/CH*cv.clientHeight-v.clientHeight/2});requestDraw()}
  say(it.text)}
$('checkBtn').onclick=async()=>{$('checkBtn').closest('details').open=false;say('全館檢查中…');const ck=await checkAll((i,n)=>{$('saveState').textContent='全館檢查 '+i+'/'+n});saveDraft();checkDialog(ck,false)};

/* ================= 節慶佈置 ================= */
const FEST_TABS=new Set(['objects','lights','preview']);
function tabAllowed(t){return !evt||FEST_TABS.has(t)}
const todayMD=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).slice(5);
const fmtMD=v=>C.MMDD.test(v||'')?v.replace('-','/').replace(/^0/,'').replace(/\/0/,'/'):'？';
async function setEvent(id){syncFest();evt=id&&project.events?.[id]?id:null;festWork={};sel=null;draft=[];drag=null;
  document.body.classList.toggle('fest-mode',!!evt);
  document.querySelectorAll('.tabs button').forEach(b=>{b.disabled=!tabAllowed(b.dataset.tab);b.title=b.disabled?'節慶佈置只改擺物件和光源，其他沿用平常的設定':''});
  festControls();if(!tabAllowed(tab))setTab('objects');syncMusic();if(project&&BASE)await chooseRoom(rid)}
function festControls(){const s=$('fest');if(!s||!project)return;s.replaceChildren();const o=el('option','平常的佈置');o.value='';s.append(o);const act=C.activeEvent(project.events,todayMD());
  for(const [k,e] of Object.entries(project.events||{})){const x=el('option','🎉 '+(e.name||'節慶')+' '+fmtMD(e.from)+'–'+fmtMD(e.to)+(k===act?'（今天）':'')+(e.off?'（暫停）':''));x.value=k;s.append(x)}s.value=evt||''}
$('fest').onchange=()=>setEvent($('fest').value||null);
const FEST_PRESETS=[['xmas','🎄 聖誕節','12-20','12-26'],['newyear','🎆 新年','12-31','01-03'],['anniv','🎂 開台周年',null,null],['halloween','🎃 萬聖節','10-25','10-31'],['valentine','💝 情人節','02-10','02-14'],['ev','自訂節慶',null,null]];
function addFest(pi){const [key,name,from,to]=FEST_PRESETS[pi];let id=key;while(project.events?.[id])id=key+Math.floor(Math.random()*900+100);
  const t=todayMD();mutate(()=>{(project.events??={})[id]={name:name.includes(' ')?name.slice(name.indexOf(' ')+1):name,from:from||t,to:to||t,rooms:{},music:{}}});return id}
function mdInput(v,fn){const i=el('input');i.type='text';i.maxLength=5;i.placeholder='12-20';i.value=v||'';i.className='md';
  i.onchange=()=>{const m=/^(\d{1,2})\D(\d{1,2})$/.exec(i.value.trim());const s=m?m[1].padStart(2,'0')+'-'+m[2].padStart(2,'0'):'';if(!C.MMDD.test(s)){say('日期請寫成 月-日，例如 12-20',true);i.value=v||'';return}fn(s)};return i}
function openFest(){renderFest();$('festDialog').showModal()}
function renderFest(){const L=$('festList');L.replaceChildren();const act=C.activeEvent(project.events,todayMD()),edit=(k,fn)=>mutate(()=>fn(project.events[k]));
  const evs=Object.entries(project.events||{});if(!evs.length)L.append(el('p','還沒有節慶。從下面選一個範本新增，再按「佈置這個節慶」去擺東西。','sub'));
  for(const [k,e] of evs){const row=el('div',null,'fest-row'+(k===evt?' active':'')+(e.off?' off':''));
    const name=el('input');name.value=e.name||'';name.maxLength=20;name.className='fest-name';name.onchange=()=>edit(k,x=>x.name=name.value.trim()||'節慶');
    const head=el('div',null,'row');head.append(name,mdInput(e.from,v=>edit(k,x=>x.from=v)),el('span','到'),mdInput(e.to,v=>edit(k,x=>x.to=v)),el('small',k===act?'今天會套用':e.off?'暫停中':'',k===act?'tag on':'tag'));
    const rooms=Object.keys(e.rooms||{});
    const info=el('p',rooms.length?'佈置了 '+rooms.length+' 間：'+rooms.map(roomLabel).join('、'):'還沒佈置房間（遊戲裡跟平常一樣）','sub');
    const mus=el('div',null,'fest-music');const ml=el('label','全館音樂','field');ml.append(songSelect(e.music?.['*'],v=>edit(k,x=>{x.music??={};if(v)x.music['*']=v;else delete x.music['*']}),'不換（用各房間原本的歌）'));mus.append(ml);
    for(const [r,v] of Object.entries(e.music||{})){if(r==='*')continue;const l=el('label',roomLabel(r),'field'),w=el('div',null,'row');w.append(songSelect(v,nv=>edit(k,x=>{if(nv)x.music[r]=nv;else delete x.music[r]}),'（刪除）'),btn('✕',()=>edit(k,x=>delete x.music[r]),'tiny'));l.append(w);mus.append(l)}
    const addR=roomSelect(null);const o0=el('option','＋ 指定某間房的歌…');o0.value='';addR.prepend(o0);addR.value='';addR.onchange=()=>{const r=addR.value;if(!r)return;const first=Object.keys(allSongs())[0];edit(k,x=>{x.music??={};x.music[r]=x.music[r]||first})};mus.append(addR);
    const act2=el('div',null,'row');
    act2.append(btn(k===evt?'✓ 正在佈置':'🎨 佈置這個節慶',async()=>{$('festDialog').close();await setEvent(k);setTab('objects');say('現在改的是「'+(e.name||'節慶')+'」的佈置；上方選「平常的佈置」回去')},'small'+(k===evt?' active':' primary')),
      btn(e.off?'恢復':'暫停',()=>edit(k,x=>{if(x.off)delete x.off;else x.off=1}),'small'),
      el('span',null,'grow'),btn('刪除',async()=>{if(!confirm('刪除「'+(e.name||'節慶')+'」和它的所有佈置？可以用復原找回。'))return;if(evt===k)await setEvent(null);mutate(()=>delete project.events[k])},'small danger'));
    row.append(head,info,mus,act2);L.append(row)}
  const p=$('festPreset');if(!p.options.length)FEST_PRESETS.forEach(([,n],i)=>{const o=el('option',n);o.value=i;p.append(o)})}
$('festBtn').onclick=openFest;
$('festAdd').onclick=()=>{addFest(+$('festPreset').value);renderFest()};
/* ================= 全館人物時間軸（每間房一列、每個角色一種顏色） ================= */
const tlv={weekend:false};
function actorColor(id){const i=Math.max(0,Object.keys(project.actors||{}).indexOf(id));return `hsl(${Math.round(i*137.5+20)%360} 62% ${i%2?66:58}%)`}
function openTimeline(){tlv.weekend=clock.weekend;renderTimeline();$('tlDialog').showModal()}
function renderTimeline(){
  const box=$('tlBody');box.replaceChildren();const wk=tlv.weekend,acts=Object.entries(project.actors||{}).filter(([id])=>id!==A.PLAYER);
  const head=el('div',null,'row');head.append(choice([[false,'平日'],[true,'週末']],wk,v=>{tlv.weekend=v;renderTimeline()}),el('span','點色塊可以跳去改那個時段；紅框是同一個角色同時排在兩個地方。','sub'));box.append(head);
  const bad=new Set();for(const [id,a] of acts)for(const [w,,ss] of C.slotOverlaps(a))if(w===wk)for(const s of ss)bad.add(s);
  const grid=el('div',null,'tlg'),scale=el('div',null,'tlg-row tlg-scale');scale.append(el('span'));const sc=el('div',null,'tlg-track');for(let h=0;h<24;h+=3){const t=el('i',hh(h));t.style.left=h/24*100+'%';sc.append(t)}scale.append(sc);grid.append(scale);
  let empty=0;
  for(const [rid2,n,f] of ROOMS){const segs=[];
    for(const [id,a] of acts)(a.slots||[]).forEach((s,i)=>{if(s.room!==rid2||!C.slotDay(s,wk))return;const parts=s.from<=s.to?[[s.from,s.to]]:[[s.from,24],[0,s.to]];for(const [x0,x1] of parts)if(x1>x0)segs.push({id,a,s,i,x0,x1})});
    segs.sort((p,q)=>p.x0-q.x0);const lanes=[];for(const g of segs){let k=lanes.findIndex(e=>e<=g.x0);if(k<0){k=lanes.length;lanes.push(0)}lanes[k]=g.x1;g.lane=k}
    const row=el('div',null,'tlg-row'),lab=el('span',f+'F '+roomLabel(rid2)),tr=el('div',null,'tlg-track');tr.style.height=Math.max(1,lanes.length)*22+4+'px';
    // 沒有人的時段
    const cov=new Array(48).fill(0);for(const g of segs)for(let h=g.x0;h<g.x1;h+=.5)cov[Math.floor(h*2)]=1;
    for(let k=0;k<48;){if(cov[k]){k++;continue}let e=k;while(e<48&&!cov[e])e++;const z=el('i',null,'tlg-empty');z.style.left=k/48*100+'%';z.style.width=(e-k)/48*100+'%';tr.append(z);k=e}
    if(!segs.length){lab.append(el('small','整天沒人'));row.classList.add('none');empty++}
    for(const g of segs){const d=el('button',actorName(g.id),'tlg-band'+(bad.has(g.s)?' clash':''));d.type='button';d.style.left=g.x0/24*100+'%';d.style.width=(g.x1-g.x0)/24*100+'%';d.style.top=2+g.lane*22+'px';d.style.background=actorColor(g.id);
      d.title=actorName(g.id)+'｜'+slotLabel(g.s)+'｜'+(MODES.find(m=>m[0]===(g.s.mode||'stand'))?.[1]||'');
      d.onclick=()=>{$('tlDialog').close();jumpTo({room:rid2,actor:g.id,slot:g.i,text:actorName(g.id)+' '+slotLabel(g.s)})};tr.append(d)}
    const now=el('i',null,'tlg-now');now.style.left=clock.h/24*100+'%';tr.append(now);
    row.append(lab,tr);grid.append(row)}
  box.append(grid);
  const legend=el('div',null,'tlg-legend');for(const [id] of acts){const s=el('span'),d=el('i',null,'sw');d.style.background=actorColor(id);s.append(d,document.createTextNode(actorName(id)));legend.append(s)}box.append(legend);
  $('tlTitle').textContent='全館人物時間軸（'+(wk?'週末':'平日')+'）'+(bad.size?'・'+bad.size+' 個時段撞期':'')+(empty?'・'+empty+' 間整天沒人':'');
}
$('publishBtn').onclick=publish;
if(new URLSearchParams(location.search).has('embed'))document.body.classList.add('embed');

window.__editor={arcade:ag,get lay(){return lay},get tk(){return tk},get gd(){return gd},get lit(){return {size:litCache.size,pending:litPending,key:litKey()}},get project(){return project},get derived(){return derived},chooseRoom,setTab,mutate,assetOf,room};

/* ================= 全館配置（規則在 tools/museum2/layout_core.js） =================
   微調對齊：只改畫面上的偏移，不改門通往哪裡。換位置：兩間房互換格子，門自動改通往新的鄰居。 */
const LY=MuseumLayout,lay={floor:1,mode:'nudge',sel:null,snap:true,view:null,drag:null,pics:new Map(),cv:null,busy:0};
const layPlan=()=>LY.plan(BASE,project.layout,project.rooms);
const cleanLayout=()=>LY.clean(BASE,project.layout);
const layLines=id=>lay.pics.get(id)?.lines||{N:0,W:0,S:0,E:0};
const layIds=(fl=lay.floor)=>roomIds.filter(id=>BASE[id].floor===fl);
const layOrder=(p,fl=lay.floor)=>layIds(fl).sort((a,b)=>p.cells[a].row+p.cells[a].col-p.cells[b].row-p.cells[b].col);
const layName=id=>/^e\d$/.test(id)?roomName(id):roomLabel(id);// 空房在遊戲裡同名，這裡用 A、B、C 分辨
const DIRNAME={N:'右上',W:'左上',S:'左下',E:'右下'};
// 房間縮圖：沒改過的直接用網站上的成品圖，改過的現場合成
async function layPic(id){
  const r=project.rooms[id],key=hash(JSON.stringify([r?.layers,r?.lights,r?.background])),old=lay.pics.get(id);if(old?.key===key)return old;
  let im;const site=REPO&&JSON.parse(REPO)[id];
  if(!r||r.legacy)im=await img('../'+BASE[id].img);
  else if(site&&hash(JSON.stringify([site.layers,site.lights,site.background]))===key)im=await img('../img/rooms/scene-'+id+'.webp').catch(()=>null);
  if(!im){await ensureAssets(r);im=C.compose(env,await baseInfo(id,r,0),r.layers||[],assetOf,r.lights,0)}
  const c=canvas(W,H);c.getContext('2d').drawImage(im,0,0,W,H);
  const s=canvas(W/2,H/2),x=s.getContext('2d',{willReadFrequently:true});x.drawImage(c,0,0,W/2,H/2);const d=x.getImageData(0,0,W/2,H/2).data,al=new Uint8Array(W*H/4);for(let i=0;i<al.length;i++)al[i]=d[i*4+3];
  const v={key,im:c,alpha:al,lines:LY.lines(al,W/2,H/2,2)};lay.pics.set(id,v);return v}
async function layLoad(){const n=++lay.busy,fl=lay.floor;$('busy').textContent='拼出全館大圖…';$('busy').hidden=false;
  try{await Promise.all(layIds(fl).map(id=>layPic(id).then(requestLay)))}catch(e){say('房間圖讀取失敗：'+e.message,true)}
  if(n===lay.busy){$('busy').hidden=true;$('busy').textContent='計算打光中…';if(tab==='layout'&&fl===lay.floor){if(!lay.view)layFit();requestLay();$('inspector').childElementCount&&renderInspector()}}}
function layPane(){const P=$('textPane');if(lay.cv&&lay.cv.parentNode===P)return;P.classList.add('lay-pane');const c=el('canvas');c.id='layCv';c.tabIndex=0;c.setAttribute('aria-label','全館配置圖');P.replaceChildren(c);lay.cv=c;layInput(c);new ResizeObserver(()=>{if(tab==='layout'&&c.isConnected)requestLay()}).observe(P);requestAnimationFrame(()=>{layFit();requestLay()})}
function layFit(){const c=lay.cv;if(!c||!c.clientWidth)return;const p=layPlan(),b=[1e9,1e9,-1e9,-1e9];for(const id of layIds()){const o=LY.origin(p.cells[id]);b[0]=Math.min(b[0],o[0]);b[1]=Math.min(b[1],o[1]+150);b[2]=Math.max(b[2],o[0]+W);b[3]=Math.max(b[3],o[1]+H)}
  const k=Math.min(c.clientWidth/(b[2]-b[0]+80),c.clientHeight/(b[3]-b[1]+80));lay.view={k,x:c.clientWidth/2-k*(b[0]+b[2])/2,y:c.clientHeight/2-k*(b[1]+b[3])/2}}
function layZoom(f,x,y){const v=lay.view;if(!v)return;const k=C.clamp(v.k*f,.08,2.5);f=k/v.k;x??=lay.cv.clientWidth/2;y??=lay.cv.clientHeight/2;v.x=x-(x-v.x)*f;v.y=y-(y-v.y)*f;v.k=k;requestLay()}
let layQueued=false;function requestLay(){if(tab!=='layout'||layQueued)return;layQueued=true;requestAnimationFrame(()=>{layQueued=false;if(tab==='layout')layDraw()})}
// 目前畫面用的配置（拖動中先算好放手後的樣子）
function layNow(){const p=layPlan(),d=lay.drag;if(d?.kind==='nudge'&&d.moved){p.cells[d.id].dx=d.dx;p.cells[d.id].dy=d.dy}p.at=lay.at;return p}
const layCell=(col,row)=>[col*LY.EX[0]+row*LY.SX[0],col*LY.EX[1]+row*LY.SX[1]];
function layDraw(){const c=lay.cv;if(!c||!lay.view)return;const dpr=devicePixelRatio||1,w=c.clientWidth,h=c.clientHeight;if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr)}
  const x=c.getContext('2d'),v=lay.view,p=layNow(),d=lay.drag;x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,w,h);x.translate(v.x,v.y);x.scale(v.k,v.k);x.imageSmoothingEnabled=true;x.imageSmoothingQuality='high';const px=1/v.k;
  const diamond=(o,fill,stroke)=>{x.beginPath();x.moveTo(o[0]+745,o[1]+300);x.lineTo(o[0]+1420,o[1]+625);x.lineTo(o[0]+750,o[1]+965);x.lineTo(o[0]+75,o[1]+598);x.closePath();if(fill){x.fillStyle=fill;x.fill()}if(stroke){x.strokeStyle=stroke;x.lineWidth=2.5*px;x.stroke()}};
  if(lay.floor===2){const o=layCell(1,1);x.setLineDash([14*px,8*px]);diamond(o,null,'#667');x.setLineDash([])}
  for(const id of layOrder(p)){const o=LY.origin(p.cells[id]),pic=lay.pics.get(id),mv=d?.kind==='swap'&&d.moved&&d.id===id;if(!pic){diamond(o,'#2a2e2a','#444');continue}x.globalAlpha=mv?.25:1;x.drawImage(pic.im,...o);C.drawRoof(x,roofImg,C.roofOf(BASE[id],project.rooms[id]),0,...o);x.globalAlpha=1}
  if(lay.sel&&p.cells[lay.sel]?.floor===lay.floor&&!(d?.kind==='swap'&&d.moved))diamond(LY.origin(p.cells[lay.sel]),null,'#ffd27a');
  if(!(d&&d.moved&&d.kind==='swap'))for(const q of p.pairs){if(p.cells[q.far].floor!==lay.floor)continue;layLink(x,p,q,px)}
  if(d?.kind==='nudge'&&d.guides)for(const g of d.guides){x.strokeStyle='#ff6bd6';x.lineWidth=2*px;if(g.p){x.beginPath();x.arc(...g.p,16*px,0,7);x.stroke()}else{const s=g.s==='W'||g.s==='E'?-1:1;x.setLineDash([10*px,6*px]);x.beginPath();x.moveTo(-3000,g.v-s*3000*LY.SLOPE);x.lineTo(5000,g.v+s*5000*LY.SLOPE);x.stroke();x.setLineDash([])}}
  if(d?.kind==='swap'&&d.moved){if(d.over)diamond(LY.origin(p.cells[d.over]),'#ffd27a44','#ffd27a');const pic=lay.pics.get(d.id),o=LY.origin(p.cells[d.id]);if(pic){x.globalAlpha=.85;x.drawImage(pic.im,o[0]+d.dx,o[1]+d.dy);C.drawRoof(x,roofImg,C.roofOf(BASE[d.id],project.rooms[d.id]),0,o[0]+d.dx,o[1]+d.dy);x.globalAlpha=1}}
  if(lay.floor===2){const o=layCell(1,1);layLabel(x,'中庭挑空',o[0]+W/2,o[1]+560,px,'#99a')}
  for(const id of layIds()){const o=LY.origin(p.cells[id]),mv=d?.kind==='swap'&&d.moved&&d.id===id;layLabel(x,layName(id),o[0]+W/2+(mv?d.dx:0),o[1]+640+(mv?d.dy:0),px,id===lay.sel?'#ffd27a':'#fff')}
  $('zoomVal').textContent=Math.round(v.k*100)+'%'}
function layLabel(x,t,X,Y,px,col){x.font=`600 ${13*px}px system-ui,"Noto Sans TC",sans-serif`;x.textAlign='center';x.textBaseline='middle';const w=x.measureText(t).width+14*px;x.fillStyle='#161817cc';x.beginPath();x.roundRect(X-w/2,Y-11*px,w,22*px,7*px);x.fill();x.fillStyle=col;x.fillText(t,X,Y)}
// 兩間房之間的通道：綠＝走得通，紅＝牆上沒有門
function layLink(x,p,q,px){const A=LY.origin(p.cells[q.far]),B=LY.origin(p.cells[q.near]),own=p.doors[q.far][q.dir],s=LY.OPP[q.dir],on=p.doors[q.near][s];
  const a=own?[A[0]+own.x,A[1]+own.y]:q.dir==='N'?[A[0]+1058,A[1]+460]:[A[0]+410,A[1]+455],b=on?[B[0]+on.x,B[1]+on.y]:a,m=[(a[0]+b[0])/2,(a[1]+b[1])/2];
  if(q.ok){x.strokeStyle='#68d49c';x.lineWidth=3*px;x.beginPath();x.moveTo(...a);x.lineTo(...b);x.stroke()}
  x.fillStyle=q.ok?'#68d49c':'#ff5d6c';x.strokeStyle='#161817';x.lineWidth=2*px;x.beginPath();x.arc(...m,9*px,0,7);x.fill();x.stroke();x.fillStyle='#161817';x.font=`700 ${12*px}px system-ui`;x.textAlign='center';x.textBaseline='middle';x.fillText(q.ok?'✓':'✕',m[0],m[1]+px)}
const layWorld=e=>{const r=lay.cv.getBoundingClientRect(),v=lay.view;return [(e.clientX-r.left-v.x)/v.k,(e.clientY-r.top-v.y)/v.k]};
// 先看有沒有點到名牌（前面房間的牆會蓋到後面的名牌），再看點到哪間房的圖
function layHit(w){const p=layPlan(),k=lay.view.k;for(const id of layIds()){const o=LY.origin(p.cells[id]);if(Math.abs(w[0]-o[0]-W/2)*k<34&&Math.abs(w[1]-o[1]-640)*k<12)return id}
  for(const id of layOrder(p).reverse()){const o=LY.origin(p.cells[id]),x=Math.floor((w[0]-o[0])/2),y=Math.floor((w[1]-o[1])/2),pic=lay.pics.get(id);if(x>=0&&y>=0&&x<W/2&&y<H/2&&pic?.alpha[y*W/2+x]>60)return id}return null}
function layCellAt(w,p,skip){let best=null,bd=300;for(const id of layIds()){if(id===skip)continue;const o=layCell(p.cells[id].col,p.cells[id].row),d=Math.hypot(w[0]-o[0]-750,(w[1]-o[1]-630)*1.6);if(d<bd){bd=d;best=id}}return best}
function layInput(c){const pts=new Map();let pinch=null;
  c.onwheel=e=>{e.preventDefault();const r=c.getBoundingClientRect();layZoom(Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top)};
  c.onpointerdown=e=>{if(!lay.view)return;c.focus({preventScroll:true});c.setPointerCapture(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY]);
    if(pts.size===2){const [a,b]=[...pts.values()];pinch=Math.hypot(a[0]-b[0],a[1]-b[1]);lay.drag=null;requestLay();return}
    const w=layWorld(e),id=e.button===1||space?null:layHit(w);
    if(!id){lay.drag={kind:'pan',x:e.clientX,y:e.clientY,vx:lay.view.x,vy:lay.view.y};if(!space&&e.button===0&&lay.sel){lay.sel=null;refresh()}return}
    const cell=layPlan().cells[id];lay.at=layDoorSpots();lay.drag={kind:lay.mode,id,w,sx:e.clientX,sy:e.clientY,ox:cell.dx,oy:cell.dy,dx:lay.mode==='swap'?0:cell.dx,dy:lay.mode==='swap'?0:cell.dy};if(lay.sel!==id){lay.sel=id;refresh()}requestLay()};
  c.onpointermove=e=>{if(pts.has(e.pointerId))pts.set(e.pointerId,[e.clientX,e.clientY]);
    if(pts.size===2&&pinch){const [a,b]=[...pts.values()],n=Math.hypot(a[0]-b[0],a[1]-b[1]),r=c.getBoundingClientRect();layZoom(n/pinch,(a[0]+b[0])/2-r.left,(a[1]+b[1])/2-r.top);pinch=n;return}
    const d=lay.drag;if(!d){c.style.cursor=lay.view&&layHit(layWorld(e))?(lay.mode==='swap'?'grab':'move'):'default';return}
    if(d.kind==='pan'){lay.view.x=d.vx+e.clientX-d.x;lay.view.y=d.vy+e.clientY-d.y;requestLay();return}
    if(!d.moved&&Math.hypot(e.clientX-d.sx,e.clientY-d.sy)<4)return;d.moved=true;const w=layWorld(e),dx=w[0]-d.w[0],dy=w[1]-d.w[1];
    if(d.kind==='swap'){d.dx=dx;d.dy=dy;const p=layPlan(),o=LY.origin(p.cells[d.id]);d.over=layCellAt([o[0]+dx+750,o[1]+dy+630],p,d.id)}
    else{const p=layPlan();p.at=lay.at;let X=C.clamp(d.ox+dx,-LY.LIMIT,LY.LIMIT),Y=C.clamp(d.oy+dy,-LY.LIMIT,LY.LIMIT);d.guides=null;
      if(lay.snap&&!e.altKey){const L={};for(const id of layIds())L[id]=layLines(id);const s=LY.snapDrag(p,d.id,X,Y,L,C.clamp(8/lay.view.k,4,20));X=s.dx;Y=s.dy;d.guides=s.guides}
      d.dx=Math.round(X);d.dy=Math.round(Y);$('coord').textContent=`左右 ${d.dx}　上下 ${d.dy}`}
    requestLay()};
  const up=e=>{pts.delete(e.pointerId);if(pts.size<2)pinch=null;const d=lay.drag;lay.drag=null;if(!d)return;if(e.type!=='pointercancel'&&d.moved){if(d.kind==='nudge')mutate(()=>{project.layout=LY.offset(BASE,project.layout,d.id,d.dx,d.dy)});else if(d.kind==='swap'&&d.over)laySwap(d.id,d.over)}requestLay()};
  c.onpointerup=up;c.onpointercancel=up;
  c.ondblclick=async e=>{const id=layHit(layWorld(e));if(id){await chooseRoom(id);setTab('objects')}}}
// 補出來的南／東出入口沒有寫在原始資料裡，吸附時要用算出來的位置
function layDoorSpots(){const p=layPlan(),out={};for(const id of layIds())out[id]=LY.apply(id,{},p).doors;return out}
function laySwap(a,b){mutate(()=>{project.layout=LY.swap(BASE,project.layout,a,b)});const p=layPlan(),lost=LY.unreachable(p),cut=p.pairs.filter(q=>!q.ok&&[q.far,q.near].some(id=>id===a||id===b));
  say(`${layName(a)} 和 ${layName(b)} 換好了`+(lost.length?'，但 '+lost.map(roomLabel).join('、')+' 走不到，要先處理才能存檔':cut.length?'，有 '+cut.length+' 個方向沒有門（紅色）':''),!!lost.length)}
async function layAlign(){await layLoad();const L={};for(const id of layIds())L[id]=layLines(id);mutate(()=>{project.layout=LY.align(BASE,project.layout,lay.floor,L)});say(lay.floor+'F 對齊好了，可以用復原退回')}
function layReset(what){mutate(()=>{const cs=LY.cells(BASE,project.layout),out={};for(const id of roomIds){const c=cs[id],b=BASE[id],mine=b.floor===lay.floor,l={};if(!(mine&&what!=='offset')){l.col=c.col;l.row=c.row}if(!mine){l.dx=c.dx;l.dy=c.dy}out[id]=l}project.layout=LY.clean(BASE,out)});say(what==='offset'?lay.floor+'F 的微調已清掉':lay.floor+'F 回到原本的配置')}
function layAddDoor(q){mutate(()=>{const r=baseRoomOf(q.far);((r.points??={}).doors??={})[q.dir]={add:1}});say(layName(q.far)+' 加了出入口，可以到「📍 門與位置」調整')}
function layDelDoor(q){mutate(()=>{delete project.rooms[q.far].points.doors[q.dir]})}
function layoutToolbar(tb){const sep=()=>el('span',null,'sep');
  tb.append(choice([[1,'1F'],[2,'2F']],lay.floor,v=>{lay.floor=v;lay.sel=null;lay.view=null;refresh();layFit();layLoad()}),sep(),choice([['nudge','✋ 微調對齊'],['swap','🔀 換位置']],lay.mode,v=>{lay.mode=v;refresh()}),sep());
  if(lay.mode==='nudge')tb.append(btn('自動對齊整層',layAlign),lbl('吸附',lay.snap,v=>lay.snap=v),btn('清掉這層的微調',()=>layReset('offset')));
  else tb.append(btn('還原這層的位置',()=>layReset('all')));
}
function layoutLeft(L){const p=layPlan(),list=el('div',null,'list');for(const id of layIds().sort((a,b)=>p.cells[a].row-p.cells[b].row||p.cells[a].col-p.cells[b].col)){const c=p.cells[id],b=btn('',()=>{lay.sel=id;refresh()},'item'+(lay.sel===id?' active':'')),m=[];if(c.col!==BASE[id].col||c.row!==BASE[id].row)m.push('換過位置');if(c.dx||c.dy)m.push('微調');b.ondblclick=async()=>{await chooseRoom(id);setTab('objects')};b.append(el('span',layName(id)),el('small',m.join('・')));list.append(b)}
  L.append(section(lay.floor+'F 的房間',list,el('p','點兩下進入那間房。','sub')))}
function layoutInspector(box){const p=layPlan(),id=lay.sel;
  if(!id){box.append(section('全館配置',card(lay.mode==='nudge'?'微調對齊':'換位置',lay.mode==='nudge'?'拖動房間，靠近隔壁的牆線、地板邊或門口會自動吸附（按住 Alt 不吸附）。方向鍵一次 1px，Shift＋方向鍵 10px。只改畫面，不影響門通往哪裡。':'把一間房拖到另一間上面就會互換。門、小地圖和樓層導覽會跟著改。電梯固定連博物館大廳和電梯廊廳。')));return}
  const c=p.cells[id],set=(k,v)=>mutate(()=>{project.layout=LY.offset(BASE,project.layout,id,k==='dx'?v:c.dx,k==='dy'?v:c.dy)}),g2=el('div',null,'grid2');
  g2.append(field('左右 px',c.dx,v=>set('dx',v),{min:-LY.LIMIT,max:LY.LIMIT}),field('上下 px',c.dy,v=>set('dy',v),{min:-LY.LIMIT,max:LY.LIMIT}));
  const s=section(layName(id),g2),row=el('div',null,'row');row.append(btn('微調歸零',()=>mutate(()=>{project.layout=LY.offset(BASE,project.layout,id,0,0)})),btn('進入這間房',async()=>{await chooseRoom(id);setTab('objects')}));s.append(row);
  const sw=el('select');sw.append(el('option','和另一間互換…'));sw.firstChild.value='';for(const q of layIds())if(q!==id){const o=el('option',layName(q));o.value=q;sw.append(o)}sw.onchange=()=>{if(sw.value)laySwap(id,sw.value)};s.append(sw);box.append(s);
  const d=section('通道');for(const dir of ['N','W','E','S']){const q=p.pairs.find(x=>x.far===id&&x.dir===dir||x.near===id&&LY.OPP[x.dir]===dir);const r=el('div',null,'row lay-link'+(q?q.ok?' ok':' no':''));if(!q){r.append(el('span',DIRNAME[dir]+'：沒有房間'+(p.doors[id][dir]&&(dir==='N'||dir==='W')?'（牆上的門變成裝飾）':''),'grow'));d.append(r);continue}
    const other=q.far===id?q.near:q.far;r.append(el('span',(q.ok?'✓ ':'✕ ')+DIRNAME[dir]+'：'+layName(other)+(q.ok?'':'（'+layName(q.far)+'的牆上沒有門）'),'grow'));if(!q.ok)r.append(btn('加出入口',()=>layAddDoor(q)));else if(q.added)r.append(btn('移除',()=>layDelDoor(q)));d.append(r)}
  d.append(el('p','「加出入口」只會讓人走得過去，牆上不會長出門的圖。要有門，請到「🖼 底圖」換一張有門的底圖。','sub'));box.append(d)}
function layoutValidation(box){const p=layPlan(),lost=LY.unreachable(p),cut=p.pairs.filter(q=>!q.ok);box.className='message'+(lost.length?' error':cut.length?' warn':'');box.replaceChildren(el('strong',lost.length?'有 '+lost.length+' 間房走不到，不能存檔':'✓ 每間房都走得到'));
  for(const id of lost)box.append(el('div','✗ '+layName(id)));for(const q of cut)box.append(el('div','⚠ '+layName(q.near)+' 和 '+layName(q.far)+' 之間沒有門'))}
function layoutKey(e,k){const d={arrowleft:[-1,0],arrowright:[1,0],arrowup:[0,-1],arrowdown:[0,1]}[k];if(k==='escape'){lay.sel=null;lay.drag=null;refresh();return}
  if(!d||!lay.sel||lay.mode!=='nudge')return;e.preventDefault();const c=layPlan().cells[lay.sel],n=e.shiftKey?10:1;mutate(()=>{project.layout=LY.offset(BASE,project.layout,lay.sel,c.dx+d[0]*n,c.dy+d[1]*n)})}

/* ================= 啟動 ================= */
(async()=>{
  let startMerge=null;try{db=await idb();const sc=await loadRepo();let d=null;try{d=await dbOp('kv','readonly',s=>s.get('draft'))}catch(e){}
    project=shapeOf(sc);
    if(d?.project?.rooms){const mine=shapeOf(d.project),site=shapeOf(sc),m=M3.merge(d.base||null,cleanShape(mine),cleanShape(site));startMerge={m,mine}}
    roomOptions($('room'));$('saveState').textContent=d?'已載入本機草稿':'正式版';if(startMerge){holdDraft=true;project=startMerge.m.scene;if(startMerge.m.taken.length||startMerge.m.conflicts.length){const keep=project;project=startMerge.mine;await saveVersion('合併網站新版前的草稿');project=keep}}festControls();
    const q=new URLSearchParams(location.search);const start=roomIds.includes(q.get('room'))?q.get('room'):'lobby';
    setTab(TABS[q.get('tab')]?q.get('tab'):'objects');await chooseRoom(start);fit();
    if(startMerge){if(startMerge.m.conflicts.length){while(!await askConflicts(startMerge.m.conflicts));await chooseRoom(rid)}else if(startMerge.m.taken.length)say('網站上有新內容，已經合進你的草稿');holdDraft=false;saveDraft()}
  }catch(e){console.error(e);document.body.append(el('div','載入失敗：'+e.message+'（請從 GitHub Pages 的 /editor/ 開啟）','banner'))}
})();
})();
