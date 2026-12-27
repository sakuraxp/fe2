// Host-side orders. All paths and action execution stay in bank 003.
function battleOrders(m){
 const key='fe2.orders.v1',names=chinesePack.names;
 const canonical=id=>id===11?10:id===24?12:id===39?34:id;
 const choices={guard:'安全待命 · 危险后撤',follow:'向主角集合',charge:'突击冲锋',hold:'原地待命'};
 const saved=Object.create(null);
 try{Object.assign(saved,JSON.parse(localStorage.getItem(key)))}catch{}
 const hero=id=>id===1||id===2;
 function order(id){
  id=canonical(id);
  const role=saved[id];
  if(Object.hasOwn(choices,role)&&!(hero(id)&&role==='follow'))return role;
  // Bank 008 CHARACTERS_STATS ($90E2), byte 1 of each 12-byte record.
  // Read the starting class, independent of promotions or battle slots.
  if(id<1||id>34)return 'guard';
  const initial=cartridge[16+8*0x4000+0x10e2+12*(id-1)+1];
  return initial===0x0e||initial===0x08||initial===0x09?'charge':'guard'
 }
 function roles(list){
  list.replaceChildren();
  const available=new Set();
  if(m[0x2a]===12){
   for(let p=0x67ae;p<0x6952&&m[p];p+=21)
    if(m[p+18]<240&&m[p+14])available.add(canonical(m[p]))
  }
  if(!available.size){available.add(1);available.add(2)}
  function add(parent,id){
   if(id<1||id>34)return;
   const row=document.createElement('label'),select=document.createElement('select');
   row.textContent=names[id-1]||'#'+id;
   for(const [value,title] of Object.entries(choices)){
    if(hero(id)&&value==='follow')continue;
    select.add(new Option(title,value))
   }
   select.value=order(id);
   select.onchange=()=>{
    saved[id]=select.value;
    try{localStorage.setItem(key,JSON.stringify(saved))}catch{}
   };
   row.append(select);parent.append(row)
  }
  for(const id of available)add(list,id);
  const rest=document.createElement('details'),summary=document.createElement('summary');
  summary.textContent='其他角色';rest.append(summary);
  for(let id=1;id<=34;id++)if(id===canonical(id)&&!available.has(id))add(rest,id);
  list.append(rest)
 }
 const word=p=>m[p]|m[p+1]<<8;
 const tile=(r,c)=>m[word(0xee5e+2*r)+c];
 const terrain=(r,c)=>m[0xe8de+tile(r,c)];
 // L038756/76C/770 and L0386DB: use enemy class and weapon range.
 function range(p){
  const k=m[p+1]-1,item=m[p+11];
  if(k<0||k>=22)return 1;
  const type=m[0x8770+k];
  if((item===4||item===7)&&type===0)return 2;
  if(item===57&&type===3||item>=20&&item<=22&&type===2)return 5;
  const flag=m[0x8756+k];
  return flag===8?5:flag===4?3:flag===2?2:1
 }
 // Project one enemy turn without consuming RNG. L038F5B uses the same
 // class cost pointers and map row pointers. Count each enemy once per cell.
 const risks=new Uint8Array(960),cost=new Uint8Array(960),marked=new Uint8Array(960);
 const occupied=new Uint16Array(960),offsets=[-32,32,-1,1];
 // Bucketed Dijkstra. Each square can enter a given cost bucket only once.
 const frontier=Array.from({length:31},()=>new Uint16Array(960));
 const counts=new Uint16Array(31);
 function threats(unit){
  const h=m[0x7440],w=m[0x7441];
  risks.fill(0);occupied.fill(0);
  if(h>29||w>31||h<2||w<2)return false;
  for(const base of [0x67ae,0x6953])for(let i=0;i<20;i++){
   const p=base+21*i;
   if(!m[p])break;
   if(m[p+18]<240&&m[p+14])occupied[m[p+16]*32+m[p+17]]=p
  }
  const move=m[unit+13]+(m[unit+11]===56?5:0);
  for(let i=0;i<20;i++){
   const p=0x6953+21*i;
   if(!m[p])break;
   if(!m[p+14]||m[p+18]>=240)continue;
   const steps=Math.min(30,m[p+13]+(m[p+11]===56?5:0)),reach=range(p);
   if(!m[p+16]||m[p+16]>=h||!m[p+17]||m[p+17]>=w)continue;
   // This enemy cannot reach even the nearest possible retreat square.
   if(Math.abs(m[p+16]-m[unit+16])+Math.abs(m[p+17]-m[unit+17])>move+steps+reach)continue;
   const table=word(0xeade+2*(m[p+1]-1)),start=m[p+16]*32+m[p+17];
   cost.fill(255);cost[start]=0;marked.fill(0);
   counts.fill(0);frontier[0][0]=start;counts[0]=1;
   for(let d=0;d<=steps;d++)for(let j=0;j<counts[d];j++){
    const pos=frontier[d][j],r=pos>>5,c=pos&31;
    if(cost[pos]!==d)continue;
    if(pos===start||!occupied[pos]||occupied[pos]===unit){
     for(let y=Math.max(1,r-reach);y<=Math.min(h-1,r+reach);y++){
      const span=reach-Math.abs(y-r);
      for(let x=Math.max(1,c-span);x<=Math.min(w-1,c+span);x++){
       const cell=y*32+x;
       if(!marked[cell]){marked[cell]=1;risks[cell]++}
      }
     }
    }
    if(d===steps)continue;
    for(let k=0;k<4;k++){
     const n=pos+offsets[k],other=occupied[n];
     if(!(n&31)||(n&31)>=w||n<32||(n>>5)>=h)continue;
     if(cost[n]<=d+1||other&&other<0x6953&&other!==unit)continue;
     const raw=other?m[other+15]:tile(n>>5,n&31);
     const next=d+Math.max(1,m[table+m[0xe9de+raw]]);
     if(next<=steps&&next<cost[n]){
      cost[n]=next;frontier[next][counts[next]++]=n
     }
    }
   }
  }
  return risks[m[unit+16]*32+m[unit+17]]>0
 }
 let guarding=false;
 function direct(cpu,pc){
  if(pc===0x8299){
   guarding=false;
   const p=word(0xa3),role=order(m[p]);
   if(role==='charge')return;
   if(role==='hold'||role==='follow'&&!m[0xb3]||
      role==='guard'&&(!threats(p)||m[p+15]&&m[0xe8de+m[p+15]]===15)){
    cpu.REG_PC=0x82c7;return
   }
   guarding=role==='guard';
   cpu.REG_PC=0x82ae // native group path, targets the current first unit
  }else if(pc===0x8a8a&&guarding){
   m[0xb2]=1 // L038BC0: look for healing terrain or a healer
  }else if(pc===0x8af2&&guarding&&!m[0x53a]){
   // No recovery target. Reuse the native search's predecessor map,
   // then let L038C26/L038C8C trace and validate the chosen route.
   const p=word(0xa3),limit=m[p+13]+(m[p+11]===56?5:0);
   let best=risks[m[p+16]*32+m[p+17]],distance=0,goal=0;
   for(let r=1;r<m[0x7440];r++)for(let c=1;c<m[0x7441];c++){
    const pos=r*32+c,d=m[word(0xee22+2*r)+c]&63;
    if(!d||d>limit||occupied[pos]||terrain(r,c)===14||terrain(r,c)===31)continue;
    if(risks[pos]<best||goal&&risks[pos]===best&&d<distance){
     goal=pos;best=risks[pos];distance=d
    }
   }
   if(goal){m[0xc6]=goal&31;m[0xc7]=goal>>5;cpu.REG_PC=0x8b05}
  }else if(pc===0x82b8)guarding=false
 }
 function resetRoles(){
  for(const id of Object.keys(saved))delete saved[id];
  try{localStorage.removeItem(key);return true}catch{return false}
 }
 return {roles,direct,resetRoles}
}
