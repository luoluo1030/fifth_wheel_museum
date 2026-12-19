(() => {
'use strict';
const $=id=>document.getElementById(id),cv=$('cv'),cx=cv.getContext('2d'),copy=MuseumScene.copy,W=1500,H=1000;
const ids=Object.keys(ROOMS),LOCAL='fw-museum-scene-editor-v1',colors={solid:'#ff6676',walk:'#4ed191',add:'#f4bd6d',legacy:'#c79759',marker:'#70d8f5',excluded:'#969b9d'};
let data=copy(BASE),rid=ids[0],room,nav,occs=[],image=null,actor={x:0,y:0,path:[]},selected=null,vertex=null,tool='select',draft=[],drag=null,zoom=1,undo=[],redo=[],held=new Set(),dirty=true,clock=0,imgSeq=0,notice='',listed=[];
try{const local=JSON.parse(localStorage.getItem(LOCAL)||'null');if(local&&!MuseumScene.validate(local,ROOMS).length)data=local}catch(e){}
const sprite=new Image();sprite.onload=()=>requestDraw();sprite.src=EMBED.sprite||'../img/spr/c_visitor_0.webp';
const maskCanvas=document.createElement('canvas');maskCanvas.width=MuseumNav.MW;maskCanvas.height=MuseumNav.MH;
const actorCanvas=document.createElement('canvas'),ac=actorCanvas.getContext('2d');
const byKey=e=>e?.key;
function edit(){return data[rid]??={}}
function currentOverride(){return data[rid]||{}}
function sameData(a,b){return JSON.stringify(a)===JSON.stringify(b)}
function save(){try{localStorage.setItem(LOCAL,JSON.stringify(data));$('saveState').textContent=sameData(data,BASE)?'原始設定':'草稿已保留'}catch(e){$('saveState').textContent='草稿未儲存，請匯出 JSON'}$('undo').disabled=!undo.length;$('redo').disabled=!redo.length}
function record(before){if(!sameData(before,data)){undo.push(before);if(undo.length>60)undo.shift();redo=[];save();refresh(true)}else refresh(true)}
function mutate(fn){const before=copy(data);fn();record(before)}
function stepHistory(from,to){if(!from.length)return;to.push(copy(data));data=from.pop();selected=null;vertex=null;draft=[];drag=null;held.clear();save();refresh(true)}
function say(t,error=false){notice=t;$('validation').textContent=t;$('validation').className='message'+(error?' error':'');requestDraw()}
function entryList(){
  const o=currentOverride(),out=[];
  for(const cat of ['walk','solid'])for(const [i,p] of (o.collision?.[cat]||[]).entries())out.push({key:cat+':'+i,type:cat,i,p,name:(cat==='walk'?'可走區 ':'碰撞區 ')+(i+1)});
  for(const [i,p] of (o.add||[]).entries())out.push({key:'add:'+i,type:'add',i,p:p.p,obj:p,name:p.name||(p.front?'固定前景 ':'遮擋物 ')+(i+1)});
  for(const [i,p] of (room.occ||[]).entries()){
    const sig=MuseumScene.signature(p),excluded=(o.exclude||[]).some(e=>MuseumScene.same(sig,e));
    out.push({key:(excluded?'excluded:':'legacy:')+i,type:excluded?'excluded':'legacy',i,p:p.p,obj:p,name:p.name||'原始遮擋 '+(i+1),sig});
  }
  for(const m of MuseumScene.markers(room))out.push({key:'marker:'+m.category+':'+m.id+':'+m.kind,type:'marker',name:m.label,marker:m});
  return out;
}
function getEntry(){return listed.find(e=>e.key===selected)||null}
function isEditable(e){return ['solid','walk','add'].includes(e?.type)}
function group(e){return e.type==='solid'||e.type==='walk'?'shape':e.type==='marker'?'marker':e.type==='excluded'?'excluded':'occ'}
function make(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e}
function button(text,fn,cls='small'){const b=make('button',text,cls);b.onclick=fn;return b}
function field(label,value,fn,type='text',min,max){const wrap=make('div',undefined,'field'),l=make('label',label),i=make('input');i.type=type;i.value=value;if(min!==undefined)i.min=min;if(max!==undefined)i.max=max;if(type==='number')i.step=1;i.onchange=()=>{const v=type==='number'?Number(i.value):i.value;if(type==='number'&&(!Number.isFinite(v)||!i.value.trim()||v<min||v>max)){say('數值超出範圍',true);i.value=value;return}fn(v)};wrap.append(l,i);return wrap}
function setSelect(key){selected=key;vertex=null;renderList();renderInspector();requestDraw()}
function renderRooms(){
  const el=$('roomList'),mobile=$('mobileRoom');el.replaceChildren();mobile.replaceChildren();
  for(const fl of [1,2]){
    el.append(make('div',fl+'F','section-label'));
    for(const id of ids.filter(i=>ROOMS[i].floor===fl)){
      const r=ROOMS[id],b=button(r.name,()=>choose(id),'room'+(rid===id?' active':''));if(!sameData(data[id]||{},BASE[id]||{})){const d=make('span',undefined,'dot');d.title='已修改';b.append(d)}
      el.append(b);const opt=make('option',fl+'F '+r.name+' · '+id);opt.value=id;mobile.append(opt);
    }
  }mobile.value=rid;
}
function renderList(){
  listed=entryList();const list=$('entries'),f=$('filter').value;list.replaceChildren();
  for(const e of listed)if(f==='all'||group(e)===f){
    if(f==='all'&&e.type==='excluded')continue;
    const b=button('',()=>setSelect(e.key),'item'+(selected===e.key?' active':''));
    const label=make('span');const dot=make('i',undefined,'sw');dot.style.background=colors[e.type];label.append(dot,document.createTextNode(e.name));b.append(label,make('small',e.type==='legacy'?'原始':e.type==='excluded'?'排除':e.type==='marker'?'位置':'覆寫'));list.append(b);
  }
}
function writeMarker(e,p){MuseumScene.setPoint(edit(),e.marker.category,e.marker.id,e.marker.kind,p)}
function convertLegacy(e){mutate(()=>{const o=edit();o.exclude??=[];o.add??=[];if(!o.exclude.some(x=>MuseumScene.same(x,e.sig)))o.exclude.push(e.sig);o.add.push({...copy(e.obj),name:e.name});selected='add:'+(o.add.length-1)})}
function removeEntry(e){
  if(e.type==='legacy'){mutate(()=>{const o=edit();o.exclude??=[];if(!o.exclude.some(x=>MuseumScene.same(x,e.sig)))o.exclude.push(e.sig);selected=null});return}
  if(e.type==='excluded'){mutate(()=>{edit().exclude=(edit().exclude||[]).filter(x=>!MuseumScene.same(x,e.sig));selected=null});return}
  if(e.type==='marker'){mutate(()=>{const o=edit().points,m=e.marker;if(o){if(m.category==='center')delete o.center;else{const q=o[m.category]?.[m.id];if(q){const yw=m.kind==='x'?'y':m.kind==='sx'?'sy':'ay';delete q[m.kind];delete q[yw];if(!Object.keys(q).length)delete o[m.category][m.id]}}}});return}
  mutate(()=>{if(e.type==='add')edit().add.splice(e.i,1);else edit().collision[e.type].splice(e.i,1);selected=null;vertex=null})
}
function renderInspector(){
  const box=$('inspector'),e=getEntry();box.replaceChildren();if(!e){box.append(make('h2','選取物件'),make('p','點選畫面或清單開始調整。原始遮擋物可轉成可編輯覆寫。'));return}
  box.append(make('h2',e.name));
  if(e.type==='legacy'||e.type==='excluded'){
    box.append(make('p',e.type==='legacy'?'原始輪廓；轉為覆寫後可移動、修改頂點及深度線。':'這個原始輪廓已排除。可在此恢復。'));
    if(e.type==='legacy')box.append(button('轉為可編輯',()=>convertLegacy(e),'primary small'),button('排除原始遮擋',()=>removeEntry(e),'small'));
    else box.append(button('恢復原始遮擋',()=>removeEntry(e),'primary small'));return;
  }
  if(e.type==='marker'){
    box.append(make('p','可拖曳標記，或直接輸入原圖座標。'));
    const [x,y]=e.marker.p,g=make('div',undefined,'grid2');
    g.append(field('X',x,n=>mutate(()=>writeMarker(e,[n,y])),'number',0,W),field('Y',y,n=>mutate(()=>writeMarker(e,[x,n])),'number',0,H));box.append(g);
    if(e.marker.category==='center'||e.marker.category==='doors'||e.marker.kind==='ax'||['npc','pets'].includes(e.marker.category)){const p=nav.safePoint(x,y);box.append(make('p',nav.localNode(x,y)>=0?'✓ 位於主連通區':'⚠ 遊戲將吸附至 '+(p?.map(Math.round).join(', ')||'無可行走位置'),nav.localNode(x,y)>=0?'good':'bad'))}
    box.append(button('還原原始位置',()=>removeEntry(e)));
    return;
  }
  if(e.type==='add'){
    const a=e.obj;box.append(field('物件名稱',a.name||'',n=>mutate(()=>{edit().add[e.i].name=n})));
    box.append(field('深度基準 Y',a.y,n=>mutate(()=>{edit().add[e.i].y=n}),'number',0,H));
    const c=make('input');c.type='checkbox';c.checked=!!a.front;c.onchange=()=>mutate(()=>{edit().add[e.i].front=c.checked});const lab=make('label');lab.append(c,document.createTextNode(' 固定前景（始終遮住人物）'));box.append(lab);
    const ctrl=make('div',undefined,'row');ctrl.append(button(a.depth?.length?'重繪深度線':'繪製深度線',()=>setTool('depth')),button('清除深度線',()=>mutate(()=>delete edit().add[e.i].depth)));box.append(ctrl,make('p','深度線以腳底 X 對應遮擋 Y，未設定則使用自動推估。'));
  }
  box.append(make('p','共 '+e.p.length+' 個頂點。拖曳頂點；雙擊邊線新增頂點。'));
  if(vertex){const p=vertex.part==='depth'?e.obj?.depth?.[vertex.i]:e.p[vertex.i];if(p){const g=make('div',undefined,'grid2');g.append(field('頂點 X',Math.round(p[0]),x=>mutate(()=>{p[0]=x;if(vertex.part==='depth')sortDepth(e.obj)}),'number',0,W),field('頂點 Y',Math.round(p[1]),y=>mutate(()=>{p[1]=y;if(vertex.part==='depth')sortDepth(e.obj)}),'number',0,H));box.append(g,button('刪除該頂點',deleteVertex))}}
  box.append(button('刪除此覆寫',()=>removeEntry(e)));
}
function sortDepth(o){if(o?.depth){o.depth.sort((a,b)=>a[0]-b[0]);o.depth=o.depth.filter((p,i,a)=>i===0||p[0]!==a[i-1][0]);if(!o.depth.length)delete o.depth}}
function validateRoom(){
  const issues=[],p=nav.safePoint(...room.center);let count=0;
  if(!p){issues.push('房間沒有可走區域');return {issues,count}}
  function check(label,pos){count++;const q=nav.safePoint(...pos);if(!q){issues.push(label+' 無有效站位');return null}const d=Math.hypot(pos[0]-q[0],pos[1]-q[1]);if(d>.1)issues.push(label+' 需吸附 '+d.toFixed(0)+'px');const path=nav.path(...p,...q);if(!path||Math.hypot((path.at(-1)||p)[0]-q[0],(path.at(-1)||p)[1]-q[1])>.1)issues.push(label+' 無法到達');return q}
  check('中心',room.center);
  for(const [d,v] of Object.entries(room.doors)){const a=check(d+' 門口',[v.x,v.y]),b=check(d+' 進房落點',[v.sx,v.sy]);if(a&&b&&!nav.path(...a,...b))issues.push(d+' 門口到落點無安全路線')}
  for(const h of room.hot)check(h.lab+' 站位',[h.ax,h.ay]);
  for(const a of [...room.npc,...room.pets])check((a.id||a.name)+' 出生點',[a.x,a.y]);
  return {issues,count};
}
function runValidation(){if(!nav)return;const {issues,count}=validateRoom(),el=$('validation');el.className=issues.length?'message error':'message';el.replaceChildren(make('strong',issues.length?'發現 '+issues.length+' 個需確認的位置':'✓ '+count+' 個位置可到達'));for(const msg of issues)el.append(make('div',msg))}
function refresh(full=true){
  room=MuseumScene.roomFor(ROOMS[rid],currentOverride());
  occs=MuseumDepth.room(room,currentOverride());
  if(full){
    nav=new MuseumNav.Room(room.mask,currentOverride().collision);
    const a=nav.safePoint(actor.x,actor.y)||nav.safePoint(...room.center);
    if(a){actor.x=a[0];actor.y=a[1]}actor.path=[];
    const g=maskCanvas.getContext('2d'),d=g.createImageData(MuseumNav.MW,MuseumNav.MH);for(let k=0;k<nav.mask.length;k++)if(nav.mask[k]){d.data[k*4]=40;d.data[k*4+1]=225;d.data[k*4+2]=125;d.data[k*4+3]=86}g.putImageData(d,0,0);
    $('roomName').textContent=room.floor+'F '+room.name;
    $('roomStats').textContent=nav.nodes.length+' 個可站格點 · '+nav.groups[nav.main].length+' 個主區格點 · '+occs.length+' 個遮擋物';
    renderRooms();renderList();renderInspector();runValidation();
  }else listed=entryList();
  requestDraw();
}
function choose(id){
  rid=id;selected=null;vertex=null;draft=[];drag=null;tool='select';held.clear();actor={x:ROOMS[id].center[0],y:ROOMS[id].center[1],path:[]};
  const seq=++imgSeq;image=null;refresh(true);setTool('select');const im=new Image();im.onload=()=>{if(seq===imgSeq){image=im;requestDraw()}};im.onerror=()=>say('房間圖片讀取失敗；請保留 img/rooms 資料夾。',true);im.src=EMBED[id]||'../'+ROOMS[id].img; 
}
const hints={select:'拖曳頂點或位置標記。Shift＋拖曳可移整個覆寫；雙擊邊線新增頂點。',solid:'逐點繪製實際接地底座，至少三點；Enter 或完成繪製。',walk:'逐點繪製要恢復可走的區域，至少三點；硬性碰撞仍優先。',occ:'沿物體實際可見輪廓逐點繪製；不要包含地面或地毯。',front:'沿前牆或固定前景表面繪製，人物重疊時將被遮住。',depth:'在選取物件的接地邊界由左到右點選深度線；至少兩點。',test:'點擊目的地，自動沿安全尋路移動；WASD 或方向鍵連續移動。',place:'點擊可站立位置直接放置測試人物；障礙處自動吸附。'};
function setTool(t){
  if(t==='depth'&&getEntry()?.type!=='add'){say('請先選取可編輯的遮擋物，再繪製深度線。',true);return}
  tool=t;draft=[];drag=null;vertex=null;actor.path=[];held.clear();
  document.querySelectorAll('[data-tool]').forEach(e=>e.classList.toggle('active',e.dataset.tool===t));
  $('toolHint').textContent=hints[t];const drawing=['solid','walk','occ','front','depth'].includes(t);$('finish').hidden=$('cancel').hidden=!drawing;requestDraw();
}
function finish(){
  if(tool==='depth'){
    const e=getEntry(),p=copy(draft).sort((a,b)=>a[0]-b[0]).filter((p,i,a)=>i===0||p[0]!==a[i-1][0]);if(e?.type!=='add'||p.length<2){say('深度線至少需要兩個不同 X 的點。',true);return}
    mutate(()=>edit().add[e.i].depth=p);setTool('select');return;
  }
  if(!['solid','walk','occ','front'].includes(tool))return;
  if(!MuseumScene.polygon(draft)){say('需要至少三個非共線頂點。',true);return}
  const p=copy(draft);mutate(()=>{const o=edit();if(tool==='solid'||tool==='walk'){o.collision??={};o.collision[tool]??=[];o.collision[tool].push(p);selected=tool+':'+(o.collision[tool].length-1)}else{o.add??=[];const y=Math.round(Math.max(...p.map(q=>q[1]))-8);o.add.push({name:tool==='front'?'固定前景 '+(o.add.length+1):'遮擋物 '+(o.add.length+1),p,y:Math.max(0,y),front:tool==='front'});selected='add:'+(o.add.length-1)}});setTool('select');
}
function deleteVertex(){
  const e=getEntry();if(!isEditable(e)||!vertex)return;
  mutate(()=>{if(vertex.part==='depth'){e.obj.depth.splice(vertex.i,1);if(!e.obj.depth.length)delete e.obj.depth}else if(e.p.length>3)e.p.splice(vertex.i,1);else{say('多邊形至少三個頂點。',true);return}vertex=null});
}
function point(e){const r=cv.getBoundingClientRect();return [Math.round(Math.max(0,Math.min(W,(e.clientX-r.left)*W/r.width))),Math.round(Math.max(0,Math.min(H,(e.clientY-r.top)*H/r.height)))]}
function dist(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1])}
function segment(p,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));return dist(p,[a[0]+t*dx,a[1]+t*dy])}
function inPoly(p,poly){let yes=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [x,y]=poly[i],[X,Y]=poly[j];if((y>p[1])!==(Y>p[1])&&p[0]<(X-x)*(p[1]-y)/(Y-y)+x)yes=!yes}return yes}
function hit(p){
  const tolerance=18/zoom;let selectedE=getEntry();
  if(isEditable(selectedE)){
    const candidates=[...(selectedE.obj?.depth||[]).map((q,i)=>({q,i,part:'depth'})),...selectedE.p.map((q,i)=>({q,i,part:'poly'}))].sort((a,b)=>dist(a.q,p)-dist(b.q,p));
    if(candidates.length&&dist(candidates[0].q,p)<tolerance)return {e:selectedE,v:candidates[0]};
  }
  if($('showMarkers').checked){const m=listed.filter(e=>e.type==='marker').map(e=>[dist(p,e.marker.p),e]).sort((a,b)=>a[0]-b[0]);if(m[0]?.[0]<tolerance)return {e:m[0][1]}}
  const candidates=listed.filter(e=>e.p&&e.type!=='excluded'&&(group(e)==='shape'?$('showShapes').checked:$('showOcc').checked));
  // Prefer editable, smaller objects over large background regions.
  const area=e=>Math.abs(e.p.reduce((s,a,i)=>{const b=e.p[(i+1)%e.p.length];return s+a[0]*b[1]-a[1]*b[0]},0));
  candidates.sort((a,b)=>Number(isEditable(b))-Number(isEditable(a))||area(a)-area(b));
  for(const e of candidates)if(inPoly(p,e.p)||e.p.some((a,i)=>segment(p,a,e.p[(i+1)%e.p.length])<tolerance/2))return {e};
  return null;
}
cv.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;const p=point(e);
  if(tool==='test'){const path=nav.path(actor.x,actor.y,...p);if(path){actor.path=path;requestDraw()}else say('無法找到可走路線。',true);return}
  if(tool==='place'){const q=nav.safePoint(...p);if(q){[actor.x,actor.y]=q;actor.path=[];requestDraw()}return}
  if(tool!=='select'){if(!draft.length||dist(draft.at(-1),p)>1)draft.push(p);requestDraw();return}
  const h=hit(p);if(!h){setSelect(null);return}selected=h.e.key;vertex=h.v?{part:h.v.part,i:h.v.i}:null;renderList();renderInspector();
  if(h.v||h.e.type==='marker'||(e.shiftKey&&isEditable(h.e))){
    const whole=e.shiftKey&&isEditable(h.e)&&!h.v;
    drag={key:h.e.key,part:h.v?.part||(whole?'shape':'marker'),i:h.v?.i,pointer:e.pointerId,before:copy(data),moved:false,
      start:p,original:whole?copy(h.e.p):null,originalDepth:whole&&h.e.obj?.depth?copy(h.e.obj.depth):null,originalY:h.e.obj?.y};
    cv.setPointerCapture(e.pointerId);
  }
  requestDraw();
});
cv.addEventListener('pointermove',e=>{
  const p=point(e);$('coord').textContent='X '+p[0]+'　Y '+p[1];
  if(!drag||e.pointerId!==drag.pointer)return;const a=listed.find(x=>x.key===drag.key);if(!a)return;
  if(drag.part==='marker')writeMarker(a,p);
  else if(drag.part==='shape'){
    const pts=drag.original.concat(drag.originalDepth||[]),xx=pts.map(q=>q[0]),yy=pts.map(q=>q[1]);
    const dx=Math.max(-Math.min(...xx),Math.min(W-Math.max(...xx),p[0]-drag.start[0]));
    const lo=Math.min(...yy,drag.originalY??H),hi=Math.max(...yy,drag.originalY??0);
    const dy=Math.max(-lo,Math.min(H-hi,p[1]-drag.start[1]));
    drag.original.forEach(([x,y],i)=>{a.p[i]=[x+dx,y+dy]});
    if(a.obj){a.obj.y=drag.originalY+dy;if(drag.originalDepth)a.obj.depth=drag.originalDepth.map(([x,y])=>[x+dx,y+dy])}
  }
  else if(drag.part==='depth')a.obj.depth[drag.i]=p;
  else a.p[drag.i]=p;
  drag.moved=true;refresh(false);
});
function endDrag(e){if(!drag||drag.pointer!==e.pointerId)return;const d=drag;drag=null;if(!d.moved){requestDraw();return}const a=listed.find(x=>x.key===d.key);if(d.part==='depth')sortDepth(a?.obj);
  if(a?.p&&!MuseumScene.polygon(a.p)){data=d.before;refresh(true);say('輪廓失效，已還原拖曳。',true);return}
  record(d.before);
}
cv.addEventListener('pointerup',endDrag);cv.addEventListener('pointercancel',e=>{if(drag&&drag.pointer===e.pointerId){data=drag.before;drag=null;refresh(true)}});
cv.addEventListener('dblclick',e=>{if(tool!=='select')return;const a=getEntry(),p=point(e);if(!isEditable(a))return;let best=-1,bd=Infinity;for(let i=0;i<a.p.length;i++){const d=segment(p,a.p[i],a.p[(i+1)%a.p.length]);if(d<bd){bd=d;best=i}}if(bd<18/zoom)mutate(()=>{a.p.splice(best+1,0,p);vertex={part:'poly',i:best+1}})});
function poly(g,p,close=true){g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));if(close)g.closePath()}
function dot(g,p,r,c){g.beginPath();g.arc(...p,r,0,Math.PI*2);g.fillStyle=c;g.fill()}
function textLabel(t,x,y,c){cx.font='bold 18px system-ui';cx.lineWidth=4;cx.strokeStyle='#192020';cx.strokeText(t,x+8,y-8);cx.fillStyle=c;cx.fillText(t,x+8,y-8)}
function stroke(g,p,c,w=3,close=true){if(!p.length)return;poly(g,p,close);g.strokeStyle=c;g.lineWidth=w;g.stroke()}
function renderActor(){
  const x=actor.x,y=actor.y,w=sprite.complete&&sprite.naturalWidth?sprite.naturalWidth*.5:70,h=sprite.complete&&sprite.naturalHeight?sprite.naturalHeight*.5:150,b=[x-w/2-14,y-h-15,x+w/2+14,y+16];
  const [l,t,r,bt]=b;actorCanvas.width=Math.ceil(r-l);actorCanvas.height=Math.ceil(bt-t);ac.setTransform(1,0,0,1,-l,-t);ac.clearRect(l,t,r-l,bt-t);
  ac.fillStyle='rgba(20,15,10,.32)';ac.beginPath();ac.ellipse(x,y,24,8,0,0,Math.PI*2);ac.fill();
  if(sprite.complete&&sprite.naturalWidth)ac.drawImage(sprite,x-w/2,y-h+6,w,h);else{ac.fillStyle='#deb984';ac.fillRect(x-18,y-75,36,75)}
  ac.globalCompositeOperation='destination-out';ac.fillStyle='#000';
  for(const o of occs)if(MuseumDepth.occludes(o,actor,b)){poly(ac,o.p);ac.fill()}ac.globalCompositeOperation='source-over';cx.drawImage(actorCanvas,l,t);
}
function draw(){
  cx.clearRect(0,0,W,H);if(image)cx.drawImage(image,0,0,W,H);
  if($('showActor').checked)renderActor();
  if($('showMask').checked){cx.imageSmoothingEnabled=false;cx.drawImage(maskCanvas,0,0,W,H);cx.imageSmoothingEnabled=true}
  if($('showGrid').checked){cx.fillStyle='#c396ff';for(const k of nav.nodes)if(nav.comp[k]!==nav.main){const p=MuseumNav.center(k);cx.fillRect(p[0]-4,p[1]-4,8,8)}}
  if($('showShapes').checked||$('showOcc').checked)for(const e of listed){if(!e.p||e.type==='excluded'||(group(e)==='shape'?!$('showShapes').checked:!$('showOcc').checked))continue;
    const c=colors[e.type],sel=e.key===selected;poly(cx,e.p);cx.fillStyle=c;cx.globalAlpha=sel?.16:group(e)==='shape'?.11:.025;cx.fill();cx.globalAlpha=1;
    cx.setLineDash(e.type==='legacy'?[8,5]:[]);stroke(cx,e.p,c,sel?6:2.4);cx.setLineDash([]);
    if(e.obj){const o=MuseumDepth.geometry(e.obj),line=o.depth||[[o.b[0],o.y],[o.b[2],o.y]];if(!o.front){cx.setLineDash([6,6]);stroke(cx,line,c,sel?4:2,false);cx.setLineDash([])}}
    if(sel&&isEditable(e)){for(const [i,p] of e.p.entries())dot(cx,p,vertex?.i===i&&vertex.part==='poly'?10:7,'#fff');for(const [i,p] of (e.obj?.depth||[]).entries())dot(cx,p,vertex?.i===i&&vertex.part==='depth'?10:7,'#79dafa')}
  }
  if($('showMarkers').checked){
    for(const [d,o] of Object.entries(room.doors)){
      const a=nav.safePoint(o.x,o.y),b=nav.safePoint(o.sx,o.sy);if(a&&b){const route=nav.path(...a,...b);stroke(cx,route?[a,...route]:[a,b],route?'#65d8fa':'#ff6c79',4,false)}
    }
    for(const h of room.hot)stroke(cx,[[h.x,h.y],[h.ax,h.ay]],'#fff2cb',2,false);
    for(const e of listed)if(e.marker){const p=e.marker.p,sel=e.key===selected,c=e.marker.category==='hot'?'#fff2cb':e.marker.category==='center'?'#c396ff':'#70d8f5';dot(cx,p,sel?11:7,c);if(sel||e.marker.category==='doors'||e.marker.category==='center')textLabel(e.name,...p,c);
      if(sel&&(e.marker.category!=='hot'||e.marker.kind==='ax')){const q=nav.safePoint(...p);if(q&&dist(p,q)>1)stroke(cx,[p,q],'#ff6676',4,false)}
    }
  }
  if(draft.length){const c=tool==='solid'?'#ff6676':tool==='walk'?'#4ed191':'#e7b876';stroke(cx,draft,c,4,false);for(const p of draft)dot(cx,p,7,c)}
  if($('showActor').checked){if(actor.path.length)stroke(cx,[[actor.x,actor.y],...actor.path],'#70d8f5',5,false);cx.beginPath();cx.ellipse(actor.x,actor.y,MuseumNav.RX,MuseumNav.RY,0,0,Math.PI*2);cx.strokeStyle=nav.stand(actor.x,actor.y)?'#f8fff7':'#ff6575';cx.lineWidth=3;cx.stroke();}
  $('actorState').textContent='人物腳底 '+Math.round(actor.x)+', '+Math.round(actor.y)+' · '+(nav.stand(actor.x,actor.y)?'可站立':'不可站立')+' · '+occs.filter(o=>MuseumDepth.occludes(o,actor,[actor.x-45,actor.y-170,actor.x+45,actor.y+15])).length+' 個遮擋候選';
}
function requestDraw(){dirty=true}
function tick(t){
  const dt=Math.min(.05,(t-(clock||t))/1000);clock=t;
  if(nav&&held.size){let dx=Number(held.has('right'))-Number(held.has('left')),dy=Number(held.has('down'))-Number(held.has('up')),L=Math.hypot(dx,dy);if(L){actor.path=[];[actor.x,actor.y]=nav.move(actor.x,actor.y,dx/L*230*dt,dy/L*230*dt);dirty=true}}
  else if(nav&&actor.path.length){let budget=230*dt;while(actor.path.length&&budget>0){const q=actor.path[0],d=dist([actor.x,actor.y],q);if(d<1e-5){actor.path.shift();continue}const s=Math.min(d,budget),p=[actor.x+(q[0]-actor.x)*s/d,actor.y+(q[1]-actor.y)*s/d];if(!nav.clear(actor.x,actor.y,...p)){actor.path=[];break}[actor.x,actor.y]=p;budget-=s;if(s>=d-1e-6)actor.path.shift()}dirty=true}
  if(dirty&&nav){dirty=false;draw()}requestAnimationFrame(tick)
}
document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));
$('finish').onclick=finish;$('cancel').onclick=()=>setTool('select');$('mobileRoom').onchange=e=>choose(e.target.value);
$('filter').onchange=renderList;$('undo').onclick=()=>stepHistory(undo,redo);$('redo').onclick=()=>stepHistory(redo,undo);
$('resetRoom').onclick=()=>{if(confirm('還原 '+room.name+' 至此版本原始設定？其他房間不變。'))mutate(()=>{if(BASE[rid])data[rid]=copy(BASE[rid]);else delete data[rid];selected=null;vertex=null})};
$('validate').onclick=runValidation;
function setZoom(v){zoom=Math.max(1,Math.min(3,v));cv.style.width=100*zoom+'%';$('zoomLabel').textContent=Math.round(zoom*100)+'%';requestDraw()}
$('minus').onclick=()=>setZoom(zoom-.25);$('plus').onclick=()=>setZoom(zoom+.25);$('fit').onclick=()=>setZoom(1);
for(const k of ['showMask','showGrid','showShapes','showOcc','showMarkers','showActor'])$(k).onchange=requestDraw;
$('import').onclick=()=>$('file').click();$('file').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const d=JSON.parse(await f.text()),errors=MuseumScene.validate(d,ROOMS);if(errors.length)throw Error(errors.slice(0,4).join('；'));const before=copy(data);data=d;selected=null;vertex=null;record(before);say('已匯入設定，尚未寫入 GitHub。')}catch(e){say('匯入失敗：'+e.message,true)}finally{$('file').value=''}};
$('export').onclick=()=>{const errors=MuseumScene.validate(data,ROOMS);if(errors.length){say('匯出前請修正：'+errors.slice(0,4).join('；'),true);return}const b=new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(b),a=document.createElement('a');a.href=url;a.download='scene_overrides.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);say('已開始下載 scene_overrides.json。')};
const keyMap={ArrowLeft:'left',a:'left',ArrowRight:'right',d:'right',ArrowUp:'up',w:'up',ArrowDown:'down',s:'down'};
window.addEventListener('keydown',e=>{if(e.target?.matches?.('input,textarea,select'))return;const k=e.key.toLowerCase();if((e.ctrlKey||e.metaKey)&&k==='y'){e.preventDefault();stepHistory(redo,undo);return}if((e.ctrlKey||e.metaKey)&&k==='z'){e.preventDefault();stepHistory(e.shiftKey?redo:undo,e.shiftKey?undo:redo);return}
  if(e.key==='Escape'){setTool('select');return}if(e.key==='Enter'&&!$('finish').hidden){e.preventDefault();finish();return}if(e.key==='Delete'&&vertex){deleteVertex();return}
  const v=keyMap[e.key]||keyMap[k];if(v&&['test','place'].includes(tool)){e.preventDefault();held.add(v)}
});
window.addEventListener('keyup',e=>{const v=keyMap[e.key]||keyMap[e.key.toLowerCase()];if(v)held.delete(v)});window.addEventListener('blur',()=>held.clear());
choose(rid);save();requestAnimationFrame(tick);
})();
