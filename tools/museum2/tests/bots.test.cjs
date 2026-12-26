// 🤖 自動化控制室：燈號和「多久以前」的算法
const fs=require('fs'),path=require('path'),assert=require('assert');
const src=fs.readFileSync(path.join(__dirname,'../bots.js'),'utf8');
const BOTS=new Function('document','SITE',src+';return BOTS')({},'');
const now=Date.parse('2026-12-27T00:30:00+08:00');
assert.equal(BOTS.lamp({h:24,last:'2026-12-26'},now),'ok','昨天中午跑過，24 小時一次，還在兩倍時間內');
assert.equal(BOTS.lamp({h:24,last:'2026-12-23'},now),'late','超過兩天沒動靜就亮黃燈');
assert.equal(BOTS.lamp({h:0.5,last:'2026-12-27T00:00+08:00'},now),'ok');
assert.equal(BOTS.lamp({h:0.5,last:'2026-12-26T22:00+08:00'},now),'late');
assert.equal(BOTS.lamp({h:24},now),'off','沒有上次時間＝看不到');
assert.equal(BOTS.lamp({last:'2026-12-26'},now),'off','沒有排程間隔也是灰燈');
assert.equal(BOTS.lamp({h:24,last:'壞掉的日期'},now),'off');
assert.equal(BOTS.ago('2026-12-27T00:25+08:00',now),'5 分鐘前');
assert.equal(BOTS.ago('2026-12-26T21:30+08:00',now),'3 小時前');
assert.equal(BOTS.ago('2026-12-26',now),'昨天');
assert.equal(BOTS.ago('2026-12-20',now),'7 天前');
console.log('自動化控制室測試通過');
