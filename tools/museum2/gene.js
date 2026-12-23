/* ---------- 🧪 興趣基因圖譜（2F 實驗室的鍊金台） ----------
   資料是主網站的 museum-gene.json（fifth_wheel_v2 的 tools/phase6/gen_gene.py 產生），網站資料更新時會跟著更新：
   el 元素（c 是數量，0 就顯示未解鎖）、pair 自動配對、egg 後台「🧪 基因彩蛋」寫的組合、gene 兩人的遊戲時數分布。
   挑兩個元素合成：先出彩蛋，再輪流出自動配對；都沒有就冒煙。發現過的組合存在 SV.gene。 */
const GENE=(()=>{
  const COL={game:'#5b8def',card:'#f2b43c',vinyl:'#8a6fd1',gear:'#6f8794',wear:'#e58fb0',song:'#e2725b',pet:'#f0a04b',kuso:'#9a6b43',toy:'#58b8a4',book:'#4f8f5b',film:'#c0504d'};
  const WHO={l:'珞珞',n:'諾琳'};
  const SMOKE=['噗。燒瓶冒出一團灰煙，裡面什麼都沒有。','兩個元素互看一眼，決定當朋友就好。','研究員在筆記本上寫下：「不建議再試一次。」','燒瓶咕嚕了一聲，打了個嗝。'];
  // 像素燒瓶：#＝玻璃框，o＝液體，.＝玻璃裡的空氣
  const FLASK=['    ######    ','    #....#    ','     #..#     ','     #..#     ','     #..#     ','    #....#    ','   #......#   ','  #oooooooo#  ',' #oooooooooo# ','#oooooooooooo#','#oooooooooooo#',' #oooooooooo# ','  ##########  '];
  let root=null,D=null,loading=null,A=null,B=null,busyT=0,res=null,turn={},who='both';
  const q=s=>root.querySelector(s),el=k=>D.el.find(e=>e.k===k);
  const mk=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n};
  const found=()=>Array.isArray(SV.gene)?SV.gene:(SV.gene=[]);
  const idx=k=>D.el.findIndex(e=>e.k===k),key=(a,b)=>idx(a)<idx(b)?a+'+'+b:b+'+'+a;
  function load(){return loading||(loading=fetch(SITE+'museum-gene.json',{cache:'no-cache'}).then(r=>r.ok?r.json():Promise.reject()).then(j=>{if(!Array.isArray(j?.el)||!j.pair||!Array.isArray(j.egg))throw 0;D=j}).catch(()=>{loading=null}))}
  // 這種組合所有的結果：彩蛋在前，自動配對在後
  const results=k=>[...D.egg.filter(e=>e.k===k),...(D.pair[k]||[])];
  function total(){const on=D.el.filter(e=>e.c).map(e=>e.k);return [...new Set([...D.egg.map(e=>e.k),...Object.keys(D.pair)])].filter(k=>k.split('+').every(x=>on.includes(x)))}
  function build(){
    root=mk('div','ticket gn');root.id='gene';root.hidden=true;
    root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-labelledby','gn-h');
    root.innerHTML=`<section class="ticket-sheet gn-sheet">
      <header class="ticket-head"><div><h2 id="gn-h">🧪 興趣基因圖譜</h2><p>挑兩個興趣丟進燒瓶，看看會合成什麼。</p></div><button class="ticket-close" type="button" data-gn="x" aria-label="關閉興趣基因圖譜">×</button></header>
      <nav class="dd-tabs"><button type="button" data-gn="m-mix">⚗️ 鍊金台</button><button type="button" data-gn="m-dna">🧬 兩人的基因</button></nav>
      <p class="gn-load" id="gn-load" role="status"></p>
      <div class="gn-mix" id="gn-mix" hidden>
        <div class="gn-lab"><div class="gn-row"><button type="button" class="gn-slot" data-gn="s-a"></button>
          <div class="gn-flask" id="gn-flask" aria-hidden="true"></div><button type="button" class="gn-slot" data-gn="s-b"></button></div>
          <button type="button" class="gn-go" data-gn="go">合成</button><div class="gn-res" id="gn-res" role="status"></div></div>
        <div class="gn-pick"><p class="gn-cnt" id="gn-cnt"></p><div class="gn-grid" id="gn-grid"></div></div>
      </div>
      <div class="gn-dna" id="gn-dna" hidden></div>
    </section>`;
    (document.getElementById('stage')||document.body).appendChild(root);
    q('#gn-flask').innerHTML=`<svg viewBox="0 0 14 13" shape-rendering="crispEdges">${FLASK.flatMap((r,y)=>[...r].map((c,x)=>c===' '?'':`<rect x="${x}" y="${y}" width="1.02" height="1.02" class="${c==='#'?'g':c==='o'?'q':'a'}"/>`)).join('')}</svg><i></i><i></i><i></i><i></i>`;
    root.addEventListener('click',onClick);
    root.addEventListener('pointerdown',e=>{if(e.target===root)close()});
  }
  function slot(b,k){b.replaceChildren();b.classList.toggle('on',!!k);const e=k&&el(k);b.style.setProperty('--c',e?COL[k]:'transparent');
    if(e){b.append(mk('span','',e.e),mk('b','',e.n));b.setAttribute('aria-label','拿掉'+e.n)}else{b.append(mk('span','','？'),mk('b','','選元素'));b.setAttribute('aria-label','還沒選元素')}b.disabled=!e||!!busyT}
  function grid(){const g=q('#gn-grid');
    if(!g.children.length)D.el.forEach((e,i)=>{const b=mk('button','gn-el');b.type='button';b.dataset.k=e.k;b.style.setProperty('--c',COL[e.k]||'#777');
      b.append(mk('small','',String(i+1)),mk('span','',e.c?e.e:'🔒'),mk('b','',e.n),mk('em','',e.c?`${e.c.toLocaleString()} ${e.u}`:'未解鎖'));
      if(!e.c){b.disabled=true;b.title='館長還沒放資料，補上之後會自動解鎖'}g.append(b)});
    for(const b of g.children){b.setAttribute('aria-pressed',String(b.dataset.k===A||b.dataset.k===B));b.disabled=!el(b.dataset.k).c||!!busyT}}
  function pic(it){if(!it.img)return null;const im=new Image();im.alt='';im.decoding='async';const u=SITE+it.img;im.onerror=()=>{im.onerror=()=>im.remove();im.src=u};im.src=u.replace(/\.(jpe?g|png)$/i,'_thumb_400w.webp');return im}
  function item(k,it){const d=mk('div','gn-it'),p=pic(it);d.style.setProperty('--c',COL[k]);d.append(p||mk('span','gn-ic',el(k).e),mk('b','',it.n));if(it.sub)d.append(mk('small','',it.sub));return d}
  function showRes(){const w=q('#gn-res');w.replaceChildren();if(!res)return;
    const [ka,kb]=res.k.split('+'),r=res.r;if(res.isNew)w.append(mk('span','gn-new','新發現！'));
    if(!r)w.append(mk('p','gn-x',res.smoke));
    else if(r.t){w.append(mk('h3','',r.t),mk('p','gn-x',r.x));if(WHO[r.who])w.append(mk('p','gn-by','記錄者：'+WHO[r.who]))}
    else{const row=mk('div','gn-pair');row.append(item(ka,r.a),mk('i','','＋'),item(kb,r.b));w.append(mk('h3','',r.w),row)}
    const act=mk('div','gn-act');for(const k of [ka,kb]){const e=el(k),b=mk('button','','去看'+e.n);b.type='button';b.dataset.go=e.r;act.append(b)}w.append(act)}
  function draw(){slot(q('[data-gn="s-a"]'),A);slot(q('[data-gn="s-b"]'),B);grid();showRes();
    const T=total(),n=T.filter(k=>found().includes(k)).length;q('#gn-cnt').textContent=`已發現 ${n}／${T.length} 種組合`+(n&&n===T.length?'，全部合成完了！':'');
    const go=q('[data-gn="go"]'),more=res?.r&&results(res.k).length>1;go.disabled=!A||!B||!!busyT||!!res&&!more;go.textContent=busyT?'合成中…':more?'再合成一次':'合成';
    const f=q('#gn-flask');f.classList.toggle('mix',!!busyT);f.classList.toggle('bad',!!res&&!res.r);f.style.setProperty('--a',A?COL[A]:'#4d7f79');f.style.setProperty('--b',B?COL[B]:A?COL[A]:'#4d7f79')}
  function pick(k){if(busyT)return;if(k===A){A=B;B=null}else if(k===B)B=null;else if(res||!A){if(res)B=null;A=k}else B=k;res=null;draw();if(A&&B)q('[data-gn="go"]').scrollIntoView({block:'nearest',behavior:RM?'auto':'smooth'})}
  function mix(){if(!A||!B||busyT)return;const k=key(A,B),L=results(k);res=null;
    const done=()=>{busyT=0;const i=turn[k]||0;turn[k]=i+1;const fresh=!!L.length&&!found().includes(k);if(fresh){found().push(k);save()}
      res={k,r:L.length?L[i%L.length]:null,isNew:fresh,smoke:pickRnd(SMOKE)};MuseumAudio.sfx(L.length?'chest':'step');if(root.hidden)return;draw();
      const r=q('#gn-res');r.scrollIntoView({block:'nearest'});const g=q('[data-gn="go"]');if(!g.disabled)g.focus({preventScroll:true});else q('#gn-grid button:not([disabled])')?.focus({preventScroll:true})};
    if(RM){done();return}busyT=setTimeout(done,1100);MuseumAudio.sfx('ding');draw()}
  /* 兩人的基因：比例是「遊戲時數花在這類遊戲的百分比」 */
  function dna(){const w=q('#gn-dna');w.replaceChildren();const G=D.gene,L=G?.l,N=G?.n;if(!L||!N){w.append(mk('p','gn-load','基因資料還在培養中。'));return}
    const tabs=mk('div','gn-who');for(const [k,n] of [['both','比一比'],['l','珞珞'],['n','諾琳']]){const b=mk('button','',n);b.type='button';b.dataset.who=k;b.setAttribute('aria-pressed',String(who===k));tabs.append(b)}w.append(tabs);
    const bar=(p,c,max)=>{const o=mk('span','gn-bar '+c),i=mk('i');i.style.width=p?`max(5px,calc((100% - 42px)*${(p/max).toFixed(3)}))`:'0';o.append(i,mk('b','',p+'%'));return o};
    if(who==='both'){const max=Math.max(1,...L.g.map(x=>x.p),...N.g.map(x=>x.p));
      const h=mk('div','gn-hd');h.append(mk('b','','珞珞'),mk('b','','諾琳'));w.append(h);const t=mk('div','gn-helix');
      G.names.forEach(([n,e],i)=>{const r=mk('div','gn-rung');r.style.setProperty('--i',i);const m=mk('span','gn-nm');m.append(mk('span','',e),mk('b','',n));r.append(bar(L.g[i].p,'l',max),m,bar(N.g[i].p,'n',max));t.append(r)});w.append(t);
      const d=L.g.map((x,i)=>[Math.abs(x.p-N.g[i].p),i]).sort((a,b)=>b[0]-a[0])[0][1],top=L.g[d].p>N.g[d].p?'珞珞':'諾琳';
      w.append(mk('p','gn-say',`差最多的基因是「${G.names[d][0]}」，${top}那邊特別強。`))}
    else{const X=G[who],max=Math.max(1,...X.g.map(x=>x.p));w.append(mk('p','gn-say',`${WHO[who]}的 ${X.c} 款遊戲，一共玩了 ${X.h.toLocaleString()} 小時。`));const t=mk('div','gn-solo');
      X.g.map((x,i)=>[x,i]).sort((a,b)=>b[0].p-a[0].p).forEach(([x,i])=>{const r=mk('div','gn-line'),m=mk('span','gn-nm');m.append(mk('span','',G.names[i][1]),mk('b','',G.names[i][0]));r.append(m,bar(x.p,who,max));if(x.top.length)r.append(mk('small','',x.top.map(([n,h])=>`${n} ${h.toLocaleString()} 小時`).join('・')));t.append(r)});w.append(t)}
    w.append(mk('p','ticket-note','比例是遊戲時數花在這類遊戲的百分比。一款遊戲可以同時屬於好幾類，所以加起來會超過 100%。'))}
  function mode(m){for(const k of ['mix','dna']){q(`[data-gn="m-${k}"]`).setAttribute('aria-pressed',String(m===k));q('#gn-'+k).hidden=!D||m!==k}
    if(!D){const p=q('#gn-load');p.hidden=false;p.textContent='正在加熱燒瓶…';load().then(()=>{if(D){if(!root.hidden)mode(m)}else{p.textContent='讀不到圖譜資料，請檢查網路後再試一次。';const b=mk('button','gn-re','再試一次');b.type='button';b.dataset.gn='m-'+m;p.append(' ',b)}});return}
    q('#gn-load').hidden=true;m==='mix'?draw():dna()}
  function onClick(e){const b=e.target.closest('button');if(!b||b.disabled)return;
    if(b.dataset.k)return pick(b.dataset.k);if(b.dataset.go)return openSite(b.dataset.go);
    if(b.dataset.who){who=b.dataset.who;dna();q(`[data-who="${who}"]`).focus();return}
    const k=b.dataset.gn;if(k==='x')return close();if(k==='go')return mix();if(k==='s-a'&&A)return pick(A);if(k==='s-b'&&B)return pick(B);if(k?.startsWith('m-'))return mode(k.slice(2))}
  function open(){if(!root)build();closeDlg();held.clear();JOY=null;DRAG=null;P.path=[];pendingAct=null;idle(P);root.hidden=false;mode('mix');q('[data-gn="x"]').focus()}
  function close(){if(!root||root.hidden)return;clearTimeout(busyT);busyT=0;root.hidden=true;cv.focus()}
  function kbd(e){if(e.code==='Escape'){e.preventDefault();close();return}
    if(e.code==='Tab'){const L=[...root.querySelectorAll('button:not([disabled])')].filter(x=>x.offsetParent!==null),n=L.length;if(!n)return;const c=document.activeElement;
      if(e.shiftKey&&(c===L[0]||!root.contains(c))){e.preventDefault();L[n-1].focus()}else if(!e.shiftKey&&(c===L[n-1]||!root.contains(c))){e.preventDefault();L[0].focus()}}}
  return {open,close,key:kbd,isOpen:()=>!!root&&!root.hidden};
})();
