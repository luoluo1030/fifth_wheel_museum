/* Dependency-free model + generated editor UI controller smoke test.
   Run: node tools/museum2/tests/editor.test.cjs */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const R=require('../rooms.json'),B=require('../scene_overrides.json'),M=require('../editor_model.js'),N=require('../navigation.js'),D=require('../depth.js');
assert.deepEqual(M.validate(B,R),[]);
const original=M.copy(B),test=M.copy(B),x=test.lobby;
const marker=M.markers(R.lobby).find(m=>m.category==='doors'&&m.id==='N'&&m.kind==='x');
M.setPoint(x,'doors','N','x',[marker.p[0]+4,marker.p[1]]);
const rr=M.roomFor(R.lobby,x);assert.equal(rr.doors.N.x,marker.p[0]+4);assert.equal(R.lobby.doors.N.x,marker.p[0]);assert.deepEqual(M.validate(test,R),[]);
const n=new N.Room(rr.mask,x.collision);assert.ok(n.path(...n.safePoint(...rr.center),...n.safePoint(rr.doors.N.x,rr.doors.N.y)));
assert.ok(D.room(rr,x).length);assert.ok(M.validate({lobby:{points:{doors:{bad:{x:2,y:3}}}}},R).length);
assert.ok(M.validate({lobby:{collision:{solid:[[[0,0],[10,10],[20,20]]]}}},R).length);
assert.deepEqual(B,original,'model never mutates source');

const file=path.join(__dirname,'../../../editor/index.html');
const script=fs.readFileSync(file,'utf8').split('<script>').at(-1).split('</script>')[0];
let saved=null,raf=null,blob=null,clicks=0;
const cctx=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{get:(o,k)=>k in o?o[k]:(()=>{}),set:(o,k,v)=>(o[k]=v,true)});
class E{
  constructor(){this.children=[];this.dataset={};this.style={};this.hidden=false;this.checked=false;this.value='';this.textContent='';this.handlers={};this.classList={toggle(){}}}
  append(...n){this.children.push(...n)}remove(){}replaceChildren(...n){this.children=n}
  addEventListener(k,f){this.handlers[k]=f}setAttribute(k,v){this[k]=v}setPointerCapture(){}getContext(){return cctx}
  click(){clicks++;this.onclick?.()}getBoundingClientRect(){return {left:0,top:0,width:1500,height:1000}}matches(){return false}
}
const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,new E);return elements.get(id)};
const tools=['select','solid','walk','occ','front','depth','test','place'].map(t=>{let e=new E;e.dataset.tool=t;return e});
get('filter').value='all';for(const id of ['showMask','showShapes','showOcc','showMarkers','showActor'])get(id).checked=true;
const modes=['collision','depth','positions','preview'].map(t=>{let e=new E;e.dataset.mode=t;return e});
const groups=modes.map(t=>{let e=new E;e.dataset.modeTools=t.dataset.mode;return e});
const doc={body:new E,getElementById:get,createElement:()=>new E,createTextNode:t=>t,querySelectorAll:q=>q==='[data-mode]'?modes:q==='[data-mode-tools]'?groups:tools};
class Im{constructor(){this.complete=true;this.naturalWidth=144;this.naturalHeight=300}set src(s){queueMicrotask(()=>this.onload?.())}}
const wh={addEventListener(){}};
const sandbox={document:doc,window:wh,Image:Im,requestAnimationFrame:f=>{raf=f},localStorage:{getItem:()=>null,setItem:(_k,v)=>{saved=JSON.parse(v)}},console,confirm:()=>true,Blob,URL:{createObjectURL:b=>{blob=b;return 'blob:test'},revokeObjectURL(){}},setTimeout:()=>1,clearTimeout:()=>{}};
new Function(...Object.keys(sandbox),script)(...Object.values(sandbox));
const cv=get('cv'),ev=(x,y)=>({button:0,clientX:x,clientY:y,pointerId:1}),click=(x,y)=>cv.handlers.pointerdown(ev(x,y)),mode=t=>tools.find(e=>e.dataset.tool===t).onclick();
function switchMode(t){modes.find(e=>e.dataset.mode===t).onclick()}
function shape(t,pts){mode(t);get('polyStyle').onclick();for(const p of pts)click(...p);get('finish').onclick()}
function frames(n){for(let i=0;i<n;i++)raf((i+1)*16)}
assert.equal(get('roomName').textContent,'1F 博物館大廳');
const initial=M.copy(saved);
assert.equal(get('filter').value,'shape');assert.equal(get('showOcc').checked,false);
// New default drag-to-draw rectangle, and cancel without writing.
mode('solid');cv.handlers.pointerdown(ev(700,800));cv.handlers.pointermove(ev(730,825));cv.handlers.pointerup(ev(730,825));
assert.deepEqual(saved.lobby.collision.solid.at(-1),[[700,800],[730,800],[730,825],[700,825]]);
get('undo').onclick();assert.deepEqual(saved,initial);
mode('solid');cv.handlers.pointerdown(ev(700,800));cv.handlers.pointermove(ev(730,825));cv.handlers.pointercancel(ev(730,825));assert.deepEqual(saved,initial);
shape('solid',[[680,730],[710,730],[710,750],[680,750]]);assert.deepEqual(saved.lobby.collision.solid.at(-1),[[680,730],[710,730],[710,750],[680,750]]);
// Selected new polygon: drag one vertex and then undo/redo.
click(680,730);cv.handlers.pointermove(ev(675,725));cv.handlers.pointerup(ev(675,725));assert.deepEqual(saved.lobby.collision.solid.at(-1)[0],[675,725]);
get('undo').onclick();assert.deepEqual(saved.lobby.collision.solid.at(-1)[0],[680,730]);get('redo').onclick();assert.deepEqual(saved.lobby.collision.solid.at(-1)[0],[675,725]);
// Direct drag of a selected polygon as a rigid object.
click(695,740);cv.handlers.pointerdown(ev(695,740));cv.handlers.pointermove(ev(700,745));cv.handlers.pointerup(ev(700,745));
assert.deepEqual(saved.lobby.collision.solid.at(-1)[0],[680,730]);
shape('walk',[[720,770],[750,770],[750,790],[720,790]]);assert.ok(saved.lobby.collision.walk.length);
switchMode('depth');assert.equal(get('showMask').checked,false);assert.equal(get('showOcc').checked,true);shape('occ',[[600,400],[640,400],[640,500],[600,500]]);const count=saved.lobby.add.length;mode('depth');click(600,480);click(640,495);get('finish').onclick();assert.deepEqual(saved.lobby.add.at(-1).depth,[[600,480],[640,495]]);
shape('front',[[330,750],[360,760],[350,780],[320,770]]);assert.equal(saved.lobby.add.length,count+1);assert.equal(saved.lobby.add.at(-1).front,true);
switchMode('positions');assert.equal(get('showMarkers').checked,true);mode('select');const door=R.lobby.doors.N;click(door.x,door.y);cv.handlers.pointermove(ev(door.x+4,door.y));cv.handlers.pointerup(ev(door.x+4,door.y));
assert.equal(saved.lobby.points.doors.N.x,door.x+4);assert.deepEqual(M.validate(saved,R),[]);
get('export').onclick();assert.ok(blob instanceof Blob);
const snapshot=M.copy(saved);assert.equal(get('mobileRoom').children.length,17);for(const id of Object.keys(R))get('mobileRoom').onchange({target:{value:id}});get('mobileRoom').onchange({target:{value:'curio'}});assert.ok(get('roomName').textContent.includes('珍品館'));
switchMode('preview');assert.equal(get('objectPanel').hidden,true);mode('place');click(800,800);frames(2);mode('test');click(600,600);frames(100);assert.ok(get('actorState').textContent.includes('可站立'));
get('mobileRoom').onchange({target:{value:'lobby'}});get('resetRoom').onclick();assert.deepEqual(saved.lobby,initial.lobby);
(async()=>{const exported=JSON.parse(await blob.text());assert.deepEqual(exported,snapshot);
 await get('file').onchange({target:{files:[{text:async()=>JSON.stringify(exported)}]}});assert.deepEqual(saved,exported);
 const old=M.copy(saved);await get('file').onchange({target:{files:[{text:async()=>'{bad json'}]}});assert.deepEqual(saved,old);
 console.log('PASS: editor boot, four modes, rectangle drawing/cancel, collision and walk polygons, vertex drag, undo/redo, occlusion/depth/foreground, door point edit, 17-room selector, actor preview, JSON export/import and reset.');
})().catch(e=>{console.error(e);process.exitCode=1});
