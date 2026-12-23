/* ---------- 🎨 像素塗鴉板（2F 創作工坊的畫架）＋觀眾創作牆（像素畫廊） ----------
   訪客在 16×16 或 32×32 的格子用 16 色畫小圖，送到 fw-live Worker 的 /api/doodle。
   投稿先進「待審」，館員在網站後台「🎨 塗鴉審核」核准後，才會出現在觀眾創作牆（GET /api/doodle）。
   圖只存色票編號（每格一個 0～f 字元）；畫到一半的草稿存在這台瀏覽器（fw-museum-doodle）。 */
const DD=(()=>{
  const API='https://fw-live.cheryl-hsieh-1030.workers.dev/api/doodle',KEY='fw-museum-doodle',VKEY='fw-dd-v';
  const PAL=['#f4f4f4','#1a1c2c','#5d275d','#b13e53','#ef7d57','#ffcd75','#a7f070','#38b764','#257179','#29366f','#3b5dc9','#41a6f6','#73eff7','#94b0c2','#566c86','#333c57'];
  const PN=['白','墨黑','葡萄紫','莓果紅','橘','奶油黃','嫩綠','草綠','青綠','深藍','藍','天藍','水藍','霧灰','石板灰','夜灰'];
  const TOOLS=[['pen','✏️','畫筆'],['era','🧽','橡皮擦'],['fill','🪣','填滿'],['pick','💧','吸色']];
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let root=null,cvs=null,g=null,W=16,px='',tool='pen',col=1,undo=[],wall=null,sending=false,down=null;
  const blank=w=>'0'.repeat(w*w);
  const q=s=>root.querySelector(s);
  function load(){try{const d=JSON.parse(localStorage.getItem(KEY)||'null');if(d&&(d.w===16||d.w===32)&&typeof d.px==='string'&&d.px.length===d.w*d.w&&/^[0-9a-f]+$/.test(d.px))return d}catch(e){}return null}
  function keep(){try{localStorage.setItem(KEY,JSON.stringify({w:W,px,nick:q('#dd-nick').value,t:q('#dd-t').value}))}catch(e){}}
  function devId(){try{let v=localStorage.getItem(VKEY);if(!/^[a-z0-9]{16,40}$/.test(v||'')){v=Array.from({length:24},()=>'abcdefghijklmnopqrstuvwxyz0123456789'[Math.random()*36|0]).join('');localStorage.setItem(VKEY,v)}return v}catch(e){return ''}}
  function build(){
    root=document.createElement('div');root.className='ticket dd';root.id='doodle';root.hidden=true;
    root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-labelledby','dd-h');
    root.innerHTML=`<section class="ticket-sheet dd-sheet">
      <header class="ticket-head"><div><h2 id="dd-h">🎨 像素塗鴉板</h2><p>畫一張小小的像素畫，館員看過後會掛上觀眾創作牆。</p></div><button class="ticket-close" type="button" data-dd="x" aria-label="關閉塗鴉板">×</button></header>
      <nav class="dd-tabs"><button type="button" data-dd="m-draw">✏️ 畫一張</button><button type="button" data-dd="m-wall">🖼 觀眾創作牆</button></nav>
      <div class="dd-draw">
        <div class="dd-cvwrap"><canvas id="dd-cv" width="512" height="512" role="img" aria-label="像素畫布"></canvas></div>
        <div class="dd-side ticket-form">
          <div class="dd-row"><span class="dd-lb">格子</span><button type="button" data-dd="w16">16×16</button><button type="button" data-dd="w32">32×32</button></div>
          <div class="dd-pal">${PAL.map((c,i)=>`<button type="button" data-c="${i}" title="${PN[i]}" aria-label="${PN[i]}" style="background:${c}"></button>`).join('')}</div>
          <div class="dd-row">${TOOLS.map(([k,e,n])=>`<button type="button" data-t="${k}">${e} ${n}</button>`).join('')}</div>
          <div class="dd-row"><button type="button" data-dd="undo">↶ 復原</button><button type="button" data-dd="clear">🗑 清空</button></div>
          <div class="ticket-field"><label for="dd-nick">你的暱稱</label><input id="dd-nick" maxlength="12" autocomplete="off" placeholder="匿名訪客"></div>
          <div class="ticket-field"><label for="dd-t">作品名稱（選填）</label><input id="dd-t" maxlength="20" autocomplete="off" placeholder="例如：打瞌睡的豆包"></div>
          <input class="dd-hp" id="dd-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
          <button type="button" class="ticket-download" data-dd="send">📮 送出投稿</button>
          <p class="dd-st" id="dd-st" role="status"></p>
          <p class="ticket-note">送出後要等館員審核才會公開，請不要畫不雅、攻擊別人或侵權的內容。同一台裝置每 10 分鐘可以投一張。草稿只存在這台瀏覽器。</p>
          <p class="ticket-note"><a href="https://luoluo1030.github.io/fifth_wheel_v2/privacy/" target="_blank" rel="noopener" style="color:inherit">隱私說明</a></p>
        </div>
      </div>
      <div class="dd-wall" hidden><p class="ticket-note" id="dd-wst">讀取中…</p><div class="dd-grid" id="dd-grid"></div></div>
    </section>`;
    (document.getElementById('stage')||document.body).appendChild(root);
    cvs=q('#dd-cv');g=cvs.getContext('2d');
    const d=load();W=d?d.w:16;px=d?d.px:blank(W);q('#dd-nick').value=d?.nick||'';q('#dd-t').value=d?.t||'';
    root.addEventListener('click',onClick);
    root.addEventListener('input',e=>{if(e.target.id==='dd-nick'||e.target.id==='dd-t')keep()});
    root.addEventListener('pointerdown',e=>{if(e.target===root)close()});
    cvs.addEventListener('pointerdown',e=>{e.preventDefault();cvs.setPointerCapture(e.pointerId);const c=cell(e);if(!c)return;
      if(tool==='pick'){col=parseInt(px[c[1]*W+c[0]],16);tool='pen';sync();return}
      snap();if(tool==='fill'){fill(c[0],c[1],col);draw();keep();return}down={id:e.pointerId,c};paint(c[0],c[1]);draw()});
    cvs.addEventListener('pointermove',e=>{if(!down||e.pointerId!==down.id)return;const c=cell(e);if(!c)return;line(down.c,c);down.c=c;draw()});
    const up=e=>{if(down&&e.pointerId===down.id){down=null;keep()}};
    cvs.addEventListener('pointerup',up);cvs.addEventListener('pointercancel',up);
  }
  function cell(e){const r=cvs.getBoundingClientRect();if(!r.width)return null;const x=Math.floor((e.clientX-r.left)/r.width*W),y=Math.floor((e.clientY-r.top)/r.height*W);return x>=0&&y>=0&&x<W&&y<W?[x,y]:null}
  const setPx=(i,v)=>{px=px.slice(0,i)+v+px.slice(i+1)};
  function paint(x,y){setPx(y*W+x,(tool==='era'?0:col).toString(16))}
  function line([x0,y0],[x1,y1]){const dx=Math.abs(x1-x0),dy=-Math.abs(y1-y0),sx=x0<x1?1:-1,sy=y0<y1?1:-1;let e=dx+dy;
    for(let n=0;n<200;n++){paint(x0,y0);if(x0===x1&&y0===y1)break;const e2=2*e;if(e2>=dy){e+=dy;x0+=sx}if(e2<=dx){e+=dx;y0+=sy}}}
  function fill(x,y,c){const a=px.split(''),from=a[y*W+x],to=c.toString(16);if(from===to)return;const st=[[x,y]];
    while(st.length){const [i,j]=st.pop();if(i<0||j<0||i>=W||j>=W||a[j*W+i]!==from)continue;a[j*W+i]=to;st.push([i+1,j],[i-1,j],[i,j+1],[i,j-1])}px=a.join('')}
  function snap(){undo.push(px);if(undo.length>40)undo.shift()}
  function draw(){const s=cvs.width/W;g.imageSmoothingEnabled=false;
    for(let i=0;i<W*W;i++){g.fillStyle=PAL[parseInt(px[i],16)];g.fillRect((i%W)*s,Math.floor(i/W)*s,s,s)}
    g.strokeStyle='rgba(60,45,35,.13)';g.lineWidth=1;g.beginPath();
    for(let i=1;i<W;i++){const p=Math.round(i*s)+.5;g.moveTo(p,0);g.lineTo(p,cvs.height);g.moveTo(0,p);g.lineTo(cvs.width,p)}g.stroke()}
  function sync(){
    for(const b of root.querySelectorAll('[data-c]'))b.setAttribute('aria-pressed',String(+b.dataset.c===col));
    for(const b of root.querySelectorAll('[data-t]'))b.setAttribute('aria-pressed',String(b.dataset.t===tool));
    for(const w of [16,32])q(`[data-dd="w${w}"]`).setAttribute('aria-pressed',String(W===w));
    q('[data-dd="undo"]').disabled=!undo.length}
  function msg(t,bad){const p=q('#dd-st');p.textContent=t;p.classList.toggle('bad',!!bad)}
  function mode(m){q('.dd-draw').hidden=m!=='draw';q('.dd-wall').hidden=m!=='wall';
    q('[data-dd="m-draw"]').setAttribute('aria-pressed',String(m==='draw'));q('[data-dd="m-wall"]').setAttribute('aria-pressed',String(m==='wall'));
    if(m==='wall')showWall();else{draw();sync()}}
  function thumb(it){const c=document.createElement('canvas');c.width=c.height=it.w;const x=c.getContext('2d');
    for(let i=0;i<it.w*it.w;i++){x.fillStyle=PAL[parseInt(it.px[i],16)]||PAL[0];x.fillRect(i%it.w,Math.floor(i/it.w),1,1)}return c}
  async function showWall(force){const st=q('#dd-wst'),grid=q('#dd-grid');
    if(!wall||force){st.textContent='讀取中…';grid.textContent='';
      try{const r=await fetch(API,{cache:'no-cache'});const d=r.ok?await r.json():null;if(!d)throw 0;wall=(d.wall||[]).filter(x=>x&&(x.w===16||x.w===32)&&typeof x.px==='string'&&x.px.length===x.w*x.w)}
      catch(e){st.textContent='創作牆暫時連不上，等一下再來看看。';return}}
    grid.textContent='';
    if(!wall.length){st.innerHTML='牆上還空空的，來當第一位掛上去的人吧！ <button type="button" data-dd="m-draw">✏️ 去畫一張</button>';return}
    st.textContent=`目前掛著 ${wall.length} 幅觀眾作品（館員審核後才會掛上來）。`;
    for(const it of wall){const f=document.createElement('figure');f.className='dd-fig';f.appendChild(thumb(it));
      const cap=document.createElement('figcaption');cap.innerHTML=(it.t?`<b>${esc(it.t)}</b>`:'')+`<span>${esc(it.nick||'匿名訪客')}</span>`;f.appendChild(cap);grid.appendChild(f)}}
  async function send(){if(sending)return;
    if(px.replace(/0/g,'').length<6){msg('畫布還幾乎是空白的，再多畫幾筆吧！',true);return}
    sending=true;const b=q('[data-dd="send"]');b.disabled=true;msg('送出中…');
    try{const r=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({w:W,px,nick:q('#dd-nick').value.trim(),t:q('#dd-t').value.trim(),v:devId(),website:q('#dd-hp').value})});
      const d=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(d.error||'送出失敗（'+r.status+'），等一下再試');
      stat('doodle');msg('📮 送出了！館員看過之後，就會掛上觀眾創作牆。');snap();px=blank(W);q('#dd-t').value='';keep();draw();sync()}
    catch(e){msg(e.message==='Failed to fetch'?'連不上伺服器，等一下再試':e.message,true)}
    finally{sending=false;b.disabled=false}}
  function onClick(e){const b=e.target.closest('button');if(!b||!root.contains(b))return;
    if(b.dataset.c!=null){col=+b.dataset.c;if(tool==='era'||tool==='pick')tool='pen';sync();return}
    if(b.dataset.t){tool=b.dataset.t;sync();return}
    const k=b.dataset.dd;
    if(k==='x')return close();
    if(k==='m-draw'||k==='m-wall')return mode(k.slice(2));
    if(k==='undo'){if(undo.length){px=undo.pop();draw();sync();keep()}return}
    if(k==='clear'){snap();px=blank(W);draw();sync();keep();return}
    if(k==='w16'||k==='w32'){const w=+k.slice(1);if(w===W)return;if(px.replace(/0/g,'').length&&!confirm('換格子大小會清空目前的畫，確定嗎？'))return;W=w;px=blank(W);undo=[];draw();sync();keep();return}
    if(k==='send')return send()}
  function open(m){if(!root)build();closeDlg();held.clear();JOY=null;DRAG=null;P.path=[];pendingAct=null;idle(P);
    root.hidden=false;msg('');mode(m||'draw');q('[data-dd="x"]').focus()}
  function close(){if(!root||root.hidden)return;root.hidden=true;down=null;keep();cv.focus()}
  function key(e){
    if(e.code==='Escape'){e.preventDefault();close();return}
    if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'&&!/INPUT/.test(e.target.tagName)){e.preventDefault();if(undo.length){px=undo.pop();draw();sync();keep()}return}
    if(e.code==='Tab'){const items=[...root.querySelectorAll('button:not([disabled]),input:not([disabled]):not(.dd-hp)')].filter(x=>x.offsetParent!==null),n=items.length;if(!n)return;
      if(e.shiftKey&&(document.activeElement===items[0]||!root.contains(document.activeElement))){e.preventDefault();items[n-1].focus()}
      else if(!e.shiftKey&&(document.activeElement===items[n-1]||!root.contains(document.activeElement))){e.preventDefault();items[0].focus()}}}
  return {open,close,key,isOpen:()=>!!root&&!root.hidden};
})();
