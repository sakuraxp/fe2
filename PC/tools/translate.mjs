// Build-time WLA source translator. Each emitted site selects a specialized
// JavaScript instruction; the bus still sees the original operand fetches.
import fs from 'node:fs';
import path from 'node:path';
const root='日文原版rom/fe2/',out='PC/generated/',vendor='PC/vendor/package/';
const read=p=>fs.readFileSync(p,'utf8').replaceAll('\r','');
const asm=p=>read(root+'src/'+p);
const original=fs.readFileSync('日文原版rom/Fire Emblem Gaiden (Japan).nes');
const cpu=read(vendor+'src/cpu.js');
const ops=[...cpu.matchAll(/0x([\da-f]+):\s*\{\s*ins: INS_(\w+),\s*mode: ADDR_(\w+),\s*size: (\d+)/gi)].map(([,hex,name,mode,size])=>({code:parseInt(hex,16),name,mode,size:+size}));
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
 prg[at]=n;if(size===2)prg[at+1]=n>>8
}
fs.writeFileSync(out+'source-map.json',JSON.stringify(banks));
// Link the exact cartridge data. An ambiguous instruction encoding must not
// silently alter operands, jump tables or bank boundaries.
for(let i=0;i<prg.length;i++)if(prg[i]!==original[i+16]){
 const bank=banks[i>>14],pc=(i&16383)+(i>=15*16384?49152:32768);
 throw Error(bank.file+' $'+hex(pc)+' linked '+hex(prg[i])+' expected '+hex(original[i+16])+' near '+bank.sites.findLast(([a])=>a<=pc))
}
console.log('Translated',banks.length,'banks,',banks.reduce((n,b)=>n+b.sites.length,0),'instructions');
// Specialize the cycle-level JSNES operations at build time. Fetched RAM
// instructions and computed entry into data retain the dynamic dispatcher.
const handlers=new Map();
const cases=(part)=>{
 const cases=new Map(),pending=[];
 for(const m of part.matchAll(/^        case (\d+)( \+ STEP_WRITE)?:(?: \{\n([\s\S]*?)^        \})?/gm)){
  pending.push(+m[1]+(m[2]?6:0));
  if(m[3])for(const i of pending.splice(0))cases.set(i,m[3])
 }
 return cases
};
const addressing=cases(cpu.slice(cpu.indexOf('switch (step)'),cpu.indexOf('switch (ins)')));
const execute=cases(cpu.slice(cpu.indexOf('switch (ins)'),cpu.indexOf('// Service an interrupt')));
const constants=Object.fromEntries([...cpu.matchAll(/const ((?:INS|ADDR)_\w+) = (\d+);/g)].map(([,k,v])=>[k,+v]));
function handler(code){
 if(handlers.has(code))return handlers.get(code).name;
 const op=ops.find(o=>o.code===code),name=op.name+'_'+op.mode;
 const mode=constants['ADDR_'+op.mode],ins=constants['INS_'+op.name];
 const write=/^(STA|STX|STY|ASL|LSR|ROL|ROR|INC|DEC)$/.test(op.name);
 const step=[1,2,4,12].includes(mode)||op.name==='JSR'?13:mode+(write&&[8,9,11].includes(mode)?6:0);
 if(!execute.has(ins)||step!==13&&!addressing.has(step))throw Error('Missing handler '+name);
 const body='function '+name+'(){const mode='+mode+',step='+step+';let addr=0,baseHigh=0,crossed=false,temp,value;\n'+
  (step===13?'':'do{\n'+addressing.get(step)+'\n}while(false);\n')+'do{\n'+execute.get(ins)+'\n}while(false);\n}';
 handlers.set(code,{name,body});return name
}
const modules=banks.map(({file,sites},bank)=>{
 const code=['// '+file,'{const bank=compiled['+bank+'];'];
 for(const [pc,line,op,text] of sites)code.push('bank[0x'+hex(pc&16383)+']='+handler(op)+'; // '+line+' '+text);
 code.push('}');
 const content=code.join('\n');
 fs.writeFileSync(out+file.replace('.asm','.js'),content);
 return content.replace(/;.*/g,';').replace(/bank\[0x([0-9A-F]+)\]=/g,(_,n)=>'bank['+parseInt(n,16)+']=')
});
const translated='const compiled=Array.from({length:16},()=>new Array(16384));\n'+
 [...handlers.values()].map(h=>h.body).join('\n')+'\n'+modules.join('\n');
fs.writeFileSync(out+'operations.js',translated.slice(0,translated.indexOf('// bank000.asm')));
const linkedCpu=cpu.replace('      const opcode = this._fetch();',[
 '      if(this.gameSites && this.gameSites[this.REG_PC])this.observeGame();',
 '      const pc=this.REG_PC;',
 '      const fn=pc>=0x8000?compiled[pc>=0xc000?15:this.nes.mmap.prgBank][pc&0x3fff]:null;',
 '      const opcode=this._fetch();',
 '      if(fn&&fn.opcode===opcode){fn.call(this)}else{'
].join('\n')).replace('      // Service an interrupt','      }\n      // Service an interrupt')+'\n'+translated;
// Bundle the existing local hardware modules for file:// and the LAN server.
const files=new Map();let sequence=0;
function bundle(file){
 if(files.has(file))return files.get(file).id;
 const id='lib'+files.size,record={id};files.set(file,record);
 let code=file==='cpu.js'?linkedCpu:read(vendor+'src/'+file);
 // MMC4 swaps 16 KiB PRG and 4 KiB CHR banks repeatedly during battle.
 // These are complete Uint8Array banks. Keep the original loop for objects.
 if(file==='utils.js')code=code.replace('function copyArrayElements(src, srcPos, dest, destPos, length) {',
  '$&\n  if(srcPos===0 && length===src.length && src instanceof Uint8Array && dest instanceof Uint8Array && src.buffer!==dest.buffer && destPos+length<=dest.length){dest.set(src,destPos);return;}');
 if(file==='cpu.js')code+='\n'+[...handlers].map(([op,{name}])=>name+'.opcode='+op+';').join('\n');
 if(file==='ppu/index.js'){
  // With rendering disabled, only sprite counters run on visible dots.
  // Keep dot 340 and all mask transitions on the normal path.
  code=code.replace('      const dot = this.dot;\n      if (\n        dot === 0 &&\n        this.line < 240 &&',
   `      const dot = this.dot;
      if(this.skipDisplay && !this.renderingOn && !this.maskDelay && this.line<240 && dot<340){
        const end=Math.min(340,dot+target-this.dotsRun);
        const pixels=Math.min(257,end)-Math.max(1,dot);
        if(pixels>0)for(let i=0;i<this.sprCount;i++)this.sprX[i]=Math.max(0,this.sprX[i]-pixels);
        this.dotsRun+=end-dot;
        this.dot=end;
        continue;
      }
      if (
        dot === 0 &&
        this.line < 240 &&`);
  // Hidden frames still fetch every tile, change banks and shift registers.
  // Preserve normal composition on lines that could signal sprite zero.
  code=code.replace('  _renderTiles(line, dot, n) {',
    `  _renderTiles(line, dot, n) {
    const paint=!this.skipDisplay||(this.sprite0Line&&!this.sprite0HitFlag);
    // MMC4: only FD/FE fetches can change banks. The final two tiles
    // fully replace the shift registers. Always run those normally.
    if(!paint && n>2 && !this.nes.mmap.bgTileOverride){
      let pos=this.vramAddress;
      const mem=this.vramMem,mirror=this.vramMirrorTable,base=this.f_bgPatternTable<<12;
      while(n>2){
        let addr=mirror[0x2000|(pos&0xc00)]|(pos&1023);
        const span=Math.min(n-2,32-(pos&31));
        for(let end=addr+span;addr<end;addr++){
          const tile=mem[addr];
          if(tile===253||tile===254)this.nes.mmap.latchAccess(base|(tile<<4)|8);
        }
        pos=(pos&31)+span===32?((pos&~31)^1024):pos+span;
        dot+=span*8;n-=span;
      }
      this.vramAddress=pos;
    }`)
   .replace('      const x0 = dot - 1;', '      if(paint){\n      const x0 = dot - 1;')
   .replace('      // After 8 shifts', '      }\n      // After 8 shifts')
   .replace('      const start = ((dot - 1) >> 3) - n;', '      if(!paint)return;\n      const start = ((dot - 1) >> 3) - n;')
   .replace('  endFrame() {','  endFrame() {\n    if(this.skipDisplay)return;');
  // Pass the actual fetched tile and fine scroll to the text layer. Leave
  // palette reads, sprite priority, IRQ and MMC4 latch timing untouched.
  code=code.replace('  _fetchTile() {','  _fetchTile(dot) {')
   .replaceAll('this._fetchTile();','this._fetchTile(dot);')
   .replace('for (let t = 0; t < 2; t++) {\n      this._fetchTile(dot);','for (let t = 0; t < 2; t++) {\n      this._fetchTile(321+t*8);')
   .replace('    mmap.latchAccess(addr + 8);','    if(this.nes.opts.captureText)this.nes.opts.captureText(this,dot,v,ntByte,this.atBits);\n    mmap.latchAccess(addr + 8);')
   .replace('      mmap.latchAccess(addr + 8);','      if(this.nes.opts.captureText)this.nes.opts.captureText(this,dot,v,ntByte,atBits);\n      mmap.latchAccess(addr + 8);')
   .replace('mmap.latchAccess(addr);\n        if (mmap.bgTileOverride)', 'if(this.nes.opts.captureText)this.nes.opts.captureText(this,dot-6,this.vramAddress,this.ntByte);\n        mmap.latchAccess(addr);\n        if (mmap.bgTileOverride)')
 }
 const exports=[];
 code=code.replace(/^import (.+?) from "(.+?)";/gm,(_,spec,rel)=>{
  const dep=path.posix.join(path.posix.dirname(file),rel);
  if(dep==='mappers/index.js')return 'const Mappers=mapperList;';
  return 'const '+spec+'='+bundle(dep)+(spec.startsWith('{')?'':'.default')+';'
 }).replace(/^export (function|const) (\w+)/gm,(_,type,k)=>{exports.push(k);return type+' '+k})
 .replace(/^export default (\w+);/gm,(_,k)=>{exports.push('default:'+k);return ''});
 record.code='const '+id+'=(()=>{\n'+code+'\nreturn {'+exports.join(',')+'};})();\n';
 record.order=sequence++;
 return id
}
const main=bundle('nes.js'),mapper=bundle('mappers/mapper9.js');
const hardware=read('PC/tools/reference.mjs');
const image=original;
const license=read(vendor+'LICENSE');
const runtime='/* JSNES, modified CPU dispatch for ahead-of-time translation.\n'+license+'*/\nconst mapperList={};\n'+
 [...files.values()].sort((a,b)=>a.order-b.order).map(v=>v.code).join('')+
 'const NES='+main+'.default,Mapper9='+mapper+'.default;\n'+hardware+
 'mapperList[10]=MMC4;\nconst cartridge=Uint8Array.from(atob("'+image.toString('base64')+'"),c=>c.charCodeAt(0));\n';
fs.writeFileSync(out+'runtime.js',runtime);
