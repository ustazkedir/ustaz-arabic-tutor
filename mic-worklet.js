class Mic extends AudioWorkletProcessor{
  constructor(){super();this.b=new Int16Array(640);this.n=0;this.s=0}
  process(i){const c=i[0][0];if(!c)return true;
    for(let k=0;k<c.length;k++){const v=Math.max(-1,Math.min(1,c[k]));this.s+=v*v;this.b[this.n++]=v*32767;
      if(this.n===640){const o=this.b.slice();this.port.postMessage({pcm:o.buffer,level:Math.sqrt(this.s/640)},[o.buffer]);this.n=0;this.s=0}}
    return true}
}
registerProcessor('mic',Mic);
