// Named views use one backing store so indirect ASM accesses and game
// objects agree, including writes made by optional tools and save loading.
export const fields={
 scene:0x2a,openingStep:0x2b,frameReady:0x26,frameCounter:0x36,
 randomLow:0x37,randomHigh:0x38,cameraRow:0x69,cameraCol:0x6a,
 sceneStep:0x8a,seekHealing:0xb2,leaderTarget:0xb3,goalCol:0xc6,goalRow:0xc7,
 scrollY:0xd0,scrollX:0xd1,enemyId:0x305,experienceAward:0x30f,
 lootItem:0x32e,allyHP:0x33c,enemyHP:0x33d,animationBackup:0x4d5,
 recoveryTarget:0x53a,duelActive:0x5ae,windowState:0x58d,menuDepth:0x58f,soundCommand:0x6d0,
 firstPartySize:0x6cf6,secondPartySize:0x6cf7,partyIndex:0x6d11,dropCount:0x6e8d,
 mapId:0x7434,mapHeight:0x7440,mapWidth:0x7441,soundOff:0x7442,
 animationOff:0x7443,waitTime:0x7444,autoMode:0x7448,chapter:0x744c,
 enemyPhase:0x747c,chapterEvent:0x78e7
};
const names=new Map(Object.entries(fields).map(([name,a])=>[a,name]));
export const field=a=>names.get(a);
// Only replace recognized source sequences. Other ASM revisions retain
// the normal translation, as do interrupts near a scanline boundary.
export function gameRoutines(sites,symbols){
 const result=new Map();
 function match(label,pattern,body){
  const pc=symbols.get(label),i=sites.findIndex(s=>s[0]===pc);
  if(i<0)return;
  const instructions=sites.slice(i,i+pattern.length);
  if(instructions.length!==pattern.length||instructions.some((s,j)=>!pattern[j].test(s[3])))return;
  result.set(pc,body(instructions,sites[i+pattern.length][0]))
 }
 const exact=list=>list.split('|').map(s=>new RegExp('^'+s.replace(/[.$()]/g,'\\$&')+'$'));
 match('L0FC34C',exact('ASL|STY $15|STX $14|TAY|INY|PLA|STA $12|PLA|STA $13|LDA ($12),Y|TAX|INY|LDA ($12),Y|STA $13|STX $12|LDX $14|LDY $15|JMP ($0012)'),
  ()=>'if((s.cycles+59)*3<=s.dots){s.REG_PC=s.state.selectEvent(s.REG_ACC);return}');
 const rng=exact('LDA $37|CLC|ADC|STA $37|LDA $38|CLC|ADC|STA $38|DEX|BNE L0FC052');
 rng[2]=rng[6]=/^ADC #\d+$/;
 match('L0FC052',rng,(seq,done)=>{
  const deltas=[2,6].map(i=>Number(seq[i][3].split('#')[1]));
  return 'if((s.cycles+25)*3<=s.dots){s.state.advanceRandom(s.REG_X||256,'+deltas.join(',')+','+done+');return}'
 });
 return result
}
export function stateSource(symbols){
 const get=name=>{
  const address=symbols.get(name);
  if(address==null)throw Error('Unresolved game table '+name);
  return address
 };
 const tables={rangeFlags:'L038756',weaponTypes:'L038770',terrain:'L0FE8DE',movementTypes:'L0FE9DE',classCosts:'L0FEADE',paths:'L0FEE22',rows:'L0FEE5E'};
 const addresses=Object.fromEntries(Object.entries(tables).map(([k,v])=>[k,get(v)]));
 const props=Object.entries(fields).map(([name,a])=>'get '+name+'(){return this.mem['+a+']} set '+name+'(v){this.runtime.write('+a+',v)}').join('\n');
 return 'const battleTables='+JSON.stringify(addresses)+';\nclass GameState extends CampaignState {\n'+props+'\n}'
}
// Reduce common instruction pairs to a single state transition. Every
// original entry remains callable for jumps, interrupts and debug hooks.
export function lift({pc,next,op,arg,following,operand,mode,cycles,reg,condition,read}){
 if(following?.name==='BNE'&&next+2+(operand<<24>>24)===pc&&/^(DEX|DEY|INX|INY)$/.test(op)){
  const counter=reg[op[2]],step=op.startsWith('IN')?1:-1;
  const loopCost=cycles+3+Number((pc>>8)!==((next+2)>>8));
  return 'if(!s.gameSites?.['+pc+']&&!s.gameSites?.['+next+']){'+
   'let count=0;while((s.cycles+'+cycles+')*3<s.dots){'+
   counter+'=s.nz('+counter+'+('+step+'));count++;s.cycles+='+cycles+';'+
   'if(!'+counter+'){s.cycles+=2;s.REG_PC='+(next+2)+';return}s.cycles+='+ (loopCost-cycles)+'}if(count)return}'
 }
 if(!following||!['IMM','ZP','ABS'].includes(mode))return '';
 const load=/^LD[AXY]$/.test(op),cmp=['CMP','CPX','CPY'].includes(op);
 if(!(load||cmp)||mode!=='IMM'&&!field(arg))return '';
 const register=reg[op==='CMP'?'A':op[2]];
 const cost=cycles+2;
 let action;
 if(load&&following.name==='ST'+op[2]&&['ABS','ZP'].includes(following.mode)&&field(operand)){
  action='s.state.'+field(operand)+'='+register+'=s.nz('+read+');s.REG_PC='+(next+following.size)+';s.cycles+='+(cycles+(following.mode==='ABS'?4:3))
 }else if(following.mode==='REL'){
  const end=next+2,to=end+(operand<<24>>24);
  const test=cmp?({BEQ:'===',BNE:'!==',BCS:'>=',BCC:'<'})[following.name]:null;
  const branch=test?register+test+'value':condition[following.name];
  action='const value='+read+';'+(load?register+'=s.nz(value);':'s.compare('+register+',value);')+
   'if('+branch+'){s.REG_PC='+to+';s.cycles+='+(cost+1+Number((to>>8)!==(end>>8)))+'}else{s.REG_PC='+end+';s.cycles+='+cost+'}'
 }else return '';
 return 'if((s.cycles+'+cycles+')*3<s.dots&&!s.pending&&!s.gameSites?.['+next+']){'+action+';return}'
}
