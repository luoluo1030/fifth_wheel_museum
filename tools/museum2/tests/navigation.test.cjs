/* Run: node tools/museum2/tests/navigation.test.cjs (no packages required). */
const assert=require('node:assert/strict');
const N=require('../navigation.js'),D=require('../depth.js'),M=require('../editor_model.js');
const rooms=require('../rooms.json'),overrides=require('../scene_overrides.json');
const opposite={N:'S',S:'N',W:'E',E:'W'};
const stats={rooms:0,edges:0,roomPaths:0,doors:0,hotspots:0,actors:0,movementSteps:0,transitionSamples:0,occluders:0,legacyIsolatedGridPoints:0};
let seed=0x20261219;
function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32}
const eq=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<1e-4;
function validPath(n,start,end,tag){
  const route=n.path(...start,...end);
  assert.ok(route,tag+' no path');
  assert.ok(eq(route.at(-1)||start,end),tag+' endpoint mismatch');
  let from=start;
  for(const q of route){
    assert.ok(n.clear(...from,...q),tag+' blocked segment');
    // Variable frame intervals, including a slow frame and a final tiny remainder:
    // each subdivision must remain legal even if its sample positions differ.
    const L=Math.hypot(q[0]-from[0],q[1]-from[1]);let p=from,dist=0,k=0;
    while(dist<L-1e-6){dist=Math.min(L,dist+[1.6,3.83,11.5,5.7][k++%4]);const f=dist/L,u=[from[0]+(q[0]-from[0])*f,from[1]+(q[1]-from[1])*f];
      assert.ok(n.clear(...p,...u),tag+' blocked frame subdivision');p=u;
    }
    from=q;
  }
  return route;
}
const nav={};
for(const [id,raw] of Object.entries(rooms)){
  // Test the same positions the game uses: rooms.json plus editor point overrides.
  const o=overrides[id],r=M.roomFor(raw,o),n=new N.Room(r.mask,o?.collision);nav[id]=n;stats.rooms++;
  assert.ok(n.main>0,id+' no main component');
  stats.legacyIsolatedGridPoints+=n.nodes.length-n.groups[n.main].length;
  for(const k of n.nodes)for(const [q] of n.neighbors(k))if(q>k){
    assert.ok(n.clear(...N.center(k),...N.center(q)),id+' illegal edge');
    assert.ok(n.comp[k]===n.comp[q],id+' inconsistent component');stats.edges++;
  }
  const center=n.safePoint(...r.center);assert.ok(center&&n.stand(...center));
  const starts=[center,...Object.values(r.doors).map(d=>n.safePoint(d.sx,d.sy))];
  for(const [d,v] of Object.entries(r.doors)){
    assert.ok(rooms[v.to].doors[opposite[d]]?.to===id,id+' unpaired door '+d);
    const a=n.safePoint(v.x,v.y),b=n.safePoint(v.sx,v.sy);
    assert.ok(Math.hypot(a[0]-v.x,a[1]-v.y)<30,id+' door shifted >30px');
    assert.ok(Math.hypot(b[0]-v.sx,b[1]-v.sy)<30,id+' spawn shifted >30px');
    const route=validPath(n,a,b,id+' '+d+' entry');stats.doors++;
    const length=N.routeLength(a,route);
    for(let i=0;i<=100;i++){assert.ok(n.stand(...N.atDistance(a,route,length*i/100)),id+' transition collision');stats.transitionSamples++}
    for(const start of starts){validPath(n,start,a,id+' '+d+' room path');stats.roomPaths++}
  }
  for(const h of r.hot){const q=n.safePoint(h.ax,h.ay);assert.ok(Math.hypot(h.ax-q[0],h.ay-q[1])<36,id+' hotspot shifted too far '+h.id);validPath(n,center,q,id+' hotspot '+h.id);stats.hotspots++}
  for(const a of [...r.npc,...r.pets]){const q=n.safePoint(a.x,a.y);assert.ok(n.stand(...q)&&n.localNode(...q)>=0,id+' actor spawn invalid');stats.actors++}
  // Deterministic manual movement near boundaries and furniture, turning often.
  for(let i=0;i<5;i++){let p=N.center(n.groups[n.main][Math.floor(rnd()*n.groups[n.main].length)]);
    for(let j=0;j<50;j++){const a=rnd()*2*Math.PI,L=1+rnd()*10,q=n.move(...p,Math.cos(a)*L,Math.sin(a)*L);
      assert.ok(n.stand(...q)&&n.localNode(...q)>=0,id+' manual input entered invalid/isolated position');
      assert.ok(Math.hypot(q[0]-p[0],q[1]-p[1])<=L+1e-5,id+' movement exceeded budget');p=q;stats.movementSteps++;
    }
  }
  const occluders=D.room(r,o);for(const occ of occluders){
    assert.ok(occ.p.length>=3&&Number.isFinite(D.depthAt(occ,(occ.b[0]+occ.b[2])/2)));
    const x=(occ.b[0]+occ.b[2])/2,y=D.depthAt(occ,x);
    const b=occ.b;
    if(!occ.front){assert.ok(D.occludes(occ,{x,y:y-1},b));assert.ok(!D.occludes(occ,{x,y:y+1},b))}
    else assert.ok(D.occludes(occ,{x,y:y+1},b));
    assert.ok(!D.occludes(occ,{x,y:y-100},[b[2]+1,b[1],b[2]+5,b[3]]));
    stats.occluders++;
  }
  if(o?.exclude)for(const e of o.exclude)assert.ok(r.occ.map(D.geometry).some(g=>g.y===e.y&&g.b.every((v,i)=>v===e.b[i])),id+' stale override signature');
}
assert.ok(D.room(rooms.curio,overrides.curio).length>=1,'curio needs occluders');
assert.throws(()=>N.decode('1,not-a-number'));
assert.throws(()=>N.decode('1'));
console.log(JSON.stringify(stats,null,2));
console.log('PASS: every authored door and hotspot is reachable; every accepted edge/transition sample is collision checked.');
