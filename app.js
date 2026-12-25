import {S,load,saveSet,saveProg,lessons,unitOf,nextLesson,due,all,get,put,del,importFile,syncLessons,backup,grade,DEFAULTS} from './store.js';
import {api,indexAudio,tracks,prepare,Q,usage,cleanOld,unlock,say,arVoice,voices,Player,reviewCues,phoneSay,recorded,stopSound} from './sound.js';
import {Run} from './run.js';
let KEY='',keyOk=false,run=null,lock=null,tab='home';
const V=document.getElementById('view'),T=document.getElementById('tabs');
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const mix=s=>esc(s).replace(/[\u0600-\u06ff\u0750-\u077f«»،؟][\u0600-\u06ff\u0750-\u077f\s«»،؟.!]*[\u0600-\u06ff!؟.»]|[\u0600-\u06ff]/g,m=>`<span class="ar">${m}</span>`);
const $=q=>V.querySelector(q),on=(q,f,e='click')=>{const x=$(q);x&&x.addEventListener(e,f)};
let tt;export function toast(m){const t=document.getElementById('toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),4200)}
const mins=s=>Math.max(1,Math.round(s/60)),minT=s=>mins(s)+(mins(s)===1?' minute':' minutes');
const page=h=>{V.className='';V.innerHTML=h;scrollTo(0,0)};
T.addEventListener('click',e=>{const g=e.target.dataset.go;if(g)go(g)});
function go(t){stopSound();rv&&rv.pause();rv=null;tab=t;T.hidden=false;for(const b of T.children)b.classList.toggle('on',b.dataset.go===t);({home,lessons:lessonList,audio:audioPage,history:historyPage,settings:settingsPage})[t]()}
let rv=null,lessonErr='';
async function getLessons(){try{const n=await syncLessons();lessonErr='';if(n){try{await navigator.storage.persist()}catch{}}}catch(e){lessonErr=e.message}}

// ---------- key
function keyPage(msg){T.hidden=true;page(`<h1>Ustaz Arabic Tutor</h1><p class="soft">Paste your Gemini API key to start. It stays in memory only and is gone when you close the app.</p>
<form id="kf"><label class="f"><span>Gemini API key</span><input id="k" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="km"></label>
<p id="km" class="soft small">${esc(msg||'')}</p><button class="primary wide huge" type="submit">Start</button></form><button class="plain wide" id="nk">Continue without a key (recordings only)</button>`);
  $('#kf').addEventListener('submit',async e=>{e.preventDefault();const k=$('#k').value.trim();if(!k){$('#km').textContent='Paste the key first.';return}const b=$('#kf button');b.disabled=true;b.textContent='Checking';
    try{const j=await api(k,'models?pageSize=1000');KEY=k;keyOk=true;checkModels(j.models||[])}catch(x){if(x.status===0){KEY=k;toast('No internet yet. The key will be used when you are online.')}else if(x.status===429){KEY=k}else{b.disabled=false;b.textContent='Start';$('#km').textContent='Google did not accept this key. '+x.message;return}}
    go('home')});
  on('#nk',()=>go('home'))}
let modelNote='';
function checkModels(ms){const n=ms.map(m=>m.name.replace('models/',''));if(!n.length)return;const miss=[S.set.liveModel,S.set.liveBackup].filter(m=>!n.includes(m));modelNote=miss.length===2?`Google does not list ${miss.join(' or ')} for this key. If the tutor does not connect, change the model names in Settings.`:''}

// ---------- today
async function home(){const l=nextLesson(),d=await due(60),ses=await all('sessions');const wk=ses.filter(s=>Date.now()-s.id<7*864e5).reduce((a,s)=>a+s.sec,0);
  if(!S.units.length){page(`<h1>Lessons did not load</h1><p>${esc(lessonErr||'Check your internet connection and try again.')}</p><button class="primary wide" id="ry">Try again</button>`);on('#ry',async()=>{await getLessons();home()});return}
  const p=l&&S.prog[l.id]||{},cont=p.at>0;let ready=0;if(l){const t=tracks(l).flatMap(t=>t.lines);ready=t.filter(x=>recorded(x.t)).length/t.length}
  page(`${l?`<p class="soft">Unit ${l.unit}, lesson ${l.n} of ${unitOf(l).lessons.length}</p><h1>${esc(l.title.en)}</h1><p class="ar" style="font-size:26px">${esc(l.title.ar)}</p>
<ul class="soft" style="padding-left:20px;margin:8px 0">${l.goals.map(g=>`<li>${esc(g)}</li>`).join('')}</ul>
<button class="primary wide huge" id="st">${cont?'Continue lesson':'Start lesson'}</button>
<div class="row"><button id="tu">Go straight to the tutor</button>${cont?'<button id="re">Start over</button>':''}</div>`:`<h1>All lessons done</h1><p>The next unit appears here after the app is updated.</p>`}
${!KEY&&l?'<p class="note">No key entered, so only the recordings will play.</p>':''}${modelNote?`<p class="note">${esc(modelNote)}</p>`:''}
${l&&ready<.9?`<p class="note">${ready?'Some':'The'} recordings for this lesson are not ready. The phone's own voice will read them. Make better ones on the Audio page.</p>`:''}
<div class="row" style="margin-top:14px"><button id="fr">Free conversation</button><button id="rv" ${d.length?'':'disabled'}>Review ${d.length?d.length+' words':''}</button></div>
<label class="sw"><span>Keep screen on</span><input type="checkbox" id="ko" ${S.set.keepOn?'checked':''}></label>
<p class="soft small">${ses.length?`${minT(wk)} in the last 7 days.`:'Set this up while parked. In the car, everything works by voice.'}</p>`);
  on('#st',()=>lessonPage(l,{from:p.at||0}));on('#re',()=>lessonPage(l,{from:0}));on('#tu',()=>lessonPage(l,{from:Math.max(p.at||0,l.parts.findIndex(x=>x.mode==='live'))}));
  on('#fr',()=>lessonPage(null,{mode:'free'}));on('#rv',()=>reviewPage(d.slice(0,30)));on('#ko',e=>{S.set.keepOn=e.target.checked;saveSet()},'change')}

// ---------- screen on
async function wake(){try{if(S.set.keepOn&&(run||rv||Q.on)&&document.visibilityState==='visible'){if(!lock||lock.released)lock=await navigator.wakeLock.request('screen')}else if(lock){await lock.release();lock=null}}catch{if(S.set.keepOn&&run)toast('The phone refused to keep the screen on. Check battery saver.')}}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){wake();if(run&&run.auto&&run.paused){run.auto=false;const r=run;setTimeout(()=>r===run&&r.resume(),800)}}else if(run&&!run.paused){run.pause();run.auto=true}});

// ---------- lesson
const LABEL={connecting:['wait','Connecting'],reconnecting:['wait','Reconnecting'],listening:['listen','Listening'],speaking:['speak','Speaking'],thinking:['wait','Thinking'],paused:['','Paused'],error:['err','Stopped']};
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
    state(st,label){if(!$('#dt'))return;const k=st+(label||'');if(k===last)return;last=k;const[c,t]=LABEL[st]||['',''];$('#dt').className='dot '+c;$('#sl').textContent=label||t;$('#bP').textContent=st==='paused'||r.fatal?'Continue':'Pause';$('#mt').hidden=!(st==='speaking'&&r.live&&!r.fallback);if('mediaSession'in navigator)navigator.mediaSession.playbackState=st==='paused'?'paused':'playing'},
    level(v){const d=$('#dt');if(d)d.style.transform=`scale(${1+Math.min(1,v*8)})`},
    part(t,i,n){$('#pt').textContent=n>1?`${t}, part ${i+1} of ${n}`:t},
    clock(a,b){const e=$('#ck');if(!e)return;if(o.mode==='free'){e.textContent=mins(a)+' min';return}e.textContent=Math.max(0,Math.ceil((b-a)/60))+' min left';$('#pb').style.width=Math.min(100,a/b*100)+'%'},
    note:toast,end:summary},o);
  on('#bR',()=>r.repeat());on('#bS',()=>r.slower());on('#mt',()=>r.myTurn());on('#bK',()=>r.skip());
  on('#bP',()=>{if(r.fatal){r.dropLive();r.fatal=false;r.openLive()}else r.paused?r.resume():r.pause()});
  on('#bE',()=>r.finish(true));on('#ko',e=>{S.set.keepOn=e.target.checked;saveSet();wake()},'change');
  on('#bT',()=>{const f=$('#tf');f.hidden=!f.hidden;if(!f.hidden)$('#ti').focus()});on('#tf',e=>{e.preventDefault();const t=$('#ti').value.trim();if(t){if(r.live)r.type(t);else toast('The tutor is not on yet.');$('#ti').value=''}},'submit');
  if('mediaSession'in navigator){try{navigator.mediaSession.metadata=new MediaMetadata({title:l?`Lesson ${l.n}`:'Free conversation',artist:'Ustaz Arabic Tutor'});const h=(a,f)=>navigator.mediaSession.setActionHandler(a,f);h('play',()=>r.resume());h('pause',()=>r.pause());h('previoustrack',()=>r.repeat());h('nexttrack',()=>r.skip())}catch{}}
  wake();r.start()}
function summary(s){const l=run&&run.l;run=null;wake();const c=s.check;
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
const imp=(t,p)=>`<button class="${p?'primary ':''}wide" id="im">${t}</button><input type="file" id="if" accept=".json,application/json" multiple hidden>`;
function bindImp(){on('#im',()=>$('#if').click());on('#if',async e=>{const out=[];for(const f of e.target.files){try{out.push(await importFile(JSON.parse(await f.text())))}catch(x){out.push(`${f.name}: ${x instanceof SyntaxError?'this is not a valid file.':x.message}`)}}try{await navigator.storage.persist()}catch{}await indexAudio();go('home');toast(out.join(' '))},'change')}
function lessonList(){page(`<h1>Lessons</h1>${S.units.map(u=>{const pass=(S.prog['unit'+u.unit]||{});return`<h2>Unit ${u.unit}: ${esc(u.title.en)} ${pass.passed?`<span class="pill">Passed ${pass.score} of 10</span>`:''}</h2>${u.lessons.map(l=>{const p=S.prog[l.id]||{};return`<button class="les ${p.done?'done':''}" data-l="${l.id}"><span class="n">${l.n}</span><span>${esc(l.title.en)}<br><span class="ar">${esc(l.title.ar)}</span></span>${p.at>0?'<span class="pill w">Started</span>':''}</button>`}).join('')}<button class="wide" data-c="${u.unit}" ${KEY?'':'disabled'}>Take the unit check now</button>`}).join('')||'<p class="soft">No lessons yet.</p>'}`);
  V.querySelectorAll('[data-l]').forEach(b=>b.onclick=()=>detail(lessons().find(l=>l.id===b.dataset.l)));
  V.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>lessonPage(S.units.find(u=>u.unit==b.dataset.c).lessons.find(l=>l.unit_check),{mode:'check'}))}
function detail(l){const p=S.prog[l.id]||{},W=w=>`<div class="row" style="border-bottom:1px solid var(--line);padding:6px 0"><span><span class="ar" style="font-size:22px">${esc(w.ar)}</span><br><span class="soft small">${esc(w.tr)}</span></span><span>${esc(w.en)}</span><button class="fit plain" data-s="${esc(w.ar)}" aria-label="Play">Play</button></div>`;
  page(`<button class="plain" id="bk">Back to lessons</button><p class="soft">Unit ${l.unit}, lesson ${l.n}</p><h1>${esc(l.title.en)}</h1><button class="primary wide" id="st">Start this lesson</button>${p.done?`<button class="wide" id="un">Mark as not done</button>`:'<button class="wide" id="dn">Mark as done</button>'}
${l.new_words.length?`<h2>New words</h2>${l.new_words.map(W).join('')}`:''}<h2>Review words</h2>${l.review_words.map(W).join('')||'<p class="soft">None. This is the first lesson.</p>'}
<h2>${esc(l.dialogue.title.en)}</h2><p class="soft">${esc(l.dialogue.setting)}</p>${l.dialogue.lines.map(x=>`<div class="card"><div class="row"><span class="soft small">${esc(x.speaker)}</span><button class="plain fit" data-s="${esc(x.ar)}">Play</button></div><div class="ar" style="font-size:23px">${esc(x.ar)}</div><div class="soft small">${esc(x.tr)}</div><div>${esc(x.en)}</div></div>`).join('')}
<h2>${esc(l.grammar.title)}</h2><p>${mix(l.grammar.say)}</p>${l.grammar.examples.map(W).join('')}`);
  on('#bk',()=>go('lessons'));on('#st',()=>lessonPage(l,{from:0}));const mk=async d=>{S.prog[l.id]={...p,done:d,at:0};await saveProg();go('lessons')};on('#dn',()=>mk(Date.now()));on('#un',()=>mk(0));
  V.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>{stopSound();say(b.dataset.s,'ar')})}

// ---------- audio
async function audioPage(){const metas=Object.fromEntries((await all('audioMeta')).map(m=>[m.key,m])),u=await usage(),ls=lessons().filter(l=>!(S.prog[l.id]||{}).done||metas[l.id+':w']);
  const jobs=lessons().filter(l=>!(S.prog[l.id]||{}).done).flatMap(tracks).filter(t=>!metas[t.key]||!metas[t.key].ok);
  const used=[S.set.ttsModel,...(S.set.ttsSecond?[S.set.ttsModel2]:[])].map(m=>`${u[m]||0} of ${S.set.ttsDaily}`).join(' and ');
  page(`<h1>Audio</h1><p>Make the Arabic recordings at home on Wi-Fi and keep this page open. Each lesson needs 2. They are saved on this phone.</p>
<p class="soft small">Used today: ${used} free recordings. Google allows about ${S.set.ttsDaily} a day and 3 a minute for each voice model.</p>
<p id="qm" class="${Q.on||Q.err?'note':''}">${esc(Q.on?Q.msg:Q.err)}</p>
${Q.on?'<button class="wide" id="sp">Stop</button>':`<button class="primary wide" id="mk" ${KEY&&jobs.length?'':'disabled'}>${jobs.length?`Make ${jobs.length} recording${jobs.length>1?'s':''}`:'All recordings are ready'}</button>${!KEY?'<p class="soft small">Close the app, open it and enter your key first.</p>':''}`}
${ls.map(l=>`<div class="card"><div>Lesson ${l.n}: ${esc(l.title.en)}</div>${tracks(l).map(t=>{const m=metas[t.key];return`<div class="row" style="margin-top:8px"><span>${t.name}</span><span class="pill ${m?(m.ok?'':'b'):'w'} fit">${Q.job===t.key?'Recording':m?(m.ok?`Ready, ${mins(m.sec)} min`:'Uneven, using phone voice'):'Not made'}</span>${m?`<button class="plain fit" data-p="${t.key}">Check</button><button class="plain fit" data-r="${t.key}">Remake</button>`:''}</div>`}).join('')}</div>`).join('')}
<p class="soft small">Check plays the first five phrases of a recording, one by one. If the words do not match what you see, tap Remake.</p>`);
  Q.notify=()=>{if(tab==='audio'&&!run){const q=$('#qm');if(q&&Q.on&&$('#sp')&&Q.job===audioPage.job){q.textContent=Q.msg;return}audioPage.job=Q.job;audioPage()}wake()};
  on('#mk',()=>{prepare(KEY,jobs);wake();setTimeout(audioPage,200)});on('#sp',()=>{Q.on=false;audioPage()});
  V.querySelectorAll('[data-p]').forEach(b=>b.onclick=async()=>{const m=metas[b.dataset.p];stopSound();if(!m.ok){toast('This recording could not be divided into phrases, so it is not used. Tap Remake.');return}for(const s of m.segs.slice(0,5)){if(!b.isConnected)return;toast(s.t);await say(s.t,'ar');await new Promise(r=>setTimeout(r,500))}});
  V.querySelectorAll('[data-r]').forEach(b=>b.onclick=async()=>{await del('audio',b.dataset.r);await del('audioMeta',b.dataset.r);await indexAudio();audioPage()})}

// ---------- history
async function historyPage(){const s=(await all('sessions')).reverse(),it=await all('items');page(`<h1>History</h1><p class="soft">${it.length} words in review, ${it.filter(i=>i.box>=3).length} well known.</p>${s.map((x,i)=>`<button class="les" data-i="${i}"><span>${esc(x.title)}<br><span class="soft small">${new Date(x.id).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})}, ${minT(x.sec)}${x.missed.length?`, ${x.missed.length} to practice`:''}</span></span></button>`).join('')||'<p class="soft">Your finished sessions and transcripts will appear here.</p>'}
${it.some(i=>i.own)?`<h2>Words you asked for</h2>${it.filter(i=>i.own).map(w=>`<p><span class="ar" style="font-size:21px">${esc(w.ar)}</span> <span class="soft">${esc(w.tr)}</span> ${esc(w.en)}</p>`).join('')}`:''}`);
  V.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>{const x=s[b.dataset.i];page(`<button class="plain" id="bk">Back to history</button><h1>${esc(x.title)}</h1>${x.missed.length?`<h2>To practice</h2>${x.missed.map(m=>`<p>${mix(m.replace(/^u\d\d-\w+(-c\d+)?: /,''))}</p>`).join('')}`:''}<h2>Transcript</h2><div class="log">${logHtml(x.log)||'<p class="soft">Nothing was said.</p>'}</div>`);on('#bk',()=>go('history'))})}

// ---------- settings
async function settingsPage(){const s=S.set,sw=(k,t)=>`<label class="sw"><span>${t}</span><input type="checkbox" data-k="${k}" ${s[k]?'checked':''}></label>`,sel=(k,t,o)=>`<label class="f"><span>${t}</span><select data-k="${k}">${o.map(([v,n])=>`<option value="${esc(v)}" ${String(s[k])===String(v)?'selected':''}>${esc(n)}</option>`).join('')}</select></label>`,tx=(k,t)=>`<label class="f"><span>${t}</span><input data-k="${k}" value="${esc(s[k])}" autocapitalize="off" autocomplete="off" spellcheck="false"></label>`;
  let mics=[];try{mics=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'&&d.label)}catch{}
  page(`<h1>Settings</h1><h2>You</h2>${tx('name','Your name (optional)')}${sel('gender','The tutor speaks to you as',[['m','Masculine'],['f','Feminine']])}
<h2>Tutor</h2>${sel('english','Balance of languages',[[75,'Mostly English'],[60,'More English than Arabic'],[40,'More Arabic than English'],[15,'Almost all Arabic']])}${sel('pace','Speaking pace',[['normal','Calm'],['slow','Slow']])}${sel('wait','How long the tutor waits while you think',[[800,'Short'],[1300,'Medium'],[2000,'Long']])}${sel('voice','Voice',['Kore','Aoede','Leda','Sulafat','Charon','Puck','Orus','Iapetus'].map(v=>[v,v]))}
<h2>Screen</h2>${sw('keepOn','Keep screen on')}${sw('showPhrase','Show the phrase with vowel marks')}${sw('showTr','Show transliteration')}${sw('showEn','Show English')}
<h2>Car and microphone</h2>${sw('halfDuplex','Do not listen while the tutor is talking')}<p class="soft small">Keep this on in the car, or the tutor may hear itself from the speakers. Use the "Stop, my turn" button to cut in.</p>${sw('noisy','Ignore road noise')}${sel('mic','Microphone',[['','Automatic'],...mics.map(d=>[d.deviceId,d.label])])}<p class="soft small">${mics.length?'If car sound is poor, choose the phone microphone here.':'The list appears after your first live lesson.'}</p>
<h2>Phone voice</h2><p>${arVoice()?`Arabic voice found: ${esc(arVoice().name)}.`:'No Arabic voice was listed. In Android settings, search for "Text-to-speech" and add Arabic.'}</p><button class="wide" id="tv">Test the phone voice</button>
<h2>Backup</h2><button class="wide" id="ex">Save a backup file</button>${imp('Restore a backup')}<p class="soft small" id="sto"></p>
<h2>Google models</h2>${tx('liveModel','Live tutor')}${tx('liveBackup','Backup tutor')}${tx('ttsModel','Recordings')}${sw('ttsSecond','Also use a second recording model')}${tx('ttsModel2','Second recording model')}${tx('ttsDaily','Recordings per day for each model')}${sw('deleteOld','Delete recordings 12 lessons after finishing')}
<button class="wide" id="df">Reset model names</button><p class="soft small">On Google's free tier, what you say may be used to improve Google's products. Keep work and private details out of your conversations.</p>`);
  V.querySelectorAll('[data-k]').forEach(e=>e.addEventListener('change',()=>{const k=e.dataset.k;s[k]=e.type==='checkbox'?e.checked:typeof DEFAULTS[k]==='number'?(+e.value||DEFAULTS[k]):e.value.trim();saveSet()}));
  on('#tv',async()=>{await phoneSay('This is the phone voice.','en');await phoneSay('أَهْلًا وَسَهْلًا. كَيْفَ الْحَال؟','ar',.85)});
  on('#ex',async()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(await backup())],{type:'application/json'}));a.download=`Ustaz Arabic Tutor backup ${new Date().toISOString().slice(0,10)}.json`;a.click()});
  on('#df',()=>{for(const k of['liveModel','liveBackup','ttsModel','ttsModel2','ttsDaily'])s[k]=DEFAULTS[k];saveSet();settingsPage()});bindImp();
  try{const e=await navigator.storage.estimate(),p=await navigator.storage.persisted();$('#sto').textContent=`Using ${Math.round(e.usage/1e6)} MB. ${p?'Android will not clear it by itself.':'Install the app to the home screen so Android keeps it safe.'}`}catch{}}

addEventListener('beforeunload',e=>{if(run&&!run.over)e.preventDefault()});
(async()=>{try{await load();await getLessons();await indexAudio();cleanOld()}catch(e){page(`<h1>Storage problem</h1><p>${esc(e&&e.message)}</p>`);return}voices();keyPage();if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{})})();
