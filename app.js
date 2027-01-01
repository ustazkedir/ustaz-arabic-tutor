import {S,load,saveSet,saveProg,lessons,unitOf,nextLesson,due,all,get,put,del,syncLessons,grade,DEFAULTS} from './store.js';
import {api,indexAudio,tracks,prepare,Q,usage,cleanOld,unlock,say,arVoice,voices,Player,reviewCues,phoneSay,recorded,stopSound,trackReady,goodFirst,commonTrack} from './sound.js';
import {Run} from './run.js';
import {F,canFolder,openFolder,choose,restoreFolder,sync,soon,pack,unpack} from './folder.js';
let KEY='',keyOk=false,run=null,lock=null,tab='home';
const V=document.getElementById('view'),T=document.getElementById('tabs');
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const mix=s=>esc(s).replace(/[\u0600-\u06ff\u0750-\u077f«»،؟][\u0600-\u06ff\u0750-\u077f\s«»،؟.!]*[\u0600-\u06ff!؟.»]|[\u0600-\u06ff]/g,m=>`<span class="ar">${m}</span>`);
const $=q=>V.querySelector(q),on=(q,f,e='click')=>{const x=$(q);x&&x.addEventListener(e,f)};
let tt;export function toast(m){const t=document.getElementById('toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),4200)}
const mins=s=>Math.max(1,Math.round(s/60)),minT=s=>mins(s)+(mins(s)===1?' minute':' minutes');
const page=h=>{V.className='';V.innerHTML=h;scrollTo(0,0)};
T.addEventListener('click',e=>{const g=e.target.dataset.go;if(g)go(g)});
function go(t){stopSound();soon();setTimeout(applyUpdate,300);audioPage.on=false;rv&&rv.pause();rv=null;tab=t;T.hidden=false;for(const b of T.children)b.classList.toggle('on',b.dataset.go===t);({home,lessons:lessonList,audio:audioPage,history:historyPage,settings:settingsPage})[t]()}
let rv=null,lessonErr='';
async function getLessons(){try{const n=await syncLessons();lessonErr='';if(n){try{await navigator.storage.persist()}catch{}}}catch(e){lessonErr=e.message}}

// ---------- key
// Saved in two places: this app's data, and Google Password Manager if the learner taps Save when Chrome offers it.
// It is never deleted by the app. Only "Use a different API key" replaces it.
const vault=()=>'PasswordCredential'in window&&navigator.credentials;
async function toVault(k){if(!vault())return false;try{await navigator.credentials.store(new PasswordCredential({id:'Gemini API key',name:'Ustaz Arabic Tutor',password:k}));return true}catch{return false}}
async function fromVault(){if(!vault())return'';try{const c=await navigator.credentials.get({password:true,mediation:'optional'});return c&&c.password||''}catch{return''}}
async function keepKey(k){KEY=k;await put('kv',k,'apiKey');try{await navigator.storage.persist()}catch{}}
const refused=x=>/api.?key.*(not valid|invalid|expired|not found|leaked)|API_KEY_INVALID/i.test(x.message);
async function tryKey(k){try{const j=await api(k,'models?pageSize=1000');keyOk=true;checkModels(j.models||[]);return''}catch(x){return refused(x)?x.message:x.status===0||x.status===429||x.status>=500?'':'Google answered: '+x.message}}
function keyPage(msg,back){T.hidden=true;page(`<h1>Ustaz Arabic Tutor</h1><p class="soft">Paste your Gemini API key. You only do this once.</p>
<form id="kf"><input type="text" name="username" autocomplete="username" value="Gemini API key" hidden readonly><label class="f"><span>Gemini API key</span><input id="k" name="password" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false" aria-describedby="km"></label>
<p id="km" class="soft small">${esc(msg||'')}</p><button class="primary wide huge" type="submit">Save and start</button></form><button class="plain wide" id="nk">${back?'Back, keep the saved key':'Continue without a key (recordings only)'}</button>${!back&&canFolder()?'<button class="wide" id="rf">Restore from my folder</button>':''}`);
  on('#rf',()=>pickFolder(async x=>{const k=await get('kv','apiKey');if(k){KEY=k;tryKey(k);startPage(x)}else $('#km').textContent=x+' Now paste your key.'}));
  $('#kf').addEventListener('submit',async e=>{e.preventDefault();const k=$('#k').value.trim(),m=$('#km');if(!k){m.textContent='Paste the key first.';return}const b=$('#kf button');b.disabled=true;b.textContent='Checking';
    const bad=await tryKey(k);if(bad){b.disabled=false;b.textContent='Save and start';m.textContent='Google did not accept this key. '+bad;return}
    await keepKey(k);go('home');toVault(k)});
  on('#nk',()=>back?startPage():go('home'))}
function startPage(msg){T.hidden=true;page(`<div class="hello"><h1>Ustaz Arabic Tutor</h1><p id="km" class="${msg?'note':'soft'}">${esc(msg||'Your key is saved.')}</p><button class="primary wide huge" id="go">Start</button><button class="plain wide" id="dk">Use a different API key</button></div>`);
  on('#go',()=>{unlock();openFolder(true).then(()=>{if(tab==='home'&&!run&&$('#sb'))home()});go('home')});on('#dk',()=>keyPage('',true))}
async function openWithSaved(){let k=await get('kv','apiKey');if(!k){keyPage();k=await fromVault();if(!k||KEY)return;await keepKey(k)}
  KEY=k;startPage();const bad=await tryKey(k);if(bad&&$('#go'))startPage('Google did not accept the saved key just now. '+bad+' It is still saved. Try Start, or use a different key.');
  if(tab==='home'&&!run&&$('#st'))home()}
let modelNote='';
function checkModels(ms){const n=ms.map(m=>m.name.replace('models/',''));if(!n.length)return;const miss=[S.set.liveModel,S.set.liveBackup].filter(m=>!n.includes(m));modelNote=miss.length===2?`Google does not list ${miss.join(' or ')} for this key. If the tutor does not connect, change the model names in Settings.`:''}

// ---------- today
async function home(){const l=nextLesson(),d=await due(60),ses=await all('sessions');const wk=ses.filter(s=>Date.now()-s.id<7*864e5).reduce((a,s)=>a+s.sec,0);
  if(!S.units.length){page(`<h1>Lessons did not load</h1><p>${esc(lessonErr||'Check your internet connection and try again.')}</p><button class="primary wide" id="ry">Try again</button>`);on('#ry',async()=>{await getLessons();home()});return}
  const p=l&&S.prog[l.id]||{},cont=p.at>0,ready=l&&recReady(l),nr=lessons().filter(recReady).length,nt=lessons().length;autoRecord();
  page(`${canFolder()&&F.state!=='on'&&(nr||ses.length)?`<div class="note">${F.dir?'Your folder needs permission again, so new recordings are not copied there.':'Keep your recordings and history safe in a folder on this phone.'}<button class="wide" id="hf">${F.dir?'Reconnect the folder':'Choose a folder'}</button></div>`:''}${l?`<p class="soft">Unit ${l.unit}, lesson ${l.n} of ${unitOf(l).lessons.length}</p><h1>${esc(l.title.en)}</h1><p class="ar" style="font-size:26px">${esc(l.title.ar)}</p>
<ul class="soft" style="padding-left:20px;margin:8px 0">${l.goals.map(g=>`<li>${esc(g)}</li>`).join('')}</ul>
<button class="primary wide huge" id="st">${cont?'Continue lesson':'Start lesson'}</button>
<button class="wide" id="lt" ${KEY?'':'disabled'}>Talk about this lesson</button>
<div class="row"><button id="tu">Skip to the tutor</button>${cont?'<button id="re">Start over</button>':''}</div>`:`<h1>All lessons done</h1><p>The next unit appears here after the app is updated.</p>`}
${!KEY&&l?'<p class="note">No key entered, so only the recordings will play.</p>':''}${modelNote?`<p class="note">${esc(modelNote)}</p>`:''}
${l&&!ready?`<p class="note">${KEY&&trackReady(l,'w')&&trackReady(l,'d')?"The English voice for this lesson is not ready yet, so the phone's voice reads it.":KEY?'The recordings for this lesson are not ready, so the live tutor teaches the missing part.':"The recordings are not ready, so the phone's own voice reads the Arabic. It makes mistakes."}</p>`:''}<button class="stat" id="sb">Recordings ready for ${nr} of ${nt} lessons${bar(nr,nt)}</button><p class="soft small" id="qh">${esc(qLine())}</p>
<div class="row" style="margin-top:14px"><button id="fr">Free conversation</button><button id="rv" ${d.length?'':'disabled'}>Review ${d.length?d.length+' words':''}</button></div>
<label class="sw"><span>Keep screen on</span><input type="checkbox" id="ko" ${S.set.keepOn?'checked':''}></label>
<p class="soft small">${ses.length?`${minT(wk)} in the last 7 days.`:'Set this up while parked. In the car, everything works by voice.'}</p>`);
  on('#st',()=>lessonPage(l,{from:p.at||0}));on('#re',()=>lessonPage(l,{from:0}));on('#tu',()=>lessonPage(l,{from:Math.max(p.at||0,l.parts.findIndex(x=>x.mode==='live'))}));
  on('#lt',()=>lessonPage(l,{mode:'free'}));on('#hf',async()=>{if(F.dir){await openFolder(true);home()}else pickFolder(x=>{toast(x);home()})});on('#sb',()=>go('audio'));on('#fr',()=>lessonPage(null,{mode:'free'}));on('#rv',()=>reviewPage(goodFirst(d).slice(0,30)));on('#ko',e=>{S.set.keepOn=e.target.checked;saveSet()},'change')}

// ---------- automatic recordings for the next lessons
const onMobile=()=>{const c=navigator.connection;return!!(c&&c.type==='cellular')},blocked=()=>!S.set.mobile&&onMobile();
const qLine=()=>Q.on?(run?'Recordings wait until the lesson ends.':blocked()?'Waiting for Wi-Fi, because mobile data is switched off for recordings.':Q.msg+' Keep the app open.'):Q.err?'Recordings: '+Q.err:'';
let autoAt=0;
async function autoRecord(){if(!KEY||!keyOk||Q.on||!+S.set.ahead||blocked()||Date.now()-autoAt<6e5)return;
  const have=new Set((await all('audioMeta')).map(m=>m.key)),jobs=lessons().filter(l=>!(S.prog[l.id]||{}).done).slice(0,+S.set.ahead).flatMap(tracks);jobs.unshift(commonTrack());for(let i=jobs.length;i--;)if(have.has(jobs[i].key))jobs.splice(i,1);if(!jobs.length||Q.on)return;autoAt=Date.now();prepare(KEY,jobs)}
Q.hold=()=>!!run||blocked();
const recReady=l=>['w','d','e'].every(k=>trackReady(l,k)),bar=(n,of)=>`<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${of}" aria-valuenow="${n}"><i style="width:${of?n/of*100:0}%"></i></div>`;
Q.notify=()=>{wake();soon();if(run)return;const h=$('#qh');if(h){h.textContent=qLine();if(!Q.on&&tab==='home')home();return}
  if(tab==='audio'){const q=$('#qm');if(q&&Q.on&&$('#sp')&&Q.job===audioPage.job){q.textContent=qLine();return}if(q){audioPage.job=Q.job;audioPage()}}};

// ---------- screen on
async function wake(){try{if(S.set.keepOn&&(run||rv||Q.on)&&document.visibilityState==='visible'){if(!lock||lock.released)lock=await navigator.wakeLock.request('screen')}else if(lock){await lock.release();lock=null}}catch{if(S.set.keepOn&&run)toast('The phone refused to keep the screen on. Check battery saver.')}}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')sync();if(document.visibilityState==='visible'){wake();if(run&&run.auto&&run.paused){run.auto=false;const r=run;setTimeout(()=>r===run&&r.resume(),800)}}else if(run&&!run.paused){run.pause();run.auto=true}});

// ---------- lesson
const LABEL={connecting:['wait','Connecting'],reconnecting:['wait','Reconnecting'],weak:['wait','Weak signal'],listening:['listen','Listening'],speaking:['speak','Speaking'],thinking:['wait','Thinking'],paused:['','Paused'],error:['err','Stopped']};
async function lessonPage(l,o){await unlock();T.hidden=true;const s=S.set;
  page(`<div class="live"><div class="top"><span id="pt"></span><span id="ck"></span></div><div class="bar"><i id="pb"></i></div>
<div class="status"><span class="dot wait" id="dt"></span><span id="sl">Starting</span></div>
<div class="say" id="say" aria-live="polite"></div><div class="phrase" id="ph" hidden></div><div class="you" id="you"></div>
<button class="wide" id="mt" hidden>Stop, my turn</button>
<div class="ctl"><button id="bR">Repeat</button><button id="bS">Slower</button><button id="bP">Pause</button><button id="bE">End</button></div>
<div class="sub"><label class="sw"><span>Keep screen on</span><input type="checkbox" id="ko" ${s.keepOn?'checked':''}></label><button class="plain fit" id="bK" ${o.mode==='free'?'hidden':''}>Skip this part</button><button class="plain fit" id="bT">Type</button></div>
<form id="tf" class="row" hidden><input id="ti" aria-label="Message to the tutor" autocomplete="off"><button class="fit">Send</button></form></div>`);V.className='inlesson';
  let last='';const r=run=new Run(l,KEY,{
    show(c){const e=$('#say');if(!e)return;const x=c.show;e.classList.remove('long');e.innerHTML=(c.who?`<p class="soft small">${esc(c.who)}</p>`:'')+(x.ar?`<p class="ar">${esc(x.ar)}</p>${s.showTr&&x.tr?`<p class="soft">${esc(x.tr)}</p>`:''}${s.showEn&&x.en?`<p>${esc(x.en)}</p>`:''}`:`<p>${mix(x.en)}</p>`);$('#ph').hidden=true},
    tutor(t){const e=$('#say');if(!e)return;e.classList.toggle('long',t.length>170);e.innerHTML=`<p dir="${/[a-z]/i.test(t)?'ltr':'rtl'}">${mix(t)}</p>`;e.scrollTop=1e6},
    user(t){const e=$('#you');if(e){e.innerHTML='You: '+mix(t);e.scrollTop=1e6}},
    phrase(p){const e=$('#ph');if(!e||!s.showPhrase)return;e.hidden=false;e.innerHTML=`<div class="ar">${esc(p.ar)}</div>${s.showTr?`<div class="tr">${esc(p.tr)}</div>`:''}${s.showEn&&p.en?`<div class="soft small">${mix(p.en)}</div>`:''}`},
    state(st,label){if(!$('#dt'))return;const k=st+(label||'');if(k===last)return;last=k;const[c,t]=LABEL[st]||['',''];$('#dt').className='dot '+c;$('#sl').textContent=label||t;$('#bP').textContent=st==='paused'||r.fatal?'Continue':'Pause';const mt=$('#mt');mt.hidden=!(r.live&&!r.fallback&&(st==='speaking'||st==='listening'));mt.textContent=st==='speaking'?'Stop, my turn':'I am done';mt.dataset.a=st;if('mediaSession'in navigator)navigator.mediaSession.playbackState=st==='paused'?'paused':'playing'},
    level(v){const d=$('#dt');if(d)d.style.transform=`scale(${1+Math.min(1,v*8)})`},
    part(t,i,n){$('#pt').textContent=n>1?`${t}, part ${i+1} of ${n}`:t},
    clock(a,b){const e=$('#ck');if(!e)return;if(o.mode==='free'){e.textContent=mins(a)+' min';return}e.textContent=Math.max(0,Math.ceil((b-a)/60))+' min left';$('#pb').style.width=Math.min(100,a/b*100)+'%'},
    note:toast,end:summary},o);
  on('#bR',()=>r.repeat());on('#bS',()=>r.slower());on('#mt',e=>e.target.dataset.a==='speaking'?r.myTurn():r.live&&r.live.doneTalking());on('#bK',()=>r.skip());
  on('#bP',()=>{if(r.fatal){r.dropLive();r.fatal=false;r.openLive()}else r.paused?r.resume():r.pause()});
  on('#bE',()=>r.finish(true));on('#ko',e=>{S.set.keepOn=e.target.checked;saveSet();wake()},'change');
  on('#bT',()=>{const f=$('#tf');f.hidden=!f.hidden;if(!f.hidden)$('#ti').focus()});on('#tf',e=>{e.preventDefault();const t=$('#ti').value.trim();if(t){if(r.live)r.type(t);else toast('The tutor is not on yet.');$('#ti').value=''}},'submit');
  if('mediaSession'in navigator){try{navigator.mediaSession.metadata=new MediaMetadata({title:l?`${o.mode==='free'?'Conversation on lesson':'Lesson'} ${l.n}`:'Free conversation',artist:'Ustaz Arabic Tutor'});const h=(a,f)=>navigator.mediaSession.setActionHandler(a,f);h('play',()=>r.resume());h('pause',()=>r.pause());h('previoustrack',()=>r.repeat());h('nexttrack',()=>r.skip())}catch{}}
  wake();r.start()}
function summary(s){const l=run&&run.l;run=null;soon(300);wake();const c=s.check;
  page(`<h1>${s.full?'Lesson complete':'Saved'}</h1><p class="soft">${esc(s.title)}, ${minT(s.sec)}</p>
${c?`<div class="card"><h2 style="margin-top:0">Unit check: ${c.ok} of ${c.of}</h2><p>${c.passed?'Passed. The next unit is open.':'Eight are needed to pass. Lesson 10 stays open: it will work on what you missed, then repeat the check. To move on anyway, mark it as done on the Lessons page.'}</p></div>`:''}
<div class="card"><p>${s.correct} right first time, ${s.helped} with help, ${s.wrong} missed.</p>${s.missed.length?`<h2>To practice</h2>${s.missed.map(m=>`<p>${mix(m.replace(/^u\d\d-\w+(-c\d+)?: /,''))}</p>`).join('')}`:''}</div>
<button class="primary wide" id="ok">Done</button>${s.log.length?`<h2>Transcript</h2><div class="log">${logHtml(s.log)}</div>`:''}`);on('#ok',()=>go('home'))}
const logHtml=a=>a.map(x=>`<p><b>${x.w==='t'?'Tutor':'You'}:</b> ${mix(x.x)}</p>`).join('');

// ---------- review
async function reviewPage(items){await unlock();T.hidden=true;let cur=null;
  page(`<div class="live"><div class="top"><span>Review</span><span id="ck"></span></div><div class="say" id="say"></div><div class="ctl"><button id="b1">I missed it</button><button id="b2">I knew it</button><button id="b3">Repeat</button><button id="b4">End</button></div><p class="soft small">No internet needed. If you do not tap, nothing is marked.</p></div>`);V.className='inlesson';
  const cues=reviewCues(items);rv=new Player(cues,{onCue(c,i,n){cur=c.item;const x=c.show;$('#ck').textContent=`${items.findIndex(w=>w.id===cur)+1} of ${items.length}`;$('#say').innerHTML=x.ar?`<p class="ar">${esc(x.ar)}</p><p class="soft">${esc(x.tr)}</p><p>${esc(x.en)}</p>`:`<p>${esc(x.en)}</p>`},onEnd(){rv=null;wake();go('home')}});
  const mark=async v=>{await grade(cur,v);const p=rv;if(!p)return;p.pause();const k=cues.findIndex((c,i)=>i>p.i&&c.item!==cur);if(k<0)return p.onEnd();p.i=k;p.play()};
  on('#b1',()=>mark('missed'));on('#b2',()=>mark('correct'));on('#b3',()=>rv.repeat());on('#b4',()=>{rv.pause();rv=null;wake();go('home')});wake();rv.play()}

// ---------- lessons
// ---------- safe copies
const got=r=>r.rec||r.ses?`Restored: ${r.rec} recording${r.rec===1?'':'s'}, ${r.ses} past session${r.ses===1?'':'s'}.`:'';
async function pickFolder(then){try{const x=await choose();then(got(x)||(x.found?'The folder is connected. Nothing was missing.':'The folder is ready. A copy of everything is saved there from now on.'))}catch(e){if(e.name!=='AbortError')toast('The folder could not be used. '+e.message)}}
const ago=()=>F.at?new Date(F.at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'';
const folderLine=()=>F.state==='on'?(F.busy?'Saving to your folder.':F.at?`Everything is also saved in your folder, last at ${ago()}.`:'Your folder is connected.'):F.state==='no'?'This browser cannot save to a folder. Use one file instead.':F.msg||'No folder chosen. If Android clears the app, your recordings and history are lost.';
F.notify=()=>{const e=$('#fl');if(e)e.textContent=folderLine()};
const safeBox=n=>`<h2>Safe copy</h2><p id="fl">${esc(folderLine())}</p>${n?`<p class="soft small">Folder: ${esc(n)}</p>`:''}
${canFolder()?`<button class="${F.dir?'':'primary '}wide" id="cf">${F.dir?'Change folder':'Choose a folder'}</button>${F.dir?'<div class="row"><button id="sn">Save now</button><button id="rs">Restore</button></div>':''}<label class="sw"><span>Keep my API key in the folder too</span><input type="checkbox" data-k="keyInFolder" ${S.set.keyInFolder?'checked':''}></label><p class="soft small">Off is safer: in the folder, the key is plain text that anyone using your phone could read.</p>`:''}
<div class="row"><button id="ex">Save all to one file</button><button id="im">Restore from a file</button></div><input type="file" id="if" hidden><p class="soft small" id="sto"></p>`;
function bindSafe(){on('#cf',()=>pickFolder(x=>{toast(x);settingsPage()}));
  on('#sn',async()=>{await openFolder(true);if(F.state==='on'){await sync();if(F.state==='on')toast('Saved to your folder.')}});
  on('#rs',async()=>{await openFolder(true);if(F.state==='on'){toast('Restoring.');try{toast(got(await restoreFolder())||'Nothing was missing.')}catch(e){toast('The folder could not be read. '+e.message)}}});
  on('#ex',async e=>{const b=e.target;b.disabled=true;try{const a=document.createElement('a');a.href=URL.createObjectURL(await pack());a.download=`Ustaz Arabic Tutor backup ${new Date().toISOString().slice(0,10)}.tutor`;a.click()}catch(x){toast('The file could not be made. '+x.message)}b.disabled=false});
  on('#im',()=>$('#if').click());on('#if',async e=>{const f=e.target.files[0];if(!f)return;try{toast(got(await unpack(f))||'Nothing was missing.');soon()}catch(x){toast(x instanceof SyntaxError?'This is not a backup from this app.':x.message)}},'change')}
function lessonList(){page(`<h1>Lessons</h1>${S.units.map(u=>{const pass=(S.prog['unit'+u.unit]||{});return`<h2>Unit ${u.unit}: ${esc(u.title.en)} ${pass.passed?`<span class="pill">Passed ${pass.score} of 10</span>`:''}</h2>${u.lessons.map(l=>{const p=S.prog[l.id]||{};return`<button class="les ${p.done?'done':''}" data-l="${l.id}"><span class="n">${l.n}</span><span>${esc(l.title.en)}<br><span class="ar">${esc(l.title.ar)}</span></span>${p.at>0?'<span class="pill w">Started</span>':''}${recReady(l)?'<span class="pill">Audio ready</span>':''}</button>`}).join('')}<button class="wide" data-c="${u.unit}" ${KEY?'':'disabled'}>Take the unit check now</button>`}).join('')||'<p class="soft">No lessons yet.</p>'}`);
  V.querySelectorAll('[data-l]').forEach(b=>b.onclick=()=>detail(lessons().find(l=>l.id===b.dataset.l)));
  V.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>lessonPage(S.units.find(u=>u.unit==b.dataset.c).lessons.find(l=>l.unit_check),{mode:'check'}))}
function detail(l){const p=S.prog[l.id]||{},W=w=>`<div class="row" style="border-bottom:1px solid var(--line);padding:6px 0"><span><span class="ar" style="font-size:22px">${esc(w.ar)}</span><br><span class="soft small">${esc(w.tr)}</span></span><span>${esc(w.en)}</span><button class="fit plain" data-s="${esc(w.ar)}" aria-label="Play">Play</button></div>`;
  page(`<button class="plain" id="bk">Back to lessons</button><p class="soft">Unit ${l.unit}, lesson ${l.n}</p><h1>${esc(l.title.en)}</h1><button class="primary wide" id="st">Start this lesson</button><button class="wide" id="lt" ${KEY?'':'disabled'}>Talk about this lesson</button>${p.done?`<button class="wide" id="un">Mark as not done</button>`:'<button class="wide" id="dn">Mark as done</button>'}
${l.new_words.length?`<h2>New words</h2>${l.new_words.map(W).join('')}`:''}<h2>Review words</h2>${l.review_words.map(W).join('')||'<p class="soft">None. This is the first lesson.</p>'}
<h2>${esc(l.dialogue.title.en)}</h2><p class="soft">${esc(l.dialogue.setting)}</p>${l.dialogue.lines.map(x=>`<div class="card"><div class="row"><span class="soft small">${esc(x.speaker)}</span><button class="plain fit" data-s="${esc(x.ar)}">Play</button></div><div class="ar" style="font-size:23px">${esc(x.ar)}</div><div class="soft small">${esc(x.tr)}</div><div>${esc(x.en)}</div></div>`).join('')}
<h2>${esc(l.grammar.title)}</h2><p>${mix(l.grammar.say)}</p>${l.grammar.examples.map(W).join('')}`);
  on('#bk',()=>go('lessons'));on('#st',()=>lessonPage(l,{from:0}));on('#lt',()=>lessonPage(l,{mode:'free'}));const mk=async d=>{S.prog[l.id]={...p,done:d,at:0};await saveProg();go('lessons')};on('#dn',()=>mk(Date.now()));on('#un',()=>mk(0));
  V.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>{stopSound();if(!recorded(b.dataset.s))toast("This recording is not ready. This is the phone's voice, which makes mistakes.");say(b.dataset.s,'ar')})}

// ---------- audio
const IC={w:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.5C10 5 7 4.5 3.5 4.7v13.6c3.5-.2 6.5.3 8.5 1.8 2-1.5 5-2 8.5-1.8V4.7C17 4.500 14 5 12 6.500zM12 6.500v13.600"/></svg>',e:'<b class="en" aria-hidden="true">EN</b>',d:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.500 4.500h11v8h-6l-3 2.700v-2.700h-2zM17.500 9h3v8h-2v2.700l-3-2.700h-5v-2"/></svg>',
  ok:'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10.500l3.500 3.500L15 6.500"/></svg>',no:'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8"/></svg>'};
const NAME={w:'Words',d:'Conversation',e:'English voice'};
async function audioPage(){const y=audioPage.on&&$('#dl')?scrollY:0;audioPage.on=true;
  const metas=Object.fromEntries((await all('audioMeta')).map(m=>[m.key,m])),u=await usage(),A=lessons(),T=A.length?[commonTrack(),...A.flatMap(tracks)]:[],good=k=>metas[k]&&metas[k].ok,jobs=T.filter(t=>!good(t.key)),nr=T.length-jobs.length;
  const ms=[S.set.ttsModel,...(S.set.ttsSecond?[S.set.ttsModel2]:[])],cap=ms.length*S.set.ttsDaily,left=cap-ms.reduce((n,m)=>n+Math.min(S.set.ttsDaily,u[m]||0),0),mb=Math.round(Object.values(metas).reduce((n,m)=>n+m.sec*m.sr*2,0)/1e6);
  let off=false;try{off=!!(await caches.match('unit-01.json',{ignoreSearch:true}))}catch{}
  if(tab!=='audio'||run)return;
  const x=new Date(),pt=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'numeric',hourCycle:'h23'}).formatToParts(x),v=t=>+pt.find(q=>q.type===t).value,reset=new Date(Math.round((+x+(1440-v('hour')*60-v('minute'))*6e4)/36e5)*36e5).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
  const cell=(l,k)=>{const key=l.id+':'+k,st=Q.on&&Q.job===key?'go':good(key)?'ok':'no';return`<span class="cel" role="img" aria-label="${NAME[k]}: ${{go:'downloading',ok:'ready',no:'not ready'}[st]}">${IC[k]}<i class="bx ${st}">${st==='go'?'':IC[st]}</i></span>`};
  const more=l=>`<div class="more">${['w','d','e'].map(k=>{const key=l.id+':'+k;return`<div class="row"><span>${NAME[k]}${metas[key]&&!good(key)?', uneven':''}</span>${good(key)?`<button class="plain fit" data-p="${key}">Listen</button>`:''}<button class="plain fit" data-r="${key}" ${KEY&&!Q.on?'':'disabled'}>${metas[key]?'Download again':'Download'}</button></div>`}).join('')}</div>`;
  page(`<div id="dl"><h1>Downloads</h1>
<p class="keyline"><span>${IC.w} Words</span><span>${IC.d} Conversation</span><span>${IC.e} English</span><span><i class="bx ok">${IC.ok}</i> Ready</span><span><i class="bx no">${IC.no}</i> Not yet</span></p>
${Q.on?'<button class="wide" id="sp">Stop</button>':`<button class="primary wide" id="mk" ${KEY&&jobs.length?'':'disabled'}>${jobs.length?`Download ${jobs.length===T.length?'all':'missing'} recordings (${jobs.length})`:'All recordings are ready'}</button>`}
${bar(nr,T.length)}<p class="soft small">${nr} of ${T.length} recordings ready. ${left} of ${cap} free ones left today, renewed at ${reset}.${KEY?'':' Enter your key in Settings first.'}</p>
<p id="qm" class="${Q.on||Q.err?'note':''}">${esc(qLine())}</p>
${S.units.map(n=>`<h2>Unit ${n.unit}: ${esc(n.title.en)}</h2><div class="list">${n.lessons.map(l=>`<button class="ln" data-o="${l.id}" aria-expanded="${audioPage.open===l.id}"><b>${l.n}</b><span>${esc(l.title.en)}</span>${cell(l,'w')}${cell(l,'d')}${cell(l,'e')}</button>${audioPage.open===l.id?more(l):''}`).join('')}</div>`).join('')}
<p class="soft small">Tap a lesson to listen to a sample or download it again.</p>
<label class="sw"><span>Use mobile data for recordings</span><input type="checkbox" id="mo" ${S.set.mobile?'checked':''}></label>
<label class="f"><span>Download by itself while the app is open</span><select id="ah">${[[0,'Nothing, I will tap the button'],[2,'The next 2 lessons'],[5,'The next 5 lessons'],[999,'All lessons']].map(([q,n])=>`<option value="${q}" ${+S.set.ahead===q?'selected':''}>${n}</option>`).join('')}</select></label>
<p class="soft small">${off?'The app and lessons open without internet.':'The app is still saving itself for use without internet.'} Recordings use ${mb} MB. The live tutor always needs internet.</p><p class="soft small" id="fl">${esc(folderLine())}</p></div>`);scrollTo(0,y);
  const begin=j=>{prepare(KEY,j);wake();setTimeout(()=>tab==='audio'&&!run&&audioPage(),200)};on('#mk',()=>begin(jobs));on('#sp',()=>{Q.on=false;audioPage()});
  V.querySelectorAll('[data-o]').forEach(b=>b.onclick=()=>{stopSound();audioPage.open=audioPage.open===b.dataset.o?'':b.dataset.o;audioPage()});
  on('#mo',e=>{S.set.mobile=e.target.checked;saveSet();autoAt=0;autoRecord();$('#qm').textContent=qLine()},'change');on('#ah',e=>{S.set.ahead=+e.target.value;saveSet();autoAt=0;autoRecord()},'change');
  V.querySelectorAll('[data-p]').forEach(b=>b.onclick=async()=>{stopSound();for(const q of metas[b.dataset.p].segs.slice(0,5)){if(!b.isConnected)return;toast(q.t);await say(q.t,b.dataset.p.endsWith(':e')?'en':'ar');await new Promise(r=>setTimeout(r,500))}});
  V.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>{if(left<1){toast(`No free recordings left today. They are renewed at ${reset}.`);return}begin(T.filter(t=>t.key===b.dataset.r))})}

// ---------- history
async function historyPage(){const s=(await all('sessions')).reverse(),it=await all('items');page(`<h1>History</h1><p class="soft">${it.length} words in review, ${it.filter(i=>i.box>=3).length} well known.</p>${s.map((x,i)=>`<button class="les" data-i="${i}"><span>${esc(x.title)}<br><span class="soft small">${new Date(x.id).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})}, ${minT(x.sec)}${x.missed.length?`, ${x.missed.length} to practice`:''}</span></span></button>`).join('')||'<p class="soft">Your finished sessions and transcripts will appear here.</p>'}
${it.some(i=>i.own)?`<h2>Words you asked for</h2>${it.filter(i=>i.own).map(w=>`<p><span class="ar" style="font-size:21px">${esc(w.ar)}</span> <span class="soft">${esc(w.tr)}</span> ${esc(w.en)}</p>`).join('')}`:''}`);
  V.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>{const x=s[b.dataset.i];page(`<button class="plain" id="bk">Back to history</button><h1>${esc(x.title)}</h1>${x.missed.length?`<h2>To practice</h2>${x.missed.map(m=>`<p>${mix(m.replace(/^u\d\d-\w+(-c\d+)?: /,''))}</p>`).join('')}`:''}${x.ev&&x.ev.length?'<button class="wide" id="rp">Save a report for finding faults</button>':''}<h2>Transcript</h2><div class="log">${logHtml(x.log)||'<p class="soft">Nothing was said.</p>'}</div>`);on('#bk',()=>go('history'));on('#rp',()=>{const t0=x.ev[0][0],a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['Ustaz Arabic Tutor session report\n'+x.title+', '+new Date(x.id).toLocaleString()+'\n\n'+x.ev.map(([t,m])=>((t-t0)/1000).toFixed(1).padStart(7)+'  '+m).join('\n')],{type:'text/plain'}));a.download='Tutor session report.txt';a.click()})})}

// ---------- settings
async function settingsPage(){const fname=F.dir&&await get('kv','folderName');const ll=await get('kv','lastLive');let kept=false;try{kept=await navigator.storage.persisted()}catch{}
  const s=S.set,sw=(k,t)=>`<label class="sw"><span>${t}</span><input type="checkbox" data-k="${k}" ${s[k]?'checked':''}></label>`,sel=(k,t,o)=>`<label class="f"><span>${t}</span><select data-k="${k}">${o.map(([v,n])=>`<option value="${esc(v)}" ${String(s[k])===String(v)?'selected':''}>${esc(n)}</option>`).join('')}</select></label>`,tx=(k,t)=>`<label class="f"><span>${t}</span><input data-k="${k}" value="${esc(s[k])}" autocapitalize="off" autocomplete="off" spellcheck="false"></label>`;
  let mics=[];try{mics=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'&&d.label)}catch{}
  page(`<h1>Settings</h1><h2>You</h2>${tx('name','Your name (optional)')}${sel('gender','The tutor speaks to you as',[['m','Masculine'],['f','Feminine']])}
<h2>Key</h2><p>${KEY?`Your key is saved on this phone${kept?' and protected from automatic clean-up':''}.`:'No key entered.'}</p><button class="wide" id="fk">${KEY?'Use a different API key':'Enter a key'}</button>${KEY&&vault()?'<button class="wide" id="gp">Save a copy in Google Password Manager</button>':''}
<h2>Tutor</h2>${sel('english','Balance of languages',[[75,'Mostly English'],[60,'More English than Arabic'],[40,'More Arabic than English'],[15,'Almost all Arabic']])}${sel('pace','Speaking pace',[['normal','Calm'],['slow','Slow']])}${sel('wait','How long you can pause before the tutor replies',[[1300,'1.3 seconds, for quick talk'],[2000,'2 seconds'],[3000,'3 seconds'],[4000,'4 seconds'],[5000,'5 seconds']])}<p class="soft small">A longer pause also means the tutor answers that much later each time. Tap "I am done" in a lesson to skip the wait.${ll?` Last lesson: ${esc(ll.model)}, ${ll.level===0?'your pause setting was used':ll.level===1?'pause limited to 2 seconds by Google':'Google did not accept the pause setting'}.`:''}</p>${sel('voice','Voice',['Kore','Aoede','Leda','Sulafat','Charon','Puck','Orus','Iapetus'].map(v=>[v,v]))}
<h2>Screen</h2>${sw('keepOn','Keep screen on')}${sw('showPhrase','Show the phrase with vowel marks')}${sw('showTr','Show transliteration')}${sw('showEn','Show English')}
<h2>Car and microphone</h2>${sw('halfDuplex','Do not listen while the tutor is talking')}<p class="soft small">Keep this on in the car, or the tutor may hear itself from the speakers. Use the "Stop, my turn" button to cut in.</p>${sw('noisy','Ignore road noise')}${sel('mic','Microphone',[['','Automatic'],...mics.map(d=>[d.deviceId,d.label])])}<p class="soft small">${mics.length?'If car sound is poor, choose the phone microphone here.':'The list appears after your first live lesson.'}</p>
<h2>Phone voice</h2><p>${arVoice()?`Arabic voice found: ${esc(arVoice().name)}.`:'No Arabic voice was listed. In Android settings, search for "Text-to-speech" and add Arabic.'}</p><button class="wide" id="tv">Test the phone voice</button>
${safeBox(fname)}
<h2>App version</h2><p>Version ${await version()}. New versions arrive by themselves when you open the app.</p><button class="wide" id="cu">Check for updates</button>
<h2>Google models</h2>${tx('liveModel','Live tutor')}${tx('liveBackup','Backup tutor')}${tx('ttsModel','Recordings')}${sw('ttsSecond','Also use a second recording model')}${tx('ttsModel2','Second recording model')}${tx('ttsDaily','Recordings per day for each model')}${sw('deleteOld','Delete recordings 30 lessons after finishing')}
<button class="wide" id="df">Reset model names</button><p class="soft small">On Google's free tier, what you say may be used to improve Google's products. Keep work and private details out of your conversations.</p>`);
  V.querySelectorAll('[data-k]').forEach(e=>e.addEventListener('change',()=>{const k=e.dataset.k;s[k]=e.type==='checkbox'?e.checked:typeof DEFAULTS[k]==='number'?(+e.value||DEFAULTS[k]):e.value.trim();saveSet()}));
  on('#cu',async()=>{toast('Checking for updates.');await checkUpdate(true);setTimeout(()=>{if(!fresh)toast('You have the newest version, or it is still loading.')},6000)});
  on('#fk',()=>KEY?keyPage('',true):keyPage());on('#gp',async()=>toast(await toVault(KEY)?'If Chrome asks, tap Save.':'This phone does not offer it here.'));
  on('#tv',async()=>{await phoneSay('This is the phone voice.','en');await phoneSay('أَهْلًا وَسَهْلًا. كَيْفَ الْحَال؟','ar',.85)});
  bindSafe();
  on('#df',()=>{for(const k of['liveModel','liveBackup','ttsModel','ttsModel2','ttsDaily'])s[k]=DEFAULTS[k];saveSet();settingsPage()});
  try{const e=await navigator.storage.estimate(),p=await navigator.storage.persisted();$('#sto').textContent=`Using ${Math.round(e.usage/1e6)} MB. ${p?'Android will not clear it by itself.':'Install the app to the home screen so Android keeps it safe.'}`}catch{}}

// ---------- updates: fetched by the app itself, applied when no lesson, review or download is running
let reg=null,fresh=false,checked=0,saved=false;
async function checkUpdate(force){if(!reg||(!force&&Date.now()-checked<6e4))return;checked=Date.now();try{await reg.update()}catch{if(force)toast('No connection to check for updates.')}}
async function applyUpdate(){if(!fresh||run||rv||Q.on)return;const k=$('#k');if(k&&k.value)return;fresh=false;location.reload()}
async function startUpdates(){const sw=navigator.serviceWorker;if(!sw)return;const had=!!sw.controller;sw.addEventListener('controllerchange',()=>{if(had||saved){fresh=true;applyUpdate()}saved=true});
  try{reg=await sw.register('sw.js',{updateViaCache:'none'});checkUpdate(true)}catch{}
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkUpdate()});setInterval(()=>{checkUpdate();applyUpdate()},6e4)}
const version=async()=>{try{return(await caches.keys()).filter(k=>k.startsWith('tutor-v')).map(k=>+k.slice(7)).sort((a,b)=>b-a)[0]||'?'}catch{return'?'}};

addEventListener('beforeunload',e=>{if(run&&!run.over)e.preventDefault()});
(async()=>{try{await load();await getLessons();await indexAudio();cleanOld()}catch(e){page(`<h1>Storage problem</h1><p>${esc(e&&e.message)}</p>`);return}voices();await openFolder(false);openWithSaved();startUpdates()})();
