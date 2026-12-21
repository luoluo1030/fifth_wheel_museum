#!/usr/bin/env node
/* 一次性：把「物件配置工作室」匯出的配置 JSON ＋ 目前遊戲的 rooms.json 轉成新的 scene.json。
   目標是讓轉換後重建出來的遊戲跟現在一模一樣：
   - rooms_base.json：目前的 rooms.json（門、熱點、NPC、特效的原始位置）＋每間房的地板範圍 floor
   - 每件家具的擋路範圍：先用自動底座；跟現在遊戲的碰撞差太多時，改成「自訂」，形狀直接取現在遊戲的阻擋格子
   - 互動點、動畫特效：綁到所在位置的家具
   用法：node tools/museum2/scene_migrate.cjs <museum-object-layout.json> */
const fs=require('fs'),path=require('path');
const C=require('./scene_core.js'),N=require('./scene_node.cjs');
const HERE=__dirname,{MW,MH,MK}=C;
const cellsToPolys=cells=>C.cellsToPolys(cells);
(async()=>{
  const layout=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
  const rooms=JSON.parse(fs.readFileSync(path.join(HERE,'rooms.json'),'utf8'));
  const scene={version:2,rooms:{},uploads:{}};
  for(const [id,u] of Object.entries(layout.uploads)){const f='editor/assets/uploads/'+id+'.webp';if(fs.existsSync(path.join(N.ROOT,f)))scene.uploads[id]={name:u.name,w:u.w,h:u.h,src:f}}
  const {assets,assetOf,packs}=await N.loadAssets(scene);
  const base={},report=[];
  for(const [rid,r0] of Object.entries(rooms)){
    const cur=C.decode(r0.mask),lay=layout.rooms[rid]||{layers:[]};
    const layers=(lay.layers||[]).filter(o=>{if(assetOf(o.asset))return true;report.push(rid+' 缺素材 '+o.asset);return false}).map(o=>({...o,col:'auto',occ:'auto'}));
    const missing=(lay.layers||[]).length-layers.length;
    // 地板：現在可走的範圍補上家具底下的洞，再加上家具底座（在 quad 附近）
    const fp=new Set();const auto=new Map();
    for(const o of layers){const c=C.blockCells(o,assetOf(o.asset));auto.set(o.id,c);c.forEach(k=>fp.add(k))}
    const quad=new Uint8Array(MW*MH);for(const k of C.polyCells(r0.quad))quad[k]=1;const qd=C.dilate(quad,MW,MH,4);
    const floor=cur.slice();for(const k of fp)if(qd[k])floor[k]=1;
    const filled=(()=>{const inv=new Uint8Array(floor.length);for(let k=0;k<floor.length;k++)inv[k]=floor[k]?0:1;const {lab,n}=C.label(inv,MW,MH,false);const edge=new Set();for(let i=0;i<MW;i++){edge.add(lab[i]);edge.add(lab[(MH-1)*MW+i])}for(let j=0;j<MH;j++){edge.add(lab[j*MW]);edge.add(lab[j*MW+MW-1])}const o=floor.slice();for(let k=0;k<o.length;k++)if(lab[k]&&!edge.has(lab[k]))o[k]=1;return o})();
    base[rid]={...r0,ground:C.encode(filled)};
    // 需要擋的格子＝地板內、現在不可走
    const need=new Set();for(let k=0;k<filled.length;k++)if(filled[k]&&!cur[k])need.add(k);
    // 每格分給最近的家具：自動底座包含它的優先，其次剪影（外擴）包含它
    const owner=new Map(),silCells=new Map();
    for(const o of layers){const v=C.analyze(o,assetOf(o.asset)),s=new Set();if(v.r&&v.sil){const d=C.dilate(v.sil,v.r.w,v.r.h,3);for(let k=0;k<d.length;k++)if(d[k]){const i=k%v.r.w,j=(k-i)/v.r.w,X=Math.floor((v.r.x0+i)*2/MK),Y=Math.floor((v.r.y0+j)*2/MK);if(X>=0&&Y>=0&&X<MW&&Y<MH)s.add(Y*MW+X)}}silCells.set(o.id,s)}
    for(const k of need){let best=null;
      for(const o of [...layers].reverse())if(auto.get(o.id).includes(k)){best=o.id;break}
      if(!best)for(const o of [...layers].reverse())if(silCells.get(o.id).has(k)){best=o.id;break}
      if(best){if(!owner.has(best))owner.set(best,[]);owner.get(best).push(k)}}
    const assigned=new Set([...owner.values()].flat()),leftover=[...need].filter(k=>!assigned.has(k));
    let custom=0,none=0;
    for(const o of layers){
      const want=new Set(owner.get(o.id)||[]),a=auto.get(o.id).filter(k=>filled[k]);
      const inter=a.filter(k=>want.has(k)).length,uni=new Set([...a,...want]).size;
      if(!want.size){if(a.length){o.col='none';none++}continue}
      if(uni-inter<=3)continue;
      const polys=cellsToPolys([...want]);
      o.col='custom';o.colPoly=polys.map(p=>p.map(q=>C.toNorm(o,q).map(n=>Math.round(n*10000)/10000)));custom++;
    }
    const roomScene={layers,binds:{hot:{},fx:{}},collision:{},add:[],points:{},lights:[]};
    if(leftover.length)roomScene.collision.solid=cellsToPolys(leftover);
    // 檢查：重算的遮罩和現在差多少
    const tmpBase={...base[rid]};const m=C.roomMask(tmpBase,{...roomScene,quad:null},assetOf);
    let diff=0;for(let k=0;k<m.length;k++)if(m[k]!==cur[k])diff++;
    roomScene.binds=C.autoBind(r0,roomScene,assetOf);
    if(missing)roomScene.legacy=true;   // 缺素材：先沿用現在的房間，素材補齊後重跑遷移
    scene.rooms[rid]=roomScene;
    report.push(`${rid}: ${layers.length} 件家具${missing?`（缺 ${missing}）`:''}，自訂碰撞 ${custom}、不擋路 ${none}、房間阻擋區 ${roomScene.collision.solid?.length||0}，綁定互動點 ${Object.keys(roomScene.binds.hot).length}/${r0.hot.length}、特效 ${Object.keys(roomScene.binds.fx).length}/${r0.fx.length}，遮罩差異 ${diff} 格`);
  }
  fs.writeFileSync(path.join(HERE,'rooms_base.json'),JSON.stringify(base));
  fs.writeFileSync(path.join(HERE,'scene.json'),JSON.stringify(scene,null,1));
  console.log(report.join('\n'));
})();
