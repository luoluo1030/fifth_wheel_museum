/* 立體樓層導覽的模型：把 Blender 匯出的 .glb 縮成遊戲用的小檔 img/guide3d/model.bin。
   用法：npm i --no-save meshoptimizer@1.3.0 && node tools/museum2/guide3d_build.cjs <模型.glb> [容許誤差（公尺），預設 .02]
   模型的規定：每個物件叫「房間代號 | 部位」（lobby | Concierge），一間房 13.2 公尺見方，2F 比 1F 高 4.82。
   部位以 W、N 開頭（W stonework）的是牆，轉到背面時遊戲會自動把牆降低。

   model.bin 是 gzip，解開後：
     uint32 標頭長度、標頭 JSON（補空白到 4 的倍數）、
     位置 x、y、z（各 int16，和前一點相減）、材質編號 uint8、牆 uint8（0 不是牆、1 W、2 N）、索引 int32（和前一個相減）
   標頭：{scale,mats:[[r,g,b,金屬,發光]],verts,idx,rooms:{房:[起點,數量]}}；位置是房間中心地板為原點。 */
const fs=require('fs'),path=require('path'),zlib=require('zlib');
const SKIP=/^(Balcony support|Ornament)$/;// 看全館時太小或會擋住畫面的部位
const SCALE=2000,CELL=13.2,FLOOR=4.82;
async function main(){
  const {MeshoptSimplifier:S}=await import('meshoptimizer');await S.ready;
  const file=process.argv[2],err=+process.argv[3]||.02;
  if(!file)throw Error('請給模型檔：node tools/museum2/guide3d_build.cjs 模型.glb');
  const b=fs.readFileSync(file),n=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+n)),bin=b.subarray(28+n);
  const read=i=>{const a=j.accessors[i],v=j.bufferViews[a.bufferView];
    if(v.byteStride&&v.byteStride!==12||a.sparse||!v)throw Error('不支援的模型格式，請用 Blender 預設的 glTF 匯出');
    const w={SCALAR:1,VEC3:3}[a.type],T={5126:Float32Array,5125:Uint32Array,5123:Uint16Array}[a.componentType],o=(v.byteOffset||0)+(a.byteOffset||0),len=a.count*w*T.BYTES_PER_ELEMENT;
    return new T(bin.buffer.slice(bin.byteOffset+o,bin.byteOffset+o+len))};
  const srgb=v=>Math.round(255*(v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055));
  const mats=j.materials.map(m=>{const p=m.pbrMetallicRoughness||{},c=p.baseColorFactor||[1,1,1],glow=Math.max(...m.emissiveFactor||[0])*(m.extensions?.KHR_materials_emissive_strength?.emissiveStrength??1);
    return [...c.slice(0,3).map(srgb),Math.round(255*(p.metallicFactor??1)),Math.round(255*Math.min(1,glow))]});
  const groups={},base={};
  for(const x of j.nodes){const m=/^(\w+) \| (.+)$/.exec(x.name||'');if(!m||x.mesh===undefined||SKIP.test(m[2]))continue;
    if(x.rotation||x.scale||x.matrix)throw Error(x.name+'：請先在 Blender 套用旋轉和縮放');
    const [,room,part]=m,t=x.translation||[0,0,0],wall=/^W /.test(part)?1:/^N /.test(part)?2:0;
    if(part==='Foundation')base[room]=[t[0],t[1]>2?FLOOR:0,t[2]];
    for(const p of j.meshes[x.mesh].primitives){const g=(groups[room]??={})[p.material+','+wall]??={pos:[],idx:[]},P=read(p.attributes.POSITION),off=g.pos.length/3;
      for(let i=0;i<P.length;i+=3)g.pos.push(P[i]+t[0],P[i+1]+t[1],P[i+2]+t[2]);
      for(const i of read(p.indices))g.idx.push(i+off)}}
  const V=[],I=[],rooms={};let before=0;
  for(const [room,gs] of Object.entries(groups)){const o=base[room];if(!o)throw Error(room+' 沒有 Foundation，找不到房間中心');
    const start=I.length;
    for(const [key,g] of Object.entries(gs)){const [mat,wall]=key.split(',').map(Number),seen=new Map(),pos=[],map=[];
      for(let i=0;i<g.pos.length;i+=3){const q=[0,1,2].map(k=>Math.round((g.pos[i+k]-o[k])*SCALE)),k=q.join();if(!seen.has(k)){seen.set(k,pos.length/3);pos.push(...q)}map.push(seen.get(k))}
      let idx=[];for(let i=0;i<g.idx.length;i+=3){const [a,c,d]=[0,1,2].map(k=>map[g.idx[i+k]]);if(a!==c&&c!==d&&a!==d)idx.push(a,c,d)}
      before+=idx.length/3;if(!idx.length)continue;
      [idx]=S.simplify(new Uint32Array(idx),new Float32Array(pos),3,0,err*SCALE,['ErrorAbsolute','Prune']);
      const use=new Map();
      for(const i of idx){if(!use.has(i)){use.set(i,V.length);V.push([pos[i*3],pos[i*3+1],pos[i*3+2],mat,wall])}I.push(use.get(i))}}
    rooms[room]=[start,I.length-start]}
  const head=Buffer.from(JSON.stringify({scale:SCALE,mats,verts:V.length,idx:I.length,rooms})),pad=Buffer.alloc((4-head.length%4)%4,32),len=Buffer.alloc(4);len.writeUInt32LE(head.length+pad.length);
  const parts=[len,head,pad];
  for(const k of [0,1,2]){const a=new Int16Array(V.length);let last=0;V.forEach((v,i)=>{if(Math.abs(v[k])>32767)throw Error('有物件超出房間太遠');a[i]=v[k]-last;last=v[k]});parts.push(Buffer.from(a.buffer))}
  for(const k of [3,4])parts.push(Buffer.from(Uint8Array.from(V,v=>v[k])));
  while(parts.reduce((s,x)=>s+x.length,0)%4)parts.push(Buffer.alloc(1));
  const a=new Int32Array(I.length);let last=0;I.forEach((v,i)=>{a[i]=v-last;last=v});parts.push(Buffer.from(a.buffer));
  const out=zlib.gzipSync(Buffer.concat(parts),{level:9}),to=path.join(__dirname,'../../img/guide3d/model.bin');
  fs.mkdirSync(path.dirname(to),{recursive:true});fs.writeFileSync(to,out);
  console.log(`${Object.keys(rooms).length} 間房，三角面 ${before} → ${I.length/3}，頂點 ${V.length}，${(out.length/1024).toFixed(0)} KB`);
}
main().catch(e=>{console.error(e.message);process.exit(1)});
