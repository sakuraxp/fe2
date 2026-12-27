// The Windows localization uses ten GBK pages, blank CHR cells and a
// separate text plane. Read only background fetches from its font bank.
function attachChinese(pack,cart){
 for(const [offset,encoded] of pack.blocks){
  const bytes=atob(encoded);
  for(let i=0;i<bytes.length;i++)cart[offset+i]=bytes.charCodeAt(i)
 }
 // Retain row buffers across frames instead of allocating a tuple per tile.
 const rows=[],pool=[];
 const {size,chars,bitmap,dy}=pack.font;
 const spell=pack.spellLayout;
 // L0B9177. Match the fixed HP suffix and decimal cells, never infer
 // spell selection from the current actor or the battle phase.
 function spellPitch(row,i){
  const cost=i+3*spell.costColumn,hp=cost+3*spell.digits;
  if(row[hp+1]!==spell.hp[0]||row[hp+4]!==spell.hp[1]||
     row[hp+3]-row[i]!==8*(spell.costColumn+spell.digits+1))return 0;
  let first=cost,count=0;
  while(first<hp&&row[first+1]===255)first+=3;
  if(first===hp)return 0;
  for(let j=first;j<hp;j+=3)if(row[j+1]<144||row[j+1]>153)return 0;
  for(let j=i;j<cost;j+=3){
   const v=row[j+1];
   if(v===255)break;
   if(v>=144)return 0;
   if(v>=10)count++
  }
  if(count<2)return 0;
  // Keep 12px bitmaps. A five-character name beside a two-digit
  // cost has 56 pixels: share one edge column at each of four joins.
  return Math.min(size,Math.floor((row[first]-row[i]-size)/(count-1)))
 }
 // L0B8B5A: X is the first free cell before the terminating ED.
 // The padding loop writes before decrementing, so a zero count wraps
 // to 255. Skip that loop for an exact fit, including four-kanji names.
 function fitColumn(cpu){
  const m=cpu.mem,start=m[0x16],end=m[0x450],capacity=cpu.REG_ACC+1;
  if(end<start||capacity>9)return;
  let length=end-start;
  if(length>=capacity){
   const key=m.subarray(0x451+start,0x451+end).join(',');
   const compact=pack.shortFields[key];
   if(compact&&compact.length<=capacity){
    m.set(compact,0x451+start);
    length=compact.length;
    m[0x450]=start+length
   }
  }
  if(length>=capacity||!length){
   cpu.REG_X=m[0x450];
   m[0x17]=Math.max(0,capacity-length);
   cpu.REG_PC=length?0x8b7d:0x8b73
  }
 }
 // L01B647 / L0A8701: EC indexes four EF-terminated RAM strings.
 // Measure the expanded row, not the two-byte placeholder. Count both
 // nametable cells and overlay pixels, including padded decimal fields.
 function fitVariable(cpu,battle){
  const m=cpu.mem,offset=m[battle?0x7db8:0x7db0];
  const used=m[battle?0x7db9:0x7db1],limit=m[battle?0x5a7:0x7dd0];
  if(!offset||used<=(battle?0:2)||!limit||limit>32||battle&&m[0x7dbc])return;
  const word=p=>cpu.read(p)|cpu.read(p+1)<<8;
  const source=word(battle?0x7e:0x7c)+offset;
  const external=!battle&&source>=0x8000&&source<0xc000&&m[0x7da7];
  const read=p=>external&&p>=0x8000&&p<0xc000?cart[16+m[0x7da7]*16384+p-0x8000]:cpu.read(p);
  const pos=source;
  if(read(pos)!==0xec)return;
  const table=battle?0xb6a7:0x8734;
  const line=word(6);
  let cells=0,pixels=0,extent=0;
  function add(v){
   cells++;
   if(v>=144)pixels=cells*8;
   else if(v>=10)pixels+=size;
   extent=Math.max(extent,pixels)
  }
  for(let i=0;i<used;i++)add(m[line+i]);
  function fits(){return cells<=limit&&extent<=limit*8}
  // Read the real four substitution slots. A slot can contain either
  // text or a right-aligned number; its padding still occupies cells.
  function segment(at){
   const slot=read(at+1);
   if(slot>3)return 0;
   const field=word(table+2*slot);
   let n=0;
   while(n<16&&m[field+n]!==0xef)add(m[field+n++]);
   if(n===16)return 0;
   let next=at+2;
   while(next<pos+64){
    const v=read(next);
    if(v===undefined||v>=0xdf&&v!==0xff)break;
    add(v);next++
   }
   return next
  }
  const next=segment(pos);
  if(!next)return;
  if(fits()){
   // Keep adjacent values together when the whole phrase fits a fresh
   // line. Otherwise let the next EC choose its own break. Never look
   // through an explicit line break, page wait or window command.
   if(read(next)!==0xec||!segment(next)||fits())return;
   cells=battle?0:2;pixels=extent=cells*8;
   if(!segment(pos)||!segment(next)||!fits())return;
  }
  // End the current row without consuming EC. The native reader handles
  // the next line, scrolling and waits. Never retry on an empty row.
  if(battle){
   m[0x7db3]=1;cpu.REG_PC=0xb5c3
  }else{
   m[0x7db0]--;cpu.REG_PC=0x8678
  }
 }
 // L01B65C stops as soon as the 16th cell is copied, before reading
 // the field terminator. Finish that EC here only when no bytes remain.
 // Coalesce one coincident ED, retaining any further intentional blanks.
 function finishBattleRow(cpu){
  const m=cpu.mem;
  if(cpu.REG_X!==m[0x5a7]||!m[0x7db9])return;
  const base=m[0x7e]|m[0x7f]<<8;
  let i=m[0x7db8];
  if(m[0x7dbc]){
   const slot=cpu.read(base+i+1);
   if(cpu.read(base+i)!==0xec||slot>3)return;
   const ptr=0xb6a7+2*slot;
   if(cpu.read(cpu.ptr(ptr)+m[0x7dbc])!==0xef)return;
   m[0x7dbc]=0;i+=2
  }else{
   let j=0;while(j<i&&cpu.read(base+j)!==0xec)j++;
   if(j===i)return
  }
  if(cpu.read(base+i)===0xed)i++;
  m[0x7db8]=i
 }
 // L04AE7A centers the encoded cell count. The overlay instead measures
 // visible pixels. Match the actual row and anchor so dialogue, names and
 // the original split-screen scroll remain under cartridge control.
 const endingStarts=new Map();
 for(const [center,bytes] of pack.endingRows){
  const anchor=(4+center)*8;
  const x=anchor-8*((bytes.length+1)>>1);
  const width=bytes.reduce((sum,v)=>sum+(v<10?0:v===255?8:size),0);
  const key=x*10+bytes[0];
  if(!endingStarts.has(key))endingStarts.set(key,[]);
  endingStarts.get(key).push({bytes,offset:anchor-width/2-x})
 }
 let ending=false,intro=false;
 function centered(row,i,x,v){
  const options=endingStarts.get(x*10+v);
  if(!options)return null;
  next:for(const option of options){
   const {bytes}=option;
   for(let j=0;j<bytes.length;j++)
    if(row[i+3*j]!==x+8*j||row[i+3*j+1]!==bytes[j])continue next;
   const end=i+bytes.length*3;
   if(row[end+1]<144)continue;
   return option
  }
  return null
 }
 const bits=atob(bitmap),lookup=pack.glyphs.map(page=>Array.from(page,ch=>ch===' '?-1:chars.indexOf(ch)));
 function captureText(ppu,dot,v,tile,attribute=ppu.atBits){
  if(!ppu.f_bgVisibility||dot>256&&dot<321)return;
  const line=dot>=321?(ppu.line===261?0:ppu.line+1):ppu.line;
  const fine=(v>>12)&7;
  if(fine&&line!==0)return;
  const m=ppu.nes.mmap;
  const bank=ppu.f_bgPatternTable?(m.latch1===253?m.chrBankFD1:m.chrBankFE1):(m.latch0===253?m.chrBankFD0:m.chrBankFE0);
  if(bank!==0)return;
  const scene=ppu.nes.state;
  intro=scene.scene===0&&scene.openingStep===0&&m.chrBankFE1===0;
  if(!ending&&m.prgBank===4&&ppu.nes.cpu.mem[0x7a74]===1)ending=true;
  const y=line-fine;
  const x=(dot>=321?dot-321:dot+15)-ppu.fineX;
  if(y>=240||x>=256)return;
  const row=pool[y+8]??=[];
  if(row.length===0)rows.push(y);
  row.push(x,tile,ppu.pixColors[attribute*4+1]|0xff000000)
 }
 const masks=new Uint16Array(bits.length/2);
 for(let i=0;i<masks.length;i++)masks[i]=bits.charCodeAt(i*2)|(bits.charCodeAt(i*2+1)<<8);
 function glyph(pixels,id,left,top,color){
  if(left>=256||left<=-size)return;
  const clip=((1<<Math.min(size,256-left))-1)&(-1<<Math.max(0,-left));
  const end=Math.min(size,240-top);
  for(let y=Math.max(0,-top);y<end;y++){
   let mask=masks[id*size+y]&clip;
   const offset=(top+y)*256+left;
   while(mask){
    pixels[offset+31-Math.clz32(mask&-mask)]=color;
    mask&=mask-1
   }
  }
 }
 function discard(){
  ending=false;
  for(const y of rows)pool[y+8].length=0;
  rows.length=0
 }
 // L0FC7BA right-aligns decimal tiles $90..$99 and blanks leading
 // zeroes with $FF. Leave the digits in the PPU plane. If a wide name
 // reaches them, borrow only unused padding immediately before the name.
 function numberClearance(row,start){
  if(start<3||row[start-2]!==255)return 0;
  let end=start,width=0;
  for(;end<row.length&&row[end+1]<144;end+=3){
   if(row[end]!==row[start]+(end-start)/3*8)return 0;
   if(row[end+1]>=10)width+=size
  }
  while(end<row.length&&row[end+1]===255)end+=3;
  if(end>=row.length||row[end]!==row[start]+(end-start)/3*8)return 0;
  // L0B9CD8 and L0B89F0 can replace a number with a special marker.
  // Keep the native HP slash, colon, level and experience tiles anchored.
  const right=row[end+1];
  if(!(right>=0x90&&right<=0x99||right===0x9c||right===0x9f||
       right===0xa0||right===0xa7||right===0xad||right===0xf0||right===0xc0))return 0;
  const overlap=row[start]+width-row[end];
  if(overlap<=0)return 0;
  let free=0;
  let j=start-3;
  while(j>=0&&row[j+1]===255&&row[j]===row[start]-free-8){free+=8;j-=3}
  // A preceding 12px string may already extend into its 8px padding.
  let overhang=0;
  for(;j>=0&&row[j+1]<144&&row[j]+8===row[j+3];j-=3)
   overhang+=row[j+1]<10?-8:size-8;
  free=Math.max(0,free-Math.max(0,overhang));
  return Math.min(overlap,free,Math.max(0,row[start]))
 }
 function draw(pixels){
  // Localized renderer $40D670..$40DA40: the page byte consumes a
  // nametable cell, but no screen space. Each glyph adds four pixels.
  let page=0;
  for(const y of rows){
   const row=pool[y+8];
   // The original scrolling text is centered across the entire screen,
   // passing in front of the sword. Page selectors occupy no pixels.
   if(intro&&row.some((v,i)=>i%3===1&&v<10)){
    const line=[];
    for(let j=0;j<row.length;j+=3){
     const v=row[j+1];
     if(v<10)page=v;
     else if(v<144)line.push([lookup[page][v],row[j+2]])
    }
    if(line.length){
     const step=Math.min(size,Math.floor((240-size)/Math.max(1,line.length-1)));
     const left=Math.round(128-((line.length-1)*step+size)/2);
     line.forEach(([id,color],j)=>{if(id>=0)glyph(pixels,id,left+j*step,y+dy,color)});
     continue
    }
   }
   let shift=0,last=-Infinity,centerEnd=0,pitch=size;
   for(let i=0;i<row.length;i+=3){
    const x=row[i],v=row[i+1],color=row[i+2];
    if(x!==last+8){shift=0;centerEnd=0;pitch=size}
    if(i>=centerEnd&&v<144){
     const step=v<10&&spellPitch(row,i);
     if(step){pitch=step;shift=0}
     else if(row[i-2]===255)shift=-numberClearance(row,i)
    }
    if(ending&&v<10&&i>=centerEnd){
     const match=centered(row,i,x,v);
     if(match){shift=match.offset;centerEnd=i+match.bytes.length*3}
    }
    last=x;
    if(v<10){page=v;shift-=8;continue}
    if(v>=144){pitch=size;if(i>=centerEnd)shift=0;continue}
    const id=lookup[page][v];
    if(id>=0)glyph(pixels,id,x+shift,y+dy,color);
    shift+=pitch-8
   }
  }
  discard()
 }
 return {captureText,draw,discard,fitVariable,finishBattleRow,fitColumn}
}
