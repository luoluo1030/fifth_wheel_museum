/* 匿名使用統計：只在正式網站送、尊重不要追蹤、不帶代號、切到背景時的時間不算 */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../museum2.html'),'utf8');
const i=src.indexOf('const stat=(()=>{'),code=src.slice(i,src.indexOf('\n})();',i)>0&&src.indexOf('})();\n',src.indexOf('(e,room)=>',i))+5);
function make({host='luoluo1030.github.io',search='',dnt=null,gpc=false,preview=null}={}){
  const h={},sent=[],doc={visibilityState:'visible'};let now=0;
  const stat=new Function('location','PREVIEW','navigator','addEventListener','document','matchMedia','Date','let AWAY=false;'+code.replace('const away=a=>{','const away=a=>{AWAY=a;')+';return stat')(
    {hostname:host,search},preview,{doNotTrack:dnt,globalPrivacyControl:gpc,sendBeacon:(u,b)=>{sent.push([u,JSON.parse(b)]);return true}},(k,f)=>{h[k]=f},doc,()=>({matches:true}),{now:()=>now+1});
  return{stat,sent,tick:ms=>{now+=ms},see:v=>{doc.visibilityState=v;h.visibilitychange?.()},hide:()=>h.pagehide?.()}}
{const g=make();g.stat('','lobby');g.tick(600000);g.see('hidden');assert.deepEqual(g.sent.map(x=>x[1]),[{e:['open'],m:0}],'只打開沒走動：不算遊玩時間');
  g.see('visible');g.stat('','atrium');g.stat('','atrium');g.stat('','lobby');g.stat('chest');g.tick(150000);g.see('hidden');
  assert.deepEqual(g.sent[1][1],{e:['play','mob','room:atrium','room:lobby','chest'],m:2});
  g.tick(3600000);g.see('visible');g.tick(40000);g.hide();assert.deepEqual(g.sent[2][1],{e:[],m:1},'背景一小時不算，零頭會累計');
  g.hide();assert.equal(g.sent.length,3,'沒有新東西就不送');assert.ok(g.sent.every(x=>Object.keys(x[1]).join()==='e,m'),'沒有多帶任何欄位')}
{const g=make();g.stat('','lobby');g.stat('','atrium');g.tick(60000);g.stat.away(true);g.tick(600000);g.see('hidden');g.see('visible');g.tick(60000);g.stat.away(false);g.tick(120000);g.hide();
  assert.equal(g.sent.reduce((n,x)=>n+x[1].m,0),3,'切到主網站別頁的時間不算')}
for(const o of [{host:'localhost'},{search:'?debug'},{dnt:'1'},{gpc:true},{preview:{}}]){const g=make(o);g.stat('','lobby');g.stat('','atrium');g.stat('chest');g.hide();assert.equal(g.sent.length,0,JSON.stringify(o))}
console.log('匿名統計測試通過');
