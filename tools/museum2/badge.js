/* ---------- 🪪 館員工作證 ----------
   資料是主網站的 museum-crew.json（內容在伍輪後台「🪪 館員證」編輯，等級和收藏數自動算）；卡片畫法在 badge_card.js（和主網站同一份）。
   哪個展品、哪個角色會打開，還有像素風或復古風，看 BADGE_CFG（編輯器設定，badge_core.js）。 */
const BADGE=(()=>{
  const C=MuseumBadge.full(BADGE_CFG);let root=null,L=null,loading=null;
  const mk=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n};
  const load=()=>loading||(loading=fetch(SITE+'museum-crew.json',{cache:'no-cache'}).then(r=>r.ok?r.json():Promise.reject()).then(j=>{if(!Array.isArray(j))throw 0;L=j}).catch(()=>{loading=null}));
  function build(){
    root=mk('div','ticket bdg');root.id='badge';root.hidden=true;root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-labelledby','bdg-h');
    root.innerHTML=`<section class="ticket-sheet bdg-sheet"><header class="ticket-head"><div><h2 id="bdg-h">🪪 館員工作證</h2><p>點一下卡片就會翻面。</p></div><button class="ticket-close" type="button" aria-label="關閉工作證">×</button></header><div class="bdg-in"></div></section>`;
    (document.getElementById('stage')||document.body).appendChild(root);
    root.querySelector('.ticket-close').onclick=close;root.addEventListener('pointerdown',e=>{if(e.target===root)close()})}
  function draw(who){const w=root.querySelector('.bdg-in');w.replaceChildren();
    const A=(L||[]).filter(d=>d&&d.n&&(who==='b'||d.k===who));
    for(const d of A)w.append(FWBadge.make(d,{base:SITE,px:C.style==='px',go:openSite}));
    if(A.length)return;
    const p=mk('p','gn-load',L?'這張工作證還在製作中。':'正在找工作證…');p.setAttribute('role','status');w.append(p);
    if(!L)load().then(()=>{if(root.hidden)return;if(L)return draw(who);p.textContent='讀不到工作證，請檢查網路後再試一次。';const b=mk('button','gn-re','再試一次');b.type='button';b.onclick=()=>draw(who);p.append(mk('br'),b)})}
  function open(who){if(!root)build();closeDlg();held.clear();JOY=null;DRAG=null;P.path=[];pendingAct=null;idle(P);root.hidden=false;draw(who);root.querySelector('.ticket-close').focus()}
  function close(){if(!root||root.hidden)return;root.hidden=true;cv.focus()}
  function key(e){if(e.code==='Escape'){e.preventDefault();close();return}
    if(e.code==='Tab'){const F=[...root.querySelectorAll('button,a')].filter(x=>!x.closest('[inert]')),n=F.length,c=document.activeElement;
      if(e.shiftKey&&(c===F[0]||!root.contains(c))){e.preventDefault();F[n-1].focus()}else if(!e.shiftKey&&(c===F[n-1]||!root.contains(c))){e.preventDefault();F[0].focus()}}}
  return {open,close,key,hot:(room,id)=>C.hot[room+'.'+id]||'',npc:id=>C.npc[id]||'',isOpen:()=>!!root&&!root.hidden};
})();
