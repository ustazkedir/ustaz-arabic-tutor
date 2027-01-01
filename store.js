// Everything here stays on this device. The API key is saved only if the learner agrees, and never goes into a backup.
let dbp;
const open=()=>dbp||(dbp=new Promise((ok,no)=>{const r=indexedDB.open('arabic-tutor',1);
  r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('units',{keyPath:'unit'});d.createObjectStore('items',{keyPath:'id'});d.createObjectStore('audio',{keyPath:'key'});d.createObjectStore('audioMeta',{keyPath:'key'});d.createObjectStore('sessions',{keyPath:'id'});d.createObjectStore('kv')};
  r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)}));
async function tx(s,mode,f){const d=await open();return new Promise((ok,no)=>{const t=d.transaction(s,mode);const q=f(t.objectStore(s));t.oncomplete=()=>ok(q&&q.result);t.onerror=t.onabort=()=>no(t.error)})}
export const get=(s,k)=>tx(s,'readonly',o=>o.get(k));
export const all=s=>tx(s,'readonly',o=>o.getAll());
export const keys=s=>tx(s,'readonly',o=>o.getAllKeys());
export const put=(s,v,k)=>tx(s,'readwrite',o=>k===undefined?o.put(v):o.put(v,k));
export const del=(s,k)=>tx(s,'readwrite',o=>o.delete(k));
export const DEFAULTS={name:'',gender:'m',keepOn:true,showTr:true,showEn:true,showPhrase:true,english:60,pace:'normal',wait:3000,waitNew:true,noisy:true,halfDuplex:true,mic:'',voice:'Kore',liveModel:'gemini-4-live',liveBackup:'gemini-3.8-live',ttsModel:'gemini-3.8-flash-tts',ttsModel2:'gemini-3.8-flash-lite-tts',ttsSecond:true,ttsDaily:10,ahead:2,mobile:true,keyInFolder:false,deleteOld:true};
export const S={set:{...DEFAULTS},prog:{},units:[]};
export async function load(){const st=await get('kv','settings')||{};if(!st.waitNew)delete st.wait;S.set={...DEFAULTS,...st};S.prog=await get('kv','progress')||{};S.units=(await all('units')).sort((a,b)=>a.unit-b.unit)}
export const saveSet=()=>put('kv',S.set,'settings');
export const saveProg=()=>put('kv',S.prog,'progress');
export const lessons=()=>S.units.flatMap(u=>u.lessons);
export const unitOf=l=>S.units.find(u=>u.unit===l.unit);
export const nextLesson=()=>lessons().find(l=>!(S.prog[l.id]||{}).done&&!(S.prog['unit'+l.unit]||{}).passed)||lessons().find(l=>!(S.prog[l.id]||{}).done);

// Spaced review. Box number decides how long until a word returns.
const DAY=864e5,GAP=[.4,2,7,21,60,120];
export async function introduce(words,now=Date.now()){for(const w of words){if(w.kind==='term')continue;const o=await get('items',w.id);if(!o)await put('items',{id:w.id,ar:w.ar,tr:w.tr,en:w.en,ex:w.example,box:0,due:now+GAP[0]*DAY,seen:1,miss:0})}}
export async function grade(id,result,now=Date.now()){const o=await get('items',id);if(!o)return;o.seen++;
  if(result==='correct'){if(!o.last||now-o.last>4*36e5||o.lastR!=='correct')o.box=Math.min(5,o.box+1)}else if(result==='missed'){o.box=0;o.miss++}else o.box=Math.max(0,o.box-1);
  o.due=now+GAP[o.box]*DAY;o.last=now;o.lastR=result;await put('items',o)}
export async function addPersonal(ar,tr,en){const id='own-'+norm(ar).trim().replace(/ +/g,'_');if(!await get('items',id))await put('items',{id,ar,tr:tr||'',en:en||'',box:0,due:Date.now()+GAP[0]*DAY,seen:1,miss:0,own:true})}
export async function due(n=8,now=Date.now()){return(await all('items')).filter(i=>i.due<=now).sort((a,b)=>a.box-b.box||b.miss-a.miss||a.due-b.due).slice(0,n)}
export async function weak(unit,n=12){const p='u'+String(unit).padStart(2,'0');return(await all('items')).filter(i=>i.id.startsWith(p)&&(i.miss>0||i.box<1)).sort((a,b)=>b.miss-a.miss||a.box-b.box).slice(0,n)}

export const norm=s=>(s||'').replace(/[\u064b-\u0652\u0670\u0640]/g,'').replace(/[إأآٱ]/g,'ا').replace(/ى/g,'ي').replace(/[^\u0621-\u064a]+/g,' ');

// Lessons packaged with the app. A newer version replaces the old one and keeps progress.
export async function syncLessons(){const r=await fetch('lessons.json');if(!r.ok)throw Error('The lessons could not be loaded.');let n=0;
  for(const x of(await r.json()).units){const h=S.units.find(u=>u.unit===x.unit);if(h&&(h.version||0)>=x.version)continue;const f=await fetch(x.file);if(!f.ok)throw Error('Unit '+x.unit+' could not be loaded.');await importFile(await f.json());n++}return n}
export async function importFile(o){
  if(o&&o.schema==='tutor-unit/1'){if(!Number.isInteger(o.unit)||!Array.isArray(o.lessons)||!o.lessons.length)throw Error('This lesson file is incomplete.');await put('units',o);await load();return`Unit ${o.unit}: ${o.lessons.length} lessons added.`}
  if(o&&o.schema==='tutor-backup/1'){for(const u of o.units||[])await put('units',u);for(const i of o.items||[])await put('items',i);for(const s of o.sessions||[])await put('sessions',s);await put('kv',{...DEFAULTS,...o.settings},'settings');await put('kv',o.progress||{},'progress');await load();return'Backup restored.'}
  throw Error('This is not a lesson file or a backup from this app.')}
export async function backup(){return{schema:'tutor-backup/1',made:new Date().toISOString(),settings:S.set,progress:S.prog,units:S.units,items:await all('items'),sessions:(await all('sessions')).slice(-200)}}
