/* 立體樓層導覽的模型：把 Blender 做的 .glb 縮成遊戲用的小檔 img/guide3d/model.bin。
   用法：npm i --no-save meshoptimizer@1.3.0 && node tools/museum2/guide3d_build.cjs <模型.glb> [容許誤差（公尺），預設 .01]
   模型的規定（V2.3 起）：每間房一個節點，extras.room 是房間代號（lobby、atrium…），節點位置是房間中心的地板；
   底下的圖層 extras.category 是 Floor、Walls、Furniture、2F railings；顏色存在頂點上。一間房 13.2 公尺見方。
   Walls 圖層會依位置分成 W（左後）、N（右後）兩面，轉到背面時遊戲會自動把牆降低。

   model.bin 是 gzip，解開後：
     uint32 標頭長度、標頭 JSON（補空白到 4 的倍數）、
     位置 x、y、z（各 int16，和前一點相減）、顏色編號 uint8、牆 uint8（0 不是牆、1 W、2 N）、索引 int32（和前一個相減）
   標頭：{scale,mats:[[r,g,b,金屬,發光,不透明度]],verts,idx,rooms:{房:[起點,數量,其中最後幾個是玻璃]}}；位置以房間中心地板為原點。 */
const fs=require('fs'),path=require('path'),zlib=require('zlib');
const SCALE=2000,HALF=6.6;
async function main(){
  const {MeshoptSimplifier:S,MeshoptDecoder:D}=await import('meshoptimizer');await S.ready;await D.ready;
  const file=process.argv[2],err=+process.argv[3]||.01;
  if(!file)throw Error('請給模型檔：node tools/museum2/guide3d_build.cjs 模型.glb');
  const b=fs.readFileSync(file),n=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+n)),bin=b.subarray(28+n),views={};
  const view=i=>views[i]??=(()=>{const v=j.bufferViews[i],z=v.extensions?.EXT_meshopt_compression,s=z||v,src=bin.subarray(s.byteOffset||0,(s.byteOffset||0)+s.byteLength);
    if(!z)return Uint8Array.from(src);const out=new Uint8Array(z.count*z.byteStride);D.decodeGltfBuffer(out,z.count,z.byteStride,src,z.mode,z.filter);return out})();
  const read=i=>{const a=j.accessors[i],d=view(a.bufferView),w={SCALAR:1,VEC3:3,VEC4:4}[a.type],[fn,size,max]={5120:['getInt8',1,127],5121:['getUint8',1,255],5122:['getInt16',2,32767],5123:['getUint16',2,65535],5125:['getUint32',4,1],5126:['getFloat32',4,1]}[a.componentType],
      step=j.bufferViews[a.bufferView].byteStride||w*size,dv=new DataView(d.buffer,d.byteOffset),out=new Float64Array(a.count*w);
    for(let k=0;k<a.count;k++)for(let c=0;c<w;c++){const v=dv[fn]((a.byteOffset||0)+k*step+c*size,true);out[k*w+c]=a.normalized?v/max:v}
    return {w,d:out}};
  const srgb=v=>Math.round(255*(v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055));
  const mats=[],ids=new Map(),groups={};
  const paint=(m,c)=>{const p=m.pbrMetallicRoughness||{},f=p.baseColorFactor||[1,1,1,1],glow=Math.max(...m.emissiveFactor||[0]);
    const v=[...[0,1,2].map(k=>Math.round(srgb(f[k]*c[k])/4)*4),Math.round(255*(p.metallicFactor??1)),Math.round(255*Math.min(1,glow)),m.alphaMode==='BLEND'?Math.round(255*(f[3]??1)):255].map(x=>Math.min(255,x)),k=v.join();
    if(!ids.has(k)){if(mats.length>255)throw Error('顏色超過 256 種');ids.set(k,mats.length);mats.push(v)}return ids.get(k)};
  for(const r of j.nodes){const room=r.extras?.room;if(!room||!r.children)continue;
    for(const x of r.children.map(i=>j.nodes[i])){if(x.mesh===undefined)continue;
      const wallish=x.extras?.category==='Walls',t=x.translation||[0,0,0],k=x.scale||[1,1,1];if(x.rotation||x.matrix)throw Error(x.name+'：請先套用旋轉');
      for(const p of j.meshes[x.mesh].primitives){const P=read(p.attributes.POSITION).d,C=p.attributes.COLOR_0===undefined?null:read(p.attributes.COLOR_0),I=read(p.indices).d,m=j.materials[p.material];
        for(let i=0;i<I.length;i+=3){const v=[0,1,2].map(q=>[0,1,2].map(c=>P[I[i+q]*3+c]*k[c]+t[c])),c=C?[0,1,2].map(q=>C.d[I[i]*C.w+q]):[1,1,1];
          let wall=0;if(wallish){const dx=(v[0][0]+v[1][0]+v[2][0])/3+HALF,dz=(v[0][2]+v[1][2]+v[2][2])/3+HALF;if(Math.min(dx,dz)<1.2)wall=dx<dz?1:2}
          const g=(groups[room]??={})[paint(m,c)+','+wall]??={pos:[],idx:[]};for(const q of v){g.idx.push(g.pos.length/3);g.pos.push(...q)}}}}}
  const V=[],I=[],rooms={};let before=0;
  for(const [room,gs] of Object.entries(groups)){
    const start=I.length;let glass=0;
    const list=Object.entries(gs).map(([key,g])=>[key,g,mats[+key.split(',')[0]][5]<255]).sort((x,y)=>x[2]-y[2]);
    for(const [key,g,clear] of list){const from=I.length;const [mat,wall]=key.split(',').map(Number),seen=new Map(),pos=[],map=[];
      for(let i=0;i<g.pos.length;i+=3){const q=[0,1,2].map(k=>Math.round(g.pos[i+k]*SCALE)),k=q.join();if(!seen.has(k)){seen.set(k,pos.length/3);pos.push(...q)}map.push(seen.get(k))}
      let idx=[];for(let i=0;i<g.idx.length;i+=3){const [a,c,d]=[0,1,2].map(k=>map[g.idx[i+k]]);if(a!==c&&c!==d&&a!==d)idx.push(a,c,d)}
      before+=idx.length/3;if(!idx.length)continue;
      [idx]=S.simplify(new Uint32Array(idx),new Float32Array(pos),3,0,err*SCALE,['ErrorAbsolute','Prune']);
      const use=new Map();
      for(const i of idx){if(!use.has(i)){use.set(i,V.length);V.push([pos[i*3],pos[i*3+1],pos[i*3+2],mat,wall])}I.push(use.get(i))}
      if(clear)glass+=I.length-from}
    rooms[room]=[start,I.length-start,glass]}
  const head=Buffer.from(JSON.stringify({scale:SCALE,mats,verts:V.length,idx:I.length,rooms})),pad=Buffer.alloc((4-head.length%4)%4,32),len=Buffer.alloc(4);len.writeUInt32LE(head.length+pad.length);
  const parts=[len,head,pad];
  for(const k of [0,1,2]){const a=new Int16Array(V.length);let last=0;V.forEach((v,i)=>{if(Math.abs(v[k])>32767)throw Error('有物件超出房間太遠');a[i]=v[k]-last;last=v[k]});parts.push(Buffer.from(a.buffer))}
  for(const k of [3,4])parts.push(Buffer.from(Uint8Array.from(V,v=>v[k])));
  while(parts.reduce((s,x)=>s+x.length,0)%4)parts.push(Buffer.alloc(1));
  const a=new Int32Array(I.length);let last=0;I.forEach((v,i)=>{a[i]=v-last;last=v});parts.push(Buffer.from(a.buffer));
  const out=zlib.gzipSync(Buffer.concat(parts),{level:9}),to=path.join(__dirname,'../../img/guide3d/model.bin');
  fs.mkdirSync(path.dirname(to),{recursive:true});fs.writeFileSync(to,out);
  console.log(`${Object.keys(rooms).length} 間房，三角面 ${before} → ${I.length/3}，頂點 ${V.length}，顏色 ${mats.length}，${(out.length/1024).toFixed(0)} KB`);
}
main().catch(e=>{console.error(e.message);process.exit(1)});
