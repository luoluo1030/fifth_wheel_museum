/* 把一間或多間房還原成換範本以前的樣子（底圖、家具、互動點、門、人物位置）：
   node tools/museum2/base_restore.cjs life music
   還原後要再跑 npm run build:scene 和 python3 tools/museum2/build.py。換範本之後在這些房間做的修改會被蓋掉。 */
const fs=require('fs'),path=require('path');
const here=__dirname,root=path.join(here,'../..'),old=JSON.parse(fs.readFileSync(path.join(here,'base_v1/rooms.json'),'utf8'));
const read=f=>JSON.parse(fs.readFileSync(path.join(here,f),'utf8')),ids=process.argv.slice(2);
if(!ids.length||ids.some(r=>!old.base[r])){console.error('請給房間代號：'+Object.keys(old.base).join(' '));process.exit(1)}
const base=read('rooms_base.json'),raw=fs.readFileSync(path.join(here,'scene.json'),'utf8'),scene=JSON.parse(raw);
for(const r of ids){
  for(let i=0;i<4;i++)fs.copyFileSync(path.join(here,`base_v1/bases/${r}_${i}.webp`),path.join(root,`editor/assets/bases/${r}_${i}.webp`));
  base[r]=old.base[r];
  if(old.rooms[r])scene.rooms[r]=old.rooms[r];else delete scene.rooms[r];
  for(const [id,a] of Object.entries(old.actors||{}))(a.slots||[]).forEach((s,i)=>{
    const now=scene.actors?.[id]?.slots?.[i];
    if(s.room===r&&now?.room===r)for(const k of ['x','y','area','route'])if(s[k]!==undefined)now[k]=s[k];
  });
}
fs.writeFileSync(path.join(here,'rooms_base.json'),JSON.stringify(base));
fs.writeFileSync(path.join(here,'scene.json'),JSON.stringify(scene,null,1)+(raw.endsWith('\n')?'\n':''));
console.log('已還原：'+ids.join('、'));
