// MMC4 bank selection and pattern latches shared by background and sprites.
class TileBanks {
 constructor(){
  this.prgBank=0;this.latch0=this.latch1=254;this.horizontal=false;
  this.chrBankFD0=this.chrBankFE0=this.chrBankFD1=this.chrBankFE1=0
 }
 write(a,v){
  switch(a>>12){
   case 10:this.prgBank=v&15;break;
   case 11:this.chrBankFD0=v&31;break;
   case 12:this.chrBankFE0=v&31;break;
   case 13:this.chrBankFD1=v&31;break;
   case 14:this.chrBankFE1=v&31;break;
   case 15:this.horizontal=!!(v&1)
  }
 }
 pattern(a){
  const b=a&4096?(this.latch1===253?this.chrBankFD1:this.chrBankFE1):(this.latch0===253?this.chrBankFD0:this.chrBankFE0);
  const val=resources[262160+(b<<12)+(a&4095)];
  const match=a&4088;
  if(match===0xfd8||match===0xfe8){
   if(a&4096)this.latch1=match>>4;else this.latch0=match>>4
  }
  return val
 }
}
class GameDisplay {
 constructor(game){
  this.nes=game;this.map=game.mmap;
  this.ram=new Uint8Array(2048);this.colors=new Uint8Array(32);this.oam=new Uint8Array(256);
  this.pixels=new Uint32Array(61440);this.pixColors=new Uint32Array(32);
  this.cover=new Uint8Array(256);this.used=new Uint8Array(256);
  this.ctrl=this.mask=this.oa=this.v=this.t=this.status=this.fineX=this.buf=this.bus=0;
  this.line=261;this.second=false;this.skipDisplay=false;
  this.palette=new Uint32Array(64);
  for(let i=0;i<64;i++){
   const level=i>>4,h=i&15,l=[64,105,166,210][level],a=(h-1)*Math.PI/6-.24;
   const channel=phase=>h>=14?0:h===13?[0,0,60,148][level]:h===0?[102,174,255,255][level]:Math.min(255,Math.max(0,Math.round(l+83*Math.cos(a-phase))));
   this.palette[i]=channel(3.9)|(channel(1.8)<<8)|(channel(0)<<16)
  }
 }
 index(a){return (a&1023)|((this.map.horizontal?a>>1:a)&1024)}
 color(a){return (a&19)===16?a&15:a&31}
 get(a){return a<8192?this.map.pattern(a):a<16128?this.ram[this.index(a)]:this.colors[this.color(a)]}
 increment(){this.v=(this.v+(this.ctrl&4?32:1))&32767}
 read(r){
  if(r===2){
   this.bus=this.status|(this.bus&31);this.status&=127;this.second=false
  }else if(r===4)this.bus=this.oam[this.oa];
  else if(r===7){
   const a=this.v&16383;this.bus=a>=16128?this.get(a):this.buf;
   this.buf=this.get(a>=16128?a-4096:a);this.increment()
  }
  return this.bus
 }
 write(r,x){
  this.bus=x;
  switch(r){
   case 0:
    if(x&128&&!(this.ctrl&128)&&this.status&128)this.nes.pending=true;
    this.ctrl=x;this.t=(this.t&~3072)|((x&3)<<10);break;
   case 1:this.mask=x;break;
   case 3:this.oa=x;break;
   case 4:this.oam[this.oa]=x;this.oa=(this.oa+1)&255;break;
   case 5:
    if(this.second)this.t=(this.t&0xc1f)|((x&248)<<2)|((x&7)<<12);
    else{this.t=(this.t&~31)|(x>>3);this.fineX=x&7}
    this.second=!this.second;break;
   case 6:
    if(this.second)this.v=this.t=(this.t&32512)|x;
    else this.t=(this.t&255)|((x&63)<<8);
    this.second=!this.second;break;
   case 7:{
    const a=this.v&16383;
    if(a>=16128)this.colors[this.color(a)]=x&63;
    else if(a>=8192)this.ram[this.index(a)]=x;
    this.increment()
   }
  }
 }
 scan(y){
  this.line=y;
  if(y===241){this.status|=128;if(this.ctrl&128)this.nes.pending=true;return}
  if(y===261){this.status=0;if(this.mask&24)this.v=this.t;return}
  if(y>=240)return;
  const base=y*256,p=this.pixels,paint=!this.skipDisplay;
  if(paint)for(let j=0;j<32;j++)this.pixColors[j]=this.palette[this.colors[j]&(this.mask&1?48:63)];
  if(paint)p.fill(this.indexed?0:this.pixColors[0],base,base+256);
  if(!(this.mask&24))return;
  this.f_bgVisibility=this.mask&8;this.f_bgPatternTable=this.ctrl>>4&1;
  // Hidden rows need pixel coverage only for a potential sprite-zero hit.
  const hit=!paint&&(this.mask&24)===24&&!(this.status&64)&&
    y>this.oam[0]&&y<=this.oam[0]+(this.ctrl&32?16:8);
  if(paint||hit){this.cover.fill(0);this.used.fill(0)}
  let v=this.v=(this.v&~1055)|(this.t&1055);
  const capture=this.nes.opts.captureText;
  for(let i=0;i<33;i++){
   const tile=this.get(8192|(v&4095)),x=i*8-this.fineX;
   if(!paint&&!hit&&!capture){
    if(tile===253||tile===254){
     if(this.f_bgPatternTable)this.map.latch1=tile;else this.map.latch0=tile
    }
    v=(v&31)===31?(v&~31)^1024:v+1;
    continue
   }
   const attr=this.get(0x23c0|(v&3072)|((v>>4)&56)|((v>>2)&7))>>(((v>>4)&4)|(v&2))&3;
   const a=(this.f_bgPatternTable<<12)|(tile<<4)|(v>>12&7);
   if(capture)capture(this,i*8-15,v,tile,attr);
   const lo=this.map.pattern(a),hi=this.map.pattern(a+8);
   if(this.mask&8)for(let k=0;k<8;k++){
    const pos=x+k;
    if(pos<0||pos>=256||(pos<8&&!(this.mask&2)))continue;
    const c=((lo>>(7-k))&1)|((hi>>(7-k)&1)<<1);
    if(c){this.cover[pos]=1;if(paint)p[base+pos]=this.indexed?(attr<<2)+c:this.pixColors[(attr<<2)+c]}
   }
   v=(v&31)===31?(v&~31)^1024:v+1
  }
  if(this.mask&16)this.sprites(y,base,paint,hit);
  if((this.v&28672)!==28672)this.v+=4096;
  else{
   this.v&=4095;const row=this.v>>5&31;
   if(row===29)this.v^=2048;
   this.v=(this.v&~992)|((row===29||row===31?0:row+1)<<5)
  }
 }
 sprites(y,base,paint,hit){
  const h=this.ctrl&32?16:8,m=this.oam;
  let count=0;
  for(let j=0;j<256;j+=4){
   let r=y-m[j]-1;if(r<0||r>=h)continue;
   if(++count>8){this.status|=32;break}
   const flags=m[j+2],id=m[j+1];
   if(flags&128)r=h-r-1;
   const a=(h===16?((id&1)<<12)|((id&254)<<4)|((r&8)<<1):((this.ctrl&8)<<9)|(id<<4))+(r&7);
   const lo=this.map.pattern(a),hi=this.map.pattern(a+8);
   if(!paint&&(!hit||j))continue;
   for(let k=0;k<8;k++){
    const x=m[j+3]+k,b=flags&64?k:7-k;
    if(x>=256||this.used[x]||(x<8&&!(this.mask&4)))continue;
    const c=(lo>>b&1)|((hi>>b&1)<<1);if(!c)continue;
    if(!j&&x!==255&&this.cover[x])this.status|=64;
    this.used[x]=1;
    if(paint&&(!(flags&32)||!this.cover[x]))this.pixels[base+x]=this.indexed?16+4*(flags&3)+c:this.pixColors[16+4*(flags&3)+c]
   }
  }
 }
}
