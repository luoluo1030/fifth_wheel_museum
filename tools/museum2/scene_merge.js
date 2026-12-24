/* 場景三方合併：base＝開始編輯時的網站版本，mine＝編輯器草稿，site＝網站現在的版本。
   一間房、一句文字、一個角色、一首歌……各算一個單位：
   - 只有一邊改過 → 用改過的那邊
   - 兩邊都改過、內容不同 → 先留草稿，列進 conflicts 讓人選
   - 已經能編輯的房間（網站沒有 legacy）不會被舊草稿的 legacy 房間蓋回去
   base 是 null 時（舊草稿沒記起點），不知道是誰改的，全部不同的地方都列進 conflicts。
   uploads 只補不刪，網站已經存成檔案的用網站的路徑。 */
const MuseumMerge=(()=>{
  const MAPS=['rooms','texts','actors','events','lib','','music.songs','music.rooms','music.sfx','arcade.art','arcade.tint','guide.head','guide.colors','guide.rooms'],WHOLE=['layout','ticket','badge'];
  const canon=v=>JSON.stringify(v,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(q=>[q,x[q]])):x);
  const same=(a,b)=>a===b||canon(a??null)===canon(b??null);
  const clone=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
  // '' ＝整份算一個單位的欄位：全館配置（格子是互換的，拆開合併會讓兩間房疊在同一格）、電子門票（元件有前後順序）、館員工作證
  const full=v=>v&&Object.keys(v).length?v:undefined;
  const get=(o,p)=>p===''?Object.fromEntries(WHOLE.filter(k=>full(o?.[k])).map(k=>[k,o[k]])):p.split('.').reduce((q,k)=>q?.[k],o)||{};
  function put(o,p,v){if(p===''){for(const k of WHOLE)if(v[k])o[k]=v[k];else delete o[k];return}const ks=p.split('.'),l=ks.pop();let q=o;for(const k of ks)q=q[k]??={};q[l]=v}
  function merge(base,mine,site){
    const out=clone({...mine,uploads:undefined}),conflicts=[],taken=[],kept=[];
    for(const m of MAPS){const b=get(base,m),x=get(mine,m),s=get(site,m),r={};
      for(const k of new Set([...Object.keys(s),...Object.keys(x)])){
        let v=x[k];
        if(!same(x[k],s[k])){
          if(m==='rooms'&&x[k]?.legacy&&s[k]&&!s[k].legacy){v=s[k];taken.push({map:m,key:k,legacy:1})}
          else if(base&&same(b[k],x[k])){v=s[k];taken.push({map:m,key:k})}
          else if(base&&same(b[k],s[k]))kept.push({map:m,key:k});
          else conflicts.push({map:m,key:k,mine:clone(x[k]),site:clone(s[k])});
        }
        if(v!==undefined)r[k]=clone(v);
      }
      put(out,m,r);
    }
    out.uploads={...clone(mine.uploads||{}),...clone(site.uploads||{})};
    return {scene:out,conflicts,taken,kept};
  }
  // 選「用網站的」：把那個單位換成網站的內容
  function useSite(scene,c){const m=get(scene,c.map);if(c.site===undefined)delete m[c.key];else m[c.key]=clone(c.site);put(scene,c.map,m);return scene}
  return {merge,useSite,same,MAPS};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=MuseumMerge;
