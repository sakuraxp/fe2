let inDuel=false,playing=null;
const deck=document.querySelector('main'),fullButton=deck.querySelector('.full'),fullHint=deck.querySelector('#fullHint');
let screenArea=null,fullTimer;
// Size the controls from the space inside the safe insets, including browser chrome changes.
function layoutDeck(){
 const w=deck.clientWidth,h=deck.clientHeight;
 if(!w||!h)return;
 const wide=touchLayout.matches&&w>h;
 deck.classList.toggle('wide',wide);
 if(touchLayout.matches){
  const space=clamp(Math.round(Math.min(w,h)*.029),6,18);
  const aux=Math.round(wide?clamp(h*.135,36,54):clamp(h*.065,42,54));
  let key,side=0,slot=h,tools=0;
  if(wide){
   const ideal=clamp(w*.196,128,222);
   side=Math.floor(Math.min(w*.221,clamp((w-h*16/15)/2,112,ideal)));
   key=Math.min((side-space*1.45)/3,(h-2*aux-4*space)/3,74);
   screenArea={w:w-2*side,h:h-2*space};
  }else{
   key=Math.min(w*.149,h*.071,78);
   if(deck.classList.contains('fullgame')){
    tools=clamp(Math.round(h*.06),38,50)+space;
    const spare=h-aux-tools-w*15/16-3*space;
    key=Math.min(key,Math.max(40,spare/3));
   }
   const available=h-aux-tools-3*key-3*space;
   const extra=Math.max(0,available-w*15/16);
   tools+=tools?Math.floor(extra*.25):0;
   slot=Math.floor(available-extra*(tools?1:.35));
   screenArea={w,h:slot};
  }
  for(const [k,v] of Object.entries({d:key,space,aux,side,screen:slot,tools}))deck.style.setProperty('--'+k,v+'px')
 }else screenArea=null;
 if(inDuel||deck.classList.contains('fullgame'))fitView();
 else if(!loading)redraw()
}
function fitView(){
 let w=256,h=240;
 if(screenArea){
  const scale=Math.min(screenArea.w/256,screenArea.h/240);
  // Fixed scenes use the original frame. Extend only the map, without stretching its pixels.
  if(g&&!inDuel){
   const size=g.b?map(g.b):null;
   const a=g.scene==='world'?{width:512,height:312}:art['v'+g.room];
   const maxW=size?size.w*16:a?.width,maxH=size?size.h*16:a?.height;
   if(maxW>w)w=Math.min(maxW,Math.floor(screenArea.w/scale/2+.0001)*2);
   if(maxH>h)h=Math.min(maxH,Math.floor(screenArea.h/scale/2+.0001)*2)
  }
  const display=Math.floor(w*scale)+'px';
  if(canvas.style.getPropertyValue('--display-width')!==display)canvas.style.setProperty('--display-width',display)
 }else canvas.style.removeProperty('--display-width');
 if(viewW===w&&viewH===h)return;
 viewW=w;viewH=h;
 canvas.width=w*2;canvas.height=h*2;
 ctx.scale(2,2);ctx.imageSmoothingEnabled=false
}
function fullState(){
 return !!(document.fullscreenElement||document.webkitFullscreenElement)
}
function updateFull(){
 const active=fullState();
 fullButton.textContent=active?'退出':'全屏';
 fullButton.setAttribute('aria-pressed',String(active));
 fullButton.setAttribute('aria-label',active?'退出全屏':'全屏');
 fullHint.hidden=true;
 layoutDeck()
}
async function toggleFull(){
 const root=document.documentElement;
 try{
  if(fullState())await (document.exitFullscreen||document.webkitExitFullscreen).call(document);
  else await (root.requestFullscreen||root.webkitRequestFullscreen).call(root);
  updateFull()
 }catch{
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
  fullHint.textContent=ios?'请用 Safari 打开，点「分享」→「添加到主屏幕」，再从主屏幕启动游戏。':'当前浏览器未开放网页全屏。请用系统浏览器打开，或在浏览器菜单中切换全屏。';
  fullHint.hidden=false;clearTimeout(fullTimer);
  fullTimer=setTimeout(()=>fullHint.hidden=true,5500)
 }
}
for(const name of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(name,updateFull);
function fitWindow(){
 const height=Math.floor(Math.min(innerHeight,window.visualViewport?.height||innerHeight));
 document.body.style.setProperty('--mobile-height',height+'px');
 layoutDeck()
}
window.addEventListener('resize',fitWindow);
window.visualViewport?.addEventListener('resize',fitWindow);
touchLayout.addEventListener('change',fitWindow);
if(window.ResizeObserver)new ResizeObserver(layoutDeck).observe(deck);
fitWindow();
