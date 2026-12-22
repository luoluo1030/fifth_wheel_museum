/* 電子門票與樓層導覽：預設不存檔、整理後穩定、輸出圖檔、合併單位、導覽畫面用設定。 */
const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.join(__dirname,'..'),P=require(root+'/print_core.js'),M=require(root+'/scene_merge.js'),{createCanvas}=require('@napi-rs/canvas');
const read=f=>JSON.parse(fs.readFileSync(root+'/'+f,'utf8')),base=read('rooms_base.json');
// 沒改過就不存
assert.strictEqual(P.cleanTicket(null),null);assert.strictEqual(P.cleanTicket(P.ticket(null)),null);assert.deepStrictEqual(P.cleanGuide({}),{});
assert.deepStrictEqual(P.cleanGuide(P.guideFull({})),{},'補滿預設再整理要變回空的');
// 改過：整理兩次一樣、壞資料會被擋掉
const t=P.ticket(null);t.els.find(e=>e.id==='title').text='生日門票';t.els.push({id:'pic',t:'img',src:'upload-a1',x:1,y:2,w:30,h:40},{id:'bad',t:'img',src:'https://x/y.png',x:0,y:0,w:1,h:1},{id:'pic',t:'text',text:'重複'});
t.bg='upload-b2';t.colors[0].dark='red';t.avatars.push({id:'me',src:'upload-a1',name:'我'},{id:'who',actor:'luoluo',name:'角色'});t.els.find(e=>e.id==='seal').src='upload-s3';
const c=P.cleanTicket(t);assert.deepStrictEqual(P.cleanTicket(c),c);assert.strictEqual(c.els.filter(e=>e.id==='pic').length,1);assert(!c.els.some(e=>e.id==='bad'));assert.strictEqual(c.colors[0].dark,'#35584a');
assert.deepStrictEqual(P.uploads(c,{rooms:{lobby:{img:'upload-g4'}}}).sort(),['upload-a1','upload-b2','upload-g4','upload-s3']);
// 重建：同一張圖只輸出一次，路徑換成檔案，遊戲再整理一次不變
const b=P.bake(c,{rooms:{lobby:{img:'upload-g4',intro:'新介紹'}}},()=>[3000,1500]);
assert.deepStrictEqual(b.files.map(f=>[f.path,f.w,f.h]),[['img/ticket/u_b2.webp',1600,800],['img/ticket/u_s3.webp',1200,600],['img/ticket/u_a1.webp',1200,600],['img/guide/u_g4.webp',900,450]].sort((x,y)=>b.files.findIndex(f=>f.path===x[0])-b.files.findIndex(f=>f.path===y[0])));
assert.deepStrictEqual(P.ticket(b.ticket),b.ticket);assert.strictEqual(P.guideFull(P.cleanGuide(b.guide)).rooms.lobby.img,'img/guide/u_g4.webp');
assert.throws(()=>P.bake(c,{},()=>null),/找不到/);
// 畫得出來，隱藏的元件不畫，暱稱會自動帶入
// 比對畫了哪些字，不比對像素：CI 的機器沒有字型，文字會畫成空白
const texts=(doc,name)=>{const g=createCanvas(P.TW,P.TH).getContext('2d'),out=[],fill=g.fillText.bind(g);g.fillText=(s,...a)=>{out.push(String(s));fill(s,...a)};P.draw(g,doc,{name,date:'2026-12-22',serial:'FW-20261222-0A1B2C',color:'forest',avatar:'c_visitor'});return out};
const a0=texts(P.ticket(null),'測試暱稱');for(const s of ['測試暱稱','2026-12-22','FW-20261222-0A1B2C'])assert(a0.some(x=>x.includes(s)),s+' 沒有畫在門票上');
const h=P.ticket(null);h.els.find(e=>e.id==='name').hide=1;const a1=texts(h,'測試暱稱');assert(!a1.some(x=>x.includes('測試暱稱')),'隱藏的元件不能畫');assert.strictEqual(a1.length,a0.length-1);
for(const id of ['name','date','serial'])assert(P.TICKET.els.find(e=>e.id===id).bind,id+' 要自動帶入');
// 合併：門票整份、導覽每間房各一個單位
const B={rooms:{}},site={rooms:{},guide:{rooms:{lobby:{intro:'站上'}}}},mine={rooms:{},ticket:c,guide:{rooms:{music:{intro:'我的'}}},layout:{a:{col:1,row:1}}};
const m=M.merge(B,mine,site);assert.deepStrictEqual(m.conflicts,[]);assert.deepStrictEqual(m.scene.ticket,c);assert.deepStrictEqual(m.scene.layout,mine.layout);assert.deepStrictEqual(Object.keys(m.scene.guide.rooms).sort(),['lobby','music']);
const m2=M.merge(B,{rooms:{},ticket:c},{rooms:{},ticket:h});assert.deepStrictEqual(m2.conflicts.map(x=>x.key),['ticket']);assert.deepStrictEqual(M.useSite(m2.scene,m2.conflicts[0]).ticket,h);
// 導覽展品：預設不列密門、寶箱、出口；改過照順序，消失的展品略過
const full=P.guideFull({rooms:{lobby:{items:[{hot:'desk',text:'服務台'},{hot:'nope'}]}}});assert.deepStrictEqual(P.guideItems(full,'lobby',base.lobby),['服務台']);
for(const [id,r] of Object.entries(base))if(!r.reserved){assert(P.guideFull({}).rooms[id].intro!==P.GUIDE.closed,id+' 少了預設介紹');assert(!P.defItems(r).some(x=>['secret','chest','exit'].includes(x.hot)))}
// 路線：跟著房間的門走
const ctx={MuseumPrint:P};vm.runInNewContext(fs.readFileSync(root+'/guide_view.js','utf8')+';this.V=MuseumGuideView',ctx);
assert.deepStrictEqual([...ctx.V.path(base,'lobby','hall2')],['lobby','hall2']);assert.strictEqual(ctx.V.name({cfg:P.guideFull({rooms:{lobby:{name:'入口'}}}),ROOMS:base},'lobby'),'1F 入口');
// 正式版目前的設定可以用
const now=read('print.json');assert.deepStrictEqual(P.cleanTicket(now.ticket),now.ticket);assert(P.ticket(now.ticket).avatars.some(a=>!a.hide),'至少要有一個頭像');
console.log('print test ok');
