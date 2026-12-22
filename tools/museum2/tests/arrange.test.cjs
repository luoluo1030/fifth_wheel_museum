// 全館配置：換位置後門要成對、走得到；沒有設定時和原本一模一樣
const assert=require('assert'),fs=require('fs'),L=require('../layout_core.js'),N=require('../navigation.js');
const read=f=>JSON.parse(fs.readFileSync(__dirname+'/../'+f)),base=read('rooms_base.json'),built=read('rooms.json'),scene=read('scene.json');
{ // 預設配置＝原始資料
  const p=L.plan(base,{},{});for(const id in base){const r=L.apply(id,{},p);assert.deepStrictEqual(r.doors,base[id].doors,id);assert.strictEqual(r.dx,undefined)}
  assert.ok(p.pairs.every(q=>q.ok));assert.deepStrictEqual(L.unreachable(p),[]);
}
{ // rooms.json 要和 scene.json 的配置一致
  const p=L.plan(base,scene.layout,scene.rooms);assert.deepStrictEqual(L.unreachable(p),[]);
  for(const [id,r] of Object.entries(built)){assert.strictEqual(r.col+','+r.row,p.cells[id].col+','+p.cells[id].row,id+' 位置');assert.deepStrictEqual(Object.fromEntries(Object.entries(r.doors).map(([d,v])=>[d,v.to])),p.links[id],id+' 的門')}
}
const navs={},snapOf=id=>(x,y)=>(navs[id]??=new N.Room(built[id].mask,{})).safePoint(x,y);
let checked=0,opened=0;
for(const fl of [1,2]){const ids=Object.keys(base).filter(id=>base[id].floor===fl);
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
    const lay=L.swap(base,{},ids[i],ids[j]),p=L.plan(base,lay,scene.rooms);
    for(const id of [ids[i],ids[j]]){const r=L.apply(id,{},p,snapOf(id));
      for(const [d,v] of Object.entries(r.doors)){assert.strictEqual(p.links[v.to][L.OPP[d]],id,'門要成對');const nav=(snapOf(id)(...base[id].center),navs[id]),a=nav.safePoint(v.x,v.y),s=nav.safePoint(v.sx,v.sy);
        assert.ok(a&&s&&nav.path(...a,...s)&&nav.path(...nav.safePoint(...built[id].center),...s),id+' '+d+' 走得通');checked++;if(!base[id].doors[d])opened++}}
    assert.deepStrictEqual(L.swap(base,lay,ids[i],ids[j]),{},'換兩次回到原位');
  }}
assert.ok(opened>20,'南邊、東邊會自動補出入口');
{ // 遊戲館的牆上沒有門，換到最前面就走不到；手動加出入口後恢復
  const lay=L.swap(base,{},'game','travel');assert.deepStrictEqual(L.unreachable(L.plan(base,lay,{})),['game']);
  const p=L.plan(base,lay,{game:{points:{doors:{N:{add:1}}}}});assert.deepStrictEqual(L.unreachable(p),[]);assert.ok(L.apply('game',{},p).doors.N.to==='cinema');
}
assert.deepStrictEqual(L.clean(base,{game:{col:1,row:1}}),{},'兩間疊在同一格不合法');
assert.deepStrictEqual(L.clean(base,{game:{dx:999,dy:0}}),{game:{dx:150}});
assert.deepStrictEqual(L.swap(base,{},'game','hall2'),{},'不能跨樓層');
console.log('PASS: 全館配置（'+checked+' 扇門、其中 '+opened+' 個自動補的出入口）');
