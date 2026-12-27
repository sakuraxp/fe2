class BattleUnit {
 constructor(mem,address){this.record=mem.subarray(address,address+21);this.address=address}
 get id(){return this.record[0]}
 get job(){return this.record[1]}
 get maxHP(){return this.record[3]}
 get item(){return this.record[11]}
 get movement(){return this.record[13]+(this.item===56?5:0)}
 get hp(){return this.record[14]}
 get ground(){return this.record[15]}
 get row(){return this.record[16]}
 get col(){return this.record[17]}
 get cell(){return this.row*32+this.col}
 get active(){return !!this.id&&this.hp>0&&this.record[18]<240}
}
class CampaignState {
 constructor(runtime){
  this.runtime=runtime;this.mem=runtime.mem;
  const team=base=>Array.from({length:20},(_,i)=>new BattleUnit(this.mem,base+21*i));
  this.allies=team(0x67ae);this.enemies=team(0x6953);
  this.units=new Map([...this.allies,...this.enemies].map(u=>[u.address,u]));
  this.options=this.mem.subarray(0x7442,0x7445);
  this.soundRequests=this.mem.subarray(0x6d0,0x6dc)
 }
 *deployed(side){
  for(const unit of side){if(!unit.id)break;if(unit.active)yield unit}
 }
 get activeUnit(){return this.units.get(this.runtime.ptr(0xa3))}
 get inBattle(){return this.scene===12}
 get onWorldMap(){return this.scene===13}
 get hasParty(){return !!this.firstPartySize}
 get cameraX(){return 16*this.cameraCol+(this.scrollX&15)}
 get cameraY(){return 16*this.cameraRow+(this.scrollY&15)}
 get canIssueOrders(){return this.inBattle&&!this.enemyPhase&&!this.autoMode}
 // L0FC34C consumes the caller's return address as a table pointer.
 // Keep its scratch values for routines that reuse them after dispatch.
 selectEvent(index){
  const s=this.runtime,base=s.pop16(),first=(index*2+1)&255,second=(first+1)&255;
  this.mem[20]=s.REG_X;this.mem[21]=s.REG_Y;
  const low=s.read((base+first)&65535),high=s.read((base+second)&65535);
  this.mem[18]=low;this.mem[19]=high;
  s.REG_ACC=high;s.F_CARRY=index>>7;s.nz(s.REG_Y);
  s.cycles+=57+Number((base&255)+first>255)+Number((base&255)+second>255);
  return low|(high<<8)
 }
 // Two additive random streams. Finish only whole iterations before
 // the scanline boundary, including the shorter final branch.
 advanceRandom(remaining,lowStep,highStep,done){
  const s=this.runtime;
  do{
   this.randomLow+=lowStep;
   const prev=this.randomHigh,sum=prev+highStep;
   this.randomHigh=sum;s.REG_ACC=sum&255;
   s.F_CARRY=sum>>8;s.v=(~(prev^highStep)&(prev^sum))>>7&1;
   s.REG_X=s.nz(--remaining);
   s.cycles+=s.REG_X?25:24;
   if(!s.REG_X){s.REG_PC=done;break}
  }while((s.cycles+25)*3<=s.dots)
 }
 tile(r,c){return this.runtime.read(this.runtime.ptr(battleTables.rows+2*r)+c)}
 pathDistance(r,c){return this.runtime.read(this.runtime.ptr(battleTables.paths+2*r)+c)&63}
 terrain(tile){return this.runtime.read(battleTables.terrain+tile)}
 costTable(job){return this.runtime.ptr(battleTables.classCosts+2*(job-1))}
 stepCost(table,tile){return Math.max(1,this.runtime.read(table+this.runtime.read(battleTables.movementTypes+tile)))}
 range(unit){
  const k=unit.job-1,item=unit.item;
  if(k<0||k>=22)return 1;
  // The cursor runs in bank 6, while the weapon tables live in bank 3.
  const bank3=16+3*16384-0x8000;
  const type=resources[bank3+battleTables.weaponTypes+k];
  if((item===4||item===7)&&type===0)return 2;
  if(item===57&&type===3||item>=20&&item<=22&&type===2)return 5;
  const flag=resources[bank3+battleTables.rangeFlags+k];
  return flag===8?5:flag===4?3:flag===2?2:1
 }
}
