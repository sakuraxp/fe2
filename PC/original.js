// Host for the all-bank build. The translated game reads the controller port
// directly, including direction repeat, button edges and the original menus.
const canvas=document.querySelector('#screen'),ctx=canvas.getContext('2d',{alpha:false});
const touchLayout=matchMedia('(pointer:coarse),(max-width:760px)');
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const g=null,loading=true,viewW=256,viewH=240;
// Drive the translated sound routines independently at normal speed.
function normalSpeedAudio(game,suppress){
 const player=new GameRuntime({sampleRate:48000,onAudioSample:game.opts.onAudioSample});
 const ram=player.mem;
 ram.set(game.cpu.mem.subarray(0,0x800));
 player.sound.copy(game.sound);
 player.mmap.write(0xa000,14);
 game.opts.onAudioSample=null;
 const mapper=game.mmap,write=mapper.write;
 // L0FC1FB switches to sound bank 14 just before L0E8000 consumes
 // the command slots. Merge requests between ticks, never queue sped-up PCM.
 const pending=new Uint8Array(12);
 mapper.write=function(addr,value){
  if(addr===0xa000&&value===14&&!suppress()){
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
   ram.set(pending,0x6d0);pending.fill(0);
   player.playTick();ticks--
  }
 }
}
function bootOriginal(){
 const params=new URLSearchParams(location.search);
 const jumpKey='fe2.jump:'+location.pathname;
 let chapter=0,slot=0,easy=false;
 try{
  const request=sessionStorage.getItem(jumpKey);
  sessionStorage.removeItem(jumpKey);
  if(/^[1-5][01][01]$/.test(request)){chapter=Number(request[0]);slot=Number(request[1]);easy=request[2]==="1"}
 }catch{}
 const chinese=!!chinesePack.glyphs&&!params.has('original');
 document.documentElement.lang=chinese?'zh-CN':'ja';
 if(chinese)useChineseLayout();
 const layer=chinese?attachChinese(chinesePack,resources):null;
 document.title=chinese?'圣火徽章外传 · 中文全篇':'ファイアーエムブレム外伝';
 // Compose at native resolution. CSS handles nearest-neighbour display scaling.
 canvas.width=256;canvas.height=240;ctx.imageSmoothingEnabled=false;
 const settings=document.querySelector('#settings');
 menuLanguage(chinese);
 const settingsBody=settings.querySelector('#settingsBody');
 const prefKey='fe2.settings.v1',notice=settings.querySelector('#saveNotice');
 let prefs={};
 try{prefs=JSON.parse(localStorage.getItem(prefKey))||{}}catch{}
 const tabs=settings.querySelectorAll('.settingsTabs button');
 const dropRows=settings.querySelector('#dropRows');
 for(const {enemy,reward,enemyJP,rewardJP,percent} of [...storyData.drops].sort((a,b)=>b.percent-a.percent)){
  const tr=dropRows.insertRow();
  for(const value of [chinese?enemy:enemyJP,chinese?reward:rewardJP,percent+'%'])tr.insertCell().textContent=value
 }
 settings.querySelector('#dropCaps').textContent='第一至第四章的累计上限依次为 '+storyData.caps.join('、')+' 件。第五章不再随机掉落，即使前四章还有剩余额度。';
 function showDrops(){
  const {chapter,dropCount:used,hasParty}=nes.state,cap=storyData.caps[chapter-1];
  settings.querySelector('#dropCount').textContent=chapter===5&&hasParty?'第五章无随机掉落':cap&&used<=cap&&hasParty?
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
 let fastDuel=false,hiddenDuelFrames=0,keepMap=0;
 // Animate the last complete map without reading the hidden duel's PPU.
 const mapCopy=document.createElement('canvas');
 mapCopy.width=256;mapCopy.height=240;
 const copyCtx=mapCopy.getContext('2d');
 let clash=null,mapX=0,mapY=0;
 function showClash(now){
  if(!clash){
   const m=nes.cpu.mem;
   // L069C49 uses the actor's destination. $7494/$7495 still hold the origin.
   const point=(col,row)=>[16*col-mapX+8,16*row-mapY+8];
   clash={start:now,from:point(m[0x500],m[0x501]),to:point(m[0x74b0],m[0x74af])};
   copyCtx.drawImage(ctx.canvas,0,0)
  }
  const {start,from,to}=clash,phase=((now-start)%400)/400;
  ctx.drawImage(mapCopy,0,0);
  ctx.save();
  // Small moving corner brackets leave the units and HP bars readable.
  function mark([x,y],r,color){
   for(const dx of [-1,1])for(const dy of [-1,1]){
    const a=x+dx*r,b=y+dy*r;
    ctx.fillStyle='#201830';
    ctx.fillRect(a-(dx>0?4:1),b-1,6,3);
    ctx.fillRect(a-1,b-(dy>0?4:1),3,6);
    ctx.fillStyle=color;
    ctx.fillRect(a,b,-dx*4,1);ctx.fillRect(a,b,1,-dy*4)
   }
  }
  mark(from,10+Math.round(2*Math.sin(phase*6.283)),'#80e8ff');
  mark(to,12-Math.round(4*Math.sin(phase*3.142)),'#ffe176');
  for(let j=0;j<4;j++){
   const f=(phase-j*.04+1)%1;
   const x=Math.round(from[0]+(to[0]-from[0])*f),y=Math.round(from[1]+(to[1]-from[1])*f);
   ctx.fillStyle=['#fffce0','#ffe176','#ffad40','#cc5828'][j];
   ctx.fillRect(x-1,y-1,2,2)
  }
  ctx.restore()
 }
 function holdMap(pixels){
  if(!skipBox.checked||!nes.state.inBattle||nes.dialogueWait||hiddenDuelFrames>=1800){keepMap=0;return false}
  if(nes.state.duelActive||storyData.duelSteps.includes(nes.state.sceneStep)){keepMap=24;return true}
  // The script can clear the duel flag before the first full map redraw.
  // Do not upload an empty palette or a disabled background to the canvas.
  if(keepMap>0){
   keepMap--;
   if(!(nes.ppu.mask&8))return true;
   let detail=0;
   for(let i=0;i<pixels.length;i+=31)if(pixels[i]!==pixels[0]&&++detail>32){keepMap=0;return false}
   return true
  }
  return false
 }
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
 const nes=new GameRuntime({
  captureText:layer?.captureText,
  sampleRate:48000,
  onAudioSample(l,r){
   if(fastDuel||muted||audio?.state!=='running')return;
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
   if(!present||holdMap(pixels)){layer?.discard();return}
   for(let i=0;i<rgba.length;i++)rgba[i]=pixels[i]|0xff000000;
   layer?.draw(rgba);
   clash=null;mapX=nes.state.cameraX;mapY=nes.state.cameraY;
   ctx.putImageData(frame,0,0);
   debug.draw(ctx)
  },
  onBatteryRamWrite(){dirty=true}
 });
 if(chinesePack.palette)nes.ppu.palette.set(chinesePack.palette);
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
 const skipBox=settings.querySelector("#skipSetting");
 const caveBox=settings.querySelector("#caveSetting"),promotionBox=settings.querySelector("#promotionSetting");
 const bothBox=settings.querySelector("#bothSetting");
 const enemyRangeBox=settings.querySelector('#enemyRangeSetting'),allyRangeBox=settings.querySelector('#allyRangeSetting');
 const jobBox=settings.querySelector("#jobSetting");
 const battleBoxes=[jobBox,enemyRangeBox,allyRangeBox,bothBox,caveBox,promotionBox,skipBox,hpBox,lockBox,expBox,growthBox,ringBox,modBox,retreatBox];
 const gameBoxes=['gameSound','gameAnimation','gameWait'].map(id=>settings.querySelector('#'+id));
 const options=[0,0,2].map((fallback,i)=>{
  const v=prefs.options?.[i];
  return Number.isInteger(v)&&v>=0&&v<=(i===2?4:1)?v:fallback
 });
 const waitValue=settings.querySelector('#waitValue');
 function renderOptions(){
  gameBoxes[0].checked=!options[0];gameBoxes[1].checked=!options[1];
  gameBoxes[2].value=String(options[2]+1);
  waitValue.value=!chinese?['1 · 速い','2','3 · 標準','4','5 · 遅い'][options[2]]:['1 · 快','2','3 · 默认','4','5 · 慢'][options[2]];
  gameBoxes[2].setAttribute('aria-valuetext',waitValue.value)
 }
 const nativeOptions={
  restore(){
   const m=nes.cpu.mem;
   if(options[0]&&!m[0x7442])m[0x6d0]=1;
   nes.state.options.set(options)
  },
  commit(i,value){
   options[i]=value;renderOptions();saveSettings()
  }
 };
 function setOption(i,value){
  const m=nes.cpu.mem;
  const changed=options[i]!==value;
  nativeOptions.commit(i,value);
  nes.state.options[i]=value;
  if(i===1)nes.state.animationBackup=value; // L01AAA4 restores this after battle animation
  if(i!==0||!changed)return;
  m[0x6d0]=value;
  if(value)return;
  // L078A43 / L06BA18: resume the current map theme on unmute.
  let song=0;
  if(nes.state.onWorldMap)song=memSong(7,0x8a58,nes.state.chapter-1);
  if(nes.state.inBattle){
   const final=nes.state.mapId===62;
   song=memSong(6,final?0xba65:nes.state.enemyPhase?0xba63:m[0x7445]?0xba61:0xba5f,final?nes.state.enemyPhase:nes.state.partyIndex)
  }
  if(song)nes.state.soundRequests[song>>4]=1<<(song&15)
 }
 function memSong(bank,address,index){
  return index>=0&&index<(bank===7?5:2)?resources[16+bank*16384+address-0x8000+index]:0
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
   el.textContent=speed!==1?'设置·'+speed+'×':auto?'设置·自动':lockBox.checked?'设置·锁血':growthBox.checked?'设置·成长':fixed?'设置·100':hp?'设置·血条':modBox.checked?'设置·战术':'设置'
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
   el.textContent=auto?'停止连战':'连续战斗'
  }
  updateBadge();saveSettings()
 },chapter,slot,nativeOptions,layer,easy);
 applyBattle();
 function applyBattle(){debug.set(autoEnabled,expBox.checked,hpBox.checked,growthBox.checked,lockBox.checked,modBox.checked,retreatBox.checked,ringBox.checked,caveBox.checked,promotionBox.checked,skipBox.checked,bothBox.checked,enemyRangeBox.checked,allyRangeBox.checked,jobBox.checked)}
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
 const slots=slotBox.querySelectorAll('input'),difficultyBox=settings.querySelector('#difficultySetting');
 const jumpButton=settings.querySelector('#jumpChapter');
 function updateJumpLabel(){
  const chapter=chapterBox.querySelector('input:checked');
  jumpButton.textContent=chinese?'从'+chapter.parentElement.textContent+'开始':'第'+chapter.value+'章から開始'
 }
 chapterBox.addEventListener('change',updateJumpLabel);
 updateJumpLabel();
 // L0BAD7F and L0BAD56 identify the two original save slots.
 function showSlots(){
  let free=-1;
  for(let i=0;i<2;i++){
   const used=[0x72,0x76,0x6a,0x77].every((v,j)=>nes.cpu.mem[0x67a6+4*i+j]===v);
   slots[i].nextElementSibling.textContent='记录 '+(i+1)+(used?' · 已使用':' · 空');
   if(!used&&free<0)free=i
  }
  slots.forEach((radio,i)=>radio.checked=i===free)
 }
 settings.querySelector('[aria-controls="chapterPane"]').addEventListener('click',showSlots);
 settings.querySelector('#resetSettings').onclick=()=>{
  if(!confirm(!chinese?'設定と作戦を初期化しますか？ゲームの進行状況と記録は保持されます。':'恢复原版三项设置、声音和 1× 速度，关闭全部外挂并重置角色战术？当前语言、游戏进度和存档都会保留。'))return;
  [0,0,2].forEach((v,i)=>setOption(i,v));
  muted=false;soundBox.checked=true;unlock();
  speedBox.value='1';speedBox.onchange();
  autoEnabled=false;
  for(const box of battleBoxes)box.checked=false;
  difficultyBox.querySelector('input').checked=true;
  chapterBox.querySelector('input').checked=true;updateJumpLabel();
  notice.textContent=debug.resetRoles()?'已恢复默认设置。':'已重置，浏览器无法清除已保存的战术。';
  applyBattle()
 };
 jumpButton.onclick=()=>{
  const difficulty=difficultyBox.querySelector('input:checked');
  const mode=difficulty.parentElement.textContent;
  const chosen=chapterBox.querySelector('input:checked'),record=slotBox.querySelector('input:checked');
  if(!record){alert(chinese?'请选择要使用的记录位置。':'セーブ先を選んでください。');return}
  if(!confirm(!chinese?chosen.parentElement.textContent+'（'+mode+'）から開始しますか？（'+record.parentElement.textContent+'）未保存の進行は失われ、次回セーブ時に選択した記録を上書きします。':'从'+chosen.parentElement.textContent+'（'+mode+'）开始新游戏？未记录的进度会丢失。之后存档将写入「'+record.parentElement.textContent+'」，覆盖该位置的旧记录。'))return;
  persist();
  try{sessionStorage.setItem(jumpKey,chosen.value+record.value+difficulty.value)}
  catch{alert(chinese?'浏览器无法暂存跳转请求，本次未重启。':'章の移動を保存できなかったため再起動しませんでした。');return}
  location.reload()
 };
 settings.querySelector('#currentLanguage').textContent='当前语言 · '+(chinese?'简体中文':'日本語');
 if(!chinesePack.glyphs)for(const el of languages)el.disabled=el.value==='zh';
 function syncLocale(){for(const el of languages)el.checked=el.value===current}
 syncLocale();
 for(const el of languages)el.onchange=()=>{
  if(!el.checked||el.value===current)return;
  const next=el.value;syncLocale();
  if(!window.confirm(!chinese?'簡体字中国語に変更して再起動しますか？未保存の進行は失われます。':'切换到'+(next==='zh'?'简体中文':'日本語')+'会重启游戏，未记录的进度会丢失。确定切换吗？'))return;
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
  if(key==='enter'&&debug.toggleThreats())return;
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
 // Mouse activation starts on press, touch activation can start on release.
 for(const name of ['pointerdown','pointerup','touchend','keydown','click','pageshow','focus'])
  window.addEventListener(name,()=>{if(!document.hidden&&audio?.state!=='running')unlock()},{capture:true,passive:true});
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
 // L069D0A begins the duel and L01AAE7 returns to map resolution.
 // Advance the original script in bounded batches, never simulate outcomes.
 function skipping(){
  return skipBox.checked&&nes.state.inBattle&&nes.state.duelActive===1&&!nes.dialogueWait&&hiddenDuelFrames<1800
 }
 function advanceFrame(show){
  if(nes.dialogueWait)nes.dialogueWait--;
  present=show;nes.ppu.skipDisplay=!show;
  nes.opts.captureText=show?layer?.captureText:null;
  nes.frame();paceCursor();debug.afterFrame();
  if(!nes.state.duelActive)hiddenDuelFrames=0
 }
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
    advanceFrame(time<2&&!skipping());time--;
    if(skipping()){
     keepMap=24;
     const until=performance.now()+11;
     fastDuel=true;
     try{
      do{hiddenDuelFrames++;advanceFrame(false)}while(skipping()&&performance.now()<until)
     }finally{fastDuel=false}
     time=0;break
    }
    // A restored speed can be active before RESET clears the sound RAM.
    if((speed>1||skipBox.checked)&&!audioClock&&(nes.cpu.mem[0xd3]&128)&&nes.fpsFrameCount>=8)
     audioClock=normalSpeedAudio(nes,()=>skipBox.checked&&nes.state.inBattle&&(fastDuel||nes.state.duelActive||storyData.duelSteps.includes(nes.state.sceneStep)));
    if(adaptive){
     const end=performance.now(),ms=Math.min(20,end-tick);
     if(present)visibleCost=smoothCost(visibleCost,ms);
     else hiddenCost=smoothCost(hiddenCost,ms);
     tick=end
    }
   }
   if(skipBox.checked&&nes.state.inBattle&&!nes.dialogueWait&&(skipping()||(clash&&keepMap>0)))showClash(now);
   audioClock?.(elapsed);
   if(adaptive&&elapsed>=12)audioCost=smoothCost(audioCost,Math.min(6,performance.now()-tick))
  }
  last=now;requestAnimationFrame(run)
 }
 requestAnimationFrame(run)
}
