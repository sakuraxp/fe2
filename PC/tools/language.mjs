// Decode the supplied localization, retaining pointer relocation and control bytes.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {bitmapFont} from './bitmap-font.mjs';
const dir='PC/languages/';
fs.mkdirSync(dir,{recursive:true});
const exe=fs.readFileSync('中文汉化版/圣火徽章外传.exe');
const base=exe.indexOf(Buffer.from([78,69,83,26,16,16,162,0]));
if(base<0)throw Error('Missing localized cartridge');
const jp=fs.readFileSync('日文原版rom/Fire Emblem Gaiden (Japan).nes');
const zh=Buffer.from(exe.subarray(base,base+jp.length));
const gb=new TextDecoder('gbk'),glyphs=Array.from({length:10},(_,page)=>
 Array.from({length:144},(_,i)=>{
  const p=0x3fc88+3*(page*144+i);
  return gb.decode(exe.subarray(p,p+2)).trim()||' '
 }).join(''));
const addr=(b,p)=>16+b*16384+(p&16383);
const hex=n=>n.toString(16).toUpperCase().padStart(2,'0');
const index={},blocks=[];
// Bank 11 copies these two inline menus verbatim to the window buffer.
// Find the original spans from WLA labels, never touch adjacent routines.
const menuAsm=fs.readFileSync('日文原版rom/fe2/src/bank011.asm','utf8');
const menuLabels=Array.from(menuAsm.matchAll(/^L0B([0-9A-F]{4}):/gm),m=>parseInt(m[1],16));
const supplements=[];
const extra=new Map();
function extraTile(ch){
 if(!extra.has(ch)){
  if(extra.size>=134)throw Error('Chinese supplemental page full');
  const cell=10+(54+extra.size)%134;
  if(glyphs[9][cell]!==' ')throw Error('No free overlay glyph slot');
  glyphs[9]=glyphs[9].slice(0,cell)+ch+glyphs[9].slice(cell+1);
  extra.set(ch,cell)
 }
 return extra.get(ch)
}
function inlineMenu(start,lines,columns){
 const end=menuLabels.find(v=>v>start),offset=addr(11,start);
 if(!jp.subarray(offset,offset+end-start).equals(zh.subarray(offset,offset+end-start)))return;
 // Keep each row self-contained using empty cells on the last GBK page.
 const data=[];
 for(const line of lines){
  if(line.length*12>columns*8||line.length+1>columns)throw Error('Menu line too wide '+line);
  data.push(9);
  data.push(...Array.from(line,extraTile));
  data.push(0xed)
 }
 data.push(0xef);
 if(data.length>end-start)throw Error('Inline menu exceeds original span');
 zh.set(data,offset);
 supplements.push([start,start+data.length])
}
inlineMenu(0x8c1d,['战况','待机','设置','记录'],10);
inlineMenu(0x8d33,['Ａ键　选择出击人物','Ｂ键　返回地图','上下　移动光标','左右　查看物品','剩余人数为０时','按ＳＴＡＲＴ键开始战斗'],18);
// Bank 1 uses ED-delimited rows in a scrolling window (L01B79C).
// Repack only oversized literal rows. Do not split substitutions, waits,
// shared suffixes, or messages that already fit the localized layout.
const battleStarts=Array.from({length:64},(_,i)=>zh.readUInt16LE(addr(1,0xb8a0+2*i)));
const reflow=[];
for(const start of new Set(battleStarts)){
 const p=addr(1,start),limit=addr(1,Math.min(0xbfa0,...battleStarts.filter(v=>v>start)));
 const end=zh.indexOf(0xef,p);
 if(end<0||end>=limit)continue;
 let row=p;
 const out=[];
 for(let i=p;i<=end;i++){
  if(zh[i]!==0xed&&i!==end)continue;
  const raw=zh.subarray(row,i);
  if(raw[0]<10&&raw.every(v=>v<144)&&raw.filter(v=>v>=10).length>10){
   const text=decode(row,i);
   const lines=text.match(/.{1,9}[！？。，]?/gu);
   for(let j=0;j<lines.length;j++){
    if(j)out.push(0xed);
    out.push(9,...Array.from(lines[j],extraTile))
   }
   reflow.push({address:'01:'+hex(start),lines})
  }else out.push(...raw);
  out.push(zh[i]);row=i+1
 }
 if(out.length>end-p+1)throw Error('Battle text exceeds original slot '+hex(start));
 zh.set(out,p)
}
index.battleReflow=reflow;
// L0BB244 and L0BB249 share the same promotion message in JP. The
// separate Chinese variant has 专职 in place of 转职. Preserve its header.
const noticePtr=id=>addr(11,zh.readUInt16LE(addr(11,0xb161+2*id)));
const promotion=noticePtr(2),alternate=noticePtr(7);
const promotionRow=p=>zh.indexOf(0xed,p)+1;
const normal=promotionRow(promotion),variant=promotionRow(alternate);
if(decode(normal,noticePtr(3))==='转职成功了！！！'&&
   decode(variant,noticePtr(8))==='专职成功了！！！'&&
   noticePtr(3)-normal===noticePtr(8)-variant)
 zh.copy(zh,variant,normal,noticePtr(3));
// L07B998 and entry 20 of L07AE70 alias L07B99A in the original.
// The localization relocated only the latter pointer.
const alias=addr(7,0xb998),line20=addr(7,0xae70+20*2);
if(jp.readUInt16LE(alias)===jp.readUInt16LE(line20)&&zh.readUInt16LE(alias)===jp.readUInt16LE(alias))
 zh.writeUInt16LE(zh.readUInt16LE(line20),alias);
// Tables and their relocated strings remain a single unit. Other changes
// are limited to font, number formatting, string readers and window layout.
// L0FE609: use the supplied localized table where available. These
// labels have no verified display call, so do not add a new HUD.
const terrainNames='草原 石柱 树林 沙漠 山地 桥梁 城镇 要塞 城堡 河流 天空 海洋 地板 楼梯 竞技场 石墙'.split(' ');
const terrainRanges=[];
for(const [i,label] of terrainNames.entries()){
 const start=jp.readUInt16LE(addr(15,0xe609+2*i));
 const end=i===15?0xe674:jp.readUInt16LE(addr(15,0xe60b+2*i));
 const p=addr(15,start);
 if(!jp.subarray(p,p+end-start).equals(zh.subarray(p,p+end-start)))continue;
 const page=glyphs.findIndex(s=>Array.from(label).every(ch=>s.indexOf(ch,10)>=10));
 const bytes=page<0?[9,...Array.from(label,extraTile)]:[page,...Array.from(label,ch=>glyphs[page].indexOf(ch,10))];
 if(bytes.length+1>end-start)throw Error('Terrain slot too small: '+label);
 zh.set([...bytes,239],p);
 terrainRanges.push([start,end])
}
// L0BB821 is shared by the world map, battle summary and death locations.
// Shorten page-heavy labels in place without moving any subsequent pointer.
const placePointers=Array.from({length:81},(_,i)=>zh.readUInt16LE(addr(11,0xb821+2*i)));
for(const v of new Set(placePointers)){
 const p=addr(11,v),end=zh.indexOf(239,p);
 if(end-p<9||v<0xb8c3||v+end-p>=0xbac2)continue;
 if(placePointers.some(other=>other>v&&other<=v+end-p))continue;
 if(!zh.subarray(p,end).every(code=>code<144))continue;
 const text=decode(p,end);
 if(text.length+1<end-p)zh.set([9,...Array.from(text,extraTile),239],p)
}
// L0B8EF9: collect the conditional commands without changing their
// order or the $05AC availability mask. Only rewrite whole inline labels.
const commands=Array.from(menuAsm.slice(menuAsm.indexOf('\nL0B8EF9:'),menuAsm.indexOf('\nL0B8FAB:'))
 .matchAll(/LDA #(\d+)\s+JSR L0B9D0F\.w/g),m=>+m[1]);
const menuPointers=Array.from({length:128},(_,i)=>zh.readUInt16LE(addr(11,0x9e22+2*i)));
for(const id of commands){
 const v=menuPointers[id],p=addr(11,v),end=zh.indexOf(237,p);
 if(end<=p||end-p>8||menuPointers.some(other=>other>v&&other<=v+end-p))continue;
 if(!zh.subarray(p,end).every(code=>code<144))continue;
 const text=decode(p,end);
 if(text.length+1<end-p)zh.set([9,...Array.from(text,extraTile),237],p)
}
const areas={
 1:[[0xb1ae,0xb1af],[0xb1b2,0xb1b3],[0xb28e,0xb28f],[0xb51d,0xb525],[0xb5a5,0xb5ad],[0xb665,0xb68b],[0xb8a0,0xbfa0]],
 3:[[0x8409,0x8411],[0x84fb,0x8503],[0x96d8,0xbfa0]],
 4:[[0x9954,0x995c],[0x999a,0x999c],[0x9bd3,0x9c09],[0x9ed9,0x9ee4],[0xa077,0xa3a7],[0xa722,0xa72b],[0xa77b,0xa78b],[0xacf8,0xacf9],[0xaebd,0xaf76],[0xb446,0xbfa0]],
 5:[[0x85a7,0x85a8],[0x87bb,0x8805]],
 7:[[0x8798,0x8799],[0x884b,0x89b4],[0xae70,0xbfa0]],
 10:[[0x8766,0x876e],[0x87a5,0x87ad],[0x915c,0x9433],[0xa707,0xbd6f]],
 11:[[0x8115,0x821c],[0x844d,0x844e],[0x8565,0x85fa],[0x8936,0x8a0d],[0x8b61,0x8b69],[0x8bd3,0x8c6f],[0x8dd0,0x8ddd],[0x8eb4,0x8ed7],[0x91a2,0x91a9],[0x935d,0x935e],[0x95d6,0x95d7],[0x9824,0x986a],[0x9ae2,0x9b0a],[0x9d6a,0xa30d],[0xacdd,0xacf7],[0xadb8,0xae59],[0xb09b,0xb595],[0xb821,0xbac2]],
 12:[[0xa9dc,0xaa0f],[0xafde,0xafdf],[0xb026,0xb17f],[0xb930,0xbd85]],
 13:[[0xa879,0xa87f],[0xade3,0xadeb],[0xb27b,0xb27c],[0xb41a,0xb41b]],
 15:[[0xc7d0,0xc7dc],[0xc802,0xc80e],[0xdb73,0xe163],[0xe59d,0xe5a5]],
 16:[[0x8000,0x9000]]
};
areas[11].push(...supplements);
areas[15].push(...terrainRanges);
for(const [bank,list] of Object.entries(areas))for(const [lo,hi] of list){
 const start=addr(+bank,lo),end=start+hi-lo;
 for(let i=start;i<end;){
  if(jp[i]===zh[i]){i++;continue}
  const p=i++;
  while(i<end&&zh[i]!==jp[i])i++;
  blocks.push([p,zh.subarray(p,i).toString('base64')])
 }
}
// Keep the Japanese second VBlank wait at RESET ($C084..$C088).
// No other unclassified cartridge changes should silently go missing.
const covered=Buffer.from(jp);
for(const [offset,data] of blocks)covered.set(Buffer.from(data,'base64'),offset);
const reset=addr(15,0xc084);
for(let i=16;i<jp.length;i++)if(covered[i]!==zh[i]&&(i<reset||i>=reset+5))
 throw Error('Unclassified localization byte at '+hex(i));
// EC has separate four-slot tables in the battle and window readers.
const variableSlots=(bank,base)=>Array.from({length:4},(_,i)=>hex(jp.readUInt16LE(addr(bank,base)+i*2)));
const battleSlots=variableSlots(1,0xb6a7),windowSlots=variableSlots(10,0x8734);
function decode(p,end,group='',controls){
 let page=0,text='';
 // Dialogue window coordinates, dimensions and formatting commands.
 if(['npc','notices','battleEvents','battleScenes','eventAlias','eventWindow'].includes(group)
    &&zh[p+1]!==undefined&&[0x80,0x90,0x50].includes(zh[p+1])&&zh[p+3]<=8)p+=4;
 for(;p<end;p++){
  const v=zh[p];
  if(v>=0xdf&&v<=0xf1&&controls){
   const n=group==='battle'?Number(v===236):({223:1,225:1,228:2,229:5,232:3,233:1,236:1,240:1})[v]||0;
   const entry={code:hex(v),at:text.length};
   if(n)entry.args=Array.from(zh.subarray(p+1,Math.min(end,p+n+1)));
   if(v===236)entry.buffer=(group==='battle'?battleSlots:windowSlots)[zh[p+1]];
   if(v===237)entry.action='line';
   if(v===238)entry.action=group==='battle'?'battleWait':'pageWait';
   if(v===230&&group!=='battle')entry.action='pageWindow';
   controls.push(entry)
  }
  if(group==='battle'&&[232,234,235].includes(v))break;
  if(v===239||v===231)break;
  if((group==='explore'||group==='menus'||group==='rosterHeaders')&&v===237)break;
  // L0A83FC, L0A8588 and L0A863E. Parameters are not printable tiles.
  if(v===229){p+=5;continue}
  if(v===228){p+=2;text+='\n';continue}
  if(v===226||v===227)continue;
  if(v===230){text+='\n▼\n';continue}
  if(v===235){text+='\n';continue}
  if(v===223){p++;continue}
  if(v===224||v===241)continue;
  if(v===225){p++;continue}
  if(v===232){p+=3;continue}
  if(v===240||v===233){p++;continue}
  if(v===236){text+='%'+zh[++p];continue}
  if(v===237||v===238){text+=v===237?'\n':'\n▼\n';continue}
  if(v===234){text+='＊';continue}
  if(v===0xab&&group==='battle'){text+='「';continue}
  if(v===0xa7&&['menus','rosterHeaders'].includes(group)){text+='：';continue}
  if(v===0xad&&group==='rosterHeaders'){text+='/';continue}
  if(v<10){page=v;continue}
  if(v<144)text+=glyphs[page][v];
  else if(v<154)text+=v-144;
  else if(v===255)text+=' ';
  else text+='{'+hex(v)+'}'
 }
 return text
}
for(const [name,b,p,n,limit] of [
 ['battle',1,0xb8a0,64,0xbfa0],['dialogue',3,0x96d8,76,0xbfa0],['map',7,0x884b,26,0x89b4],
 ['rosterHeaders',11,0x8963,7,0x89d4],
 ['battleEvents',7,0xae70,21,0xb998],['eventAlias',7,0xb998,1,0xb9c7],
 ['battleScenes',7,0xb9c9,9,0xbbcb],['npc',10,0x915c,35,0x9433],
 ['story',10,0xa707,37,0xbd6f],['menus',11,0x9e22,128,0xa30d],['notices',11,0xb161,88,0xb595],
 ['eventWindow',12,0xb92e,1,0xb9e0],['endingFirst',4,0xb7a2,31,0xbdc2],
 ['endingLast',12,0xb9e0,15,0xbd85],
 ['locations',11,0xb821,81],['explore',12,0xb0ae,24],['classes',15,0xdb73,24],
 ['enemies',15,0xdc2e,22],['items',15,0xdcad,59],['names',15,0xdea9,43],
 ['enemyNames',15,0xdfba,88,0xe163],['terrain',15,0xe609,16,0xe674]
]){
 const pointers=Array.from({length:n},(_,i)=>zh.readUInt16LE(addr(b,p)+2*i));
 const base=b===15?0xc000:0x8000;
 index[name]=pointers.map(v=>{
  if(v<base||v>=base+16384)return null;
  const next=Math.min(limit??base+16384,...pointers.filter(t=>t>v));
  const controls=[];
  const text=decode(addr(b,v),addr(b,v)+next-v,name,controls);
  return {address:hex(b)+':'+hex(v),text,...(controls.length?{controls}:{})}
 })
}
// L04B09E dispatches line 31 to L0CB907 despite a spare bank 4 pointer.
index.endingLines=index.endingFirst.concat(index.endingLast);
delete index.endingFirst;delete index.endingLast;
// L04B139, L04B25E: only roster entries are shown. Dead units use
// line 1 prefixed by the location at record+11, including dungeon aliases.
const read4=p=>jp[addr(4,p)];
const rosterName=id=>index.names[id-1]?.text.trim();
index.endingDeathLocations=Array.from({length:32},(_,i)=>read4(0xb295+i));
index.characterEndings=Array.from({length:read4(0xb13d)},(_,i)=>{
 const id=read4(0xb160+i),name=rosterName(id);
 let p=jp.readUInt16LE(addr(4,0xbdc2+2*(id-1)));
 const flags=read4(p++),dependencies=[],branches=[];
 // L04B2DF shifts four times, including unused slots. L04B344
 // compares packed high/low nibbles, then takes the fallback line.
 for(let n=0;n<(flags&7);n++){
  const other=read4(p++);
  dependencies.push({id:other&63,name:rosterName(other&63),bit:8>>n,mode:other>>6})
 }
 const count=flags?read4(p++):0,lines=p+Math.ceil(count/2);
 for(let n=0;n<=count;n++){
  const mask=n===count?null:(read4(p+(n>>1))>>(n%2?0:4))&15;
  const line=read4(lines+n);
  branches.push({mask,line,text:index.endingLines[line].text})
 }
 return {id,name,deathLine:1,dependencies,branches}
});
// L04A3FC: final speech, narrative, roll, individual fates, final screen.
// The translated L04AEE2 reads unpacked lines. Keep ED blank rows and
// EF blocks distinct, including the final empty row before a page change.
const endingRows=[],b4=p=>zh[addr(4,p)];
function endingBlock(start,center){
 const rows=[];
 for(let p=start;p<0xc000;){
  const from=p;
  while(p<0xc000&&b4(p)!==0xed&&b4(p)!==0xef)p++;
  const bytes=Array.from(zh.subarray(addr(4,from),addr(4,from)+p-from));
  rows.push(decode(addr(4,from),addr(4,from)+bytes.length));
  if(center&&bytes.length&&bytes[0]<10&&bytes.every(v=>v<144||v===255))
   endingRows.push([center,bytes]);
  if(p===0xc000||b4(p++)===0xef)break
 }
 return {address:'04:'+hex(start),rows}
}
const narrative=Array.from({length:11},(_,i)=>endingBlock(zh.readUInt16LE(addr(4,0xb78c+2*i)),12));
const creditsStart=b4(0xacf8)|(b4(0xacfd)<<8);
const credits=[];
let cursor=creditsStart;
for(let i=0;i<9;i++){
 const layout=0xaddd+3*i,center=b4(layout),top=b4(layout+1),count=b4(layout+2);
 // L04AD76 switches to the fixed copyright line for the ninth card.
 if(i===8)cursor=0xb66f;
 const rows=[];
 for(let j=0;j<count;j++){
  const start=cursor;
  while(cursor<0xc000&&b4(cursor)!==0xed&&b4(cursor)!==0xef)cursor++;
  const bytes=Array.from(zh.subarray(addr(4,start),addr(4,start)+cursor-start));
  rows.push({y:top+16*j,text:decode(addr(4,start),addr(4,start)+bytes.length)});
  if(bytes.length&&bytes[0]<10)endingRows.push([center,bytes]);
  cursor++
 }
 credits.push({center,rows})
}
index.finale={speech:index.eventWindow[0],narrative,
 rosterTitle:endingBlock(0xb446,12),roster:endingBlock(b4(0xaf71)|(b4(0xaf75)<<8)),
 roll:endingBlock(b4(0xaebd)|(b4(0xaec2)<<8),7),credits};
index.prologue=decode(addr(4,0xa0e7),addr(4,0xa3a7));
index.directMenus=Object.fromEntries(Object.entries({
 world:0x8bd3,commands:0x8c1d,difficulty:0x8c65,deployment:0x8d33,settings:0x9856
}).map(([k,v])=>[k,decode(addr(11,v),addr(11,menuLabels.find(t=>t>v)))]));
// Bank 11: extract the immediate column widths at each JSR L0B8B5A.
// The last INC $17 makes a width of A+1 cells. The Chinese reader counts
// page changes as cells too. Keep the original pointer strings untouched.
const fieldSites=[],shortFields={};
const menuBank=zh.subarray(addr(11,0x8000),addr(11,0x8000)+16384);
// L0B9177: padded name, DEX, L0B9D2F decimal field, localized HP tiles.
const spellLayout={costColumn:menuBank[0x118e],digits:menuBank[0x1d3c],
 hp:[menuBank[0x11a2],menuBank[0x11a8]]};
index.battleWindows={commands:commands.map(id=>({id,text:index.menus[id].text})),
 spellLayout,spells:index.items.slice(23,47).map(({text},i)=>({
  id:i+23,text,cost:jp[addr(15,0xd9f4)+23+i],flags:jp[addr(15,0xdafd)+23+i]
 }))};
for(const [,label,operand] of menuAsm.matchAll(/^L0B([0-9A-F]{4}):[^:]*?LDA #(\d+)\s+JSR L0B8B5A\.w/gm)){
 const from=parseInt(label,16)-0x8000;
 const call=menuBank.indexOf(Buffer.from([0xa9,+operand,0x20,0x5a,0x8b]),from);
 if(call>=0)fieldSites.push({address:'0B:'+hex(0x8002+call),cells:1+menuBank[call+1]})
}
index.fixedColumns={fieldSites,fields:{}};
for(const group of ['names','enemyNames','classes','enemies','items','locations','terrain']){
 index.fixedColumns.fields[group]=index[group].map(({address,text})=>{
  const p=addr(parseInt(address.slice(0,2),16),parseInt(address.slice(3),16));
  const bytes=zh.subarray(p,zh.indexOf(239,p));
  const pixels=Array.from(bytes).reduce((w,v)=>w+(v<10?0:v<144?12:8),0);
  if(['names','enemyNames'].includes(group)&&bytes.length>=5&&bytes.length>text.length+1&&bytes.every(v=>v<144))
   shortFields[bytes.join(',')]=[9,...Array.from(text,extraTile)];
  return {address,cells:bytes.length,pixels}
 })
}
fs.writeFileSync(dir+'zh-CN.catalog.json',JSON.stringify(index,null,2));
const palette=Array.from({length:64},(_,i)=>exe.readUIntLE(0x40d68+3*i,3));
const ini=gb.decode(fs.readFileSync('中文汉化版/圣火徽章外传.ini'));
const logFont=Buffer.from(ini.match(/^LogFont=([\dA-F]+)/im)[1],'hex');
const family=gb.decode(logFont.subarray(28,logFont.indexOf(0,28)));
// TextOutA in the localized front end uses a 12px square and y - 2.
const size=12;
const chars=[...new Set(glyphs.join(''))].join('');
const b64=s=>Buffer.from(s).toString('base64');
const atlas=bitmapFont(chars,size,missing=>{
 const input=JSON.stringify({family:b64(family),size,chars:b64(missing)});
 return Buffer.from(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',fs.readFileSync('PC/tools/glyphs.ps1','utf8')],{input,encoding:'utf8',windowsHide:true}).trim(),'base64')
});
const font={family,size,chars,...atlas,dy:-2};
const names=index.names.map(entry=>entry?.text.trim());
fs.writeFileSync(dir+'zh-CN.json',JSON.stringify({language:'简体中文',glyphs,blocks,palette,font,names,endingRows,shortFields,spellLayout},null,1));
