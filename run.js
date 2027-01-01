import {S,saveProg,put,introduce,grade,addPersonal,due,weak,norm,unitOf,lessons} from './store.js';
import {Player,wordCues,dialogueCues,reviewCues,phoneSay,say,COMMON,sleep,stopSound,recorded,trackReady,goodFirst} from './sound.js';
import {Live} from './live.js';
import {system,brief,freeBrief,lessonTalk,TOOLS} from './prompt.js';

// One lesson from start to finish. ui: show(cue), tutor(text,done), user(text,final), state(s,label), part(title,i,n), phrase(p), note(msg), end(summary), clock(sec,total)
export class Run{
  constructor(l,key,ui,{from=0,mode='lesson',topic=''}={}){Object.assign(this,{l,key,ui,mode,topic});this.i=from;this.sec=0;this.partSec=0;this.warned=0;this.paused=false;this.log=[];this.res={};this.missed=[];this.over=false;
    this.parts=mode==='free'?[{id:'free',mode:'live',minutes:600,title:l?`About lesson ${l.n}: ${l.title.en}`:'Free conversation',kind:'free'}]:mode==='check'?l.parts.filter(p=>p.kind==='check'):l.parts;
    // Without good recordings the tutor teaches those minutes itself. The phone's own Arabic voice is only used without a key.
    this.unheard={};if(mode==='lesson'&&key){const no={words:!trackReady(l,'w'),dialogue:!trackReady(l,'d')};let extra={};
      this.parts=l.parts.map(p=>{if(p.mode==='audio'&&no[p.kind]){extra[p.kind]=p.minutes;return{...p,minutes:0,off:true}}return p}).map(p=>p.mode==='live'&&extra[p.kind]?{...p,minutes:p.minutes+extra[p.kind]}:p);this.unheard=no}
    this.phr=mode==='free'?lessons().flatMap(phrases):phrases(l);this.phr.sort((a,b)=>b.n.length-a.n.length);
    this.total=this.parts.reduce((a,p)=>a+p.minutes,0)*60}
  get part(){return this.parts[this.i]}
  async start(){this.due=await due(10);this.weak=this.l?await weak(this.l.unit):[];this.t=setInterval(()=>this.second(),1000);
    if(this.l&&this.mode==='lesson'){const p=S.prog[this.l.id]=S.prog[this.l.id]||{};p.started=p.started||Date.now();saveProg();await introduce(this.l.new_words)}
    return this.go()}
  second(){if(this.paused||this.over)return;this.sec++;if(!this.fallback)this.partSec++; // time without signal does not use up the lesson
    this.ui.clock(this.elapsed(),this.total);
    if(this.part&&this.part.mode==='live'&&this.live&&this.mode!=='free'&&!this.switching){const lim=this.part.minutes*60;
      if(this.partSec>=lim&&!this.warned&&!this.fallback&&this.live.ready){this.warned=this.partSec;this.live.tell(`[APP] Time for this part is nearly up. Finish in one or two turns, then call next_part.`)}
      if(this.warned&&this.partSec>=this.warned+100&&this.live.idle())this.nextPart(true)}}
  elapsed(){return this.mode==='free'?this.sec:this.parts.slice(0,this.i).reduce((a,p)=>a+p.minutes*60,0)+Math.min(this.partSec,this.part?this.part.minutes*60:0)}
  async go(){while(this.part&&this.part.off)this.i++;const p=this.part;if(!p)return this.finish();this.partSec=0;this.warned=0;this.save();this.ui.part(p.title,this.i,this.parts.length,p.mode);
    if(p.mode==='audio'){this.live&&this.dropLive();
      const cues=p.kind==='words'?wordCues(this.l,this.due.filter(d=>recorded(d.ar)&&(!d.ex||recorded(d.ex.ar))).slice(0,4)):dialogueCues(this.l);
      this.player=new Player(cues,{onCue:c=>{this.ui.state('speaking','Recording');this.ui.show(c)},onEnd:()=>{if(!this.over){this.i++;this.go()}}});return this.player.play()}
    if(!this.key){this.ui.note('The tutor needs your key and internet. The recorded parts are finished.');return this.finish()}
    if(!this.live)return this.openLive();
    this.live.tell(this.text())}
  text(){return this.mode==='free'?(this.l?lessonTalk(this.l,this.due.slice(0,6)):freeBrief(this.topic,this.due)):brief(this.l,this.part,{unheard:this.unheard.dialogue,due:this.due.slice(0,6),weak:this.weak,missed:this.missed})}
  async openLive(){
    const sys=system(this.l||null,{weak:this.weak,free:this.mode==='free'});
    const L=this.live=new Live(this.key,sys,TOOLS(this.mode==='free'),{
      state:s=>{if(!this.fallback)this.ui.state(s)},level:v=>this.ui.level(v),
      tutor:(t,d)=>{this.ui.tutor(t);this.match(t);if(d){this.log.push({w:'t',x:t});this.live&&this.live.note('TUTOR SAID: '+t)}},
      user:(t,d)=>{this.ui.user(t);if(d){this.log.push({w:'u',x:t.trim()});this.live&&this.live.note('LEARNER SAID: '+t.trim())}},
      tool:(n,a)=>this.tool(n,a),
      fatal:m=>{this.ui.state('error',m);this.ui.note(m);phoneSay(m,'en');this.fatal=true},
      resumed:(fresh,heard)=>(fresh&&(this.warned=0),!fresh)?L.tell(heard?'[APP] The connection dropped while the learner was answering, so the answer was lost. Ask in a few words to hear it again. Say nothing else.':'[APP] The connection dropped for a moment. Do not mention it. Repeat your last question briefly and wait.',false,true):L.tell(`${this.text()}\n[APP] The connection dropped and is back. You are in the middle of this part. Do not greet again. Last lines:\n${this.log.slice(-6).map(x=>(x.w==='t'?'Tutor: ':'Learner: ')+x.x).join('\n')}\nSay "we are back" in Arabic and go on.`,true),
      offline:(b,quota)=>b?this.goOffline(quota):this.backOnline()});
    L.tell(this.text());
    try{await L.start()}catch(e){this.dropLive();const m=e.name==='NotAllowedError'?'The app is not allowed to use the microphone. Allow it in Chrome under Site settings, then start again.':'The microphone could not start: '+e.message;this.ui.state('error',m);this.ui.note(m)}}
  dropLive(){if(this.live)this.ev=(this.ev||[]).concat(this.live.ev);this.live&&this.live.stop();this.live=null}
  async goOffline(quota){if(this.fallback||this.over||this.paused)return;this.fallback=true;this.live&&this.live.hush();this.ui.state('error',quota?'Free limit reached. Reviewing until it clears.':'No connection. Reviewing until it is back.');
    await say(quota?COMMON[7]:COMMON[6],'en');
    if(!this.fallback||this.over)return;const items=this.l?[...this.l.recall.map(r=>({...r})),...this.due]:this.due;if(!items.length)return;
    this.player=new Player(reviewCues(goodFirst(items)),{onCue:c=>this.ui.show(c),onEnd:()=>{if(this.fallback&&!this.over){this.player.i=0;this.player.play()}}});this.player.play()}
  backOnline(){if(this.fallback){this.fallback=false;this.player&&this.player.pause();this.player=null;stopSound()}}
  match(t){const n=' '+norm(t).trim()+' ';const tail=n.slice(-160);let p=null,at=-1;for(const q of this.phr){if(q.word?q.n.length<3:q.n.length<6)continue;const k=tail.lastIndexOf(' '+q.n+' ');if(k<0)continue;const e=k+q.n.length;if(e>at||(e===at&&q.n.length>p.n.length)){p=q;at=e}}if(p)this.ui.phrase(p.o)}
  async tool(n,a){
    if(n==='log_result'){const id=String(a.id||''),r=['correct','helped','missed'].includes(a.result)?a.result:'helped';this.res[id]=r;await grade(id,r);
      if(r!=='correct'){const w=this.l&&unitOf(this.l).words.find(x=>x.id===id),c=this.l&&this.l.check.find(x=>x.id===id);const s=w?`${id}: ${w.ar} (${w.en})`:c?`${id}: ${c.q} Expected: ${c.expect}`:a.said;if(s&&!this.missed.includes(s))this.missed.push(s)}return'ok'}
    if(n==='save_word'){if(a.arabic)await addPersonal(a.arabic,a.transliteration,a.english);return'saved'}
    if(n==='next_part'){const left=Math.round(this.part.minutes-this.partSec/60);
      if(a.reason!=='learner_asked'&&this.part.kind!=='check'&&this.part.kind!=='wrap'&&this.partSec<this.part.minutes*36)return`Not yet. About ${left} minutes are left in this part. Go deeper with new sentences on the same material, a little harder.`;
      return this.nextPart(false)}
    return'ok'}
  checkResult(){const c=this.l&&this.l.unit_check?this.l.check:null;if(!c||!c.some(x=>this.res[x.id]))return null;const ok=c.filter(x=>this.res[x.id]==='correct').length;return{ok,of:c.length,passed:ok>=unitOf(this.l).pass_score}}
  nextPart(push){
    const was=this.part,cr=was.kind==='check'?this.checkResult():null;let head='';
    if(cr){head=`[APP] Score: ${cr.ok} of ${cr.of}. ${cr.passed?'Passed. Congratulate the learner.':'Not passed yet. Say so kindly and name what to practice.'}\n`;if(cr.passed)S.prog['unit'+this.l.unit]={passed:true,score:cr.ok,at:Date.now()};saveProg()}
    this.i++;const p=this.part;
    if(!p){this.i--;this.closing=true;const t=head+'[APP] The lesson is finished. Say goodbye in one short, warm sentence.';setTimeout(()=>this.waitEnd(),2500);if(push)this.live.tell(t,true);return t}
    if(p.mode==='audio'){this.i--;this.jump(this.i+1);return'ok'}
    this.partSec=0;this.warned=0;this.save();this.ui.part(p.title,this.i,this.parts.length,p.mode);const t=head+this.text();if(push)this.live.tell(t,true);return t}
  async waitEnd(){const t0=Date.now();while(!this.over&&this.live&&Date.now()-t0<25000){await sleep(500);if(this.live&&this.live.idle()&&Date.now()-t0>4000)break}if(!this.over){this.i=this.parts.length;this.finish()}}
  jump(i){this.player&&this.player.pause();this.player=null;stopSound();this.i=i;this.go()}
  skip(){if(this.fatal||!this.part||this.closing)return;this.paused&&this.resume();if(this.part.mode==='audio')return this.jump(this.i+1);if(this.live){this.live.myTurn();this.nextPart(true)}}
  repeat(){if(this.part&&this.part.mode==='audio'||this.fallback)return this.player&&this.player.repeat();this.live&&this.live.again()}
  slower(){if(this.part&&this.part.mode==='audio'||this.fallback)return this.player&&this.player.slower();this.live&&this.live.again(.72)}
  myTurn(){this.live&&this.live.myTurn()}
  type(t){if(this.live&&t){this.log.push({w:'u',x:t});this.ui.user(t);this.live.tell(t)}}
  pause(){if(this.paused||this.over)return;this.paused=true;this.player&&this.player.pause();this.live&&this.live.pause();this.save();this.ui.state('paused')}
  async resume(){if(!this.paused||this.over)return;this.paused=false;if(this.player&&(this.part.mode==='audio'||this.fallback))this.player.play();else if(this.live){try{const L=this.live;await L.resume();if(!L.queue.length)L.tell('[APP] The learner paused and is back. Say one short welcome and repeat your last question.')}catch{this.dropLive();await this.openLive()}}}
  save(){if(this.l&&this.mode==='lesson'){const p=S.prog[this.l.id]=S.prog[this.l.id]||{};p.at=this.i;p.sec=(p.sec||0);saveProg()}}
  async finish(early){if(this.over)return;this.over=true;clearInterval(this.t);this.player&&this.player.pause();stopSound();this.dropLive();
    const cr=this.checkResult(),full=this.i>=this.parts.length,l=this.l;
    if(cr&&cr.passed&&!(S.prog['unit'+l.unit]||{}).passed)S.prog['unit'+l.unit]={passed:true,score:cr.ok,at:Date.now()};
    if(l&&this.mode==='lesson'){const p=S.prog[l.id];if(full&&this.key&&!(cr&&!cr.passed)){p.done=Date.now();p.at=0}else if(full&&cr)p.at=0;else p.at=Math.min(this.i,this.parts.length-1)}
    await saveProg();const v=Object.values(this.res);
    const s={id:Date.now(),lesson:l?l.id:null,title:this.mode==='free'?(l?`Conversation on lesson ${l.n}: ${l.title.en}`:'Free conversation'):this.mode==='check'?'Unit check':`Lesson ${l.n}: ${l.title.en}`,sec:this.sec,full:full||this.mode==='free',check:cr,correct:v.filter(x=>x==='correct').length,helped:v.filter(x=>x==='helped').length,wrong:v.filter(x=>x==='missed').length,missed:this.missed,log:this.log,ev:this.ev||[]};
    if(this.sec>20)await put('sessions',s);this.ui.end(s)}
}
function phrases(l){const a=[],add=(o,word)=>o&&o.ar&&a.push({n:norm(o.ar).trim(),o,word});
  l.dialogue.lines.forEach(x=>{add(x);const p=x.ar.split(/[.؟!]\s*/).filter(Boolean),t=x.tr.split(/[.?!]\s*/).filter(Boolean);if(p.length>1&&p.length===t.length)p.forEach((q,i)=>add({ar:q,tr:t[i],en:x.en}))});
  l.recall.forEach(x=>add(x));l.starters.forEach(x=>add(x));l.grammar.examples.forEach(x=>add(x));l.drills.forEach(d=>d.items.forEach(x=>add({ar:x.ar,tr:x.tr,en:/[\u0621-\u064a]/.test(x.cue)?'':x.cue})));l.role_plays.forEach(r=>{add(r.starter);add(r.twist)});
  [...l.new_words,...l.review_words].forEach(w=>{add(w.example);w.ar.split('/').forEach((x,i)=>add({ar:x.trim(),tr:(w.tr.split('/')[i]||w.tr).trim(),en:w.en},true))});return a}
