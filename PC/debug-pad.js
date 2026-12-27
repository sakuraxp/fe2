// Optional host-side helpers. No changes to cartridge bytes or generated CPU.
function debugPad(nes,onChange,chapter=0,slot=0,nativeOptions,languageLayer){
 const cpu=nes.cpu,mem=cpu.mem;
 // Only dispatch at the entry points used below, never on operand fetches.
 const sites=new Uint8Array(65536);
 for(const addr of [0xfbd3,0x8047,0x8299,0x8a8a,0x8af2,0x82b8,0x85a2,0x90fe,
  0x8892,0x88bd,0x8647,0x86f5,0x8795,0x8985,0x8a23,0x8a4b,0x8867,0x8ef9,
  0x8c72,0xa3ec,0xa5a4,0x90ae,0x910d,0xa4f6])sites[addr]=1;
 const optionSites=new Uint8Array(65536);
 if(languageLayer)for(const pc of [0xb647,0xb5c3,0x8701,0x8b5a])sites[pc]=optionSites[pc]=1;
 for(const addr of [0x8895,0xaf77,0xb30c,0xb31a,0xb320,0x8dbc,0x8dca,0x8dd0])
  sites[addr]=optionSites[addr]=1;
 cpu.observeGame=observer;
 let auto=false,fixed=false,hp=false,mapFrames=0,seen=0,held=null,cooldown=0,stage=0,age=0,retries=0;
 let commandWindow=false;
 const orders=battleOrders(mem);
 let executing=false,holdFrames=0,tacticalMod=false;
 let growth=false,doubleGain=false,lock=false,boot=chapter,retreat=false,checkingRoute=false;
 function attach(){
  cpu.gameSites=auto||executing||tacticalMod||fixed||hp||growth||doubleGain||lock||boot||retreat||checkingRoute?sites:optionSites
 }
 // L0D98E0 -> L0FFACC. Each bank 10 record contains a scene index,
 // three AND masks and three OR masks. Only replay persistent effects.
 function storyEvent(id){
  const table=16+10*16384,ptr=table+2*(id-1);
  const row=table+(cartridge[ptr]|cartridge[ptr+1]<<8)-0x8000;
  const scene=cartridge[row];
  for(const [i,base] of [0x6d9c,0x6dce,0x6e32].entries()){
   const addr=base+scene;
   mem[addr]=(mem[addr]&cartridge[row+1+i])|cartridge[row+4+i]
  }
 }
 // Leave the destination opening to L0D8ED4. Never replay optional joins
 // for absent units, or guess between multiple recruitment routes.
 function previousScenes(target,alm,celica){
  function replay(...scripts){
   for(const script of scripts)for(const [op,event] of storyData.replay[script]){
    if(op===0xa0)storyEvent(event);
    if(op===0x46){
     // L0D9751 / L0DB4DF. L068BD5 reads these HP in roster order
     // when Celica's party enters state 4. Do not refill at the altar.
     const base=mem[0x6cd4]|mem[0x6cd5]<<8;
     for(let i=0;i<mem[0x6cf7];i++)mem[0x73cf+i]=mem[base+12*i+3];
     mem[0x7da4]=1
    }
   }
  }
  function recruits(ids){
   for(const id of ids){
    const paths=storyData.joins[id];
    if(paths?.length===1&&paths[0]!==0xb902)replay(paths[0])
   }
  }
  replay(0xb697,0xb801,0xb746);
  recruits(alm);
  replay(0xb73c);
  if(target===2)return;
  replay(0xb755);
  recruits(celica);
  replay(0xb7f2,0xb75e); // unlock E2, then transition
  if(target===3)return;
  replay(0xb7fb,0xb825,0xb808,0xb83c); // $42, unlock E3, transition
  mem[0x744b]=1; // L0D97D8, Celica already starts at level 1
  if(target===4)return;
  replay(0xb85c,0xb8e3,0xb8db); // $44, $45
  mem[0x6d91]=3;
  // Bank 6, solo battle at map 62 releases the world-map gate.
  mem[0x6d0e]=0;
  mem[0x6d8f]&=222;
  mem[0x6e5c]|=128;
  replay(0xb8eb,0xb8f5,0xb902); // E4 enables B924, not the final battle
 }
 // One-shot entry into the cartridge's new-game and chapter event paths.
 function startChapter(){
  const target=boot;
  boot=0;attach();
  // L0FF321, L08A6C4: world parties use 12-byte CHARACTERS_STATS records.
  let dest=0x6af8;
  function party(side,location,ids){
   mem[0x6cf6+side]=ids.length;
   mem[0x6cd2+side*2]=dest&255;mem[0x6cd3+side*2]=dest>>8;
   mem[0x6cc0+side]=location;
   const pos=0xeef4+2*(location-1);
   mem[0x6c9c+side]=mem[pos];mem[0x6cae+side]=mem[pos+1];
   for(const id of ids){
    const src=16+8*16384+0x10e2+12*(id-1);
    mem.set(cartridge.subarray(src,src+12),dest);dest+=12
   }
  }
  // L0DB902 executes $70 $03 (Mycen joins) before E4.
  const alm=[1,5,6,7,8];
  if(target===5)alm.push(3);
  party(0,target===5?42:target===4?32:16,alm);
  // Chapter two creates Celica itself in L0CABD3.
  const celica=[2,13,16,15];
  if(target>=3)party(1,target===5?48:target===4?26:18,celica);
  mem[0x6d08]=dest&255;mem[0x6d09]=dest>>8;
  mem[0x74dc]=target>=3?1:0;
  mem[0x6d0b]=mem[0x6cc0];
  if(target>=4){
   mem[0x6e08]=(mem[0x6e08]&254)|2;
   mem[0x6d8f]=(mem[0x6d8f]&239)|4;
   mem[0x6d90]=mem[0x6d91]=mem[0x05b8]=0
  }
  // L0CAC4B fourth chapter flags. E4 (L0DB902) reaches map 30,
  // then L0CAC6A restores internal chapter 4 as on the cartridge.
  if(target===5){
   // E4 skips L089EBB. Drop the new game's chapter-one enemy slots
   // as in L089E99 without rolling another chapter's encounters.
   mem.fill(0,0x6cf8,0x6d05);
   mem.fill(0,0x6cc2,0x6ccf);
   mem.fill(0,0x6d2f,0x6d7d);
   mem[0x6e0e]|=1;mem[0x6d8f]&=4
  }
  previousScenes(target,alm,celica);
  // E1 through E4. Let L0D98EE read L0DBEF0,
  // increment the chapter, then dispatch L0CABC2 and the scene transition.
  mem[0x744c]=mem[0x78e7]=target-1;
  // L0D90A2 already decremented $2A to 17 before this tail call.
  cpu.REG_PC=0x98ee
 }
 function observer(){
  const pc=this.REG_PC;
  if(boot&&pc===0xfbd3){
   // L02BC0E normal difficulty and selected record, then L0FFBFA.
   mem[0x2b]=2;mem[0x743d]=mem[0x7434]=1;mem[0x7444]=2;
   mem[0x66]=mem[0x6e8c]=0;mem[0x6d]=slot;
  }
  if(pc>=0x8000&&pc<0xc000){
   const bank=nes.mmap.prgBank;
   if(languageLayer&&bank===11&&pc===0x8b5a){
    languageLayer.fitColumn(this);return
   }
   if(languageLayer&&bank===1&&pc===0xb5c3){
    languageLayer.finishBattleRow(this);return
   }
   if(languageLayer&&((bank===1&&pc===0xb647)||(bank===10&&pc===0x8701))){
    languageLayer.fitVariable(this,bank===1);return
   }
   if(optionSites[pc]){
    if((bank===6&&pc===0x8895)||(bank===11&&pc===0xaf77))nativeOptions.restore();
    // Only observe actual menu commits, never temporary cutscene overrides.
    const i=bank===6?[0xb30c,0xb31a,0xb320].indexOf(pc):
            bank===7?[0x8dbc,0x8dca,0x8dd0].indexOf(pc):-1;
    if(i>=0)nativeOptions.commit(i,this.REG_X)
   }
   // Reuse the original JSR L069127 at A4F3. Return straight to the
   // confirmation or blocked message, leaving the turn's RNG result intact.
   if(bank===6&&pc===0x910d&&retreat&&mem[0x05f7]){
    checkingRoute=true;this.REG_PC=0xa4f3;return
   }
   if(bank===6&&pc===0xa4f6&&checkingRoute){
    checkingRoute=false;this.REG_PC=this.F_CARRY?0x9112:0x9121;attach();return
   }
   // L0690AE latches party orders for this turn. Leave enemy and
   // native regroup ($7448 = $FF) decisions entirely to the cartridge.
   if(executing&&bank===3&&!mem[0x747c]&&mem[0x7448]===1){
    if(pc===0x8047){executing=false;attach()}
    else if(pc===0x8299||pc===0x8a8a||pc===0x8af2||pc===0x82b8)orders.direct(this,pc)
   }
   if(boot>1&&bank===13){
    if(pc===0x85a2){
     // Use the destination as the backdrop, but let the original scene
     // loader initialize the PPU, palette, scroll and window CHR first.
     const ptr=0xbef0+2*(boot-2);
     const scene=mem[ptr]|(mem[ptr+1]<<8);
     mem[0x7434]=mem[scene];
     mem[0x78e0]=mem[scene+1];
     mem[0x78e1]=mem[scene+2]
    }
    // Replace only the first scene script. Jumping at $85A2 skipped
    // L0FD394 and L0DADA0, leaving the chapter prompt invisible.
    if(pc===0x90fe&&mem[0x2a]===17)startChapter()
   }
   // L098892 follows item 55's check. Reuse its increment, including
   // fallback HP and caps, without equipping or stacking another ring.
   if(doubleGain&&bank===9&&pc===0x8892)mem[0x36a]=2;
   // L098898: the original RNG and CMP still run for all six stats.
   // Suppress only the BCS to L0988DD, retaining item bonuses and caps.
   if(growth&&bank===9&&pc===0x88bd)this.F_CARRY=0;
   if(lock&&bank===9){
    // L098641 switches X to the defender. Slot zero is always the ally.
    if(pc===0x8647&&this.REG_X===0)mem[0x373]=0;
    if(pc===0x86f5)mem[0x35e]=0;
    // Spell cost stores, after checking affordability.
    if(pc===0x8795&&this.REG_X===0)this.REG_ACC=mem[0x33c];
    if((pc===0x8985||pc===0x8a23||pc===0x8a4b)&&this.REG_Y===0)this.REG_ACC=mem[0x30a]
   }
   // L098867 is after the unit and level eligibility checks.
   if(fixed&&bank===9&&pc===0x8867&&mem[0x30f])mem[0x30f]=100;
   if(hp&&bank===6&&pc===0x8ef9)mapFrames=3;
   if(auto&&bank===11&&stage){
    if(pc===0x8c72)commandWindow=true;
    if(pc===0xa3ec&&commandWindow)seen=2
   }
   if(bank===6){
    if(auto&&pc===0xa5a4)seen=1;
    if(pc===0x90ae&&!mem[0x747c]){
     executing=tacticalMod||(auto&&stage===3);
     if(auto)seen=3
    }
   }
  }
 }
 function release(){
  if(held!==null)nes.buttonUp(1,held);
  held=null;holdFrames=0
 }
 function set(enabled,bonus,bars=hp,allStats=growth,invincible=lock,mod=tacticalMod,escape=retreat,ring=doubleGain){
  doubleGain=ring;
  retreat=escape;
  tacticalMod=mod;
  const changed=auto!==enabled;
  growth=allStats;lock=invincible;
  hp=bars;mapFrames=0;
  if(changed){commandWindow=false;release();stage=age=retries=cooldown=seen=0}
  auto=enabled;fixed=bonus;
  attach();
  onChange(auto,fixed,hp)
 }
 function pulse(key){
  // L0FC2D9 debounces a changed key for four consecutive polls.
  held=key;holdFrames=4;nes.buttonDown(1,key);cooldown=9
 }
 function afterFrame(){
  if(mapFrames)mapFrames--;
  if(executing&&(mem[0x747c]||!mem[0x7448])){executing=false;attach()}
  if(!auto)return;
  if(held!==null&&--holdFrames<=0)release();
  const event=seen;seen=0;
  if(event===3){stage=age=retries=0;cooldown=30;return}
  if(stage&&++age>180)return set(false,fixed);
  if(cooldown>0){cooldown--;return}
  // L068789[12] -> L068E59. Never interact with unrelated windows.
  if(mem[0x2a]!==12||mem[0x7448]||mem[0x747c])return;
  if(event===1&&mem[0x8a]===0&&!mem[0x58d]){
   if(++retries>3)return set(false,fixed);
   commandWindow=false;stage=1;pulse(2);return
  }
  const depth=mem[0x58f]-1;
  if(!stage||event!==2||mem[0x8a]!==1||depth<0||depth>=5)return;
  // L0B8C72 enables commands with a bit mask. L0BA3EC numbers rows from one.
  if((mem[0x7d73+depth]&3)!==3)return set(false,fixed);
  const row=mem[0x7d78+depth];
  if(row===1&&stage===1){stage=2;pulse(5)}
  else if(row===2&&stage<=2){stage=3;pulse(0)}
 }
 // L0FF280/L0FF28B unit lists, L068Cxx HP, L0FD499 camera.
 function draw(ctx){
  if(!hp||!mapFrames||mem[0x2a]!==12||mem[0x8a]||mem[0x58d])return;
  ctx.save();
  for(const base of [0x67ae,0x6953])for(let i=0;i<20;i++){
   const p=base+21*i;
   if(!mem[p])break;
   const max=mem[p+3],now=mem[p+14];
   if(!max||!now||mem[p+18]>=240)continue;
   const y=(mem[p+16]-mem[0x69])*16-(mem[0xd0]&15)+14;
   const x=(mem[p+17]-mem[0x6a])*16-(mem[0xd1]&15)+1;
   if(x<0||x>242||y<0||y>238)continue;
   ctx.fillStyle='#181828';ctx.fillRect(x,y,14,2);
   ctx.fillStyle=now*4<=max?'#ff5048':now*2<=max?'#ffcb45':'#55e873';
   ctx.fillRect(x+1,y,Math.max(1,Math.round(12*Math.min(1,now/max))),1)
  }
  ctx.restore()
 }
 return {set,afterFrame,draw,roles:orders.roles,resetRoles:orders.resetRoles,manual(){if(auto)set(false,fixed)}}
}
