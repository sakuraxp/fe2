// Register-driven audio output. The translated bank 14 supplies the events.
class GameSound {
 constructor(opts){
  this.opts=opts;this.reg=new Uint8Array(24);this.enabled=0;this.clock=0;this.quarter=0;this.seq=0;
  this.phase=new Float64Array(4);this.length=new Uint8Array(4);this.env=new Uint8Array(4);
  this.div=new Uint8Array(4);this.sweep=new Uint8Array(2);
  this.noise=1;this.linear=0;this.reload=false;this.dc=0;
  this.periods=[4,8,16,32,64,96,128,160,202,254,380,508,762,1016,2034,4068];
  this.lengths=[10,254,20,2,40,4,80,6,160,8,60,10,14,12,26,14,12,16,24,18,48,20,96,22,192,24,72,26,16,28,32,30]
 }
 copy(other){
  for(const k of ['reg','phase','length','env','div','sweep'])this[k].set(other[k]);
  for(const k of ['enabled','noise','linear','reload','dc','quarter','seq'])this[k]=other[k]
 }
 write(i,v){
  this.reg[i]=v;
  if(i===21){
   this.enabled=v&15;
   for(let j=0;j<4;j++)if(!(v>>j&1))this.length[j]=0
  }
  if(i<16&&(i&3)===3){
   const j=i>>2;
   if(this.enabled>>j&1)this.length[j]=this.lengths[v>>3];
   this.env[j]=15;this.div[j]=this.reg[i-3]&15;
   if(j===2)this.reload=true;else if(j<2)this.phase[j]=0
  }
 }
 tick(){
  this.seq++;
  if(this.reload)this.linear=this.reg[8]&127;else if(this.linear)this.linear--;
  if(!(this.reg[8]&128))this.reload=false;
  for(let j=0;j<4;j++){
   const k=j*4,r=this.reg[k];
   if(this.seq&1&&this.length[j]&&!(r&(j===2?128:32)))this.length[j]--;
   if(this.div[j])this.div[j]--;
   else{this.div[j]=r&15;if(this.env[j])this.env[j]--;else if(r&32)this.env[j]=15}
   if(j<2&&this.seq&1){
    const s=this.reg[k+1];
    if(this.sweep[j])this.sweep[j]--;
    else{
     this.sweep[j]=s>>4&7;
     if(s&128&&s&7){
      const t=this.reg[k+2]|(this.reg[k+3]&7)<<8,d=t>>(s&7),v=t+(s&8?-d-1+j:d);
      if(v>=8&&v<2048){this.reg[k+2]=v;this.reg[k+3]=v>>8}
     }
    }
   }
  }
 }
 advance(cycles){
  const send=this.opts.onAudioSample;
  if(!send){this.clock=cycles;return}
  const step=1789773/this.opts.sampleRate,r=this.reg;
  while(this.clock<cycles){
   this.clock+=step;this.quarter+=240;
   if(this.quarter>=this.opts.sampleRate){this.quarter-=this.opts.sampleRate;this.tick()}
   let mix=0;
   for(let j=0;j<4;j++){
    if(!this.length[j])continue;
    const k=j*4,v=r[k]&16?r[k]&15:this.env[j];
    if(j===3){
     this.phase[j]+=step/this.periods[r[14]&15];
     while(this.phase[j]>=1){
      this.phase[j]--;const b=(this.noise^(this.noise>>(r[14]&128?6:1)))&1;
      this.noise=this.noise>>1|b<<14
     }
     if(!(this.noise&1))mix+=v*.005
    }else{
     const t=r[k+2]|(r[k+3]&7)<<8;
     if(t<(j===2?2:8)||j===2&&!this.linear)continue;
     this.phase[j]=(this.phase[j]+step/((j===2?32:16)*(1+t)))%1;
     if(j===2)mix+=Math.abs(this.phase[j]-.5)*.30;
     else if(this.phase[j]<[.125,.25,.5,.75][r[k]>>6])mix+=v*.008
    }
   }
   this.dc+=(mix-this.dc)*.006;send(mix-this.dc,mix-this.dc)
  }
 }
}
