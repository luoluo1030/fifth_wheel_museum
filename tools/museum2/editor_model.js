/* Shared editor configuration helpers. Positions use native 1500×1000 px artwork. */
const MuseumScene=(()=>{
  const copy=o=>JSON.parse(JSON.stringify(o));
  const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=0&&p[0]<=1500&&p[1]>=0&&p[1]<=1000;
  const polygon=p=>Array.isArray(p)&&p.length>=3&&p.every(point)&&Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0]},0))>1;
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const signature=o=>{const x=o.p.map(q=>q[0]),y=o.p.map(q=>q[1]);return {y:o.y,b:[Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)]}};
  const same=(a,b)=>a.y===b.y&&a.b.every((v,i)=>v===b.b[i]);
  const keys={doors:['x','y','sx','sy'],hot:['x','y','ax','ay'],npc:['x','y'],pets:['x','y']};
  function records(r,cat){return cat==='doors'?Object.entries(r.doors):cat==='pets'?r.pets.map(o=>[o.name,o]):r[cat].map(o=>[o.id,o])}
  function applyPoints(r,override){
    const p=override?.points;if(!p)return r;
    if(point(p.center))r.center=p.center.slice();
    for(const [cat,allowed] of Object.entries(keys))for(const [id,o] of records(r,cat)){
      const q=p[cat]?.[id];if(!q)continue;
      for(const k of allowed)if(own(q,k)&&Number.isFinite(q[k]))o[k]=q[k];
    }return r;
  }
  function roomFor(r,o){return applyPoints(copy(r),o)}
  function setPoint(o,category,id,kind,p){
    if(!point(p))throw Error('座標超出房間圖');
    o.points??={};
    if(category==='center'){o.points.center=p.slice();return}
    if(!own(keys,category)||!keys[category].includes(kind)||!keys[category].includes(kind==='x'?'y':kind==='sx'?'sy':kind==='ax'?'ay':''))throw Error('未知位置類型');
    o.points[category]??={};
    const q=o.points[category][id]??={};q[kind]=p[0];q[kind==='x'?'y':kind==='sx'?'sy':'ay']=p[1];
  }
  function markers(r){
    const out=[{category:'center',id:'center',kind:'x',label:'房間中心',p:r.center}];
    for(const [d,v] of records(r,'doors')){out.push({category:'doors',id:d,kind:'x',label:d+' 門口',p:[v.x,v.y]},{category:'doors',id:d,kind:'sx',label:d+' 進房落點',p:[v.sx,v.sy]})}
    for(const [id,v] of records(r,'hot'))out.push({category:'hot',id,kind:'x',label:v.lab+' 展品',p:[v.x,v.y]},{category:'hot',id,kind:'ax',label:v.lab+' 互動站位',p:[v.ax,v.ay]});
    for(const cat of ['npc','pets'])for(const [id,v] of records(r,cat))out.push({category:cat,id,kind:'x',label:id+' 出生點',p:[v.x,v.y]});
    return out;
  }
  function validate(data,rooms){
    const errors=[];if(!data||typeof data!=='object'||Array.isArray(data))return ['根節點必須為 JSON 物件'];
    for(const [id,o] of Object.entries(data)){
      const r=rooms[id];if(!r){errors.push('未知房間 '+id);continue}
      if(!o||typeof o!=='object'||Array.isArray(o)){errors.push(id+' 設定不是物件');continue}
      for(const type of ['walk','solid'])if(o.collision?.[type]!==undefined){
        if(!Array.isArray(o.collision[type])||!o.collision[type].every(polygon))errors.push(id+' '+type+' 多邊形不合法');
      }
      if(o.add!==undefined){if(!Array.isArray(o.add))errors.push(id+' add 不合法');else o.add.forEach((a,i)=>{
        if(!a||!polygon(a.p)||!Number.isFinite(a.y)||a.y<0||a.y>1000)errors.push(id+' 遮擋 '+i+' 不合法');
        if(a?.depth!==undefined&&(!Array.isArray(a.depth)||a.depth.length<1||!a.depth.every(point)||new Set(a.depth.map(p=>p[0])).size!==a.depth.length))errors.push(id+' 遮擋 '+i+' 深度線不合法');
      })}
      if(o.exclude!==undefined){if(!Array.isArray(o.exclude)||!o.exclude.every(e=>e&&Number.isFinite(e.y)&&Array.isArray(e.b)&&e.b.length===4&&e.b.every(Number.isFinite)))errors.push(id+' 排除輪廓簽章不合法')}
      const p=o.points;
      if(p!==undefined){
        if(!p||typeof p!=='object'||Array.isArray(p)){errors.push(id+' points 不合法');continue}
        if(p.center!==undefined&&!point(p.center))errors.push(id+' 中心點不合法');
        for(const [cat,allowed] of Object.entries(keys))if(p[cat]!==undefined){
          const map=p[cat],valid=new Set(records(r,cat).map(([k])=>k));
          if(!map||typeof map!=='object'||Array.isArray(map)){errors.push(id+' '+cat+' 不合法');continue}
          for(const [key,v] of Object.entries(map)){
            if(!valid.has(key)||!v||typeof v!=='object'||Array.isArray(v)){errors.push(id+' 未知 '+cat+' '+key);continue}
            for(const [k,n] of Object.entries(v))if(!allowed.includes(k)||!Number.isFinite(n)||n<0||n>(k.endsWith('x')?1500:1000))errors.push(id+' '+cat+' '+key+' '+k+' 不合法');
          }
        }
      }
    }
    return errors;
  }
  return {copy,point,polygon,signature,same,applyPoints,roomFor,setPoint,markers,validate};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=MuseumScene;
