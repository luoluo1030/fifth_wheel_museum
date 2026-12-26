/* 伍輪博物館場景核心：編輯器（瀏覽器）與重建腳本（Node）共用。
   座標一律是 1500×1000 的房間圖。家具＝圖層（object），碰撞底座、遮擋輪廓、
   互動點、動畫特效都由家具目前的位置推算，所以搬家具時會一起跟著走。
   需要畫布的函式都接收 env：{canvas(w,h), image(src)=>Promise}，瀏覽器和 Node 各自提供。 */
const MuseumSceneCore=(()=>{
  const W=1500,H=1000,MK=4,MW=375,MH=250,S=2,GW=750,GH=500;   // S：家具透明度取樣格（2px）
  const PERIODS=['白天','傍晚','晚上','凌晨'];
  const clone=o=>JSON.parse(JSON.stringify(o));
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const uid=p=>(p||'obj')+'-'+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2));

  /* ---------- 3D 傾斜：整張圖像一片紙板繞自己的中心傾斜 ----------
     tiltY 左右傾斜（正＝右邊往後退）、tiltX 前後傾斜（正＝上緣往後退），單位是度；沒寫就是 0。
     順序：鏡像 → 傾斜 → 平面旋轉。視距跟著家具大小走，縮放後透視的樣子不變。 */
  const TILT=75,tilted=o=>!!(o.tiltX||o.tiltY),flat=o=>tilted(o)?{...o,tiltX:0,tiltY:0}:o;
  function tiltOf(o){const a=(o.tiltX||0)*Math.PI/180,b=(o.tiltY||0)*Math.PI/180;return {d:2.2*Math.max(o.w,o.h),ca:Math.cos(a),sa:Math.sin(a),cb:Math.cos(b),sb:Math.sin(b)}}
  function tilt(o,[x,y],t=tiltOf(o)){const {d,ca,sa,cb,sb}=t,s=d/Math.max(d*.2,d-y*sa+x*sb*ca);return [x*cb*s,(y*ca+x*sb*sa)*s]}
  // 反過來：畫面上的點 → 傾斜前的點。超過地平線（看不到那片紙板）的點回傳很遠的位置
  function untilt(o,[X,Y],t=tiltOf(o)){const {d,ca,sa,cb,sb}=t,a1=X*sb*ca-d*cb,b1=-X*sa,a2=Y*sb*ca-d*sb*sa,b2=-(Y*sa+d*ca),det=a1*b2-a2*b1;if(Math.abs(det)<1e-9)return [1e9,1e9];
    const x=(-X*d*b2+Y*d*b1)/det,y=(-a1*Y*d+a2*X*d)/det;return d-y*sa+x*sb*ca>0?[x,y]:[1e9,1e9]}

  /* ---------- 家具的位置變換（與物件配置工作室相同） ---------- */
  function local(o,p){const a=o.rotation*Math.PI/180,dx=p[0]-o.x,dy=p[1]-o.y;let q=[dx*Math.cos(a)+dy*Math.sin(a),-dx*Math.sin(a)+dy*Math.cos(a)];if(tilted(o))q=untilt(o,q);return [q[0]*(o.flipX?-1:1),q[1]*(o.flipY?-1:1)]}
  function world(o,p){const a=o.rotation*Math.PI/180;let x=p[0]*(o.flipX?-1:1),y=p[1]*(o.flipY?-1:1);if(tilted(o))[x,y]=tilt(o,[x,y]);return [o.x+x*Math.cos(a)-y*Math.sin(a),o.y+x*Math.sin(a)+y*Math.cos(a)]}
  // 正規化座標（-.5～.5，相對於寬高），家具縮放時一起縮放
  const toNorm=(o,p)=>{const q=local(o,p);return [q[0]/o.w,q[1]/o.h]};
  const fromNorm=(o,n)=>world(o,[n[0]*o.w,n[1]*o.h]);
  function cropBox(o){const [l,t,r,b]=o.crop||[0,0,1,1];return [(l-.5)*o.w,(t-.5)*o.h,(r-.5)*o.w,(b-.5)*o.h]}
  function corners(o){const [l,t,r,b]=cropBox(o);return [[l,t],[r,t],[r,b],[l,b]].map(p=>world(o,p))}
  function bounds(o){const c=corners(o),xs=c.map(p=>p[0]),ys=c.map(p=>p[1]);return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]}
  const tkey=o=>[o.asset,o.x,o.y,o.w,o.h,o.rotation,o.flipX,o.flipY,(o.crop||[]).join(','),o.opacity,o.tiltX||0,o.tiltY||0].join('|');
  // 把「綁定當時」的家具位置 ref 換成家具目前的位置：a → 同一個家具上的同一點
  function follow(ref,o,p){return fromNorm(o,toNorm(ref,p))}
  function scaleOf(ref,o){return Math.sqrt((o.w*o.h)/(ref.w*ref.h||1))||1}

  /* ---------- 家具透明度（2px 一格） ---------- */
  // asset：{rect:[x,y,w,h], pixels:RGBA 陣列, pixelWidth}
  function rasterAlpha(o,a){
    const b=bounds(o),x0=Math.max(0,Math.floor(b[0]/S)),y0=Math.max(0,Math.floor(b[1]/S)),x1=Math.min(GW-1,Math.ceil(b[2]/S)),y1=Math.min(GH-1,Math.ceil(b[3]/S));
    if(x1<x0||y1<y0||!a?.pixels)return null;
    const w=x1-x0+1,h=y1-y0+1,out=new Uint8Array(w*h),[sx,sy,sw,sh]=a.rect,[l,t,r,bb]=o.crop||[0,0,1,1],op=o.opacity??1;
    const rad=o.rotation*Math.PI/180,cs=Math.cos(rad),sn=Math.sin(rad),fx=o.flipX?-1:1,fy=o.flipY?-1:1;
    const T=tilted(o)&&tiltOf(o);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const px=(x0+i)*S+S/2,py=(y0+j)*S+S/2,dx=px-o.x,dy=py-o.y;let qx=dx*cs+dy*sn,qy=-dx*sn+dy*cs;if(T)[qx,qy]=untilt(o,[qx,qy],T);
      const u=qx*fx/o.w+.5,v=qy*fy/o.h+.5;
      if(u<l||u>=r||v<t||v>=bb)continue;
      const X=Math.floor(sx+u*sw),Y=Math.floor(sy+v*sh);
      out[j*w+i]=a.pixels[(Y*a.pixelWidth+X)*4+3]*op;
    }
    return {x0,y0,w,h,a:out};
  }

  /* ---------- 形態學小工具（在 w×h 的 0/1 格子上） ---------- */
  function dilate(m,w,h,it=1){let a=m;for(let k=0;k<it;k++){const b=new Uint8Array(a.length);for(let j=0;j<h;j++)for(let i=0;i<w;i++){let v=0;for(let dj=-1;dj<=1&&!v;dj++)for(let di=-1;di<=1;di++){const x=i+di,y=j+dj;if(x>=0&&y>=0&&x<w&&y<h&&a[y*w+x]){v=1;break}}b[j*w+i]=v}a=b}return a}
  function erode(m,w,h,it=1){let a=m;for(let k=0;k<it;k++){const b=new Uint8Array(a.length);for(let j=0;j<h;j++)for(let i=0;i<w;i++){let v=1;for(let dj=-1;dj<=1&&v;dj++)for(let di=-1;di<=1;di++){const x=i+di,y=j+dj;if(x<0||y<0||x>=w||y>=h||!a[y*w+x]){v=0;break}}b[j*w+i]=v}a=b}return a}
  function label(m,w,h,diag=true){
    const lab=new Int32Array(m.length),sizes=[0];let n=0;const st=[];
    for(let k=0;k<m.length;k++){if(!m[k]||lab[k])continue;n++;let c=0;lab[k]=n;st.push(k);
      while(st.length){const q=st.pop();c++;const i=q%w,j=(q-i)/w;
        for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++){if(!di&&!dj)continue;if(!diag&&di&&dj)continue;const x=i+di,y=j+dj;if(x<0||y<0||x>=w||y>=h)continue;const p=y*w+x;if(m[p]&&!lab[p]){lab[p]=n;st.push(p)}}}
      sizes.push(c)}
    return {lab,n,sizes};
  }
  function median(v){if(!v.length)return 0;const s=Float64Array.from(v).sort();return s.length%2?s[(s.length-1)/2]:(s[s.length/2-1]+s[s.length/2])/2}
  function percentile(v,p){const s=Float64Array.from(v).sort(),k=(s.length-1)*p/100,f=Math.floor(k),c=Math.min(s.length-1,f+1);return s[f]+(s[c]-s[f])*(k-f)}
  function medianFilter(a,size){const r=size>>1,out=new Float64Array(a.length);for(let i=0;i<a.length;i++){const v=[];for(let k=i-r;k<=i+r;k++)v.push(a[clamp(k,0,a.length-1)]);out[i]=median(v)}return out}

  /* ---------- 腳底範圍（compose/foot.py 的 JS 版） ----------
     從剪影每一欄的最底點（下緣）對物體中心做點對稱，推出看不到的上緣；上下緣之間就是踩在地上的範圍。
     回傳每個零件 {cells:格子集合, bot:[[x,y]] 下緣深度線, sil:剪影} */
  function footprint(r,mindep=10){
    if(!r)return [];
    const {w,h,a}=r,m=new Uint8Array(w*h);let total=0;for(let k=0;k<m.length;k++)if(a[k]>38){m[k]=1;total++}
    if(total<20)return [];
    const closed=erode(dilate(m,w,h,2),w,h,2);for(let k=0;k<m.length;k++)if(m[k])closed[k]=1;
    const {lab,n}=label(closed,w,h),out=[];
    for(let c=1;c<=n;c++){
      let cnt=0,X0=w,X1=-1;for(let k=0;k<m.length;k++)if(lab[k]===c&&m[k]){cnt++;const i=k%w;if(i<X0)X0=i;if(i>X1)X1=i}
      if(cnt<20)continue;
      const L=X1-X0+1,yb=new Float64Array(L).fill(-1),yt=new Float64Array(L).fill(1e9),cc=new Int32Array(L);
      for(let k=0;k<m.length;k++)if(lab[k]===c&&m[k]){const i=k%w,j=(k-i)/w,q=i-X0;cc[q]++;if(j>yb[q])yb[q]=j;if(j<yt[q])yt[q]=j}
      const okI=[];for(let q=0;q<L;q++)if(cc[q]>=2)okI.push(q);
      if(okI.length<4)continue;
      const xl=Math.round(percentile(okI,2)),xr=Math.round(percentile(okI,98));
      const interp=arr=>{const o=new Float64Array(L);let p=0;for(let q=0;q<L;q++){while(p<okI.length-1&&okI[p+1]<=q)p++;const A=okI[p],B=okI[Math.min(p+1,okI.length-1)];o[q]=q<=okI[0]?arr[okI[0]]:q>=okI.at(-1)?arr[okI.at(-1)]:B===A?arr[A]:arr[A]+(arr[B]-arr[A])*(q-A)/(B-A)}return o};
      let YB=interp(yb);const YT=interp(yt);
      const k2=Math.max(2,Math.floor(okI.length/25)),hgt=okI.map(q=>yb[q]-yt[q]);
      const hh=Math.min(median(hgt.slice(0,k2)),median(hgt.slice(-k2)));
      YB=medianFilter(YB,Math.min(7,Math.max(3,Math.floor(L/6)|1)));
      const f=x=>YB[clamp(Math.round(x),0,L-1)];
      const yl=f(xl),yr=f(xr),md=mindep/S,cells=new Uint8Array(w*h),bot=[];
      const sil=new Uint8Array(w*h);for(let k=0;k<m.length;k++)if(lab[k]===c&&m[k])sil[k]=1;
      const near=dilate(sil,w,h,1);
      for(let q=xl;q<=xr;q++){
        const b0=f(q);let top=yl+yr-f(xl+xr-q);top=Math.min(top,YT[q]+hh);top=Math.max(top,b0-.55*(xr-xl));top=Math.min(top,b0-md);
        const i=q+X0;for(let j=Math.max(0,Math.ceil(top));j<=Math.min(h-1,Math.floor(b0));j++)if(near[j*w+i])cells[j*w+i]=1;
        bot.push([(r.x0+i)*S+S/2,(r.y0+b0)*S+S]);
      }
      out.push({cells,bot,sil});
    }
    return out;
  }

  /* ---------- 剪影外框（遮擋多邊形） ---------- */
  function trace(m,w,h){
    // Moore 鄰域追外框；回傳格子座標
    let s=-1;for(let k=0;k<m.length;k++)if(m[k]){s=k;break}if(s<0)return [];
    const D=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]],at=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&m[y*w+x];
    let x=s%w,y=(s-x)/w,d=6;const out=[[x,y]],sx=x,sy=y;
    for(let n=0;n<w*h*4;n++){let found=false;for(let k=0;k<8;k++){const dd=(d+k)%8,[dx,dy]=D[dd];if(at(x+dx,y+dy)){x+=dx;y+=dy;d=(dd+6)%8;found=true;break}}
      if(!found||(x===sx&&y===sy))break;out.push([x,y])}
    return out;
  }
  function simplify(p,eps){
    if(p.length<4)return p;const keep=new Uint8Array(p.length);keep[0]=keep[p.length-1]=1;const st=[[0,p.length-1]];
    while(st.length){const [a,b]=st.pop();let md=0,mi=-1;const [x1,y1]=p[a],[x2,y2]=p[b],L=Math.hypot(x2-x1,y2-y1)||1;
      for(let i=a+1;i<b;i++){const d=Math.abs((x2-x1)*(y1-p[i][1])-(x1-p[i][0])*(y2-y1))/L;if(d>md){md=d;mi=i}}
      if(md>eps&&mi>0){keep[mi]=1;st.push([a,mi],[mi,b])}}
    return p.filter((_,i)=>keep[i]);
  }
  // 封閉輪廓：找離起點最遠的點拆成兩半各自簡化
  function simplifyLoop(t,eps){
    let far=0,fd=0;t.forEach((q,i)=>{const d=(q[0]-t[0][0])**2+(q[1]-t[0][1])**2;if(d>fd){fd=d;far=i}});
    return simplify(t.slice(0,far+1),eps).concat(simplify(t.slice(far).concat([t[0]]),eps).slice(1,-1));
  }
  function outline(sil,r){
    const g=dilate(sil,r.w,r.h,1),t=trace(g,r.w,r.h);if(t.length<3)return null;
    const pts=simplifyLoop(t,.8).map(([i,j])=>[(r.x0+i)*S+S/2,(r.y0+j)*S+S/2].map(Math.round));
    return pts.length>=3?pts:null;
  }

  // 遮擋範圍只算家具自己畫到的地方：中間挖空的洞（草地圍著水池）要扣掉，分開的幾小塊都要算。
  // 結果仍是一條多邊形：每圈用一條來回重疊的線接起來，洞反著走，填色和 inPoly 都會是空的。
  const HOLE=60;// 小於這個格數（2px 一格）的縫不挖
  function ownShape(sil,r,{clip,holes=true}={}){
    const {w,h}=r,g=dilate(sil,w,h,1);if(clip)for(let k=0;k<g.length;k++)if(!clip[k])g[k]=0;
    const loops=[],take=(m,min,hole)=>{const {lab,n,sizes}=label(m,w,h,!hole),skip=new Set();
      if(hole){for(let i=0;i<w;i++){skip.add(lab[i]);skip.add(lab[(h-1)*w+i])}for(let j=0;j<h;j++){skip.add(lab[j*w]);skip.add(lab[j*w+w-1])}}
      for(let c=1;c<=n;c++){if(sizes[c]<min||skip.has(c))continue;const t=trace(lab.map(v=>v===c?1:0),w,h);if(t.length<3)continue;
        const p=simplifyLoop(t,.8).map(([i,j])=>[(r.x0+i)*S+S/2,(r.y0+j)*S+S/2].map(Math.round));if(p.length>=3)loops.push(hole?p.reverse():p)}};
    take(g,20,false);if(!loops.length)return null;
    if(holes)take(g.map(v=>v?0:1),HOLE,true);
    return joinLoops(loops);
  }
  function joinLoops(loops){
    let [p,...rest]=loops;
    while(rest.length){let bd=Infinity,at;rest.forEach((q,n)=>q.forEach((b,j)=>p.forEach((a,i)=>{const d=(a[0]-b[0])**2+(a[1]-b[1])**2;if(d<bd){bd=d;at=[n,i,j]}})));
      const [n,i,j]=at,q=rest.splice(n,1)[0];p=[...p.slice(0,i+1),...q.slice(j),...q.slice(0,j+1),...p.slice(i)]}
    return p;
  }
  // 多邊形蓋到的取樣格
  function polyMask(poly,r){const m=new Uint8Array(r.w*r.h),X=poly.map(q=>q[0]),Y=poly.map(q=>q[1]),lo=(v,o)=>Math.max(0,Math.floor(Math.min(...v)/S)-o),hi=(v,o,n)=>Math.min(n-1,Math.ceil(Math.max(...v)/S)-o);
    for(let j=lo(Y,r.y0);j<=hi(Y,r.y0,r.h);j++)for(let i=lo(X,r.x0);i<=hi(X,r.x0,r.w);i++)if(inPoly(poly,(r.x0+i)*S+S/2,(r.y0+j)*S+S/2))m[j*r.w+i]=1;return m}

  /* ---------- 多邊形 ---------- */
  function inPoly(p,x,y){let yes=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const [a,b]=p[i],[c,d]=p[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)yes=!yes}return yes}
  function polyCells(p,res=MK,gw=MW,gh=MH){const out=[];const xs=p.map(q=>q[0]),ys=p.map(q=>q[1]);
    for(let j=Math.max(0,Math.floor(Math.min(...ys)/res));j<=Math.min(gh-1,Math.floor(Math.max(...ys)/res));j++)for(let i=Math.max(0,Math.floor(Math.min(...xs)/res));i<=Math.min(gw-1,Math.floor(Math.max(...xs)/res));i++)if(inPoly(p,i*res+res/2,j*res+res/2))out.push(j*gw+i);return out}

  // 格子集合 → 多邊形（沿著格子邊走，頂點在格子角；每塊只取外框）
  function cellsToPolys(cells,res=MK,gw=MW){
    const set=new Set(cells),edges=new Map(),add=(a,b)=>{const k=a.join(',');if(!edges.has(k))edges.set(k,[]);edges.get(k).push(b)};
    for(const k of set){const i=k%gw,j=(k-i)/gw;
      if(!set.has(k-gw)||j===0)add([i,j],[i+1,j]);if(!set.has(k+1)||i===gw-1)add([i+1,j],[i+1,j+1]);
      if(!set.has(k+gw))add([i+1,j+1],[i,j+1]);if(!set.has(k-1)||i===0)add([i,j+1],[i,j])}
    const loops=[];
    while(edges.size){const [k0,arr]=edges.entries().next().value;let cur=k0.split(',').map(Number),loop=[cur];let nxt=arr.pop();if(!arr.length)edges.delete(k0);
      while(nxt){const key=nxt.join(',');if(key===k0)break;loop.push(nxt);const a=edges.get(key);if(!a)break;const n=a.pop();if(!a.length)edges.delete(key);nxt=n}
      const pts=loop.filter((p,i)=>{const a=loop[(i-1+loop.length)%loop.length],b=loop[(i+1)%loop.length];return (p[0]-a[0])*(b[1]-p[1])!==(p[1]-a[1])*(b[0]-p[0])});
      let ar=0;for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length];ar+=a[0]*b[1]-b[0]*a[1]}
      if(pts.length>=3&&ar>0)loops.push(pts.map(([x,y])=>[x*res,y*res]))}
    return loops;
  }
  function hull(pts){const p=pts.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);if(p.length<3)return p;const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);const lo=[],up=[];
    for(const q of p){while(lo.length>=2&&cr(lo.at(-2),lo.at(-1),q)<=0)lo.pop();lo.push(q)}for(const q of p.reverse()){while(up.length>=2&&cr(up.at(-2),up.at(-1),q)<=0)up.pop();up.push(q)}return lo.slice(0,-1).concat(up.slice(0,-1))}

  /* ---------- 每件家具的碰撞與遮擋（含快取） ---------- */
  const cache=new Map();
  function analyze(o,asset){
    const key=tkey(o);let v=cache.get(key);if(v&&v.asset===asset)return v;
    const r=rasterAlpha(o,asset),parts=footprint(r);
    v={asset,r,parts:parts.map(p=>({...p,poly:outline(p.sil,r)})),sil:null};
    if(r){const sil=new Uint8Array(r.w*r.h);for(let k=0;k<sil.length;k++)if(r.a[k]>38)sil[k]=1;v.sil=sil}
    if(cache.size>2000)cache.clear();cache.set(key,v);return v;
  }
  // 家具底座的格子（4px 遮罩的索引）
  function blockCells(o,asset){
    const mode=o.col||'auto';if(mode==='none'||o.hidden)return [];
    if(mode==='custom'&&o.colPoly?.length){const set=new Set();for(const p of o.colPoly)if(p.length>=3)for(const k of polyCells(p.map(n=>fromNorm(o,n))))set.add(k);return [...set]}
    const v=analyze(o,asset);if(!v.r)return [];const {r}=v,set=new Set();
    const add=m=>{for(let k=0;k<m.length;k++)if(m[k]){const i=k%r.w,j=(k-i)/r.w,X=Math.floor((r.x0+i)*S/MK),Y=Math.floor((r.y0+j)*S/MK);if(X>=0&&Y>=0&&X<MW&&Y<MH)set.add(Y*MW+X)}};
    if(mode==='full'){if(v.sil)add(v.sil)}else for(const p of v.parts)add(p.cells);
    return [...set];
  }
  // 自訂碰撞的起點：自動底座的外框（正規化座標，多邊形陣列）
  function autoPoly(o,asset){
    const cells=blockCells({...o,col:'auto'},asset);
    if(!cells.length)return [corners(o).map(p=>toNorm(o,p))];
    return cellsToPolys(cells).map(p=>p.map(q=>toNorm(o,q).map(n=>Math.round(n*10000)/10000)));
  }
  /* ---------- 玻璃：人站在展櫃後面時，透過玻璃看得到 ----------
     判斷：被外框圍住、半透明的範圍夠大就算玻璃（葉縫、桌腳間的空隙、地上的陰影、燈光光暈不算）。
     o.glass＝true／false 可以手動指定；沒寫就自動判斷；'poly'＝只有自己框的範圍（o.glassPoly，和 colPoly 一樣存成跟著家具走的比例座標）。
     o.glassSee＝人物清楚的程度 0～1，沒寫就是 GLASS_SEE。 */
  const GLASS_SEE=.6;
  function hasGlass(o,asset){
    if(o.glass==='poly')return (o.glassPoly||[]).some(p=>p.length>2);
    if(typeof o.glass==='boolean')return o.glass;
    const v=analyze(o,asset),r=v.r;if(!r)return false;if(v.glass!==undefined)return v.glass;
    const {w,h,a}=r,out=new Uint8Array(w*h),st=[],TH=200*(o.opacity??1);
    const push=(x,y)=>{if(x<0||y<0||x>=w||y>=h)return;const k=y*w+x;if(!out[k]&&a[k]<TH){out[k]=1;st.push(k)}};
    for(let x=0;x<w;x++){push(x,0);push(x,h-1)}for(let y=0;y<h;y++){push(0,y);push(w-1,y)}
    while(st.length){const k=st.pop(),x=k%w,y=(k-x)/w;push(x-1,y);push(x+1,y);push(x,y-1);push(x,y+1)}
    let see=0,tint=0;for(let k=0;k<a.length;k++)if(!out[k]&&a[k]<TH){see++;if(a[k]>=8)tint++}
    return v.glass=tint>=400&&tint>=see*.6;
  }
  // 家具的遮擋圖：黑色＋家具本身的透明度，只留 poly 這一塊。遊戲用它擦掉人物，所以只有家具自己畫到的點會擋人，
  // 花葉間的細縫不會把後面的底圖蓋到人物身上。多邊形只用來判斷範圍，和圖還沒下載好時先頂著。
  // 玻璃越透明、人越清楚；選「整件擋住」（glass:false）時半透明的地方也當實心。
  // （玻璃部分預設再打 4 折，隔著淡淡的反光也認得出是誰；外框和展品維持完全擋住）
  // 自己框範圍時：框內不管素材實不實心都透出人物，框外照家具的圖擋住
  const glassCache=new WeakMap();
  function glassMask(env,o,asset,poly){
    const k0=1-clamp(o.glassSee??GLASS_SEE,0,1),own=o.glass==='poly',see=hasGlass(o,asset),solid=v=>Math.min(255,v*6),key=JSON.stringify([k0,o.glass,own&&o.glassPoly]),hit=glassCache.get(poly);if(hit?.key===key)return hit.c;
    const xs=poly.map(p=>p[0]),ys=poly.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
    const c=env.canvas(w,h),g=c.getContext('2d'),path=(q,ps)=>{q.translate(-x,-y);q.beginPath();for(const pp of ps){pp.forEach(([a,b],i)=>i?q.lineTo(a,b):q.moveTo(a,b));q.closePath()}};
    g.save();path(g,[poly]);g.clip();drawObject(g,o,asset);g.restore();if(!see&&o.glass!==false&&!own){glassCache.set(poly,{key,c});return c}// 一定要還原：Node 的 putImageData 會跟著平移和裁切跑，改好的透明度會寫到畫面外
    // 框起來的範圍畫成一張（m），邊緣才會平滑
    const layer=ps=>{const n=env.canvas(w,h),q=n.getContext('2d');for(const pp of ps){q.save();path(q,[pp]);q.fill();q.restore()}return q.getImageData(0,0,w,h).data};
    const m=own&&layer((o.glassPoly||[]).map(pp=>pp.map(n=>fromNorm(o,n))));
    const d=g.getImageData(0,0,w,h);for(let k=0;k<d.data.length;k+=4){d.data[k]=d.data[k+1]=d.data[k+2]=0;const v=d.data[k+3];if(own){const t=m[k+3]/255;d.data[k+3]=Math.round(v*k0*t+solid(v)*(1-t));continue}if(!see){d.data[k+3]=solid(v);continue}const t=clamp((v-160)/56,0,1);d.data[k+3]=Math.round(v*k0*(1-t)+255*t)}
    g.putImageData(d,0,0);glassCache.set(poly,{key,c});return c;
  }
  // 一間房的遮擋圖排成一張（高的先放，一列一列排）；at[i]＝第 i 個遮擋在圖上的位置
  function glassAtlas(env,room,occ,owner,assetOf){
    const by=new Map((room.layers||[]).map(o=>[o.id,o])),at={},list=[],put=[];let w=0,h=0;
    occ.forEach((q,i)=>{const o=by.get(owner[i]);if(!o)return;const c=glassMask(env,o,assetOf(o.asset),q.p);list.push([c,i]);w=Math.max(w,c.width)});
    if(!list.length)return null;
    w=Math.max(w,900);let x=0,row=0;
    for(const [c,i] of list.sort((a,b)=>b[0].height-a[0].height||a[1]-b[1])){if(x&&x+c.width>w){h+=row+2;x=row=0}at[i]=[x,h];put.push([c,x,h]);x+=c.width+2;row=Math.max(row,c.height)}
    const canvas=env.canvas(w,h+row),g=canvas.getContext('2d');for(const [c,cx,cy] of put)g.drawImage(c,cx,cy);
    return {canvas,at};
  }
  // 把遮擋圖的路徑與位置寫進房間資料（欄位叫 glass 是因為最早只給玻璃用；atlas 是 null 就清掉）
  function setGlass(r,atlas,src){delete r.glass;r.occ.forEach((q,i)=>{if(atlas?.at[i])q.glass=atlas.at[i];else delete q.glass});if(atlas)r.glass=src;return r}
  // 自己描的一塊輪廓：接地線沿用它蓋到的那幾塊家具底部；沒有的話用這塊自己的下緣
  function drawnPart(poly,parts){
    const xs=poly.map(p=>p[0]),l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...poly.map(p=>p[1])),b=Math.max(...poly.map(p=>p[1])),at=new Map();
    for(const p of parts){if(!p.poly)continue;const X=p.poly.map(q=>q[0]),Y=p.poly.map(q=>q[1]);
      if(Math.min(...X)>r||Math.max(...X)<l||Math.min(...Y)>b||Math.max(...Y)<t)continue;
      for(const [x,y] of p.bot)if(x>=l&&x<=r)at.set(x,Math.max(y,at.get(x)??-Infinity))}
    const bot=[...at].sort((a,b)=>a[0]-b[0]);
    return {poly,bot:bot.length>=2?bot:[[l,b],[r,b]]};
  }
  // 一塊輪廓的下緣（下凸包）：桌子、椅子會連成腳到腳的線；由左到右，X 不重複
  function lowerEdge(poly){
    const at=new Map();for(const [x,y] of poly)at.set(x,Math.max(y,at.get(x)??-Infinity));
    const h=[];for(const q of [...at].sort((a,b)=>a[0]-b[0])){while(h.length>=2){const [a,b]=h.slice(-2);if((b[0]-a[0])*(q[1]-a[1])-(b[1]-a[1])*(q[0]-a[0])<0)break;h.pop()}h.push(q)}
    return h;
  }
  // 第 pi 塊的接地線（o.occLine 和 occPoly 同順序）：'own'＝這塊的下緣、陣列＝自己畫的；null＝跟整件家具
  function pieceLine(o,pi,poly){const l=o.occLine?.[pi];if(l==='own')return lowerEdge(poly);return l?.length>=2?l.map(n=>fromNorm(o,n).map(Math.round)).sort((a,b)=>a[0]-b[0]):null}
  // 依描好的每一塊各自算底座，塊和塊中間留空（正規化座標，給自訂碰撞當起點）
  function pieceBlocks(o,asset){
    const {r}=analyze(o,asset),out=[];if(!r)return out;
    for(const n of o.occPoly||[]){if(n.length<3)continue;
      const p=n.map(q=>fromNorm(o,q)),a=r.a.map((v,k)=>{const i=k%r.w;return v&&inPoly(p,(r.x0+i)*S+S/2,(r.y0+(k-i)/r.w)*S+S/2)?v:0}),set=new Set();
      for(const part of footprint({...r,a}))part.cells.forEach((v,k)=>{if(!v)return;const i=k%r.w,X=Math.floor((r.x0+i)*S/MK),Y=Math.floor((r.y0+(k-i)/r.w)*S/MK);if(X>=0&&Y>=0&&X<MW&&Y<MH)set.add(Y*MW+X)});
      for(const q of cellsToPolys([...set])){const t=simplifyLoop(q,MK*1.25);out.push((t.length>=3?t:q).map(w=>toNorm(o,w).map(v=>Math.round(v*10000)/10000)))}}
    return out;
  }
  // 自己描輪廓的起點：自動輪廓，點數減到拖得動（正規化座標，多邊形陣列）
  function autoOccPoly(o,asset){
    const ps=analyze(o,asset).parts.filter(p=>p.poly).map(p=>{let q=p.poly;for(let e=3;q.length>24&&e<40;e*=1.3)q=simplifyLoop(p.poly,e);return q.length>=3?q:p.poly});
    return (ps.length?ps:[corners(o)]).map(p=>p.map(q=>toNorm(o,q).map(n=>Math.round(n*10000)/10000)));
  }
  function occluders(o,asset){
    const mode=o.occ||'auto';if(mode==='none'||o.hidden)return [];
    const v=analyze(o,asset),out=[],holes=!hasGlass(o,asset),drawn=o.occPoly?.length?o.occPoly.flatMap((n,pi)=>{if(n.length<3||!v.r)return [];const w=n.map(q=>fromNorm(o,q).map(Math.round)),p=ownShape(v.sil,v.r,{clip:polyMask(w,v.r),holes});if(!p)return [];const line=pieceLine(o,pi,p);return [line?{poly:p,bot:line,line}:{...drawnPart(w,v.parts),poly:p}]}):null;
    for(const p of drawn||v.parts){if(!p.poly)continue;
      const occ={p:drawn||!holes?p.poly:p.own??=ownShape(p.sil,v.r)||p.poly,y:Math.round(Math.max(...p.bot.map(q=>q[1]))),obj:o.id,name:o.name};
      if(hasGlass(o,asset))occ.glass=1;
      if(mode==='front')occ.front=true;
      else if(p.line)occ.depth=p.line;
      else if(o.depthLine?.length>=2)occ.depth=o.depthLine.map(n=>fromNorm(o,n).map(Math.round)).sort((a,b)=>a[0]-b[0]);
      else{const d=[];for(let i=0;i<p.bot.length;i+=4)d.push(p.bot[i].map(Math.round));d.push(p.bot.at(-1).map(Math.round));occ.depth=d.filter((q,i,a)=>i===0||q[0]!==a[i-1][0])}
      out.push(occ)}
    return out;
  }

  /* ---------- 可走範圍 ---------- */
  function decode(rle){const m=new Uint8Array(MW*MH);let i=0,v=0;for(const n of rle.split(',').map(Number)){if(v)m.fill(1,i,i+n);i+=n;v^=1}return m}
  function encode(m){const out=[];let v=0,n=0;for(let k=0;k<m.length;k++){if(m[k]!==v){out.push(n);n=0;v^=1}n++}out.push(n);return out.join(',')}
  function floorMask(base,room){
    // 地板：底圖分頁改過四個角（room.quad）就用 quad；否則用原本房間的地板範圍 base.ground
    if(!room.quad&&base.ground)return decode(base.ground);
    const m=new Uint8Array(MW*MH);for(const k of polyCells(room.quad||base.quad))m[k]=1;return m;
  }
  function largest(m){const {lab,n,sizes}=label(m,MW,MH,false);if(n<=1)return m;let b=1;for(let i=2;i<=n;i++)if(sizes[i]>sizes[b])b=i;const o=new Uint8Array(m.length);for(let k=0;k<m.length;k++)o[k]=lab[k]===b?1:0;return o}
  function fillSmallHoles(m,max=40){const inv=new Uint8Array(m.length);for(let k=0;k<m.length;k++)inv[k]=m[k]?0:1;const {lab,n,sizes}=label(inv,MW,MH,false);const edge=new Set();
    for(let i=0;i<MW;i++){edge.add(lab[i]);edge.add(lab[(MH-1)*MW+i])}for(let j=0;j<MH;j++){edge.add(lab[j*MW]);edge.add(lab[j*MW+MW-1])}
    const o=m.slice();for(let k=0;k<m.length;k++){const l=lab[k];if(l&&!edge.has(l)&&sizes[l]<max)o[k]=1}return o}
  // 房間遮罩：地板 − 家具底座 ＋ 手畫通行 − 手畫阻擋
  function roomMask(base,room,assetOf){
    const m=floorMask(base,room);
    for(const o of room.layers||[]){const a=assetOf(o.asset);if(!a)continue;for(const k of blockCells(o,a))m[k]=0}
    for(const [polys,val] of [[room.collision?.walk||[],1],[room.collision?.solid||[],0]])for(const p of polys)for(const k of polyCells(p))m[k]=val;
    return largest(m);
  }

  /* ---------- 互動點與動畫跟著家具 ---------- */
  const PT={hot:[['x','y'],['ax','ay']],fx:null};
  function bindPoint(ref,o,p){return ref&&o?follow(ref,o,p).map(Math.round):p}
  function moveFx(f,ref,o){
    if(!ref||!o)return f;const g=clone(f),k=scaleOf(ref,o),P=p=>follow(ref,o,p);
    if(Number.isFinite(g.x)&&Number.isFinite(g.y)){
      if(g.t==='anim'){const c=P([g.x+g.w/2,g.y+g.h/2]);g.w=Math.round(g.w*k);g.h=Math.round(g.h*k);g.x=Math.round(c[0]-g.w/2);g.y=Math.round(c[1]-g.h/2);g.dw=g.w;g.dh=g.h;g.w=f.w;g.h=f.h}
      else{[g.x,g.y]=P([g.x,g.y]).map(Math.round)}
    }
    for(const s of ['rx','ry'])if(Number.isFinite(g[s]))g[s]=Math.round(g[s]*k);
    if(g.t==='glow'&&Number.isFinite(g.r))g.r=Math.round(g.r*k);
    if(Array.isArray(g.r)&&g.r.length===4){const c=[[g.r[0],g.r[1]],[g.r[2],g.r[1]],[g.r[2],g.r[3]],[g.r[0],g.r[3]]].map(P),xs=c.map(q=>q[0]),ys=c.map(q=>q[1]);
      if(g.t==='sway'){const dx=P([g.r[0],g.r[1]])[0]-g.r[0],dy=P([g.r[0],g.r[1]])[1]-g.r[1];g.r=[g.r[0]+dx,g.r[1]+dy,g.r[2]+dx,g.r[3]+dy].map(Math.round);if(Number.isFinite(g.py))g.py=Math.round(g.py+dy)}
      else g.r=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)].map(Math.round)}
    if(Array.isArray(g.poly))g.poly=g.poly.map(p=>P(p).map(Math.round));
    if(Array.isArray(g.e))g.e=[...P([g.e[0],g.e[1]]).map(Math.round),Math.round(g.e[2]*k),Math.round(g.e[3]*k)];
    return g;
  }
  function fxCenter(f){if(Array.isArray(f.poly))return [f.poly.reduce((s,p)=>s+p[0],0)/f.poly.length,f.poly.reduce((s,p)=>s+p[1],0)/f.poly.length];
    if(Array.isArray(f.r)&&f.r.length===4)return [(f.r[0]+f.r[2])/2,(f.r[1]+f.r[3])/2];if(f.t==='anim')return [f.x+f.w/2,f.y+f.h/2];return [f.x,f.y]}
  const refOf=o=>({x:o.x,y:o.y,w:o.w,h:o.h,rotation:o.rotation,flipX:o.flipX,flipY:o.flipY,...(o.tiltX?{tiltX:o.tiltX}:{}),...(o.tiltY?{tiltY:o.tiltY}:{})});
  // 找包住某一點的家具（最上層、像素不透明優先）
  function objectAt(room,p,assetOf,{opaque=true}={}){
    const L=(room.layers||[]).filter(o=>!o.hidden);
    for(const o of [...L].reverse()){const a=assetOf(o.asset);if(!a)continue;const q=local(o,p),[l,t,r,b]=cropBox(o);if(q[0]<l||q[0]>r||q[1]<t||q[1]>b)continue;
      if(!opaque)return o;const u=q[0]/o.w+.5,v=q[1]/o.h+.5,[sx,sy,sw,sh]=a.rect,X=Math.floor(sx+u*sw),Y=Math.floor(sy+v*sh);if((a.pixels?.[(Y*a.pixelWidth+X)*4+3]||0)>40)return o}
    return null;
  }
  function autoBind(base,room,assetOf){
    const binds={hot:{},fx:{}};
    for(const h of base.hot||[]){const o=objectAt(room,[h.x,h.y],assetOf)||objectAt(room,[h.x,h.y],assetOf,{opaque:false});if(o)binds.hot[h.id]={obj:o.id,ref:refOf(o)}}
    (base.fx||[]).forEach((f,i)=>{const c=fxCenter(f),o=objectAt(room,c,assetOf)||objectAt(room,c,assetOf,{opaque:false});if(o)binds.fx[i]={obj:o.id,ref:refOf(o)}});
    return binds;
  }

  /* ---------- 屋頂尖角 ----------
     橫梁的尖頂在圖片上緣以上，另外存成 img/rooms/roof.webp（每個時段一列），畫房間時疊在上面。
     只有範本底圖（base.roof）有；換成自己的底圖的時段不畫。 */
  const ROOF={x:650,w:200,h:44};
  function roofOf(base,room){const per=room?.background?.periods||[];if(!base.roof||per[0])return null;const v=[0,1,2,3].map(p=>per[p]?0:1);return v.some(Boolean)?v:null}
  function drawRoof(g,im,roof,p,x=0,y=0){if(im&&roof?.[p])g.drawImage(im,0,p*ROOF.h,ROOF.w,ROOF.h,x+ROOF.x,y-ROOF.h,ROOF.w,ROOF.h)}

  /* ---------- 把場景烤成遊戲用的房間資料 ---------- */
  function bakeRoom(id,base,room,assetOf){
    const r=clone(base),objs=new Map((room.layers||[]).map(o=>[o.id,o]));
    if(room.quad)r.quad=clone(room.quad);
    const roof=roofOf(base,room);if(roof)r.roof=roof;else delete r.roof;
    r.mask=encode(roomMask(base,room,assetOf));
    const b=room.binds||{};
    // 綁定的互動點：bd.pts 是在家具上手動微調過的位置（正規化座標）
    for(const h of r.hot){const bd=b.hot?.[h.id],o=bd&&objs.get(bd.obj);if(o&&!o.hidden){
      [h.x,h.y]=bd.pts?.x?fromNorm(o,bd.pts.x).map(Math.round):bindPoint(bd.ref,o,[h.x,h.y]);
      // 站位在地上，不跟著紙板傾斜
      [h.ax,h.ay]=bd.pts?.a?fromNorm(flat(o),bd.pts.a).map(Math.round):bindPoint(bd.ref&&flat(bd.ref),flat(o),[h.ax,h.ay])}}
    // 特效：綁定的家具被刪掉或隱藏時，特效一起拿掉；points.fx[i] 是手動平移
    const fxIndex=[];
    r.fx=(r.fx||[]).map((f,i)=>{const bd=b.fx?.[i],o=bd&&objs.get(bd.obj);if(bd&&(!o||o.hidden))return null;let g=o?moveFx(f,bd.ref,o):f;const d=room.points?.fx?.[i];if(d&&(d.dx||d.dy))g=moveFx(g,{x:0,y:0,w:1,h:1,rotation:0},{x:d.dx||0,y:d.dy||0,w:1,h:1,rotation:0});fxIndex.push(i);return g}).filter(Boolean);
    const occOwner=[];r.occ=[];for(const o of room.layers||[]){const a=assetOf(o.asset);if(a)for(const q of occluders(o,a)){r.occ.push(q);occOwner.push(o.id)}}
    for(const a of room.add||[])r.occ.push(clone(a));
    // 手動位置（門、中心、未綁定的互動點、NPC、寵物）
    const p=room.points;
    if(p){if(p.center)r.center=p.center.slice();
      for(const [d,v] of Object.entries(p.doors||{}))if(r.doors[d])Object.assign(r.doors[d],v);
      for(const [hid,v] of Object.entries(p.hot||{})){const h=r.hot.find(x=>x.id===hid);if(h)Object.assign(h,v)}
      for(const [nid,v] of Object.entries(p.npc||{})){const n=r.npc.find(x=>x.id===nid);if(n)Object.assign(n,v)}
      for(const [nid,v] of Object.entries(p.pets||{})){const n=r.pets.find(x=>x.name===nid);if(n)Object.assign(n,v)}}
    for(const o of r.occ){delete o.obj}
    // 編輯器用：特效對回原始索引、遮擋屬於哪件家具（不會寫進 JSON）
    Object.defineProperty(r,'fxIndex',{value:fxIndex});Object.defineProperty(r,'occOwner',{value:occOwner});
    return r;
  }

  /* ---------- 人物：名冊與時間表 ----------
     actors[id] = {name, pet, builtin, spr, sprites{down,left,right,up}|{idle,walk,sleep}（上傳圖 id）, scale, speed, talk, shy, twitch, lines,
                   slots:[{days:'all'|'weekday'|'weekend', from, to（小時，可跨午夜）, room, mode:'stand'|'wander'|'route', x, y, dir, area, route:[[x,y,停秒]], loop:'loop'|'pingpong'}]} */
  const PEOPLE={luoluo:'珞珞',noreen:'諾琳',cc:'CC',plum:'大梅',guest1:'參觀者',guest2:'參觀者',guest3:'參觀者'};
  function defaultActors(base){const out={};
    for(const [rid,r] of Object.entries(base)){
      for(const n of r.npc||[])out[n.id]={name:PEOPLE[n.id]||n.id,builtin:true,spr:'c_'+n.id,scale:1,speed:70,talk:true,
        slots:[{days:'all',from:0,to:24,room:rid,mode:n.id==='luoluo'||n.id==='noreen'?'stand':'wander',x:n.x,y:n.y,dir:n.dir||'down'}]};
      for(const p of r.pets||[])out['pet_'+p.spr.replace(/^p_/,'')]={name:p.name,pet:true,spr:p.spr,scale:1,speed:65,talk:true,shy:p.name==='豆包',
        slots:[{days:'all',from:0,to:24,room:rid,mode:'wander',x:p.x,y:p.y,dir:'down'}]};
    }
    return out}
  const slotDay=(s,weekend)=>!s.days||s.days==='all'||s.days===(weekend?'weekend':'weekday');
  const inHours=(s,h)=>s.from<=s.to?h>=s.from&&h<s.to:h>=s.from||h<s.to;
  function slotAt(actor,h,weekend){return (actor.slots||[]).find(s=>slotDay(s,weekend)&&inHours(s,h))||null}
  function slotPos(s){if(s.mode==='route'&&s.route?.length)return s.route[0].slice(0,2);
    if(s.mode==='wander'&&s.area?.length>2)return [s.area.reduce((t,p)=>t+p[0],0)/s.area.length,s.area.reduce((t,p)=>t+p[1],0)/s.area.length];return [s.x,s.y]}
  // 同一種日子裡時段重疊（以半小時檢查）
  function slotOverlaps(actor){const out=[];for(const wk of [false,true])for(let h=0;h<24;h+=.5){const ss=(actor.slots||[]).filter(s=>slotDay(s,wk)&&inHours(s,h));if(ss.length>1)out.push([wk,h,ss])}return out}

  /* ---------- 節慶佈置：平常的房間＋差異 ----------
     diff.layers：平常的家具寫成 {ref:id,...改過的欄位}（del:1 表示節慶期間拿掉），新家具是完整物件。
     diff 沒提到的平常家具（節慶做好之後才加的）照樣出現，插在原本的前後位置。 */
  function festRoom(room,diff){const r=clone(room||{layers:[]});if(!diff)return r;
    const base=room?.layers||[],by=new Map(base.map(o=>[o.id,o])),seen=new Set(),out=[];
    for(const e of diff.layers||[]){if(e.ref){const o=by.get(e.ref);if(!o)continue;seen.add(e.ref);if(e.del)continue;const {ref,...p}=e;const x={...clone(o)};for(const [k,v] of Object.entries(clone(p)))if(v===null)delete x[k];else x[k]=v;out.push(x)}else out.push(clone(e))}
    base.forEach((o,i)=>{if(seen.has(o.id))return;let at=0;for(let j=i-1;j>=0;j--){const k=out.findIndex(x=>x.id===base[j].id);if(k>=0){at=k+1;break}}out.splice(at,0,clone(o))});
    r.layers=out;if(diff.lights)r.lights=clone(diff.lights);return r}
  function festDiff(room,work){const base=room?.layers||[],by=new Map(base.map(o=>[o.id,o])),ids=new Set((work.layers||[]).map(o=>o.id));let same=true;
    const layers=(work.layers||[]).map(o=>{const b=by.get(o.id);if(!b){same=false;return clone(o)}const e={ref:o.id};for(const k of new Set([...Object.keys(o),...Object.keys(b)]))if(k!=='id'&&JSON.stringify(o[k])!==JSON.stringify(b[k])){e[k]=o[k]===undefined?null:clone(o[k]);same=false}return e});
    for(const b of base)if(!ids.has(b.id)){layers.push({ref:b.id,del:1});same=false}
    if(same&&layers.map(e=>e.ref).join()!==base.map(o=>o.id).join())same=false;
    const d={};if(!same)d.layers=layers;if(JSON.stringify(work.lights||[])!==JSON.stringify(room?.lights||[]))d.lights=clone(work.lights||[]);return Object.keys(d).length?d:null}
  const MMDD=/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  const inDates=(ev,md)=>MMDD.test(ev.from||'')&&MMDD.test(ev.to||'')&&(ev.from<=ev.to?md>=ev.from&&md<=ev.to:md>=ev.from||md<=ev.to);
  // 今天（MM-DD，台北時間）要套用的節慶：日期內、開始日最早的那個
  function activeEvent(events,md){return Object.entries(events||{}).filter(([,e])=>!e.off&&inDates(e,md)).sort((a,b)=>a[1].from<b[1].from?-1:1)[0]?.[0]||null}
  // 節慶音樂：music['*'] 全館、music[房] 單間，節慶期間取代原本的曲子（含各時段）
  function festMusic(music,ev,rooms){const m=clone(music||{});if(!ev?.music)return m;m.rooms??={};for(const id of rooms){const s=ev.music[id]||ev.music['*'];if(s)m.rooms[id]={...(m.rooms[id]||{}),song:s,periods:[]}}return m}

  /* ---------- 圖片：底圖、家具、時段打光、局部光源 ---------- */
  const newCanvas=(w,h)=>{if(typeof document!=='undefined'){const c=document.createElement('canvas');c.width=w;c.height=h;return c}return require('@napi-rs/canvas').createCanvas(w,h)};
  // 傾斜的家具：先照平常的大小畫一張平的（兩倍解析度），再逐點換算成傾斜後的樣子（每點取 4 個樣本，邊緣才不會鋸齒）
  const warpCache=new Map();
  function warped(o,a,img){
    const src=img||a.image,key=tkey(o)+'|'+(o.opacity??1);let v=warpCache.get(key);if(v&&v.src===src)return v;
    const Q=Math.min(2,2048/Math.max(o.w,o.h)),[L,T,R,B]=cropBox(o),fw=Math.max(1,Math.ceil((R-L)*Q)),fh=Math.max(1,Math.ceil((B-T)*Q)),fc=newCanvas(fw,fh),fg=fc.getContext('2d'),[sx,sy,sw,sh]=a.rect,[l,t,r,b]=o.crop||[0,0,1,1];
    fg.imageSmoothingEnabled=true;fg.imageSmoothingQuality='high';fg.drawImage(src,sx+l*sw,sy+t*sh,(r-l)*sw,(b-t)*sh,0,0,fw,fh);const F=fg.getImageData(0,0,fw,fh).data,kx=fw/(R-L),ky=fh/(B-T);
    const bb=bounds(o),x0=Math.max(-W,Math.floor(bb[0])-1),y0=Math.max(-H,Math.floor(bb[1])-1),x1=Math.min(2*W,Math.ceil(bb[2])+1),y1=Math.min(2*H,Math.ceil(bb[3])+1),w=x1-x0,h=y1-y0;if(w<1||h<1)return null;
    const c=newCanvas(w,h),g=c.getContext('2d'),D=g.createImageData(w,h),O=D.data,M=tiltOf(o),rad=o.rotation*Math.PI/180,cs=Math.cos(rad),sn=Math.sin(rad),fx=o.flipX?-1:1,fy=o.flipY?-1:1;
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){let pr=0,pg=0,pb=0,pa=0;
      for(let n=0;n<4;n++){const dx=x0+i+(n&1?.75:.25)-o.x,dy=y0+j+(n&2?.75:.25)-o.y,q=untilt(o,[dx*cs+dy*sn,-dx*sn+dy*cs],M),u=(q[0]*fx-L)*kx-.5,v=(q[1]*fy-T)*ky-.5;
        if(u<=-1||v<=-1||u>=fw||v>=fh)continue;const X=Math.floor(u),Y=Math.floor(v),au=u-X,av=v-Y;
        for(let m=0;m<4;m++){const ix=X+(m&1),iy=Y+(m>>1);if(ix<0||iy<0||ix>=fw||iy>=fh)continue;const k=(iy*fw+ix)*4,e=(m&1?au:1-au)*(m>>1?av:1-av)*F[k+3];pr+=F[k]*e;pg+=F[k+1]*e;pb+=F[k+2]*e;pa+=e}}
      if(pa>0){const k=(j*w+i)*4;O[k]=pr/pa;O[k+1]=pg/pa;O[k+2]=pb/pa;O[k+3]=pa/4}}
    g.putImageData(D,0,0);v={src,c,x:x0,y:y0};if(warpCache.size>40)warpCache.delete(warpCache.keys().next().value);warpCache.set(key,v);return v;
  }
  function drawObject(g,o,a,img){if(o.hidden||(o.opacity??1)<=0||!a)return;
    if(tilted(o)){const v=warped(o,a,img);if(v){g.save();g.globalAlpha=o.opacity??1;g.drawImage(v.c,v.x,v.y);g.restore()}return}
    const [sx,sy,sw,sh]=a.rect,[l,t,r,b]=o.crop||[0,0,1,1];
    g.save();g.globalAlpha=o.opacity??1;g.translate(o.x,o.y);g.rotate(o.rotation*Math.PI/180);g.scale(o.flipX?-1:1,o.flipY?-1:1);
    g.drawImage(img||a.image,sx+l*sw,sy+t*sh,(r-l)*sw,(b-t)*sh,(l-.5)*o.w,(t-.5)*o.h,(r-l)*o.w,(b-t)*o.h);g.restore()}
  function drawBase(g,bg,tf){if(!bg)return;if(tf)g.drawImage(bg,tf.x,tf.y,tf.w,tf.h);else g.drawImage(bg,0,0,W,H)}
  // 盒狀模糊三次 ≈ 高斯（在 1/4 解析度上算，σ≈14px）
  function blurSmall(src,w,h,ch=3,radius=2){let a=Float32Array.from(src);const tmp=new Float32Array(a.length);
    for(let pass=0;pass<3;pass++){for(let j=0;j<h;j++)for(let c=0;c<ch;c++){let s=0;for(let i=-radius;i<=radius;i++)s+=a[(j*w+clamp(i,0,w-1))*ch+c];for(let i=0;i<w;i++){tmp[(j*w+i)*ch+c]=s/(2*radius+1);s+=a[(j*w+clamp(i+radius+1,0,w-1))*ch+c]-a[(j*w+clamp(i-radius,0,w-1))*ch+c]}}
      for(let i=0;i<w;i++)for(let c=0;c<ch;c++){let s=0;for(let j=-radius;j<=radius;j++)s+=tmp[(clamp(j,0,h-1)*w+i)*ch+c];for(let j=0;j<h;j++){a[(j*w+i)*ch+c]=s/(2*radius+1);s+=tmp[(clamp(j+radius+1,0,h-1)*w+i)*ch+c]-tmp[(clamp(j-radius,0,h-1)*w+i)*ch+c]}}}
    return a}
  function smallRGB(env,img,tf){const c=env.canvas(W/4,H/4),g=c.getContext('2d');g.scale(.25,.25);drawBase(g,img,tf);const d=g.getImageData(0,0,W/4,H/4).data,o=new Float32Array(W/4*H/4*3);for(let k=0,q=0;k<d.length;k+=4,q+=3){o[q]=d[k];o[q+1]=d[k+1];o[q+2]=d[k+2]}return o}
  // 只有白天底圖時：用原本白天→該時段的色調對應表（每個色版的直方圖對應）
  function lutFrom(D,T){const lut=[];for(let c=0;c<3;c++){const hd=new Float64Array(256),ht=new Float64Array(256);let n=0;for(let k=0;k<D.length;k+=4){if(D[k+3]<128)continue;hd[D[k+c]]++;ht[T[k+c]]++;n++}
      for(let i=1;i<256;i++){hd[i]+=hd[i-1];ht[i]+=ht[i-1]}const l=new Uint8Array(256);let j=0;for(let i=0;i<256;i++){while(j<255&&ht[j]<hd[i])j++;l[i]=j}lut.push(l)}return lut}
  function applyLut(d,lut){for(let k=0;k<d.length;k+=4){d[k]=lut[0][d[k]];d[k+1]=lut[1][d[k+1]];d[k+2]=lut[2][d[k+2]]}}
  /* 組出某時段的房間圖。
     base：{day 圖, periods:[null,圖,圖,圖], tint:true 表示其他時段只調色}；layers 用 assetOf 取素材。
     回傳畫布。 */
  function compose(env,{day,dayTf,periodImg,periodTf,lut,tintOnly},layers,assetOf,lights,period){
    const c=env.canvas(W,H),g=c.getContext('2d');drawBase(g,day,dayTf);
    if(!period){for(const o of layers)drawObject(g,o,assetOf(o.asset));drawLights(g,lights,0);return c}
    // 家具層（透明背景）
    const fc=env.canvas(W,H),fg=fc.getContext('2d');for(const o of layers)drawObject(fg,o,assetOf(o.asset));
    const F=fg.getImageData(0,0,W,H),B=g.getImageData(0,0,W,H);
    // 時段底圖
    const tc=env.canvas(W,H),tg=tc.getContext('2d');
    if(periodImg&&!tintOnly)drawBase(tg,periodImg,periodTf);else{drawBase(tg,day,dayTf)}
    const T=tg.getImageData(0,0,W,H);if((!periodImg||tintOnly)&&lut)applyLut(T.data,lut);
    // 逐點打光：家具顏色 × 模糊(時段)/模糊(白天)
    const tq=env.canvas(W,H);tq.getContext('2d').putImageData(T,0,0);
    const ds=blurSmall(smallRGB(env,day,dayTf),W/4,H/4),ts=blurSmall(smallRGB(env,tq,null),W/4,H/4);
    const out=g.createImageData(W,H),O=out.data,Fd=F.data,Td=T.data,Bd=B.data;
    for(let y=0;y<H;y++){const sy=Math.min(H/4-1,y>>2);for(let x=0;x<W;x++){const k=(y*W+x)*4,sx=Math.min(W/4-1,x>>2),q=(sy*W/4+sx)*3,a=Fd[k+3]/255;
      for(let c=0;c<3;c++){const r=clamp((ts[q+c]+4)/(ds[q+c]+4),0,2.5);O[k+c]=Fd[k+c]*r*a+Td[k+c]*(1-a)}
      O[k+3]=Math.max(Bd[k+3],Fd[k+3])}}
    g.putImageData(out,0,0);drawLights(g,lights,period);return c;
  }
  function drawLights(g,lights,period){for(const l of lights||[]){const s=(l.periods||[0,.55,1,.8])[period]??0;if(!s||!l.r)continue;const k=(l.strength??.7)*s,rgb=hex(l.color||'#ffd68c');
      const grd=g.createRadialGradient(l.x,l.y,0,l.x,l.y,l.r);grd.addColorStop(0,`rgba(${rgb},${.55*k})`);grd.addColorStop(.45,`rgba(${rgb},${.22*k})`);grd.addColorStop(1,`rgba(${rgb},0)`);
      g.save();g.globalCompositeOperation='lighter';g.fillStyle=grd;g.beginPath();g.ellipse(l.x,l.y,l.r,l.r*(l.flat??.55),0,0,Math.PI*2);g.fill();g.restore()}}
  function hex(h){const m=/^#?([0-9a-f]{6})$/i.exec(h||'');const n=m?parseInt(m[1],16):0xffd68c;return [(n>>16)&255,(n>>8)&255,n&255].join(',')}

  /* ---------- 綠幕去背、去掉房間外的底色 ---------- */
  function isGreenScreen(d,w,h){let g=0,n=0;const chk=k=>{n++;const r=d[k],G=d[k+1],b=d[k+2];if(G>150&&G-Math.max(r,b)>80)g++};
    for(let i=0;i<w;i+=4){chk(i*4);chk(((h-1)*w+i)*4)}for(let j=0;j<h;j+=4){chk(j*w*4);chk((j*w+w-1)*4)}return g/n>.5}
  function chromaKey(d){for(let k=0;k<d.length;k+=4){const r=d[k],g=d[k+1],b=d[k+2],m=Math.max(r,b),e=g-m;
      if(e>30){const a=clamp(1-(e-30)/70,0,1);d[k+3]=Math.round(d[k+3]*a);d[k+1]=Math.min(g,m+10)}else if(e>0)d[k+1]=Math.min(g,m+e*.5)}}
  function trimBox(d,w,h,th=10){let x0=w,y0=h,x1=-1,y1=-1;for(let j=0;j<h;j++)for(let i=0;i<w;i++)if(d[(j*w+i)*4+3]>th){if(i<x0)x0=i;if(i>x1)x1=i;if(j<y0)y0=j;if(j>y1)y1=j}return x1<0?null:[x0,y0,x1-x0+1,y1-y0+1]}
  function knockOutside(d,w,h){
    // 與四角同色、從邊緣連過來的區域改成透明（房間圖接在一起時才不會有方框）
    const px=k=>[d[k],d[k+1],d[k+2]],cs=[0,(w-1)*4,(h-1)*w*4,((h-1)*w+w-1)*4].map(px),bg=[0,1,2].map(c=>median(cs.map(p=>p[c])));
    const seen=new Uint8Array(w*h),st=[];const ok=q=>Math.max(Math.abs(d[q*4]-bg[0]),Math.abs(d[q*4+1]-bg[1]),Math.abs(d[q*4+2]-bg[2]))<16;
    for(let i=0;i<w;i++)st.push(i,(h-1)*w+i);for(let j=0;j<h;j++)st.push(j*w,j*w+w-1);
    while(st.length){const q=st.pop();if(seen[q]||!ok(q))continue;seen[q]=1;d[q*4+3]=0;const i=q%w,j=(q-i)/w;if(i>0)st.push(q-1);if(i<w-1)st.push(q+1);if(j>0)st.push(q-w);if(j<h-1)st.push(q+w)}
    return bg;
  }

  return {W,H,MK,MW,MH,S,PERIODS,ROOF,roofOf,drawRoof,TILT,tilted,flat,clone,clamp,uid,local,world,toNorm,fromNorm,corners,bounds,cropBox,follow,refOf,rasterAlpha,footprint,analyze,blockCells,autoPoly,autoOccPoly,pieceBlocks,occluders,hasGlass,GLASS_SEE,glassMask,glassAtlas,setGlass,
    defaultActors,slotAt,slotPos,slotOverlaps,inHours,slotDay,PEOPLE,festRoom,festDiff,activeEvent,inDates,festMusic,MMDD,
    decode,encode,cellsToPolys,floorMask,roomMask,polyCells,inPoly,hull,objectAt,autoBind,fxCenter,moveFx,bindPoint,bakeRoom,drawObject,drawBase,compose,drawLights,lutFrom,applyLut,
    isGreenScreen,chromaKey,trimBox,knockOutside,label,dilate,erode};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=MuseumSceneCore;
