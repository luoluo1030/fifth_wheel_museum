/* ---------- 📊 數據觀測站（2F 實驗室的數據看板） ----------
   資料是主網站的 museum-board.json（fifth_wheel_v2 的 tools/phase6/gen_board.py 產生），網站資料更新時會跟著更新，時間單位是分鐘。
   每次打開洗牌，一次一張，十張都看過才會重複；算不出來或已經不成立的那張會跳過。
   要多一張：FACTS 加一筆，回傳 null 就是跳過。sp 是講話的人，t 標題、s 說明、q 吐槽、c 圖表。 */
const BOARD=(()=>{
  const L='#2fae9f',N='#e07a4f',DIM='#2b4b59',MID='#4b7480',INK='#fff3dc',YEL='#e9b93a';
  let root=null,D=null,loading=null,deck=[],pos=-1;
  const q=s=>root.querySelector(s);
  const mk=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n};
  const hr=m=>{const h=m/60;return h>=10?Math.round(h).toLocaleString():String(+h.toFixed(1))};
  const days=m=>Math.floor(m/1440);
  const pct=(a,b)=>Math.round(100*a/b);
  function load(){return loading||(loading=fetch(SITE+'museum-board.json',{cache:'no-cache'}).then(r=>r.ok?r.json():Promise.reject()).then(j=>{if(!j?.l||!j.n)throw 0;D=j}).catch(()=>{loading=null}))}
  /* 圖表零件：svg 只畫形狀，文字都是一般的字，手機才看得清楚 */
  const svg=(w,h,body,cls='')=>{const d=mk('div','bd-svg '+cls);d.setAttribute('aria-hidden','true');d.innerHTML=`<svg viewBox="0 0 ${w} ${h}">${body}</svg>`;return d};
  function cells(groups,cols,w,h,gap,draw){let i=0,out='';for(const [n,c] of groups)for(let k=0;k<n;k++,i++)out+=draw((i%cols)*(w+gap),Math.floor(i/cols)*(h+gap),c);
    return svg(cols*(w+gap)-gap,Math.max(1,Math.ceil(i/cols))*(h+gap)-gap,out)}
  const box=(w,h)=>(x,y,c)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
  function legend(L){const d=mk('p','bd-leg');for(const [c,t] of L){const s=mk('span','',t),i=mk('i');i.style.background=c;s.prepend(i);d.append(s)}return d}
  function rows(L,draw){const d=mk('div','bd-rows');for(const r of L){const v=mk('div','bd-val');draw(v,r);d.append(mk('span','bd-nm',r[0]),v)}return d}
  const bars=(L,color,unit)=>{const max=Math.max(...L.map(r=>r[1]));return rows(L,(v,r)=>{const i=mk('i');i.style.cssText=`width:max(3px,calc((100% - 92px)*${(r[1]/max).toFixed(4)}));background:${color(r)}`;v.append(i,mk('b','',unit(r[1])))})};
  const side=(chart,big,txt,...more)=>{const d=mk('div','bd-side'),a=mk('div','bd-big');a.append(mk('strong','',big),mk('span','',txt),...more);d.append(chart,a);return d};
  // 兩圓面積照數量，重疊面積也照數量（用二分法找圓心距離）
  function venn(a,b,both){const R=100,r=R*Math.sqrt(b/a);const lens=d=>{if(d>=R+r)return 0;if(d<=Math.abs(R-r))return Math.PI*Math.min(R,r)**2;
      const x=(d*d+R*R-r*r)/(2*d),y=(d*d+r*r-R*R)/(2*d);return R*R*Math.acos(x/R)-x*Math.sqrt(R*R-x*x)+r*r*Math.acos(y/r)-y*Math.sqrt(r*r-y*y)};
    let lo=Math.abs(R-r),hi=R+r;const want=Math.PI*R*R*both/a;for(let i=0;i<40;i++){const m=(lo+hi)/2;lens(m)>want?lo=m:hi=m}
    const H=Math.max(R,r)*2;return svg(Math.max(R*2,R+lo+r),H,`<clipPath id="bd-cl"><circle cx="${R}" cy="${H/2}" r="${R}"/></clipPath><circle cx="${R}" cy="${H/2}" r="${R}" fill="${L}"/><circle cx="${R+lo}" cy="${H/2}" r="${r}" fill="${N}"/><circle cx="${R+lo}" cy="${H/2}" r="${r}" fill="${INK}" clip-path="url(#bd-cl)"/>`,'bd-venn')}
  const clock=()=>svg(100,100,`<circle cx="50" cy="50" r="50" fill="${DIM}"/>${Array.from({length:12},(_,i)=>`<circle cx="${50+41*Math.sin(i*Math.PI/6)}" cy="${50-41*Math.cos(i*Math.PI/6)}" r="1.6" fill="#a9c0c4"/>`).join('')}<path d="M50 50L50 1A49 49 0 0 1 ${50+49*Math.sin(Math.PI/30)} ${50-49*Math.cos(Math.PI/30)}Z" fill="${N}"/><circle cx="50" cy="50" r="3" fill="${INK}"/>`);
  function pic(n,cls){const i=new Image();i.src=sprSrc(n,0);i.alt='';i.className=cls||'';return i}

  const FACTS=[
    ()=>{const m=D.l.m+D.n.m,d=days(m),a=Math.min(d,Math.round(D.l.m/1440)),end=new Date(Date.UTC(2025,0,d)),y=end.getUTCFullYear()-2025;if(d<2)return null;
      const when=`${end.getUTCMonth()+1} 月 ${end.getUTCDate()} 日`,c=mk('div');c.append(cells([[a,L],[d-a,N]],41,10,10,3,box(10,10)),legend([[L,`珞珞 ${a} 天`],[N,`諾琳 ${d-a} 天`]]));
      return {sp:'c_luoluo',t:`兩人加起來，玩了 ${d} 天沒關機`,s:`合計 ${hr(m)} 小時，一格等於 24 小時`,q:y===1?`從元旦連續玩，要玩到隔年 ${when}才會停。`:y?`從元旦連續玩，要玩到第 ${y+1} 年的 ${when}才會停。`:`從元旦連續玩，要玩到 ${when}才會停。`,c}},
    ()=>{const {c:n,z}=D.l;if(!z)return null;
      return {sp:'c_luoluo',t:`珞珞的 ${n} 款遊戲，有 ${z} 款沒開過`,s:'一格是一款遊戲',q:'不是沒有要玩，是在等它們熟成。',c:side(cells([[n-z,L],[z,DIM]],32,10,10,3,box(10,10)),pct(z,n)+'%','還沒拆封',legend([[L,`玩過 ${n-z} 款`],[DIM,`沒開過 ${z} 款`]]))}},
    ()=>{const [n,z]=D.sim||[];if(!z)return null;const cart=(x,y,c)=>box(18,20)(x,y,c)+`<rect x="${x+4}" y="${y+4}" width="10" height="8" fill="${c===L?INK:'#122f3d'}"/>`;
      return {sp:'c_luoluo',t:`模擬器擔當，還有 ${z} 款模擬器沒模擬`,s:`珞珞擁有 ${n} 款模擬遊戲，一片卡帶是一款`,q:'目前最熟練的是「模擬自己有在玩」。',c:side(cells([[n-z,L],[z,DIM]],18,18,20,6,cart),String(z),'款還在架上',legend([[L,`開過 ${n-z} 款`],[DIM,`沒開過 ${z} 款`]]))}},
    ()=>{const P=D.para;if(!P||days(P.m)<2)return null;const c=mk('div','bd-para'),f=mk('div','bd-chute');
      f.append(svg(100,92,`<path d="M4 50A46 46 0 0 1 96 50Z" fill="${N}"/><path d="M4 50L50 92L96 50M34 50L50 92L66 50" fill="none" stroke="${INK}" stroke-width="1.6"/>`),pic('c_luoluo'));c.append(bars(P.top,r=>P.g.includes(r[0])?L:MID,m=>`${hr(m)} 小時`),f);
      return {sp:'c_noreen',t:`珞珞有 ${days(P.m)} 天的人生都在跳傘`,s:`珞珞遊玩時數前 ${P.top.length} 名，${P.g.join(' 加 ')} 共 ${hr(P.m)} 小時`,q:'落地那幾分鐘不算，因為通常活不到那麼久。',c}},
    ()=>{const M=D.mj;if(!M)return null;const R=[['雀魂',M.m,1],...(M.o?[['其他麻將',M.o,1]]:[]),...M.top];let u=50;while(M.m/60/u>24)u*=2;const max=Math.max(...R.map(r=>r[1]))/60/u,w=16;
      const tiles=(v,r)=>{const n=r[1]/60/u,c=r[2]?N:MID;let s='';for(let i=0;i<n;i++){const k=Math.min(1,n-i),x=i*(w+2);s+=`<rect x="${x}" width="${w*k}" height="22" fill="${INK}"/><rect x="${x}" y="19" width="${w*k}" height="3" fill="${c}"/>`+(k>.75?`<circle cx="${x+w/2}" cy="9.5" r="4" fill="${c}"/>`:'')}
        const g=svg(+(n*(w+2)).toFixed(2),22,s);g.style.width=`calc((100% - 92px)*${(n/max).toFixed(4)})`;v.append(g,mk('b','',`${hr(r[1])} 小時`))};
      return {sp:'c_noreen',t:`諾琳有 ${pct(M.m,D.n.m)}% 的遊戲時間都在打雀魂`,s:`一張牌等於 ${u} 小時`,q:M.o?`再加上其他麻將遊戲，光是打牌就 ${hr(M.m+M.o)} 小時。大狼其實是雀士。`:'大狼其實是雀士。',c:rows(R,tiles)}},
    ()=>{const [n,z]=D.both||[];if(!z)return null;
      return {sp:'c_noreen',t:`一起買了 ${n} 款，其中 ${z} 款一起沒開`,s:'圓的大小照遊戲數量畫',q:'這叫默契。',c:side(venn(D.l.c,D.n.c,n),String(z),'款兩個人都買了，也都沒開過',legend([[L,`只有珞珞有 ${D.l.c-n} 款`],[INK,`兩人都有 ${n} 款`],[N,`只有諾琳有 ${D.n.c-n} 款`]]))}},
    ()=>{const O=D.one;if(!O?.c)return null;const c=mk('div','bd-clocks'),names=[...O.g];while(names.length<Math.min(4,O.c))names.push('（名稱保密）');
      for(const n of names){const d=mk('div');d.append(clock(),mk('b','',n),mk('span','','1 分鐘'));c.append(d)}
      return {sp:'c_luoluo',t:`有 ${O.c} 款遊戲，珞珞只玩了 1 分鐘`,s:'一圈是 1 小時，橘色是實際玩的時間',q:'開場動畫可能都還沒播完。',c}},
    ()=>{const P=D.perf,g=P?.g||[],a=g[0],b=g[g.length-1];if(g.length<2||a[1]<b[1]*3)return null;
      return {sp:'c_luoluo',t:`珞珞成就全解的遊戲有 ${P.c} 款，付出不太平均`,s:'目前的總遊玩時數',q:`同樣是全成就，${a[0]} 玩的時間是 ${b[0]} 的 ${Math.round(a[1]/b[1]).toLocaleString()} 倍。`,c:bars(g,()=>L,m=>`${hr(m)} 小時`)}},
    ()=>{const P=D.card?.p||[],a=P[0]?.[1],b=P[P.length-1]?.[1];if(!b||a<b*2)return null;const col=i=>i===0?YEL:i===P.length-1?N:MID,max=Math.max(...P.map(p=>p[1])),cols=Math.max(24,Math.ceil(max/3));
      return {sp:'c_luoluo',t:`卡牌櫃裡，皮卡丘有 ${a} 筆`,s:`卡牌收藏共 ${D.card.c.toLocaleString()} 筆，一張小卡是一筆，照名稱裡的寶可夢計算`,q:`噴火龍 ${b} 筆，平均要跟 ${Math.round(a/b)} 隻皮卡丘搶一個位子。`,
        c:rows(P.map((p,i)=>[...p,i]),(v,r)=>{const k=Math.min(cols,r[1]),g=cells([[r[1],col(r[2])]],k,9,13,3,box(9,13));g.style.width=`calc((100% - 44px)*${((k*12-3)/(cols*12-3)).toFixed(4)})`;v.append(g,mk('b','',String(r[1])))})}},
    ()=>{const P=D.pet||[];if(P.length<2)return null;const top=P.reduce((a,b)=>b[2]>a[2]?b:a),c=mk('div','bd-pets'),kg=+P.reduce((s,p)=>s+p[2],0).toFixed(1);
      for(const p of P){const d=mk('div'),col=mk('div','bd-col');col.style.cssText=`height:${Math.round(150*p[2]/top[2])}px;background:${p===top?N:MID}`+(p===top?';color:#1b1410':'');col.append(mk('b','',p[2]+' kg'),mk('span','',p[0]));d.append(p[1]?pic(p[1]):mk('span','bd-paw','🐾'),col);c.append(d)}
      return {t:P.every(p=>p[1])?`${'零一兩三四五六七八九'[P.length]||P.length}隻貓加起來 ${kg} 公斤`:`${P.length} 隻毛孩加起來 ${kg} 公斤`,s:'體重（公斤），柱子高度照體重畫',q:`${top[0]}體重第一名，本喵表示那是毛。`,sp:top[1]||null,c}},
  ];
  function build(){
    root=mk('div','ticket bd');root.id='board';root.hidden=true;
    root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-labelledby','bd-h');
    root.innerHTML=`<section class="ticket-sheet bd-sheet">
      <header class="bd-head"><div><small>數據觀測站</small><h2 id="bd-h">買遊戲速度 ＞ 破關速度</h2></div><button class="ticket-close" type="button" data-bd="x" aria-label="關閉數據觀測站">×</button></header>
      <div class="bd-body" id="bd-body" aria-live="polite"></div>
      <footer class="bd-foot"><span id="bd-no"></span><button type="button" class="bd-next" data-bd="next">下一筆</button></footer>
    </section>`;
    (document.getElementById('stage')||document.body).appendChild(root);
    root.addEventListener('click',e=>{const k=e.target.closest('button')?.dataset.bd;if(k==='x')close();else if(k==='next')next();else if(k==='re')start()});
    root.addEventListener('pointerdown',e=>{if(e.target===root)close()});
  }
  function shuffle(n,last){const a=Array.from({length:n},(_,i)=>i);for(let i=n-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}if(n>1&&a[0]===last)a.push(a.shift());return a}
  function next(){if(!D)return;if(pos>=deck.length-1){deck=shuffle(FACTS.length,deck[pos]).filter(i=>FACTS[i]());pos=-1}pos++;show(deck[pos])}
  function show(i){const w=q('#bd-body');w.replaceChildren();const f=FACTS[i]?.();if(!f){w.append(mk('p','bd-load','觀測資料還在收集中。'));return}
    w.append(mk('h3','',f.t),mk('p','bd-sub',f.s));const c=mk('div','bd-chart');c.append(f.c);const s=mk('div','bd-say');if(f.sp)s.append(pic(f.sp));s.append(mk('p','',f.q));w.append(c,s);
    q('#bd-no').textContent=`第 ${pos+1}／${deck.length} 筆・數字會自動更新`;q('.bd-sheet').scrollTop=0}
  function start(){const b=q('.bd-next');b.disabled=!D;if(D){next();return}
    const w=q('#bd-body');w.replaceChildren(mk('p','bd-load','正在接收訊號…'));q('#bd-no').textContent='';
    load().then(()=>{if(root.hidden)return;if(D){start();if(!root.contains(document.activeElement)||document.activeElement===q('[data-bd="x"]'))q('.bd-next').focus();return}const p=mk('p','bd-load','讀不到觀測資料，請檢查網路後再試一次。'),r=mk('button','bd-next','再試一次');r.type='button';r.dataset.bd='re';p.append(r);w.replaceChildren(p)})}
  function open(){if(!root)build();closeDlg();held.clear();JOY=null;DRAG=null;P.path=[];pendingAct=null;idle(P);root.hidden=false;start();(D?q('.bd-next'):q('[data-bd="x"]')).focus()}
  function close(){if(!root||root.hidden)return;root.hidden=true;cv.focus()}
  function kbd(e){if(e.code==='Escape'){e.preventDefault();close();return}
    if(e.code==='ArrowRight'){e.preventDefault();if(!e.repeat)next();return}
    if(e.code==='Tab'){const L=[...root.querySelectorAll('button:not([disabled])')],n=L.length,c=document.activeElement;
      if(e.shiftKey&&(c===L[0]||!root.contains(c))){e.preventDefault();L[n-1].focus()}else if(!e.shiftKey&&(c===L[n-1]||!root.contains(c))){e.preventDefault();L[0].focus()}}}
  // facts：測試用，拿一份資料算出所有成立的張數
  return {open,close,next,key:kbd,isOpen:()=>!!root&&!root.hidden,facts:d=>{const o=D;D=d;try{return FACTS.map(f=>f())}finally{D=o}},show:i=>show(i)};
})();
