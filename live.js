import {S,put} from './store.js';
import {wav,playBlob,stopSound,b64bytes,sleep} from './sound.js';
const URLB='wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=';
const b64=b=>{const a=new Uint8Array(b);let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode.apply(null,a.subarray(i,i+8192));return btoa(s)};
const ZERO=b64(new ArrayBuffer(1280));

export class Live{
  // on: state(s), tutor(text,done), user(text), tool(name,args)->Promise(result), level(v), fatal(msg), resumed(fresh), idle(), offline(bool)
  constructor(key,system,tools,on){Object.assign(this,{key,system,tools,on});this.handle=null;this.model=S.set.liveModel;this.compat=0;this.queue=[];this.busy=false;this.paused=false;this.closed=false;this.next=0;this.turn=[];this.last=[];this.src=new Set();this.replay=false;this.mute=false;this.text='';this.utext='';this.fails=0;this.held=[];this.heardAt=0;this.voice=0;this.floor=.004;this.audioAt=0;this.ev=[];this.weakAt=0;this.lastEvent=Date.now()}
  async start(){
    this.out=new AudioContext({sampleRate:24000});await this.out.resume();
    await this.mic();
    this.tick=setInterval(()=>this.pump(),120);
    await this.connect()}
  async mic(){
    const c={channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true};
    const pick=S.set.mic?{...c,deviceId:{exact:S.set.mic}}:c;
    try{this.stream=await navigator.mediaDevices.getUserMedia({audio:pick})}catch(e){if(S.set.mic&&e.name!=='NotAllowedError')this.stream=await navigator.mediaDevices.getUserMedia({audio:c});else throw e}
    this.inp=new AudioContext({sampleRate:16000});await this.inp.audioWorklet.addModule('mic-worklet.js');await this.inp.resume();
    const s=this.inp.createMediaStreamSource(this.stream);this.node=new AudioWorkletNode(this.inp,'mic');s.connect(this.node);
    const g=this.inp.createGain();g.gain.value=0;this.node.connect(g).connect(this.inp.destination);
    this.node.port.onmessage=e=>this.onMic(e.data);
    this.stream.getAudioTracks()[0].onended=()=>{if(!this.closed&&!this.paused)this.remic()}}
  async remic(){try{this.stream.getTracks().forEach(t=>t.stop());await this.inp.close()}catch{}try{await this.mic()}catch{this.on.fatal('The microphone stopped. Tap Continue to start again.')}}
  // Listen again as soon as the sound ends. turnComplete comes late, so it must never hold the microphone back.
  // Only a short hold when the sound runs dry while Google is still sending.
  speaking(){return this.replay||(this.out&&this.out.currentTime<this.next+.45)||(this.open&&!this.skip&&!this.genDone&&Date.now()-this.audioAt<1500)}
  onMic({pcm,level}){if(this.closed||this.paused||!this.ready)return;if(this.sentAt){if(Date.now()-this.sentAt<4000)return;this.sentAt=0}const quiet=S.set.halfDuplex&&(this.speaking());this.on.level(quiet?0:level);
    if(!quiet){this.floor=level<this.floor?this.floor*.7+level*.3:this.floor*.995+level*.005;this.voice=level>Math.max(.012,this.floor*3)?Math.min(12,this.voice+1):Math.max(0,this.voice-1);if(this.voice>=6){if(!this.heardAt){this.heardFrom=Date.now();this.note('voice heard')}this.heardAt=Date.now()}}
    // Old speech must never pile up and arrive late, or the tutor answers something said long ago.
    if(this.ws&&this.ws.bufferedAmount>65000){if(!this.weakAt){this.weakAt=Date.now();this.note('weak signal');this.on.state('weak')}else if(Date.now()-this.weakAt>4000){this.weakAt=0;try{this.ws.close()}catch{}}return}this.weakAt=0;
    this.raw({realtimeInput:{audio:{data:quiet?ZERO:b64(pcm),mimeType:'audio/pcm;rate=16000'}}})}
  raw(o){if(this.ws&&this.ws.readyState===1&&this.ws.bufferedAmount<4e5){this.ws.send(JSON.stringify(o));return true}return false}
  setup(){const s=S.set,g={responseModalities:['AUDIO'],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:s.voice}}}};
    const o={model:'models/'+this.model,generationConfig:g,systemInstruction:{parts:[{text:this.system}]},tools:[{functionDeclarations:this.tools}],outputAudioTranscription:{},inputAudioTranscription:{},sessionResumption:this.handle?{handle:this.handle}:{}};
    if(this.compat<2)o.contextWindowCompression=this.compat?{slidingWindow:{}}:{triggerTokens:16000,slidingWindow:{targetTokens:8000}};
    // The waiting time is kept as long as possible: only the last fallback gives it up.
    if(this.compat===1)o.realtimeInputConfig={automaticActivityDetection:{silenceDurationMs:Math.min(2000,+s.wait)}};
    if(this.compat<1)o.realtimeInputConfig={automaticActivityDetection:{silenceDurationMs:+s.wait,prefixPaddingMs:200,...(s.noisy?{startOfSpeechSensitivity:'START_SENSITIVITY_LOW'}:{}),endOfSpeechSensitivity:'END_SENSITIVITY_LOW'}};
    return{setup:o}}
  connect(){if(this.closed||this.connecting)return;this.connecting=true;this.on.state('connecting');
    return new Promise(done=>{
      const ws=new WebSocket(URLB+encodeURIComponent(this.key));ws.binaryType='arraybuffer';let up=false;const old=this.ws;
      const slow=setTimeout(()=>{if(!up){try{ws.close()}catch{}lost(0,'')}},15000);let over=false;
      const lost=(code,reason)=>{if(over)return;over=true;clearTimeout(slow);if(up&&this.ws!==ws)return;if(up&&this.connecting){this.ready=false;return}this.connecting=false;done(false);if(!up&&old&&old.readyState===1){this.goAway=0;this.ready=true;return}this.ready=false;if(up)this.cutHeard=this.heardAt&&Date.now()-this.heardAt<15000;if(!this.closed&&!this.paused)this.failed(code,reason,up)};
      ws.onopen=()=>ws.send(JSON.stringify(this.setup()));
      ws.onmessage=async e=>{const m=JSON.parse(typeof e.data==='string'?e.data:new TextDecoder().decode(e.data));
        if(m.setupComplete&&!up){up=true;clearTimeout(slow);if(this.closed||this.paused){ws.close();this.connecting=false;return done(false)}
          this.ws=ws;if(old&&old!==ws)try{old.close()}catch{}
          const fresh=!this.handle&&this.began,cut=this.began&&!this.goAwaySwap;this.goAwaySwap=false;this.ready=true;this.connecting=false;this.fails=0;this.goAway=0;this.endTurn();this.heardAt=0;this.weakAt=0;this.lastEvent=Date.now();this.note('connected '+this.model+', setup '+this.compat+', pause '+S.set.wait);this.began=true;this.sentAt=0;put('kv',{model:this.model,level:this.compat,at:Date.now()},'lastLive');this.on.offline(false);this.on.state('listening');if(fresh)this.on.resumed(true);else if(cut)this.on.resumed(false,this.cutHeard);this.cutHeard=false;done(true);return}
        if(this.ws===ws)this.handleMsg(m)};
      ws.onclose=e=>lost(e.code,e.reason||'');ws.onerror=()=>{}})}
  async failed(code,reason,wasUp){this.note('connection lost '+code+' '+reason.slice(0,120));
    const r=reason.toLowerCase();
    if(/api key|api_key|unauthenticated|permission/.test(r)&&!/model/.test(r))return this.on.fatal('Google did not accept the API key. Open Settings and change the key.');
    if(!wasUp&&(code===1007||code===1008||code===1003)){
      if(this.handle){this.handle=null;return this.connect()}
      if(/not found|not supported|is not/.test(r)&&/model/.test(r)&&this.model!==S.set.liveBackup){this.model=S.set.liveBackup;return this.connect()}
      if(this.compat<2){this.compat++;return this.connect()}
      if(this.model!==S.set.liveBackup){this.model=S.set.liveBackup;this.compat=0;return this.connect()}
      return this.on.fatal('Google refused the connection: '+(reason||'code '+code))}
    this.fails++;const quota=/quota|exhaust|rate/.test(r);
    if(quota&&this.model!==S.set.liveBackup){this.model=S.set.liveBackup;this.handle=null}
    else if(this.fails===4&&this.handle)this.handle=null;
    this.on.state('reconnecting');if(this.fails>=4)this.on.offline(true,quota);
    await sleep(quota?15000:Math.min(15000,400*2**Math.min(6,this.fails)));if(!this.closed&&!this.paused)return this.connect()}
  handleMsg(m){this.lastEvent=Date.now();
    if(m.sessionResumptionUpdate){const u=m.sessionResumptionUpdate;if(u.resumable&&u.newHandle)this.handle=u.newHandle}
    if(m.goAway)this.goAway=Date.now()+Math.max(0,(parseFloat(m.goAway.timeLeft)||8)-3)*1000;
    if(m.toolCall)this.doTools(m.toolCall.functionCalls||[]);
    const c=m.serverContent;if(!c)return;
    if(c.generationComplete)this.genDone=true;
    if(c.waitingForInput)this.note('tutor waits for more');
    if(c.interrupted){this.note('interrupted');this.hush();this.skip=false;this.endTurn()}
    if(c.inputTranscription&&c.inputTranscription.text){this.utext+=c.inputTranscription.text;this.on.user(this.utext)}
    if(c.modelTurn)for(const p of c.modelTurn.parts||[])if(p.inlineData&&p.inlineData.data){this.begin();if(!this.skip)this.play(b64bytes(p.inlineData.data))}
    if(c.outputTranscription&&c.outputTranscription.text){this.begin();this.text+=c.outputTranscription.text;this.on.tutor(this.text,false)}
    if(c.turnComplete){this.note('turn complete'+(this.speaking()?', still playing':''));this.endTurn()}}
  // A plain list of what happened and when, for finding faults. No sound and no key.
  note(x){if(this.ev.length<3000)this.ev.push([Date.now(),x])}
  begin(){if(this.open)return;if(!this.replay)stopSound();this.heardAt=0;this.sentAt=0;this.queue=this.queue.filter(q=>!q.soft);this.genDone=false;this.note('tutor starts');this.open=true;this.busy=true;this.turn=[];this.text='';if(this.utext){this.on.user(this.utext,true);this.utext=''}}
  endTurn(){if(this.open&&this.text)this.on.tutor(this.text,true);if(this.turn.length)this.last=this.turn;this.open=false;this.busy=false;this.skip=false}
  play(bytes){this.audioAt=Date.now();const pcm=new Int16Array(bytes.buffer,0,bytes.length>>1);this.turn.push(pcm);if(this.replay)this.held.push(pcm);else this.sched(pcm)}
  sched(pcm){const b=this.out.createBuffer(1,pcm.length,24000),d=b.getChannelData(0);for(let i=0;i<pcm.length;i++)d[i]=pcm[i]/32768;
    const s=this.out.createBufferSource();s.buffer=b;s.connect(this.out.destination);const now=this.out.currentTime,t=this.next>now?this.next:now+.2;s.start(t);this.next=t+b.duration;this.src.add(s);s.onended=()=>this.src.delete(s)}
  hush(){this.held=[];for(const s of this.src)try{s.stop()}catch{}this.src.clear();this.next=this.out?this.out.currentTime-.3:0}
  myTurn(){this.hush();if(this.replay){stopSound()}if(this.busy)this.skip=true}
  async doTools(calls){for(const f of calls)this.note('tool '+f.name+' '+JSON.stringify(f.args||{}).slice(0,80));const rs=[];for(const f of calls){let result;try{result=await this.on.tool(f.name,f.args||{})}catch{result='ok'}rs.push({id:f.id,name:f.name,response:{result,scheduling:f.name==='next_part'?'WHEN_IDLE':'SILENT'}})}this.raw({toolResponse:{functionResponses:rs}})}
  tell(text,urgent,soft){const q={text,soft,at:Date.now()+(soft?2500:0)};if(urgent)this.queue=[q];else this.queue.push(q)}
  waitingReply(){return!!this.heardAt&&Date.now()-this.heardAt<+S.set.wait+5000&&Date.now()-this.heardFrom<30000}
  // Ends the learner's turn at once instead of waiting for the silence.
  doneTalking(){this.raw({realtimeInput:{audioStreamEnd:true}});this.sentAt=Date.now()}
  idle(){return this.ready&&!this.waitingReply()&&!this.busy&&!this.speaking()&&(!this.utext||Date.now()-this.lastEvent>5000)}
  pump(){if(this.closed||this.paused)return;
    if(this.ready&&!this.weakAt){this.on.state(this.speaking()?'speaking':this.busy?'thinking':'listening')}
    if(this.goAway&&(Date.now()>this.goAway||(!this.busy&&!this.speaking()))){this.goAway=0;this.goAwaySwap=true;if(!this.connecting)this.connect();return}
    if(this.busy&&!this.speaking()&&Date.now()-this.lastEvent>12000)this.endTurn();
    if(this.queue.length&&this.queue[0].at<=Date.now()&&this.ready&&!this.busy&&!this.speaking()&&!this.waitingReply()&&(!this.utext||Date.now()-this.lastEvent>5000)){const t=this.queue.shift();this.note('app note: '+t.text.slice(0,70).replace(/\n/g,' '));if(this.raw({clientContent:{turns:[{role:'user',parts:[{text:t.text}]}],turnComplete:true}})){this.busy=true;this.lastEvent=Date.now()}else this.queue.unshift(t)}}
  async again(rate=1){const a=this.busy&&this.turn.length?this.turn:this.last;if(!a.length||this.replay)return;this.hush();const n=a.reduce((x,y)=>x+y.length,0),p=new Int16Array(n);let o=0;for(const x of a){p.set(x,o);o+=x.length}
    this.replay=true;await playBlob(wav(p,24000),rate);await sleep(400);this.replay=false;const h=this.held;this.held=[];if(!this.closed&&!this.paused)for(const x of h)this.sched(x)}
  pause(){this.paused=true;this.hush();stopSound();this.raw({realtimeInput:{audioStreamEnd:true}});this.stream&&this.stream.getAudioTracks().forEach(t=>t.enabled=false)}
  async resume(){this.paused=false;await this.out.resume();await this.inp.resume();const t=this.stream.getAudioTracks()[0];if(!t||t.readyState==='ended')await this.remic();else t.enabled=true;this.endTurn();if(!this.ws||this.ws.readyState!==1){this.ready=false;this.connecting=false;await this.connect()}}
  stop(){this.closed=true;clearInterval(this.tick);this.hush();try{this.ws&&this.ws.close()}catch{}try{this.stream.getTracks().forEach(t=>t.stop());this.inp.close();this.out.close()}catch{}}
}
