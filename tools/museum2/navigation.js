/* Museum navigation — all coordinates use the 1500×1000 room art.
   The same sampled 8×4 px foot ellipse is used by the grid, LOS, spawn and movement. */
const MuseumNav = (() => {
  const W=1500,H=1000,MK=4,MW=W/MK,MH=H/MK,CS=8,GW=Math.ceil(W/CS),GH=Math.ceil(H/CS);
  const RX=8,RY=4,STEP=2;
  const samples=[[0,0]];
  for(let x=-RX;x<=RX;x+=2)for(let y=-RY;y<=RY;y+=2)if((x/RX)**2+(y/RY)**2<=1)samples.push([x,y]);
  for(let i=0;i<16;i++){const a=i*Math.PI/8;samples.push([RX*Math.cos(a),RY*Math.sin(a)])}
  const dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  function decode(rle){
    const m=new Uint8Array(MW*MH);let i=0,v=0;
    for(const n of rle.split(',').map(Number)){if(!Number.isInteger(n)||n<0||i+n>m.length)throw Error('Invalid room mask RLE');if(v)m.fill(1,i,i+n);i+=n;v^=1}
    if(i!==m.length)throw Error('Incomplete room mask RLE');return m;
  }
  const center=k=>[(k%GW)*CS+CS/2,Math.floor(k/GW)*CS+CS/2];
  class Room {
    constructor(mask,overrides={}){
      this.mask=typeof mask==='string'?decode(mask):new Uint8Array(mask);
      // Explicit authored polygons are applied at mask cell centres. Solids always win.
      const inside=(p,x,y)=>{let yes=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const [a,b]=p[i],[c,d]=p[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)yes=!yes}return yes};
      for(const [polys,value] of [[overrides.walk||[],1],[overrides.solid||[],0]])for(const p of polys){
        const minX=Math.max(0,Math.floor(Math.min(...p.map(q=>q[0]))/MK)),maxX=Math.min(MW-1,Math.floor(Math.max(...p.map(q=>q[0]))/MK));
        const minY=Math.max(0,Math.floor(Math.min(...p.map(q=>q[1]))/MK)),maxY=Math.min(MH-1,Math.floor(Math.max(...p.map(q=>q[1]))/MK));
        for(let j=minY;j<=maxY;j++)for(let i=minX;i<=maxX;i++)if(inside(p,i*MK+MK/2,j*MK+MK/2))this.mask[j*MW+i]=value;
      }
      this.grid=new Uint8Array(GW*GH);this.links=new Uint8Array(GW*GH);
      this.comp=new Int32Array(GW*GH);this.nodes=[];this.groups=[[]];this.main=0;
      for(let k=0;k<this.grid.length;k++){const [x,y]=center(k);if(this.stand(x,y)){this.grid[k]=1;this.nodes.push(k)}}
      // An edge is legal only if the swept footprint fits the entire segment.
      for(const k of this.nodes){const i=k%GW,j=Math.floor(k/GW);
        for(let d=0;d<dirs.length;d++){const [dx,dy]=dirs[d],ii=i+dx,jj=j+dy;
          if(ii<0||jj<0||ii>=GW||jj>=GH)continue;const q=jj*GW+ii;
          if(q<=k||!this.grid[q])continue;const [x,y]=center(k),[X,Y]=center(q);
          if(this.clear(x,y,X,Y)){this.links[k]|=1<<d;this.links[q]|=1<<dirs.findIndex(([a,b])=>a===-dx&&b===-dy)}
        }
      }
      for(const k of this.nodes){if(this.comp[k])continue;const c=this.groups.length,group=[],stack=[k];this.groups.push(group);this.comp[k]=c;
        while(stack.length){const q=stack.pop();group.push(q);for(const [p] of this.neighbors(q))if(!this.comp[p]){this.comp[p]=c;stack.push(p)}}
        if(group.length>this.groups[this.main].length)this.main=c;
      }
    }
    free(x,y){return Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&y>=0&&x<W&&y<H&&this.mask[Math.floor(y/MK)*MW+Math.floor(x/MK)]===1}
    stand(x,y){return samples.every(([dx,dy])=>this.free(x+dx,y+dy))}
    // Traverse every 4px mask cell touched by each sample in the foot
    // ellipse, not just sampled points. A collision-tested path remains
    // valid when the frame rate changes or a segment is subdivided.
    sampleSweep(x,y,X,Y){
      if(!this.free(x,y)||!this.free(X,Y))return false;
      let i=Math.floor(x/MK),j=Math.floor(y/MK),I=Math.floor(X/MK),J=Math.floor(Y/MK);
      const dx=X-x,dy=Y-y,sx=Math.sign(dx),sy=Math.sign(dy),tx=dx?MK/Math.abs(dx):Infinity,ty=dy?MK/Math.abs(dy):Infinity;
      let a=dx?((sx>0?(i+1)*MK:i*MK)-x)/dx:Infinity,b=dy?((sy>0?(j+1)*MK:j*MK)-y)/dy:Infinity;
      const cell=(i,j)=>i>=0&&j>=0&&i<MW&&j<MH&&this.mask[j*MW+i]===1;
      while(i!==I||j!==J){
        const A=i===I?Infinity:a,B=j===J?Infinity:b;
        if(Math.abs(A-B)<1e-12){if(!cell(i+sx,j)||!cell(i,j+sy))return false;i+=sx;j+=sy;a+=tx;b+=ty}
        else if(A<B){i+=sx;a+=tx}
        else{j+=sy;b+=ty}
        if(!cell(i,j))return false;
      }return true;
    }
    clear(x,y,X,Y){return samples.every(([dx,dy])=>this.sampleSweep(x+dx,y+dy,X+dx,Y+dy))}
    *neighbors(k){for(let d=0;d<dirs.length;d++)if(this.links[k]&(1<<d)){const [dx,dy]=dirs[d];yield [k+dy*GW+dx,dx&&dy?Math.SQRT2:1]}}
    nearestNode(x,y,c=0,connect=false){
      let best=-1,bd=Infinity;const nodes=c?this.groups[c]||[]:this.nodes;
      for(const k of nodes){const [X,Y]=center(k),d=(X-x)**2+(Y-y)**2;
        if(d>=bd||(connect&&(d>(CS*4)**2||!this.clear(x,y,X,Y))))continue;
        best=k;bd=d;
      }
      return best;
    }
    localNode(x,y,c=this.main){
      const i0=Math.floor(x/CS),j0=Math.floor(y/CS);let best=-1,bd=Infinity;
      for(let r=0;r<=4;r++){
        for(let dj=-r;dj<=r;dj++)for(let di=-r;di<=r;di++){
          if(Math.max(Math.abs(di),Math.abs(dj))!==r)continue;
          const i=i0+di,j=j0+dj;if(i<0||j<0||i>=GW||j>=GH)continue;
          const k=j*GW+i;if(!this.grid[k]||(c&&this.comp[k]!==c))continue;
          const X=i*CS+CS/2,Y=j*CS+CS/2,d=(X-x)**2+(Y-y)**2;
          if(d<bd&&d<=(CS*4)**2&&this.clear(x,y,X,Y)){best=k;bd=d}
        }
        if(best>=0&&bd<=((r+.5)*CS)**2)return best;
      }return best;
    }
    // Spawn and stationary targets must belong to main navigation component.
    safePoint(x,y,c=this.main){if(c&&this.stand(x,y)&&this.localNode(x,y,c)>=0)return [x,y];const k=this.nearestNode(x,y,c);return k<0?null:center(k)}
    // Return the exact goal when reachable, otherwise the closest reachable grid point.
    path(x,y,X,Y){
      if(!this.stand(x,y))return null;
      if(this.clear(x,y,X,Y)&&this.localNode(X,Y)>=0)return Math.hypot(X-x,Y-y)<1e-6?[]:[[X,Y]];
      let S=this.localNode(x,y,this.main);if(S<0)S=this.localNode(x,y,0);if(S<0)return null;
      const c=this.comp[S];let G=this.stand(X,Y)?this.localNode(X,Y,c):-1;
      const exact=G>=0;if(G<0)G=this.nearestNode(X,Y,c);if(G<0)return null;
      const cost=new Float64Array(this.grid.length).fill(Infinity),prev=new Int32Array(this.grid.length).fill(-1),done=new Uint8Array(this.grid.length);
      const hp=[];function push(f,k){hp.push([f,k]);for(let i=hp.length-1;i;){const p=(i-1)>>1;if(hp[p][0]<=hp[i][0])break;[hp[p],hp[i]]=[hp[i],hp[p]];i=p}}
      function pop(){const top=hp[0],last=hp.pop();if(hp.length){hp[0]=last;let i=0;for(;;){let m=i,l=2*i+1,r=l+1;if(l<hp.length&&hp[l][0]<hp[m][0])m=l;if(r<hp.length&&hp[r][0]<hp[m][0])m=r;if(m===i)break;[hp[m],hp[i]]=[hp[i],hp[m]];i=m}}return top}
      const h=k=>Math.hypot(k%GW-G%GW,Math.floor(k/GW)-Math.floor(G/GW));cost[S]=0;push(h(S),S);
      while(hp.length){const [,k]=pop();if(done[k])continue;done[k]=1;if(k===G)break;
        for(const [q,w] of this.neighbors(k)){if(done[q])continue;const z=cost[k]+w;if(z<cost[q]){cost[q]=z;prev[q]=k;push(z+h(q),q)}}
      }
      if(!done[G])return null;
      const pts=[];for(let k=G;k>=0;k=prev[k]){pts.unshift(center(k));if(k===S)break}
      if(exact)pts.push([X,Y]);
      // Smooth only when the replacement edge passes the same collision sweep.
      const out=[];let px=x,py=y;for(let i=0;i<pts.length;){let j=pts.length-1;while(j>=i&&!this.clear(px,py,...pts[j]))j--;if(j<i)return null;
        const p=pts[j];if(Math.hypot(p[0]-px,p[1]-py)>1e-6)out.push(p);[px,py]=p;i=j+1;
      }
      return out;
    }
    // Continuous controller: small swept substeps, only forward-biased sliding.
    move(x,y,dx,dy){
      const d=Math.hypot(dx,dy);if(!d||!this.stand(x,y))return [x,y];
      const n=Math.ceil(d/STEP),ux=dx/d,uy=dy/d,s=d/n,angles=[0,Math.PI/8,-Math.PI/8,Math.PI/4,-Math.PI/4,3*Math.PI/8,-3*Math.PI/8];
      for(let i=0;i<n;i++){
        let moved=false;
        for(const a of angles){const c=Math.cos(a),s1=Math.sin(a),vx=(ux*c-uy*s1)*s,vy=(ux*s1+uy*c)*s;
          if(this.clear(x,y,x+vx,y+vy)&&this.localNode(x+vx,y+vy)>=0){x+=vx;y+=vy;moved=true;break}
        }
        if(!moved)break;
      }
      return [x,y];
    }
  }
  function routeLength(from,waypoints){let total=0,p=from;for(const q of waypoints){total+=Math.hypot(q[0]-p[0],q[1]-p[1]);p=q}return total}
  function atDistance(from,waypoints,d){let p=from;for(const q of waypoints){const len=Math.hypot(q[0]-p[0],q[1]-p[1]);if(len&&d<len){const f=d/len;return [p[0]+(q[0]-p[0])*f,p[1]+(q[1]-p[1])*f]}d-=len;p=q}return [...p]}
  return {W,H,MK,MW,MH,CS,GW,GH,RX,RY,STEP,decode,Room,center,routeLength,atDistance};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=MuseumNav;
