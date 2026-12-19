/* Screen-space depth for the isometric room. World coordinates are room-local.
   All occlusion is applied to one actor's transparent sprite, never to the room. */
const MuseumDepth=(()=>{
  function geometry(o){
    const xs=o.p.map(p=>p[0]),ys=o.p.map(p=>p[1]);
    const b=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
    // Legacy flattened rooms have a silhouette and one ground Y. Estimate only
    // its LOCAL change in depth, retaining the authored Y as the anchor.
    // New exports may supply exact ground-depth samples from the footprint.
    let depth=o.depth;
    if(!depth&&b[2]-b[0]>=100&&!o.fixed&&!o.front){
      const lower=[];
      for(let x=b[0]+2;x<b[2];x+=8){let max=-Infinity;for(let i=0,j=o.p.length-1;i<o.p.length;j=i++){
        const [a,y]=o.p[i],[c,z]=o.p[j];if(a!==c&&x>=Math.min(a,c)&&x<=Math.max(a,c))max=Math.max(max,y+(z-y)*(x-a)/(c-a));
      }if(Number.isFinite(max))lower.push([x,max])}
      if(lower.length){const v=lower.map(p=>p[1]).sort((a,b)=>a-b),ref=v[Math.floor(v.length/2)];
        depth=lower.map(([x,y])=>[x,o.y+Math.max(-48,Math.min(48,y-ref))]);
      }
    }
    return {...o,b,depth:depth?.slice().sort((a,b)=>a[0]-b[0])||null};
  }
  function depthAt(o,x){
    const D=o.depth;if(!D?.length)return o.y;
    if(x<=D[0][0])return D[0][1];
    for(let i=1;i<D.length;i++)if(x<=D[i][0]){const [a,y]=D[i-1],[b,z]=D[i];return b===a?Math.max(y,z):y+(z-y)*(x-a)/(b-a)}
    return D[D.length-1][1];
  }
  function occludes(o,a,b){
    // b: actual actor sprite/shadow bounding box, including animation padding.
    if(b[2]<o.b[0]||b[0]>o.b[2]||b[3]<o.b[1]||b[1]>o.b[3])return false;
    return o.front===true||a.y<depthAt(o,a.x);
  }
  function room(r,override={}){
    const base=(r.occ||[]).filter(o=>o.p?.length>=3).map(geometry);
    const excluded=override?.exclude||[];
    return base.filter(o=>!excluded.some(e=>e.y===o.y&&e.b.every((v,i)=>v===o.b[i])))
      .concat((override?.add||[]).filter(o=>o.p?.length>=3).map(geometry));
  }
  return {geometry,depthAt,occludes,room};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=MuseumDepth;
