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
  data.lobby=data.lobby||{};
  data.lobby.points={doors:{N:{x:d.x+4,y:d.y}},hot:{desk:{ax:h.ax+4,ay:h.ay}}};
  script=script.replace(/^const SCENE_OVERRIDES=.*;$/m,'const SCENE_OVERRIDES='+JSON.stringify(data)+';');
}
let clock=1000,raf=null,draws=0;
const gradient={addColorStop(){}};
const canvas=new Proxy({drawImage(im){assert.ok(im,'drawImage 拿到空的圖');draws++},createRadialGradient:()=>gradient,createLinearGradient:()=>gradient,getImageData:(_x,_y,w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{
  get:(o,k)=>k in o?o[k]:(()=>{}),set:(o,k,v)=>(o[k]=v,true)
});
class Element{
  constructor(){this.hidden=true;this.width=150;this.height=100;this.style={setProperty(){}};this.dataset={};this.children=[];this.classList={add(){},remove(){},toggle(){}};this.handlers={};this.attributes={}}
  get firstChild(){return this.children[0]||(this._first??=new Element)}
  setAttribute(k,v){this.attributes[k]=v}
  toDataURL(type){assert.equal(type,'image/png');return 'data:image/png;base64,stub'}
  appendChild(e){this.children.push(e);return e}append(...e){this.children.push(...e)}remove(){}focus(){}click(){}
  addEventListener(k,f){this.handlers[k]=f}querySelector(){return new Element}getContext(){return canvas}
  getBoundingClientRect(){return {left:0,top:0,width:1440,height:900}}
  setPointerCapture(){}
}
// TEST_SLOW=1：中庭的底圖先不給，第一次還會抓失敗，模擬很慢的網路
const slow=process.env.TEST_SLOW==='1',heldImg=[];let asked=0;
class ImageStub{constructor(){this.width=1500;this.height=1000}set src(v){this._src=v;if(slow&&v?.includes('/scene-atrium')){asked++;heldImg.push(this);return}if(v?.includes('/spr/')){this.width=144;this.height=300}queueMicrotask(()=>this.onload?.())}get src(){return this._src}}
const els=new Map(),document={body:new Element,documentElement:new Element,createElement:()=>new Element,getElementById:k=>{if(!els.has(k))els.set(k,new Element);return els.get(k)}};
let tId=0;const events={},timers=new Map(),savedStorage=new Map();
const reduced=process.env.REDUCED_MOTION==='1';
const sandbox={document,Image:ImageStub,Path2D:class{moveTo(){}lineTo(){}closePath(){}},console,performance:{now:()=>clock},Date,Intl,URLSearchParams,location:{search:''},devicePixelRatio:1,matchMedia:q=>({matches:q.includes('reduced-motion')&&reduced}),ResizeObserver:class{observe(){}},localStorage:{getItem:key=>savedStorage.get(key)??(key==='fw-museum-v2'?JSON.stringify({v:2,st:[],seen:[],talks:0,ach:['初來乍到'],pets:0,chest:0,secret:0}):null),setItem:(key,val)=>savedStorage.set(key,val)},fetch:async()=>({ok:false,text:async()=>''}),setTimeout:(fn)=>{timers.set(++tId,fn);return tId},clearTimeout:id=>timers.delete(id),setInterval:()=>++tId,clearInterval(){},addEventListener:(k,f)=>{events[k]=f},requestAnimationFrame:f=>(raf=f),queueMicrotask};
sandbox.window=sandbox;sandbox.parent=sandbox;

async function main(){
  await new Function(...Object.keys(sandbox),script.replace('(async()=>{','return (async()=>{'))(...Object.values(sandbox));
  const fw=sandbox.__fw;assert.ok(fw);if(edited){assert.equal(fw.R.doors.N.x,rooms.lobby.doors.N.x+4);assert.equal(fw.R.hot.find(h=>h.id==='desk').ax,rooms.lobby.hot.find(h=>h.id==='desk').ax+4)}
  function frame(dt=16){clock+=dt;const f=raf;assert.ok(f);f(clock);assert.ok(fw.canStand(fw.P.x,fw.P.y),'runtime actor outside collision');}
  assert.deepEqual(Array.from(fw.doorCheck()),[],'runtime doorCheck');console.log('Boot and doorCheck passed');
  if(slow){
    const tick=()=>new Promise(r=>setImmediate(r)),d=fw.R.doors.N;assert.equal(d.to,'atrium');
    // 推著搖桿走進門：換房間發生在畫面更新的中途
    fw.P.x=d.sx;fw.P.y=d.sy;
    for(let k=0;k<400&&fw.RID==='lobby';k++){const l=Math.hypot(d.x-fw.P.x,d.y-fw.P.y)||1;fw.setJoy([(d.x-fw.P.x)/l,(d.y-fw.P.y)/l]);frame(16)}
    assert.equal(fw.RID,'atrium','走進中庭');const had=fw.SV.st.includes('atrium');assert.equal(had,false,'圖還沒到不先蓋章');
    const n0=asked;for(let k=0;k<30;k++)frame(16);
    heldImg.splice(0).forEach(i=>i.onerror?.());await tick();await tick();heldImg.splice(0).forEach(i=>i.onerror?.());await tick();await tick();
    for(let k=0;k<300&&!heldImg.length;k++)frame(16);await tick();assert.ok(asked>n0,'抓失敗會再抓一次');
    for(let j=0;j<4;j++){heldImg.splice(0).forEach(i=>i.onload?.());await tick();await tick()}
    for(let k=0;k<300;k++)frame(16);
    assert.equal(fw.TR,null);assert.ok(fw.SV.st.includes('atrium'),'圖到了才蓋章');
    const x0=fw.P.x,y0=fw.P.y;const out=Object.values(fw.R.doors).find(o=>o.to!=='lobby');assert.ok(fw.walkTo(out.sx,out.sy,()=>{}));for(let k=0;k<200;k++)frame(16);assert.ok(Math.hypot(fw.P.x-x0,fw.P.y-y0)>20,'圖到了可以繼續走');
    console.log('Slow room image passed');return}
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

  // The 2F physical map-table hotspot opens the guide. It pauses player
  // motion and allows browsing rooms without adding stamps or teleporting.
  await fw.enter('hall2',...rooms.hall2.center,'down');
  const mapDesk=fw.R.hot.find(h=>h.id==='maptable');
  assert.ok(fw.walkTo(mapDesk.ax,mapDesk.ay,()=>fw.interact()));
  for(let i=0;i<1500&&!fw.guideOpen;i++){frame(16);frames++}
  assert.equal(fw.guideOpen,true,'map table opens guide');
  const stampCount=fw.SV.st.length,x0=fw.P.x,y0=fw.P.y;
  fw.setJoy([1,0]);frame(50);fw.setJoy(null);
  assert.equal(fw.P.x,x0);assert.equal(fw.P.y,y0);assert.equal(fw.walkTo(x0+10,y0),false);
  const mapEl=document.getElementById('guide-map'),detail=document.getElementById('guide-detail');
  assert.equal(document.getElementById('guide-f2').attributes['aria-pressed'],'true');
  // The stub's innerHTML setter does not recreate DOM children, so use the
  // latest button with the target id after each render.
  const select=id=>mapEl.children.findLast(e=>e.id==='guide-room-'+id).onclick();
  const start=()=>detail.children.findLast(e=>e.id==='guide-start');
  select('e1');assert.ok(start().disabled,'construction room cannot start a tour');
  document.getElementById('guide-f1').onclick();
  assert.equal(document.getElementById('guide-f1').attributes['aria-pressed'],'true');
  {const path=Array.from(fw.guidePath('hall2','music'));assert.deepEqual(path.slice(0,2),['hall2','lobby']);assert.equal(path.at(-1),'music')} // 中間經過哪幾間看全館配置
  select('music');assert.equal(fw.SV.st.length,stampCount);
  assert.equal(fw.RID,'hall2');
  document.getElementById('guide-f2').onclick();select('studio');
  assert.equal(start().disabled,false);start().onclick();
  assert.equal(fw.guideOpen,false);assert.equal(fw.guideDestination,'studio');
  assert.equal(document.getElementById('guide-route').hidden,false);
  for(const expected of Array.from(fw.guidePath('hall2','studio')).slice(1)){
    document.getElementById('guide-next').onclick();
    for(let i=0;i<1800&&fw.RID!==expected;i++){frame(16);frames++}
    assert.equal(fw.RID,expected,'guided door transition');await new Promise(resolve=>setImmediate(resolve));
    for(let i=0;i<300&&fw.TR;i++){frame(16);frames++}
    assert.equal(fw.TR,null);
  }
  assert.equal(fw.guideDestination,null,'arrival clears route');
  assert.equal(document.getElementById('guide-route').hidden,true);
  // Reopen the guide and close it with its button while keeping location.
  await fw.enter('hall2',mapDesk.ax,mapDesk.ay,'down');fw.interact();

  assert.ok(fw.guideOpen);document.getElementById('guide-f1').onclick();select('lobby');start().onclick();
  assert.equal(fw.guideDestination,'lobby');
  document.getElementById('guide-next').onclick();
  for(let i=0;i<1500&&document.getElementById('dlg').hidden;i++){frame(16);frames++}
  assert.equal(document.getElementById('dlg').hidden,false,'cross-floor guide reaches the existing elevator dialog');
  events.keydown({target:{},code:'Escape',preventDefault(){}});
  document.getElementById('guide-cancel').onclick();assert.equal(fw.guideDestination,null);
  await fw.enter('hall2',mapDesk.ax,mapDesk.ay,'down');fw.interact();
  assert.ok(fw.guideOpen);events.keydown({target:{},code:'Escape',preventDefault(){}});
  assert.equal(fw.guideOpen,false);assert.equal(fw.RID,'hall2');
  for(const [from,r] of Object.entries(rooms))for(const [to,dest] of Object.entries(rooms)){
    if(dest.reserved||r.secret)continue;// 密室沒有門，只能從藏書閣書櫃傳送
    const path=fw.guidePath(from,to);assert.ok(path,from+' -> '+to);
    assert.equal(path[0],from);assert.equal(path.at(-1),to);
    for(let i=1;i<path.length;i++){const a=path[i-1],b=path[i];assert.ok(Object.values(rooms[a].doors).some(d=>d.to===b)||(['lobby','hall2'].includes(a)&&['lobby','hall2'].includes(b)),'guide uses real doors or elevator')}
  }
  console.log('PASS: map-table guide, floor switching, preview, construction status, navigation and arrival');
  // Random portal (merged separately) remains available when the guide is closed.
  // While the modal is open, both the keyboard and dice must leave it in place.
  await fw.enter('hall2',mapDesk.ax,mapDesk.ay,'down');fw.interact();
  assert.ok(fw.guideOpen);
  events.keydown({target:{},code:'KeyR',preventDefault(){}});
  const dice=document.getElementById('dice');
  dice.handlers.click({currentTarget:{blur(){}}});
  assert.equal(fw.fading,false);assert.equal(fw.guideOpen,true);assert.equal(fw.RID,'hall2');
  select('studio');start().onclick();
  assert.equal(fw.guideDestination,'studio');
  events.keydown({target:{},code:'KeyR',preventDefault(){}});
  assert.equal(fw.fading,true,'random portal begins after closing guide');
  async function runLatestTimer(){const fn=timers.get(tId);assert.ok(fn,'portal timer exists');timers.delete(tId);fn();for(let i=0;i<24;i++)await Promise.resolve()}
  await runLatestTimer();await runLatestTimer();
  assert.notEqual(fw.RID,'hall2','portal visits another room');
  assert.equal(Boolean(rooms[fw.RID].reserved),false);
  assert.ok(fw.canStand(fw.P.x,fw.P.y));
  assert.equal(fw.guideDestination,fw.RID==='studio'?null:'studio','guide updates from portal destination');
  await runLatestTimer();assert.equal(fw.fading,false);
  document.getElementById('guide-cancel').onclick();
  assert.equal(fw.guideDestination,null);
  console.log('PASS: map-table guide and random portal coexist');



  // 門票的頭像、配色可以在編輯器改，這裡照 print.json 的設定測
  const PR=require('../print_core.js'),tkDoc=PR.ticket(JSON.parse(fs.readFileSync(path.join(__dirname,'../print.json'),'utf8')).ticket),avs=tkDoc.avatars.filter(a=>!a.hide),avLast=avs.at(-1),cols=[tkDoc.colors.at(-2)||tkDoc.colors[0],tkDoc.colors.at(-1)];
  // Lobby service desk: ticket creation is a separate service from the
  // passport and does not affect the player's position or stamps.
  const desk=rooms.lobby.hot.find(h=>h.id==='desk');
  await fw.enter('lobby',desk.ax,desk.ay,'down');
  const lobbyDesk=fw.R.hot.find(h=>h.id==='desk');
  await fw.enter('lobby',lobbyDesk.ax,lobbyDesk.ay,'down');
  const ticketStamps=fw.SV.st.length,dlg=document.getElementById('dlg'),choices=document.getElementById('dch');
  function deskChoice(label){
    fw.interact();assert.equal(dlg.hidden,false,'service desk shows options');
    dlg.handlers.click();
    const b=choices.children.findLast(e=>e.textContent===label);
    assert.ok(b,'service desk option '+label);b.onclick({stopPropagation(){}});
  }
  deskChoice('製作數位門票');
  assert.equal(fw.ticketOpen,true);assert.equal(fw.RID,'lobby');
  const ticketX=fw.P.x,ticketY=fw.P.y;
  fw.setJoy([1,0]);frame(50);fw.setJoy(null);
  assert.equal(fw.P.x,ticketX);assert.equal(fw.P.y,ticketY);assert.equal(fw.walkTo(ticketX+10,ticketY),false);
  const who=document.getElementById('ticket-name');
  events.keydown({target:who,code:'KeyR',preventDefault(){throw Error('ticket input should accept typing')}});
  assert.equal(fw.fading,false);
  assert.equal(fw.ticketDraft.name,'');assert.equal(fw.ticketDraft.avatar,avs[0].id);
  assert.ok(/^FW-\d{8}-[0-9A-F]{6}$/.test(fw.ticketDraft.serial));
  who.value='珞珞的博物館旅行';who.handlers.input();
  const avatar=document.getElementById('ticket-avatars').children.find(e=>e.attributes['aria-label']==='頭像：'+avLast.name);avatar.onclick();
  const luoluoTheme=document.getElementById('ticket-colors').children.find(e=>e.attributes['aria-label']==='配色：'+cols[0].name);luoluoTheme.onclick();
  assert.equal(fw.ticketDraft.color,cols[0].id);assert.equal(luoluoTheme.children[0].style.background,cols[0].dark);
  const theme=document.getElementById('ticket-colors').children.find(e=>e.attributes['aria-label']==='配色：'+cols[1].name);theme.onclick();
  assert.equal(theme.children[0].style.background,cols[1].dark);
  for(let i=0;i<16;i++)await Promise.resolve();
  assert.equal(fw.ticketDraft.name,'珞珞的博物館旅行');assert.equal(fw.ticketDraft.avatar,avLast.id);assert.equal(fw.ticketDraft.color,cols[1].id);
  assert.equal(avatar.attributes['aria-pressed'],'true');assert.equal(theme.attributes['aria-pressed'],'true');
  assert.equal(document.getElementById('ticket-download').disabled,false);
  const serial=fw.ticketDraft.serial;
  document.getElementById('ticket-download').onclick();
  const link=document.body.children.findLast(e=>e.download?.endsWith('.png'));
  assert.ok(link,'PNG download link created');assert.equal(link.download,'FIFTH-WHEEL-'+serial+'.png');
  const saved=JSON.parse(savedStorage.get('fw-museum-ticket-v1'));
  assert.equal(saved.serial,serial);assert.equal(saved.name,fw.ticketDraft.name);assert.equal(saved.avatar,avLast.id);
  document.getElementById('ticket-new').onclick();assert.notEqual(fw.ticketDraft.serial,serial);
  assert.equal(fw.ticketDraft.color,cols[1].id);assert.equal(fw.ticketDraft.name,'珞珞的博物館旅行');
  events.keydown({target:who,code:'Escape',preventDefault(){}});
  assert.equal(fw.ticketOpen,false);assert.equal(fw.SV.st.length,ticketStamps);
  deskChoice('查看參觀護照');assert.equal(dlg.hidden,false,'passport remains available');
  events.keydown({target:{},code:'Escape',preventDefault(){}});
  assert.equal(dlg.hidden,true);assert.equal(fw.SV.st.length,ticketStamps);
  console.log('PASS: ticket desk menu, modal, avatar and color, nickname, unique number, PNG download, local save and passport');

  // 個人動作：數字鍵、走路中斷、NPC 待機動作；搖桿 360° 移動、八方向面向
  await fw.enter('lobby',...rooms.lobby.center,'down');
  events.keydown({target:{},code:'Digit2',preventDefault(){}});assert.equal(fw.P.act?.i,1,'number key plays an action');frame(16);
  fw.setJoy([1,0]);frame(16);assert.equal(fw.P.act,null,'walking cancels the action');fw.setJoy(null);
  const faces=new Set();for(let k=0;k<72;k++){const a=k*5*Math.PI/180;fw.setJoy([Math.cos(a),Math.sin(a)]);frame(16);frames++;faces.add(fw.P.dir)}fw.setJoy(null);
  assert.equal(faces.size,8,'joystick reaches eight facings');
  const x1=fw.P.x,y1=fw.P.y;fw.setJoy([Math.cos(.3),Math.sin(.3)]);frame(16);fw.setJoy(null);
  assert.ok(Math.abs(Math.atan2(fw.P.y-y1,fw.P.x-x1)-.3)<.02,'movement stays 360 degrees');
  await fw.enter('lobby',...rooms.lobby.center,'down');let acted=0;for(let i=0;i<900;i++){frame(50);frames++;if(fw.NPC.some(a=>a.act))acted++}
  assert.ok(acted>0,'NPC plays idle actions');console.log('PASS: actions and eight-direction facing');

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
