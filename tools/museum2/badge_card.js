/* 🪪 館員工作證（2026-12-24）：主網站成員頁和博物館遊戲共用的卡片。
   正本在 fifth_wheel_v2 的 tools/phaseE/fw-badge.js；fifth_wheel_museum 的 tools/museum2/badge_card.js 是一模一樣的複本，改了要兩邊一起換。
   資料是 museum-crew.json（tools/phase6/gen_crew.py 產生）的其中一筆。
   FWBadge.make(資料,{base 圖片網址開頭,px 像素風,go(網址) 站內連結怎麼開}) 會回傳一個 DOM 元素；點卡片或按鈕翻面。 */
window.FWBadge=(()=>{
  const CSS=`.fwb{--c:#ffd23f;--p:#f7eed8;--i:#3a2b22;--s:#75604f;--d:#3c594e;--g:#e9cf9a;--r:14px;--ln:#d8c39a;width:min(340px,100%);margin:0 auto;scroll-margin-top:90px;perspective:1400px;color:var(--i);font:15px/1.5 "Noto Sans TC",system-ui,sans-serif;text-align:left}
.fwb *{box-sizing:border-box}.fwb-in{display:grid;transform-style:preserve-3d;transition:transform .6s cubic-bezier(.3,.8,.3,1);cursor:pointer}.fwb.back .fwb-in{transform:rotateY(180deg)}
.fwb-f{grid-area:1/1;min-width:0;display:flex;flex-direction:column;backface-visibility:hidden;-webkit-backface-visibility:hidden;background:var(--p);border:3px solid var(--i);border-radius:var(--r);overflow:hidden;box-shadow:inset 0 0 0 4px var(--p),inset 0 0 0 5px var(--ln),4px 5px 0 #0003}
.fwb-b{transform:rotateY(180deg)}.fwb:not(.back) .fwb-b,.fwb.back .fwb-a{visibility:hidden;transition:visibility 0s .3s}.fwb.back .fwb-b,.fwb:not(.back) .fwb-a{visibility:visible;transition:visibility 0s .3s}
.fwb-h{position:relative;background:var(--d);color:var(--g);padding:26px 14px 9px;text-align:center;border-bottom:5px solid var(--c)}.fwb-h:before{content:"";position:absolute;left:50%;top:9px;width:54px;height:9px;margin-left:-27px;border-radius:9px;background:#14201b;box-shadow:0 1px 0 #ffffff40}
.fwb-h small{display:block;font-size:12px;letter-spacing:.16em;line-height:1.4}.fwb-h b{display:block;font-size:17px;letter-spacing:.22em;margin-right:-.22em;color:#fff6df}
.fwb-m{flex:1;display:flex;flex-direction:column;gap:10px;padding:14px 16px 12px}
.fwb-id{display:grid;grid-template-columns:104px minmax(0,1fr);gap:14px;align-items:center}.fwb-ph{position:relative;height:124px;border:3px solid var(--i);border-radius:6px;overflow:hidden;background:linear-gradient(#fff8,#fff0),var(--c)}
.fwb-ph img{position:absolute;left:50%;top:7px;width:104px;max-width:none;height:auto;transform:translateX(-50%);image-rendering:auto}.fwb-ph.own img{inset:0;width:100%;height:100%;object-fit:cover;transform:none}
.fwb-n{margin:0;font-size:20px;line-height:1.3;font-weight:900;overflow-wrap:anywhere}.fwb-en{display:block;color:var(--s);font-size:13px;font-weight:700}
.fwb-r{display:inline-block;margin:6px 0 4px;padding:1px 10px;border:2px solid var(--i);border-radius:99px;background:var(--c);color:#2a1f18;font-weight:800;font-size:13px}.fwb-no{display:block;font:700 13px ui-monospace,Menlo,Consolas,monospace;color:var(--s);letter-spacing:.06em}
.fwb-st{display:grid;gap:7px;padding:10px 12px;border:2px solid var(--i);border-radius:8px;background:#fffaf0}.fwb-jl{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-weight:800}.fwb-lv{flex:none;font:900 19px ui-monospace,Menlo,Consolas,monospace;color:#a8482f}
.fwb-g{display:grid;grid-template-columns:30px minmax(0,1fr);column-gap:8px;align-items:center;font-size:13px}.fwb-g>b{font:900 14px ui-monospace,Menlo,Consolas,monospace}.fwb-g>small{grid-column:2;font-size:13px;line-height:1.4;color:var(--s);overflow-wrap:anywhere}
.fwb-t{height:11px;border:2px solid var(--i);border-radius:99px;background:#e5d8bf;overflow:hidden}.fwb-t i{display:block;height:100%;background:var(--k,#d9573f)}
.fwb-sk{display:grid;grid-template-columns:auto minmax(0,1fr) 38px;gap:4px 8px;align-items:center;font-size:13px;font-weight:700}.fwb-sk em{font-style:normal;text-align:right;font-family:ui-monospace,Menlo,Consolas,monospace}
.fwb-l{margin:0;font-size:13px;font-weight:800;color:var(--s)}.fwb-ch{display:flex;flex-wrap:wrap;gap:5px;margin:3px 0 0;padding:0;list-style:none}.fwb-ch li{padding:1px 9px;border:1.5px solid var(--i);border-radius:6px;background:#fffaf0;color:var(--i);font-size:13px;font-weight:700}
.fwb-w{margin:0;font-weight:800;overflow-wrap:anywhere}.fwb-q{margin:0;padding:12px 14px;border-left:5px solid var(--c);background:#fffaf0;border-radius:0 8px 8px 0;font-size:16px;font-weight:700;line-height:1.6}
.fwb-ct{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.fwb-ct div{padding:7px 6px;border:2px solid var(--i);border-radius:8px;background:#fffaf0;text-align:center}.fwb-ct div:last-child:nth-child(odd){grid-column:1/-1}.fwb-ct b{display:block;font-size:20px;line-height:1.2}.fwb-ct span{font-size:13px;color:var(--s)}
.fwb-ln{display:flex;flex-wrap:wrap;gap:7px}.fwb a{display:inline-flex;align-items:center;min-height:38px;padding:3px 13px;border:2px solid var(--i);border-radius:8px;background:var(--d);color:#fff6df;font-weight:800;font-size:14px;text-decoration:none}
.fwb-x{align-self:center;margin-top:auto;min-height:38px;padding:3px 16px;border:2px solid var(--i);border-radius:99px;background:var(--c);color:#2a1f18;font:800 14px "Noto Sans TC",system-ui,sans-serif;cursor:pointer}.fwb a:focus-visible,.fwb-x:focus-visible{outline:3px solid #b26c2a;outline-offset:2px}
.fwb.px{--p:#232a4d;--i:#f4f0ff;--s:#b9c0e6;--d:#151a35;--g:#ffd76a;--r:0;--ln:#4c579a}.fwb.px .fwb-f{border:4px solid #f4f0ff;box-shadow:inset 0 0 0 4px #151a35,inset 0 0 0 6px #4c579a}
.fwb.px :is(.fwb-h:before,.fwb-ph,.fwb-r,.fwb-st,.fwb-t,.fwb-ch li,.fwb-ct div,.fwb-ln a,.fwb-x,.fwb-q){border-radius:0}.fwb.px :is(.fwb-st,.fwb-ch li,.fwb-ct div,.fwb-q){background:#151a35}
.fwb.px .fwb-t{background:#3a4275}.fwb.px .fwb-t i{background-image:repeating-linear-gradient(90deg,#0000 0 8px,#151a35 8px 10px)}.fwb.px .fwb-lv{color:#ffd76a}.fwb.px .fwb-ph img{image-rendering:pixelated}.fwb.px .fwb-in{transition-timing-function:steps(8)}
@media(max-width:350px){.fwb-id{grid-template-columns:84px minmax(0,1fr);gap:10px}.fwb-m{padding-inline:12px}}
@media(prefers-reduced-motion:reduce){.fwb-in,.fwb-f{transition:none!important}}`;
  const LINK=[['tw','Twitch'],['yt','YouTube'],['x','X'],['ig','Instagram'],['dc','Dcard']];
  const mk=(tag,cls,...kids)=>{const n=document.createElement(tag);if(cls)n.className=cls;n.append(...kids.filter(x=>x!=null&&x!==''));return n};
  const pct=v=>Math.max(0,Math.min(100,Math.round(+v||0)));
  const track=(v,k)=>{const i=mk('i');i.style.width=pct(v)+'%';if(k)i.style.setProperty('--k',k);const t=mk('span','fwb-t',i);t.setAttribute('aria-hidden','true');return t};
  const head=t=>mk('div','fwb-h',mk('small','','FIFTH WHEEL MUSEUM'),mk('b','',t));
  function make(d,o={}){
    if(!document.getElementById('fwb-css')){const s=mk('style','',CSS);s.id='fwb-css';document.head.append(s)}
    const root=mk('div','fwb'+(o.px?' px':''));if(/^#[0-9a-f]{6}$/i.test(d.color||''))root.style.setProperty('--c',d.color);
    const btn=t=>{const b=mk('button','fwb-x',t);b.type='button';return b};
    // 正面：照片、職稱、工號、狀態欄
    const im=mk('img');im.src=(o.base||'')+(d.img||d.spr);im.alt=d.n+'的工作證照片';const ph=mk('div','fwb-ph'+(d.img?' own':''),im);
    const st=mk('div','fwb-st',mk('div','fwb-jl',mk('span','','職業 '+(d.job||'館員')),mk('span','fwb-lv','Lv.'+(d.lv||0))));
    for(const [k,lab,col] of [['hp','HP','#d9573f'],['mp','MP','#4a7fd0']])if(d[k]||d[k+'v']!=null)st.append(mk('div','fwb-g',mk('b','',lab),track(d[k+'v']??100,col),d[k]?mk('small','',d[k]):null));
    const main=mk('div','fwb-m',mk('div','fwb-id',ph,mk('div','',mk('h3','fwb-n',d.n),d.en?mk('span','fwb-en',d.en):null,d.r?mk('span','fwb-r',d.r):null,d.no?mk('span','fwb-no','No. '+d.no):null)),st);
    if(d.bars?.length){const g=mk('div','fwb-sk');for(const [n,e,p] of d.bars)g.append(mk('span','',e+' '+n),track(p,'#5d9a78'),mk('em','',p+'%'));main.append(g)}
    if(d.sk?.length)main.append(mk('div','',mk('p','fwb-l','擅長技能'),mk('ul','fwb-ch',...d.sk.map(t=>mk('li','',t)))));
    if(d.now)main.append(mk('div','',mk('p','fwb-l','近期沉迷'),mk('p','fwb-w',d.now)));
    const b1=btn('翻到背面');main.append(b1);
    // 背面：簡介、收藏數、連結
    const bk=mk('div','fwb-m',d.line?mk('p','fwb-q',d.line):null);
    if(d.cnt?.length)bk.append(mk('div','fwb-ct',...d.cnt.map(([l,v,u])=>mk('div','',mk('b','',Number(v).toLocaleString('en-US')+' '+u),mk('span','',l)))));
    const ln=mk('div','fwb-ln');for(const [k,n] of LINK)if(/^https:\/\//.test(d[k]||'')){const a=mk('a','',n);a.href=d[k];a.target='_blank';a.rel='noopener';ln.append(a)}
    if(ln.children.length)bk.append(mk('div','',mk('p','fwb-l','在這裡找得到我'),ln));
    if(o.go){const b=mk('button','fwb-x','看完整介紹');b.type='button';b.style.marginTop='0';b.onclick=e=>{e.stopPropagation();o.go('#m/'+d.k)};bk.append(b)}
    const b2=btn('翻回正面');bk.append(mk('p','fwb-l','等級是遊玩時數，每 100 小時升 1 級。'),b2);
    const A=mk('div','fwb-f fwb-a',head('館員工作證'),main),B=mk('div','fwb-f fwb-b',head('持證人資料'),bk),inn=mk('div','fwb-in',A,B);root.append(inn);B.inert=true;
    const flip=()=>{const on=root.classList.toggle('back');A.inert=on;B.inert=!on;(on?b2:b1).focus({preventScroll:true});
      if(root.getBoundingClientRect().top<0)root.scrollIntoView({block:'start'})};
    inn.addEventListener('click',e=>{if(!e.target.closest('a')&&!String(getSelection?.()||''))flip()});
    return root}
  return {make};
})();
