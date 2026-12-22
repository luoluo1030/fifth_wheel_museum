// 草稿與網站版本合併：舊草稿不能蓋掉網站的新內容
const assert=require('assert'),M=require('../scene_merge.js');
const old={rooms:{a:{legacy:true,layers:[]},b:{layers:[1]},c:{layers:[1]},d:{layers:[1]}},uploads:{},texts:{x:'1'},actors:{p:{n:1}},music:{songs:{},rooms:{},sfx:{}}};
const site={...old,rooms:{a:{layers:[1,2,3]},b:{layers:[1]},c:{layers:[9]},d:{layers:[7]}},uploads:{u1:{src:'f.webp'}},texts:{x:'1',y:'2'}};
const mine={...old,rooms:{...old.rooms,b:{layers:[1,5]},d:{layers:[8]}},uploads:{u1:{data:'data:'},u2:{data:'data:2'}},texts:{},events:{e:{name:'n'}}};
{ // 記得起點
  const r=M.merge(old,mine,site);
  assert.deepStrictEqual(r.scene.rooms,{a:{layers:[1,2,3]},b:{layers:[1,5]},c:{layers:[9]},d:{layers:[8]}});
  assert.deepStrictEqual(r.conflicts.map(c=>c.map+'/'+c.key),['rooms/d'],'兩邊都改過才算衝突');
  assert.deepStrictEqual(r.scene.texts,{y:'2'},'我刪掉的不會回來，網站新增的會進來');
  assert.deepStrictEqual(r.scene.events,{e:{name:'n'}});
  assert.deepStrictEqual(r.scene.uploads,{u1:{src:'f.webp'},u2:{data:'data:2'}});
  M.useSite(r.scene,r.conflicts[0]);assert.deepStrictEqual(r.scene.rooms.d,{layers:[7]});
}
{ // 2026-12-22 的狀況：舊草稿沒有起點，還留著 legacy 房間
  const r=M.merge(null,mine,site);
  assert.deepStrictEqual(r.scene.rooms.a,{layers:[1,2,3]},'legacy 房間不能蓋掉已經能編輯的房間');
  assert.ok(!r.conflicts.some(c=>c.key==='a'));
  assert.deepStrictEqual(r.conflicts.filter(c=>c.map==='rooms').map(c=>c.key),['b','c','d'],'不知道是誰改的都要問');
}
{ // 全館配置整份算一個單位
  const A={a:{col:1},b:{col:0}},B={a:{col:2},c:{col:0}},w=l=>({...old,layout:l});
  assert.deepStrictEqual(M.merge(w({}),w(A),w({})).scene.layout,A);assert.deepStrictEqual(M.merge(old,old,w(A)).scene.layout,A);assert.ok(!M.merge(w(A),w({}),w(A)).scene.layout,'還原配置也算修改');
  const r=M.merge(w({}),w(A),w(B));assert.strictEqual(r.conflicts.length,1);assert.deepStrictEqual(M.useSite(r.scene,r.conflicts[0]).layout,B);
}
assert.ok(M.same({a:1,b:2},{b:2,a:1}),'欄位順序不算修改');
assert.strictEqual(M.merge(site,site,site).conflicts.length,0);
console.log('PASS: 草稿與網站版本合併');
