/* Node 端讀取場景素材（家具圖集、自訂圖、底圖），給 build_scene.cjs、遷移腳本與測試使用。
   需要 @napi-rs/canvas（npm ci）。 */
const fs=require('fs'),path=require('path');
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const ROOT=path.resolve(__dirname,'..','..');
const env={canvas:(w,h)=>createCanvas(w,h),image:src=>loadImage(src)};
async function pixels(src){const im=await loadImage(src),c=createCanvas(im.width,im.height),g=c.getContext('2d');g.drawImage(im,0,0);return {image:im,pixels:g.getImageData(0,0,im.width,im.height).data,pixelWidth:im.width,width:im.width,height:im.height}}
function readPacks(dir=path.join(ROOT,'editor/assets/packs')){
  const window={};
  for(const f of fs.readdirSync(dir))if(f.endsWith('.js')&&f!=='manifest.js')new Function('window',fs.readFileSync(path.join(dir,f),'utf8'))(window);
  return window.MuseumObjectPacks||{};
}
async function loadAssets(scene,{dir}={}){
  const packs=readPacks(dir),assets={};
  for(const [id,p] of Object.entries(packs)){const a=await pixels(p.atlas);for(const o of p.objects)assets[o.id]={...a,rect:o.rect,name:o.name,z:o.z,room:id}}
  for(const [id,u] of Object.entries(scene.uploads||{})){const src=u.data||path.join(ROOT,u.src);const a=await pixels(src.startsWith('data:')?src:fs.readFileSync(src));assets[id]={...a,rect:[0,0,a.width,a.height],name:u.name,room:'uploads'}}
  return {packs,assets,assetOf:id=>assets[id]};
}
async function loadImageFile(rel){const p=path.join(ROOT,rel);return fs.existsSync(p)?loadImage(fs.readFileSync(p)):null}
module.exports={ROOT,env,pixels,readPacks,loadAssets,loadImageFile,createCanvas,loadImage};
