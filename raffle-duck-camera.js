/* View controls only: camera changes never alter the racing roster or result. */
(() => {
  'use strict';
  const get=id=>document.getElementById(id),toolbar=get('duckCameraTools');
  if(!toolbar)return;
  const KEY='eventlive_duck_view_v14';
  let mode='large';
  try{if(localStorage.getItem(KEY)==='all')mode='all';}catch{}
  function createState(){return {mode,follow:true,y:0,_q:null};}
  function current(){return typeof scene!=='undefined'&&scene?.mode==='duck'?scene:null;}
  function sync(sc=current()){
    const shown=!!sc&&sc.mode==='duck'&&typeof state!=='undefined'&&!isEmpty();
    toolbar.hidden=!shown;
    if(!shown)return;
    sc.duckCamera ||= createState();
    const camera=sc.duckCamera,layout=sc.duckLayout;
    get('duckLargeView').setAttribute('aria-pressed',String(camera.mode==='large'));
    get('duckWholeView').setAttribute('aria-pressed',String(camera.mode==='all'));
    get('duckCameraFollow').setAttribute('aria-pressed',String(camera.follow));
    get('duckCameraUp').disabled=!layout?.focus||(camera.y||0)<=1;
    get('duckCameraDown').disabled=!layout?.focus||(camera.y||0)>=(layout?.maxCameraY||0)-1;
    get('duckCameraFollow').disabled=!layout?.focus;
    toolbar.dataset.view=camera.mode;
  }
  function redraw(sc){paint(sc);sync(sc);}
  function setView(value){
    if(!['large','all'].includes(value))return;
    mode=value;try{localStorage.setItem(KEY,mode);}catch{}
    const sc=current();if(!sc)return;
    sc.duckCamera=createState();sc.background=null;redraw(sc);
  }
  function pan(direction){
    const sc=current();if(!sc?.duckLayout)return;
    const camera=sc.duckCamera,layout=sc.duckLayout;
    camera.follow=false;camera.y=Math.max(0,Math.min(layout.maxCameraY,(camera.y||0)+direction*layout.height*.7));
    redraw(sc);
  }
  get('duckLargeView').addEventListener('click',()=>setView('large'));
  get('duckWholeView').addEventListener('click',()=>setView('all'));
  get('duckCameraUp').addEventListener('click',()=>pan(-1));
  get('duckCameraDown').addEventListener('click',()=>pan(1));
  get('duckCameraFollow').addEventListener('click',()=>{
    const sc=current();if(!sc)return;sc.duckCamera.follow=true;sc.duckCamera._q=null;redraw(sc);
  });
  get('arena').addEventListener('pointerdown',event=>{
    const sc=current(),map=sc?.duckOverviewBounds;
    if(!map||!sc.duckLayout?.focus)return;
    const rect=get('arena').getBoundingClientRect(),x=(event.clientX-rect.left)*W/rect.width,y=(event.clientY-rect.top)*H/rect.height;
    if(x<map.x||x>map.x+map.width||y<map.y||y>map.y+map.height)return;
    sc.duckCamera.follow=false;
    sc.duckCamera.y=Math.max(0,Math.min(sc.duckLayout.maxCameraY,(y-map.y)/map.height*sc.duckLayout.worldHeight-sc.duckLayout.height/2));
    redraw(sc);
  });
  window.DuckCameraUI={createState,sync,setView,pan};
  const sc=current();if(sc){sc.duckCamera=createState();sc.background=null;redraw(sc);}else sync();
})();
