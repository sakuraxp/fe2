// Chapter shortcuts consume only the persistent writes of selected scripts.
// Normal play still uses the translated dispatchers in banks 7, 9, 10 and 13.
import fs from 'node:fs';
import {linked as rom} from './translate.mjs';
const bank=n=>rom.subarray(16+n*16384,16+(n+1)*16384);
const a=bank(10),d=bank(13),f=bank(15),world=bank(7);
const ptr=(b,p)=>b.readUInt16LE(p&0x3fff);
const bytes=(b,p,n)=>Array.from(b.subarray(p&0x3fff,(p&0x3fff)+n));
const scripts={},effects={},scenes=[],battle=[],joins={};
// L0D99A1: each actor segment starts with a slot and ends with 00.
// L0D949E: dialogue, music, recruit and event take one byte, camera two.
for(let p=0xb61b;p<ptr(d,0xb61b);p+=2){
 const address=ptr(d,p);
 if(scripts[address])continue;
 const script=scripts[address]={events:[],joins:[],commands:[]};
 let i=address&0x3fff;
 while(i<0x396b&&d[i]!==0xef){
  const actor=d[i++];
  while(i<0x396b&&d[i]){
   const op=d[i++],kind=op>>4;
   const n=kind===12?2:[3,5,7,10].includes(kind)?1:0;
   const args=Array.from(d.subarray(i,i+n));i+=n;
   script.commands.push([actor,op,...args]);
   if(kind===10)script.events.push(args[0]);
   if(kind===7){
    script.joins.push(args[0]);
    (joins[args[0]]??=[]).push(address)
   }
  }
  i++;
 }
}
// L0D9550 switches text banks at the CMP operand. Keep the order and
// actor slot even where multiple scripts share one translated line.
const catalog=!fs.existsSync('zh-CN.json')&&['exe','ini'].every(ext=>fs.existsSync('中文汉化版/圣火徽章外传.'+ext))&&JSON.parse(fs.readFileSync('PC/languages/zh-CN.catalog.json','utf8'));
const split=d[d.indexOf(0xc9,0x1550)+1];
for(const script of Object.values(scripts)){
 script.dialogue=script.commands.filter(([,op])=>op>>4===3).map(([actor,,id])=>{
  const group=id<split?'dialogue':'story',index=id<split?id:id-split;
  return {actor,group,index,address:catalog[group]?.[index]?.address}
 })
}
// L0FFACC and L0FFB69. Shared trigger pointers do not imply shared flags.
const initial=new Uint8Array(50),possible=new Uint8Array(50);
for(let i=0x3b8f;f[i]!==255;i+=2)initial[f[i]]=f[i+1];
possible.set(initial);
for(let p=0x8000;p<ptr(a,0x8000);p+=2){
 const [index,...mask]=bytes(a,ptr(a,p),7);
 effects[1+(p-0x8000)/2]={scene:index+1,and:mask.slice(0,3),or:mask.slice(3)};
 possible[index]|=mask[5]
}
for(let s=0;s<50;s++){
 const base=ptr(d,0xb4fa+2*s);
 let end=0xb61b;
 for(let j=s+1;j<50;j++){
  const next=ptr(d,0xb4fa+2*j);
  if(next>base){end=next;break}
 }
 const triggers=[],npc=[];
 for(let p=base,bit=1;p<end;p+=3,bit*=2){
  const [x,y,id]=bytes(d,p,3);
  triggers.push({bit,script:ptr(d,0xb61b+2*id),...(x&128?{talkSlot:y}:{tile:[x,y]})})
 }
 // L0A8B95 / L0DAF2D: bit 7 selects the alternative NPC layout.
 for(let layout=0;layout<2;layout++){
  let i=ptr(a,0x8c6b+4*s+2*layout)&0x3fff;
  for(let slot=2;slot<=8&&a[i]!==239;slot++){
   if(a[i]===254){i++;continue}
   npc.push({layout,slot,hideBit:1<<(slot-2),xy:[a[i],a[i+1]],talkEvent:a[i+8]});
   i+=9
  }
 }
 scenes.push({scene:s+1,initial:initial[s],possibleByTable:possible[s],triggers,npc})
}
// L098BDE: matching defeated unit dispatches every matching row.
for(let p=0x318d;p<0x320c&&f[p]!==255;p+=3){
 const [unit,action,value]=bytes(f,p,3),row={unit,action,value};
 if(action===2){
  const [requiredUnit,event,record]=bytes(f,ptr(f,0xf20c+2*value),3);
  row.join={requiredUnit,statusOffset18Not:255,event:event===255?null:event,record}
 }
 battle.push(row)
}
const worldBranches=[0,1].map(i=>({mask:64<<i,enemy:world[0x2478+i],event:world[0x247a+i]}));
// L0D95FD special commands -> L0D9698 -> L0D9042 -> L089DCC.
// Resolve the two-party fight from the script, not a second map-62 rule.
const formation=bank(8);
// Several rooms share L0DB5F7. Only the room whose trigger bit is
// cleared by this very script's A0 command owns the final encounter.
const altar=scenes.find(s=>s.triggers.some(t=>{
 const script=scripts[t.script];
 return script.commands.some(c=>c[1]===0x48)&&script.events.some(id=>
  effects[id].scene===s.scene&&!(effects[id].and[2]&t.bit))
}));
const stores={};
for(let p=ptr(d,0x95fd+8*2)&0x3fff;d[p]===0xa9&&d[p+2]===0x8d;p+=5)
 stores[d.readUInt16LE(p+3)]=d[p+1];
const encounter=stores[0x78eb],map=formation[0x139b+encounter];
const spawnTable=ptr(formation,0xab11+2*(map-1));
const deployments=Array.from({length:4},(_,slot)=>{
 const start=ptr(formation,spawnTable+2*slot);
 return Array.from({length:formation[start&0x3fff]},(_,i)=>bytes(formation,start+1+2*i,2))
});
const finale={scene:altar.scene,triggers:altar.triggers,encounter,map,
 parties:Array.from({length:stores[0x6d10]},(_,i)=>stores[0x6d11+i]),
 state:stores[0x6d91],deployments,enemyGroups:bytes(formation,0x935b+2*encounter,2).filter(x=>x!==255),
 turnLimit:f[0x21f9+map-1],retreatChance:f[0x2249+map-1]};
fs.writeFileSync('PC/generated/story.json',JSON.stringify({scripts,scenes,effects,battle,worldBranches,joins,finale},null,2));
// Preserve command order, including the pre-dungeon party HP snapshot.
const replay=Object.fromEntries(Object.entries(scripts).map(([id,s])=>[id,
 s.commands.filter(([,op])=>op===0x46||op===0xa0).map(([,op,value])=>[op,value])]));
// L069CE4 -> L06AA62. Read the table and both roll ranges from JP PRG.
const combat=bank(6),drops=[];
const dropTable=combat[0x2a79]|combat[0x2a7d]<<8;
// CMP #5 / BCS returns before indexing the table with chapter - 1.
const caps=bytes(f,ptr(combat,0xaa71),combat[0x2a66]-1);
const labels={enemyNames:{190:'盗贼',187:'丧尸',193:'骷髅',181:'尸龙',179:'石像鬼',194:'毕古鲁',199:'魔神',192:'魔女'},items:{55:'天使戒指',49:'钢盾',14:'暗黑之剑',53:'龙盾',8:'流星',9:'太阳',10:'月光',13:'勇者之剑'}};
const catalogName=(table,i)=>catalog[table]?.[i]?.text.trim()||labels[table][table==='items'?i:i+129]||'#'+(i+1);
for(let p=dropTable&0x3fff;p<f.length&&f[p]!==255;p+=3){
 const [unit,threshold,item]=bytes(f,p,3);
 const probability=threshold**2/(combat[0x2a88]*combat[0x2a96]);
 drops.push({unit,item,threshold,enemy:catalogName('enemyNames',(unit&127)-1),
  reward:catalogName('items',item),percent:Number((100*probability).toFixed(4))})
}
// Use the same WLA labels as the original name and item pointer tables.
const source15=fs.readFileSync('日文原版rom/fe2/src/bank015.asm','utf8');
const strings=new Map([...source15.matchAll(/^L0F([0-9A-F]{4}):[ \t]*(?:;[^\r\n]*)?\s*\.STRINGMAP script_jp, "([^"]*)"/gm)].map(([,a,t])=>[parseInt(a,16),t]));
const jpName=(table,i)=>strings.get(ptr(f,table+2*i))||'#'+(i+1);
const namesJP=Array.from({length:43},(_,i)=>jpName(0xdea9,i));
for(const drop of drops){
 drop.enemyJP=jpName(0xdfba,(drop.unit&127)-1);
 drop.rewardJP=jpName(0xdcad,drop.item)
}
// Battle step table, including both player and enemy phase dispatch.
const duelSteps=[];
for(let step=0;step<64;step++)if([0x9cfc,0x9d1d,0x9d28].includes(ptr(combat,0x8e69+step*2)))duelSteps.push(step);
export const storyData={replay,joins,drops,caps,namesJP,duelSteps};
