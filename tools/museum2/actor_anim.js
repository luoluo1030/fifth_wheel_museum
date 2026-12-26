/* 角色動作與八方向：遊戲、場景編輯器和重建（Node）共用。
   移動本身是 360° 的，這裡只決定「畫哪一張圖、怎麼動」。

   scene.actors[id] 用到的欄位（都可以不填）：
     sprites  {down,left,right,up} 或寵物 {idle,walk,sleep}，另加斜向 down_left/down_right/up_left/up_right（寵物八個方向都可以加）
     walk     {方向:[上傳圖 id…]}  每個方向最多 8 張走路圖
     actions  [{name,motion,icon,sec,idle,touch,k,frames:[上傳圖 id…]}]  最多 5 個個人動作
              ms＝每張動作圖停幾毫秒（預設 160）；at＝[x,y,方向]，待機時先走到那個點再做；hot＝[互動點 id…]，玩家用那些互動點時會做；hold＝做幾毫秒後才開對話框
   沒有 actions 欄位的舊資料會補上預設動作；空陣列代表刻意不要動作。 */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.MuseumActors=factory()})(typeof self!=='undefined'?self:this,function(){
  'use strict';
  const PLAYER='visitor',MAX_ACTIONS=5,MAX_WALK=8,MAX_FRAMES=12;
  // 從右邊開始順時針（畫面 y 向下）
  const RING=['right','down_right','down','down_left','left','up_left','up','up_right'];
  const DIRS=[['down','面向前'],['down_left','左下'],['left','面向左'],['up_left','左上'],['up','面向後'],['up_right','右上'],['right','面向右'],['down_right','右下']];
  const DIAG=['down_left','down_right','up_left','up_right'],MAIN=['down','left','right','up'],PET=['idle','walk','sleep'];
  const MIRROR={left:'right',right:'left',down_left:'down_right',down_right:'down_left',up_left:'up_right',up_right:'up_left'};
  const SIDE={down_left:'left',up_left:'left',down_right:'right',up_right:'right'};
  /* 位移 → 最接近的方向。等角畫面的 y 被壓扁，所以乘 1.5，讓沿著牆走（約 24°）也算斜向。
     prev：目前方向。要多轉 6° 才換，搖桿停在兩個方向中間時才不會來回跳圖。 */
  function dirOf(dx,dy,prev){
    const a=Math.atan2(dy*1.5,dx)*180/Math.PI,off=k=>Math.abs(((a-k*45)%360+540)%360-180);
    const p=RING.indexOf(prev);if(p>=0&&off(p)<=28.5)return prev;
    let b=0;for(let k=1;k<8;k++)if(off(k)<off(b))b=k;return RING[b];
  }

  /* ---------- 個人動作 ---------- */
  const MOTIONS=[['none','不動（只換圖／圖示）'],['sway','左右搖'],['jump','跳躍'],['spin','轉圈'],['nod','點頭'],['lean','往前傾'],['shake','發抖'],['stretch','伸展'],['crouch','蹲低'],['float','飄浮'],['peek','左右張望'],['doze','打瞌睡'],['roll','打滾']];
  const act=(name,motion,icon,sec=2.4,o={})=>({name,motion,icon,sec,idle:true,touch:true,...o});
  const DEFAULTS={
    visitor:[act('揮手','sway','👋',1.8),act('跳躍','jump','✨',1.6),act('拍照','lean','📸',2),act('翻背包','crouch','🎒',2.4)],
    luoluo:[act('揮手','sway','👋',1.8),act('比愛心','nod','💗',2.2),act('打遊戲','shake','🎮',4),act('打哈欠','stretch','🥱',2.6)],
    noreen:[act('哼一聲','lean','💢',1.8),act('唱歌','sway','🎵',4),act('搖尾巴','shake','🐺',2.4),act('發呆','none','💭',4)],
    cc:[act('畫畫','lean','🎨',4),act('施魔法','float','🪄',3),act('開心轉圈','spin','✨',1.8),act('投代幣','nod','🪙',1.8)],
    plum:[act('看書','none','📖',5),act('噓','lean','🤫',2),act('躲起來','crouch','🫣',3),act('打瞌睡','doze','💤',5)],
    guest1:[act('打掌機','shake','🎮',4),act('歡呼','jump','🎉',1.8),act('抓頭','sway','❓',2)],
    guest2:[act('看導覽','lean','🗺️',4),act('推眼鏡','nod','👓',1.8),act('驚嘆','jump','❗',1.4)],
    guest3:[act('點頭','nod','👍',2.2),act('摸鬍子','lean','🤔',3),act('回憶往事','sway','💭',4)],
    pet_beast:[act('伸懶腰','stretch','🐾',2.6),act('舔毛','nod','💧',3),act('翻肚','roll','💗',3)],
    pet_orange:[act('伸懶腰','stretch','🐾',2.6),act('舔毛','nod','💧',3),act('翻肚','roll','💗',3)],
    pet_tofu:[act('僵住','none','❗',2.4),act('縮起來','crouch','💦',3),act('偷看','peek','👀',3)]
  };
  const GENERIC=[act('揮手','sway','👋',1.8),act('點頭','nod','💬',2),act('左右張望','peek','👀',2.8)];
  const copy=x=>JSON.parse(JSON.stringify(x));
  const defaultActions=(id,a)=>copy(DEFAULTS[id]||(a&&a.pet?DEFAULTS.pet_beast:GENERIC));
  // 舊資料補齊：玩家、預設動作。會回傳新的物件，不改原本的
  function normalize(actors){
    const out=copy(actors||{});
    if(!out[PLAYER])out[PLAYER]={name:'你',builtin:true,player:true,spr:'c_visitor',scale:1,speed:230,talk:false,slots:[]};
    for(const [id,a] of Object.entries(out)){
      if(!Array.isArray(a.actions))a.actions=defaultActions(id,a);
      a.actions=a.actions.filter(Boolean).slice(0,MAX_ACTIONS);
    }
    return out;
  }

  /* 動作的位移／旋轉／縮放。sec：進行了幾秒，dur：總長。回傳值乘在角色圖上（腳底為原點）。 */
  function motion(kind,sec,dur,o={}){
    const r={dx:0,dy:0,rot:0,sx:1,sy:1,dir:null,sleep:kind==='doze'||kind==='roll'};
    if(o.still)return r;
    const e=Math.max(0,Math.min(1,sec*4,(dur-sec)*4)),w=sec*Math.PI*2;
    if(kind==='sway')r.rot=Math.sin(w*1.4)*.09*e;
    else if(kind==='jump'){const h=Math.abs(Math.sin(w*.95));r.dy=-h*34*e;r.sy=1+(h-.4)*.08*e;r.sx=2-r.sy}
    else if(kind==='spin'){r.dir=RING[((2+Math.floor(sec*10))%8+8)%8];r.dy=-Math.abs(Math.sin(w))*8*e}
    else if(kind==='nod')r.sy=1-Math.max(0,Math.sin(w*1.2))*.06*e;
    else if(kind==='lean')r.rot=(.07+Math.sin(w*.5)*.02)*e*(o.face||1);
    else if(kind==='shake')r.dx=Math.sin(w*7)*2.2*e;
    else if(kind==='stretch'){const s=Math.sin(Math.min(1,sec/dur)*Math.PI);r.sy=1+s*.1;r.sx=1-s*.05}
    else if(kind==='crouch'){r.sy=1-.18*e;r.sx=1+.06*e}
    else if(kind==='float')r.dy=(-16+Math.sin(w*.7)*5)*e;
    else if(kind==='peek')r.dir=Math.floor(sec/.7)%2?'right':'left';
    else if(kind==='doze'){r.rot=(.05+Math.sin(w*.3)*.05)*e;r.sy=1-.03*e}
    else if(kind==='roll')r.rot=Math.sin(w*.8)*.22*e;
    return r;
  }

  /* ---------- 選圖 ----------
     V＝{pet, base:{down,left,right,up}|{idle,walk,sleep}, dirs:{}, walk:{}, acts:[[]]}，每張圖是 {src,flip}。 */
  const pick=(map,dir)=>map[dir]?[map[dir],false]:MIRROR[dir]&&map[MIRROR[dir]]?[map[MIRROR[dir]],true]:null;
  const ref=(x,flip)=>x&&{...x,flip:!!x.flip!==!!flip};
  function stand(V,dir,{side,moving,sleep}={}){
    if(V.pet&&sleep&&V.base.sleep)return ref(V.base.sleep);
    const d=pick(V.dirs,dir);if(d)return ref(d[0],d[1]);
    if(V.pet){if(!moving)return ref(V.base.idle);const h=/right/.test(dir)||!/left/.test(dir)&&side==='right';return ref(V.base.walk,h)}
    return ref(V.base[SIDE[dir]||dir]||V.base.down);
  }
  // 走路一輪的時間：走得快換得快
  const stride=speed=>Math.max(520,Math.min(1100,150000/(speed||70)));
  /* s：{dir,side,moving,ms（已走多久）,speed,act:{i,ms},sleep,still}。frames＝用了真的走路／動作圖，程式的上下晃動就不用了 */
  function pose(V,s){
    if(s.act){const f=V.acts[s.act.i];if(f&&f.length)return {...ref(f[s.still?0:Math.floor(Math.max(0,s.act.ms)/(s.act.fms||160))%f.length]),frames:true,act:true}}
    if(s.moving&&!s.still){
      let w=pick(V.walk,s.dir);if(!w&&!pick(V.dirs,s.dir)&&SIDE[s.dir])w=pick(V.walk,SIDE[s.dir]);
      if(w&&w[0].length){const seq=w[0].length>1?w[0]:[w[0][0],null],f=seq[Math.floor(s.ms/(stride(s.speed)/seq.length))%seq.length];
        return {...(f?ref(f,w[1]):stand(V,s.dir,s)),frames:true}}
    }
    return {...stand(V,s.dir,s),frames:false};
  }

  /* ---------- 圖片來源與輸出 ---------- */
  const mainKeys=a=>a.pet?PET:MAIN;
  // 角色用到的所有上傳圖 id
  function uploads(a){return [...Object.values(a.sprites||{}),...Object.values(a.walk||{}).flat(),...(a.actions||[]).flatMap(x=>x.frames||[])].filter(Boolean)}
  /* 編輯器資料 → V。src 是上傳圖 id，或內建圖的編號（數字）。has(id) 檢查圖還在不在 */
  function sources(a,has=()=>true){
    const S=a.sprites||{},ok=k=>S[k]&&has(S[k])?S[k]:null,main=mainKeys(a),V={pet:!!a.pet,base:{},dirs:{},walk:{},acts:[],own:false};
    const any=main.map(ok).find(Boolean)||(!a.builtin&&!a.spr?RING.map(ok).find(Boolean):null);
    if(any){V.own=true;// 缺的方向：左右互相鏡像，其他用第一張
      for(const k of main)V.base[k]=ok(k)?{src:ok(k)}:!a.pet&&MIRROR[k]&&ok(MIRROR[k])?{src:ok(MIRROR[k]),flip:true}:{src:any}}
    else if(a.spr||a.builtin)main.forEach((k,i)=>V.base[k]={src:i});
    for(const k of a.pet?RING:DIAG)if(ok(k))V.dirs[k]={src:ok(k)};
    for(const k of RING){const f=(a.walk?.[k]||[]).filter(has).slice(0,MAX_WALK);if(f.length)V.walk[k]=f.map(src=>({src}))}
    V.acts=(a.actions||[]).map(x=>(x.frames||[]).filter(has).slice(0,MAX_FRAMES).map(src=>({src})));
    return V;
  }
  /* 輸出計畫：{actor（寫進 actors.json）, files:[{name,src,flip,w,h}]}。size(id)＝[寬,高]，圖不在就回傳 null。
     同一組走路圖／動作圖用同一個比例，最高的那張等於角色高度，換張時才不會忽大忽小。 */
  function bake(id,a0,size){
    const a=copy(a0),V=sources(a,x=>!!size(x)),H=a.pet?200:300,name='u_'+id.replace(/[^\w-]/g,''),files=[],x=[],seen=new Map();
    const put=(n,r,k)=>{const [w,h]=size(r.src),q=k||H/h,W=Math.max(1,Math.round(w*q)),Hh=k?Math.max(1,Math.round(h*q)):H;files.push({name:n,src:r.src,flip:!!r.flip,w:W,h:Hh});return [W,Hh]};
    const extra=group=>{const k=H/Math.max(...group.map(r=>size(r.src)[1]));return group.map(r=>{const id=[r.src,!!r.flip,Math.round(size(r.src)[1]*k)].join('|');if(!seen.has(id)){seen.set(id,x.length);x.push(put(name+'_x_'+x.length,r,k))}return seen.get(id)})};
    if(V.own){a.sizes=mainKeys(a).map((k,i)=>put(name+'_'+i,V.base[k]));a.spr=name}
    const dirs={},walk={};
    for(const [k,r] of Object.entries(V.dirs))dirs[k]=extra([r])[0];
    for(const [k,g] of Object.entries(V.walk))walk[k]=extra(g);
    a.actions=(a.actions||[]).map((y,i)=>{const {frames,...o}=y;if(V.acts[i].length)o.fr=extra(V.acts[i]);return o});
    if(x.length){a.xspr=name+'_x';a.xsizes=x;a.anim={dirs,walk}}
    delete a.sprites;delete a.walk;return {actor:a,files};
  }
  // actors.json 的角色 → V（遊戲用）。src＝['b'|'x', 編號]
  function visual(a){
    const V={pet:!!a.pet,base:{},dirs:{},walk:{},acts:[]},X=i=>({src:['x',i]});
    mainKeys(a).forEach((k,i)=>V.base[k]={src:['b',i]});
    for(const [k,i] of Object.entries(a.anim?.dirs||{}))V.dirs[k]=X(i);
    for(const [k,f] of Object.entries(a.anim?.walk||{}))V.walk[k]=f.map(X);
    V.acts=(a.actions||[]).map(y=>(y.fr||[]).map(X));return V;
  }
  /* 角色圖縮到畫面實際的像素大小（Lanczos＋輕度銳化）。瀏覽器自己縮會糊掉細線，和背景的清晰度對不上。
     src：RGBA，回傳同格式的新陣列。只用來縮小；縮得越多銳化越強。 */
  function shrink(src,w,h,W,H){
    const lz=x=>{x=Math.abs(x);if(x<1e-6)return 1;if(x>=3)return 0;const p=Math.PI*x;return 3*Math.sin(p)*Math.sin(p/3)/(p*p)};
    const taps=(n,N)=>{const q=n/N,s=Math.max(1,q),out=[];for(let i=0;i<N;i++){const c=(i+.5)*q-.5,a=Math.max(0,Math.ceil(c-3*s)),b=Math.min(n-1,Math.floor(c+3*s)),k=[];let t=0;
      for(let j=a;j<=b;j++){const v=lz((j-c)/s);k.push(v);t+=v}out.push([a,k.map(v=>v/t)])}return out};
    const X=taps(w,W),Y=taps(h,H),mid=new Float32Array(W*h*4),pre=new Float32Array(W*H*4),out=new Uint8ClampedArray(W*H*4);
    for(let y=0;y<h;y++)for(let x=0;x<W;x++){const [a,k]=X[x];let r=0,g=0,b=0,o=0;
      for(let j=0;j<k.length;j++){const i=(y*w+a+j)*4,al=src[i+3]/255*k[j];r+=src[i]*al;g+=src[i+1]*al;b+=src[i+2]*al;o+=al}
      const i=(y*W+x)*4;mid[i]=r;mid[i+1]=g;mid[i+2]=b;mid[i+3]=o}
    for(let y=0;y<H;y++){const [a,k]=Y[y];for(let x=0;x<W;x++){const d=(y*W+x)*4;for(let j=0;j<k.length;j++){const i=((a+j)*W+x)*4;for(let c=0;c<4;c++)pre[d+c]+=mid[i+c]*k[j]}}}
    const amt=.7*Math.max(0,Math.min(1,h/H-1));// 銳化只看顏色，不動透明度，邊緣才不會長白邊
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){const d=(y*W+x)*4,al=pre[d+3];if(al<.004)continue;
      const s=[0,0,0,0];for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const u=x+i,v=y+j;if(u<0||v<0||u>=W||v>=H)continue;const q=(2-Math.abs(i))*(2-Math.abs(j)),e=(v*W+u)*4;for(let c=0;c<4;c++)s[c]+=pre[e+c]*q}
      for(let c=0;c<3;c++){const v=pre[d+c]/al;out[d+c]=s[3]>.01?v+amt*(v-s[c]/s[3]):v}out[d+3]=al*255}
    return out;
  }
  return {shrink,PLAYER,MAX_ACTIONS,MAX_WALK,MAX_FRAMES,RING,DIRS,DIAG,MAIN,MOTIONS,dirOf,normalize,defaultActions,motion,pose,uploads,sources,bake,visual,mainKeys};
});
