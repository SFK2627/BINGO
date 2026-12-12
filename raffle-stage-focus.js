/* V36: one button toggles game-only focus without leaving the existing fullscreen.
   Does not mutate raffle state; Space-to-Draw remains handled by raffle.js. */
(() => {
  'use strict';
  const stage=document.getElementById('stage');
  const arena=document.getElementById('arenaWrap');
  if(!stage||!arena)return;
  const button=document.createElement('button');
  button.id='focusGameToggle';button.type='button';
  button.setAttribute('aria-pressed','false');button.setAttribute('aria-label','Focus on game area');
  button.setAttribute('aria-keyshortcuts','Enter Space');
  button.innerHTML=`<svg class="focus-view-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5h5v-5"/><circle cx="12" cy="12" r="3"/></svg><svg class="focus-layout-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 8h18M15 8v13"/></svg><span class="focus-stage-label">Focus Game</span>`;
  button.hidden=true;
  stage.append(button);
  // Give the canvas's parent an explicit focus destination after a click.
  // Otherwise a following SPACE press would trigger the focused toggle button.
  if(!stage.hasAttribute('tabindex'))stage.setAttribute('tabindex','-1');
  function refreshCanvas(){
    // ResizeObserver already handles arena changes; these events also refresh
    // canvas modes (two wheels, ropes, physics, ducks) when leaving the sidebar.
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      window.dispatchEvent(new Event('resize'));
      window.EventUI?.fitReveal?.();
    }));
  }
  function setFocus(enabled){
    enabled=!!enabled&&document.body.classList.contains('presentation');
    const changed=document.body.classList.contains('stage-focus')!==enabled;
    document.body.classList.toggle('stage-focus',enabled);
    button.setAttribute('aria-pressed',String(enabled));
    button.setAttribute('aria-label',enabled?'Show fullscreen layout':'Focus on game area');
    button.title=enabled?'Show header, winners and draw controls':'Show only the draw game';
    button.querySelector('.focus-stage-label').textContent=enabled?'Show Layout':'Focus Game';
    if(changed)refreshCanvas();
  }
  function sync(){
    const presenting=document.body.classList.contains('presentation');
    button.hidden=!presenting;
    if(!presenting)setFocus(false);
    else button.setAttribute('aria-pressed',String(document.body.classList.contains('stage-focus')));
  }
  button.addEventListener('click',()=>{
    if(!document.body.classList.contains('presentation'))return;
    setFocus(!document.body.classList.contains('stage-focus'));
    stage.focus({preventScroll:true});
  });
  document.addEventListener('fullscreenchange',sync);
  // Also supports the existing "expanded view" when the browser denies native fullscreen.
  new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['class']});
  window.addEventListener('pagehide',()=>setFocus(false));
  sync();
  window.RaffleStageFocus={getStatus:()=>({fullscreen:document.body.classList.contains('presentation'),focused:document.body.classList.contains('stage-focus')}),toggle:()=>{if(!button.hidden)button.click();}};
})();
