/* 樓層導覽的畫面：遊戲和編輯器的「🧭 樓層導覽」分頁用同一份，預覽才會和遊戲一樣。
   v：{$,ROOMS,cfg,floor,selected,here,dest,preview,ST_ROOMS,stamped(id),img(id,r),onRoom(id),onStart()}
   房間位置、連線看 ROOMS 的 col、row、doors（由全館配置決定）。 */
const MuseumGuideView=(()=>{
  const el=(tag,cls,label)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(label!==undefined)e.textContent=label;return e};
  // 導覽上的名稱：改過用改過的；預留空房同名，後面加編號
  const plain=(v,id)=>v.cfg.rooms[id]?.name||v.ROOMS[id].name;
  const name=(v,id)=>v.ROOMS[id].floor+'F '+plain(v,id);
  const number=(v,id)=>v.ROOMS[id].reserved&&!v.cfg.rooms[id]?.name?' '+(v.ROOMS[id].col+1):'';
  const label=(v,id)=>plain(v,id)+number(v,id);
  const status=(v,id)=>id===v.here?'目前位置':v.ROOMS[id].reserved?'施工中':v.stamped(id)?'已蓋章':'未蓋章';
  // 走門找最短路線；電梯是唯一跨樓層的路。預留空房只當終點，除非沒有別條路
  function path(ROOMS,from,to,allowReserved=false){
    if(!ROOMS[from]||!ROOMS[to])return null;
    const paths=[[from]],seen=new Set([from]);
    for(let i=0;i<paths.length;i++){
      const p=paths[i],id=p[p.length-1];if(id===to)return p;
      const next=Object.values(ROOMS[id].doors).map(d=>d.to);if(id==='lobby')next.push('hall2');if(id==='hall2')next.push('lobby');
      for(const n of next)if(ROOMS[n]&&!seen.has(n)&&(allowReserved||!ROOMS[n].reserved||n===to)){seen.add(n);paths.push([...p,n])}}
    return allowReserved?null:path(ROOMS,from,to,true)}
  const VARS={main:'--g-main',mainText:'--g-main-text',paper:'--g-paper',ink:'--g-ink',map:'--g-map',route:'--g-route'};
  function head(v){const {$,cfg}=v;$('guide-header').textContent=cfg.head.title;$('guide-sub').textContent=cfg.head.sub;$('guide-f1-name').textContent=cfg.head.f1;$('guide-f2-name').textContent=cfg.head.f2;for(const [k,n] of Object.entries(VARS)){const st=$('guide').style;if(cfg.colors[k].toLowerCase()===MuseumPrint.GUIDE.colors[k])st.removeProperty?.(n);else st.setProperty?.(n,cfg.colors[k])}}
  function render(v){const {$,ROOMS,cfg,floor,selected,here,preview}=v;
    for(const f of [1,2]){const ids=v.ST_ROOMS.filter(id=>ROOMS[id].floor===f);$('guide-count'+f).textContent='印章 '+ids.filter(v.stamped).length+' / '+ids.length;$('guide-f'+f).setAttribute('aria-pressed',String(f===floor))}
    $('guide-map-label').textContent=floor+'F 平面圖';$('guide-map').innerHTML='';
    for(const [id,r] of Object.entries(ROOMS)){if(r.floor!==floor)continue;
      const state=id===here?'current':r.reserved?'reserved':v.stamped(id)?'stamped':'';
      const b=el('button','guide-room '+state+(r.doors.E?' east':'')+(r.doors.S?' south':'')+(preview.includes(id)&&id!==here?' route':''));
      b.id='guide-room-'+id;b.type='button';b.style.gridColumn=String(r.col+1);b.style.gridRow=String(r.row+1);b.setAttribute('aria-pressed',String(id===selected));
      b.append(el('span','',plain(v,id)+number(v,id)),el('small','',status(v,id)+(id==='lobby'||id==='hall2'?'・電梯':'')));
      b.onclick=()=>v.onRoom(id);$('guide-map').appendChild(b)}
    if(floor===2){const n=el('div','guide-void');n.style.gridColumn='2';n.style.gridRow='2';n.append(el('span','','中庭挑空'),el('small','','可俯瞰 1F'));$('guide-map').appendChild(n)}
    const r=ROOMS[selected],detail=$('guide-detail');detail.innerHTML='';
    const img=el('img');img.src=v.img(selected,r);img.alt=plain(v,selected)+' 白天展間一覽';
    detail.append(img,el('h3','',name(v,selected)+number(v,selected)),el('p','guide-status',status(v,selected)+(selected===here&&v.stamped(selected)?'・已蓋章':'')),el('p','',cfg.rooms[selected]?.intro||cfg.closed));
    if(!r.reserved){const list=el('ul','guide-exhibits');for(const t of MuseumPrint.guideItems(cfg,selected,r))list.appendChild(el('li','',t));detail.appendChild(list)}
    detail.appendChild(el('p','guide-path',r.reserved?'施工中':selected===here?'你正在這裡，可以選擇其他展間。':preview.length?'建議路線：'+preview.map(id=>name(v,id)).join(' → '):'目前沒有可通行路線。'));
    const action=el('button','guide-action',selected===v.dest?'繼續導覽':r.reserved?'尚未開放導覽':selected===here?'已在此展間':'設定目的地');
    action.id='guide-start';action.type='button';action.disabled=r.reserved||selected===here||!preview.length;action.onclick=()=>{if(!action.disabled)v.onStart()};detail.appendChild(action)}
  return {name,label,status,path,head,render};
})();
