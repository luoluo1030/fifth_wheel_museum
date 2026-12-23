/* 文字分頁：找得到遊戲文字、套用後程式仍然正確、房間與展品名稱會更新。 */
const fs=require('fs'),assert=require('assert'),path=require('path'),vm=require('vm');
const root=path.join(__dirname,'..'),T=require(root+'/text_core.js');
const base=JSON.parse(fs.readFileSync(root+'/rooms_base.json'));
const cat=JSON.parse(fs.readFileSync(root+'/texts_catalog.json'));
assert(cat.items.length>400,'文字清單太少');
for(const f of ['museum2.html','doodle.js','gene.js','board.js','guide_view.js']){
  const src=fs.readFileSync(path.join(root,f),'utf8'),lits=T.extract(f,src);
  assert.strictEqual(T.apply(f,src,{}),src,f+' 沒改文字時要完全一樣');
  assert.strictEqual(T.apply(f,src,Object.fromEntries(lits.map(l=>[l.raw,l.text]))),src,f+' 改回原文要完全一樣');
  // 每句都改（含引號、換行），程式還能解析
  const map={};for(const l of lits)map[l.raw]=l.text+"'\"`\n改";const out=T.apply(f,src,map);
  const js=f.endsWith('.html')?out.split('<script>').at(-1).split('</script>')[0].replace(/%%[A-Z_]+%%/g,'0'):out;
  assert.doesNotThrow(()=>new vm.Script(js),f+' 套用後語法錯誤');
  for(const l of lits.slice(0,50))if(l.kind==='str')assert(out.includes(l.text.split("'")[0].split('\n')[0]),f+' 找不到改過的文字');
}
// 樣板字串：⟨n⟩ 對回程式
const tpl='const a=`你有 ${n} 個章（${m}）`;';const [lit]=T.extract('x.js',tpl);
assert.strictEqual(lit.text,'你有 ⟨1⟩ 個章（⟨2⟩）');
assert.strictEqual(T.apply('x.js',tpl,{[lit.raw]:'章：⟨1⟩／⟨2⟩'}),'const a=`章：${n}／${m}`;');
assert.deepStrictEqual(T.check(lit,'只剩 ⟨1⟩'),['少了 ⟨2⟩（程式會填入的內容）']);
// 含 HTML 的字串只改裡面的文字
const html="el.innerHTML='<b title=\"提示\">你好</b>世界';";const hl=T.extract('x.js',html).map(l=>l.text).sort();
assert.deepStrictEqual(hl,['世界','你好','提示'].sort());
assert.strictEqual(T.apply('x.js',html,{'你好':'哈囉'}),"el.innerHTML='<b title=\"提示\">哈囉</b>世界';");
// 房間、展品名稱
const r=JSON.parse(JSON.stringify(base.lobby));T.roomTexts(r,base.lobby,{[base.lobby.name]:'新大廳',[base.lobby.hot[0].lab]:'新展品'});
assert.strictEqual(r.name,'新大廳');assert.strictEqual(r.hot[0].lab,'新展品');
T.roomTexts(r,base.lobby,{});assert.strictEqual(r.name,base.lobby.name,'改回原文');
console.log('text test ok:',cat.items.length,'句');
