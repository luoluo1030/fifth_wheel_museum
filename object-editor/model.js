/* Scene object configuration model; all positions are in the 1500×1000 art space. */
(function(root){
'use strict';
const W=1500,H=1000,V=1,clone=o=>JSON.parse(JSON.stringify(o)),clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const cropDefault=()=>[0,0,1,1];
const angle=r=>(r%360+360)%360;
const uid=()=>globalThis.crypto?.randomUUID?.()||'obj-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
function fromAsset(room,a){const [,,w,h]=a.rect;return {id:a.id,asset:a.id,name:a.name,x:a.x+w/2,y:a.y+h/2,w,h,rotation:0,flipX:false,flipY:false,opacity:1,crop:cropDefault(),locked:false,hidden:false};}
function defaultRoom(pack){return {background:null,layers:pack.objects.map(a=>fromAsset(pack.id,a))};}
function copyObject(o,dx=25,dy=25){return {...clone(o),id:uid(),name:o.name+' 副本',x:o.x+dx,y:o.y+dy,locked:false};}
function local(o,p){const a=o.rotation*Math.PI/180,dx=p[0]-o.x,dy=p[1]-o.y;return [(dx*Math.cos(a)+dy*Math.sin(a))*(o.flipX?-1:1),(-dx*Math.sin(a)+dy*Math.cos(a))*(o.flipY?-1:1)];}
function world(o,p){const a=o.rotation*Math.PI/180,x=p[0]*(o.flipX?-1:1),y=p[1]*(o.flipY?-1:1);return [o.x+x*Math.cos(a)-y*Math.sin(a),o.y+x*Math.sin(a)+y*Math.cos(a)];}
function cropBox(o){const [l,t,r,b]=o.crop;return [(l-.5)*o.w,(t-.5)*o.h,(r-.5)*o.w,(b-.5)*o.h];}
function corners(o){const [l,t,r,b]=cropBox(o);return [[l,t],[r,t],[r,b],[l,b]].map(p=>world(o,p));}
function contains(o,p){const [x,y]=local(o,p),[l,t,r,b]=cropBox(o);return x>=l&&x<=r&&y>=t&&y<=b;}
function scaleCorner(o,corner,p,lock){const q=local(o,p),[l,t,r,b]=cropBox(o),[x,y]=[[l,t],[r,t],[r,b],[l,b]][corner];let sx=Math.abs(x)>1?clamp(q[0]/x,.05,20):1,sy=Math.abs(y)>1?clamp(q[1]/y,.05,20):1;if(lock){const s=clamp((q[0]*x+q[1]*y)/(x*x+y*y||1),.05,20);sx=sy=s;}return [Math.round(clamp(o.w*sx,4,4500)*10)/10,Math.round(clamp(o.h*sy,4,4500)*10)/10];}
function reorder(arr,id,where){const i=arr.findIndex(o=>o.id===id);if(i<0)return;const to=where==='front'?arr.length-1:where==='back'?0:clamp(i+(where==='up'?1:-1),0,arr.length-1);const [item]=arr.splice(i,1);arr.splice(to,0,item);}
function newProject(){return {version:V,rooms:{},uploads:{}};}
function number(n,a,b){return Number.isFinite(n)&&n>=a&&n<=b;}
function validate(project,rooms,assets){
 if(!project||project.version!==V||!project.rooms||!project.uploads||typeof project.rooms!=='object'||Array.isArray(project.rooms)||typeof project.uploads!=='object'||Array.isArray(project.uploads))return '不是支援的物件配置 JSON';
 if(Object.keys(project.uploads).length>200)return '上傳素材過多';
 let bytes=0;
 for(const [id,a] of Object.entries(project.uploads)){
  if(!/^upload-[a-zA-Z0-9-]+$/.test(id)||!a||typeof a.name!=='string'||a.name.length>200||typeof a.data!=='string'||!/^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(a.data)||!number(a.w,1,3000)||!number(a.h,1,3000))return '自訂素材格式錯誤';
  bytes+=a.data.length;if(bytes>30e6)return '自訂素材超過 30 MB';
 }
 for(const [id,r] of Object.entries(project.rooms)){
  if(!rooms.includes(id)||!r||!Array.isArray(r.layers)||r.layers.length>800||r.background&&(!project.uploads[r.background]))return '房間配置不合法：'+id;
  const ids=new Set;
  for(const o of r.layers){
   if(!o||typeof o.id!=='string'||ids.has(o.id)||typeof o.name!=='string'||o.name.length>200||!assets.has(o.asset)&&!project.uploads[o.asset]||!number(o.x,-6000,6000)||!number(o.y,-6000,6000)||!number(o.w,4,4500)||!number(o.h,4,4500)||!number(o.rotation,-3600,3600)||!number(o.opacity,0,1)||!Array.isArray(o.crop)||o.crop.length!==4||!o.crop.every(n=>number(n,0,1))||o.crop[2]-o.crop[0]<.005||o.crop[3]-o.crop[1]<.005||['flipX','flipY','locked','hidden'].some(k=>typeof o[k]!=='boolean'))return '物件設定不合法：'+id;
   ids.add(o.id);
  }
 }
 return null;
}
const api={W,H,V,clone,clamp,angle,uid,fromAsset,defaultRoom,copyObject,local,world,cropBox,corners,contains,scaleCorner,reorder,newProject,validate,cropDefault};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.MuseumObjects=api;
})(typeof window!=='undefined'?window:globalThis);
