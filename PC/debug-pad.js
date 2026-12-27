// Optional host-side helpers. No changes to resources bytes or generated CPU.
// Read-only range preview. $94/$95 are the current map cursor row/column.
// The projection must not borrow the game's path buffers or advance its RNG.
function rangePreview(state){
 const area=32*32,ground=new Uint8Array(area),team=new Uint8Array(area);
 const cells=new Uint8Array(area),dist=new Uint8Array(area);
 const buckets=Array.from({length:31},()=>[]),directions=[-32,32,-1,1];
 let cacheKey='';
 function project(unit,side,w,h){
  const limit=Math.min(30,unit.movement),start=unit.cell;
  const table=state.costTable(unit.job),reach=state.range(unit);
  dist.fill(255);dist[start]=0;
  for(const bucket of buckets)bucket.length=0;
  buckets[0].push(start);
  for(let d=0;d<=limit;d++)for(const pos of buckets[d]){
   if(dist[pos]!==d)continue;
   const r=pos>>5,c=pos&31;
   if(pos===start||!team[pos]){
    cells[pos]=2;
    // Movement wins over attack, including overlaps in the enemy union.
    for(let y=Math.max(1,r-reach);y<=Math.min(h-1,r+reach);y++){
     const span=reach-Math.abs(y-r);
     for(let x=Math.max(1,c-span);x<=Math.min(w-1,c+span);x++){
      const i=y*32+x;
      if(!cells[i])cells[i]=1
     }
    }
   }
   if(d===limit)continue;
   for(const delta of directions){
    const i=pos+delta;
    if(i<32||(i>>5)>=h||!(i&31)||(i&31)>=w||dist[i]<=d+1)continue;
    if(team[i]&&team[i]!==side)continue;
    const next=d+state.stepCost(table,ground[i]);
    if(next<=limit&&next<dist[i]){dist[i]=next;buckets[next].push(i)}
   }
  }
 }
 function draw(ctx,enemy,ally,all){
  const w=state.mapWidth,h=state.mapHeight;
  if(w<2||h<2||w>32||h>32)return;
  const actors=[],cursor=state.mem[0x94]*32+state.mem[0x95];
  let selected=null,key=state.mapId+':'+w+':'+h;
  for(const side of [state.allies,state.enemies])for(const u of state.deployed(side)){
   if(!u.row||!u.col||u.col>=w||u.row>=h||!u.job||u.job>22)continue;
   actors.push(u);
   if(!all&&u.cell===cursor&&(side===state.allies?ally:enemy))selected=u;
   key+='|'+[u.address,u.cell,u.job,u.item,u.movement,u.ground].join(',')
  }
  if(!selected&&!all)return;
  key+='@'+(selected?.address||0);
  if(key!==cacheKey){
   cacheKey=key;team.fill(0);cells.fill(0);
   for(let r=1;r<h;r++)for(let c=1;c<w;c++)ground[32*r+c]=state.tile(r,c);
   for(const u of actors){
    team[u.cell]=u.address<state.enemies[0].address?1:2;
    ground[u.cell]=u.ground
   }
   if(selected)project(selected,team[selected.cell],w,h);
   else for(const u of actors)if(team[u.cell]===2)project(u,2,w,h)
  }
  const left=state.cameraX,top=state.cameraY;
  ctx.save();
  for(let type=1;type<=2;type++){
   ctx.fillStyle=type===2?'#278aff':'#ff5324';
   for(let r=Math.max(1,top>>4);r<h&&r*16<top+240;r++)for(let c=Math.max(1,left>>4);c<w&&c*16<left+256;c++){
    const i=r*32+c;
    if(cells[i]!==type)continue;
    const x=c*16-left,y=r*16-top;
    ctx.globalAlpha=team[i] ? .14 : .43;
    ctx.fillRect(x,y,15,15);
    ctx.globalAlpha=.88;
    if(cells[i-32]!==type)ctx.fillRect(x,y,16,1);
    if(cells[i+32]!==type)ctx.fillRect(x,y+15,16,1);
    if(cells[i-1]!==type)ctx.fillRect(x,y,1,16);
    if(cells[i+1]!==type)ctx.fillRect(x+15,y,1,16)
   }
  }
  ctx.restore()
 }
 return {draw,reset(){cacheKey=''}}
}

function debugPad(nes,onChange,chapter=0,slot=0,nativeOptions,languageLayer,easy=false){
 const cpu=nes.cpu,mem=cpu.mem;
 // Only dispatch at the entry points used below, never on operand fetches.
 const sites=new Uint8Array(65536);
 for(const addr of [0xfbd3,0x8047,0x8299,0x8a8a,0x8af2,0x82b8,0x85a2,0x90fe,
  0x8892,0x88bd,0x8647,0x86f5,0x8795,0x8985,0x8a23,0x8a4b,0x8867,0x8ef9,
  0x8c72,0xa3ec,0xa5a4,0x90ae,0x910d,0x8cda,0x91d7,0x9c51,0x8e4b,0xa827,0xa83b,0x800c,0xfaff,0x8aa2])sites[addr]=1;
 const optionSites=new Uint8Array(65536);
 // A statue confirmation belongs to just one actor and one offered class.
 let offer=null,chooseClass=false,pendingVillager=0;
 // L08A835 chooses from exactly five entries at L0FE3CF.
 const villageJobs=Array.from({length:5},(_,i)=>cpu.read(0xe3cf+i));
 // Feed native class strings to the original window formatter and cursor.
 function jobWindow(){
  const depth=mem[0x58f];
  mem[0x590]=24;mem[0x591]=12;mem[0x76]=16;mem[0x77]=32;
  mem[0x7d73+depth]=31;mem[0x7d78+depth]=1;
  let dst=0x451;
  for(const job of villageJobs){
   const name=cpu.ptr(0xdea7+2*mem[pendingVillager]);
   for(let j=0;j<10&&cpu.read(name+j)!==239;j++)mem[dst++]=cpu.read(name+j);
   mem[dst++]=255;
   const ptr=cpu.ptr(0xdb71+2*job);
   for(let j=0;j<12;j++){
    const ch=cpu.read(ptr+j);if(ch===239)break;
    mem[dst++]=ch
   }
   mem[dst++]=237
  }
  mem[dst]=239
 }
 for(const pc of [0x9d99,0xa83d,0xa86c,0xa8d3,0xa8f2,0xa8f5,0xa437,0xa44a,0xa96c,0xaab7,0xa7be])
  sites[pc]=optionSites[pc]=1;
 if(languageLayer)for(const pc of [0xb647,0xb5c3,0x8701,0x8b5a])sites[pc]=optionSites[pc]=1;
 for(const addr of [0x8895,0xaf77,0xb30c,0xb31a,0xb320,0x8dbc,0x8dca,0x8dd0])
  sites[addr]=optionSites[addr]=1;
 // L01B744 draws the continue arrow. Never hide a user input prompt.
 sites[0xb744]=optionSites[0xb744]=1;
 cpu.observeGame=observer;
 let auto=false,fixed=false,hp=false,mapFrames=0,seen=0,held=null,cooldown=0,stage=0,age=0,retries=0;
 let commandWindow=false;
 const state=nes.state,orders=battleOrders(state),ranges=rangePreview(state);
 let enemiesRange=false,allyRange=false,allThreats=false;
 sites[0x8ef9]=optionSites[0x8ef9]=1;
 let executing=false,holdFrames=0,tacticalMod=false;
 let bothRewards=false,noCaves=false,freePromotion=false,skipDuels=false,growth=false,doubleGain=false,lock=false,boot=chapter,retreat=false;
 function attach(){
  cpu.gameSites=auto||executing||tacticalMod||fixed||hp||enemiesRange||allyRange||growth||doubleGain||lock||boot||retreat||noCaves||freePromotion||skipDuels||bothRewards?sites:optionSites
 }
 // L0D98E0 -> L0FFACC. Each bank 10 record contains a scene index,
 // three AND masks and three OR masks. Only replay persistent effects.
 function storyEvent(id){
  const table=16+10*16384,ptr=table+2*(id-1);
  const row=table+(resources[ptr]|resources[ptr+1]<<8)-0x8000;
  const scene=resources[row];
  for(const [i,base] of [0x6d9c,0x6dce,0x6e32].entries()){
   const addr=base+scene;
   mem[addr]=(mem[addr]&resources[row+1+i])|resources[row+4+i]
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
 // One-shot entry into the resources's new-game and chapter event paths.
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
   mem[0x6c9c+side]=cpu.read(pos);mem[0x6cae+side]=cpu.read(pos+1);
   for(const id of ids){
    const src=16+8*16384+0x10e2+12*(id-1);
    mem.set(resources.subarray(src,src+12),dest);dest+=12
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
  // then L0CAC6A restores internal chapter 4 as on the resources.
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
  state.chapter=state.chapterEvent=target-1;
  // L0D90A2 already decremented $2A to 17 before this tail call.
  cpu.REG_PC=0x98ee
 }
 function observer(){
  const pc=this.REG_PC;
  // L0FFAFF: event index is zero-based after DEC $0570.
  // Preserve the other NPC and its talk bit, never recreate a consumed event.
  if(bothRewards&&pc===0xfaff&&this.REG_X===12){
   switch(mem[0x570]+1){
    case 28:case 29:mem[0x575]=0;break;
    case 51:mem[0x574]|=1;break;
    case 52:mem[0x574]|=2;break
   }
  }
  // L0D8A7C already committed the selected chest. Skip the paired ORA #6.
  if(bothRewards&&pc===0x8aa2&&nes.mmap.prgBank===13&&mem[0x7434]===48){
   this.REG_PC=0x8aad;return
  }
  if(boot&&pc===0xfbd3){
   // L02BC0E/L02BC42 selected difficulty and selected record, then L0FFBFA.
   mem[0x2b]=2;mem[0x743d]=mem[0x7434]=1;mem[0x7444]=2;
   mem[0x66]=0;mem[0x6e8c]=easy?1:0;mem[0x6d]=slot;
   if(boot===1){boot=0;attach()}
  }
  if(pc>=0x8000&&pc<0xc000){
   const bank=nes.mmap.prgBank;
   // L089D38 reserves enemy slot 13 for the chapter cemetery.
   // Ignore only that comparison. Regular armies on the same tile still fight.
   if(noCaves&&bank===7&&pc===0x9c51&&this.REG_Y===13&&this.REG_ACC===mem[0x6ccf]){
    this.REG_PC=0x9c56;return
   }
   // Dungeon table match, before marking a fight as completed.
   if(noCaves&&bank===13&&pc===0x8e4b){this.REG_PC=0x8ea4;return}
   // Only regular classes and villagers. Keep Alm’s special gate at A85A.
   if(freePromotion&&bank===8&&(pc===0xa827||pc===0xa83b))this.F_CARRY=1;
   // L058006 saved animation preference. L01AAA4 restores it on return.
   if(skipDuels&&bank===5&&pc===0x800c)mem[0x7443]=1;
   if(bank===11&&pc===0x9d99&&pendingVillager&&offer?.choosing)jobWindow();
   if(bank===8){
    if(chooseClass&&pc===0xa83d){
     pendingVillager=this.ptr(0x6b);
     offer={ptr:pendingVillager,choosing:true,depth:mem[0x58f],waiting:true,ready:false,answer:null};
     mem[0x74df]=3;mem[0x74e0]=1;this.REG_PC=0xa8d3;return
    }
    if(pc===0xa86c)offer={ptr:this.ptr(0x6b),job:mem[0x74e2],waiting:false};
    if(pc===0xaab7||pc===0xa7be)offer=null;
    if(offer&&pc===0xa8d3){
     offer.depth=mem[0x58f];offer.waiting=true;
     offer.ready=false;offer.answer=null
    }
    if(offer?.waiting&&pc===0xa8f2&&mem[0x58d]===5&&
       !(mem[0x1c]&192)&&!(mem[0x1a]&192)&&!(nes.buttons&3))offer.ready=true;
    if(offer?.closing&&pc===0xa8f5){
     const job=villageJobs[offer.answer-1];
     if(job)mem[0x74e2]=job;
     mem[0x74df]=job?2:13;pendingVillager=0;offer=null;
     this.REG_PC=0xa8df;return
    }
    if(offer?.waiting&&pc===0xa8f5){
     // $FF means no answer. L08A8F2 otherwise accepts anything except 0/2.
     if(offer.answer===null||offer.answer!==mem[0x5ac]){
      mem[0x58f]=offer.depth;offer.answer=null;offer.ready=false;mem[0x74df]=3;this.REG_PC=0xa8d3;return
     }
     offer.waiting=false;
     if(offer.choosing){
      offer.closing=true;
      if(offer.answer){this.push16(0xa8de);this.REG_PC=0xe696}
      else this.REG_PC=0xa8df;
      return
     }
     mem[0x74e2]=offer.job
    }
    if(offer&&pc===0xa96c){
     if(offer.answer!==1||offer.waiting||this.ptr(0x6b)!==offer.ptr){
      mem[0x74df]=13;this.REG_PC=0xaab7;return
     }
     mem[0x74e2]=offer.job
    }
   }
   if(bank===11&&offer?.waiting&&(pc===0xa44a||pc===0xa437)){
    const row=mem[0x7d77+mem[0x58f]];
    if(!offer.ready||mem[0x58f]!==offer.depth+1||
       (pc===0xa44a&&(row<1||row>(offer.choosing?5:2)))){
     this.REG_PC=0xa465;return
    }
    offer.answer=pc===0xa437?0:row;offer.ready=false
   }
   if(bank===1&&pc===0xb744)nes.dialogueWait=2;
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
   // Use the game's retreat row and Yes/No window. L06A50A consumes
   // its caller's return address on timeout, so model the original JSR.
   if(retreat&&((bank===11&&pc===0x8cda)||(bank===6&&(pc===0x910d||pc===0x91d7)))){
    const limit=state.mapId>=1&&state.mapId<=80?this.read(0xe1f8+state.mapId):255;
    if(limit!==255){
     if(pc===0x8cda)this.REG_PC=0x8d0e;
     else if(pc===0x910d)this.REG_PC=0x9121;
     else{
      mem[0x743d]=limit;mem[0x59c]=0;
      this.push16(0x91f5);this.REG_PC=0xa50a
     }
     return
    }
   }
   // L0690AE latches party orders for this turn. Leave enemy and
   // native regroup ($7448 = $FF) decisions entirely to the resources.
   if(executing&&bank===3&&!state.enemyPhase&&state.autoMode===1){
    if(pc===0x8047){executing=false;attach()}
    else if(pc===0x8299||pc===0x8a8a||pc===0x8af2||pc===0x82b8)orders.direct(this,pc)
   }
   if(boot>1&&bank===13){
    if(pc===0x85a2){
     // Use the destination as the backdrop, but let the original scene
     // loader initialize the PPU, palette, scroll and window CHR first.
     const ptr=0xbef0+2*(boot-2);
     const scene=cpu.ptr(ptr);
     mem[0x7434]=cpu.read(scene);
     mem[0x78e0]=cpu.read(scene+1);
     mem[0x78e1]=cpu.read(scene+2)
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
    if(pc===0x8795&&this.REG_X===0)this.REG_ACC=state.allyHP;
    if((pc===0x8985||pc===0x8a23||pc===0x8a4b)&&this.REG_Y===0)this.REG_ACC=mem[0x30a]
   }
   // L098867 is after the unit and level eligibility checks.
   if(fixed&&bank===9&&pc===0x8867&&state.experienceAward)state.experienceAward=100;
   if(bank===6&&pc===0x8ef9)mapFrames=3;
   if(auto&&bank===11&&stage){
    if(pc===0x8c72)commandWindow=true;
    if(pc===0xa3ec&&commandWindow)seen=2
   }
   if(bank===6){
    if(auto&&pc===0xa5a4)seen=1;
    if(pc===0x90ae&&!state.enemyPhase){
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
 function set(enabled,bonus,bars=hp,allStats=growth,invincible=lock,mod=tacticalMod,escape=retreat,ring=doubleGain,caves=noCaves,levels=freePromotion,skip=skipDuels,both=bothRewards,enemies=enemiesRange,ally=allyRange,choose=chooseClass){
  chooseClass=choose;
  enemiesRange=enemies;allyRange=ally;ranges.reset();
  bothRewards=both;
  noCaves=caves;freePromotion=levels;skipDuels=skip;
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
  if(!state.inBattle)allThreats=false;
  if(mapFrames&&!--mapFrames)ranges.reset();
  if(executing&&(state.enemyPhase||!state.autoMode)){executing=false;attach()}
  if(!auto)return;
  if(held!==null&&--holdFrames<=0)release();
  const event=seen;seen=0;
  if(event===3){stage=age=retries=0;cooldown=30;return}
  if(stage&&++age>180)return set(false,fixed);
  if(cooldown>0){cooldown--;return}
  // L068789[12] -> L068E59. Never interact with unrelated windows.
  if(!state.canIssueOrders)return;
  if(event===1&&state.sceneStep===0&&!state.windowState){
   if(++retries>3)return set(false,fixed);
   commandWindow=false;stage=1;pulse(2);return
  }
  const depth=state.menuDepth-1;
  if(!stage||event!==2||state.sceneStep!==1||depth<0||depth>=5)return;
  // L0B8C72 enables commands with a bit mask. L0BA3EC numbers rows from one.
  if((mem[0x7d73+depth]&3)!==3)return set(false,fixed);
  const row=mem[0x7d78+depth];
  if(row===1&&stage===1){stage=2;pulse(5)}
  else if(row===2&&stage<=2){stage=3;pulse(0)}
 }
 // L0FF280/L0FF28B unit lists, L068Cxx HP, L0FD499 camera.
 function draw(ctx){
  if(!mapFrames||!state.inBattle||state.sceneStep||state.windowState)return;
  if((allThreats||enemiesRange||allyRange)&&state.canIssueOrders)ranges.draw(ctx,enemiesRange,allyRange,allThreats);
  if(!hp)return;
  ctx.save();
  for(const side of [state.allies,state.enemies])for(const unit of state.deployed(side)){
   const max=unit.maxHP,now=unit.hp;
   if(!max)continue;
   const y=unit.row*16-state.cameraY+14;
   const x=unit.col*16-state.cameraX+1;
   if(x<0||x>242||y<0||y>238)continue;
   ctx.fillStyle='#181828';ctx.fillRect(x,y,14,2);
   ctx.fillStyle=now*4<=max?'#ff5048':now*2<=max?'#ffcb45':'#55e873';
   ctx.fillRect(x+1,y,Math.max(1,Math.round(12*Math.min(1,now/max))),1)
  }
  ctx.restore()
 }
 // L068EF9 free cursor: L06A5A4 handles SELECT/A and L068F14 handles B.
 function toggleThreats(){
  if(!mapFrames||!state.canIssueOrders||state.sceneStep||state.windowState)return false;
  allThreats=!allThreats;
  return true
 }
 return {set,afterFrame,draw,toggleThreats,roles:orders.roles,resetRoles:orders.resetRoles,manual(){if(auto)set(false,fixed)}}
}
