/* 全館配置：每間房在 3×3 格子的哪一格（換位置）、以及拼在一起時的微調（dx, dy）。
   scene.layout = {房間:{col,row,dx,dy}}，只記和 rooms_base.json 不一樣的。編輯器、build_scene.cjs、測試共用。

   通道規則：每間房的北牆（右上）、西牆（左上）畫著門，南邊、東邊是開放的地板邊。
   所以相鄰兩間能不能走，看比較靠南或靠東的那間有沒有北門／西門；對面的南／東出入口沒有就自動補。
   牆上沒畫門的，可以用 points.doors.N = {add:1} 加一個沒有門圖的出入口。 */
const MuseumLayout=(()=>{
  const EX=[698,328],SX=[-698,328],SLOPE=328/698,LIMIT=150,OPP={N:'S',S:'N',W:'E',E:'W'},STEP={N:[0,-1],S:[0,1],W:[-1,0],E:[1,0]};
  const ADD={N:[1058,469,963,530],W:[410,477,505,524]},LAND={S:[100,-20],E:[-100,-25]},DOOR_KEYS=['x','y','sx','sy'];
  const ELEVATOR=['lobby','hall2'],clone=o=>JSON.parse(JSON.stringify(o)),lim=v=>Math.max(-LIMIT,Math.min(LIMIT,Math.round(+v||0)));
  const origin=c=>[c.col*EX[0]+c.row*SX[0]+(c.dx||0),c.col*EX[1]+c.row*SX[1]+(c.dy||0)];
  // 整理成合法的配置：同一層的格子只能互換，不合法的整層回到預設
  function cells(base,layout){
    const out={};for(const [id,b] of Object.entries(base)){const l=layout?.[id]||{};out[id]={floor:b.floor,secret:!!b.secret,col:Number.isInteger(l.col)?l.col:b.col,row:Number.isInteger(l.row)?l.row:b.row,dx:lim(l.dx),dy:lim(l.dy)}}
    for(const fl of new Set(Object.values(base).map(b=>b.floor))){const ids=Object.keys(base).filter(id=>base[id].floor===fl),k=c=>c.col+','+c.row;
      if(ids.map(id=>k(base[id])).sort().join('|')!==ids.map(id=>k(out[id])).sort().join('|'))for(const id of ids){out[id].col=base[id].col;out[id].row=base[id].row}}
    return out;
  }
  function pack(base,cs){const out={};for(const [id,b] of Object.entries(base)){const c=cs[id],l={};if(c.col!==b.col||c.row!==b.row){l.col=c.col;l.row=c.row}if(c.dx)l.dx=c.dx;if(c.dy)l.dy=c.dy;if(Object.keys(l).length)out[id]=l}return out}
  const clean=(base,layout)=>pack(base,cells(base,layout));
  function swap(base,layout,a,b){const cs=cells(base,layout);if(a===b||cs[a].floor!==cs[b].floor)return clean(base,layout);[cs[a].col,cs[b].col]=[cs[b].col,cs[a].col];[cs[a].row,cs[b].row]=[cs[b].row,cs[a].row];return pack(base,cs)}
  function offset(base,layout,id,dx,dy){const cs=cells(base,layout);cs[id].dx=lim(dx);cs[id].dy=lim(dy);return pack(base,cs)}

  // 房間自己的門（原始資料＋門與位置分頁的調整＋手動加的北／西出入口）
  function ownDoors(b,room){const out=clone(b.doors),pts=room?.points?.doors||{};
    for(const [d,v] of Object.entries(pts)){if(!out[d]&&v?.add&&ADD[d]){const a=ADD[d];out[d]={to:null,x:a[0],y:a[1],sx:a[2],sy:a[3]}}
      if(out[d])for(const [k,n] of Object.entries(v))if(k!=='add')out[d][k]=n}
    return out}
  /* 依位置算出每扇門通往哪裡。links[房][方向]＝鄰居；pairs＝每一對相鄰的房間（ok 是否走得通，far＝要有門的那間、dir＝它的哪面牆） */
  function plan(base,layout,rooms={}){
    const cs=cells(base,layout),at={},links={},doors={},pairs=[];
    for(const [id,c] of Object.entries(cs)){at[[c.floor,c.col,c.row]]=id;links[id]={};doors[id]=ownDoors(base[id],rooms[id])}
    for(const [id,c] of Object.entries(cs))for(const d of ['N','W']){const near=at[[c.floor,c.col+STEP[d][0],c.row+STEP[d][1]]];if(!near)continue;
      const ok=!!doors[id][d];pairs.push({far:id,near,dir:d,ok,added:ok&&!base[id].doors[d]});if(ok){links[id][d]=near;links[near][OPP[d]]=id}}
    return {cells:cs,links,doors,pairs,rooms};
  }
  // 從大廳走得到哪些房間（電梯固定連大廳和 2F 電梯廊廳）；密室（secret）沒有門，靠互動點傳送，不算走不到
  function unreachable(p){const seen=new Set(['lobby']),q=['lobby'];while(q.length){const id=q.pop(),nx=Object.values(p.links[id]||{});if(ELEVATOR.includes(id))nx.push(...ELEVATOR);for(const n of nx)if(p.cells[n]&&!seen.has(n)){seen.add(n);q.push(n)}}return Object.keys(p.cells).filter(id=>!seen.has(id)&&!p.cells[id].secret)}
  // 牆上畫了門，但那個方向現在沒有房間
  const deadDoors=(p,id)=>Object.keys(p.doors[id]).filter(d=>(d==='N'||d==='W')&&!p.links[id][d]);
  // 補出來的南／東出入口：對準鄰居的門，再吸附到走得到的地方
  function openEdge(p,id,d,snap){const far=p.links[id][d],q=p.doors[far][OPP[d]],A=origin(p.cells[id]),B=origin(p.cells[far]),fix=v=>(snap&&snap(...v))||v;
    const a=fix([q.x+B[0]-A[0],q.y+B[1]-A[1]]),s=fix([a[0]+LAND[d][0],a[1]+LAND[d][1]]),o={to:far,x:Math.round(a[0]),y:Math.round(a[1]),sx:Math.round(s[0]),sy:Math.round(s[1])},v=p.rooms[id]?.points?.doors?.[d]||{};
    for(const k of DOOR_KEYS)if(Number.isFinite(v[k]))o[k]=v[k];return o}
  // 把配置寫進一間烤好的房間。snap(x,y)：吸附到走得到的地方
  function apply(id,r,p,snap){const c=p.cells[id],out={},own=p.doors[id];r.col=c.col;r.row=c.row;
    for(const k of ['dx','dy'])if(c[k])r[k]=c[k];else delete r[k];
    for(const d of [...new Set([...Object.keys(own),...Object.keys(p.links[id])])]){const to=p.links[id][d];if(!to)continue;out[d]=own[d]?{...own[d],to}:openEdge(p,id,d,snap);
      // 手動加的出入口：還沒自己調過位置時，避開家具
      const v=p.rooms[id]?.points?.doors?.[d];if(v?.add&&own[d]&&snap)for(const [a,b] of [['x','y'],['sx','sy']])if(!Number.isFinite(v[a])){const q=snap(out[d][a],out[d][b]);if(q)[out[d][a],out[d][b]]=q.map(Math.round)}}
    r.doors=out;return r}

  /* ---------- 對齊 ----------
     等角房間的四條線：北牆頂 N、南地板邊 S 往右下斜（y−m·x 固定）；西牆頂 W、東地板邊 E 往左下斜（y＋m·x 固定）。
     同一排的房間共用 N、S 方向的線，同一欄共用 W、E 方向的線。 */
  function lines(alpha,w,h,k=1){ // alpha：w×h 的透明度；k：一格是幾 px
    const top=[],bot=[],o={N:[],W:[],S:[],E:[]};let x0=-1,x1=-1;
    for(let x=0;x<w;x++){let a=-1,b=-1;for(let y=0;y<h;y++)if(alpha[y*w+x]>128){if(a<0)a=y;b=y}top.push(a);bot.push(b);if(a>=0){if(x0<0)x0=x;x1=x}}
    for(let x=x0;x>=0&&x<=x1;x++){if(top[x]<0)continue;const t=(x-x0)/(x1-x0||1);if(t>.08&&t<.42){o.W.push(k*(top[x]+SLOPE*x));o.S.push(k*(bot[x]-SLOPE*x))}if(t>.58&&t<.92){o.N.push(k*(top[x]-SLOPE*x));o.E.push(k*(bot[x]+SLOPE*x))}}
    const med=a=>a.length?a.sort((p,q)=>p-q)[a.length>>1]:0;return {N:med(o.N),W:med(o.W),S:med(o.S),E:med(o.E)}}
  const AXIS={N:-1,S:-1,W:1,E:1};
  const lineAt=(o,L,s)=>o[1]+AXIS[s]*SLOPE*o[0]+L[s];
  // 整層自動對齊：同一排的北牆、同一欄的西牆各自拉到平均的那條線
  function align(base,layout,floor,L){const cs=cells(base,layout),ids=Object.keys(cs).filter(id=>cs[id].floor===floor),at={},mean=a=>a.reduce((x,y)=>x+y,0)/a.length;for(const id of ids){cs[id].dx=cs[id].dy=0;at[id]=origin(cs[id])}
    const res={};for(const id of ids){const u=mean(ids.filter(q=>cs[q].row===cs[id].row).map(q=>lineAt(at[q],L[q],'N')))-lineAt(at[id],L[id],'N'),v=mean(ids.filter(q=>cs[q].col===cs[id].col).map(q=>lineAt(at[q],L[q],'W')))-lineAt(at[id],L[id],'W');res[id]=[(v-u)/(2*SLOPE),(u+v)/2]}
    for(const id of ids){cs[id].dx=lim(res[id][0]);cs[id].dy=lim(res[id][1])}return pack(base,cs)}
  /* 拖動時吸附：門對門優先，不然牆線、地板邊各自吸附。回傳 {dx,dy,guides:[{s,v}|{p}]} */
  function snapDrag(p,id,dx,dy,L,tol=14){const c={...p.cells[id],dx,dy},o=origin(c),others=Object.keys(p.cells).filter(q=>q!==id&&p.cells[q].floor===c.floor),guides=[];
    let best=null;for(const [d,to] of Object.entries(p.links[id])){const a=p.at?.[id]?.[d]||p.doors[id][d],b=p.at?.[to]?.[OPP[d]]||p.doors[to][OPP[d]];if(!a||!b)continue;const B=origin(p.cells[to]),ex=B[0]+b.x-o[0]-a.x,ey=B[1]+b.y-o[1]-a.y,e=Math.hypot(ex,ey);if(e<tol&&(!best||e<best.e))best={e,ex,ey,p:[B[0]+b.x,B[1]+b.y]}}
    if(best)return {dx:lim(dx+best.ex),dy:lim(dy+best.ey),guides:[{p:best.p}]};
    const near=(ss,same)=>{let b=null;for(const q of others)if(same(p.cells[q]))for(const s of ss){const v=lineAt(origin(p.cells[q]),L[q],s),e=v-lineAt(o,L[id],s);if(Math.abs(e)<tol&&(!b||Math.abs(e)<Math.abs(b.e)))b={e,s,v}}return b};
    const u=near(['N','S'],q=>q.row===c.row),v=near(['W','E'],q=>q.col===c.col),du=u?u.e:0,dv=v?v.e:0;for(const g of [u,v])if(g)guides.push({s:g.s,v:g.v});
    return {dx:lim(dx+(dv-du)/(2*SLOPE)),dy:lim(dy+(du+dv)/2),guides}}
  return {EX,SX,SLOPE,LIMIT,OPP,STEP,origin,cells,clean,swap,offset,plan,apply,unreachable,deadDoors,lines,lineAt,align,snapDrag};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=MuseumLayout;
