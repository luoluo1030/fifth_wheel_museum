/* 產生 texts_catalog.json：遊戲裡所有可以改的文字，依房間／角色／介面分組，給場景編輯器的「文字」分頁用。
   遊戲原始碼（museum2.html、doodle.js、gene.js、board.js、bots.js、badge.js、guide_view.js）或 rooms_base.json 改了之後要重跑：node tools/museum2/text_catalog.cjs
   --check：只檢查目錄是不是最新的（測試用） */
const fs=require('fs'),path=require('path'),T=require('./text_core.js');
const HERE=__dirname;
const SOURCES=['museum2.html','doodle.js','gene.js','board.js','bots.js','badge.js','guide_view.js'];
const base=JSON.parse(fs.readFileSync(path.join(HERE,'rooms_base.json'),'utf8'));
const ROOM_ORDER=['lobby','atrium','game','music','curio','pets','cinema','life','travel','hall2','studio','lab','library','arcade','e1','e2','e3'];
// ACT 裡直接指到函式的展品
const FN_HOT={elevator:'elev',chest:'chest',secret:'secret',bookWall:'books',readingChair:'armchair',filmTV:'projector',cardCase:'cards',closetDaily:'closet',openGuide:'maptable',bench_lab:'bench_lab'};
const GROUP_OF={GL:['角色台詞','珞珞'],talkLuoluo:['角色台詞','珞珞'],NL:['角色台詞','諾琳'],GLINES:['角色台詞','CC／大梅'],PL:['角色台詞','參觀者'],talkNpc:['角色台詞','直播中'],badgeTalk:['角色台詞','看工作證的選項'],
  PETLINE:['角色台詞','寵物'],petPet:['角色台詞','寵物'],NAME:['角色台詞','名字'],ACH:['成就與護照','成就'],ach:['成就與護照','成就'],showPassport:['成就與護照','護照'],passport:['成就與護照','護照'],
  openTicket:['數位門票',''],ticketArtReady:['數位門票','']};
const hotRooms={};for(const rid of ROOM_ORDER)for(const h of base[rid]?.hot||[])(hotRooms[h.id]??=[]).push(rid);
hotRooms.bench_lab=['lab'];

const KW=new Set(['if','for','while','switch','catch','function','return','with']);
function sections(src){const out=[],re=/\/\* -+ ([^*]*?) -+ \*\//g;let m;while((m=re.exec(src)))out.push([m.index,m[1].replace(/（.*）/,'').trim()]);return out}
function headers(src){const out=[],re=/(?:^|\n)(?:[ \t]*)(?:async\s+)?(?:function\s+([A-Za-z_$][\w$]*)|([A-Za-z_$][\w$]*)\s*\([^)\n]*\)\s*\{|(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=)/g;let m;while((m=re.exec(src))){const n=m[1]||m[2]||m[3];if(!KW.has(n))out.push([m.index,n])}return out}
function build(){
  const items=new Map();
  const add=(lit,use)=>{let it=items.get(lit.raw);if(!it){it={raw:lit.raw,text:lit.text,kind:lit.kind,uses:[]};if(lit.kind==='tpl')it.tokens=lit.exprs.map((_,k)=>T.TOKEN(k+1));else if(lit.tokens?.length)it.tokens=lit.tokens;items.set(lit.raw,it)}it.uses.push(use)};
  for(const f of SOURCES){
    const src=fs.readFileSync(path.join(HERE,f),'utf8'),hs=headers(src),secs=sections(src),lineAt=i=>src.slice(0,i).split('\n').length;
    const a0=src.indexOf('const ACT={'),a1=a0<0?-1:src.indexOf('\n};',a0);
    const scriptStart=f.endsWith('.html')?src.indexOf('<script>'):0;
    for(const lit of T.extract(f,src)){
      let ctx='',sec='';for(const [p,n] of hs){if(p>lit.start)break;ctx=n}for(const [p,n] of secs){if(p>lit.start)break;sec=n}
      const use={file:f,line:lineAt(lit.start),ctx};
      if(f==='doodle.js'){use.group='像素塗鴉板';use.sub=''}
      else if(f==='badge.js'){use.group='館員工作證';use.sub=''}
      else if(f==='gene.js'){use.group='興趣基因圖譜';use.sub=''}
      else if(f==='board.js'){use.group='數據觀測站';use.sub=''}
      else if(f==='bots.js'){use.group='自動化控制室';use.sub=''}
      else if(lit.start<scriptStart||(lit.kind==='html'||lit.kind==='attr')&&!ctx){use.group='畫面與按鈕';use.sub=''}
      else if(lit.start>a0&&lit.start<a1||FN_HOT[ctx]){const hid=FN_HOT[ctx]||ctx;const rooms=hotRooms[hid];if(rooms){use.group='room';use.room=rooms[0];use.sub=hid}else{use.group='系統與介面';use.sub=sec}}
      else if(f==='guide_view.js'){use.group='樓層導覽';use.sub=''}
      else if(GROUP_OF[ctx]){[use.group,use.sub]=GROUP_OF[ctx]}
      else if(/導覽/.test(sec)){use.group='樓層導覽';use.sub=''}
      else if(/入場券/.test(sec)){use.group='數位門票';use.sub=''}
      else{use.group='系統與介面';use.sub=sec}
      add(lit,use);
    }
  }
  // 房間資料：房間名稱、展品名稱（在 rooms.json，由 build_scene 套用）
  for(const rid of ROOM_ORDER){const r=base[rid];if(!r)continue;
    add({raw:r.name,text:r.name,kind:'data'},{file:'rooms_base.json',group:'room',room:rid,sub:'name'});
    for(const h of r.hot||[])if(h.lab)add({raw:h.lab,text:h.lab,kind:'data'},{file:'rooms_base.json',group:'room',room:rid,sub:h.id,label:true})}
  const rooms={};for(const rid of ROOM_ORDER)if(base[rid])rooms[rid]={name:base[rid].name,floor:base[rid].floor,hot:Object.fromEntries((base[rid].hot||[]).map(h=>[h.id,h.lab]))};
  rooms.lab.hot.bench_lab=rooms.lab.hot.bench;
  return {note:'由 text_catalog.cjs 產生，請不要手改',items:[...items.values()],rooms};
}
const out=JSON.stringify(build(),null,0)+'\n',file=path.join(HERE,'texts_catalog.json');
if(process.argv.includes('--check')){const cur=fs.existsSync(file)?fs.readFileSync(file,'utf8'):'';if(cur!==out){console.error('texts_catalog.json 不是最新的，請執行 node tools/museum2/text_catalog.cjs');process.exit(1)}console.log('texts_catalog.json 是最新的')}
else{fs.writeFileSync(file,out);const c=JSON.parse(out);console.log('texts_catalog.json',c.items.length,'句')}
module.exports={build};
