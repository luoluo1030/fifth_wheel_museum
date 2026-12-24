/* 館員工作證：館內設定的預設／只存差異、合併、遊戲頁有帶到設定、展品和角色對得起來 */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const B=require('../badge_core.js'),M=require('../scene_merge.js'),rooms=require('../rooms.json'),root=path.join(__dirname,'../../..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
for(const c of [undefined,null,{},{style:'px'},B.full(null)])assert.deepStrictEqual(B.clean(c),{},'跟預設一樣就不存');
let c=B.set(null,'style','retro');assert.deepStrictEqual(c,{style:'retro'});c=B.set(c,'npc','noreen','');assert.deepStrictEqual(c,{style:'retro',npc:{noreen:''}});
assert.strictEqual(B.full(c).npc.noreen,undefined,'關掉預設的角色');assert.strictEqual(B.full(c).npc.luoluo,'l');
c=B.set(c,'npc','noreen','n');assert.deepStrictEqual(c,{style:'retro'},'改回預設就不留');
c=B.set(c,'hot','music.piano','b');assert.strictEqual(B.full(c).hot['music.piano'],'b');assert.strictEqual(B.full(c).hot['hall2.portraits'],'b');
assert.deepStrictEqual(B.clean({hot:{'lobby.elev':'l','a.b':'<x>'},npc:{x:'z'}}),{},'電梯不能換成工作證，不認得的值丟掉');
for(const k of Object.keys(B.DEF.hot)){const [r,h]=k.split('.');assert(rooms[r].hot.some(x=>x.id===h),k)}
// 編輯器存檔
const w=b=>({rooms:{},...(b?{badge:b}:{})});
assert.deepStrictEqual(M.merge(w(),w(c),w()).scene.badge,c);assert.deepStrictEqual(M.merge(w(),w(),w(c)).scene.badge,c);
assert.deepStrictEqual(M.merge(w(),w(c),w({style:'retro'})).conflicts.map(x=>x.key),['badge']);
// 遊戲頁
const html=read('index.html'),cfg=JSON.parse(read('tools/museum2/scene.json')).badge||{};
assert.deepStrictEqual(B.clean(cfg),cfg);assert(html.includes('const BADGE_CFG=PREVIEW?.badge||'+JSON.stringify(cfg)+';'),'index.html 要重建');
assert(!/%%BADGE/.test(html));assert(html.includes("'看工作證'"));
console.log('PASS: 館員工作證設定');
