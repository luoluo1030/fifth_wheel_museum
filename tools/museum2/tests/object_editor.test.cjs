const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.resolve(__dirname,'../../../object-editor'),M=require(path.join(dir,'model.js'));
const sandbox={window:{}};vm.runInNewContext(fs.readFileSync(path.join(dir,'manifest.js'),'utf8'),sandbox);
const manifest=sandbox.window.MuseumObjectManifest,ids=manifest.map(p=>p.room),assets=new Set(manifest.flatMap(p=>p.ids)),pr=M.newProject();
assert.equal(ids.length,17);assert.equal(assets.size,277);
for(const id of ids){vm.runInNewContext(fs.readFileSync(path.join(dir,'assets',id+'.js'),'utf8'),sandbox);const pack=sandbox.window.MuseumObjectPacks[id];assert.equal(pack.id,id);assert.ok(pack.background.startsWith('data:image/webp;base64,'));assert.ok(pack.atlas.startsWith('data:image/webp;base64,'));
 pr.rooms[id]=M.defaultRoom(pack);for(const obj of pr.rooms[id].layers){assert.ok(assets.has(obj.asset));for(const q of [[0,0],[10,-10]]){const p=M.world(obj,q),r=M.local(obj,p);assert.ok(Math.hypot(r[0]-q[0],r[1]-q[1])<1e-8)}}}
assert.equal(M.validate(pr,ids,assets),null);
const r=pr.rooms.lobby,first=r.layers[0],orig=M.clone(first);
first.rotation=45;first.flipX=true;first.flipY=true;first.crop=[.1,.2,.9,.8];
assert.ok(M.contains(first,M.world(first,[0,0])));assert.ok(!M.contains(first,M.world(first,[-first.w,0])));
const [w,h]=M.scaleCorner(first,2,M.world(first,[first.w*.4*2,first.h*.3*2]),true);
assert.ok(Math.abs(w-first.w*2)<1);assert.ok(Math.abs(h-first.h*2)<1);
const d=M.copyObject(first);assert.notEqual(d.id,first.id);assert.equal(d.x,first.x+25);r.layers.push(d);M.reorder(r.layers,d.id,'back');assert.equal(r.layers[0].id,d.id);M.reorder(r.layers,d.id,'front');assert.equal(r.layers.at(-1).id,d.id);assert.equal(M.validate(pr,ids,assets),null);
d.crop=[.2,.2,.1,.4];assert.ok(M.validate(pr,ids,assets));d.crop=M.cropDefault();assert.equal(M.validate(pr,ids,assets),null);d.asset='bad';assert.ok(M.validate(pr,ids,assets));d.asset=orig.asset;assert.equal(M.validate(pr,ids,assets),null);
console.log('PASS: 17 room packs, 277 assets, coordinate transforms, mirrored/rotated hit geometry, scaling, crop, clone, layer order and export validation');
