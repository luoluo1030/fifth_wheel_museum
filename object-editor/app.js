(()=>{
'use strict';
const M=window.MuseumObjects,$=id=>document.getElementById(id),cv=$('canvas'),ctx=cv.getContext('2d'),W=M.W,H=M.H;
const ROOMS=[['lobby','博物館大廳',1],['atrium','中庭天井',1],['game','遊戲館',1],['music','音樂館',1],['curio','珍品館',1],['pets','小夥伴起居室',1],['cinema','影音館',1],['life','生活館',1],['travel','旅途館',1],['hall2','電梯廊廳',2],['studio','創作工坊',2],['lab','實驗室',2],['library','藏書閣',2],['arcade','街機廳',2],['e1','預留空房 A',2],['e2','預留空房 B',2],['e3','預留空房 C',2]];
const roomIds=ROOMS.map(r=>r[0]),roomName=id=>ROOMS.find(r=>r[0]===id)?.[1]||id,packLoads=new Map(),packs=new Map(),assets=new Map(),known=new Set((window.MuseumObjectManifest||[]).flatMap(p=>p.ids)),history=[],redo=[];
let project=M.newProject(),roomId='lobby',selected=null,zoom=1,drag=null,space=false,saveTimer,toastTimer,loadSeq=0,librarySeq=0,cropDraft=null,cropDrag=null,original=null,originalSeq=0,db=null,ready=false,renderQueued=false,clipboard=null;
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n}
function img(src){return new Promise((resolve,reject)=>{const i=new Image;i.onload=()=>resolve(i);i.onerror=()=>reject(Error('圖片讀取失敗'));i.src=src})}
function say(t,error=false){const n=$('toast');n.textContent=t;n.className='toast'+(error?' error':'');n.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>n.hidden=true,3500)}
function room(){return project.rooms[roomId]}function current(){return room()?.layers.find(o=>o.id===selected)||null}
function asset(id){return assets.get(id)}
function snapshot(){return M.clone(project)}
function record(before){if(JSON.stringify(before)===JSON.stringify(project))return;history.push(before);while(history.length>40)history.shift();redo.length=0;refresh();scheduleSave()}
function mutate(fn){const before=snapshot();$('showOriginal').checked=false;fn();record(before)}
function ensureSelection(){if(!current())selected=null}
function refresh(){ensureSelection();renderLayers();renderProps();renderStatus();requestDraw();$('undo').disabled=!history.length;$('redo').disabled=!redo.length}
function renderStatus(){const r=room();$('sceneStatus').textContent=r?roomName(roomId)+' · '+r.layers.filter(o=>!o.hidden).length+' 個可見物件 / '+r.layers.length+' 個圖層':'載入房間中';$('layerCount').textContent=r?.layers.length+' 個'||'';
 $('prevRoom').disabled=roomIds.indexOf(roomId)===0;$('nextRoom').disabled=roomIds.indexOf(roomId)===roomIds.length-1;}
async function loadPack(id){
 if(packs.has(id))return packs.get(id);if(packLoads.has(id))return packLoads.get(id);
 const loading=(async()=>{
  let p=window.MuseumObjectPacks?.[id];
  if(!p){await new Promise((resolve,reject)=>{const s=el('script');s.src='assets/'+id+'.js';s.onload=resolve;s.onerror=()=>reject(Error('房間素材載入失敗：'+id));document.head.append(s)});p=window.MuseumObjectPacks?.[id]}
  if(!p||!Array.isArray(p.objects))throw Error('房間資料錯誤：'+id);
  const [background,atlas]=await Promise.all([img(p.background),img(p.atlas)]);
  const alphaCanvas=el('canvas');alphaCanvas.width=atlas.naturalWidth;alphaCanvas.height=atlas.naturalHeight;const ax=alphaCanvas.getContext('2d',{willReadFrequently:true});ax.drawImage(atlas,0,0);const rgba=ax.getImageData(0,0,alphaCanvas.width,alphaCanvas.height).data;
  const pack={...p,bgImage:background,atlasImage:atlas};
  for(const a of p.objects){assets.set(a.id,{...a,room:id,image:atlas,pixels:rgba,pixelWidth:alphaCanvas.width});known.add(a.id)}
  packs.set(id,pack);return pack;
 })();packLoads.set(id,loading);
 try{return await loading}catch(e){packLoads.delete(id);throw e}
}
async function prepareUpload(id){if(assets.has(id)&&assets.get(id).data===project.uploads[id]?.data)return assets.get(id);const a=project.uploads[id];if(!a)return null;const im=await img(a.data);const c=el('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0);const v={id,name:a.name,room:'uploads',data:a.data,rect:[0,0,c.width,c.height],image:im,pixels:g.getImageData(0,0,c.width,c.height).data,pixelWidth:c.width};assets.set(id,v);return v}
async function prepareRoom(r){const ids=new Set(r.layers.map(o=>o.asset));if(r.background)ids.add(r.background);await Promise.all([...ids].map(id=>id.startsWith('upload-')?prepareUpload(id):loadPack(id.split('-')[0])))}
async function chooseRoom(id){
 const seq=++loadSeq;roomId=id;selected=null;drag=null;ready=false;$('room').value=id;$('sceneStatus').textContent='正在載入 '+roomName(id)+'…';$('showOriginal').checked=false;original=null;
 try{const pack=await loadPack(id);if(seq!==loadSeq)return;project.rooms[id]??=M.defaultRoom(pack);await prepareRoom(project.rooms[id]);if(seq!==loadSeq)return;ready=true;$('assetRoom').value=id;zoom=1;fit();await renderLibrary();if(seq!==loadSeq)return;refresh()}catch(e){say(e.message,true);$('sceneStatus').textContent='載入失敗，請重新選擇房間。'}
}
function options(select,includeUploads=false){select.replaceChildren();for(const [id,n,f] of ROOMS){const o=el('option',f+'F · '+n);o.value=id;select.append(o)}if(includeUploads){const o=el('option','自訂上傳素材');o.value='uploads';select.append(o)}}
function initMenu(){options($('room'));options($('assetRoom'),true);options($('copyRoom'));$('room').value=roomId;$('assetRoom').value=roomId;}
function thumb(a,w=90,h=70){const c=el('canvas');c.width=w*2;c.height=h*2;const g=c.getContext('2d');const [sx,sy,sw,sh]=a.rect;const scale=Math.min((c.width-8)/sw,(c.height-8)/sh);g.drawImage(a.image,sx,sy,sw,sh,(c.width-sw*scale)/2,(c.height-sh*scale)/2,sw*scale,sh*scale);return c}
async function renderLibrary(){
 const target=$('assetRoom').value,seq=++librarySeq,list=$('assets');list.replaceChildren(el('div','載入素材…','empty-list'));
 try{let aa;if(target==='uploads'){aa=await Promise.all(Object.keys(project.uploads).map(prepareUpload))}else{const p=await loadPack(target);aa=p.objects.map(o=>asset(o.id))}
 if(seq!==librarySeq)return;
 const q=$('assetSearch').value.toLowerCase().trim();aa=aa.filter(a=>a&&a.name.toLowerCase().includes(q));list.replaceChildren();$('assetCount').textContent=aa.length+' 件素材 · 點擊加入場景';
 for(const a of aa){const b=el('button',undefined,'asset');b.title=a.name+' — 點擊加入房間';b.append(thumb(a),el('span',a.name));b.onclick=()=>addAsset(a);b.draggable=true;b.addEventListener('dragstart',e=>{e.dataTransfer.setData('application/x-museum-asset',a.id);e.dataTransfer.effectAllowed='copy'});list.append(b)}
 if(!aa.length)list.append(el('div','沒有符合的素材，可匯入自己的圖片。','empty-list'));
 }catch(e){if(seq===librarySeq){list.replaceChildren(el('div',e.message,'empty-list'));say(e.message,true)}}
}
function addAsset(a,p=[750,650]){if(!ready||!a)return;if(room().layers.length>=800)return say('此房間物件已達 800 件上限',true);const [,,w,h]=a.rect,scale=Math.min(1,550/Math.max(w,h));const newObj={id:M.uid(),asset:a.id,name:a.name,x:Math.round(p[0]),y:Math.round(p[1]),w:Math.max(4,Math.round(w*scale)),h:Math.max(4,Math.round(h*scale)),rotation:0,flipX:false,flipY:false,opacity:1,crop:M.cropDefault(),locked:false,hidden:false};mutate(()=>{room().layers.push(newObj);selected=newObj.id});say('已加入 '+a.name)}
function renderLayers(){
 const parent=$('layers'),r=room();parent.replaceChildren();if(!r)return;
 for(const o of [...r.layers].reverse()){
  const row=el('div',undefined,'layer'+(selected===o.id?' active':'')+(o.hidden?' hidden-layer':'')),pick=el('button',undefined,'pick'),a=asset(o.asset);
  if(a)pick.append(thumb(a,32,30));pick.append(el('span',o.name));pick.title=o.name;pick.onclick=()=>{selected=o.id;refresh()};const eye=el('button',o.hidden?'隱':'顯','tiny'+(o.hidden?' on':''));eye.title=o.hidden?'顯示物件':'隱藏物件';eye.setAttribute('aria-label',eye.title);eye.onclick=()=>mutate(()=>o.hidden=!o.hidden);const lock=el('button',o.locked?'🔒':'🔓','tiny'+(o.locked?' on':''));lock.title=o.locked?'解除鎖定':'鎖定物件';lock.setAttribute('aria-label',lock.title);lock.onclick=()=>mutate(()=>o.locked=!o.locked);
  row.append(pick,eye,lock);parent.append(row);
 }
 if(!r.layers.length)parent.append(el('div','房間目前沒有物件','empty-list'));
}
const needsObject=['toolCrop','flipH','flipV','rotateL','rotateR','duplicate','delete','toFront','layerUp','layerDown','toBack','copyOther'];
function renderProps(){const o=current();$('props').hidden=!o;$('emptyProps').hidden=!!o;
 for(const id of needsObject)$(id).disabled=!o||(o.locked&&!['duplicate','copyOther'].includes(id));
 if(!o)return;
 const v={name:o.name,x:Math.round(o.x*10)/10,y:Math.round(o.y*10)/10,width:o.w,height:o.h,rotation:Math.round(o.rotation*10)/10,opacity:Math.round(o.opacity*100)};
 for(const [id,value] of Object.entries(v)){$(id).value=value;$(id).disabled=o.locked}
 for(const id of ['mirrorX','mirrorY','resetTransform','cropProps'])$(id).disabled=o.locked;
 $('mirrorX').classList.toggle('active',o.flipX);$('mirrorY').classList.toggle('active',o.flipY);$('toggleLock').textContent=o.locked?'解除鎖定':'鎖定';$('toggleVisible').textContent=o.hidden?'顯示':'隱藏';
}
function setupDB(){return new Promise(resolve=>{try{const req=indexedDB.open('fw-museum-objects-v1',1);req.onupgradeneeded=()=>req.result.createObjectStore('drafts');req.onsuccess=()=>{db=req.result;resolve()};req.onerror=()=>resolve()}catch(e){resolve()}})}
async function readDraft(){if(db){try{return await new Promise((resolve,reject)=>{const r=db.transaction('drafts').objectStore('drafts').get('project');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}catch(e){}}try{return JSON.parse(localStorage.getItem('fw-museum-objects-v1')||'null')}catch(e){return null}}
function scheduleSave(){clearTimeout(saveTimer);$('saveState').textContent='正在儲存…';saveTimer=setTimeout(save,250)}
async function save(){try{const snap=snapshot();if(db)await new Promise((resolve,reject)=>{const tx=db.transaction('drafts','readwrite');tx.objectStore('drafts').put(snap,'project');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});else localStorage.setItem('fw-museum-objects-v1',JSON.stringify(snap));$('saveState').textContent='草稿已儲存'}catch(e){$('saveState').textContent='自動儲存失敗，請匯出'}}
async function goHistory(from,to){if(!from.length)return;to.push(snapshot());project=from.pop();selected=null;await chooseRoom(roomId);scheduleSave();refresh()}
function drawObj(g,o){if(o.hidden||o.opacity<=0)return;const a=asset(o.asset);if(!a)return;const [sx,sy,sw,sh]=a.rect,[l,t,r,b]=o.crop;g.save();g.globalAlpha=o.opacity;g.translate(o.x,o.y);g.rotate(o.rotation*Math.PI/180);g.scale(o.flipX?-1:1,o.flipY?-1:1);g.drawImage(a.image,sx+l*sw,sy+t*sh,(r-l)*sw,(b-t)*sh,(l-.5)*o.w,(t-.5)*o.h,(r-l)*o.w,(b-t)*o.h);g.restore()}
function scene(g,withOriginal=false){g.clearRect(0,0,W,H);const r=room(),p=packs.get(roomId);if(!p||!r)return;if(withOriginal&&original){g.drawImage(original,0,0,W,H);return}const bg=r.background?asset(r.background)?.image:p.bgImage;if(bg)g.drawImage(bg,0,0,W,H);for(const o of r.layers)drawObj(g,o)}
function radius(){return 6*W/(cv.getBoundingClientRect().width||W)}
function handleGeometry(o){const c=M.corners(o),top=[(c[0][0]+c[1][0])/2,(c[0][1]+c[1][1])/2],dx=top[0]-(c[0][0]+c[2][0])/2,dy=top[1]-(c[0][1]+c[2][1])/2,L=Math.hypot(dx,dy)||1,rr=radius()*4;return {c,top,rot:[top[0]+dx/L*rr,top[1]+dy/L*rr]}}
function draw(){
 renderQueued=false;scene(ctx,$('showOriginal').checked);if(!ready||$('showOriginal').checked)return;
 if($('showGrid').checked){ctx.save();ctx.strokeStyle='rgba(255,255,255,.16)';ctx.lineWidth=1;ctx.beginPath();for(let x=0;x<W;x+=20){ctx.moveTo(x,0);ctx.lineTo(x,H)}for(let y=0;y<H;y+=20){ctx.moveTo(0,y);ctx.lineTo(W,y)}ctx.stroke();ctx.restore()}
 const o=current();if(o&&!o.hidden&&$('showHandles').checked){const {c,top,rot}=handleGeometry(o),r=radius();ctx.save();ctx.lineWidth=Math.max(1,r/3);ctx.strokeStyle=o.locked?'#8da697':'#ffddad';ctx.fillStyle='#ffddad';ctx.setLineDash(o.locked?[r,r]:[]);ctx.beginPath();c.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.closePath();ctx.stroke();ctx.setLineDash([]);if(!o.locked){ctx.beginPath();ctx.moveTo(...top);ctx.lineTo(...rot);ctx.stroke();for(const p of [...c,rot]){ctx.beginPath();ctx.arc(...p,r,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#44321c';ctx.stroke();ctx.strokeStyle='#ffddad'}}ctx.restore()}
}
function requestDraw(){if(!renderQueued){renderQueued=true;requestAnimationFrame(draw)}}
function fit(){const v=$('viewport'),w=Math.max(80,v.clientWidth-28),h=Math.max(80,v.clientHeight-28),base=Math.max(80,Math.min(w,h*W/H));cv.style.width=Math.round(base*zoom)+'px';cv.style.height=Math.round(base*zoom*H/W)+'px';$('zoomValue').textContent=Math.round(zoom*100)+'%';requestDraw()}
function setZoom(z){zoom=M.clamp(z,.5,4);fit()}
function fromEvent(e){const r=cv.getBoundingClientRect();return [(e.clientX-r.left)*W/r.width,(e.clientY-r.top)*H/r.height]}
function alphaHit(o,p){if(!M.contains(o,p))return false;const a=asset(o.asset);if(!a?.pixels)return true;const q=M.local(o,p),[sx,sy,sw,sh]=a.rect,x=Math.floor(sx+(q[0]/o.w+.5)*sw),y=Math.floor(sy+(q[1]/o.h+.5)*sh);return (a.pixels[(y*a.pixelWidth+x)*4+3]||0)>24}
function near(a,b,r){return Math.hypot(a[0]-b[0],a[1]-b[1])<=r}
function snap(v){return $('snap').checked?Math.round(v/20)*20:Math.round(v*10)/10}
cv.addEventListener('pointerdown',e=>{
 if(e.button!==0&&e.button!==1)return;const p=fromEvent(e),v=$('viewport');
 if(space||e.button===1){drag={kind:'pan',id:e.pointerId,client:[e.clientX,e.clientY],left:v.scrollLeft,top:v.scrollTop};cv.setPointerCapture(e.pointerId);e.preventDefault();return}
 if(!ready||$('showOriginal').checked)return;
 let o=current(),kind=null,index=-1;
 if(o&&!o.locked&&!o.hidden&&$('showHandles').checked){const {c,rot}=handleGeometry(o),r=radius()*1.8;if(near(p,rot,r))kind='rotate';else{index=c.findIndex(q=>near(p,q,r));if(index>=0)kind='scale'}}
 if(!kind){o=[...room().layers].reverse().find(o=>!o.hidden&&alphaHit(o,p));selected=o?.id||null;refresh();if(!o||o.locked)return;kind='move'}
 drag={kind,pointer:e.pointerId,object:o.id,before:snapshot(),original:M.clone(o),start:p,corner:index,angle:Math.atan2(p[1]-o.y,p[0]-o.x),changed:false};cv.setPointerCapture(e.pointerId);e.preventDefault();
});
cv.addEventListener('pointermove',e=>{
 const p=fromEvent(e);$('position').textContent='X '+Math.round(p[0])+'　Y '+Math.round(p[1]);
 if(!drag)return;if(drag.kind==='pan'&&drag.id===e.pointerId){const v=$('viewport');v.scrollLeft=drag.left-(e.clientX-drag.client[0]);v.scrollTop=drag.top-(e.clientY-drag.client[1]);return}
 if(drag.pointer!==e.pointerId)return;const o=current(),d=drag.original;if(!o)return;
 if(drag.kind==='move'){o.x=M.clamp(snap(d.x+p[0]-drag.start[0]),-500,2000);o.y=M.clamp(snap(d.y+p[1]-drag.start[1]),-500,1500)}
 else if(drag.kind==='scale'){[o.w,o.h]=M.scaleCorner(d,drag.corner,p,$('lockAspect').checked!==e.shiftKey)}
 else if(drag.kind==='rotate'){let a=d.rotation+(Math.atan2(p[1]-d.y,p[0]-d.x)-drag.angle)*180/Math.PI;o.rotation=Math.round(M.angle(e.shiftKey?Math.round(a/15)*15:a)*10)/10}
 drag.changed=true;renderProps();requestDraw();
});
function endPointer(e,cancel=false){if(!drag)return;if(drag.kind==='pan'){if(drag.id===e.pointerId)drag=null;return}if(drag.pointer!==e.pointerId)return;const d=drag;drag=null;if(cancel){project=d.before;refresh()}else if(d.changed)record(d.before)}
cv.addEventListener('pointerup',e=>endPointer(e));cv.addEventListener('pointercancel',e=>endPointer(e,true));
cv.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='copy'});
cv.addEventListener('drop',e=>{e.preventDefault();const id=e.dataTransfer.getData('application/x-museum-asset');if(asset(id))addAsset(asset(id),fromEvent(e));else if(e.dataTransfer.files.length)uploadFiles(e.dataTransfer.files,false,fromEvent(e))});
$('viewport').addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey){e.preventDefault();setZoom(zoom+(e.deltaY<0?.15:-.15))}},{passive:false});
function editObj(fn){const o=current();if(o&&!o.locked)mutate(()=>fn(o))}
function duplicate(){const o=current();if(!o)return;mutate(()=>{const d=M.copyObject(o);room().layers.push(d);selected=d.id})}
function remove(){const o=current();if(o&&!o.locked)mutate(()=>{room().layers=room().layers.filter(x=>x.id!==o.id);selected=null})}
function field(id,key,lo,hi){$(id).onchange=()=>editObj(o=>{let n=Number($(id).value);if(!Number.isFinite(n))return;n=M.clamp(n,lo,hi);if(key==='opacity')n/=100;if(key==='rotation')n=M.angle(n);if(key==='w'&&$('lockAspect').checked)o.h=M.clamp(o.h*n/o.w,4,4500);if(key==='h'&&$('lockAspect').checked)o.w=M.clamp(o.w*n/o.h,4,4500);o[key]=n})}
field('x','x',-500,2000);field('y','y',-500,1500);field('width','w',4,4500);field('height','h',4,4500);field('rotation','rotation',-3600,3600);field('opacity','opacity',0,100);
$('name').onchange=()=>editObj(o=>o.name=$('name').value.trim().slice(0,150)||'未命名物件');
$('mirrorX').onclick=$('flipH').onclick=()=>editObj(o=>o.flipX=!o.flipX);$('mirrorY').onclick=$('flipV').onclick=()=>editObj(o=>o.flipY=!o.flipY);
$('rotateL').onclick=()=>editObj(o=>o.rotation=M.angle(o.rotation-90));$('rotateR').onclick=()=>editObj(o=>o.rotation=M.angle(o.rotation+90));
$('resetTransform').onclick=()=>editObj(o=>{const a=asset(o.asset);if(a){o.w=Math.max(4,a.rect[2]);o.h=Math.max(4,a.rect[3])}o.rotation=0;o.flipX=o.flipY=false;o.opacity=1});
$('duplicate').onclick=duplicate;$('delete').onclick=remove;
$('toggleLock').onclick=()=>{const o=current();if(o)mutate(()=>o.locked=!o.locked)};$('toggleVisible').onclick=()=>{const o=current();if(o)mutate(()=>o.hidden=!o.hidden)};
for(const [id,where] of [['toFront','front'],['layerUp','up'],['layerDown','down'],['toBack','back']])$(id).onclick=()=>editObj(o=>M.reorder(room().layers,o.id,where));
const cropCv=$('cropCanvas'),cropCtx=cropCv.getContext('2d');
function openCrop(){const o=current(),a=o&&asset(o.asset);if(!o||o.locked||!a)return;const [,,w,h]=a.rect,s=Math.min(560/w,400/h);cropCv.width=Math.max(1,Math.round(w*s));cropCv.height=Math.max(1,Math.round(h*s));cropDraft={obj:o.id,crop:o.crop.slice(),a};$('cropDialog').showModal();drawCrop()}
function drawCrop(){if(!cropDraft)return;const [x,y,w,h]=cropDraft.a.rect,[l,t,r,b]=cropDraft.crop,C=cropCv.width,D=cropCv.height;cropCtx.clearRect(0,0,C,D);cropCtx.drawImage(cropDraft.a.image,x,y,w,h,0,0,C,D);cropCtx.fillStyle='rgba(0,0,0,.63)';cropCtx.fillRect(0,0,C,t*D);cropCtx.fillRect(0,b*D,C,(1-b)*D);cropCtx.fillRect(0,t*D,l*C,(b-t)*D);cropCtx.fillRect(r*C,t*D,(1-r)*C,(b-t)*D);cropCtx.strokeStyle='#ffdb9f';cropCtx.lineWidth=2;cropCtx.strokeRect(l*C,t*D,(r-l)*C,(b-t)*D);cropCtx.fillStyle='#ffdb9f';for(const [X,Y] of [[l,t],[r,t],[r,b],[l,b]])cropCtx.fillRect(X*C-4,Y*D-4,8,8);['cropL','cropT','cropR','cropB'].forEach((id,i)=>$(id).value=Math.round(cropDraft.crop[i]*1000)/10)}
function cropPoint(e){const r=cropCv.getBoundingClientRect();return [M.clamp((e.clientX-r.left)/r.width,0,1),M.clamp((e.clientY-r.top)/r.height,0,1)]}
cropCv.addEventListener('pointerdown',e=>{if(!cropDraft)return;const p=cropPoint(e),[l,t,r,b]=cropDraft.crop,cs=[[l,t],[r,t],[r,b],[l,b]],rect=cropCv.getBoundingClientRect(),i=cs.findIndex(q=>Math.hypot((q[0]-p[0])*rect.width,(q[1]-p[1])*rect.height)<20);cropDrag={pointer:e.pointerId,start:p,orig:cropDraft.crop.slice(),corner:i,kind:i>=0?'corner':p[0]>=l&&p[0]<=r&&p[1]>=t&&p[1]<=b?'move':'new'};cropCv.setPointerCapture(e.pointerId)});
cropCv.addEventListener('pointermove',e=>{if(!cropDrag||cropDrag.pointer!==e.pointerId)return;const d=cropDrag,p=cropPoint(e),[l,t,r,b]=d.orig;let q=d.orig.slice();if(d.kind==='move'){const dx=M.clamp(p[0]-d.start[0],-l,1-r),dy=M.clamp(p[1]-d.start[1],-t,1-b);q=[l+dx,t+dy,r+dx,b+dy]}else if(d.kind==='new'){q=[Math.min(p[0],d.start[0]),Math.min(p[1],d.start[1]),Math.max(p[0],d.start[0]),Math.max(p[1],d.start[1])]}else{if(d.corner===0||d.corner===3)q[0]=Math.min(p[0],r-.01);else q[2]=Math.max(p[0],l+.01);if(d.corner===0||d.corner===1)q[1]=Math.min(p[1],b-.01);else q[3]=Math.max(p[1],t+.01)}if(q[2]-q[0]>=.01&&q[3]-q[1]>=.01){cropDraft.crop=q;drawCrop()}});
for(const evt of ['pointerup','pointercancel'])cropCv.addEventListener(evt,()=>cropDrag=null);
for(const [i,id] of ['cropL','cropT','cropR','cropB'].entries())$(id).onchange=()=>{if(!cropDraft)return;const q=cropDraft.crop.slice();q[i]=M.clamp(Number($(id).value)/100,0,1);if(Number.isFinite(q[i])&&q[2]-q[0]>=.01&&q[3]-q[1]>=.01)cropDraft.crop=q;drawCrop()};
$('toolCrop').onclick=$('cropProps').onclick=openCrop;$('closeCrop').onclick=$('cancelCrop').onclick=()=>$('cropDialog').close();$('resetCrop').onclick=()=>{cropDraft.crop=M.cropDefault();drawCrop()};$('applyCrop').onclick=()=>{const o=current();if(o&&o.id===cropDraft?.obj&&!o.locked)editObj(v=>v.crop=cropDraft.crop.slice());$('cropDialog').close()};
$('copyOther').onclick=()=>{if(!current())return;$('copyRoom').value=roomIds.find(id=>id!==roomId);$('copyDialog').showModal()};$('closeCopy').onclick=$('cancelCopy').onclick=()=>$('copyDialog').close();
$('applyCopy').onclick=async()=>{const o=current(),id=$('copyRoom').value;if(!o)return;const d=M.copyObject(o,0,0);try{const p=await loadPack(id);mutate(()=>{project.rooms[id]??=M.defaultRoom(p);project.rooms[id].layers.push(d)});$('copyDialog').close();say('已複製到 '+roomName(id))}catch(e){say(e.message,true)}};
function download(blob,name){const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('exportPng').onclick=()=>{if(!ready)return;const c=el('canvas');c.width=W;c.height=H;scene(c.getContext('2d'));c.toBlob(b=>{if(b){download(b,roomId+'-scene.png');say('已匯出完整場景 PNG')}},'image/png')};
$('exportProject').onclick=()=>{const err=M.validate(project,roomIds,known);if(err)return say(err,true);download(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}),'museum-object-layout.json');say('已匯出配置 JSON')};
$('importProject').onclick=()=>$('projectFile').click();
$('projectFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>35e6)throw Error('配置檔案過大');const p=JSON.parse(await f.text()),err=M.validate(p,roomIds,known);if(err)throw Error(err);await Promise.all(Object.values(p.uploads).map(a=>img(a.data)));const before=snapshot();project=p;history.push(before);redo.length=0;await chooseRoom(roomId);scheduleSave();say('已匯入配置')}catch(e){say('匯入失敗：'+e.message,true)}};
function fileData(f){return new Promise((resolve,reject)=>{const r=new FileReader;r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('無法讀取圖片'));r.readAsDataURL(f)})}
async function uploadFiles(files,background=false,p){
 const roomAtStart=roomId;
 for(const f of Array.from(files).slice(0,background?1:20)){
  try{if(!['image/png','image/webp','image/jpeg'].includes(f.type)||f.size>30e6)throw Error('請使用小於 30 MB 的 PNG、WebP 或 JPG');const im=await img(await fileData(f));const c=el('canvas'),scale=Math.min(1,1800/Math.max(im.naturalWidth,im.naturalHeight));c.width=Math.max(1,Math.round(im.naturalWidth*scale));c.height=Math.max(1,Math.round(im.naturalHeight*scale));c.getContext('2d').drawImage(im,0,0,c.width,c.height);const data=c.toDataURL('image/webp',.92),id='upload-'+M.uid(),a={name:f.name.replace(/\.[^.]+$/,'').slice(0,150),data,w:c.width,h:c.height};if(Object.values(project.uploads).reduce((n,a)=>n+a.data.length,0)+data.length>30e6)throw Error('自訂素材總量超過 30 MB，請先匯出並整理');if(roomId!==roomAtStart)return;
  const before=snapshot();project.uploads[id]=a;const v=await prepareUpload(id);if(background){room().background=id}else{const [,,w,h]=v.rect,sc=Math.min(1,550/Math.max(w,h)),[x,y]=p||[750,650],o={id:M.uid(),asset:id,name:a.name,x,y,w:Math.max(4,Math.round(w*sc)),h:Math.max(4,Math.round(h*sc)),rotation:0,flipX:false,flipY:false,opacity:1,crop:M.cropDefault(),locked:false,hidden:false};room().layers.push(o);selected=o.id}
  record(before);$('assetRoom').value='uploads';await renderLibrary();say(background?'已替換背景':'已匯入 '+a.name);
  }catch(e){say(e.message,true)}
 }
}
$('addImage').onclick=()=>$('imageFile').click();$('imageFile').onchange=e=>{uploadFiles(e.target.files);e.target.value=''};$('replaceBackground').onclick=()=>$('bgFile').click();$('bgFile').onchange=e=>{uploadFiles(e.target.files,true);e.target.value=''};$('restoreBackground').onclick=()=>mutate(()=>room().background=null);
$('resetRoom').onclick=()=>{if(ready&&confirm('確定還原此房間的所有物件與背景？可使用復原返回。'))mutate(()=>{project.rooms[roomId]=M.defaultRoom(packs.get(roomId));selected=null})};
$('undo').onclick=()=>goHistory(history,redo);$('redo').onclick=()=>goHistory(redo,history);
$('room').onchange=e=>chooseRoom(e.target.value);$('prevRoom').onclick=()=>chooseRoom(roomIds[Math.max(0,roomIds.indexOf(roomId)-1)]);$('nextRoom').onclick=()=>chooseRoom(roomIds[Math.min(roomIds.length-1,roomIds.indexOf(roomId)+1)]);$('assetRoom').onchange=renderLibrary;$('assetSearch').oninput=renderLibrary;
$('zoomIn').onclick=()=>setZoom(zoom+.25);$('zoomOut').onclick=()=>setZoom(zoom-.25);$('zoomFit').onclick=()=>setZoom(1);$('showGrid').onchange=$('showHandles').onchange=requestDraw;
$('showOriginal').onchange=async()=>{if(!$('showOriginal').checked){requestDraw();return}const id=roomId,seq=++originalSeq;try{const im=await img('../img/rooms/'+id+'.webp');if(roomId===id&&seq===originalSeq){original=im;requestDraw()}}catch(e){$('showOriginal').checked=false;say('無法載入原圖',true)}};
$('toolSelect').onclick=()=>{$('showOriginal').checked=false;requestDraw();};
window.addEventListener('keydown',e=>{if(e.target?.matches('input,select,textarea')||$('cropDialog').open||$('copyDialog').open)return;const k=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;if(mod&&k==='z'){e.preventDefault();goHistory(e.shiftKey?redo:history,e.shiftKey?history:redo);return}if(mod&&k==='y'){e.preventDefault();goHistory(redo,history);return}if(mod&&k==='d'){e.preventDefault();duplicate();return}if(mod&&k==='c'&&current()){e.preventDefault();clipboard=M.clone(current());say('已複製物件');return}if(mod&&k==='v'&&clipboard){e.preventDefault();const o=M.copyObject(clipboard),id=roomId;if(o.asset.startsWith('upload-')&&!project.uploads[o.asset])return say('剪貼簿素材已不存在',true);Promise.resolve(o.asset.startsWith('upload-')?prepareUpload(o.asset):loadPack(o.asset.split('-')[0])).then(()=>{if(roomId===id)mutate(()=>{room().layers.push(o);selected=o.id})}).catch(e=>say(e.message,true));return}
 if(k==='delete'||k==='backspace'){e.preventDefault();remove()}if(k==='escape'){selected=null;refresh()}if(k===' '){e.preventDefault();space=true;cv.dataset.pan='true'}const d={arrowleft:[-1,0],arrowright:[1,0],arrowup:[0,-1],arrowdown:[0,1]}[k];if(d&&current()){e.preventDefault();editObj(o=>{o.x+=d[0]*(e.shiftKey?10:1);o.y+=d[1]*(e.shiftKey?10:1)})}});
window.addEventListener('keyup',e=>{if(e.key===' '){space=false;cv.dataset.pan='false'}});window.addEventListener('blur',()=>{space=false;cv.dataset.pan='false'});if(typeof ResizeObserver!=='undefined')new ResizeObserver(fit).observe($('viewport'));else window.addEventListener('resize',fit);
(async()=>{initMenu();await setupDB();const draft=await readDraft();if(draft&&!M.validate(draft,roomIds,known)){project=draft;$('saveState').textContent='已載入草稿'}else $('saveState').textContent='原始配置';await chooseRoom('lobby')})();
})();
