/* ---------- 🤖 自動化控制室（2F 實驗室的雙螢幕電腦） ----------
   資料是主網站的 museum-bots.json（fifth_wheel_v2 的 tools/phase6/gen_site.py 產生），網站資料更新時會跟著更新：
     {at, bots:[{id, e(圖示), n(名字), when(多久跑一次), x(做什麼), flow:[輸入, 處理, 輸出], h(該多久跑一次，小時), last(上次時間)}]}
   燈號：綠＝在該跑的時間內有動靜；黃＝超過兩倍時間沒動靜；灰＝紀錄在私人 repo，網站看不到，只顯示排程。
   要多一台：在 gen_site.py 的 _bots() 加一筆，這裡不用改。 */
const BOTS=(()=>{
  let root=null,D=null,loading=null,sel=0;
  const q=s=>root.querySelector(s);
  const mk=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n};
  function load(){return loading||(loading=fetch(SITE+'museum-bots.json',{cache:'no-cache'}).then(r=>r.ok?r.json():Promise.reject()).then(j=>{if(!Array.isArray(j?.bots)||!j.bots.length)throw 0;D=j}).catch(()=>{loading=null}))}
  // 上次時間可能只有日期（YYYY-MM-DD，當成台北那天的中午），也可能有時間
  const when=s=>{if(!s)return NaN;return Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(s)?s+'T12:00:00+08:00':s)};
  function lamp(b,now=Date.now()){const t=when(b.last);if(!b.h||!Number.isFinite(t))return 'off';return now-t<=b.h*2*3600e3?'ok':'late'}
  function ago(s,now=Date.now()){const t=when(s);if(!Number.isFinite(t))return '';const m=Math.max(0,Math.round((now-t)/60e3));
    if(/^\d{4}-\d{2}-\d{2}$/.test(s)){const d=Math.round(m/1440);return d<1?'今天':d===1?'昨天':`${d} 天前`}
    return m<1?'剛剛':m<60?`${m} 分鐘前`:m<1440?`${Math.round(m/60)} 小時前`:`${Math.round(m/1440)} 天前`}
  const LAMP={ok:'運轉正常',late:'有一陣子沒動靜了',off:'紀錄在後台，這裡看不到'};
  function build(){
    root=mk('div','ticket bt');root.id='bots';root.hidden=true;
    root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-labelledby','bt-h');
    root.innerHTML=`<section class="ticket-sheet bt-sheet">
      <header class="bt-head"><div><small>2F 實驗室</small><h2 id="bt-h">🤖 自動化控制室</h2></div><button class="ticket-close" type="button" data-bt="x" aria-label="關閉自動化控制室">×</button></header>
      <p class="bt-intro">這些小機器人每天替伍輪跑腿。點一台看它在做什麼。</p>
      <div class="bt-wall" id="bt-wall"></div>
      <div class="bt-card" id="bt-card" aria-live="polite"></div>
    </section>`;
    (document.getElementById('stage')||document.body).appendChild(root);
    root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.bt==='x')close();else if(b.dataset.bt==='re')start();else if(b.dataset.i!=null)pick(+b.dataset.i)});
    root.addEventListener('pointerdown',e=>{if(e.target===root)close()});
  }
  function wall(){const w=q('#bt-wall');w.replaceChildren();D.bots.forEach((b,i)=>{const m=mk('button','bt-m');m.type='button';m.dataset.i=i;m.setAttribute('aria-pressed',String(i===sel));
    const l=lamp(b);m.append(mk('i','bt-lamp '+l),mk('span','bt-e',b.e||'🤖'),mk('b','',b.n));m.title=`${b.n}：${LAMP[l]}`;w.append(m)})}
  function card(){const b=D.bots[sel],c=q('#bt-card');c.replaceChildren();if(!b)return;const l=lamp(b);
    const h=mk('h3','',`${b.e||'🤖'} ${b.n}`),st=mk('p','bt-st '+l);st.append(mk('i','bt-lamp '+l),document.createTextNode(LAMP[l]+(b.last?`・上次 ${ago(b.last)}`:'')));
    c.append(h,st,mk('p','bt-x',b.x||''),mk('p','bt-when','⏰ '+(b.when||'')));
    if(Array.isArray(b.flow)&&b.flow.length){const f=mk('ol','bt-flow');b.flow.forEach(s=>f.append(mk('li','',s)));c.append(f)}}
  function pick(i){sel=i;root.querySelectorAll('.bt-m').forEach((m,k)=>m.setAttribute('aria-pressed',String(k===i)));card()}
  function start(){const w=q('#bt-wall'),c=q('#bt-card');if(D){if(sel>=D.bots.length)sel=0;wall();card();return}
    w.replaceChildren(mk('p','bt-load','正在開機…'));c.replaceChildren();
    load().then(()=>{if(root.hidden)return;if(D){start();q('.bt-m')?.focus();return}
      const p=mk('p','bt-load','控制室連不上主機，請檢查網路後再試一次。'),r=mk('button','bt-re','再試一次');r.type='button';r.dataset.bt='re';w.replaceChildren(p,r);r.focus()})}
  function open(){if(!root)build();closeDlg();held.clear();JOY=null;DRAG=null;P.path=[];pendingAct=null;idle(P);root.hidden=false;start();(D?q('.bt-m'):q('[data-bt="x"]')).focus()}
  function close(){if(!root||root.hidden)return;root.hidden=true;cv.focus()}
  function kbd(e){if(e.code==='Escape'){e.preventDefault();close();return}
    if(D&&(e.code==='ArrowRight'||e.code==='ArrowLeft')){e.preventDefault();const n=D.bots.length;pick((sel+(e.code==='ArrowRight'?1:n-1))%n);q(`.bt-m[data-i="${sel}"]`)?.focus();return}
    if(e.code==='Tab'){const L=[...root.querySelectorAll('button:not([disabled])')],n=L.length,c=document.activeElement;
      if(e.shiftKey&&(c===L[0]||!root.contains(c))){e.preventDefault();L[n-1].focus()}else if(!e.shiftKey&&(c===L[n-1]||!root.contains(c))){e.preventDefault();L[0].focus()}}}
  // lamp、ago：測試用
  return {open,close,key:kbd,isOpen:()=>!!root&&!root.hidden,lamp,ago};
})();
