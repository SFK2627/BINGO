/* Cursor-above header tooltips. No browser-native title popups. */
(()=>{
 const tools=[...document.querySelectorAll('.topbar-v20 [data-tip]')];
 const tooltip=document.createElement('div');tooltip.className='ui-hover-tooltip';tooltip.id='raffleToolTip';tooltip.setAttribute('role','tooltip');tooltip.setAttribute('aria-hidden','true');document.body.append(tooltip);
 let active=null,viaKeyboard=false;
 const hide=()=>{if(active?.getAttribute('aria-describedby')==='raffleToolTip')active.removeAttribute('aria-describedby');active=null;tooltip.classList.remove('is-visible');tooltip.setAttribute('aria-hidden','true');};
 function position(x,y){
  tooltip.style.left=Math.max(60,Math.min(window.innerWidth-60,x))+'px';
  const bubbleHeight=tooltip.offsetHeight||31;
  const below=y<bubbleHeight+3;
  tooltip.classList.toggle('is-below',below);
  tooltip.style.top=(below?y+19:Math.max(bubbleHeight+2,y-16))+'px';
  // Prevent off-screen bubbles near screen edges.
  const bounds=tooltip.getBoundingClientRect();
  if(bounds.left<8)tooltip.style.left=(Number.parseFloat(tooltip.style.left)+8-bounds.left)+'px';
  else if(bounds.right>window.innerWidth-8)tooltip.style.left=(Number.parseFloat(tooltip.style.left)-(bounds.right-window.innerWidth+8))+'px';
 }
 function show(button,x,y,keyboard){
  if(active&&active!==button)hide();active=button;viaKeyboard=keyboard;tooltip.textContent=button.dataset.tip||button.getAttribute('aria-label')||'';
  tooltip.classList.add('is-visible');tooltip.setAttribute('aria-hidden','false');
  if(keyboard)button.setAttribute('aria-describedby','raffleToolTip');
  position(x,y);
 }
 for(const button of tools){
  button.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch')show(button,event.clientX,event.clientY,false)});
  button.addEventListener('pointermove',event=>{if(active===button&&!viaKeyboard&&event.pointerType!=='touch')position(event.clientX,event.clientY)});
  button.addEventListener('pointerleave',hide);
  button.addEventListener('focus',()=>{const r=button.getBoundingClientRect();show(button,r.left+r.width/2,r.top,true)});
  button.addEventListener('blur',hide);
  button.addEventListener('click',hide);
 }
 window.addEventListener('blur',hide);window.addEventListener('scroll',hide,true);window.addEventListener('resize',hide);
 document.addEventListener('keydown',event=>{if(event.key==='Escape')hide()});
})();
