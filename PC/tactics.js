// Host-side orders. All paths and action execution stay in bank 003.
function battleOrders(state){
 const key='fe2.orders.v1',names=globalThis.document?.documentElement.lang==='ja'?storyData.namesJP:chinesePack.names;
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
  const initial=resources[16+8*0x4000+0x10e2+12*(id-1)+1];
  return initial===0x0e||initial===0x08||initial===0x09?'charge':'guard'
 }
 function roles(list){
  list.replaceChildren();
  const batch=document.querySelectorAll('#roleBatch button'),selectors=new Map();
  const roleFor=(id,value)=>hero(id)&&value==='follow'?'guard':value;
  function reflect(){
   for(const button of batch){
    const value=button.dataset.order;
    const selected=value==='default'?!Object.keys(saved).length:[...selectors.keys()].every(id=>saved[id]===roleFor(id,value));
    button.setAttribute('aria-pressed',String(selected))
   }
  }
  for(const button of batch)button.onclick=()=>{
   const value=button.dataset.order;
   if(value==='default')resetRoles();
   else{
    for(const id of selectors.keys())saved[id]=roleFor(id,value);
    try{localStorage.setItem(key,JSON.stringify(saved))}catch{}
   }
   for(const [id,select] of selectors)select.value=order(id);
   reflect()
  };
  const available=new Set();
  if(state.inBattle)for(const unit of state.deployed(state.allies))available.add(canonical(unit.id))
  if(!available.size){available.add(1);available.add(2)}
  function add(parent,id){
   if(id<1||id>34)return;
   const row=document.createElement('label'),select=document.createElement('select');
   row.textContent=names[id-1]||'#'+id;
   for(const [value,title] of Object.entries(choices)){
    if(hero(id)&&value==='follow')continue;
    select.add(new Option(title,value))
   }
   selectors.set(id,select);select.value=order(id);
   select.onchange=()=>{
    saved[id]=select.value;reflect();
    try{localStorage.setItem(key,JSON.stringify(saved))}catch{}
   };
   row.append(select);parent.append(row)
  }
  for(const id of available)add(list,id);
  const rest=document.createElement('details'),summary=document.createElement('summary');
  summary.textContent='其他角色';rest.append(summary);
  for(let id=1;id<=34;id++)if(id===canonical(id)&&!available.has(id))add(rest,id);
  list.append(rest);reflect()
 }
 // Project one enemy turn without consuming RNG. L038F5B uses the same
 // class cost pointers and map row pointers. Count each enemy once per cell.
 const risks=new Uint8Array(960),cost=new Uint8Array(960),marked=new Uint8Array(960);
 const occupied=new Uint16Array(960),offsets=[-32,32,-1,1];
 // Bucketed Dijkstra. Each square can enter a given cost bucket only once.
 const frontier=Array.from({length:31},()=>new Uint16Array(960));
 const counts=new Uint16Array(31);
 function threats(unit){
  const h=state.mapHeight,w=state.mapWidth;
  risks.fill(0);occupied.fill(0);
  if(h>29||w>31||h<2||w<2)return false;
  for(const team of [state.allies,state.enemies])for(const actor of state.deployed(team))occupied[actor.cell]=actor.address;
  for(const enemy of state.deployed(state.enemies)){
   const steps=Math.min(30,enemy.movement),reach=state.range(enemy);
   if(!enemy.row||enemy.row>=h||!enemy.col||enemy.col>=w)continue;
   if(Math.abs(enemy.row-unit.row)+Math.abs(enemy.col-unit.col)>unit.movement+steps+reach)continue;
   const table=state.costTable(enemy.job),start=enemy.cell;
   cost.fill(255);cost[start]=0;marked.fill(0);
   counts.fill(0);frontier[0][0]=start;counts[0]=1;
   for(let d=0;d<=steps;d++)for(let j=0;j<counts[d];j++){
    const pos=frontier[d][j],r=pos>>5,c=pos&31;
    if(cost[pos]!==d)continue;
    if(pos===start||!occupied[pos]||occupied[pos]===unit.address){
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
     if(cost[n]<=d+1||other&&other<state.enemies[0].address&&other!==unit.address)continue;
     const raw=other?state.units.get(other).ground:state.tile(n>>5,n&31);
     const next=d+state.stepCost(table,raw);
     if(next<=steps&&next<cost[n]){
      cost[n]=next;frontier[next][counts[next]++]=n
     }
    }
   }
  }
  return risks[unit.cell]>0
 }
 let guarding=false;
 function direct(cpu,pc){
  if(pc===0x8299){
   guarding=false;
   const unit=state.activeUnit;if(!unit)return;
   const role=order(unit.id);
   if(role==='charge')return;
   if(role==='hold'||role==='follow'&&!state.leaderTarget||
      role==='guard'&&(!threats(unit)||unit.ground&&state.terrain(unit.ground)===15)){
    cpu.REG_PC=0x82c7;return
   }
   guarding=role==='guard';
   cpu.REG_PC=0x82ae // native group path, targets the current first unit
  }else if(pc===0x8a8a&&guarding){
   state.seekHealing=1 // L038BC0: look for healing terrain or a healer
  }else if(pc===0x8af2&&guarding&&!state.recoveryTarget){
   // No recovery target. Reuse the native search's predecessor map,
   // then let L038C26/L038C8C trace and validate the chosen route.
   const unit=state.activeUnit;if(!unit)return;
   const limit=unit.movement;
   let best=risks[unit.cell],distance=0,goal=0;
   for(let r=1;r<state.mapHeight;r++)for(let c=1;c<state.mapWidth;c++){
    const pos=r*32+c,d=state.pathDistance(r,c);
    if(!d||d>limit||occupied[pos]||state.terrain(state.tile(r,c))===14||state.terrain(state.tile(r,c))===31)continue;
    if(risks[pos]<best||goal&&risks[pos]===best&&d<distance){
     goal=pos;best=risks[pos];distance=d
    }
   }
   if(goal){state.goalCol=goal&31;state.goalRow=goal>>5;cpu.REG_PC=0x8b05}
  }else if(pc===0x82b8)guarding=false
 }
 function resetRoles(){
  for(const id of Object.keys(saved))delete saved[id];
  try{localStorage.removeItem(key);return true}catch{return false}
 }
 return {roles,direct,resetRoles}
}
