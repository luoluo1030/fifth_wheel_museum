/* 館員工作證的館內設定（scene.json 的 badge）：遊戲和編輯器共用。
   style：px 像素風／retro 復古證件
   hot：{'房間.展品':誰}，點那個展品會打開工作證；npc：{角色:誰}，跟那個角色說話時多一個「看工作證」選項
   誰：l 珞珞、n 諾琳、b 兩張一起、'' 關掉預設。scene.json 只存跟預設不同的。
   工作證的內容（職稱、技能、連結…）不在這裡，在伍輪後台的「🪪 館員證」。 */
const MuseumBadge=(()=>{
  const DEF={style:'px',hot:{'hall2.portraits':'b'},npc:{luoluo:'l',noreen:'n'}},WHO={l:'珞珞',n:'諾琳',b:'兩張一起'};
  // 這些展品是走動和進度用的，不能換成工作證
  const LOCK=['elev','elev2','exit','chest','secret','maptable','desk'];
  const pick=(k,c)=>Object.fromEntries(Object.entries({...DEF[k],...(c?.[k]||{})}).filter(([id,v])=>WHO[v]&&!(k==='hot'&&LOCK.includes(id.split('.')[1]))));
  const full=c=>({style:c?.style==='retro'?'retro':'px',hot:pick('hot',c),npc:pick('npc',c)});
  function clean(c){const f=full(c),out={};if(f.style!==DEF.style)out.style=f.style;
    for(const k of ['hot','npc']){const m={};for(const id of [...new Set([...Object.keys(DEF[k]),...Object.keys(f[k])])].sort())if((f[k][id]||'')!==(DEF[k][id]||''))m[id]=f[k][id]||'';if(Object.keys(m).length)out[k]=m}
    return out}
  function set(c,k,id,v){const n=JSON.parse(JSON.stringify(c||{}));if(k==='style')n.style=id;else(n[k]??={})[id]=v;return clean(n)}
  return {DEF,WHO,LOCK,full,clean,set};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=MuseumBadge;
