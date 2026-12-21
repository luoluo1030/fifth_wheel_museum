/* 把 scene.json 的 texts（文字分頁改過的文字）套到遊戲原始碼，結果印到 stdout。build.py 會呼叫。
   用法：node tools/museum2/text_apply.cjs museum2.html */
const fs=require('fs'),path=require('path'),T=require('./text_core.js');
const name=process.argv[2],src=fs.readFileSync(path.join(__dirname,name),'utf8');
const scene=JSON.parse(fs.readFileSync(path.join(__dirname,'scene.json'),'utf8'));
process.stdout.write(T.apply(name,src,scene.texts||{}));
