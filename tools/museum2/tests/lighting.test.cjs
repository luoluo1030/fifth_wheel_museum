const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const path=process.argv[2]||__dirname+'/../museum2.html';
const src=fs.readFileSync(path,'utf8');
const snippet=src.slice(src.indexOf('// Keep original authored lighting'),src.indexOf('const sprSrc='));
assert(snippet.includes('drawImage')&&!snippet.includes('g.filter'));
const calls=[];
const c=vm.createContext({
  PIC:{},PREVIEW:null,
  loadImg:async src=>{calls.push(['load',src]);return src.endsWith('-periods.webp')?{src,width:1500,height:3000}:{src,width:1500,height:1000}},
  document:{createElement:()=>({getContext:()=>({drawImage:(im,...args)=>calls.push(['crop',args])})})}
});
vm.runInContext(snippet+'\nthis.pic=pic;',c);
(async()=>{
  for(let period=1;period<=3;period++){
    const r=await c.pic('img/rooms/layout-lobby_'+period+'.webp');
    assert.equal(r.width,1500);assert.equal(r.height,1000);
    assert.deepEqual(calls.at(-1),['crop',[0,(period-1)*1000,1500,1000,0,0,1500,1000]]);
  }
  await c.pic('img/rooms/scene-lobby_2.webp');assert.deepEqual(calls.at(-1),['crop',[0,1000,1500,1000,0,0,1500,1000]]);assert.deepEqual(calls.at(-2),['load','img/rooms/scene-lobby-periods.webp']);
  await c.pic('img/rooms/e1_2.webp');assert.deepEqual(calls.at(-1),['load','img/rooms/e1_2.webp']);
  await c.pic('img/rooms/layout-lobby.webp');assert.deepEqual(calls.at(-1),['load','img/rooms/layout-lobby.webp']);
  assert.equal(calls.filter(x=>x[0]==='crop').length,4);
  console.log('PASS: exact period art selection, 1500x1000 slices, original empty-room art and unchanged daylight route.');
})().catch(e=>{console.error(e);process.exit(1)});
