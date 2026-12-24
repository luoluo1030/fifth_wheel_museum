/* 立體樓層導覽：在導覽視窗裡畫可以轉動的模型（img/guide3d/model.bin，由 guide3d_build.cjs 產生）。
   只負責畫面；選了哪間、路線、蓋章都由 guide_view.js 那份狀態決定。
   房間照 ROOMS 的 col、row、floor 擺，所以全館配置改了，立體圖也會跟著改。
   瀏覽器不支援、模型讀不到、或顯示卡中斷時會呼叫 onFail，遊戲就退回平面圖。 */
const MuseumGuide3D=(()=>{
  const CELL=13.2,STEP=14.3,FLOOR=4.82,APART=34,WALL=4.5,YAW=Math.PI/4,PITCH=.72,ELEV=[-4.9,-3.1];
  const supported=()=>typeof WebGL2RenderingContext!=='undefined'&&typeof DecompressionStream!=='undefined';
  const VS=`#version 300 es
precision highp float;
layout(location=0) in vec3 position;layout(location=1) in float tag;
uniform mat4 view,sun;uniform vec3 at;uniform float unit;uniform sampler2D mats;
out vec3 P,S;flat out vec4 paint;flat out vec3 kind;out float high;
void main(){
  float wall=floor(tag/256.);int i=int(tag-wall*256.);vec4 m=texelFetch(mats,ivec2(i,1),0);
  vec3 p=position/unit;high=p.y;P=p+at;
  gl_Position=view*vec4(P,1.);S=(sun*vec4(P,1.)).xyz*.5+.5;
  paint=texelFetch(mats,ivec2(i,0),0);kind=vec3(m.rg,wall);
}`;
  // 牆在鏡頭這一側時只留下牆腳，才看得到房間裡面
  const CUT='if((kind.z==1.&&cut.x>.5||kind.z==2.&&cut.y>.5)&&high>.45)discard;';
  const FS=`#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 P,S;flat in vec4 paint;flat in vec3 kind;in float high;
uniform sampler2DShadow shade;uniform vec3 eye,light;uniform vec2 cut,tone;
out vec4 color;
void main(){
  vec3 n=normalize(cross(dFdx(P),dFdy(P)));if(dot(n,eye)<0.)n=-n;
  ${CUT}
  float nd=max(0.,dot(n,light)),lit=0.,bias=.0006+.0016*(1.-nd);
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)lit+=texture(shade,vec3(S.xy+vec2(i,j)*.0005,S.z-bias))/9.;
  vec3 base=pow(paint.rgb,vec3(2.2));
  vec3 c=base*(vec3(.37,.29,.29)+vec3(.32,.321,.305)*(.5+.5*n.y)+vec3(.53,.475,.39)*nd*lit+.88*kind.y);
  c+=pow(max(0.,dot(n,normalize(eye+light))),18.)*(.03+.5*kind.x)*lit*vec3(1.,.87,.52);
  c=mix(c,vec3(dot(c,vec3(.3,.59,.11)))*vec3(1.05,1.,.92),tone.y)*tone.x;
  color=vec4(pow(c,vec3(1./2.2)),paint.a);
}`;
  const FLAT=`#version 300 es
precision highp float;
flat in vec3 kind;in float high;uniform vec2 cut;uniform vec4 id;out vec4 color;
void main(){${CUT}color=id;}`;
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  // 平行投影：回傳矩陣、朝向鏡頭的方向，和把 3D 點換成 -1～1 的函式
  function lens(yaw,pitch,center,w,h){
    const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(pitch),b=Math.sin(pitch),eye=[a*s,b,a*c],
      R=[c,0,-s].map(v=>2*v/w),U=[-b*s,a,-b*c].map(v=>2*v/h),Z=eye.map(v=>-v/70);
    return {eye,m:new Float32Array([R[0],U[0],Z[0],0,R[1],U[1],Z[1],0,R[2],U[2],Z[2],0,-dot(center,R),-dot(center,U),-dot(center,Z),1]),
      at:p=>[dot(p,R)-dot(center,R),dot(p,U)-dot(center,U)]}}
  async function load(url){
    const r=await fetch(url);if(!r.ok)throw Error('讀不到立體模型');
    const raw=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),n=new DataView(raw).getUint32(0,true),
      head=JSON.parse(new TextDecoder().decode(new Uint8Array(raw,4,n))),N=head.verts,verts=new Int16Array(N*4);
    let o=4+n;
    for(let k=0;k<3;k++,o+=N*2){const d=new Int16Array(raw,o,N);for(let i=0,v=0;i<N;i++)verts[i*4+k]=v+=d[i]}
    const mat=new Uint8Array(raw,o,N),wall=new Uint8Array(raw,o+N,N);for(let i=0;i<N;i++)verts[i*4+3]=mat[i]+wall[i]*256;
    o=Math.ceil((o+N*2)/4)*4;const idx=new Uint32Array(head.idx),d=new Int32Array(raw,o,head.idx);for(let i=0,v=0;i<idx.length;i++)idx[i]=v+=d[i];
    return {head,verts,idx}}
  // 遊戲畫面上的座標換成房間裡的位置（地板的後、右、左三個角是固定的範本）
  function local(x,y){const a=x-748,b=y-297,det=704*315+706*313,u=(a*315+706*b)/det,v=(704*b-313*a)/det,f=t=>Math.max(-5.8,Math.min(5.8,(t-.5)*12.6));return [f(u),f(v)]}

  /* o：{canvas,svg,labels,url,still（減少動態）,onRoom(id),onFail()} */
  async function create(o){
    const {canvas,svg,labels}=o,g=canvas.getContext('webgl2',{alpha:true,antialias:true});if(!g)throw Error('不支援 WebGL 2');
    const {head,verts,idx}=await load(o.url);
    const program=(v,f)=>{const p=g.createProgram();for(const [t,s] of [[g.VERTEX_SHADER,v],[g.FRAGMENT_SHADER,f]]){const x=g.createShader(t);g.shaderSource(x,s);g.compileShader(x);g.attachShader(p,x)}
      g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error('立體圖程式無法編譯：'+g.getProgramInfoLog(p));
      const u={};return {p,u:n=>u[n]??=g.getUniformLocation(p,n)}};
    const main=program(VS,FS),flat=program(VS,FLAT),mats=new Uint8Array(256*2*4),paint=g.createTexture();
    head.mats.forEach((m,i)=>{mats.set([m[0],m[1],m[2],m[5]],i*4);mats.set([m[3],m[4],0,0],(256+i)*4)});
    g.activeTexture(g.TEXTURE1);g.bindTexture(g.TEXTURE_2D,paint);g.texStorage2D(g.TEXTURE_2D,1,g.RGBA8,256,2);g.texSubImage2D(g.TEXTURE_2D,0,0,0,256,2,g.RGBA,g.UNSIGNED_BYTE,mats);
    for(const k of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(g.TEXTURE_2D,k,g.NEAREST);g.activeTexture(g.TEXTURE0);
    for(const q of [main,flat]){g.useProgram(q.p);g.uniform1i(q.u('mats'),1);g.uniform1f(q.u('unit'),head.scale)}
    g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,verts,g.STATIC_DRAW);
    g.vertexAttribPointer(0,3,g.SHORT,false,8,0);g.vertexAttribPointer(1,1,g.SHORT,false,8,6);g.enableVertexAttribArray(0);g.enableVertexAttribArray(1);
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ELEMENT_ARRAY_BUFFER,idx,g.STATIC_DRAW);
    g.enable(g.DEPTH_TEST);
    const SH=2048,map=g.createTexture(),shadeFB=g.createFramebuffer();
    g.bindTexture(g.TEXTURE_2D,map);g.texStorage2D(g.TEXTURE_2D,1,g.DEPTH_COMPONENT24,SH,SH);
    for(const [k,v] of [[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE],[g.TEXTURE_MIN_FILTER,g.LINEAR],[g.TEXTURE_MAG_FILTER,g.LINEAR],[g.TEXTURE_COMPARE_MODE,g.COMPARE_REF_TO_TEXTURE]])g.texParameteri(g.TEXTURE_2D,k,v);
    g.bindFramebuffer(g.FRAMEBUFFER,shadeFB);g.framebufferTexture2D(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.TEXTURE_2D,map,0);g.drawBuffers([g.NONE]);g.readBuffer(g.NONE);
    const pickFB=g.createFramebuffer(),pickC=g.createRenderbuffer(),pickD=g.createRenderbuffer();

    let S=null,W=0,H=0,cam=null,raf=0,last=0,dead=false,view=null;
    const goal={yaw:YAW,pitch:PITCH,zoom:1,x:0,y:0,z:0,lift:FLOOR},up={};
    const here=id=>S.ROOMS[id],lift=()=>(cam||goal).lift;
    const origin=(id,add=0)=>{const r=here(id);return [(r.col-1)*STEP,(r.floor-1)*lift()+add,(r.row-1)*STEP]};
    const point=(id,[x,z],y=.25)=>{const c=origin(id,(up[id]||0)+y);return [c[0]+x,c[1],c[2]+z]};
    const shown=()=>Object.keys(S.ROOMS).filter(id=>head.rooms[id]&&(S.both||here(id).floor===S.floor||S.floor===2&&id==='atrium'));
    const active=id=>S.both||here(id).floor===S.floor;
    // 一次看完整個樓層需要的寬高；用對角線算，轉動時大小才不會忽大忽小
    function size(){const d=(STEP*2+CELL)*Math.SQRT2,p=cam.pitch,w=d+1,h=d*Math.sin(p)+(WALL+(S.both?cam.lift:0))*Math.cos(p)+2,k=Math.max(w,h*W/H)/cam.zoom;return [k,k*H/W]}
    function aim(){
      goal.lift=S.both?APART:FLOOR;
      if(S.near){const r=here(S.selected);goal.x=(r.col-1)*STEP;goal.z=(r.row-1)*STEP;goal.y=(r.floor-1)*goal.lift+1;goal.zoom=S.both?3.1:2.5}
      else{goal.x=goal.z=0;goal.zoom=1;goal.y=(S.both?goal.lift/2:(S.floor-1)*goal.lift)+WALL/2-.4}}
    function pass(q,ids,fn,glass){for(const id of ids){const [start,all,clear]=head.rooms[id],n=glass?clear:all-clear;if(!n)continue;g.uniform3fv(q.u('at'),origin(id,up[id]||0));fn?.(id);g.drawElements(g.TRIANGLES,n,g.UNSIGNED_INT,(glass?start+all-clear:start)*4)}}
    function draw(now){
      raf=0;if(dead||!S||!W)return;
      const k=o.still||!last?1:1-Math.exp(-Math.min(50,now-last)/110);last=now;let moving=false;
      if(!cam)cam={...goal};
      for(const n in goal){const d=goal[n]-cam[n];if(Math.abs(d)>.002){cam[n]+=d*k;moving=true}else cam[n]=goal[n]}
      for(const id in S.ROOMS){const t=id===S.selected&&active(id)?1.1:0,d=t-(up[id]||0);if(Math.abs(d)>.01){up[id]=(up[id]||0)+d*k;moving=true}else up[id]=t}
      const ids=shown(),[w,h]=size(),mid=[0,S.both?cam.lift/2:0,0];view=lens(cam.yaw,cam.pitch,[cam.x,cam.y,cam.z],w,h);
      const sun=lens(.613,1.007,mid,S.both?84:66,S.both?84:66),cut=[view.eye[0]<-.05?1:0,view.eye[2]<-.05?1:0];
      g.bindFramebuffer(g.FRAMEBUFFER,shadeFB);g.viewport(0,0,SH,SH);g.clear(g.DEPTH_BUFFER_BIT);
      g.useProgram(flat.p);g.uniformMatrix4fv(flat.u('view'),false,sun.m);g.uniformMatrix4fv(flat.u('sun'),false,sun.m);g.uniform2fv(flat.u('cut'),cut);pass(flat,ids);
      g.bindFramebuffer(g.FRAMEBUFFER,null);g.viewport(0,0,canvas.width,canvas.height);g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
      g.useProgram(main.p);g.uniformMatrix4fv(main.u('view'),false,view.m);g.uniformMatrix4fv(main.u('sun'),false,sun.m);g.uniform3fv(main.u('eye'),view.eye);g.uniform3fv(main.u('light'),sun.eye);g.uniform2fv(main.u('cut'),cut);
      const tone=id=>g.uniform2f(main.u('tone'),!active(id)?.78:id===S.selected?1.12:here(id).reserved?.86:1,here(id).reserved?.6:0);
      pass(main,ids,tone);g.enable(g.BLEND);g.blendFuncSeparate(g.SRC_ALPHA,g.ONE_MINUS_SRC_ALPHA,g.ONE,g.ONE_MINUS_SRC_ALPHA);g.depthMask(false);pass(main,ids,tone,true);g.depthMask(true);g.disable(g.BLEND);
      overlay();if(moving)queue();else last=0}
    const queue=()=>{if(!raf&&!dead)raf=requestAnimationFrame(draw)};
    const px=p=>{const [x,y]=view.at(p);return [(x+1)/2*W,(1-y)/2*H]};
    const tags={};
    function overlay(){
      // 名牌放在房間靠鏡頭的那一側，才不會擋住裡面的擺設
      const f=[Math.sin(cam.yaw)*4.6,Math.cos(cam.yaw)*4.6];
      for(const [id,b] of Object.entries(tags)){const on=active(id)&&!!head.rooms[id];b.hidden=!on;if(!on)continue;
        const [x,y]=px(point(id,f)),out=x<-20||x>W+20||y<-10||y>H+20,half=b.offsetWidth/2+3;b.hidden=out;if(!out)b.style.transform=`translate(${Math.max(half,Math.min(W-half,x)).toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`}
      const lines=[];let run=[];const add=(id,q)=>{if(active(id))run.push(px(point(id,q)));else if(run.length){lines.push(run);run=[]}};
      const p=S.preview,me=local(S.pos.x,S.pos.y);
      if(p.length>1){add(p[0],me);
        for(let i=1;i<p.length;i++){const a=here(p[i-1]),b=here(p[i]);
          if(a.floor!==b.floor){add(p[i-1],ELEV);add(p[i],ELEV)}
          else{const dx=b.col-a.col,dz=b.row-a.row;if(i===1||here(p[i-2]).floor!==a.floor)add(p[i-1],[0,0]);add(p[i-1],[dx*STEP/2,dz*STEP/2])}
          add(p[i],[0,0])}}
      if(run.length)lines.push(run);
      const at=l=>l.map(q=>q.map(v=>v.toFixed(1)).join()).join(' ');
      let s=lines.filter(l=>l.length>1).map(l=>`<polyline class="case" points="${at(l)}"/><polyline points="${at(l)}"/>`).join('');
      if(lines.length&&p.length>1&&active(p.at(-1))){const [x,y]=lines.at(-1).at(-1);s+=`<path class="goal" d="M${x.toFixed(1)} ${y.toFixed(1)}l-9 -15a10.5 10.5 0 1 1 18 0z"/><circle class="eye" cx="${x.toFixed(1)}" cy="${(y-20.5).toFixed(1)}" r="4"/>`}
      if(active(S.here)){const [x,y]=px(point(S.here,me));s+=`<circle class="pulse" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7"/><circle class="me" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6.5"/>`}
      svg.setAttribute('viewBox',`0 0 ${W} ${H}`);svg.innerHTML=s}
    function pick(x,y){
      if(!view)return null;const w=Math.max(1,Math.round(W)),h=Math.max(1,Math.round(H)),ids=shown();
      g.bindFramebuffer(g.FRAMEBUFFER,pickFB);g.bindRenderbuffer(g.RENDERBUFFER,pickC);g.renderbufferStorage(g.RENDERBUFFER,g.RGBA8,w,h);g.framebufferRenderbuffer(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.RENDERBUFFER,pickC);
      g.bindRenderbuffer(g.RENDERBUFFER,pickD);g.renderbufferStorage(g.RENDERBUFFER,g.DEPTH_COMPONENT16,w,h);g.framebufferRenderbuffer(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.RENDERBUFFER,pickD);
      g.viewport(0,0,w,h);g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
      g.useProgram(flat.p);g.uniformMatrix4fv(flat.u('view'),false,view.m);g.uniform2f(flat.u('cut'),view.eye[0]<-.05?1:0,view.eye[2]<-.05?1:0);
      pass(flat,ids,id=>g.uniform4f(flat.u('id'),(ids.indexOf(id)+1)/255,0,0,1));
      const c=new Uint8Array(4);g.readPixels(Math.round(x),h-1-Math.round(y),1,1,g.RGBA,g.UNSIGNED_BYTE,c);const id=ids[c[0]-1];return id&&active(id)?id:null}

    // 左右拖曳轉動；滑鼠上下拖曳可以改俯視角度。手機上下滑留給視窗捲動
    let drag=null;
    canvas.addEventListener('pointerdown',e=>{if(e.button)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,far:0};canvas.setPointerCapture(e.pointerId)});
    canvas.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.far+=Math.abs(dx)+Math.abs(dy);drag.x=e.clientX;drag.y=e.clientY;if(drag.far<7)return;
      goal.yaw-=dx*.009;if(cam)cam.yaw=goal.yaw;if(e.pointerType==='mouse'){goal.pitch=Math.max(.35,Math.min(1.45,goal.pitch+dy*.006));if(cam)cam.pitch=goal.pitch}queue()});
    canvas.addEventListener('pointerup',e=>{const d=drag;drag=null;if(!d||d.far>=7)return;const r=canvas.getBoundingClientRect(),id=pick(e.clientX-r.left,e.clientY-r.top);if(id)o.onRoom(id);queue()});
    canvas.addEventListener('pointercancel',()=>drag=null);
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();dead=true;o.onFail()});
    function fit(){const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;const q=Math.min(2,devicePixelRatio||1);W=w;H=h;const a=Math.round(w*q),b=Math.round(h*q);if(canvas.width!==a||canvas.height!==b){canvas.width=a;canvas.height=b}queue()}
    new ResizeObserver(fit).observe(canvas);
    return {
      /* v：{ROOMS,floor,both,near,selected,here,pos:{x,y},preview,stamped(id),name(id),status(id)} */
      update(v){S=v;
        for(const id in v.ROOMS){if(!tags[id]){const b=tags[id]=document.createElement('button');b.type='button';b.onclick=()=>o.onRoom(id);labels.append(b)}
          const b=tags[id],r=v.ROOMS[id],on=v.preview.length>1&&v.preview.includes(id);b.textContent=v.name(id);b.setAttribute('aria-label',v.name(id)+'，'+v.status(id));b.setAttribute('aria-pressed',String(id===v.selected));
          b.className=[id===v.here&&'here',r.reserved?'reserved':v.stamped(id)&&'stamped',on&&'route',v.both&&id!==v.selected&&id!==v.here&&'mini'].filter(Boolean).join(' ')}
        aim();fit();queue()},
      turn(d){goal.yaw=(Math.round((goal.yaw-YAW)/(Math.PI/2))+d)*Math.PI/2+YAW;queue()},
      reset(){goal.yaw=cam?YAW+Math.round((cam.yaw-YAW)/(Math.PI*2))*Math.PI*2:YAW;goal.pitch=PITCH;queue()},
      focus(id){tags[id]?.focus({preventScroll:true})}}}
  return {supported,create,local};
})();
