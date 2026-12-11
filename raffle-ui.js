/* Event Live V13 presentation: each winner keeps the game's own artwork. */
'use strict';
window.EventUI = (() => {
  const get=id=>document.getElementById(id);
  let confirmation=null,revealFinish=null,currentReveal=null,generation=0;
  function confirm(options={}) {
    if(confirmation)return Promise.resolve(false);
    const dialog=get('confirmDialog'),focus=document.activeElement;
    get('confirmTitle').textContent=options.title||'Are you sure?';
    get('confirmMessage').textContent=options.message||'';
    get('confirmNote').textContent=options.note||'';get('confirmNote').hidden=!options.note;
    get('confirmAccept').textContent=options.accept||'Continue';get('confirmCancel').textContent=options.cancel||'Keep current raffle';
    dialog.dataset.tone=options.tone||'normal';
    return new Promise(resolve=>{
      confirmation=value=>{if(!confirmation)return;confirmation=null;dialog.close();if(focus?.isConnected)focus.focus({preventScroll:true});resolve(value);};
      dialog.showModal();get('confirmCancel').focus({preventScroll:true});
    });
  }
  function fitReveal() {
    if(!currentReveal)return;
    const box=get('winnerSpotlight').getBoundingClientRect();
    get('winnerSpotlight').classList.toggle('compact',box.height<300);
    get('spotlightVisual').style.setProperty('--reveal-columns',currentReveal.visibleCount===1?1:currentReveal.visibleCount===2?2:box.width<480?2:3);
  }
  function figure(name,appearance,caption) {
    const fig=document.createElement('figure');fig.className='spotlight-entry';fig.dataset.mode=appearance.mode;
    const art=WinnerVisuals.element(name,appearance);fig.append(art);
    const label=document.createElement('figcaption');label.textContent=caption;fig.append(label);
    fig.setAttribute('aria-label',caption+': '+name);fig.title=name;
    return fig;
  }
  function renderPage() {
    if(!currentReveal)return;
    const {options,records}=currentReveal,host=get('spotlightVisual'),count=records.length;
    const pages=Math.max(1,Math.ceil(count/6));currentReveal.page=Math.max(0,Math.min(pages-1,currentReveal.page));
    const fragment=document.createDocumentFragment();
    let visible=0;
    for(const [i,record] of records.slice(currentReveal.page*6,currentReveal.page*6+6).entries()) {
      const a=WinnerVisuals.normalize(record.appearance,{entry:record.entry,mode:options.mode});
      const n=currentReveal.page*6+i+1;
      const caption=a.mode==='duck'?(record.rank||n)+' · FINISHER':a.mode==='circle'?'SURVIVOR':record.prize?'PARTICIPANT':options.pending?'SELECTED':'WINNER';
      fragment.append(figure(record.entry.name,a,caption));visible++;
      if(record.prize){fragment.append(figure(record.prize.name,{...a,color:a.prizeColor||a.color,colorIndex:a.prizeColorIndex||0},'PRIZE'));visible++;}
    }
    host.replaceChildren(fragment);currentReveal.visibleCount=visible;
    host.dataset.count=String(visible);host.classList.toggle('is-group',count>1);
    get('revealPager').hidden=pages<=1;get('revealPage').textContent=`${currentReveal.page+1} / ${pages}`;
    get('revealPrev').disabled=currentReveal.page===0;get('revealNext').disabled=currentReveal.page===pages-1;
    fitReveal();
  }
  async function motion(el,frames,options) {
    if(!el?.animate)return;
    try{await el.animate(frames,options).finished;}catch{}
  }
  async function reveal(options) {
    const token=++generation,overlay=get('winnerSpotlight'),card=get('spotlightCard');
    const records=options.records||[{entry:{name:options.name},prize:options.prize?{name:options.prize}:null,appearance:options.appearance,rank:options.rank}];
    const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    currentReveal={options,records,page:0,visibleCount:0,manuallyPaged:false};
    get('spotlightKicker').textContent=options.label||'WINNER';
    get('spotlightName').textContent=records.map(r=>r.entry.name).slice(0,12).join(', ');
    get('spotlightPrize').textContent=options.prize?'Prize · '+options.prize:'';
    get('spotlightPrize').hidden=true;
    get('spotlightNote').textContent=options.note||'Congratulations!';
    get('spotlightContinue').textContent=options.pending?'Continue':'Show in winners';
    overlay.dataset.kind=options.pending?'selection':records.length>1?'group':'winner';
    overlay.hidden=false;get('stage').classList.add('is-revealing');get('arenaWrap').classList.add('reveal-open');
    renderPage();
    await motion(card,reduced?[{opacity:0},{opacity:1}]:[{opacity:0,transform:'translateY(15px) scale(.9)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:reduced?100:380,easing:'cubic-bezier(.16,1,.3,1)'});
    if(token!==generation)return;
    const longest=records.reduce((max,r)=>Math.max(max,r.entry.name.length),0);
    const hold=records.length>1?3200:Math.min(4000,1850+Math.max(0,longest-12)*22);
    await new Promise(resolve=>{
      const timer=setTimeout(()=>{
        if(currentReveal?.manuallyPaged||records.length>6)return;
        revealFinish=null;resolve();
      },hold);
      revealFinish=()=>{clearTimeout(timer);revealFinish=null;resolve();};
    });
    if(token!==generation)return;
    const host=get('spotlightVisual'),target=options.target?.();
    const from=host.getBoundingClientRect(),to=target?.getBoundingClientRect();
    const frames=!reduced&&records.length===1&&!records[0].prize&&to?.width?[
      {transform:'translate(0,0) scale(1)',opacity:1},
      {transform:`translate(${to.x+to.width/2-from.x-from.width/2}px,${to.y+to.height/2-from.y-from.height/2}px) scale(${Math.max(.12,Math.min(.45,to.width/from.width))})`,opacity:0}
    ]:[{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(.97)'}];
    await Promise.all([motion(host,frames,{duration:reduced?100:400,easing:'ease-in'}),motion(overlay,[{opacity:1},{opacity:0}],{duration:reduced?100:400})]);
    if(token===generation)cleanReveal();
  }
  function cleanReveal() {get('winnerSpotlight').hidden=true;currentReveal=null;get('stage').classList.remove('is-revealing');get('arenaWrap').classList.remove('reveal-open');}
  function dismissReveal() {generation++;revealFinish?.();cleanReveal();}
  get('confirmAccept').addEventListener('click',()=>confirmation?.(true));
  get('confirmCancel').addEventListener('click',()=>confirmation?.(false));
  get('confirmClose').addEventListener('click',()=>confirmation?.(false));
  get('confirmDialog').addEventListener('cancel',event=>{event.preventDefault();confirmation?.(false);});
  get('confirmDialog').addEventListener('close',()=>confirmation?.(false));
  get('spotlightContinue').addEventListener('click',()=>revealFinish?.());
  for(const [id,delta] of [['revealPrev',-1],['revealNext',1]])get(id).addEventListener('click',()=>{if(currentReveal){currentReveal.page+=delta;currentReveal.manuallyPaged=true;renderPage();}});
  window.addEventListener('resize',fitReveal);
  return {confirm,reveal,dismissReveal,fitReveal};
})();
