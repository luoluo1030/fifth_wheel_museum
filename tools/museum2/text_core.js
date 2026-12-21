/* 遊戲文字：從遊戲原始碼找出所有中文字串，並套用編輯器改過的文字。
   編輯器（瀏覽器）和重建（Node）共用。
   文字以「原始碼裡的原文」當鍵：texts = {原文: 新文字}。同一句原文出現在多處時會一起改。
   樣板字串（`...${x}...`）的程式部分顯示成 ⟨1⟩⟨2⟩，改文字時要保留。 */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.MuseumText=factory()})(typeof self!=='undefined'?self:this,function(){
  'use strict';
  const CJK=/[\u3000-\u303f\u3400-\u9fff\uff00-\uffef\u2e80-\u2fff]/;
  const REGEX_PREV=new Set(['(',',','=',':','[','!','&','|','?','{','}',';','+','-','*','%','<','>','~','^','']);
  const REGEX_WORDS=new Set(['return','typeof','case','do','else','in','of','new','delete','void','throw','yield','await']);
  const TOKEN=k=>'⟨'+k+'⟩',MARKUP=/<\/?[a-zA-Z][^>]*>/;
  // 字串裡的跳脫：只把 \n 和引號顯示成一般文字，其他（\u…）照原樣
  const decode=(raw,q)=>raw.replace(/\\n/g,'\n').replace(q==="'"?/\\'/g:q==='"'?/\\"/g:/\\`/g,q);
  const encode=(text,q)=>text.split(q).join('\\'+q).replace(/\r?\n/g,'\\n');

  /* 掃描一段 JavaScript。found(lit) 收集字串；replace(lit) 回傳新的原始碼片段或 null。 */
  function scanJS(src,{found,replace,offset=0}={}){
    let i=0;const n=src.length;
    function code(out,stopAtBrace){
      let depth=0,prev='',word='';
      while(i<n){
        const c=src[i],d=src[i+1];
        if(stopAtBrace&&c==='}'&&depth===0)return;
        if(c==='/'&&d==='/'){const e=src.indexOf('\n',i);const k=e<0?n:e;out.push(src.slice(i,k));i=k;continue}
        if(c==='/'&&d==='*'){const e=src.indexOf('*/',i+2);const k=e<0?n:e+2;out.push(src.slice(i,k));i=k;continue}
        if(c==="'"||c==='"'){string(out,c);prev='"';word='';continue}
        if(c==='`'){template(out);prev='`';word='';continue}
        if(c==='/'&&(REGEX_PREV.has(prev)||REGEX_WORDS.has(word))&&!(prev===''&&word)){regex(out);prev='/';word='';continue}
        if(/[A-Za-z0-9_$]/.test(c)){let k=i;while(k<n&&/[A-Za-z0-9_$]/.test(src[k]))k++;const w=src.slice(i,k);out.push(w);i=k;word=w;prev='w';continue}
        if(c==='{')depth++;else if(c==='}')depth--;
        if(!/\s/.test(c)){prev=c;word=''}
        out.push(c);i++;
      }
    }
    function string(out,q){
      const s=i+1;let k=s;while(k<n&&src[k]!==q&&src[k]!=='\n'){if(src[k]==='\\')k++;k++}
      const raw=src.slice(s,k);i=k+1;
      const lit={kind:'str',q,raw,text:decode(raw,q),start:offset+s,end:offset+k};
      if(!CJK.test(raw)){out.push(q+raw+q);return}
      if(MARKUP.test(lit.text)){const t=markup(lit.text);out.push(q+(t===lit.text?raw:encode(t,q))+q);return}
      if(found)found(lit);
      const r=replace?replace(lit):null;
      out.push(q+(r==null?raw:encode(r,q))+q);
    }
    function template(out){
      const s=i+1;i++;const chunks=[],exprSrc=[],exprOut=[];let cs=i;
      while(i<n&&src[i]!=='`'){
        if(src[i]==='\\'){i+=2;continue}
        if(src[i]==='$'&&src[i+1]==='{'){chunks.push(src.slice(cs,i));i+=2;const es=i,sub=[];code(sub,true);exprSrc.push(src.slice(es,i));exprOut.push(sub.join(''));i++;cs=i;continue}
        i++;
      }
      chunks.push(src.slice(cs,i));const e=i;i++;
      const raw=src.slice(s,e),stat=chunks.join('');
      const text=chunks.map((c,k)=>decode(c,'`')+(k<exprSrc.length?TOKEN(k+1):'')).join('');
      const lit={kind:'tpl',q:'`',raw,text,exprs:exprSrc,start:offset+s,end:offset+e};
      const has=CJK.test(stat);let r=null;
      if(has&&MARKUP.test(text)){const t=markup(text);r=t===text?null:t}
      else if(has){if(found)found(lit);r=replace?replace(lit):null}
      if(r!=null){let t=encodeTpl(r);t=t.replace(/⟨(\d+)⟩/g,(m,k)=>exprOut[k-1]!=null?'${'+exprOut[k-1]+'}':m);out.push('`'+t+'`')}
      else out.push('`'+chunks.map((c,k)=>c+(k<exprOut.length?'${'+exprOut[k]+'}':'')).join('')+'`');
    }
    // 含 HTML 標籤的字串：拆成裡面的文字一段一段改
    function markup(text){const r=scanHTML('>'+text+'<',{found:found&&(l=>{l.tokens=l.text.match(/⟨\d+⟩/g)||[];found(l)}),replace:replace&&(l=>{l.tokens=l.text.match(/⟨\d+⟩/g)||[];return replace(l)}),offset});return r.slice(1,-1)}
    function regex(out){
      const s=i;i++;let cls=false;
      while(i<n&&src[i]!=='\n'){const c=src[i];if(c==='\\'){i+=2;continue}if(c==='[')cls=true;else if(c===']')cls=false;else if(c==='/'&&!cls)break;i++}
      i++;while(i<n&&/[a-z]/.test(src[i]))i++;out.push(src.slice(s,i));
    }
    const out=[];while(i<n){code(out,false);if(i<n){out.push(src[i]);i++}}
    return out.join('');
  }
  const encodeTpl=t=>t.replace(/`/g,'\\`').replace(/\$\{/g,'\\${').replace(/\r?\n/g,'\\n');

  /* HTML 部分（<script>、<style> 以外）：標籤之間的文字與 title/aria-label/placeholder/alt 屬性 */
  function scanHTML(src,{found,replace,offset=0}={}){
    return src.replace(/>([^<>]*)</g,(m,t,at)=>{const body=t.trim();if(!CJK.test(body))return m;const s=t.indexOf(body);
        const lit={kind:'html',raw:body,text:body,start:offset+at+1+s,end:offset+at+1+s+body.length};found&&found(lit);const r=replace?replace(lit):null;return r==null?m:'>'+t.slice(0,s)+r.replace(/</g,'&lt;')+t.slice(s+body.length)+'<'})
      .replace(/\b(title|aria-label|placeholder|alt)="([^"]*)"/g,(m,a,v,at)=>{if(!CJK.test(v))return m;const lit={kind:'attr',raw:v,text:v,start:offset+at,end:offset+at+m.length};found&&found(lit);const r=replace?replace(lit):null;return r==null?m:a+'="'+r.replace(/"/g,'&quot;')+'"'});
  }
  // 整份檔案：.html 拆成 HTML／<script>／<style>；.js 直接當程式
  function scanFile(name,src,opt){
    if(!/\.html$/.test(name))return scanJS(src,opt);
    let out='',last=0;const re=/(<script[^>]*>)([\s\S]*?)(<\/script>)|<style[^>]*>[\s\S]*?<\/style>/g;let m;
    while((m=re.exec(src))){out+=scanHTML(src.slice(last,m.index),{...opt,offset:last});
      if(m[1])out+=m[1]+scanJS(m[2],{...opt,offset:m.index+m[1].length})+m[3];else out+=m[0];last=re.lastIndex}
    return out+scanHTML(src.slice(last),{...opt,offset:last});
  }
  function extract(name,src){const lits=[];scanFile(name,src,{found:l=>lits.push(l)});return lits}
  // texts：{原文: 新文字}；原文與新文字相同或沒有的照原樣
  function apply(name,src,texts){if(!texts||!Object.keys(texts).length)return src;return scanFile(name,src,{replace:l=>{const v=texts[l.raw];return v==null||v===l.text?null:v}})}
  // 樣板字串要保留每個 ⟨n⟩
  function check(lit,text){const out=[];
    if(lit.kind==='tpl'){const want=lit.exprs?lit.exprs.map((_,k)=>TOKEN(k+1)):lit.tokens||[];for(const t of want)if(!text.includes(t))out.push('少了 '+t+'（程式會填入的內容）');const extra=(text.match(/⟨\d+⟩/g)||[]).filter(t=>!want.includes(t));if(extra.length)out.push('多了 '+extra.join(''))}
    if(lit.kind!=='tpl'&&lit.tokens?.length){for(const t of lit.tokens)if(!text.includes(t))out.push('少了 '+t+'（程式會填入的內容）')}
    if((lit.kind==='html'||lit.kind==='attr')&&/[<>]/.test(text))out.push('不能有 < 或 >');
    if(!text.trim())out.push('不能是空白');
    return out}
  // 房間名稱、展品名稱（rooms.json）：一律從原始名稱套用，改回原文就會還原
  function roomTexts(r,base,texts){const t=s=>texts&&texts[s]!=null&&texts[s].trim()?texts[s]:s;r.name=t(base.name);
    for(const h of r.hot||[]){const o=(base.hot||[]).find(x=>x.id===h.id);if(o&&o.lab)h.lab=t(o.lab)}return r}
  return {CJK,extract,apply,check,roomTexts,scanJS,scanHTML,TOKEN};
});
