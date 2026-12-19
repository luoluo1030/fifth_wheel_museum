/* Node DOM/Canvas stub smoke test for the generated game. No browser dependency.
   Run after build.py: node tools/museum2/tests/runtime.test.cjs */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../../../index.html'),'utf8');
let script=html.split('<script>').at(-1).split('</script>')[0];
const rooms=require('../rooms.json');
const edited=process.env.TEST_EDITOR_POINTS==='1';
if(edited){
  const data=JSON.parse(JSON.stringify(require('../scene_overrides.json')));
  const d=rooms.lobby.doors.N,h=rooms.lobby.hot.find(x=>x.id==='desk');
  data.lobby.points={doors:{N:{x:d.x+4,y:d.y}},hot:{desk:{ax:h.ax+4,ay:h.ay}}};
  script=script.replace(/^const SCENE_OVERRIDES=.*;$/m,'const SCENE_OVERRIDES='+JSON.stringify(data)+';');
}
let clock=1000,raf=null,draws=0;
const gradient={addColorStop(){}};
const canvas=new Proxy({drawImage(){draws++},createRadialGradient:()=>gradient,createLinearGradient:()=>gradient,getImageData:(_x,_y,w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{
  get:(o,k)=>k in o?o[k]:(()=>{}),set:(o,k,v)=>(o[k]=v,true)
});
class Element{
  constructor(){this.hidden=true;this.width=150;this.height=100;this.style={setProperty(){}};this.dataset={};this.children=[];this.classList={add(){},remove(){},toggle(){}};this.handlers={}}
  appendChild(e){this.children.push(e);return e}append(...e){this.children.push(...e)}remove(){}focus(){}click(){}
  addEventListener(k,f){this.handlers[k]=f}querySelector(){return new Element}getContext(){return canvas}
  getBoundingClientRect(){return {left:0,top:0,width:1440,height:900}}
  setPointerCapture(){}
}
class ImageStub{constructor(){this.width=1500;this.height=1000}set src(v){this._src=v;if(v?.includes('/spr/')){this.width=144;this.height=300}queueMicrotask(()=>this.onload?.())}get src(){return this._src}}
const els=new Map(),document={body:new Element,documentElement:new Element,createElement:()=>new Element,getElementById:k=>{if(!els.has(k))els.set(k,new Element);return els.get(k)}};
let tId=0;
const reduced=process.env.REDUCED_MOTION==='1';
const sandbox={document,Image:ImageStub,Path2D:class{moveTo(){}lineTo(){}closePath(){}},console,performance:{now:()=>clock},Date,Intl,URLSearchParams,location:{search:''},devicePixelRatio:1,matchMedia:q=>({matches:q.includes('reduced-motion')&&reduced}),ResizeObserver:class{observe(){}},localStorage:{getItem:()=>JSON.stringify({v:2,st:[],seen:[],talks:0,ach:['初來乍到'],pets:0,chest:0,secret:0}),setItem(){}},fetch:async()=>({ok:false,text:async()=>''}),setTimeout:()=>++tId,clearTimeout(){},setInterval:()=>++tId,clearInterval(){},addEventListener(){},requestAnimationFrame:f=>(raf=f),queueMicrotask};
sandbox.window=sandbox;sandbox.parent=sandbox;

async function main(){
  await new Function(...Object.keys(sandbox),script.replace('(async()=>{','return (async()=>{'))(...Object.values(sandbox));
  const fw=sandbox.__fw;assert.ok(fw);if(edited){assert.equal(fw.R.doors.N.x,rooms.lobby.doors.N.x+4);assert.equal(fw.R.hot.find(h=>h.id==='desk').ax,rooms.lobby.hot.find(h=>h.id==='desk').ax+4)}
  function frame(dt=16){clock+=dt;const f=raf;assert.ok(f);f(clock);assert.ok(fw.canStand(fw.P.x,fw.P.y),'runtime actor outside collision');}
  assert.deepEqual(Array.from(fw.doorCheck()),[],'runtime doorCheck');console.log('Boot and doorCheck passed');
  let doorTransitions=0,frames=0;
  // Execute every directed doorway through actual game walkTo -> stepActor ->
  // arrived -> useDoor -> stepTR -> room state, without bypassing the controller.
  for(const [id,r] of Object.entries(rooms))for(const [d,v] of Object.entries(r.doors)){
    await fw.enter(id,...r.center,'down');let target=fw.R.doors[d];assert.ok(fw.walkTo(target.x,target.y,()=>fw.useDoor(d)));
    for(let k=0;k<1800&&fw.RID===id;k++){frame(k%5===0?50:16);frames++}
    assert.equal(fw.RID,v.to,id+' -> '+v.to+' transition');await new Promise(resolve=>setImmediate(resolve));
    for(let k=0;k<300&&fw.TR;k++){frame(16);frames++}
    assert.equal(fw.TR,null,'transition completed');doorTransitions++;
  }
  // Continuous input and a very close target at both short and long frame intervals.
  await fw.enter('lobby',...rooms.lobby.center,'down');
  for(const v of [[1,0],[1,1],[-1,0],[0,1],[0,-1]]){fw.setJoy(v);for(let i=0;i<20;i++){frame(i%3?16:50);frames++}}
  fw.setJoy(null);
  const x=fw.P.x,y=fw.P.y;assert.ok(fw.walkTo(x,y));frame(50);
  assert.ok(Math.hypot(fw.P.x-x,fw.P.y-y)<1e-6,'zero distance waypoint');
  let badCallback=false;assert.equal(fw.walkTo(-100,-100,()=>badCallback=true),false);assert.equal(badCallback,false);
  assert.ok(draws>0);
  console.log(JSON.stringify({editedPositions:edited,reducedMotion:reduced,doorTransitions,frames,drawCalls:draws}));
  console.log('PASS: generated game boots, accepts joystick input, validates routes and completes all directed room transitions.');
}
main().catch(e=>{console.error(e);process.exitCode=1});
