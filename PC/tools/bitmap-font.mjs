// Read the monochrome strike itself. No outline hinting, smoothing or DPI scaling.
import fs from 'node:fs';
import path from 'node:path';

function openStrike(file,size){
 const b=fs.readFileSync(file);
 const u=p=>b.readUInt16BE(p),d=p=>b.readUInt32BE(p),s=p=>b.readInt8(p);
 const tag=p=>b.toString('ascii',p,p+4);
 const face=tag(0)==='ttcf'?d(12):0;
 const tables={};
 for(let i=0;i<u(face+4);i++){
  const p=face+12+i*16;
  tables[tag(p)]=d(p+8)
 }
 const {cmap,EBLC,EBDT}=tables;
 if(!cmap||!EBLC||!EBDT)return null;
 let map=0,strike=0;
 for(let i=0;i<u(cmap+2);i++){
  const p=cmap+4+i*8,t=cmap+d(p+4);
  if(u(t)===4&&(u(p)===0||u(p)===3)){
   map=t;
   if(u(p)===3&&u(p+2)===1)break
  }
 }
 for(let i=0;i<d(EBLC+4);i++){
  const p=EBLC+8+i*48;
  if(b[p+44]===size&&b[p+45]===size&&b[p+46]===1){strike=p;break}
 }
 if(!map||!strike)return null;
 function glyphId(code){
  const n=u(map+6)/2;
  for(let i=0;i<n;i++){
   const end=map+14+i*2,start=end+2*n+2;
   if(code>u(end))continue;
   if(code<u(start))return 0;
   const range=start+4*n;
   const id=u(range)?u(range+u(range)+2*(code-u(start))):code;
   return id?(id+u(start+2*n))&65535:0
  }
  return 0
 }
 const base=EBLC+d(strike),baseline=s(strike+16);
 return (char,out,index)=>{
  const id=glyphId(char.charCodeAt(0));
  if(!id)return false;
  for(let i=0;i<d(strike+8);i++){
   const p=base+8*i,first=u(p);
   if(id<first||id>u(p+2))continue;
   const sub=base+d(p+4),type=u(sub),fmt=u(sub+2);
   let slot=id-first,offset,metrics;
   if(type===1||type===3){
    const read=type===1?d:u,width=type===1?4:2;
    offset=read(sub+8+width*slot);
    if(offset===read(sub+8+width*(slot+1)))return false
   }else if(type===2||type===5){
    if(type===5){
     slot=0;
     while(slot<d(sub+20)&&u(sub+24+slot*2)!==id)slot++;
     if(slot===d(sub+20))return false
    }
    offset=slot*d(sub+8);metrics=sub+12
   }else return false;
   let data=EBDT+d(sub+4)+offset;
   if(fmt===1||fmt===2||fmt===6||fmt===7){
    metrics=data;data+=fmt<=2?5:8
   }else if(fmt!==5||!metrics)return false;
   const h=b[metrics],w=b[metrics+1],left=s(metrics+2),top=baseline-s(metrics+3);
   const stride=fmt===1||fmt===6?Math.ceil(w/8)*8:w;
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const bit=y*stride+x,dx=left+x,dy=top+y;
    if(dx<0||dx>=size||dy<0||dy>=size||!(b[data+(bit>>3)]&(128>>(bit&7))))continue;
    out[(index*size+dy)*2+(dx>>3)]|=1<<(dx&7)
   }
   return true
  }
  return false
 }
}

export function bitmapFont(chars,size,fallback){
 const dir=fs.existsSync('simsun.ttc')?'.':'中文汉化版';
 const fonts=dir==='.'?['simsun.ttc']:fs.readdirSync(dir).filter(f=>/\.(ttf|ttc)$/i.test(f));
 if(fonts.length>1)throw Error('请在中文汉化版目录中只保留一份指定的宋体 TTF 或 TTC');
 const file=fonts.length?path.join(dir,fonts[0]):path.join(process.env.WINDIR||'C:/Windows','Fonts','simsun.ttc');
 const read=fs.existsSync(file)&&openStrike(file,size);
 if(fonts.length&&!read)throw Error(fonts[0]+' 未找到可读取的 12px 单色点阵');
 const out=Buffer.alloc(chars.length*size*2),missing=[];
 for(let i=0;i<chars.length;i++)if(chars[i]!==' '&&(!read||!read(chars[i],out,i)))missing.push(i);
 if(missing.length){
  const extra=fallback(missing.map(i=>chars[i]).join(''));
  const bytes=size*2;
  if(extra.length!==missing.length*bytes)throw Error('Incomplete glyph fallback');
  missing.forEach((i,j)=>extra.copy(out,i*bytes,j*bytes,(j+1)*bytes))
 }
 const source=read?(fonts.length?'project/'+file:'system/'+path.basename(file)):'GDI';
 console.log('Font:',source,'12px, fallback glyphs:',missing.length);
 return {bitmap:out.toString('base64'),source}
}
