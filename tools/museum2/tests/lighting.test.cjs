// 時段房間圖：只下載現在這個時段的一張，抓不到才退回白天；每個時段的檔案都在、大小正確
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=fs.readFileSync(process.argv[2]||__dirname+'/../museum2.html','utf8'),ROOT=path.join(__dirname,'../../..');
const i=src.indexOf('// 房間圖：白天'),snippet=src.slice(i,src.indexOf('const sprSrc='));assert(i>0&&snippet.includes('const pic='));
const calls=[],gone=new Set(['img/rooms/scene-pets_3.webp','img/spr/x_1.webp']);
const c=vm.createContext({PIC:{},PREVIEW:null,loadImg:async s=>{calls.push(s);return gone.has(s)?null:{src:s}}});
vm.runInContext(snippet+'\nthis.pic=pic;',c);
(async()=>{
  for(const p of [1,2,3]){const n=calls.length,f='img/rooms/scene-lobby_'+p+'.webp';assert.equal((await c.pic(f)).src,f);assert.deepEqual(calls.slice(n),[f])}
  assert.equal((await c.pic('img/rooms/scene-pets_3.webp')).src,'img/rooms/scene-pets.webp');
  assert.equal(await c.pic('img/spr/x_1.webp'),null);
  const n=calls.length;await c.pic('img/rooms/scene-lobby_1.webp');assert.equal(calls.length,n,'同一張不重抓');
  // 遊戲用到的每一間、每個時段都有檔案，而且沒有黏在一起的舊檔
  const {loadImage}=require('@napi-rs/canvas'),rooms=JSON.parse(fs.readFileSync(__dirname+'/../rooms.json','utf8')),fests=JSON.parse(fs.readFileSync(__dirname+'/../festivals.json','utf8'));
  const imgs=[...Object.values(rooms),...Object.values(fests).flatMap(e=>Object.values(e.rooms))].map(r=>r.img).filter(x=>/\/scene-/.test(x));assert(imgs.length>=14);
  for(const f of imgs)for(const p of [1,2,3]){const g=path.join(ROOT,f.replace(/\.webp$/,'_'+p+'.webp')),im=await loadImage(g);assert.deepEqual([im.width,im.height],[1500,1000],g)}
  assert.deepEqual(fs.readdirSync(path.join(ROOT,'img/rooms')).filter(f=>/^scene-.*-periods\.webp$/.test(f)),[]);
  console.log('PASS: 時段房間圖只抓一張、會退回白天，'+imgs.length+' 間的檔案齊全');
})().catch(e=>{console.error(e);process.exit(1)});
