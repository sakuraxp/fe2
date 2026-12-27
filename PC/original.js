// Host for the all-bank build. The translated game reads the controller port
// directly, including direction repeat, button edges and the original menus.
const canvas=document.querySelector('#screen'),ctx=canvas.getContext('2d',{alpha:false});
const touchLayout=matchMedia('(pointer:coarse),(max-width:760px)');
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const g=null,loading=true,viewW=256,viewH=240;
// Play the supplied cartridge's sound driver on its own NTSC clock.
// The game keeps its own APU and sound state for all timing decisions.
function normalSpeedAudio(game){
 const player=new NES({sampleRate:48000,onAudioSample:game.opts.onAudioSample});
 player.loadROM(cartridge);
 const cpu=player.cpu,ram=cpu.mem;
 player.ppu.skipDisplay=true;
 cpu.resetPending=false;
 cpu.ppuCycles=cpu.cycles=game.cpu.cycles;
 ram.set(game.cpu.mem.subarray(0,0x800));
 const state=game.papu.toJSON();
 player.papu.fromJSON(typeof structuredClone==='function'?structuredClone(state):JSON.parse(JSON.stringify(state)));
 player.mmap.write(0xa000,14);
 // RAM trampoline: JSR $8000, then idle until the next audio frame.
 ram.set([0x20,0,0x80,0x4c,3,3],0x300);
 cpu.REG_PC=0x303;
 game.opts.onAudioSample=null;
 // Leave CPU-visible timers and IRQs on, mix only the sound player's PCM.
 game.papu.emulateSound=false;
 const mapper=game.mmap,write=mapper.write;
 // L0FC1FB switches to sound bank 14 just before L0E8000 consumes
 // the command slots. Merge requests between ticks, never queue sped-up PCM.
 const pending=new Uint8Array(12);
 mapper.write=function(addr,value){
  if(addr===0xa000&&value===14){
   const m=game.cpu.mem;
   if(m[0x6d0]&1)pending.fill(0);
   else if(m[0x6d3]&1)pending.fill(0,0,7);
   for(let i=0;i<12;i++)if(m[0x6d0+i])pending[i]=m[0x6d0+i]
  }
  return write.call(this,addr,value)
 };
 let ticks=0;
 return elapsed=>{
  ticks+=elapsed*.060098812;
  while(ticks>=1){
   if(cpu.REG_PC===0x303){
    ram.set(pending,0x6d0);pending.fill(0);
    cpu.REG_PC=0x300
   }
   player.frame();ticks--
  }
 }
}
function bootOriginal(){
 const params=new URLSearchParams(location.search);
 const jumpKey='fe2.jump:'+location.pathname;
 let chapter=0,slot=0;
 try{
  const request=sessionStorage.getItem(jumpKey);
  sessionStorage.removeItem(jumpKey);
  if(/^[2-5][01]$/.test(request)){chapter=Number(request[0]);slot=Number(request[1])}
 }catch{}
 const chinese=!!chinesePack.glyphs&&!params.has('original');
 const layer=chinese?attachChinese(chinesePack,cartridge):null;
 document.title='圣火徽章外传 · '+(chinese?'中文全篇':'日版全篇');
 // Compose at native resolution. CSS handles nearest-neighbour display scaling.
 canvas.width=256;canvas.height=240;ctx.imageSmoothingEnabled=false;
 const settings=document.querySelector('#settings');
 const settingsBody=settings.querySelector('#settingsBody');
 const prefKey='fe2.settings.v1',notice=settings.querySelector('#saveNotice');
 let prefs={};
 try{prefs=JSON.parse(localStorage.getItem(prefKey))||{}}catch{}
 const tabs=settings.querySelectorAll('.settingsTabs button');
 const dropRows=settings.querySelector('#dropRows');
 for(const {enemy,reward,percent} of [...storyData.drops].sort((a,b)=>b.percent-a.percent)){
  const tr=dropRows.insertRow();
  for(const value of [enemy,reward,percent+'%'])tr.insertCell().textContent=value
 }
 settings.querySelector('#dropCaps').textContent='第一至第四章的累计上限依次为 '+storyData.caps.join('、')+' 件。第五章不再随机掉落，即使前四章还有剩余额度。';
 function showDrops(){
  const m=nes.cpu.mem,chapter=m[0x744c],used=m[0x6e8d],cap=storyData.caps[chapter-1];
  settings.querySelector('#dropCount').textContent=chapter===5&&m[0x6cf6]?'第五章无随机掉落':cap&&used<=cap&&m[0x6cf6]?
   '累计已掉落 '+used+' / '+cap+' 件 · 当前还可掉落 '+(cap-used)+' 件':'进入游戏后可查看剩余额度'
 }
 for(const tab of tabs)tab.onclick=()=>{
  for(const item of tabs){
   item.setAttribute('aria-pressed',String(item===tab));
   document.getElementById(item.getAttribute('aria-controls')).hidden=item!==tab
  }
  settingsBody.scrollTop=0
  if(tab.getAttribute('aria-controls')==='dropPane')showDrops()
 };
 const frame=ctx.createImageData(256,240),rgba=new Uint32Array(frame.data.buffer);
 const save='fe2.full.sram.v2',keys={z:0,' ':0,x:1,escape:1,tab:2,enter:3,arrowup:4,arrowdown:5,arrowleft:6,arrowright:7};
 const audioType=window.AudioContext||window.webkitAudioContext;
 let audio,muted=prefs.sound===false,next=0,count=0,dirty=false,speed=1,present=true;
 const block=new Float32Array(1024);
 function unlock(){
  if(!audioType||muted)return;
  try{
   audio??=new audioType({latencyHint:'interactive'});
   if(audio.state!=='running')audio.resume().catch(()=>{})
  }catch{}
 }
 unlock();
 const nes=new NES({
  captureText:layer?.captureText,
  sampleRate:48000,
  onAudioSample(l,r){
   if(muted||audio?.state!=='running')return;
   block[count++]=(l+r)*.42;
   if(count<block.length)return;
   count=0;
   if(next>audio.currentTime+.14)return;
   const b=audio.createBuffer(1,block.length,48000),s=audio.createBufferSource();
   b.copyToChannel(block,0);s.buffer=b;s.connect(audio.destination);
   if(next<audio.currentTime)next=audio.currentTime+.034;
   s.start(next);next+=b.duration
  },
  onFrame(pixels){
   if(!present){layer?.discard();return}
   for(let i=0;i<rgba.length;i++)rgba[i]=pixels[i]|0xff000000;
   layer?.draw(rgba);
   ctx.putImageData(frame,0,0);
   debug.draw(ctx)
  },
  onBatteryRamWrite(){dirty=true}
 });
 nes.loadROM(cartridge);
 // Keep the original PPU palette indices, including the terrain-based cursor
 // selection in L07928A. Use the supplied Windows player's RGB conversion.
 const pal=nes.ppu.palTable;
 if(chinesePack.palette)pal.curTable.set(chinesePack.palette);
 pal.makeTables();pal.currentEmph=-1;pal.setEmphasis(0);nes.ppu.updatePalettes();
 try{
  const data=localStorage.getItem(save);
  if(data){const ram=Uint8Array.from(atob(data),c=>c.charCodeAt(0));if(ram.length===8192)nes.cpu.mem.set(ram,0x6000)}
 }catch{}
 function persist(){
  if(!dirty)return;
  try{localStorage.setItem(save,btoa(String.fromCharCode(...nes.cpu.mem.slice(0x6000,0x8000))));dirty=false}catch{}
 }
 setInterval(persist,1000);window.addEventListener('pagehide',persist);
 const nav=document.querySelector('nav');
 deck.classList.add('fullgame');
 fitWindow();
 nav.querySelector('[data-key="l"]').remove();
 const autoButtons=[nav.querySelector('[data-key="resume"]'),document.querySelector('.bar [data-key="shift"]')];
 for(const el of autoButtons)el.dataset.key='auto';
 nav.querySelector('[data-key="shift"]').dataset.key='tab';
 for(const el of document.querySelectorAll('[data-key="tab"]'))el.innerHTML=el.closest('nav')?'<b>Tab</b>SELECT':'SELECT';
 for(const el of document.querySelectorAll('[data-key="enter"]'))el.innerHTML=el.closest('nav')?'<b>Enter</b>START':'START';
 const settingButtons=[...document.querySelectorAll('[data-key="m"]')];
 for(const el of settingButtons){el.dataset.key='settings';el.textContent='设置'}
 nav.insertBefore(nav.querySelector('[data-key="tab"]'),nav.querySelector('[data-key="enter"]'));
 const soundBox=settings.querySelector('#soundSetting');
 settings.querySelector('#closeSettings').onclick=()=>settings.close();
 let autoEnabled=prefs.auto===true;
 const allBox=settings.querySelector('#allSetting'),expBox=settings.querySelector('#expSetting'),hpBox=settings.querySelector('#hpSetting');
 const speedBox=settings.querySelector('#speedSetting');
 const growthBox=settings.querySelector('#growthSetting'),lockBox=settings.querySelector('#lockSetting');
 const modBox=settings.querySelector('#tacticsSetting');
 const retreatBox=settings.querySelector('#retreatSetting');
 const ringBox=settings.querySelector('#ringSetting');
 const battleBoxes=[hpBox,lockBox,expBox,growthBox,ringBox,modBox,retreatBox];
 const gameBoxes=['gameSound','gameAnimation','gameWait'].map(id=>settings.querySelector('#'+id));
 const options=[0,0,2].map((fallback,i)=>{
  const v=prefs.options?.[i];
  return Number.isInteger(v)&&v>=0&&v<=(i===2?4:1)?v:fallback
 });
 const waitValue=settings.querySelector('#waitValue');
 function renderOptions(){
  gameBoxes[0].checked=!options[0];gameBoxes[1].checked=!options[1];
  gameBoxes[2].value=String(options[2]+1);
  waitValue.value=['1 · 快','2','3 · 默认','4','5 · 慢'][options[2]];
  gameBoxes[2].setAttribute('aria-valuetext',waitValue.value)
 }
 const nativeOptions={
  restore(){
   const m=nes.cpu.mem;
   if(options[0]&&!m[0x7442])m[0x6d0]=1;
   m.set(options,0x7442)
  },
  commit(i,value){
   options[i]=value;renderOptions();saveSettings()
  }
 };
 function setOption(i,value){
  const m=nes.cpu.mem;
  const changed=options[i]!==value;
  nativeOptions.commit(i,value);
  m[0x7442+i]=value;
  if(i===1)m[0x4d5]=value; // L01AAA4 restores this after battle animation
  if(i!==0||!changed)return;
  m[0x6d0]=value;
  if(value)return;
  // L078A43 / L06BA18: resume the current map theme on unmute.
  let song=0;
  if(m[0x2a]===13)song=memSong(7,0x8a58,m[0x744c]-1);
  if(m[0x2a]===12){
   const final=m[0x7434]===62;
   song=memSong(6,final?0xba65:m[0x747c]?0xba63:m[0x7445]?0xba61:0xba5f,final?m[0x747c]:m[0x6d11])
  }
  if(song)m[0x6d0+(song>>4)]=1<<(song&15)
 }
 function memSong(bank,address,index){
  return index>=0&&index<(bank===7?5:2)?cartridge[16+bank*16384+address-0x8000+index]:0
 }
 renderOptions();
 gameBoxes.forEach((box,i)=>box.oninput=()=>setOption(i,i===2?box.valueAsNumber-1:Number(!box.checked)));
 for(const box of battleBoxes)box.checked=prefs[box.id]===true;
 soundBox.checked=!muted;
 const speedValue=settings.querySelector('#speedValue');
 speed=[1,2,3,4].includes(prefs.speed)?prefs.speed:1;
 speedBox.value=String(speed);
 function saveSettings(){
  const data={sound:!muted,auto:autoEnabled,speed,options};
  for(const box of battleBoxes)data[box.id]=box.checked;
  try{localStorage.setItem(prefKey,JSON.stringify(data))}
  catch{notice.textContent='浏览器无法保存设置，刷新后可能丢失。'}
 }
 function updateBadge(){
  const auto=autoEnabled,fixed=expBox.checked,hp=hpBox.checked;
  for(const el of settingButtons){
   el.dataset.active=auto||speed!==1||battleBoxes.some(box=>box.checked)?'yes':'no';
   el.textContent=speed!==1?'设置·'+speed+'×':auto?'设置·自动':lockBox.checked?'设置·锁血':growthBox.checked?'设置·成长':fixed?'设置·100':hp?'设置·血条':modBox.checked?'设置·MOD':'设置'
   if(el.closest('.bar')){
    el.setAttribute('aria-label',el.textContent);
    el.textContent='设置'
   }
  }
 }
 let audioClock=null;
 speedBox.oninput=()=>{
  speedValue.value=speedBox.valueAsNumber+'×';
  speedBox.setAttribute('aria-valuetext',speedValue.value);
 };
 speedBox.oninput();
 speedBox.onchange=()=>{
  speedBox.oninput();
  speed=speedBox.valueAsNumber;
  time=0;last=performance.now();updateBadge();saveSettings()
 };
 const debug=debugPad(nes,(auto,fixed,hp)=>{
  autoEnabled=auto;expBox.checked=fixed;hpBox.checked=hp;
  allBox.checked=battleBoxes.every(box=>box.checked);
  allBox.indeterminate=!allBox.checked&&battleBoxes.some(box=>box.checked);
  for(const el of autoButtons){
   el.setAttribute('aria-pressed',String(auto));
   el.textContent=auto?'停止自动':'自动战斗'
  }
  updateBadge();saveSettings()
 },chapter,slot,nativeOptions,layer);
 applyBattle();
 function applyBattle(){debug.set(autoEnabled,expBox.checked,hpBox.checked,growthBox.checked,lockBox.checked,modBox.checked,retreatBox.checked,ringBox.checked)}
 for(const box of battleBoxes)box.onchange=applyBattle;
 allBox.onchange=()=>{
  for(const box of battleBoxes)box.checked=allBox.checked;
  applyBattle()
 };
 const tactics=document.querySelector('#tactics');
 settings.querySelector('#editRoles').onclick=()=>{
  debug.roles(tactics.querySelector('#roleList'));
  tactics.showModal();tactics.scrollTop=0
 };
 tactics.querySelector('#rolesDone').onclick=()=>tactics.close();
 soundBox.onchange=()=>press('mute','m');
 const current=chinese?'zh':'original',languages=settings.querySelectorAll('input[name="locale"]');
 const chapterBox=settings.querySelector('#chapterSetting'),slotBox=settings.querySelector('#slotSetting');
 chapterBox.value='2';
 // L0BAD7F and L0BAD56 identify the two original save slots.
 function showSlots(){
  let free=-1;
  for(let i=0;i<2;i++){
   const used=[0x72,0x76,0x6a,0x77].every((v,j)=>nes.cpu.mem[0x67a6+4*i+j]===v);
   slotBox.options[i].textContent='记录 '+(i+1)+(used?' · 已使用':' · 空');
   if(!used&&free<0)free=i
  }
  slotBox.selectedIndex=free
 }
 settings.querySelector('[aria-controls="chapterPane"]').addEventListener('click',showSlots);
 settings.querySelector('#resetSettings').onclick=()=>{
  if(!confirm('恢复原版三项设置、声音和 1× 速度，关闭全部外挂并重置角色战术？当前语言、游戏进度和存档都会保留。'))return;
  [0,0,2].forEach((v,i)=>setOption(i,v));
  muted=false;soundBox.checked=true;unlock();
  speedBox.value='1';speedBox.onchange();
  autoEnabled=false;
  for(const box of battleBoxes)box.checked=false;
  chapterBox.value='2';
  notice.textContent=debug.resetRoles()?'已恢复默认设置。':'已重置，浏览器无法清除已保存的战术。';
  applyBattle()
 };
 settings.querySelector('#jumpChapter').onclick=()=>{
  if(slotBox.selectedIndex<0){alert('请选择要使用的记录位置。');return}
  if(!confirm('从'+chapterBox.selectedOptions[0].text+'开始新游戏？未记录的进度会丢失。之后存档将写入「'+slotBox.selectedOptions[0].textContent+'」，覆盖该位置的旧记录。'))return;
  persist();
  try{sessionStorage.setItem(jumpKey,chapterBox.value+slotBox.value)}
  catch{alert('浏览器无法暂存跳转请求，本次未重启。');return}
  location.reload()
 };
 settings.querySelector('#currentLanguage').textContent='当前语言 · '+(chinese?'简体中文':'日本語');
 if(!chinesePack.glyphs)for(const el of languages)el.disabled=el.value==='zh';
 function syncLocale(){for(const el of languages)el.checked=el.value===current}
 syncLocale();
 for(const el of languages)el.onchange=()=>{
  if(!el.checked||el.value===current)return;
  const next=el.value;syncLocale();
  if(!window.confirm('切换到'+(next==='zh'?'简体中文':'日本語')+'会重启游戏，未记录的进度会丢失。确定切换吗？'))return;
  persist();location.search='?'+next
 };
 const active=new Map();
 // L0FC32C reloads $20 with four polls initially, then one per repeat.
 // Extend only the manual direction repeat delay, never the game clock.
 let repeatFraction=0;
 function paceCursor(){
  const m=nes.cpu.mem;
  if(!active.size||speed===1||m[0x5b2]!==4||!(m[0x1e]&m[0x1c]&15))return;
  if(m[0x20]!==1&&m[0x20]!==4)return;
  if(m[0x20]===4)repeatFraction=0;
  const polls=m[0x20]*speed+repeatFraction;
  m[0x20]=Math.floor(polls);repeatFraction=polls-m[0x20]
 }
 function up(id){
  const k=active.get(id);
  if(k==null)return;
  active.delete(id);
  if(!Array.from(active.values()).includes(k))nes.buttonUp(1,k)
 }
 function press(id,key){
  unlock();
  if(key==='settings'){for(const k of active.keys())up(k);showDrops();settings.showModal();settingsBody.scrollTop=0;return}
  if(key==='f')return toggleFull();
  if(key==='m'){
   muted=!muted;if(!muted)unlock();
   soundBox.checked=!muted;saveSettings();
   return
  }
  if(keys[key]==null)return;
  debug.manual();active.set(id,keys[key]);nes.buttonDown(1,keys[key])
 }
 window.addEventListener('keydown',e=>{
  if(settings.open)return;
  const k=e.key.toLowerCase();
  if(keys[k]==null&&k!=='m'&&k!=='f')return;
  e.preventDefault();if(!e.repeat)press(e.code,k)
 });
 window.addEventListener('keyup',e=>up(e.code));
 window.addEventListener('blur',()=>{for(const id of active.keys())up(id)});
 window.addEventListener('pointerdown',unlock,{capture:true});
 for(const el of document.querySelectorAll('button[data-key]')){
  if(el.dataset.key==='auto'){
   el.onclick=()=>{
    unlock();for(const id of active.keys())up(id);
    autoEnabled=!autoEnabled;applyBattle()
   };
   continue
  }
  if(el.dataset.key==='settings'){el.onclick=()=>press('settings','settings');continue}
  el.onpointerdown=e=>{
   if(e.button!==0)return;
   e.preventDefault();el.setPointerCapture(e.pointerId);el.classList.add('held');
   press(e.pointerId,el.dataset.key)
  };
  el.onlostpointercapture=el.onpointercancel=el.onpointerup=e=>{up(e.pointerId);el.classList.remove('held')};
  el.oncontextmenu=e=>e.preventDefault()
 }
 let last=performance.now(),time=0;
 // Reserve time for the visible frame and normal-speed audio. Spending a
 // full refresh on catch-up alone would make the next batch even larger.
 let hiddenCost=0,visibleCost=0,audioCost=0;
 const smoothCost=(old,ms)=>old?old+(ms-old)*(ms>old ? .3 : .08):ms;
 document.addEventListener('visibilitychange',()=>{
  last=performance.now();
  if(document.hidden){persist();audio?.suspend().catch(()=>{})}
  else unlock()
 });
 function run(now){
  if(!document.hidden&&!settings.open){
   const elapsed=clamp(now-last,0,100);
   time+=elapsed*.060098812*speed;
   const adaptive=speed>=3;
   if(speed>1){
    const maxBatch=adaptive?Math.ceil(speed):5;
    if(time>=maxBatch+1)time=maxBatch+time%1
   }
   const started=adaptive?performance.now():0;
   let tick=started;
   while(time>=1){
    // Limit wall-clock catch-up, never skip CPU instructions or RNG calls.
    if(adaptive&&time>=2&&hiddenCost&&
       tick-started+hiddenCost+visibleCost+audioCost>14.5){
     // Re-evaluate a formerly expensive hidden frame after load drops.
     if(tick===started)hiddenCost*=.95;
     time=1+time%1
    }
    present=time<2;
    nes.ppu.skipDisplay=!present;
    nes.opts.captureText=present?layer?.captureText:null;
    nes.frame();paceCursor();debug.afterFrame();time--
    // A restored speed can be active before RESET clears the sound RAM.
    if(speed>1&&!audioClock&&!nes.cpu.resetPending&&(nes.cpu.mem[0xd3]&128)&&nes.fpsFrameCount>=8)
     audioClock=normalSpeedAudio(nes);
    if(adaptive){
     const end=performance.now(),ms=Math.min(20,end-tick);
     if(present)visibleCost=smoothCost(visibleCost,ms);
     else hiddenCost=smoothCost(hiddenCost,ms);
     tick=end
    }
   }
   audioClock?.(elapsed);
   if(adaptive&&elapsed>=12)audioCost=smoothCost(audioCost,Math.min(6,performance.now()-tick))
  }
  last=now;requestAnimationFrame(run)
 }
 requestAnimationFrame(run)
}
