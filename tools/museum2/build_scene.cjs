#!/usr/bin/env node
/* 由 scene.json（場景編輯器的存檔）重建遊戲用的房間：
   - img/rooms/scene-<房>.webp（白天）與 scene-<房>-periods.webp（傍晚／晚上／凌晨直向三張）
   - tools/museum2/rooms.json（可走遮罩、遮擋、互動點、特效位置，全部依家具目前的位置算好）
   - 新上傳的圖（scene.json 裡的 data:）存成 editor/assets/uploads/<id>.webp，scene.json 改成檔案路徑
   之後執行 python3 tools/museum2/build.py 產生 index.html。
   用法：node tools/museum2/build_scene.cjs [--rooms lobby,pets] [--no-images] */
const fs=require('fs'),path=require('path');
const C=require('./scene_core.js'),N=require('./scene_node.cjs'),TX=require('./text_core.js');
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
  for(const r of Object.values(scene.rooms))for(const b of r.background?.periods||[])if(b)used.add(b);
  for(const ac of Object.values(scene.actors||{}))for(const u of Object.values(ac.sprites||{}))if(u)used.add(u);
  for(const id of Object.keys(scene.uploads||{}))if(!used.has(id)){delete scene.uploads[id];changed=true}
  const {assetOf}=await N.loadAssets(scene);
  const rooms=JSON.parse(fs.readFileSync(path.join(HERE,'rooms.json'),'utf8'));
  for(const [rid,b] of Object.entries(base)){
    if(only&&!only.includes(rid))continue;
    const room=scene.rooms[rid]||{layers:[]};
    if(room.legacy){console.log(rid,'沿用舊房間（素材未齊）');continue}
    const missing=(room.layers||[]).filter(o=>!assetOf(o.asset)).map(o=>o.asset);
    if(missing.length)throw Error(rid+' 缺少素材：'+[...new Set(missing)].join(', '));
    const baked=C.bakeRoom(rid,b,room,assetOf);
    baked.img='img/rooms/scene-'+rid+'.webp';delete baked.ground;
    rooms[rid]=baked;
    if(process.argv.includes('--no-images'))continue;
    const imgs=await baseImages(rid,room);
    const lut=[1,2,3].map(p=>imgs.lut[p]);
    const day=C.compose(N.env,{day:imgs.day,dayTf:imgs.dayTf},room.layers||[],assetOf,room.lights,0);
    fs.writeFileSync(path.join(ROOT,baked.img),day.toBuffer('image/webp',82));
    const atlas=N.createCanvas(1500,3000),ag=atlas.getContext('2d');
    for(const p of [1,2,3]){const c=C.compose(N.env,{day:imgs.day,dayTf:imgs.dayTf,periodImg:imgs.periods[p],periodTf:imgs.periodTf[p],lut:lut[p-1],tintOnly:!imgs.periods[p]},room.layers||[],assetOf,room.lights,p);ag.drawImage(c,0,(p-1)*1000)}
    fs.writeFileSync(path.join(ROOT,'img/rooms/scene-'+rid+'-periods.webp'),atlas.toBuffer('image/webp',80));
    console.log(rid,'ok');
  }
  // 人物：名冊、時間表；自訂角色的圖輸出到 img/spr/u_<角色>_<n>.webp
  const actors=C.clone(scene.actors||C.defaultActors(base));
  for(const [id,a] of Object.entries(actors)){
    if(a.sprites&&Object.values(a.sprites).some(Boolean)){
      const order=a.pet?['idle','walk','sleep']:['down','left','right','up'],H=a.pet?200:300,name='u_'+id.replace(/[^\w-]/g,'');
      const src=k=>a.sprites[k]&&assetOf(a.sprites[k]);
      const sizes=[];
      for(const [i,k] of order.entries()){
        // 缺的方向：左右互相鏡像，其他用第一張
        let im=src(k),flip=false;if(!im&&k==='left'&&src('right')){im=src('right');flip=true}if(!im&&k==='right'&&src('left')){im=src('left');flip=true}
        if(!im)im=src(order.find(x=>src(x)));
        const iw=im.image.width,ih=im.image.height,w=Math.max(1,Math.round(iw*H/ih)),c=N.createCanvas(w,H),g=c.getContext('2d');
        if(flip){g.translate(w,0);g.scale(-1,1)}g.drawImage(im.image,0,0,w,H);
        fs.writeFileSync(path.join(ROOT,'img/spr',name+'_'+i+'.webp'),c.toBuffer('image/webp',90));sizes.push([w,H]);
      }
      a.spr=name;a.sizes=sizes;
    }
    delete a.sprites;
  }
  fs.writeFileSync(path.join(HERE,'actors.json'),JSON.stringify(actors));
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
  for(const [rid,r] of Object.entries(rooms))if(base[rid])TX.roomTexts(r,base[rid],scene.texts);
  fs.writeFileSync(path.join(HERE,'rooms.json'),JSON.stringify(rooms));
  // 已經烤進 rooms.json，遊戲不需要再套一次覆寫
  fs.writeFileSync(path.join(HERE,'scene_overrides.json'),'{}\n');
  if(changed)fs.writeFileSync(scenePath,JSON.stringify(scene,null,1));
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
