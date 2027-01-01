import {S,get,put,all,del,lessons,norm} from './store.js';
export const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export const spoken=s=>s.replace(/\s*\/\s*/g,'، ').replace(/[«»]/g,'').replace(/الـ/g,'').replace(/\s*\.\.\.\s*/g,' ').trim();

// English lines, cut into sentences so that each one can be recorded and found again
export const sayEn=t=>t.replace(/\(.*?\)/g,'').replace(/\s*\/\s*/g,', ').replace(/\s+/g,' ').replace(/ ([.,?!])/g,'$1').trim()||t.replace(/[()]/g,'');
export function sentences(t){const o=[];for(const p of t.split(/(?<=[.?!])\s+/)){if(o.length&&/\b(Dr|Mr|Ms|Mrs)\.$/.test(o[o.length-1]))o[o.length-1]+=' '+p;else if(p)o.push(p)}return o}
export const COMMON=['First, words you know. Say each one before I do.','Now the new words. Repeat after the voice.','Now say these in Arabic.','Again, slowly, with the meaning.','Once more. Say each line after the voice.','A sound to practice.','The connection is weak. Let us review while we wait.','The free limit is reached for the moment. Let us review while we wait.'];

// ---------- WAV helpers
export function wav(pcm,sr){const h=new DataView(new ArrayBuffer(44)),n=pcm.length*2;const w=(o,s)=>[...s].forEach((c,i)=>h.setUint8(o+i,c.charCodeAt(0)));
  w(0,'RIFF');h.setUint32(4,36+n,true);w(8,'WAVEfmt ');h.setUint32(16,16,true);h.setUint16(20,1,true);h.setUint16(22,1,true);h.setUint32(24,sr,true);h.setUint32(28,sr*2,true);h.setUint16(32,2,true);h.setUint16(34,16,true);w(36,'data');h.setUint32(40,n,true);return new Blob([h,pcm],{type:'audio/wav'})}
export function b64bytes(b){const s=atob(b),a=new Uint8Array(s.length);for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i);return a}
export function readPcm(bytes,mime=''){let sr=+(/rate=(\d+)/.exec(mime)||[])[1]||24000,a=0,n=bytes.length;const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  if(bytes.length>44&&d.getUint32(0)===0x52494646){let p=12;while(p+8<=bytes.length){const id=d.getUint32(p),len=d.getUint32(p+4,true);if(id===0x666d7420)sr=d.getUint32(p+12,true);if(id===0x64617461){a=p+8;n=Math.min(len,bytes.length-a);break}p+=8+len+(len&1)}}
  return{sr,pcm:new Int16Array(bytes.slice(a,a+(n&~1)).buffer)}}

// ---------- split one long recording into its phrases
export function split(pcm,sr,texts){
  const H=Math.round(sr/100),F=Math.floor(pcm.length/H),e=new Float32Array(F);
  for(let i=0;i<F;i++){let s=0;for(let k=i*H;k<(i+1)*H;k+=2)s+=pcm[k]*pcm[k];e[i]=Math.sqrt(s*2/H)}
  const p95=[...e].sort((a,b)=>a-b)[Math.floor(F*.95)]||1,th=p95*.05,runs=[];
  for(let i=0;i<F;i++)if(e[i]>th){const r=runs[runs.length-1];if(r&&i-r[1]<=12)r[1]=i;else runs.push([i,i])}
  const R=runs.filter(r=>r[1]-r[0]>=3),N=texts.length,K=R.length;if(K<N)return null;
  const w=texts.map(t=>spoken(t).replace(/\s/g,'').length+4),W=w.reduce((a,b)=>a+b,0);
  const cum=[0];R.forEach((r,i)=>cum.push(cum[i]+r[1]-r[0]+1));const per=cum[K]/W;
  const gap=i=>Math.min(150,R[i][0]-R[i-1][1])/100;
  // phrase n covers speech runs j..i-1
  let prev=new Float64Array(K+1).fill(1e9);prev[0]=0;const back=[];
  for(let n=1;n<=N;n++){const cur=new Float64Array(K+1).fill(1e9),b=new Int32Array(K+1);
    for(let i=n;i<=K-(N-n);i++)for(let j=n-1;j<i;j++){if(prev[j]>=1e9)continue;const l=Math.log((cum[i]-cum[j])/(per*w[n-1]));const c=prev[j]+l*l*2-(j?gap(j)*1.6:0);if(c<cur[i]){cur[i]=c;b[i]=j}}
    back.push(b);prev=cur}
  const segs=[];let i=K,worst=0,minGap=9;
  for(let n=N;n>0;n--){const j=back[n-1][i];const l=Math.abs(Math.log((cum[i]-cum[j])/(per*w[n-1])));worst=Math.max(worst,l);if(j)minGap=Math.min(minGap,gap(j));
    segs.unshift({t:texts[n-1],s:Math.max(0,(R[j][0]-8)*H),e:Math.min(pcm.length,(R[i-1][1]+14)*H)});i=j}
  return{segs,ok:worst<1.15&&(N<2||minGap>=.22),worst,minGap}}

// ---------- index of recorded phrases
const idx=new Map(),cache=new Map();
export async function indexAudio(){idx.clear();cache.clear();for(const r of await all('audioMeta'))addIndex(r)}
export function addIndex(r){if(r.ok)r.segs.forEach((s,i)=>idx.set(spoken(s.t),{key:r.key,s:s.s,e:s.e}))}
export const recorded=t=>idx.has(spoken(t));
export const goodFirst=a=>{const g=a.filter(x=>recorded(x.ar));return g.length?g:a};
export const trackReady=(l,k)=>{const t=tracks(l).find(t=>t.key.endsWith(':'+k));return t.lines.filter(x=>recorded(x.t)).length>=t.lines.length*.9};
async function clip(t){const h=idx.get(spoken(t));if(!h)return null;let r=cache.get(h.key);if(!r){r=await get('audio',h.key);if(!r)return null;cache.set(h.key,r);if(cache.size>4)cache.delete(cache.keys().next().value)}return wav(new Int16Array(r.pcm,h.s*2,h.e-h.s),r.sr)}

// ---------- play
let el,url,curDone;
export const element=()=>el||(el=new Audio());
export function unlock(){const a=element();a.src=URL.createObjectURL(wav(new Int16Array(800),8000));return a.play().catch(()=>{})}
export function playBlob(b,rate=1){return new Promise(ok=>{const a=element();quiet();url&&URL.revokeObjectURL(url);url=URL.createObjectURL(b);const fin=()=>{if(curDone===fin){curDone=null;a.onended=a.onerror=null;ok()}};curDone=fin;a.onended=a.onerror=fin;a.src=url;a.preservesPitch=true;a.playbackRate=rate;a.play().catch(fin)})}
export function voices(){try{return speechSynthesis.getVoices()}catch{return[]}}
export const arVoice=()=>{const v=voices().filter(v=>/^ar/i.test(v.lang));return v.find(v=>/SA|001/.test(v.lang))||v[0]};
export function phoneSay(t,lang,rate=1){return new Promise(ok=>{if(!('speechSynthesis'in window))return ok(false);const u=new SpeechSynthesisUtterance(spoken(t));u.lang=lang==='ar'?'ar-SA':'en-US';const v=lang==='ar'?arVoice():voices().find(v=>/^en[-_]US/i.test(v.lang));if(v)u.voice=v;u.rate=rate;
  let started=false;const fin=r=>{if(curDone===stop){curDone=null}clearTimeout(tm);ok(r)};const stop=()=>fin(false);curDone=stop;u.onstart=()=>started=true;u.onend=()=>fin(true);u.onerror=()=>fin(started);const tm=setTimeout(()=>{speechSynthesis.cancel();fin(started)},3500+t.length*190/rate);speechSynthesis.speak(u)})}
let stops=0;
export function stopSound(){stops++;quiet()}
function quiet(){const f=curDone;try{el&&el.pause()}catch{}try{speechSynthesis.cancel()}catch{}if(f)f()}
export async function say(t,lang,rate=1){if(lang==='en'){const p=sentences(sayEn(t));if(p.every(recorded)){const me=stops;for(const x of p){const b=await clip(x);if(me!==stops)return;if(b)await playBlob(b,rate);if(me!==stops)return;await sleep(120)}return}}
  if(lang==='ar'){const b=await clip(t);if(b)return playBlob(b,rate)}return phoneSay(t,lang,lang==='ar'?rate*.85:rate)}

// A list of cues with pauses. Works without internet.
export class Player{
  constructor(cues,{onCue,onEnd}){this.c=cues;this.i=0;this.onCue=onCue;this.onEnd=onEnd;this.rate=1;this.run=0;this.paused=true}
  async play(){this.paused=false;const r=++this.run;
    while(this.i<this.c.length&&r===this.run){const c=this.c[this.i];this.onCue(c,this.i,this.c.length);
      await say(c.text,c.lang,(c.slow?.78:1)*(c.lang==='ar'?this.rate:1));if(r!==this.run)return;await sleep(c.gap||350);if(r!==this.run)return;this.i++}
    if(r===this.run){this.paused=true;this.onEnd()}}
  pause(){this.paused=true;this.run++;stopSound()}
  repeat(){let k=Math.min(this.i,this.c.length-1);while(k>0&&this.c[k].lang!=='ar')k--;this.pause();this.i=k;return this.play()}
  slower(){this.rate=this.rate>.85?.78:1;this.repeat();return this.rate<1}
}
const think=t=>Math.min(9000,2600+spoken(t).length*75);
const A=(o,x={})=>({lang:'ar',text:o.ar,show:{ar:o.ar,tr:o.tr,en:o.en},...x}),E=(t,x={})=>({lang:'en',text:sayEn(t),show:{en:t},...x});
export function wordCues(l,extra=[]){const c=[];
  const rev=[...l.review_words,...extra.filter(d=>!l.review_words.some(r=>r.id===d.id))].slice(0,10);
  if(rev.length){c.push(E(COMMON[0],{gap:900}));for(const w of rev){c.push(E(w.en,{gap:think(w.ar)}),A(w,{gap:900}));const x=w.example||w.ex;if(x)c.push(A(x,{gap:think(x.ar)}))}}
  if(l.new_words.length){c.push(E(COMMON[1],{gap:900}));for(const w of l.new_words)c.push(A(w,{gap:700}),E(w.en,{gap:500}),A(w,{slow:true,gap:2600}),A(w.example,{gap:600}),E(w.example.en,{gap:500}),A(w.example,{slow:true,gap:think(w.example.ar)}))}
  c.push(E(COMMON[2],{gap:800}));for(const r of l.recall)c.push(E(r.en,{gap:think(r.ar)+800}),A(r,{gap:1200}),A(r,{gap:think(r.ar)}));return c}
export function dialogueCues(l){const d=l.dialogue,c=[E(d.setting,{gap:900})];d.lines.forEach(x=>c.push(A(x,{who:x.speaker,gap:450})));
  c.push(E(COMMON[3],{gap:800}));d.lines.forEach(x=>c.push(A(x,{who:x.speaker,slow:true,gap:500}),E(x.en,{gap:900})));
  c.push(E(COMMON[4],{gap:800}));d.lines.forEach(x=>c.push(A(x,{who:x.speaker,gap:think(x.ar)})));
  c.push(E(d.culture,{gap:800}));if(l.pronunciation){c.push(E(COMMON[5],{gap:400}));l.pronunciation.items.forEach(t=>c.push({lang:'ar',text:t,slow:true,show:{ar:t},gap:2400}))}return c}
export function reviewCues(items){return items.flatMap(w=>[E(w.en,{gap:think(w.ar),item:w.id}),A(w,{gap:900,item:w.id}),...(w.ex?[A(w.ex,{gap:think(w.ex.ar),item:w.id})]:[])])}

// ---------- making the recordings with Gemini
const STYLE_EN='Warm, natural American English teacher. Calm and clear. Read each line on its own.';
const uniq=a=>[...new Map(a.map(t=>[spoken(t),t])).values()];
export function tracks(l){return[{key:l.id+':w',name:'Words',lines:uniq([...l.new_words.flatMap(w=>[w.ar,w.example.ar]),...l.review_words.flatMap(w=>[w.ar,w.example.ar]),...l.recall.map(r=>r.ar)]).map(t=>({t}))},
  {key:l.id+':d',name:'Conversation',lines:[...l.dialogue.lines.map(x=>({t:x.ar,who:x.speaker})),...uniq((l.pronunciation||{items:[]}).items).map(t=>({t,who:l.dialogue.lines[0].speaker}))],voices:l.dialogue.voices},
  {key:l.id+':e',name:'English',style:STYLE_EN,lines:uniq([...wordCues(l),...dialogueCues(l)].filter(c=>c.lang==='en'&&!COMMON.includes(c.text)).flatMap(c=>sentences(c.text))).map(t=>({t}))}]}
export const commonTrack=()=>({key:'u00-l00:e',name:'Spoken instructions',style:STYLE_EN,lines:COMMON.flatMap(sentences).map(t=>({t}))});
export const ptDay=(d=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles'}).format(d);
const ROOT='https://generativelanguage.googleapis.com/v1beta/';
export class ApiError extends Error{constructor(status,msg,retry){super(msg);this.status=status;this.retry=retry}}
export async function api(key,path,body){let r;try{r=await fetch(ROOT+path,{method:body?'POST':'GET',headers:{'x-goog-api-key':key,...(body?{'Content-Type':'application/json'}:{})},body:body&&JSON.stringify(body)})}catch{throw new ApiError(0,'No internet connection, or Google could not be reached.')}
  const j=await r.json().catch(()=>({}));if(!r.ok){const e=j.error||(Array.isArray(j)&&j[0]&&j[0].error)||{};const d=JSON.stringify(e);throw new ApiError(r.status,e.message||('Google returned error '+r.status),{daily:/PerDay/i.test(d),wait:+(/"retryDelay":"(\d+)/.exec(d)||[])[1]||0})}return j}
export function findAudio(o){let hit=null;const walk=x=>{if(!x||typeof x!=='object')return;if(Array.isArray(x))return x.forEach(walk);if(typeof x.data==='string'&&x.data.length>400&&(/audio/i.test(x.type||'')||/audio/i.test(x.mimeType||x.mime_type||'')))hit=x;Object.values(x).forEach(walk)};walk(o);return hit}
const STYLE='Clear, warm Modern Standard Arabic teacher. Unhurried. Pronounce every written vowel ending.';
export function ttsBody(model,tr,voice){
  const two=!!tr.voices,sp=two?[...new Set(tr.lines.map(x=>x.who))]:[];
  const content=two?tr.lines.map(x=>({type:'text',text:spoken(x.t)+' <long pause>',annotations:[{type:'speech_metadata',speaker:x.who,style:STYLE}]})):[{type:'text',text:tr.lines.map(x=>spoken(x.t)).join(' <long pause>\n'),annotations:[{type:'speech_metadata',style:tr.style||STYLE}]}];
  const pick={m:['Charon','Puck'],f:['Kore','Aoede']},used={m:0,f:0};
  return{model,input:[{type:'user_input',content}],response_format:{type:'audio'},generation_config:{speech_config:two&&sp.length>1?{speakers:sp.map(s=>{const g=tr.voices[s]||'m';return{speaker:s,voice:pick[g][used[g]++%2]}})}:[{voice}]}}}
export async function makeTrack(key,model,tr){
  const j=await api(key,'interactions',ttsBody(model,tr,S.set.voice)),a=findAudio(j);if(!a)throw new ApiError(502,'Google answered without any audio.');
  const {sr,pcm}=readPcm(b64bytes(a.data),a.mimeType||a.mime_type||''),r=split(pcm,sr,tr.lines.map(x=>x.t));
  const rec={key:tr.key,sr,pcm:pcm.buffer},meta={key:tr.key,sr,ok:!!(r&&r.ok),segs:r?r.segs:[],sec:Math.round(pcm.length/sr),made:Date.now(),model};
  await put('audio',rec);await put('audioMeta',meta);cache.delete(tr.key);if(meta.ok)addIndex(meta);return meta}
export async function cleanOld(){if(!S.set.deleteOld)return;const done=lessons().filter(l=>(S.prog[l.id]||{}).done);for(const l of done.slice(0,-30))for(const t of['w','d','e']){await del('audio',l.id+':'+t);await del('audioMeta',l.id+':'+t)}}

// Queue that respects the free limits: 3 per minute, 10,000 tokens per minute, 10 per day for each model.
export const Q={hold:()=>false,on:false,msg:'',job:'',left:0,err:'',notify(){}};
export async function usage(){const u=await get('kv','ttsUse')||{};return u.day===ptDay()?u:{day:ptDay()}}
export async function prepare(key,jobs){if(Q.on)return;Q.on=true;Q.err='';Q.left=jobs.length;const next={},hits={};
  const models=[S.set.ttsModel,...(S.set.ttsSecond?[S.set.ttsModel2]:[])];const tries={};
  while(jobs.length&&Q.on){if(Q.hold()){await sleep(1500);continue}const u=await usage(),now=Date.now(),free=models.filter(m=>(u[m]||0)<S.set.ttsDaily);
    if(!free.length){Q.err=`Today's free recordings are used up. ${jobs.length} left. The limit resets at midnight Pacific time.`;break}
    const m=free.sort((a,b)=>(next[a]||0)-(next[b]||0))[0],wait=(next[m]||0)-now;
    if(wait>0){Q.msg=`Waiting ${Math.ceil(wait/1000)} seconds to stay inside the free limit.`;Q.notify();await sleep(Math.min(wait,1000));continue}
    const tr=jobs[0];Q.job=tr.key;Q.msg=tr.key.startsWith('u00')?'Recording the spoken instructions.':`Recording lesson ${+tr.key.slice(5,7)}, ${tr.name==='English'?'English':tr.name.toLowerCase()}.`;Q.notify();next[m]=Date.now()+35000;u[m]=(u[m]||0)+1;await put('kv',u,'ttsUse');
    try{const r=await makeTrack(key,m,tr);hits[m]=0;tries[tr.key]=(tries[tr.key]||0)+1;if(r.ok||tries[tr.key]>1){jobs.shift();Q.left=jobs.length}}
    catch(e){if(e.status===429){hits[m]=(hits[m]||0)+1;const x=await usage();if(e.retry.daily||hits[m]>=3)x[m]=S.set.ttsDaily;else{x[m]=Math.max(0,x[m]-1);next[m]=Date.now()+Math.max(60,e.retry.wait+2)*1000}await put('kv',x,'ttsUse')}
      else if((e.status===404||e.status===403)&&models.length>1){models.splice(models.indexOf(m),1)}
      else if(e.status>=500&&(tries[tr.key]=(tries[tr.key]||0)+1)<3){next[m]=Date.now()+20000}
      else{Q.err=e.message;break}}
    Q.notify()}
  Q.on=false;Q.msg='';Q.job='';Q.notify()}
