/* 博物館的聲音：每間房一首 BGM＋音效，全部用 Web Audio 即時合成（沒有任何外部音檔）。
   每首曲子由「和弦進行＋固定種子產生的旋律＋伴奏型＋鼓組＋環境音」組成，換房間時交叉淡入淡出。
   瀏覽器規定要使用者先點一下或按一個鍵才能出聲，所以第一次互動時才建立 AudioContext。
   設定（靜音、音量）存在 localStorage 'fw-museum-audio'。 */
const MuseumAudio=(()=>{
'use strict';
const AC=typeof window!=='undefined'&&(window.AudioContext||window.webkitAudioContext);
const KEY='fw-museum-audio';
let cfg={m:0,v:.55};
try{const s=JSON.parse(localStorage.getItem(KEY)||'{}');if(typeof s.v==='number'&&s.v>=0&&s.v<=1)cfg.v=s.v;if(s.m===0||s.m===1)cfg.m=s.m}catch(e){}
const saveCfg=()=>{try{localStorage.setItem(KEY,JSON.stringify(cfg))}catch(e){}};

/* ---------- 樂理小工具 ---------- */
const PC={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const QUAL={'':[0,4,7],m:[0,3,7],'7':[0,4,7,10],m7:[0,3,7,10],maj7:[0,4,7,11],sus:[0,5,7]};
const SCALE={major:[0,2,4,5,7,9,11],minor:[0,2,3,5,7,8,10],harm:[0,2,3,5,7,8,11],pent:[0,2,4,7,9],dor:[0,2,3,5,7,9,10]};
function chord(name){const m=/^([A-G])([b#]?)(.*)$/.exec(name);let pc=PC[m[1]]+(m[2]==='b'?-1:m[2]==='#'?1:0);pc=(pc+12)%12;
  const iv=QUAL[m[3]]||QUAL[''];let r=48+pc;if(r<52)r+=12;return {pc,notes:iv.map(i=>r+i),bass:36+pc,iv}}
const hz=m=>440*Math.pow(2,(m-69)/12);
function rng(seed){let a=0;for(const c of seed)a=(a*31+c.charCodeAt(0))|0;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

/* ---------- 每間房的曲子 ---------- */
// beats＝每小節幾拍，格子是八分音符；drums 每格一個字元（X 重、x 輕）
const SONGS={
  lobby:{name:'大廳音樂盒圓舞曲',bpm:88,beats:3,key:0,scale:'major',prog:['C','F','G','C','Am','Dm','G','C'],
    lead:{i:'box',lo:72,hi:88,den:.62,v:.42},acc:{p:'waltz',i:'box',v:.16},bass:{p:'oom',i:'boxlo',v:.3},rev:.32},
  atrium:{name:'天井的午後',bpm:92,beats:4,key:7,scale:'major',prog:['G','Em','C','D'],
    lead:{i:'flute',lo:67,hi:84,den:.42,v:.3},acc:{p:'strum',i:'pluck',v:.15},bass:{p:'roots',i:'bass',v:.3},amb:['birds','water'],rev:.28},
  game:{name:'存檔點',bpm:128,beats:4,key:9,scale:'minor',prog:['Am','F','C','G'],
    lead:{i:'sq',lo:69,hi:86,den:.78,v:.17},acc:{p:'arp',i:'pulse',v:.07},bass:{p:'octave',i:'tri8',v:.32},
    drums:{kick:'x...x...',n8s:'..x...x.',hat:'x.x.x.x.'},rev:.08},
  arcade:{name:'投幣連打',bpm:150,beats:4,key:4,scale:'minor',prog:['Em','C','D','Bm','Em','C','D','D'],
    lead:{i:'sq',lo:71,hi:88,den:.86,v:.16},acc:{p:'arp',i:'pulse',v:.07},bass:{p:'octave',i:'tri8',v:.32},
    drums:{kick:'x..xx...',n8s:'..x...x.',hat:'xxxxxxxx'},rev:.08},
  music:{name:'黑膠深夜爵士',bpm:96,beats:4,swing:.64,key:5,scale:'dor',prog:['Gm7','C7','Fmaj7','Dm7'],
    lead:{i:'keys',lo:65,hi:82,den:.5,v:.3},acc:{p:'comp',pat:'..x..x.x',i:'keys',v:.11},bass:{p:'walk',i:'upright',v:.42},
    drums:{brush:'..x...x.',ride:'x.xxx.xx'},amb:['crackle'],rev:.22},
  curio:{name:'珍奇櫃的秘密',bpm:76,beats:4,key:9,scale:'harm',prog:['Am','Dm','E','Am','F','Dm','E','E'],
    lead:{i:'celesta',lo:69,hi:88,den:.48,v:.44},acc:{p:'arp',i:'celesta',v:.08},bass:{p:'root',i:'pad',v:.18},rev:.42},
  pets:{name:'午睡的毛球',bpm:108,beats:4,key:5,scale:'major',prog:['F','Dm','Bb','C'],
    lead:{i:'pluck',lo:65,hi:81,den:.6,v:.3},acc:{p:'strum',i:'uke',v:.12},bass:{p:'roots',i:'bass',v:.3},
    drums:{kick:'x.......',shaker:'.x.x.x.x'},rev:.2},
  cinema:{name:'午夜場的風琴',bpm:84,beats:3,key:2,scale:'harm',prog:['Dm','Gm','A7','Dm','Bb','Gm','A7','A7'],
    lead:{i:'organ',lo:65,hi:81,den:.58,v:.2},acc:{p:'waltz',i:'organ',v:.05},bass:{p:'oom',i:'organ',v:.12},amb:['crackle'],rev:.4},
  life:{name:'週末廚房 lo-fi',bpm:78,beats:4,swing:.6,key:3,scale:'major',prog:['Ebmaj7','Cm7','Abmaj7','Bb7'],
    lead:{i:'keys',lo:63,hi:79,den:.42,v:.28},acc:{p:'pad',i:'keys',v:.08},bass:{p:'roots',i:'bass',v:.3},
    drums:{kick:'x....x..',snare:'..x...x.',hat:'x.x.x.x.'},amb:['crackle'],rev:.2},
  travel:{name:'下一站',bpm:100,beats:4,key:2,scale:'pent',prog:['D','G','A','D','Bm','G','A','D'],
    lead:{i:'flute',lo:66,hi:83,den:.62,v:.3},acc:{p:'strum',i:'pluck',v:.14},bass:{p:'roots',i:'bass',v:.3},
    drums:{kick:'x...x...',shaker:'..x...x.'},rev:.25},
  hall2:{name:'電梯廊廳 bossa',bpm:116,beats:4,key:0,scale:'major',prog:['Cmaj7','Am7','Dm7','G7'],
    lead:{i:'vibe',lo:67,hi:84,den:.5,v:.26},acc:{p:'comp',pat:'x..x..x.',i:'keys',v:.08},bass:{p:'roots',i:'bass',v:.3},
    drums:{shaker:'xxxxxxxx',rim:'...x..x.'},rev:.25},
  studio:{name:'顏料與木琴',bpm:112,beats:4,key:7,scale:'major',prog:['G','C','D','G','Em','C','D','G'],
    lead:{i:'marimba',lo:67,hi:86,den:.7,v:.36},acc:{p:'arp',i:'marimba',v:.1},bass:{p:'roots',i:'bass',v:.3},
    drums:{kick:'x...x...',shaker:'.x.x.x.x'},rev:.18},
  lab:{name:'實驗進行中',bpm:104,beats:4,key:0,scale:'minor',prog:['Cm','Ab','Bb','Gm'],
    lead:{i:'bleep',lo:72,hi:88,den:.55,v:.16},acc:{p:'arp',i:'bleep',v:.06},bass:{p:'octave',i:'sub',v:.3},pad:{i:'pad',v:.08},
    drums:{kick:'x..x..x.',hat:'x.x.x.x.'},rev:.3},
  library:{name:'書頁慢板',bpm:66,beats:4,key:2,scale:'minor',prog:['Dm','Bb','F','C','Gm','Bb','A','Dm'],
    lead:{i:'piano',lo:65,hi:84,den:.42,v:.34},acc:{p:'arp',i:'piano',v:.1},bass:{p:'root',i:'piano',v:.2},amb:['rain'],rev:.45},
  empty:{name:'施工中',bpm:60,beats:4,key:0,scale:'major',prog:['Csus','C'],pad:{i:'pad',v:.07},amb:['hum'],rev:.3},
};
const ROOM_SONG={e1:'empty',e2:'empty',e3:'empty'};
const ORIG=JSON.stringify(SONGS);
/* 場景編輯器「🎵 音樂」的設定：MUSIC={songs:{id:曲子}, rooms:{rid:{song,periods:[4],vol,fade}}, sfx:{名字:{v,off}}}
   songs 裡同名的會蓋掉內建曲子；有 file 的是上傳的音檔（循環播放）。 */
let MCFG={songs:{},rooms:{},sfx:{}},forced=null,fileBase='';
function configure(m,o={}){MCFG={songs:{},rooms:{},sfx:{},...(m||{})};fileBase=o.base||'';
  const orig=JSON.parse(ORIG);for(const k of Object.keys(SONGS))delete SONGS[k];Object.assign(SONGS,orig);
  for(const [id,x] of Object.entries(MCFG.songs||{}))if(x&&typeof x==='object')SONGS[id]=JSON.parse(JSON.stringify(x));
  if(inst){inst.stop();inst=null}sync();ui()}
const roomCfg=rid=>(MCFG.rooms&&MCFG.rooms[rid])||{};
function songOf(rid,period=curPeriod){if(forced&&SONGS[forced])return forced;const r=roomCfg(rid),p=r.periods&&r.periods[period];
  const id=p||r.song||ROOM_SONG[rid]||rid;return SONGS[id]?id:SONGS[ROOM_SONG[rid]||rid]?(ROOM_SONG[rid]||rid):'lobby'}
const roomVol=rid=>{const v=roomCfg(rid).vol;return typeof v==='number'&&v>=0&&v<=2?v:1};
const roomFade=rid=>{const f=roomCfg(rid).fade;return typeof f==='number'&&f>=0&&f<=10?f:1.5};

// 旋律：每首用自己的種子產生 8 小節，前 4 小節是主題，後 4 小節重複主題開頭再換結尾
function compose(id,S){
  const r=rng(S.seed||id),spb=S.beats*2,bars=8,out=new Array(bars*spb).fill(null);if(!S.lead)return out;
  const L=S.lead,sc=SCALE[S.scale],pool=[];for(let m=L.lo;m<=L.hi;m++)if(sc.includes(((m-S.key)%12+12)%12))pool.push(m);
  const chordAt=b=>chord(S.prog[b%S.prog.length]);
  const near=(m,pcs)=>{let best=pool[0],bd=99;for(const p of pool)if(pcs.includes(p%12)){const d=Math.abs(p-m)+r()*1.5;if(d<bd){bd=d;best=p}}return best};
  let cur=pool[Math.floor(pool.length/2)];
  const gen=(b0,b1)=>{for(let b=b0;b<b1;b++){const ch=chordAt(b),pcs=ch.notes.map(n=>n%12);
    for(let p=0;p<spb;p++){const i=b*spb+p,strong=p%2===0,first=p===0;
      if(b%4===3&&p>0)continue;// 每句最後一小節：只在拍頭放一個長音
      if(b%4===3&&p===0){cur=near(cur,[ch.pc]);out[i]={m:cur,d:spb};continue}
      if(!(first||r()<L.den*(strong?1:.7)))continue;
      if(strong)cur=near(cur+(r()<.5?-2:2),pcs);
      else{let k=pool.indexOf(cur);if(k<0)k=0;k+=r()<.5?-1:1;if(r()<.25)k+=r()<.5?-1:1;cur=pool[Math.max(0,Math.min(pool.length-1,k))]}
      out[i]={m:cur,d:1}}}};
  gen(0,4);
  for(let b=4;b<6;b++){const pcs=chordAt(b).notes.map(n=>n%12);for(let p=0;p<spb;p++){const s=out[(b-4)*spb+p];out[b*spb+p]=s&&{m:p%2===0?near(s.m,pcs):s.m,d:s.d}}}
  gen(6,8);
  // 音長＝到下一個音為止（最多 3 格）
  for(let i=0;i<out.length;i++)if(out[i]&&out[i].d===1){let k=1;while(k<3&&!out[(i+k)%out.length])k++;out[i].d=k}
  return out}

/* ---------- 音訊節點 ---------- */
let ctx=null,master=null,musicBus=null,sfxBus=null,verb=null,NOISE=null,PULSE=null,started=false;
let curSong=null,curRid='lobby',curPeriod=0,inst=null;
function setup(){
  ctx=new AC();master=ctx.createGain();const comp=ctx.createDynamicsCompressor();comp.threshold.value=-14;comp.ratio.value=4;
  master.connect(comp);comp.connect(ctx.destination);
  musicBus=ctx.createGain();musicBus.gain.value=.7;musicBus.connect(master);
  sfxBus=ctx.createGain();sfxBus.gain.value=.9;sfxBus.connect(master);
  // 殘響：衰減的雜訊當脈衝響應
  verb=ctx.createConvolver();const len=ctx.sampleRate*2.2,ir=ctx.createBuffer(2,len,ctx.sampleRate);
  for(let c=0;c<2;c++){const d=ir.getChannelData(c);for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,3)}
  verb.buffer=ir;verb.connect(musicBus);
  NOISE=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);const nd=NOISE.getChannelData(0);for(let i=0;i<nd.length;i++)nd[i]=Math.random()*2-1;
  const n=32,re=new Float32Array(n),im=new Float32Array(n);for(let k=1;k<n;k++)im[k]=2/(k*Math.PI)*Math.sin(k*Math.PI*.25);PULSE=ctx.createPeriodicWave(re,im);
  applyVol()}
function applyVol(){if(!master)return;const g=cfg.m?0:cfg.v*cfg.v;master.gain.setTargetAtTime(g,ctx.currentTime,.05)}

const osc=(type,f,t,end,out,det=0)=>{const o=ctx.createOscillator();if(type==='pulse')o.setPeriodicWave(PULSE);else o.type=type;o.frequency.value=f;o.detune.value=det;o.connect(out);o.start(t);o.stop(end);return o};
const gainAt=(out,v=1)=>{const g=ctx.createGain();g.gain.value=v;g.connect(out);return g};
// 敲擊型：快起音、指數衰減
function perc(g,t,peak,dec){g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(peak,t+.004);g.gain.exponentialRampToValueAtTime(.0008,t+dec);return t+dec+.02}
// 持續型：起音、維持到 dur、釋放
function sus(g,t,peak,att,dur,rel,lvl=.8){g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(peak,t+att);g.gain.setTargetAtTime(peak*lvl,t+att,.08);
  const e=t+Math.max(dur,att+.02);g.gain.setTargetAtTime(0,e,rel/3);return e+rel+.05}
function noiseSrc(t,end,out){const s=ctx.createBufferSource();s.buffer=NOISE;s.loop=true;s.connect(out);s.start(t,Math.random()*1.5);s.stop(end);return s}
const filt=(type,f,out,q=1)=>{const b=ctx.createBiquadFilter();b.type=type;b.frequency.value=f;b.Q.value=q;b.connect(out);return b};

function voice(i,t,m,dur,v,out){const f=hz(m);let g,e;
  switch(i){
  case 'box':case 'boxlo':{g=gainAt(out,0);e=perc(g,t,v,i==='box'?1.7:1.2);osc('sine',f,t,e,g);const h=gainAt(g,.22);osc('sine',f*2,t,e,h);const h2=gainAt(g,.05);osc('sine',f*4.2,t,t+.25,h2);break}
  case 'celesta':{const lp=filt('lowpass',4000,out);g=gainAt(lp,0);e=perc(g,t,v,1.3);osc('triangle',f,t,e,g);osc('sine',f*2,t,e,gainAt(g,.3));break}
  case 'piano':{const lp=filt('lowpass',2600,out);lp.frequency.setTargetAtTime(900,t,.4);g=gainAt(lp,0);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.006);
    g.gain.setTargetAtTime(v*.35,t+.006,.25);const en=t+Math.max(dur,.2);g.gain.setTargetAtTime(0,en,.18);e=en+.7;
    osc('triangle',f,t,e,g);osc('sine',f*2,t,e,gainAt(g,.18));osc('sine',f,t,e,gainAt(g,.5),4);break}
  case 'keys':{g=gainAt(out,0);e=perc(g,t,v,Math.max(1.4,dur+.6));const c=osc('sine',f,t,e,g);const mod=ctx.createOscillator();mod.frequency.value=f;const mg=ctx.createGain();
    mg.gain.setValueAtTime(f*1.1,t);mg.gain.exponentialRampToValueAtTime(f*.05,t+.5);mod.connect(mg);mg.connect(c.frequency);mod.start(t);mod.stop(e);break}
  case 'organ':{g=gainAt(out,0);e=sus(g,t,v,.04,dur,.18,.9);const lfo=ctx.createOscillator();lfo.frequency.value=5.6;const lg=ctx.createGain();lg.gain.value=9;lfo.connect(lg);lfo.start(t);lfo.stop(e);
    for(const [k,a] of [[1,1],[2,.5],[3,.22],[4,.14]]){const o=osc('sine',f*k,t,e,gainAt(g,a));lg.connect(o.detune)}break}
  case 'flute':{g=gainAt(out,0);e=sus(g,t,v,.07,dur,.14,.85);const o=osc('sine',f,t,e,g);osc('sine',f*2,t,e,gainAt(g,.08));
    const lfo=ctx.createOscillator();lfo.frequency.value=5;const lg=ctx.createGain();lg.gain.setValueAtTime(0,t);lg.gain.linearRampToValueAtTime(10,t+.35);lfo.connect(lg);lg.connect(o.detune);lfo.start(t);lfo.stop(e);
    const bp=filt('bandpass',f*2,g,2);const bg=ctx.createGain();bg.gain.value=.05;bg.connect(bp);noiseSrc(t,t+.12,bg);break}
  case 'pluck':case 'uke':{const lp=filt('lowpass',i==='uke'?4200:3000,out);lp.frequency.setTargetAtTime(500,t,i==='uke'?.08:.15);g=gainAt(lp,0);e=perc(g,t,v,i==='uke'?.6:.9);
    osc(i==='uke'?'triangle':'sawtooth',f,t,e,g);if(i==='uke')osc('sawtooth',f,t,e,gainAt(g,.3));break}
  case 'sq':{g=gainAt(out,0);e=sus(g,t,v,.005,dur*.85,.04,.75);osc('square',f,t,e,g);break}
  case 'pulse':{g=gainAt(out,0);e=perc(g,t,v,.22);osc('pulse',f,t,e,g);break}
  case 'tri8':{g=gainAt(out,0);e=sus(g,t,v,.005,dur*.8,.03,.9);osc('triangle',f,t,e,g);break}
  case 'vibe':{g=gainAt(out,0);e=perc(g,t,v,2);const tr=gainAt(g,1);const lfo=ctx.createOscillator();lfo.frequency.value=5.5;const lg=ctx.createGain();lg.gain.value=.25;lfo.connect(lg);lg.connect(tr.gain);lfo.start(t);lfo.stop(e);
    tr.gain.value=.75;osc('sine',f,t,e,tr);osc('sine',f*4,t,t+.3,gainAt(tr,.08));break}
  case 'marimba':{g=gainAt(out,0);e=perc(g,t,v,.5);osc('sine',f,t,e,g);const h=gainAt(g,0);perc(h,t,.35,.07);osc('sine',f*4,t,t+.1,h);break}
  case 'bleep':{const bp=filt('bandpass',f*2,out,4);g=gainAt(bp,0);e=perc(g,t,v*2.2,.22);const o=osc('square',f,t,e,g);o.frequency.setValueAtTime(f*1.5,t);o.frequency.exponentialRampToValueAtTime(f,t+.03);break}
  case 'bass':{const lp=filt('lowpass',700,out);g=gainAt(lp,0);e=sus(g,t,v,.01,dur*.9,.08,.7);osc('triangle',f,t,e,g);osc('sine',f,t,e,gainAt(g,.6));break}
  case 'upright':{const lp=filt('lowpass',900,out);g=gainAt(lp,0);e=perc(g,t,v,Math.max(.5,dur+.2));osc('sine',f,t,e,g);osc('triangle',f*2,t,e,gainAt(g,.25));break}
  case 'sub':{g=gainAt(out,0);e=sus(g,t,v,.01,dur*.8,.05,.8);osc('sine',f,t,e,g);osc('triangle',f*2,t,e,gainAt(g,.15));break}
  case 'pad':{const lp=filt('lowpass',900,out);g=gainAt(lp,0);e=sus(g,t,v,.6,dur,1.2,.85);osc('sawtooth',f,t,e,g,-8);osc('sawtooth',f,t,e,g,8);break}
  }}
function drum(d,t,v,out){let g,e;
  switch(d){
  case 'kick':{g=gainAt(out,0);e=perc(g,t,v*1.1,.28);const o=osc('sine',120,t,e,g);o.frequency.setValueAtTime(130,t);o.frequency.exponentialRampToValueAtTime(42,t+.14);break}
  case 'snare':{const bp=filt('bandpass',1800,out,.8);g=gainAt(bp,0);e=perc(g,t,v*.8,.16);noiseSrc(t,e,g);const tg=gainAt(out,0);perc(tg,t,v*.3,.08);osc('triangle',190,t,t+.1,tg);break}
  case 'n8s':{const lp=filt('lowpass',3500,out);g=gainAt(lp,0);e=perc(g,t,v*.6,.12);noiseSrc(t,e,g);break}
  case 'brush':{const bp=filt('bandpass',3200,out,.6);g=gainAt(bp,0);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v*.35,t+.03);g.gain.exponentialRampToValueAtTime(.001,t+.25);noiseSrc(t,t+.28,g);break}
  case 'hat':{const hp=filt('highpass',7000,out);g=gainAt(hp,0);e=perc(g,t,v*.35,.045);noiseSrc(t,e,g);break}
  case 'ride':{const hp=filt('highpass',5000,out);g=gainAt(hp,0);e=perc(g,t,v*.16,.35);noiseSrc(t,e,g);osc('square',3700,t,t+.2,gainAt(g,.04));break}
  case 'shaker':{const bp=filt('bandpass',6200,out,1.2);g=gainAt(bp,0);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v*.3,t+.015);g.gain.exponentialRampToValueAtTime(.001,t+.07);noiseSrc(t,t+.09,g);break}
  case 'rim':{g=gainAt(out,0);e=perc(g,t,v*.35,.05);osc('triangle',1750,t,e,g);break}
  }}

/* ---------- 一首曲子的播放實例 ---------- */
function Player(id,period,rv0=1,fade=1.5){
  const S=SONGS[id],night=period===2||period===3;if(S.file)return FilePlayer(id,period,rv0,fade);
  const bpm=S.bpm*(night?.88:period===1?.95:1),beat=60/bpm,spb=S.beats*2,swing=S.swing||.5;
  const mel=S._mel||(S._mel=compose(id,S));
  const out=ctx.createGain();out.gain.value=0;
  const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=night?2300:period===1?6000:16000;out.connect(lp);lp.connect(musicBus);
  const rv=ctx.createGain();rv.gain.value=(S.rev||.2)*(night?1.3:1);lp.connect(rv);rv.connect(verb);
  const vol=(night?.72:1)*(S.vol??1);out.gain.setValueAtTime(0,ctx.currentTime);out.gain.linearRampToValueAtTime(vol*rv0,ctx.currentTime+Math.max(.05,fade));
  const dv=S.dv??1,av=S.av??1,amOut=gainAt(out,av);
  const loops=[];const amb=S.amb||[];
  const loopNoise=(type,f,v,q=1)=>{const g=gainAt(amOut,v),b=filt(type,f,g,q),s=ctx.createBufferSource();s.buffer=NOISE;s.loop=true;s.connect(b);s.start();loops.push(s)};
  if(amb.includes('water')){loopNoise('lowpass',700,.05);loopNoise('bandpass',2400,.012,.7)}
  if(amb.includes('rain')){loopNoise('lowpass',2600,.035);loopNoise('highpass',6000,.006)}
  if(amb.includes('crackle'))loopNoise('highpass',5000,.004);
  if(amb.includes('hum')){loopNoise('lowpass',260,.05);for(const f of [55,110]){const o=ctx.createOscillator();o.frequency.value=f;o.connect(gainAt(amOut,.02));o.start();loops.push(o)}}
  const t0=ctx.currentTime+.08;let step=0,timer=null,alive=true;
  const at=s=>t0+Math.floor(s/2)*beat+(s%2?swing*beat:0);
  const sd=beat/2;
  function play(s,t){
    const bar=Math.floor(s/spb),pos=s%spb,C=chord(S.prog[bar%S.prog.length]),N=chord(S.prog[(bar+1)%S.prog.length]);
    const L=S.lead,A=S.acc,B=S.bass;
    const n=L&&mel[s%mel.length];if(n)voice(L.i,t,n.m,n.d*sd,L.v,out);
    if(A){const tones=[...C.notes,C.notes[0]+12];
      if(A.p==='waltz'&&(pos===2||pos===4))C.notes.forEach(m=>voice(A.i,t,m+12,sd*1.5,A.v,out));
      if(A.p==='pad'&&pos===0)C.notes.forEach(m=>voice(A.i,t,m,spb*sd,A.v,out));
      if(A.p==='strum'&&pos%(spb/2)===0)tones.forEach((m,k)=>voice(A.i,t+k*.025,m,spb/2*sd,A.v,out));
      if(A.p==='arp'){const seq=[0,1,2,3,2,1];voice(A.i,t,tones[seq[pos%seq.length]%tones.length]+12,sd*1.2,A.v,out)}
      if(A.p==='comp'&&A.pat[pos%A.pat.length]==='x')C.notes.forEach(m=>voice(A.i,t,m+12,sd*.9,A.v,out))}
    if(S.pad&&pos===0)C.notes.forEach(m=>voice(S.pad.i,t,m,spb*sd,S.pad.v,out));
    if(B){const r=C.bass,fifth=r+7;
      if(B.p==='root'&&pos===0)voice(B.i,t,r,spb*sd,B.v,out);
      if(B.p==='oom'&&pos===0)voice(B.i,t,r+12,sd*2,B.v,out);
      if(B.p==='roots'&&pos%(spb/2)===0)voice(B.i,t,pos?fifth:r,sd*3,B.v,out);
      if(B.p==='octave')voice(B.i,t,pos%2?r+12:r,sd*.9,B.v,out);
      if(B.p==='walk'&&pos%2===0){const b=pos/2,nm=[r,r+C.iv[1],fifth,N.bass+(N.bass>r+2?-1:1)][b]??r;voice(B.i,t,nm,sd*2,B.v,out)}}
    if(S.drums)for(const [d,pat] of Object.entries(S.drums)){const c=pat[pos%pat.length];if((c==='x'||c==='X')&&dv>0)drum(d,t,(c==='X'?1:.7)*dv,out)}
    if(amb.includes('birds')&&Math.random()<.05){const n=2+Math.floor(Math.random()*3),f0=2600+Math.random()*1600;
      for(let k=0;k<n;k++){const tt=t+k*.11,g=gainAt(amOut,0);perc(g,tt,.035,.09);const o=osc('sine',f0,tt,tt+.1,g);o.frequency.setValueAtTime(f0,tt);o.frequency.exponentialRampToValueAtTime(f0*(k%2?.75:1.35),tt+.08)}}
    if(amb.includes('crackle')){const k=Math.random()<.6?1:Math.random()<.5?2:0;for(let j=0;j<k;j++){const tt=t+Math.random()*sd,g=gainAt(amOut,0);perc(g,tt,.02+Math.random()*.05,.006);noiseSrc(tt,tt+.01,g)}}
    if(amb.includes('rain')&&Math.random()<.04){const g=gainAt(amOut,0),f=1500+Math.random()*900;perc(g,t,.025,.12);const o=osc('sine',f,t,t+.13,g);o.frequency.exponentialRampToValueAtTime(f*.55,t+.1)}
    if(amb.includes('hum')&&Math.random()<.01){const g=gainAt(amOut,0);perc(g,t,.08,.4);const lp2=filt('lowpass',400,g);noiseSrc(t,t+.4,lp2)}
  }
  function tick(){if(!alive)return;while(at(step)<ctx.currentTime+.25){const t=at(step);if(t>ctx.currentTime-.05)play(step,t);step++}}
  timer=setInterval(tick,40);tick();
  return {id,period,setVol(v){out.gain.setTargetAtTime(vol*v,ctx.currentTime,.3)},stop(f=fade){if(!alive)return;alive=false;const n=ctx.currentTime;out.gain.cancelScheduledValues(n);out.gain.setValueAtTime(out.gain.value,n);out.gain.linearRampToValueAtTime(0,n+Math.max(.05,f));
    setTimeout(()=>{clearInterval(timer);loops.forEach(s=>{try{s.stop()}catch(e){}});out.disconnect()},Math.max(.05,f)*1000+200)}};
}
// 上傳的音檔：循環播放，晚上稍微悶一點、小聲一點
function FilePlayer(id,period,rv0,fade){
  const S=SONGS[id],night=period===2||period===3,el=new Audio();el.loop=true;el.preload='auto';
  const src=String(S.file);el.src=/^(data:|blob:|https?:|\/)/.test(src)?src:fileBase+src;
  const out=ctx.createGain(),lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=night?5000:20000;
  let node=null;try{node=ctx.createMediaElementSource(el);node.connect(out)}catch(e){}
  out.connect(lp);lp.connect(musicBus);const vol=(night?.8:1)*(S.vol??1);
  out.gain.setValueAtTime(0,ctx.currentTime);out.gain.linearRampToValueAtTime(vol*rv0,ctx.currentTime+Math.max(.05,fade));
  el.play().catch(()=>{});let alive=true;
  return {id,period,setVol(v){out.gain.setTargetAtTime(vol*v,ctx.currentTime,.3)},stop(f=fade){if(!alive)return;alive=false;const n=ctx.currentTime;out.gain.cancelScheduledValues(n);out.gain.setValueAtTime(out.gain.value,n);out.gain.linearRampToValueAtTime(0,n+Math.max(.05,f));
    setTimeout(()=>{el.pause();el.removeAttribute('src');try{node&&node.disconnect()}catch(e){}out.disconnect()},Math.max(.05,f)*1000+200)}};
}
let instVol=1;
function sync(){if(!ctx||!started)return;const id=songOf(curRid),v=forced?1:roomVol(curRid),f=roomFade(curRid);
  if(inst&&inst.id===id&&inst.period===curPeriod){if(instVol!==v){instVol=v;inst.setVol(v)}return}
  if(inst)inst.stop(f);instVol=v;inst=Player(id,curPeriod,v,f);ui()}

/* ---------- 音效 ---------- */
function sfx(name){if(!ctx||!started||cfg.m)return;const c=(MCFG.sfx&&MCFG.sfx[name])||{};if(c.off)return;const t=ctx.currentTime+.01,out=gainAt(sfxBus,typeof c.v==='number'?Math.max(0,Math.min(2,c.v)):1);setTimeout(()=>out.disconnect(),3000);
  switch(name){
  case 'step':{const lp=filt('lowpass',500+Math.random()*350,out);const g=gainAt(lp,0);perc(g,t,.22,.07);noiseSrc(t,t+.09,g);const tg=gainAt(out,0);perc(tg,t,.08,.05);osc('sine',90+Math.random()*30,t,t+.06,tg);break}
  case 'stamp':{const g=gainAt(out,0);perc(g,t,.55,.22);const o=osc('sine',150,t,t+.25,g);o.frequency.exponentialRampToValueAtTime(48,t+.15);
    const lp=filt('lowpass',1600,out);const ng=gainAt(lp,0);perc(ng,t,.3,.06);noiseSrc(t,t+.08,ng);
    for(const [k,m] of [[0,84],[1,91]]){const bg=gainAt(out,0);perc(bg,t+.16+k*.09,.12,.6);osc('sine',hz(m),t+.16+k*.09,t+.8+k*.09,bg)}break}
  case 'warp':{const g=gainAt(out,0);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.18,t+.15);g.gain.linearRampToValueAtTime(0,t+.75);
    const o=osc('sine',260,t,t+.8,g);o.frequency.exponentialRampToValueAtTime(1600,t+.7);const lfo=ctx.createOscillator();lfo.frequency.value=14;const lg=ctx.createGain();lg.gain.value=40;lfo.connect(lg);lg.connect(o.detune);lfo.start(t);lfo.stop(t+.8);
    [76,79,83,88,91].forEach((m,k)=>{const bg=gainAt(out,0),tt=t+.3+k*.06;perc(bg,tt,.07,.4);osc('triangle',hz(m),tt,tt+.45,bg)});break}
  case 'chest':{[72,76,79,84,88].forEach((m,k)=>{const tt=t+k*.09;voice('box',tt,m,.3,.3,out)});[96,100,103].forEach((m,k)=>{const bg=gainAt(out,0),tt=t+.5+k*.05;perc(bg,tt,.06,.5);osc('sine',hz(m),tt,tt+.55,bg)});break}
  case 'ding':{for(const [m,d] of [[84,0],[79,.32]]){const g=gainAt(out,0);perc(g,t+d,.22,1.4);osc('sine',hz(m),t+d,t+d+1.5,g);osc('sine',hz(m)*2.76,t+d,t+d+.4,gainAt(g,.15))}break}
  case 'ach':{[72,76,79,84].forEach((m,k)=>voice('marimba',t+k*.08,m,.2,.32,out));voice('marimba',t+.36,88,.4,.36,out);break}
  case 'talk':{const g=gainAt(out,0);perc(g,t,.05,.06);osc('square',hz(76+Math.floor(Math.random()*5)),t,t+.07,g);break}
  }}

/* ---------- 介面 ---------- */
let btn=null,slider=null;
function ui(){if(!btn)return;const on=!cfg.m&&cfg.v>0;btn.textContent=on?'🔊':'🔇';btn.setAttribute('aria-pressed',on?'false':'true');
  const nm=SONGS[songOf(curRid)].name;const tip=(on?'聲音：開（M 靜音）':'聲音：關（M 開啟）')+(started&&on?'・♪ '+nm:started?'':'・點一下畫面開始播放');btn.title=tip;btn.setAttribute('aria-label',tip);
  if(slider)slider.value=String(Math.round(cfg.v*100))}
function unlock(){if(!AC)return;try{if(!ctx)setup();if(ctx.state==='suspended')ctx.resume();if(!started){started=true;sync()}}catch(e){}ui()}
function init(o={}){btn=o.button||null;slider=o.slider||null;
  btn?.addEventListener('click',()=>{unlock();toggleMute()});
  slider?.addEventListener('input',()=>{cfg.v=Math.max(0,Math.min(1,(+slider.value||0)/100));unlock();// 先讀滑桿值：unlock() 會用舊設定重畫滑桿
    if(cfg.v>0)cfg.m=0;saveCfg();applyVol();ui()});
  if(typeof document!=='undefined'){for(const k of ['pointerdown','keydown','touchend'])document.addEventListener?.(k,unlock,{capture:true,passive:true});
    document.addEventListener?.('visibilitychange',()=>{wake()})}
  if(!AC&&btn)btn.hidden=true;ui()}
// 分頁切到背景，或主網站切到別頁（away）時暫停；兩個都回來才繼續
let gone=false;
function wake(){if(!ctx)return;if(document.hidden||gone)ctx.suspend();else if(started)ctx.resume()}
function away(on){gone=!!on;wake()}
function toggleMute(){cfg.m=cfg.m?0:1;if(!cfg.m&&cfg.v===0)cfg.v=.4;saveCfg();applyVol();ui()}
function room(rid,period){curRid=rid;if(typeof period==='number')curPeriod=period;sync()}
// 編輯器試聽：preview(曲子 id) 直接播那首；preview(null) 回到房間設定
function preview(id,period){unlock();if(typeof period==='number')curPeriod=period;forced=id||null;if(inst){inst.stop(.4);inst=null}sync()}
function stop(){forced=null;if(inst){inst.stop(.4);inst=null}}
return {away,tap:()=>master&&{ctx,master},init,room,sfx,toggleMute,configure,preview,stop,unlock,songOf,
  songName:rid=>SONGS[songOf(rid)].name,get supported(){return !!AC},get muted(){return !!cfg.m},get playing(){return inst&&inst.id},SONGS,ROOM_SONG,SCALE,
  INSTR:['box','boxlo','celesta','piano','keys','organ','flute','pluck','uke','sq','pulse','tri8','vibe','marimba','bleep','bass','upright','sub','pad'],
  AMB:['birds','water','rain','crackle','hum'],SFX:['step','stamp','chest','warp','ding','ach','talk'],get builtin(){return JSON.parse(ORIG)}};
})();
if(typeof module!=='undefined')module.exports=MuseumAudio;
