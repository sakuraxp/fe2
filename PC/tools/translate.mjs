import fs from 'node:fs';
import {field,stateSource,lift,gameRoutines} from './lift.mjs';
import {createHash} from 'node:crypto';
const root='日文原版rom/fe2/',out='PC/generated/';
const read=p=>fs.readFileSync(p,'utf8').replaceAll('\r','');
const asm=p=>read(root+'src/'+p);
const original=fs.readFileSync('日文原版rom/Fire Emblem Gaiden (Japan).nes');
if(createHash('sha1').update(original).digest('hex')!=='2153ae9a7b1c63e8d4d83a807f1c8c1f482f7293')throw Error('日版 NES 资源版本不匹配');
// Only the linker needs instruction encodings. The browser receives functions.
const ops=[];
function forms(name,modes,codes){
 const list=modes.split(' ');
 codes.split(' ').forEach((v,i)=>{
  if(v==='-')return;
  const mode=list[i],size=/^(IMP|ACC)$/.test(mode)?1:/^(ABS[XY]?|INDABS)$/.test(mode)?3:2;
  ops.push({name,mode,size,code:parseInt(v,16)})
 })
}
for(const [i,n] of 'ORA AND EOR ADC STA LDA CMP SBC'.split(' ').entries())
 forms(n,'PREIDXIND ZP IMM ABS POSTIDXIND ZPX ABSY ABSX',[1,5,9,13,17,21,25,29].map(v=>(32*i+v).toString(16)).join(' '));
for(const [i,n] of 'ASL ROL LSR ROR'.split(' ').entries())
 forms(n,'ZP ACC ABS ZPX ABSX',[6,10,14,22,30].map(v=>(32*i+v).toString(16)).join(' '));
for(const [i,n] of 'BPL BMI BVC BVS BCC BCS BNE BEQ'.split(' ').entries())forms(n,'REL',(16+32*i).toString(16));
for(const pair of 'PHP08 CLC18 PLP28 SEC38 RTI40 PHA48 RTS60 PLA68 SEI78 DEY88 TXA8A TYA98 TXS9A TAYA8 TAXAA CLVB8 INYC8 DEXCA CLDD8 INXE8 NOPEA'.split(' '))forms(pair.slice(0,3),'IMP',pair.slice(3));
forms('JMP','ABS INDABS','4c 6c');forms('JSR','ABS','20');
forms('LDX','IMM ZP ABS ZPY ABSY','a2 a6 ae b6 be');
forms('LDY','IMM ZP ABS ZPX ABSX','a0 a4 ac b4 bc');
forms('STX','ZP ABS ZPY','86 8e 96');forms('STY','ZP ABS ZPX','84 8c 94');
forms('CPX','IMM ZP ABS','e0 e4 ec');forms('CPY','IMM ZP ABS','c0 c4 cc');
forms('BIT','ZP ABS','24 2c');forms('DEC','ZP ABS ZPX ABSX','c6 ce d6 de');forms('INC','ZP ABS ZPX ABSX','e6 ee f6 fe');
const enc=new Map(read(root+'jp.tbl').split('\n').filter(Boolean).map(s=>[s.slice(s.indexOf('=')+1),Buffer.from(s.split('=')[0],'hex')]));
const defs=asm('defines.s'),symbols=new Map(),macros=new Map();
for(const [,k,v] of defs.matchAll(/\.DEFINE (\w+) \$([\dA-F]+)/g))symbols.set(k,parseInt(v,16));
for(const [,k,v] of defs.matchAll(/\.MACRO (\w+)\n\.db (.*)/g))macros.set(k,v);
const prg=Buffer.alloc(16*16384),banks=[],pending=[];
for(const [,k,v] of defs.matchAll(/\.DEFINE (\w+) (\w+)/g))symbols.set(k,symbols.get(v));
const hex=n=>n.toString(16).toUpperCase().padStart(4,'0');
function number(expr){
 const key=expr.replace(/\.w|\s|[()]/gi,'');
 if(key.startsWith('<'))return number(key.slice(1))&255;
 if(key.startsWith('>'))return number(key.slice(1))>>8;
 if(key.includes('+'))return key.split('+').reduce((a,v)=>a+number(v),0);
 if(key.includes('-'))return key.split('-').map(number).reduce((a,v)=>a-v);
 if(symbols.has(key))return symbols.get(key);
 if(/^\$[0-9a-f]+$/i.test(key))return parseInt(key.slice(1),16);
 if(/^\d+$/.test(key))return +key;
 throw Error('Unknown symbol '+key)
}
function instruction(name,arg){
 let mode;
 if(/^B(CC|CS|EQ|MI|NE|PL|VC|VS)$/.test(name))mode='REL';
 else if(!arg)mode=/^(ASL|LSR|ROR|ROL)$/.test(name)?'ACC':'IMP';
 else if(arg.startsWith('#'))mode='IMM';
 else if(/^\(\$\w{2}\),Y$/.test(arg))mode='POSTIDXIND';
 else if(/^\(\$\w{2},X\)$/.test(arg))mode='PREIDXIND';
 else if(name==='JMP'&&arg.startsWith('('))mode='INDABS';
 else mode=(/^\$[\dA-F]{2}(?:,|$)/i.test(arg)?'ZP':'ABS')+(arg.match(/,([XY])$/)?.[1]||'');
 const op=ops.find(o=>o.name===name&&o.mode===mode&&(name!=='NOP'||o.code===0xea)&&(name!=='SBC'||o.code!==0xeb));
 if(!op)throw Error('Unknown operation '+name+' '+arg);
 return op
}
fs.mkdirSync(out,{recursive:true});
for(let bank=0;bank<16;bank++){
 const file='bank'+String(bank).padStart(3,'0')+'.asm',lines=asm(file).split('\n');
 const base=bank===15?49152:32768,offset=bank*16384-base;
 const sites=[],labels={},assets=[];
 let pc=base,skip=false;
 const put=b=>{prg[pc+offset]=b;pc++};
 for(let line=0;line<lines.length;line++){
  let s=lines[line].trim().replace(/;.*$/,'').trim();
  if(s.startsWith('.IFDEF')){skip=true;continue}
  if(s==='.ELSE'||s==='.ENDIF'){skip=false;continue}
  if(skip||!s||/^\.(BANK|ORG|SECTION|ENDS)\b/.test(s))continue;
  if(s.endsWith(':')){
   const key=s.slice(0,-1);
   if(/^L[\dA-F]{6}$/.test(key)&&parseInt(key.slice(-4),16)!==pc)throw Error(file+':'+(line+1)+' '+key+' at '+hex(pc));
   symbols.set(key,pc);labels[key]=pc;continue
  }
  let op=s.split(/\s+/)[0],arg=s.slice(op.length).trim();
  if(macros.has(op)){arg=macros.get(op).replace('\\1',arg);op='.db'}
  if(op==='.STRINGMAP'){
   const text=arg.slice(arg.indexOf('"')+1,arg.lastIndexOf('"'));
   for(let i=0;i<text.length;){
    const key=enc.has(text.slice(i,i+2))?text.slice(i,i+2):text[i];
    if(!enc.has(key))throw Error(file+':'+line+' unknown glyph '+key);
    for(const n of enc.get(key))put(n);
    i+=key.length
   }
  }else if(op==='.INCBIN'){
   // Original linked data supplies the exact compressed TMX stream.
   const end=lines.slice(line+1).join('\n').match(/^L[\dA-F]{2}([\dA-F]{4}):/m);
   const length=(end?parseInt(end[1],16):base+16384)-pc;
   const name=arg.split('"')[1],filePath=root+'bin/'+name;
   const blob=fs.existsSync(filePath)?fs.readFileSync(filePath):original.subarray(16+pc+offset,16+pc+offset+length);
   assets.push({name,pc,length:blob.length});for(const n of blob)put(n)
  }else if(/^\.d[bw]$/i.test(op)){
   const size=op.toLowerCase()==='.dw'?2:1;
   for(const value of arg.replace(/\s*([+-])\s*/g,'$1').split(/[,\s]+/).filter(Boolean)){
    pending.push({at:offset+pc,size,value,file,line});pc+=size
   }
  }else{
   const ins=instruction(op,arg);
   sites.push([pc,line+1,ins.code,s]);put(ins.code);
   if(ins.size>1)pending.push({at:offset+pc,size:ins.size-1,value:arg.replace(/^#/,'').replace(/,([XY])\)?$/,''),relative:ins.mode==='REL'?pc+1:0,file,line});
   pc+=ins.size-1
  }
 }
 if(pc!==base+16384)throw Error(file+' end '+hex(pc));
 banks.push({file,sites,labels,assets})
}
for(const {at,size,value,relative,file,line} of pending){
 let n;
 try{n=number(value)-(relative||0)}catch(e){throw Error(file+':'+(line+1)+' '+e.message)}
 if(relative&&(n< -128||n>127))throw Error(file+':'+(line+1)+' branch out of range');
 prg[at]=n;if(size===2)prg[at+1]=n>>8
}
fs.writeFileSync(out+'source-map.json',JSON.stringify(banks));
// Make the linked program available only to the build-time data extractors.
export const linked=Buffer.concat([Buffer.alloc(16),prg,original.subarray(16+prg.length)]);
const data=Buffer.from(linked);
const reg={A:'s.REG_ACC',X:'s.REG_X',Y:'s.REG_Y',S:'s.sp'};
const cond={BPL:'!s.n',BMI:'s.n',BCC:'!s.F_CARRY',BCS:'s.F_CARRY',BEQ:'s.z',BNE:'!s.z',BVC:'!s.v',BVS:'s.v'};
const codes=new Map(ops.map(o=>[o.code,o]));
const specialized=gameRoutines(banks[15].sites,symbols);
function emit(bank,[pc,line,opcode],bytes=prg,successor){
 const {name:n,mode:m,size}=codes.get(opcode);
 const at=bank*16384+(pc&16383),next=pc+size;
 const arg=size===3?bytes.readUInt16LE(at+1):size===2?bytes[at+1]:0;
 if(bytes===prg)data.fill(0,16+at,16+at+size);
 const index=m==='POSTIDXIND'?reg.Y:reg[m.at(-1)],store=n.startsWith('ST'),modify=/^(ASL|LSR|ROL|ROR|INC|DEC)$/.test(n);
 let addr=String(arg),ticks={IMP:2,ACC:2,IMM:2,ZP:3,ABS:4,ZPX:4,ZPY:4,ABSX:4,ABSY:4,POSTIDXIND:5,PREIDXIND:6,INDABS:5,REL:2}[m];
 let pre='',body='',target=String(next);
 if(m==='ZPX'||m==='ZPY')addr='(('+arg+'+'+index+')&255)';
 if(m==='PREIDXIND')addr='s.ptr(('+arg+'+s.REG_X)&255)';
 if(['POSTIDXIND','ABSX','ABSY'].includes(m)){
  pre='const base='+(m==='POSTIDXIND'?'s.ptr('+arg+')':arg)+',a=(base+'+index+')&65535;';
  addr='a';
  if(store||modify)ticks++;
  else pre+='if((a^base)&65280)s.cycles++;'
 }
 const property=(m==='ABS'||m==='ZP')&&field(arg);
 const value=m==='IMM'?String(arg):m==='ACC'?reg.A:property?'s.state.'+property:'s.read('+addr+')';
 const write=v=>property?'s.state.'+property+'='+v:'s.write('+addr+','+v+')';
 if(modify&&m!=='ACC')ticks+=2;
 if(cond[n]){
  const dest=next+(arg<<24>>24);
  target='('+cond[n]+'?(s.cycles+='+(((next^dest)&65280)?2:1)+','+dest+'):'+next+')'
 }else if(/^LD/.test(n))body=reg[n[2]]+'=s.nz('+value+')';
 else if(store)body=write(reg[n[2]]);
 else if(/^T/.test(n))body=reg[n[2]]+'='+(n==='TXS'?reg.X:'s.nz('+reg[n[1]]+')');
 else if(/^(INX|INY|DEX|DEY)$/.test(n))body=reg[n[2]]+'=s.nz('+reg[n[2]]+(n[0]==='I'?'+1)':'-1)');
 else if(modify){
  const result='s.nz('+({INC:'x+1',DEC:'x-1',ASL:'x<<1',LSR:'x>>1',ROR:'(x>>1)|(s.F_CARRY<<7)',ROL:'(x<<1)|s.F_CARRY'})[n]+')';
  body='const x='+value+',y='+result+';';
  if(!['INC','DEC'].includes(n))body+='s.F_CARRY='+(['ROR','LSR'].includes(n)?'x&1':'x>>7')+';';
  body+=m==='ACC'?'s.REG_ACC=y':write('y')
 }else if(n==='JSR'){body='s.push16('+(next-1)+')';target=addr;ticks=6}
 else if(n==='JMP'){target=m==='ABS'?addr:'s.ptr('+addr+')';ticks=m==='ABS'?3:5}
 else if(n==='RTS'){target='(s.pop16()+1)&65535';ticks=6}
 else if(n==='RTI'){body='s.restore(s.pop())';target='s.pop16()';ticks=6}
 else if(n==='PHA'||n==='PHP'){body='s.push('+(n==='PHA'?reg.A:'s.status()|16')+')';ticks=3}
 else if(n==='PLA'||n==='PLP'){body=n==='PLA'?'s.REG_ACC=s.nz(s.pop())':'s.restore(s.pop())';ticks=4}
 else if(n==='ADC'||n==='SBC')body='s.add('+value+(n==='SBC'?'^255':'')+')';
 else if(['CMP','CPX','CPY'].includes(n))body='s.compare('+(n==='CMP'?reg.A:reg[n[2]])+','+value+')';
 else if(['AND','ORA','EOR'].includes(n))body='s.REG_ACC=s.nz(s.REG_ACC'+({AND:'&',ORA:'|',EOR:'^'})[n]+value+')';
 else if(n==='BIT')body='s.bit('+value+')';
 else body=({SEI:'s.i=1',CLD:'s.d=0',CLV:'s.v=0',CLC:'s.F_CARRY=0',SEC:'s.F_CARRY=1',NOP:''})[n];
 if(body===undefined||/\bundefined\b/.test(pre+body+target))throw Error('Unsupported '+n+' bank '+bank+' line '+line);
 if(successor?.[0]===next){
  const following=codes.get(successor[2]),p=at+size+1;
  const operand=following.size===3?bytes.readUInt16LE(p):bytes[p];
  const fast=lift({pc,next,op:n,arg,following,operand,mode:m,cycles:ticks,reg,condition:cond,read:value});
  if(fast)pre=fast+pre
 }
 return 'b['+(pc&16383)+']=s=>{'+(specialized.get(pc)||'')+pre+body+';s.REG_PC='+target+';s.cycles+='+ticks+'}'
}
const chunks=banks.map(({sites},i)=>{
 const code=['{const b=routines['+i+'];',...sites.map((site,j)=>emit(i,site,prg,sites[j+1])),'}'].join('\n');
 fs.writeFileSync(out+'bank'+String(i).padStart(3,'0')+'.js',code);
 return code
});
for(const entry of ['RESET','NMI']){
 if(!banks[15].sites.some(([pc])=>pc===symbols.get(entry)))throw Error('Missing entry '+entry);
}
const runtime=['const routines=Array.from({length:16},()=>new Array(16384));',...chunks,
 'const resources=Uint8Array.from(atob("'+data.toString('base64')+'"),c=>c.charCodeAt(0));',
 'const gameEntry='+JSON.stringify({start:symbols.get('RESET'),interrupt:symbols.get('NMI')})+';',
 read('PC/state.js'),stateSource(symbols),...['sound','display','machine'].map(f=>read('PC/'+f+'.js'))].join('\n');
// Parse the generated source before publishing it. Never execute it at build time.
new Function(runtime);
fs.writeFileSync(out+'runtime.js',runtime);
console.log('Generated JS for '+banks.reduce((n,b)=>n+b.sites.length,0)+' ASM sites');

// Only compile the display changes selected by language.mjs. A translated
// instruction can replace several shorter ones or move the following sites.
export function compileTextLayout(pack){
 const localized=Buffer.from(linked);
 for(const [p,v] of pack.blocks)Buffer.from(v,'base64').copy(localized,p);
 const bytes=localized.subarray(16),result=['function useChineseLayout(){'];
 codes.set(128,{name:'NOP',mode:'IMM',size:2});
 for(const [bank,{sites}] of banks.entries()){
  const offset=bank*16384-(bank===15?49152:32768);
  let end=0,prior;
  result.push('{const b=routines['+bank+'];');
  for(const [pc,line,opcode] of sites){
   const previous=prior;prior=[pc,line,opcode];
   const limit=pc+codes.get(opcode).size;
   if(end<=pc){
    if(bytes.subarray(pc+offset,limit+offset).equals(prg.subarray(pc+offset,limit+offset)))continue;
    if(previous&&previous[0]+codes.get(previous[2]).size===pc&&previous[0]>=end)
     result.push(emit(bank,previous,bytes));
    end=pc
   }
   while(end<limit){
    const op=bytes[end+offset],form=codes.get(op);
    if(!form)throw Error('Unknown layout instruction '+hex(op)+' in '+bank+':'+hex(end));
    result.push(emit(bank,[end,line,op],bytes));end+=form.size
   }
  }
  result.push('}')
 }
 result.push('}');
 return result.join('\n')
}
