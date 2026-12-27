// Shared state for the statically translated routines. Program addresses
// select JS functions only. There is no instruction reader or bytecode loop.
class GameRuntime {
 constructor(opts){
  this.opts=opts;this.cpu=this;this.mem=new Uint8Array(65536);
  this.state=new GameState(this);
  this.REG_PC=gameEntry.start;this.REG_ACC=this.REG_X=this.REG_Y=0;
  this.sp=253;this.restore(36);this.cycles=0;this.dots=0;this.fpsFrameCount=0;
  this.buttons=0;this.shift=0;this.strobe=false;this.pending=false;
  this.mmap=new TileBanks();this.ppu=new GameDisplay(this);this.sound=new GameSound(opts);
 }
 nz(x){x&=255;this.z=+(x===0);this.n=x>>7;return x}
 bit(x){this.n=x>>7;this.v=x>>6&1;this.z=+(!(x&this.REG_ACC))}
 compare(a,b){this.F_CARRY=+(a>=b);this.nz(a-b)}
 add(b){
  const a=this.REG_ACC,r=a+b+this.F_CARRY;
  this.F_CARRY=r>>8;this.v=(~(a^b)&(a^r))>>7&1;this.REG_ACC=this.nz(r)
 }
 status(){return this.F_CARRY|this.z<<1|this.i<<2|this.d<<3|32|this.v<<6|this.n<<7}
 restore(p){this.F_CARRY=p&1;this.z=p>>1&1;this.i=p>>2&1;this.d=p>>3&1;this.v=p>>6&1;this.n=p>>7}
 push(x){this.mem[256+this.sp]=x;this.sp=(this.sp-1)&255}
 pop(){this.sp=(this.sp+1)&255;return this.mem[256+this.sp]}
 push16(x){this.push(x>>8);this.push(x)}
 pop16(){return this.pop()|this.pop()<<8}
 ptr(a){return this.read(a)|this.read((a&65280)|((a+1)&255))<<8}
 buttonDown(port,k){this.buttons|=1<<k}
 buttonUp(port,k){this.buttons&=~(1<<k)}
 read(a){
  if(a<8192)return this.mem[a&2047];
  if(a>=32768)return resources[16+((a>=49152?15:this.mmap.prgBank)<<14)+(a&16383)];
  if(a<16384)return this.ppu.read(a&7);
  if(a===0x4016){
   if(this.strobe)return 64|(this.buttons&1);
   const b=this.shift&1;this.shift=(this.shift>>1)|128;return 64|b
  }
  if(a===0x4017)return 64;
  if(a===0x4015)return this.sound.enabled;
  return this.mem[a]
 }
 write(a,x){
  x&=255;
  if(a<8192){this.mem[a&2047]=x;return}
  if(a>=32768){this.mmap.write(a,x);return}
  if(a<16384){this.ppu.write(a&7,x);return}
  if(a===0x4014){
   for(let j=0;j<256;j++)this.ppu.oam[(this.ppu.oa+j)&255]=this.read((x<<8)+j);
   this.cycles+=513+(this.cycles&1);return
  }
  if(a===0x4016){this.strobe=!!(x&1);this.shift=this.buttons;return}
  if(a<0x4018){this.sound.advance(this.cycles);this.sound.write(a-16384,x);return}
  if(this.mem[a]!==x){this.mem[a]=x;if(a>=24576)this.opts.onBatteryRamWrite?.()}
 }
 step(){
  if(this.pending){
   this.pending=false;this.push16(this.REG_PC);this.push(this.status());this.i=1;
   this.REG_PC=gameEntry.interrupt;this.cycles+=7
  }
  if(this.gameSites?.[this.REG_PC])this.observeGame();
  const pc=this.REG_PC,bank=pc>=49152?15:this.mmap.prgBank;
  const fn=pc>=32768&&routines[bank][pc&16383];
  if(!fn)throw Error('Missing ASM entry '+bank+':$'+pc.toString(16));
  fn(this)
 }
 frame(){
  for(let line=0;line<262;line++){
   this.ppu.scan(line);
   this.dots+=341;
   while(this.cycles*3<this.dots){
    this.step();
    // Batch only complete spins before the next scanline or interrupt.
    if(!this.ppu.skipDisplay||this.pending)continue;
    const pc=this.REG_PC;
    let cost=0;
    if((pc===0xc156||pc===0xc710)&&!this.mem[38])cost=pc===0xc156?8:6;
    else if((pc===0x8816||pc===0x880f)&&this.mmap.prgBank===5&&
      !!(this.ppu.status&64)===(pc===0x880f))cost=9;
    if(cost){
     const count=Math.floor((this.dots-3*this.cycles)/(3*cost));
     if(count>0){
      this.REG_ACC=this.nz(cost===9?this.ppu.read(2)&64:0);
      this.cycles+=count*cost
     }
    }
   }
  }
  this.sound.advance(this.cycles);this.fpsFrameCount++;
  if(!this.ppu.skipDisplay)this.opts.onFrame(this.ppu.pixels)
 }
 // Separate wall-clock audio driver. Invoke bank 14 with a JS return sentinel.
 playTick(){
  this.REG_PC=32768;this.push16(0x302);this.dots+=89342;
  while(this.REG_PC!==0x303&&this.cycles*3<this.dots)this.step();
  if(this.REG_PC!==0x303)throw Error('Sound routine exceeded frame budget');
  this.cycles=Math.ceil(this.dots/3);this.sound.advance(this.cycles)
 }
}
