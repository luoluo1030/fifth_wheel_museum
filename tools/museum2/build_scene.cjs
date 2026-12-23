#!/usr/bin/env node
/* 由 scene.json（場景編輯器的存檔）重建遊戲用的房間：
   - img/rooms/scene-<房>.webp（白天）與 scene-<房>_1／_2／_3.webp（傍晚／晚上／凌晨各一張，遊戲只下載現在這個時段）
   - tools/museum2/rooms.json（可走遮罩、遮擋、互動點、特效位置，全部依家具目前的位置算好）
   - 新上傳的圖（scene.json 裡的 data:）存成 editor/assets/uploads/<id>.webp，scene.json 改成檔案路徑
   之後執行 python3 tools/museum2/build.py 產生 index.html。
   用法：node tools/museum2/build_scene.cjs [--rooms lobby,pets] [--no-images] */
const fs=require('fs'),path=require('path');
const C=require('./scene_core.js'),A=require('./actor_anim.js'),N=require('./scene_node.cjs'),TX=require('./text_core.js'),AG=require('../../img/arcade/games.js'),LY=require('./layout_core.js'),NV=require('./navigation.js'),PR=require('./print_core.js');
const HERE=__dirname,ROOT=N.ROOT;
const arg=k=>{const i=process.argv.indexOf(k);return i>0?process.argv[i+1]:null};
async function main(){
  const scenePath=arg('--scene')||path.join(HERE,'scene.json');
  const scene=JSON.parse(fs.readFileSync(scenePath,'utf8'));
  const base=JSON.parse(fs.readFileSync(path.join(HERE,'rooms_base.json'),'utf8'));
  const only=arg('--rooms')?.split(',');
  // 1. 新上傳的圖存成檔案
  let changed=false;fs.mkdirSync(path.join(ROOT,'editor/assets/uploads'),{recursive:true});
  for(const [id,u] of Object.entries(scene.uploads||{})){
    if(!/^upload-[A-Za-z0-9-]+$/.test(id))throw Error('自訂圖片 id 不合法：'+id);
    if(u.data){const m=/^data:image\/(png|webp|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(u.data);if(!m)throw Error('自訂圖片格式錯誤：'+id);
      const im=await N.loadImage(Buffer.from(m[2],'base64')),c=N.createCanvas(im.width,im.height);c.getContext('2d').drawImage(im,0,0);
      const rel='editor/assets/uploads/'+id+'.webp';fs.writeFileSync(path.join(ROOT,rel),c.toBuffer('image/webp',90));
      scene.uploads[id]={name:u.name,w:im.width,h:im.height,src:rel};changed=true}
  }
  // 沒用到的上傳圖不留在 scene.json
  const used=new Set();for(const r of Object.values(scene.rooms))for(const o of r.layers||[])used.add(o.asset);
  for(const ev of Object.values(scene.events||{}))for(const d of Object.values(ev.rooms||{}))for(const o of d.layers||[])if(o.asset)used.add(o.asset);
  for(const r of Object.values(scene.rooms))for(const b of r.background?.periods||[])if(b)used.add(b);
  for(const ac of Object.values(scene.actors||{}))for(const u of A.uploads(ac))used.add(u);
  for(const u of AG.artUploads(scene.arcade))used.add(u);
  for(const u of PR.uploads(scene.ticket,scene.guide))used.add(u);
  for(const id of Object.keys(scene.uploads||{}))if(!used.has(id)){delete scene.uploads[id];changed=true}
  const {assetOf}=await N.loadAssets(scene);
  const rooms=JSON.parse(fs.readFileSync(path.join(HERE,'rooms.json'),'utf8'));
  // 全館配置：房間換格子、微調位置，門跟著改通往新的鄰居
  const plan=LY.plan(base,scene.layout,scene.rooms),place=(rid,r)=>{let nav=null;return LY.apply(rid,r,plan,(x,y)=>(nav??=new NV.Room(r.mask,{})).safePoint(x,y))};
  const lost=LY.unreachable(plan);if(lost.length)throw Error('這些房間從大廳走不到：'+lost.map(id=>base[id].name).join('、'));
  for(const [rid,b] of Object.entries(base)){
    if(only&&!only.includes(rid))continue;
    const room=scene.rooms[rid]||{layers:[]};
    if(room.legacy){legacyGlass(rid,rooms[rid],room,assetOf);console.log(rid,'沿用舊房間（素材未齊）');continue}
    const missing=(room.layers||[]).filter(o=>!assetOf(o.asset)).map(o=>o.asset);
    if(missing.length)throw Error(rid+' 缺少素材：'+[...new Set(missing)].join(', '));
    const baked=C.bakeRoom(rid,b,room,assetOf);
    baked.img='img/rooms/scene-'+rid+'.webp';delete baked.ground;writeGlass(baked,room,baked.occOwner,assetOf);
    rooms[rid]=baked;
    if(process.argv.includes('--no-images'))continue;
    await renderRoom(rid,room,baked.img,assetOf);
    console.log(rid,'ok');
  }
  // 節慶佈置：每個節慶改過的房間另外烤一份（img/rooms/scene-<房>--<節慶>.webp），遊戲依台北日期自己挑
  const fests={},keepFest=new Set();
  for(const [eid,ev] of Object.entries(scene.events||{})){
    if(!/^[a-z0-9]+$/.test(eid))throw Error('節慶 id 不合法：'+eid);
    const out={name:String(ev.name||'節慶').slice(0,40),from:ev.from,to:ev.to,music:ev.music||{},rooms:{}};if(ev.off)out.off=1;
    for(const [rid,d] of Object.entries(ev.rooms||{})){
      const b=base[rid],src=scene.rooms[rid];if(!b||!src||src.legacy)continue;
      const room=C.festRoom(src,d),missing=(room.layers||[]).filter(o=>!assetOf(o.asset)).map(o=>o.asset);
      if(missing.length)throw Error((ev.name||eid)+' '+rid+' 缺少素材：'+[...new Set(missing)].join(', '));
      const baked=C.bakeRoom(rid,b,room,assetOf);baked.img='img/rooms/scene-'+rid+'--'+eid+'.webp';delete baked.ground;writeGlass(baked,room,baked.occOwner,assetOf);if(baked.glass)keepFest.add(path.basename(baked.glass));TX.roomTexts(baked,b,scene.texts);place(rid,baked);
      out.rooms[rid]=baked;keepFest.add(path.basename(baked.img));for(const p of [1,2,3])keepFest.add('scene-'+rid+'--'+eid+'_'+p+'.webp');
      if(only&&!only.includes(rid))continue;
      if(!process.argv.includes('--no-images')){await renderRoom(rid,room,baked.img,assetOf);console.log(rid,'節慶',out.name,'ok')}
    }
    fests[eid]=out;
  }
  if(!only&&!process.argv.includes('--no-images'))for(const f of fs.readdirSync(path.join(ROOT,'img/rooms')))if(/^scene-[a-z0-9]+--/.test(f)&&!keepFest.has(f))fs.unlinkSync(path.join(ROOT,'img/rooms',f));
  fs.writeFileSync(path.join(HERE,'festivals.json'),JSON.stringify(fests));
  // 人物：名冊、時間表、個人動作；上傳的角色圖輸出到 img/spr/u_<角色>_<n>.webp（站立）與 u_<角色>_x_<n>.webp（斜向、走路、動作）
  const actors=A.normalize(scene.actors||C.defaultActors(base)),keepSpr=new Set();
  for(const [id,a] of Object.entries(actors)){
    const {actor,files}=A.bake(id,a,u=>{const x=assetOf(u);return x?[x.image.width,x.image.height]:null});actors[id]=actor;
    for(const f of files){
      const c=N.createCanvas(f.w,f.h),g=c.getContext('2d');if(f.flip){g.translate(f.w,0);g.scale(-1,1)}g.drawImage(assetOf(f.src).image,0,0,f.w,f.h);
      fs.writeFileSync(path.join(ROOT,'img/spr',f.name+'.webp'),c.toBuffer('image/webp',90));keepSpr.add(f.name+'.webp');
    }
  }
  for(const f of fs.readdirSync(path.join(ROOT,'img/spr')))if(/^u_/.test(f)&&!keepSpr.has(f))fs.unlinkSync(path.join(ROOT,'img/spr',f));
  fs.writeFileSync(path.join(HERE,'actors.json'),JSON.stringify(actors));
  // 街機：換過的圖縮到遊戲用的大小，輸出 img/arcade/u_<遊戲>-<圖格>_<n>_<代號>.webp，設定寫進 arcade.json
  const {arcade,files:artFiles}=AG.bakeArt(scene.arcade,u=>{const x=assetOf(u);return x?[x.image.width,x.image.height]:null}),artDir=path.join(ROOT,'img/arcade'),keepArt=new Set(artFiles.map(f=>f.file));
  for(const f of artFiles){const c=N.createCanvas(f.w,f.h);c.getContext('2d').drawImage(assetOf(f.src).image,0,0,f.w,f.h);fs.writeFileSync(path.join(artDir,f.file),c.toBuffer('image/webp',90))}
  for(const f of fs.readdirSync(artDir))if(/^u_/.test(f)&&!keepArt.has(f))fs.unlinkSync(path.join(artDir,f));
  fs.writeFileSync(path.join(HERE,'arcade.json'),JSON.stringify(arcade));
  // 電子門票與樓層導覽：上傳的圖輸出到 img/ticket、img/guide，設定寫進 print.json（沒改過的不寫）
  const pr=PR.bake(scene.ticket,scene.guide,u=>{const x=assetOf(u);return x?[x.image.width,x.image.height]:null}),keepPr=new Set(pr.files.map(f=>f.path));
  for(const f of pr.files){const file=path.join(ROOT,f.path);fs.mkdirSync(path.dirname(file),{recursive:true});const c=N.createCanvas(f.w,f.h);c.getContext('2d').drawImage(assetOf(f.src).image,0,0,f.w,f.h);fs.writeFileSync(file,c.toBuffer('image/webp',90))}
  for(const d of ['img/ticket','img/guide']){const dir=path.join(ROOT,d);if(fs.existsSync(dir))for(const f of fs.readdirSync(dir))if(/^u_/.test(f)&&!keepPr.has(d+'/'+f))fs.unlinkSync(path.join(dir,f))}
  fs.writeFileSync(path.join(HERE,'print.json'),JSON.stringify({ticket:PR.cleanTicket(pr.ticket),guide:PR.cleanGuide(pr.guide)}));
  // 音樂：上傳的音檔存成 audio/<曲子>.<副檔名>，其他設定寫進 music.json
  const music=C.clone(scene.music||{});const EXT={mpeg:'mp3',mp3:'mp3',mp4:'m4a','x-m4a':'m4a',aac:'m4a',ogg:'ogg',wav:'wav','x-wav':'wav'};
  const keepAudio=new Set();
  for(const [id,sg] of Object.entries(music.songs||{})){
    if(!/^[\w-]+$/.test(id))throw Error('曲子 id 不合法：'+id);
    if(sg&&typeof sg.file==='string'&&sg.file.startsWith('data:')){const m=/^data:audio\/([\w.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(sg.file);if(!m||!EXT[m[1]])throw Error('音檔格式錯誤（請用 mp3、m4a、ogg）：'+id);
      fs.mkdirSync(path.join(ROOT,'audio'),{recursive:true});const rel='audio/'+id+'.'+EXT[m[1]];fs.writeFileSync(path.join(ROOT,rel),Buffer.from(m[2],'base64'));
      sg.file=rel;scene.music.songs[id].file=rel;changed=true}
    if(sg&&sg.file)keepAudio.add(sg.file);
  }
  if(fs.existsSync(path.join(ROOT,'audio')))for(const f of fs.readdirSync(path.join(ROOT,'audio')))if(!keepAudio.has('audio/'+f))fs.unlinkSync(path.join(ROOT,'audio',f));
  fs.writeFileSync(path.join(HERE,'music.json'),JSON.stringify(music));
  // 文字分頁改過的房間名稱、展品名稱
  for(const [rid,r] of Object.entries(rooms))if(base[rid]){TX.roomTexts(r,base[rid],scene.texts);place(rid,r)}
  fs.writeFileSync(path.join(HERE,'rooms.json'),JSON.stringify(rooms));
  // 已經烤進 rooms.json，遊戲不需要再套一次覆寫
  fs.writeFileSync(path.join(HERE,'scene_overrides.json'),'{}\n');
  if(changed)fs.writeFileSync(scenePath,JSON.stringify(scene,null,1));
}
// 玻璃展櫃的遮擋圖：img/rooms/scene-<房>-glass.webp；沒有玻璃家具就刪掉舊檔
function writeGlass(r,room,owner,assetOf){
  const src=r.img.replace(/\.webp$/,'-glass.webp'),file=path.join(ROOT,src),atlas=C.glassAtlas(N.env,room,r.occ,owner,assetOf);
  C.setGlass(r,atlas,src);if(atlas)fs.writeFileSync(file,atlas.canvas.toBuffer('image/webp',80));else fs.rmSync(file,{force:true});
}
// 沿用舊房間資料時，只幫輪廓和現在的家具完全一樣的遮擋加上玻璃
function legacyGlass(rid,r,room,assetOf){
  const owner=[];r.occ.forEach(q=>delete q.glass);
  for(const o of room.layers||[]){const a=assetOf(o.asset);if(!a||!C.hasGlass(o,a))continue;
    for(const n of C.occluders(o,a)){const i=r.occ.findIndex(q=>JSON.stringify(q.p)===JSON.stringify(n.p));if(i>=0){r.occ[i].glass=1;owner[i]=o.id}}}
  writeGlass(r,room,owner,assetOf);
}
// 白天、傍晚、晚上、凌晨各一張（2026-12-23：以前三個時段黏成一張，晚上逛博物館要多下載兩個用不到的時段）
async function renderRoom(rid,room,rel,assetOf){
  const imgs=await baseImages(rid,room);
  const day=C.compose(N.env,{day:imgs.day,dayTf:imgs.dayTf},room.layers||[],assetOf,room.lights,0);
  fs.writeFileSync(path.join(ROOT,rel),day.toBuffer('image/webp',82));
  for(const p of [1,2,3]){const c=C.compose(N.env,{day:imgs.day,dayTf:imgs.dayTf,periodImg:imgs.periods[p],periodTf:imgs.periodTf[p],lut:imgs.lut[p],tintOnly:!imgs.periods[p]},room.layers||[],assetOf,room.lights,p);
    fs.writeFileSync(path.join(ROOT,rel.replace(/\.webp$/,'_'+p+'.webp')),c.toBuffer('image/webp',80))}
  fs.rmSync(path.join(ROOT,rel.replace(/\.webp$/,'-periods.webp')),{force:true});
}
// 底圖：預設用 editor/assets/bases/<房>_<時段>.webp；底圖分頁換過的用自訂圖。
// 自訂了白天、但沒有自訂某個時段：用原本「白天→該時段」的色調對應表調色。
async function baseImages(rid,room){
  const bg=room.background||{},per=bg.periods||[],out={periods:[],periodTf:[],lut:[]};
  const def=await Promise.all([0,1,2,3].map(p=>N.loadImageFile(`editor/assets/bases/${rid}_${p}.webp`)));
  const up=async id=>{if(!id)return null;const u=JSON.parse(fs.readFileSync(path.join(HERE,'scene.json'),'utf8')).uploads?.[id];if(!u)throw Error('找不到底圖 '+id);return N.loadImage(u.data?Buffer.from(u.data.split(',')[1],'base64'):fs.readFileSync(path.join(ROOT,u.src)))};
  out.day=(await up(per[0]))||def[0];out.dayTf=per[0]?bg.tf?.[0]||null:null;
  for(const p of [1,2,3]){
    const own=await up(per[p]);
    if(own){out.periods[p]=own;out.periodTf[p]=bg.tf?.[p]||null}
    else if(!per[0]){out.periods[p]=def[p];out.periodTf[p]=null}
    else{out.periods[p]=null;const D=data(def[0]),T=data(def[p]);out.lut[p]=C.lutFrom(D,T)}
  }
  return out;
}
function data(im){const c=N.createCanvas(1500,1000),g=c.getContext('2d');g.drawImage(im,0,0,1500,1000);return g.getImageData(0,0,1500,1000).data}
main().catch(e=>{console.error('重建失敗：'+e.message);process.exit(1)});
