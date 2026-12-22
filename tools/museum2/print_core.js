/* 電子門票與樓層導覽的內容：預設值、整理、畫門票、輸出圖檔。編輯器、build_scene.cjs、遊戲共用。
   scene.ticket＝整份門票（和預設一樣就不存）；scene.guide＝{head,colors,rooms} 只存改過的。
   這裡的預設文字不列在「📝 文字」分頁，改在「🎫 門票」「🧭 樓層導覽」分頁改。 */
const MuseumPrint=(()=>{
  const TW=1200,TH=620,clone=o=>JSON.parse(JSON.stringify(o)),num=(v,a,b,d)=>Number.isFinite(+v)&&v!==null&&v!==''?Math.max(a,Math.min(b,+v)):d;
  const HEX=/^#[0-9a-f]{6}$/i,str=(v,n,d='')=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,n):d;
  // 顏色可以寫代號：dark、light 跟著訪客選的配色走
  const INK={paper:'#f7efd9',ink:'#382b22',muted:'#806b55',rule:'#c9b38e'},TOKENS=['dark','light',...Object.keys(INK)];
  const FONT='"Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif';
  const BIND={name:'訪客暱稱',dateLong:'日期（2026 / 01 / 01）',date:'日期（2026-01-01）',serial:'票號',serial6:'票號後 6 碼',avatar:'頭像名稱',color:'配色名稱'};
  const T=(id,text,x,y,size,color,weight,max)=>({id,t:'text',text,x,y,size,color,weight,...(max?{max}:{})}),B=(id,bind,...a)=>{const e=T(id,'',...a);delete e.text;e.bind=bind;return e},R=(id,x,y,w,h,color)=>({id,t:'rect',x,y,w,h,color});
  const TICKET={v:1,bg:null,paper:'#f7efd9',deco:{frame:1,corners:1,band:1,stub:1,tear:1},
    els:[T('brand1','FIFTH WHEEL',62,79,42,'dark',900),T('brand2','CURIOSITY MUSEUM',64,111,19,'dark',800),T('brand3','伍輪奇物博物館',62,153,34,'ink',900),R('line1',62,173,787,2,'rule'),
      {id:'avatar',t:'avatar',x:62,y:194,w:236,h:330},T('title','數位紀念入場券',324,225,36,'dark',900),T('visitor','VISITOR / 訪客',325,270,20,'muted',700),B('name','name',323,322,43,'ink',900,520),R('line2',325,338,524,1,'rule'),
      T('dateLabel','參觀日期',325,374,19,'muted',700),B('date','dateLong',324,413,32,'ink',800,520),T('serialLabel','票號 TICKET NO.',325,454,18,'muted',700),B('serial','serial',324,493,28,'ink',800,520),R('line3',62,544,787,2,'rule'),
      T('slogan','願你在伍輪，找到一點屬於自己的奇物。',63,575,20,'dark',700,785),
      T('stub1','紀 念 票 根',938,80,29,'paper',900,222),T('stub2','VISITOR STUB',938,111,18,'light',800),R('line4',938,131,212,2,'light'),T('stub3','ADMIT',937,188,42,'paper',900),T('stub4','ONE',937,239,52,'paper',900),T('stub5','免費參觀',938,270,22,'light',700),
      {id:'seal',t:'seal',text:'FW',x:1044,y:349,r:54,size:36,color:'light',tcolor:'paper'},B('stubDate','date',938,443,24,'paper',800,212),B('stubSerial','serial6',938,481,32,'paper',900,212),T('stub6','遊戲紀念票券',938,535,21,'light',800),T('stub7','FIFTH WHEEL',938,561,17,'light',800)],
    colors:[{id:'forest',name:'藏書綠',dark:'#35584a',light:'#dbe6d8'},{id:'luoluo',name:'珞珞深靛藍',dark:'#30325f',light:'#e3e3f2'},{id:'noreen',name:'諾琳酒紅',dark:'#681d35',light:'#ead3da'},{id:'ocean',name:'海洋藍',dark:'#365b77',light:'#d9e6ec'},{id:'amber',name:'琥珀金',dark:'#805e28',light:'#f2e0b7'},{id:'rose',name:'玫瑰棕',dark:'#875264',light:'#f0d9df'}],
    avatars:[['c_visitor','旅人'],['c_guest1','訪客 A'],['c_guest2','訪客 B'],['c_guest3','訪客 C'],['c_luoluo','珞珞'],['c_noreen','諾琳'],['p_beast','小野獸'],['p_orange','小橘'],['p_tofu','豆包']].map(([id,name])=>({id,name}))};
  const ID=/^[A-Za-z0-9_-]{1,60}$/,SRC=/^(upload-[A-Za-z0-9-]+|img\/ticket\/[\w.-]+)$/;
  // 整理成合法、欄位順序固定的門票（同樣內容一定存成同樣的樣子）
  function ticket(doc){
    if(!doc||!Array.isArray(doc.els))return clone(TICKET);
    const seen=new Set(),uniq=l=>(Array.isArray(l)?l:[]).filter(e=>e&&ID.test(e.id)&&!seen.has(e.id)&&seen.add(e.id)),col=(c,d)=>TOKENS.includes(c)||HEX.test(c)?c:d,src=s=>typeof s==='string'&&SRC.test(s)?s:null;
    const pos=e=>({x:num(e.x,-600,1800,0),y:num(e.y,-600,1200,0)}),box=(e,w,h)=>({w:num(e.w,1,2400,w),h:num(e.h,1,1240,h)});
    const els=uniq(doc.els).slice(0,80).map(e=>{let o=null;
      if(e.t==='text'){o={id:e.id,t:'text',...(BIND[e.bind]?{}:{text:str(e.text,120)}),...pos(e),size:num(e.size,6,300,24),color:col(e.color,'ink'),weight:num(e.weight,100,900,700)};if(num(e.max,1,1200,0))o.max=num(e.max,1,1200,0);if(BIND[e.bind])o.bind=e.bind;if(['center','right'].includes(e.align))o.align=e.align}
      else if(e.t==='rect')o={id:e.id,t:'rect',...pos(e),...box(e,100,2),color:col(e.color,'rule')};
      else if(e.t==='avatar')o={id:e.id,t:'avatar',...pos(e),...box(e,236,330),...(e.plain?{plain:1}:{})};
      else if(e.t==='seal')o={id:e.id,t:'seal',text:str(e.text,12),...pos(e),r:num(e.r,8,300,54),size:num(e.size,6,200,36),color:col(e.color,'light'),tcolor:col(e.tcolor,'paper'),...(src(e.src)?{src:e.src}:{})};
      else if(e.t==='img'&&src(e.src))o={id:e.id,t:'img',src:e.src,...pos(e),...box(e,200,200)};
      if(!o)return null;if(e.name)o.name=str(e.name,30);if(num(e.op,0,1,1)<1)o.op=num(e.op,0,1,1);if(e.hide)o.hide=1;return o}).filter(Boolean);
    seen.clear();const colors=uniq(doc.colors).slice(0,24).map(c=>({id:c.id,name:str(c.name,16)||'配色',dark:HEX.test(c.dark)?c.dark:'#35584a',light:HEX.test(c.light)?c.light:'#dbe6d8'}));
    seen.clear();const avatars=uniq(doc.avatars).slice(0,40).map(a=>({id:a.id,name:str(a.name,16)||'頭像',...(src(a.src)?{src:a.src}:{}),...(ID.test(a.actor||'')?{actor:a.actor}:{}),...(a.hide?{hide:1}:{})}));
    const deco={};for(const k of Object.keys(TICKET.deco))deco[k]=doc.deco?.[k]===0||doc.deco?.[k]===false?0:1;
    return {v:1,bg:src(doc.bg),paper:HEX.test(doc.paper)?doc.paper:TICKET.paper,deco,els,colors:colors.length?colors:clone(TICKET.colors),avatars:avatars.length?avatars:clone(TICKET.avatars)}}
  const cleanTicket=doc=>{const n=ticket(doc);return JSON.stringify(n)===JSON.stringify(ticket(clone(TICKET)))?null:n};
  const paint=(c,pal)=>c==='dark'||c==='light'?pal[c]:INK[c]||c;
  const value=(e,d)=>e.bind?{name:d.name||'參觀者',dateLong:d.date.replaceAll('-',' / '),date:d.date,serial:d.serial,serial6:d.serial.slice(-6),avatar:d.avatarName,color:d.colorName}[e.bind]||'':e.text;
  const font=e=>e.weight+' '+e.size+'px '+FONT;
  // d：{name,date,serial,color,avatar}；im(src)：取圖（門票圖檔）；face：頭像圖
  function draw(g,doc,d,{face,smooth,im=()=>null}={}){
    const pal=doc.colors.find(c=>c.id===d.color)||doc.colors[0],av=doc.avatars.find(a=>a.id===d.avatar)||doc.avatars[0],info={...d,avatarName:av.name,colorName:pal.name},D=doc.deco,bg=doc.bg&&im(doc.bg);
    const box=(x,y,w,h,fill)=>{g.fillStyle=fill;g.fillRect(x,y,w,h)};
    g.clearRect(0,0,TW,TH);
    if(bg){const k=Math.max(TW/bg.width,TH/bg.height);g.drawImage(bg,(TW-bg.width*k)/2,(TH-bg.height*k)/2,bg.width*k,bg.height*k)}else{box(0,0,TW,TH,'#d9c7a5');box(8,8,1184,604,doc.paper)}
    if(D.band)box(8,8,16,604,pal.dark);if(D.stub)box(898,8,294,604,pal.dark);
    if(D.frame){g.strokeStyle='#a78b62';g.lineWidth=2;g.strokeRect(37,30,837,559);if(D.stub){g.strokeStyle=pal.light;g.strokeRect(917,30,253,559)}}
    if(D.corners){box(46,39,18,3,pal.dark);box(46,39,3,18,pal.dark);box(847,39,18,3,pal.dark);box(862,39,3,18,pal.dark)}
    if(D.tear){for(let y=20;y<608;y+=20)box(886,y,4,10,'#a78b62');g.fillStyle='#d9c7a5';for(const y of [8,612]){g.beginPath();g.arc(891,y,15,0,Math.PI*2);g.fill()}}
    for(const e of doc.els){if(e.hide)continue;g.globalAlpha=e.op??1;
      if(e.t==='rect')box(e.x,e.y,e.w,e.h,paint(e.color,pal));
      else if(e.t==='text'){g.fillStyle=paint(e.color,pal);g.font=font(e);g.textAlign=e.align||'left';g.textBaseline='alphabetic';if(e.max)g.fillText(value(e,info),e.x,e.y,e.max);else g.fillText(value(e,info),e.x,e.y)}
      else if(e.t==='img'){const i=im(e.src);if(i)g.drawImage(i,e.x,e.y,e.w,e.h)}
      else if(e.t==='seal'&&e.src){const i=im(e.src);if(i){const k=e.r*2/Math.max(i.width,i.height);g.drawImage(i,e.x-i.width*k/2,e.y-i.height*k/2,i.width*k,i.height*k)}}
      else if(e.t==='seal'){g.strokeStyle=paint(e.color,pal);g.lineWidth=2;g.beginPath();g.arc(e.x,e.y,e.r,0,Math.PI*2);g.stroke();g.setLineDash([4,5]);g.beginPath();g.arc(e.x,e.y,Math.max(2,e.r-8),0,Math.PI*2);g.stroke();g.setLineDash([]);
        g.fillStyle=paint(e.tcolor,pal);g.font='900 '+e.size+'px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(e.text,e.x,e.y)}
      else if(e.t==='avatar'){const {x,y,w,h}=e,pad=e.plain?0:7,foot=e.plain?0:39;
        if(!e.plain){box(x,y,w,h,pal.light);g.strokeStyle=pal.dark;g.lineWidth=2;g.strokeRect(x,y,w,h);g.strokeStyle='#a78b62';g.lineWidth=1;g.strokeRect(x+7,y+7,w-14,h-14)}
        const mw=Math.max(4,w-(e.plain?0:38)),mh=Math.max(4,h-(e.plain?0:68)),top=y+(e.plain?0:15);
        if(face?.width&&face?.height){const k=Math.min(mw/face.width,mh/face.height),W=face.width*k,H=face.height*k;g.imageSmoothingEnabled=!!smooth;g.drawImage(face,x+w/2-W/2,top+(mh-H)/2,W,H);g.imageSmoothingEnabled=true}
        else{g.fillStyle=pal.dark;g.font='900 46px '+FONT;g.textAlign='left';g.textBaseline='alphabetic';g.fillText('FW',x+w/2-53,y+h/2+2)}
        if(!e.plain){box(x+pad,y+h-pad-foot,w-14,foot,pal.dark);g.fillStyle=INK.paper;g.font='800 21px "Noto Sans TC",system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(av.name,x+w/2,y+h-27,w-29)}}
      g.globalAlpha=1}
    g.textAlign='left';g.textBaseline='alphabetic'}
  // 元件佔的範圍 [x,y,w,h]（編輯器選取、檢查超出用）
  function bounds(g,doc,e,d){if(e.t==='text'){g.font=font(e);const pal=doc.colors.find(c=>c.id===d.color)||doc.colors[0],av=doc.avatars.find(a=>a.id===d.avatar)||doc.avatars[0],w0=g.measureText(value(e,{...d,avatarName:av.name,colorName:pal.name})).width,w=Math.max(8,e.max?Math.min(e.max,w0):w0);return [e.x-(e.align==='center'?w/2:e.align==='right'?w:0),e.y-e.size*.88,w,e.size*1.12]}
    if(e.t==='seal')return [e.x-e.r,e.y-e.r,e.r*2,e.r*2];return [e.x,e.y,e.w,e.h]}

  /* ---------- 樓層導覽 ---------- */
  const GUIDE={head:{title:'伍輪奇物博物館・樓層導覽',sub:'FIFTH WHEEL CURIOSITY MUSEUM',f1:'1F 典藏展間',f2:'2F 創作與探索'},
    colors:{main:'#3c594e',mainText:'#fff4dc',paper:'#f8efdc',ink:'#422f26',map:'#eadcc2',route:'#d9ab53'},
    closed:'這個展間仍在規劃中，未開放蓋章與路線導覽。',
    intro:{lobby:'從服務台開始參觀，也能搭乘復古電梯前往二樓。',atrium:'中央的大樹、許願池和錦鯉，是博物館的休憩角落。',game:'從經典卡匣、老電視到獎盃，收藏伍輪的遊戲回憶。',music:'在小舞台、黑膠唱盤與點唱機之間探索音樂收藏。',curio:'卡牌、公仔與扭蛋，滿滿值得珍藏的小物。',pets:'拜訪小夥伴們，看看牠們平常的生活空間。',cinema:'電影、影帶與紅絨座椅，重溫銀幕上的故事。',life:'穿搭、香氛、茶水與日常收藏。',travel:'從地圖、票根到伴手禮，記錄旅途中的點滴。',hall2:'在電梯廊廳查看館內導覽，或前往二樓的其他展間。',studio:'畫架、像素畫廊與投稿箱，收藏創作的靈感。',lab:'研究工作台、數據看板與各種奇妙的小實驗。',library:'從攻略本到年鑑與留言簿，慢慢翻閱博物館的記憶。',arcade:'街機、占卜與扭蛋，享受遊樂場的熱鬧氣氛。'}};
  const GCOLOR={main:'標題列與按鈕',mainText:'標題列文字',paper:'底色',ink:'文字',map:'平面圖底色',route:'路線標記'},SECRET=['secret','chest','exit'],MAXITEMS=8;
  const defItems=r=>(r.hot||[]).filter(h=>!SECRET.includes(h.id)).slice(0,5).map(h=>({hot:h.id})),GSRC=/^(upload-[A-Za-z0-9-]+|img\/guide\/[\w.-]+)$/;
  // 只留和預設不同的
  function guide(cfg){const out={head:{},colors:{},rooms:{}};for(const [k,d] of Object.entries(GUIDE.head)){const v=str(cfg?.head?.[k],40).trim();if(v&&v!==d)out.head[k]=v}
    for(const [k,d] of Object.entries(GUIDE.colors)){const v=cfg?.colors?.[k];if(HEX.test(v)&&v.toLowerCase()!==d)out.colors[k]=v}
    for(const [id,r] of Object.entries(cfg?.rooms||{}).sort(([a],[b])=>a<b?-1:1)){if(!r||!ID.test(id))continue;const o={},n=str(r.name,24).trim(),i=str(r.intro,200).trim();if(n)o.name=n;if(i&&i!==(GUIDE.intro[id]||GUIDE.closed))o.intro=i;if(typeof r.img==='string'&&GSRC.test(r.img))o.img=r.img;
      if(Array.isArray(r.items)){const seen=new Set();o.items=r.items.filter(x=>x&&ID.test(x.hot||'')&&!seen.has(x.hot)&&seen.add(x.hot)).slice(0,MAXITEMS).map(x=>({hot:x.hot,...(str(x.text,30).trim()?{text:str(x.text,30).trim()}:{})}))}
      if(Object.keys(o).length)out.rooms[id]=o}return out}
  const cleanGuide=cfg=>{const g=guide(cfg),o={};for(const k in g)if(Object.keys(g[k]).length)o[k]=g[k];return o};
  // 遊戲用：補上預設
  function guideFull(cfg){const g=guide(cfg),rooms={};for(const id of new Set([...Object.keys(GUIDE.intro),...Object.keys(g.rooms)]))rooms[id]={intro:GUIDE.intro[id]||GUIDE.closed,...g.rooms[id]};return {head:{...GUIDE.head,...g.head},colors:{...GUIDE.colors,...g.colors},rooms,closed:GUIDE.closed}}
  const guideItems=(full,id,r)=>{const by=Object.fromEntries((r.hot||[]).map(h=>[h.id,h]));return (full.rooms[id]?.items||defItems(r)).filter(x=>by[x.hot]).map(x=>x.text||by[x.hot].lab)};

  /* ---------- 上傳圖 ---------- */
  function uploads(tk,gd){const out=[];if(tk){const t=ticket(tk);for(const s of [t.bg,...t.els.map(e=>e.src),...t.avatars.map(a=>a.src)])if(s?.startsWith('upload-'))out.push(s)}for(const r of Object.values(gd?.rooms||{}))if(r?.img?.startsWith('upload-'))out.push(r.img);return [...new Set(out)]}
  // 重建用：size(id)→[w,h]；回傳遊戲設定與要輸出的圖
  function bake(tk,gd,size){const files=[],put=(dir,src,max)=>{const z=size(src);if(!z)throw Error('門票或樓層導覽的圖片找不到：'+src);const k=Math.min(1,max/Math.max(...z)),path=dir+'/u_'+src.replace(/^upload-/,'').replace(/[^A-Za-z0-9]/g,'')+'.webp';if(!files.some(f=>f.path===path))files.push({src,path,w:Math.max(1,Math.round(z[0]*k)),h:Math.max(1,Math.round(z[1]*k))});return path};
    const t=ticket(tk),g=guideFull(gd),up=s=>s?.startsWith('upload-');if(up(t.bg))t.bg=put('img/ticket',t.bg,1600);for(const e of [...t.els,...t.avatars])if(up(e.src))e.src=put('img/ticket',e.src,1200);
    for(const r of Object.values(g.rooms))if(up(r.img))r.img=put('img/guide',r.img,900);return {ticket:t,guide:g,files}}
  return {TW,TH,BIND,TOKENS,INK,TICKET,GUIDE,GCOLOR,MAXITEMS,ticket,cleanTicket,paint,value,draw,bounds,guide,cleanGuide,guideFull,guideItems,defItems,uploads,bake};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=MuseumPrint;
