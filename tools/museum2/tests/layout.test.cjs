const fs=require('fs'),assert=require('assert');
const root=__dirname+'/../';
const Nav=require(root+'navigation.js'),Scene=require(root+'editor_model.js'),Depth=require(root+'depth.js');
const rooms=JSON.parse(fs.readFileSync(root+'rooms.json')),overrides=JSON.parse(fs.readFileSync(root+'scene_overrides.json'));
assert.deepStrictEqual(Scene.validate(overrides,rooms),[]);
for(const [id,r] of Object.entries(rooms)){
 Scene.applyPoints(r,overrides[id]);const nav=new Nav.Room(r.mask,overrides[id]?.collision);
 const center=nav.safePoint(...r.center);assert(center,id+' center');
 let max=0;for(const [d,o] of Object.entries(r.doors)){
 for(const [x,y] of [[o.x,o.y],[o.sx,o.sy]]){const p=nav.safePoint(x,y);assert(p,id+' door '+d);max=Math.max(max,Math.hypot(p[0]-x,p[1]-y));assert(Math.hypot(p[0]-x,p[1]-y)<150,id+' distant door '+d)}
 }
 for(const h of r.hot)assert(nav.safePoint(h.ax,h.ay),id+' '+h.id);
 for(const o of Depth.room(r,overrides[id]))assert(Number.isFinite(Depth.depthAt(o,o.b[0])),id+' depth');
 console.log(id,'main cells',nav.groups[nav.main].length,'door shift',max.toFixed(1),'depth objects',Depth.room(r,overrides[id]).length)
}
