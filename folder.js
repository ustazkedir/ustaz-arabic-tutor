// A second copy of recordings, history and progress in a folder the learner chooses, or in one file.
import {S,get,put,all,DEFAULTS,saveProg,saveSet,load} from './store.js';
import {wav,readPcm,indexAudio} from './sound.js';
export const F={dir:null,state:'none',msg:'',at:0,busy:false,notify(){}};
export const canFolder=()=>'showDirectoryPicker'in window;
const SUB='Ustaz Arabic Tutor',DATA='tutor-data.json',COPY='tutor-data-copy.json',base=k=>k.replace(':w','-words').replace(':d','-conversation').replace(':e','-english');
let saved={},last='',timer=0,again=false;

export async function data(){return{schema:'tutor-data/1',settings:S.set,progress:S.prog,items:await all('items'),sessions:(await all('sessions')).slice(-400),...(S.set.keyInFolder?{key:await get('kv','apiKey')||''}:{})}}
export async function merge(d){if(!d||!/^tutor-(data|backup)\/1$/.test(d.schema))throw Error('This is not a backup from this app.');
  const mine=new Map((await all('items')).map(i=>[i.id,i])),old=new Set((await all('sessions')).map(s=>s.id)),fresh=!old.size;let n=0;
  for(const i of d.items||[]){const m=mine.get(i.id);if(!m||(i.last||0)>(m.last||0)||(!m.last&&i.seen>m.seen))await put('items',i)}
  for(const s of d.sessions||[])if(!old.has(s.id)){await put('sessions',s);n++}
  for(const[k,v]of Object.entries(d.progress||{})){const m=S.prog[k];if(!m||(!m.done&&!m.passed&&(v.done||v.passed||(v.at||0)>(m.at||0))))S.prog[k]=v}
  await saveProg();if(fresh&&d.settings){S.set={...DEFAULTS,...d.settings};await saveSet()}
  const k=d.key&&!await get('kv','apiKey')?d.key:'';if(k)await put('kv',k,'apiKey');await load();return{sessions:n,key:k}}
async function putTrack(m,pcm){const h=(await get('audioMeta',m.key));if(h&&h.ok)return false;await put('audio',{key:m.key,sr:m.sr,pcm});await put('audioMeta',m);return true}

// ---------- folder
async function write(name,body){const w=await(await F.dir.getFileHandle(name,{create:true})).createWritable();try{await w.write(body);await w.close()}catch(e){try{await w.abort()}catch{}throw e}}
const read=async n=>(await F.dir.getFileHandle(n)).getFile();
const perm=async(h,ask)=>{const o={mode:'readwrite'};if(!h.queryPermission)return true;if(await h.queryPermission(o)==='granted')return true;return ask?await h.requestPermission(o)==='granted':false};
function fail(e){F.state=e.name==='NotAllowedError'?'ask':'lost';F.msg=e.name==='NotAllowedError'?'The app needs permission for the folder again.':e.name==='NotFoundError'?'The folder can no longer be found. Choose it again.':'The folder could not be written: '+e.message;F.notify()}
export async function openFolder(ask){if(!canFolder()){F.state='no';return}if(!F.dir)F.dir=await get('kv','folder');if(!F.dir){F.state='none';return}
  try{F.state=await perm(F.dir,ask)?'on':'ask';F.msg=F.state==='ask'?'Tap Start or Save now and allow the folder.':'';if(F.state==='on'){saved=await get('kv','folderSaved')||{};soon()}}catch(e){fail(e)}F.notify()}
export async function choose(){const h=await window.showDirectoryPicker({id:'tutor',mode:'readwrite',startIn:'documents'});if(!await perm(h,true))throw Error('The folder was not allowed.');
  let d=h,has=false;for(const n of[DATA,COPY])try{await h.getFileHandle(n);has=true}catch{}if(!has&&h.name!==SUB)d=await h.getDirectoryHandle(SUB,{create:true});
  F.dir=d;F.where=d===h?h.name:h.name+' / '+SUB;F.state='on';F.msg='';last='';await put('kv',d,'folder');await put('kv',F.where,'folderName');const r=await restoreFolder();await sync();return r}
export async function restoreFolder(){let rec=0,ses=0,key='',found=false;saved={};
  for(const n of[DATA,COPY]){try{const r=await merge(JSON.parse(await(await read(n)).text()));ses=r.sessions;key=r.key;found=true;break}catch{}}
  for await(const[n,h]of F.dir.entries()){if(!/^u\d\d-l\d\d-(words|conversation|english)\.json$/.test(n))continue;
    try{const m=JSON.parse(await(await h.getFile()).text()),f=await read(n.replace('.json','.wav')),{pcm,sr}=readPcm(new Uint8Array(await f.arrayBuffer()));if(!m.ok||pcm.length!==m.len||sr!==m.sr)continue;saved[m.key]=m.made;if(await putTrack(m,pcm.buffer))rec++}catch{}}
  await put('kv',saved,'folderSaved');await indexAudio();return{rec,ses,key,found}}
export async function sync(){if(F.state!=='on')return;if(F.busy){again=true;return}F.busy=true;
  try{const names=new Set();for await(const n of F.dir.keys())names.add(n);
    for(const m of await all('audioMeta')){const b=base(m.key);if(!m.ok||(saved[m.key]===m.made&&names.has(b+'.wav')&&names.has(b+'.json')))continue;const r=await get('audio',m.key);if(!r)continue;
      await write(b+'.wav',wav(new Int16Array(r.pcm),r.sr));await write(b+'.json',JSON.stringify({...m,len:r.pcm.byteLength/2}));saved[m.key]=m.made;await put('kv',saved,'folderSaved');F.notify()}
    const t=JSON.stringify(await data());if(t!==last||!names.has(DATA)){await write(DATA,t);await write(COPY,t);last=t}F.at=Date.now();F.msg=''}
  catch(e){fail(e)}F.busy=false;F.notify();if(again){again=false;soon()}}
export function soon(ms=1500){clearTimeout(timer);if(F.state==='on')timer=setTimeout(sync,ms)}

// ---------- everything in one file
export async function pack(){const metas=(await all('audioMeta')).filter(m=>m.ok),parts=[],list=[];for(const m of metas){const r=await get('audio',m.key);if(r){list.push({...m,len:r.pcm.byteLength/2});parts.push(new Blob([r.pcm]))}}
  const d=await data();delete d.key;const h=new TextEncoder().encode(JSON.stringify({...d,recordings:list})),n=new DataView(new ArrayBuffer(4));n.setUint32(0,h.length,true);return new Blob(['UATB1',n,h,...parts],{type:'application/octet-stream'})}
export async function unpack(file){if(await file.slice(0,5).text()!=='UATB1'){const r=await merge(JSON.parse(await file.text()));return{rec:0,ses:r.sessions,key:''}}
  const n=new DataView(await file.slice(5,9).arrayBuffer()).getUint32(0,true),d=JSON.parse(await file.slice(9,9+n).text());let p=9+n,rec=0;for(const m of d.recordings||[]){const b=await file.slice(p,p+m.len*2).arrayBuffer();p+=m.len*2;if(b.byteLength!==m.len*2)throw Error('The backup file is incomplete.');if(await putTrack(m,b))rec++}
  const r=await merge(d);await indexAudio();return{rec,ses:r.sessions,key:''}}
