// 節慶佈置：差異存檔、套回、日期判斷、音樂
const assert=require('assert'),C=require('../scene_core.js');
const room={layers:[{id:'a',x:1},{id:'b',x:2},{id:'c',x:3}],lights:[{id:'l1'}]};
assert.strictEqual(C.festDiff(room,C.festRoom(room,null)),null,'沒改就沒有差異');
const w=C.festRoom(room,null);w.layers[0].x=5;w.layers[1].hidden=true;w.layers.splice(2,1);w.layers.push({id:'n',x:9});w.lights.push({id:'l2'});
const d=C.festDiff(room,w);
assert.deepStrictEqual(C.festRoom(room,d).layers,w.layers,'套回差異要得到同一個房間');
assert.strictEqual(C.festRoom(room,d).lights.length,2);
assert.deepStrictEqual(room.layers.map(o=>o.id),['a','b','c'],'平常的房間不受影響');
// 平常之後新增的家具，節慶版也要出現在原本的位置
const room2={...room,layers:[room.layers[0],{id:'z',x:0},...room.layers.slice(1)]};
assert.deepStrictEqual(C.festRoom(room2,d).layers.map(o=>o.id),['a','z','b','n']);
const ev={x:{from:'12-20',to:'12-26'},y:{from:'12-31',to:'01-03'},z:{from:'12-24',to:'12-25',off:1},bad:{from:'1220',to:'x'}};
assert.strictEqual(C.activeEvent(ev,'12-22'),'x');assert.strictEqual(C.activeEvent(ev,'01-02'),'y');assert.strictEqual(C.activeEvent(ev,'12-31'),'y');assert.strictEqual(C.activeEvent(ev,'12-27'),null);
const m=C.festMusic({rooms:{lobby:{song:'lobby',periods:['a','b']}}},{music:{'*':'xmas',music:'jazz'}},['lobby','music','pets']);
assert.deepStrictEqual(m.rooms.lobby,{song:'xmas',periods:[]});assert.strictEqual(m.rooms.music.song,'jazz');assert.strictEqual(m.rooms.pets.song,'xmas');
console.log('PASS: 節慶差異存檔、套回、日期與音樂');
