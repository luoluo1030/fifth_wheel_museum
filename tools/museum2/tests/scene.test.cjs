/* 場景核心測試：scene.json 烤出來的房間要和 rooms.json 一致；家具移動時碰撞、互動點、特效要跟著走。 */
const fs=require('fs'),assert=require('assert'),path=require('path');
const root=path.join(__dirname,'..');
const C=require(root+'/scene_core.js'),Nav=require(root+'/navigation.js'),Depth=require(root+'/depth.js'),N=require(root+'/scene_node.cjs');
const base=JSON.parse(fs.readFileSync(root+'/rooms_base.json')),scene=JSON.parse(fs.readFileSync(root+'/scene.json')),rooms=JSON.parse(fs.readFileSync(root+'/rooms.json'));
(async()=>{
  const {assetOf}=await N.loadAssets(scene);
  let built=0;
  for(const [id,r] of Object.entries(scene.rooms)){
    if(r.legacy)continue;built++;
    for(const o of r.layers)assert(assetOf(o.asset),id+' 素材 '+o.asset);
    const b=C.bakeRoom(id,base[id],r,assetOf);
    assert.strictEqual(b.mask,rooms[id].mask,id+' 遮罩和 rooms.json 不同（scene.json 改了要重建）');
    assert.strictEqual(JSON.stringify(b.hot),JSON.stringify(rooms[id].hot),id+' 互動點');
    const nav=new Nav.Room(b.mask,{});assert(nav.safePoint(...b.center),id+' 中心');
    for(const o of Depth.room(b))assert(Number.isFinite(Depth.depthAt(o,o.b[0])),id+' 遮擋');
    assert.strictEqual(b.occOwner.length,b.occ.length-(r.add||[]).length,id+' 遮擋對應家具');
    assert.strictEqual(JSON.stringify(b).includes('occOwner'),false,id+' 編輯器欄位不可寫進 JSON');
  }
  assert(built>=10,'至少要有 10 間房由 scene.json 產生');

  // 家具移動：自動碰撞跟著走、綁定的互動點跟著走
  const id=Object.keys(scene.rooms).find(k=>!scene.rooms[k].legacy&&Object.keys(scene.rooms[k].binds?.hot||{}).length);
  const r=C.clone(scene.rooms[id]),[hid,bd]=Object.entries(r.binds.hot)[0],o=r.layers.find(x=>x.id===bd.obj);
  const b0=C.bakeRoom(id,base[id],r,assetOf),h0=b0.hot.find(h=>h.id===hid);
  const cells0=C.blockCells(o,assetOf(o.asset));o.x+=40;o.y+=20;
  const b1=C.bakeRoom(id,base[id],r,assetOf),h1=b1.hot.find(h=>h.id===hid),cells1=C.blockCells(o,assetOf(o.asset));
  assert(Math.abs(h1.x-h0.x-40)<=1&&Math.abs(h1.y-h0.y-20)<=1,'綁定互動點要跟著家具移動');
  if(cells0.length){assert.strictEqual(cells1.length,cells0.length,'平移後碰撞格數不變');assert.notDeepStrictEqual(cells1,cells0,'碰撞要跟著移動')}
  // 自訂碰撞：形狀用家具座標，跟著縮放
  o.col='custom';o.colPoly=[[[-.2,.3],[.2,.3],[.2,.45],[-.2,.45]]];const c1=C.blockCells(o,assetOf(o.asset)).length;o.w*=2;o.h*=2;const c2=C.blockCells(o,assetOf(o.asset)).length;
  assert(c2>c1*3,'自訂碰撞要跟著縮放');o.col='none';assert.strictEqual(C.blockCells(o,assetOf(o.asset)).length,0,'不擋路');

  // 3D 傾斜：座標來回一致、四角和畫出來的範圍相符、碰撞和遮擋跟著變；沒傾斜的家具完全不受影響
  {const t=C.clone(scene.rooms[id]).layers.find(x=>x.id===bd.obj),as=assetOf(t.asset),box=C.bounds(t);
    for(const [tx,ty,rot,flip] of [[0,45,0,false],[45,0,0,false],[-30,-60,20,true],[75,75,0,false],[-75,75,200,true]]){const q={...t,tiltX:tx,tiltY:ty,rotation:rot,flipX:flip};
      for(const n of [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5],[.1,-.3]]){const m=C.toNorm(q,C.fromNorm(q,n));assert(Math.hypot(m[0]-n[0],m[1]-n[1])<1e-6,`傾斜座標來回 ${tx},${ty}`)}}
    const y45={...t,tiltY:45},c=C.corners(y45),L=Math.hypot(c[0][0]-c[3][0],c[0][1]-c[3][1]),Rr=Math.hypot(c[1][0]-c[2][0],c[1][1]-c[2][1]);
    assert(L>Rr*1.2,'往右傾斜：右邊要比左邊小');assert(C.bounds(y45)[2]-C.bounds(y45)[0]<(box[2]-box[0])*.85,'往右傾斜會變窄');
    const cv=N.createCanvas(C.W,C.H),g=cv.getContext('2d');C.drawObject(g,y45,as);const d=g.getImageData(0,0,C.W,C.H).data,tb=C.trimBox(d,C.W,C.H,40),bb=C.bounds(y45);
    assert(tb&&tb[0]>=bb[0]-2&&tb[1]>=bb[1]-2&&tb[0]+tb[2]<=bb[2]+2&&tb[1]+tb[3]<=bb[3]+2,'畫出來的範圍要在四角裡面');
    const ra=C.rasterAlpha(y45,as);let bad=0,n=0;for(let j=0;j<ra.h;j++)for(let i=0;i<ra.w;i++){n++;const X=(ra.x0+i)*C.S+1,Y=(ra.y0+j)*C.S+1;if((ra.a[j*ra.w+i]>128)!==(d[(Y*C.W+X)*4+3]>128))bad++}assert(bad<n*.06,'碰撞用的輪廓要和畫面一致 '+bad+'/'+n);
    assert.notStrictEqual(JSON.stringify(C.occluders({...y45,occ:'auto'},as)),JSON.stringify(C.occluders({...t,occ:'auto'},as)),'遮擋跟著傾斜');
    assert.strictEqual(JSON.stringify(C.refOf(t)),JSON.stringify(C.refOf({...t,tiltX:0,tiltY:0})),'沒傾斜時存檔格式不變');
    const rt=C.clone(scene.rooms[id]);Object.assign(rt.layers.find(x=>x.id===bd.obj),{tiltY:45});const ht=C.bakeRoom(id,base[id],rt,assetOf).hot.find(h=>h.id===hid),h00=C.bakeRoom(id,base[id],scene.rooms[id],assetOf).hot.find(h=>h.id===hid);
    assert.deepStrictEqual([ht.ax,ht.ay],[h00.ax,h00.ay],'站位在地上，不跟著傾斜');}

  // 屋頂尖角：範本底圖四個時段都有；換成自己底圖的時段沒有（換白天時其他時段是調色的，也沒有）
  {const per=(...p)=>C.bakeRoom(id,base[id],{...scene.rooms[id],background:{periods:p}},assetOf).roof,{roof,...old}=base[id];
    assert.deepStrictEqual(per(),[1,1,1,1]);assert.deepStrictEqual(per(null,null,'u',null),[1,1,0,1]);assert.strictEqual(per('u'),undefined);
    assert.strictEqual(C.bakeRoom(id,old,scene.rooms[id],assetOf).roof,undefined,'舊底圖（base_v1）沒有尖角');
    const im=await N.loadImageFile('img/rooms/roof.webp');assert.deepStrictEqual([im.width,im.height],[C.ROOF.w,C.ROOF.h*4],'尖角圖大小');}

  // 特效：綁定家具刪除後特效一起拿掉；手動平移
  const fid=Object.keys(scene.rooms).find(k=>!scene.rooms[k].legacy&&Object.keys(scene.rooms[k].binds?.fx||{}).length);
  if(fid){const r2=C.clone(scene.rooms[fid]),[fi,fb]=Object.entries(r2.binds.fx)[0];const n=C.bakeRoom(fid,base[fid],r2,assetOf).fx.length;
    r2.points={...r2.points,fx:{[fi]:{dx:30,dy:-10}}};const moved=C.bakeRoom(fid,base[fid],r2,assetOf);const j=moved.fxIndex.indexOf(+fi);
    const c0=C.fxCenter(C.bakeRoom(fid,base[fid],scene.rooms[fid],assetOf).fx[j]),c1=C.fxCenter(moved.fx[j]);assert(Math.abs(c1[0]-c0[0]-30)<1.5&&Math.abs(c1[1]-c0[1]+10)<1.5,'特效平移');
    r2.layers=r2.layers.filter(x=>x.id!==fb.obj);assert.strictEqual(C.bakeRoom(fid,base[fid],r2,assetOf).fx.length,n-Object.values(r2.binds.fx).filter(x=>x.obj===fb.obj).length,'刪掉家具時特效一起拿掉')}

  // 描邊只算這一件家具自己的圖：中間挖空的地方（草地圍著水池）和框太大多出來的地方，都是別的圖層或地板，不能擋人
  {const px=(w,h,f)=>{const d=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++)d[(y*w+x)*4+3]=f(x,y)?255:0;return {rect:[0,0,w,h],pixels:d,pixelWidth:w}},
      box=(x,y,a,b,c,d)=>x>=a&&x<c&&y>=b&&y<d,ring=px(200,200,(x,y)=>!box(x,y,50,50,150,150)),two=px(200,200,(x,y)=>box(x,y,10,40,70,160)||box(x,y,130,40,190,160)),
      ob={id:'t',name:'t',x:500,y:500,w:200,h:200,rotation:0,crop:[0,0,1,1],opacity:1},IN=(q,x,y)=>C.inPoly(q.p,x,y),full=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
    const a=C.occluders(ob,ring);assert.strictEqual(a.length,1);assert(IN(a[0],420,500)&&IN(a[0],580,500)&&IN(a[0],500,420)&&IN(a[0],500,580),'圖有畫到的地方會擋');
    for(const [x,y] of [[500,500],[460,460],[540,540],[460,540]])assert(!IN(a[0],x,y),'挖空的地方不能算進輪廓');
    const g=N.env.canvas(1000,1000).getContext('2d');g.beginPath();a[0].p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.fill();const at=(x,y)=>g.getImageData(x,y,1,1).data[3];assert(at(500,500)===0&&at(420,500)===255,'遊戲用單一路徑填色，洞也要是空的');
    assert.strictEqual(C.autoOccPoly(ob,ring)[0].length<=8,true,'自己描的起點只留外框，點才拖得動');
    const d=C.occluders({...ob,occPoly:[[[-.9,-.9],[.9,-.9],[.9,.9],[-.9,.9]]]},ring)[0];assert(!IN(d,500,500)&&!IN(d,350,500)&&IN(d,420,500),'描太大時，只有這件家具自己的圖會擋人');
    const t=C.occluders({...ob,occPoly:[full],occLine:['own']},two);assert.strictEqual(t.length,1,'一塊還是一塊');assert(IN(t[0],440,500)&&IN(t[0],560,500)&&!IN(t[0],500,500),'同一塊裡兩樣東西中間的空隙不算');
    assert(Math.abs(t[0].y-560)<=4,'這塊的下緣是圖的下緣，不是框的下緣');
    assert(!IN(C.occluders({...ob,occPoly:[[[-.5,-.5],[0,-.5],[0,.5],[-.5,.5]]]},two)[0],560,500),'沒框到的部分不算');
    assert.strictEqual(C.occluders({...ob,occPoly:[[[-.1,-.1],[.1,-.1],[.1,.1],[-.1,.1]]]},two).length,0,'框裡完全沒有這件家具就不擋')}
  // 遮擋圖：每件家具都照自己的圖一點一點擋，花葉間的細縫不能把後面的地板蓋到人物臉上
  {const px=(w,h,f)=>{const cv=N.env.canvas(w,h),g=cv.getContext('2d'),d=g.createImageData(w,h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)d.data[(y*w+x)*4+3]=f(x,y);g.putImageData(d,0,0);return {rect:[0,0,w,h],image:cv,pixels:new Uint8ClampedArray(d.data),pixelWidth:w}},
      comb=px(200,200,(x,y)=>y>150||x%20<14?255:0),ob={id:'c',name:'c',asset:'c',x:500,y:500,w:200,h:200,rotation:0,crop:[0,0,1,1],opacity:1},q=C.occluders(ob,comb)[0],m=C.glassMask(N.env,ob,comb,q.p),b=Depth.geometry(q).b;
    const A=(m,x,y)=>m.getContext('2d').getImageData(x-b[0],y-b[1],1,1).data[3];assert(A(m,407,450)>250&&A(m,447,450)>250,'葉子會擋');assert.strictEqual(A(m,417,450),0,'細縫不擋');assert.strictEqual(A(m,457,450),0,'細縫不擋');
    const so=C.glassMask(N.env,{...ob,glass:false},comb,C.occluders({...ob,glass:false},comb)[0].p);assert.strictEqual(A(so,417,450),0,'選「整件擋住」也只算自己的圖');
    const at=C.glassAtlas(N.env,{layers:[ob,{...ob,id:'d',x:800}]},[q,C.occluders({...ob,x:800},comb)[0]],['c','d'],()=>comb);assert(at.at[0]&&at.at[1]&&at.at[0].join()!==at.at[1].join(),'不是玻璃的家具也要有遮擋圖')}
  // 玻璃展櫃：透明的地方擦得少、外框全擦；手動指定優先；盆栽葉縫不算玻璃
  {const cu=scene.rooms.curio,gl=cu.layers.filter(x=>C.hasGlass(x,assetOf(x.asset)));
    assert(!C.hasGlass({...scene.rooms.lobby.layers.find(x=>x.asset==='lobby-018')||{glass:false}},assetOf('lobby-018')),'盆栽不是玻璃');
  // 自己描的遮擋輪廓（o.occPoly，正規化座標）：從自動輪廓開始，跟著家具移動、縮放，接地線沿用家具的
  {const rid=Object.keys(scene.rooms).find(k=>(scene.rooms[k].layers||[]).some(x=>(x.occ||'auto')==='auto'&&!x.occPoly&&!x.hidden&&C.occluders(x,assetOf(x.asset)).length===1)),
      f0=C.clone(scene.rooms[rid].layers.find(x=>(x.occ||'auto')==='auto'&&!x.occPoly&&!x.hidden&&C.occluders(x,assetOf(x.asset)).length===1)),fa=assetOf(f0.asset),au=C.occluders(f0,fa)[0];delete f0.depthLine;
    const bb=p=>[Math.min(...p.map(q=>q[0])),Math.min(...p.map(q=>q[1])),Math.max(...p.map(q=>q[0])),Math.max(...p.map(q=>q[1]))];
    const st=C.autoOccPoly(f0,fa);assert.strictEqual(st.length,1);assert(st[0].length>=3&&st[0].length<=24,'起點的點數要拖得動');
    bb(st[0].map(n=>C.fromNorm(f0,n))).forEach((v,i)=>assert(Math.abs(v-bb(au.p)[i])<=6,'起點貼著自動輪廓'));
    const box=[[-.3,-.4],[.3,-.4],[.3,.2],[-.3,.2]],cu={...f0,occPoly:[box]},c0=C.occluders(cu,fa);
    assert.strictEqual(c0.length,1);{const w=bb(box.map(n=>C.fromNorm(cu,n))),b=bb(c0[0].p);assert(b[0]>=w[0]-2&&b[1]>=w[1]-2&&b[2]<=w[2]+2&&b[3]<=w[3]+2,'不超出描的範圍')}assert.strictEqual(c0[0].obj,f0.id);
    assert(c0[0].depth.length>=2&&c0[0].depth.every((q,i,a)=>!i||q[0]>a[i-1][0]),'接地線由左到右');assert(Math.abs(c0[0].y-au.y)<=2,'輪廓沒描到腳，接地線仍是家具貼地的下緣');
    const mv=C.occluders({...cu,x:f0.x+50,y:f0.y+20},fa)[0];bb(mv.p).forEach((v,i)=>assert(Math.abs(v-bb(c0[0].p)[i]-(i%2?20:50))<=2,'跟著移動'));
    const big=bb(C.occluders({...cu,w:f0.w*2,h:f0.h*2},fa)[0].p),sm=bb(c0[0].p);assert(Math.abs(big[2]-big[0]-2*(sm[2]-sm[0]))<=6,'跟著縮放');
    assert.strictEqual(C.occluders({...cu,occPoly:[box,box]},fa).length,2,'可以多描幾塊');assert.strictEqual(C.occluders({...cu,occPoly:[box,[[0,0],[.1,.1]]]},fa).length,1,'不到三點的略過');
    assert.strictEqual(C.occluders({...cu,occ:'none'},fa).length,0);const fr=C.occluders({...cu,occ:'front'},fa)[0];assert(fr.front&&!fr.depth);
    const dl=C.occluders({...cu,depthLine:[[-.5,.1],[.5,.3]]},fa)[0];assert.deepStrictEqual(dl.depth,[[-.5,.1],[.5,.3]].map(n=>C.fromNorm(cu,n).map(Math.round)),'自己畫的接地線優先');
    assert.deepStrictEqual(C.occluders({...f0,occPoly:[]},fa),C.occluders(f0,fa),'空的就回到自動')
    // 分塊：每塊有自己的接地線（occLine 和 occPoly 同順序；null＝跟整件家具、'own'＝這塊的下緣、陣列＝自己畫的）
    const L=[[-.4,-.4],[-.1,-.4],[-.1,.1],[-.25,.2],[-.4,0]],R2=[[.1,-.3],[.4,-.3],[.4,.3],[.1,.3]],W=(o,p)=>p.map(n=>C.fromNorm(o,n).map(Math.round)),multi={...f0,occPoly:[L,R2,R2],occLine:['own',[[.1,.25],[.4,.15]],null]};
    const m0=C.occluders(multi,fa);{const b=bb(W(multi,L)),d=m0[0].depth;assert(d.length>=2&&d.every((q,i)=>(!i||q[0]>d[i-1][0])&&q[0]>=b[0]-2&&q[0]<=b[2]+2&&q[1]<=b[3]+2),'這塊的下緣')}assert.deepStrictEqual(m0[1].depth,W(multi,[[.1,.25],[.4,.15]]),'這塊自己畫的線');
    assert.deepStrictEqual(m0[2].depth,C.occluders({...f0,occPoly:[R2]},fa)[0].depth,'沒設定的塊跟整件家具');assert.strictEqual(m0[0].y,Math.max(...m0[0].depth.map(q=>q[1])));
    C.occluders({...multi,x:f0.x+40,y:f0.y-30},fa).forEach((q,i)=>i<2&&[0,-1].forEach(k=>assert(Math.abs(q.depth.at(k)[0]-m0[i].depth.at(k)[0]-40)<=2&&Math.abs(q.depth.at(k)[1]-m0[i].depth.at(k)[1]+30)<=2,'接地線跟著家具走')));
    assert.deepStrictEqual(C.occluders({...multi,occPoly:[[[0,0]],L],occLine:[null,'own']},fa)[0].depth,m0[0].depth,'略過壞掉的塊，順序不能跑掉');
    // 分塊的碰撞：每塊只擋自己的底部，塊和塊中間可以走
    const cp=C.pieceBlocks(multi,fa);assert(cp.length>=1);const all=C.blockCells({...f0,col:'full'},fa).length,cel=C.blockCells({...multi,col:'custom',colPoly:cp},fa);assert(cel.length>0&&cel.length<all);
    assert(cel.every(k=>[L,R2].some(p=>{const b=bb(W(multi,p)),x=(k%C.MW+.5)*C.MK,y=((k-k%C.MW)/C.MW+.5)*C.MK;return x>=b[0]-8&&x<=b[2]+8&&y>=b[1]-8&&y<=b[3]+8})),'碰撞不超出描的範圍')}
    if(gl.length){const g0=gl[0],as=assetOf(g0.asset),q=C.occluders(g0,as)[0];assert.strictEqual(q.glass,1);
      const m=C.glassMask(N.env,g0,as,q.p),a=m.getContext('2d').getImageData(0,0,m.width,m.height).data;let solid=0,see=0;for(let k=3;k<a.length;k+=4){if(a[k]===255)solid++;else if(a[k]>=8&&a[k]<200)see++}
      assert(solid>1000&&see>1000,'玻璃遮擋圖要同時有實心外框和透明玻璃');
      assert.strictEqual(C.hasGlass({...g0,glass:false},as),false,'可以手動改成整件擋住');
      // 透明度：同一個輪廓換數值要重畫，越透明擦掉越少；沒寫＝預設；外框不受影響
      const alpha=o=>{const c=C.glassMask(N.env,o,as,q.p);return c.getContext('2d').getImageData(0,0,c.width,c.height).data},sum=d=>{let n=0;for(let k=3;k<d.length;k+=4)n+=d[k];return n},full=d=>{let n=0;for(let k=3;k<d.length;k+=4)if(d[k]===255)n++;return n};
      const lo=alpha({...g0,glassSee:.1}),hi=alpha({...g0,glassSee:1}),df=alpha(g0);assert(sum(lo)>sum(df)&&sum(df)>sum(hi),'透明度滑桿有作用');assert.strictEqual(full(hi),full(df),'外框照樣擋住');assert.deepStrictEqual(alpha({...g0,glassSee:C.GLASS_SEE}),df,'預設值');
      // 自己框範圍：框內透出、框外整塊擋住，框跟著家具走
      const box=[[-.2,-.2],[.2,-.2],[.2,.2],[-.2,.2]],po={...g0,glass:'poly',glassPoly:[box],glassSee:1};
      assert(C.hasGlass(po,as)&&!C.hasGlass({...po,glassPoly:[]},as),'有框才算玻璃');assert.strictEqual(C.occluders(po,as)[0].glass,1);
      const pm=alpha(po),b=Depth.geometry(q).b,mw=b[2]-b[0],at=(d,n,o=po,bb=b,ww=mw)=>{const [x,y]=C.fromNorm(o,n);return d[((Math.round(y)-bb[1])*ww+Math.round(x)-bb[0])*4+3]};
      assert.strictEqual(at(pm,[0,0]),0,'框內完全透出');assert(full(pm)>1000,'框外擋住');
      const mv={...po,x:po.x+40,y:po.y-20},mq=C.occluders(mv,as)[0],mc=C.glassMask(N.env,mv,as,mq.p),mb=Depth.geometry(mq).b,md=mc.getContext('2d').getImageData(0,0,mc.width,mc.height).data;assert.strictEqual(at(md,[0,0],mv,mb,mb[2]-mb[0]),0,'框跟著家具移動')}
    for(const [id,r] of Object.entries(rooms)){const g=r.occ.filter(o=>o.glass);assert.strictEqual(!!g.length,!!r.glass,id+' 玻璃圖');if(!r.glass)continue;
      const im=await N.loadImageFile(r.glass);assert(im,id+' 缺少 '+r.glass);for(const o of r.occ.filter((_,i)=>i<r.occ.length-(scene.rooms[id].add||[]).length))assert(o.glass,id+' 每件家具都要有遮擋圖');for(const o of g){const b=Depth.geometry(o).b;assert(o.glass[0]+b[2]-b[0]<=im.width&&o.glass[1]+b[3]-b[1]<=im.height,id+' 玻璃圖範圍')}}}

  // 綠幕去背
  const w=40,h=30,d=new Uint8ClampedArray(w*h*4);for(let k=0;k<w*h;k++){const x=k%w,y=(k/w)|0,inside=x>10&&x<30&&y>8&&y<22;d.set(inside?[200,60,50,255]:[0,255,0,255],k*4)}
  assert(C.isGreenScreen(d,w,h),'認得出綠幕');C.chromaKey(d);assert.strictEqual(d[3],0,'綠色變透明');assert.strictEqual(d[(15*w+20)*4+3],255,'主體保留');
  assert.deepStrictEqual(C.trimBox(d,w,h).slice(2),[19,13],'裁掉透明邊');

  // 移轉格式：RLE
  const m=new Uint8Array(C.MW*C.MH);m[5]=1;m[900]=1;assert.deepStrictEqual([...C.decode(C.encode(m))],[...m]);
  console.log('scene test ok:',built,'rooms');
})().catch(e=>{console.error(e);process.exit(1)});
