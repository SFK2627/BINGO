/* Event Live V15: bounded winner artwork with readable, separate name labels. */
'use strict';
window.EventUI = (() => {
  const get=id=>document.getElementById(id);
  const limit=(value,min,max)=>Math.max(min,Math.min(max,value));
  const measure=document.createElement('canvas').getContext('2d'),animations=new Set();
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
  // Every tile gets real pixel bounds. Canvas intrinsic sizes cannot grow a row.
  // This helper is independent of the DOM so the small/fullscreen cases can be checked.
  // Maximize the original duck/ball art without clipping names. The chosen
  // arrangement is responsive to the real reveal viewport, not a hard-coded
  // six-card strip. Ten winners remain on one page.
  function layoutReveal(viewWidth,viewHeight,count,options={}) {
    const vw=Math.max(1,Number(viewWidth)||1),vh=Math.max(1,Number(viewHeight)||1);
    const n=limit(Math.floor(Number(count)||1),1,20);
    const single=n===1;
    const margin=Math.max(4,Math.min(single?28:22,vw*(single?.022:.024),vh*(single?.024:.027)));
    const width=Math.max(1,Math.min(vw-2*margin,single?940:n<=4?1080:1300));
    const height=Math.max(1,Math.min(vh-2*margin,single?820:n<=4?740:830));
    const compact=height<450;
    const padding=width<430?8:Math.min(single?22:18,width*(single?.028:.025));
    const header=Math.min(compact?29:(single?42:48),height*(single?.085:.105));
    const footer=single?Math.min(130,height*.195):n<=4?Math.min(105,height*.18):Math.min(84,height*.15);
    const innerWidth=Math.max(1,width-2*padding),innerHeight=Math.max(1,height-header-footer);
    const gap=Math.min(single?(width<700?10:14):(width<420?6:width<700?10:17),innerWidth*(single?.02:.026),innerHeight*(single?.024:.035));
    const artCap=single?Math.min(560,innerHeight*.86):n===2?335:n<=4?292:n<=6?250:n<=10?230:165;
    let best=null;
    for(let columns=1;columns<=Math.min(n,n>10?6:5);columns++) {
      if(options.paired&&columns>1&&columns%2)continue;
      const rows=Math.ceil(n/columns),cellWidth=(innerWidth-gap*(columns-1))/columns;
      const cellHeight=(innerHeight-gap*(rows-1))/rows;
      if(cellWidth<42||cellHeight<32)continue;
      const labelHeight=Math.max(18,Math.min(options.longNames?74:n===1?56:56,cellHeight*(options.longNames?.35:n===1?.14:.31)));
      const artHeight=Math.max(0,Math.min(artCap,cellWidth*(n===1?.88:.9),cellHeight-labelHeight-gap));
      // Screen area and readable labels matter more than filling unused cells.
      const score=artHeight+Math.min(cellWidth,250)*.018-(columns*rows-n)*.55;
      if(!best||score>best.score+0.01)best={columns,rows,cellWidth,cellHeight,labelHeight,artHeight,score};
    }
    if(!best)best={columns:1,rows:n,cellWidth:innerWidth,cellHeight:innerHeight/n,labelHeight:20,artHeight:20};
    const {columns,rows,cellWidth,labelHeight,artHeight}=best;
    const tileHeight=artHeight+gap+labelHeight,blockHeight=rows*tileHeight+gap*(rows-1);
    const top=Math.max(0,(innerHeight-blockHeight)/2),tiles=[];
    for(let i=0;i<n;i++) {
      const row=Math.floor(i/columns),col=i%columns,inRow=Math.min(columns,n-row*columns);
      const rowWidth=inRow*cellWidth+(inRow-1)*gap;
      tiles.push({x:(innerWidth-rowWidth)/2+col*(cellWidth+gap),y:top+row*(tileHeight+gap),
        width:cellWidth,height:tileHeight,artWidth:artHeight*10/9,artHeight,labelTop:artHeight+gap,labelHeight});
    }
    return {width,height,margin,padding,header,footer,innerWidth,innerHeight,gap,columns,rows,tiles,compact,artCap};
  }
  function nameLayout(value,width,height,maximum=20) {
    const name=String(value),words=name.trim().split(/\s+/);let result;
    for(let size=Math.max(11,maximum);size>=11;size-=.5) {
      measure.font=`800 ${size}px system-ui`;
      const rows=[];let row='';
      for(const word of words) {
        if(measure.measureText(word).width>width) {
          if(row){rows.push(row);row='';}
          for(const letter of word) {
            if(row&&measure.measureText(row+letter).width>width){rows.push(row);row='';}
            row+=letter;
          }
        }else if(row&&measure.measureText(row+' '+word).width>width){rows.push(row);row=word;}
        else row+=(row?' ':'')+word;
      }
      if(row)rows.push(row);
      result={size,rows,fits:rows.length*size*1.16<=height+.1&&rows.every(text=>measure.measureText(text).width<=width+.1)};
      if(result.fits)return result;
    }
    return result;
  }
  function pageCapacity(width,height) {
    // Ten actual winners on the same reveal page, even on narrow screens.
    // Paired awards are represented by two artworks but remain one winner pair.
    return Math.max(1,Math.min(currentReveal.records.length,10));
  }
  function sizeName(el,name,width,height,maximum) {
    const fit=nameLayout(name,width,height,maximum);
    el.textContent=fit.rows.join('\n');el.style.fontSize=fit.size+'px';
    el.setAttribute('aria-label',name);
  }
  function fitReveal() {
    if(!currentReveal)return;
    const viewport=window.visualViewport,overlay=get('winnerSpotlight'),card=get('spotlightCard'),host=get('spotlightVisual');
    const width=viewport?.width||window.innerWidth,height=viewport?.height||window.innerHeight;
    const size=pageCapacity(width,height);
    if(size!==currentReveal.pageSize) {
      currentReveal.page=Math.floor(currentReveal.page*(currentReveal.pageSize||size)/size);currentReveal.pageSize=size;renderPage();return;
    }
    const figs=Array.from(host.children);
    const layout=layoutReveal(width,height,currentReveal.visibleCount,{longNames:currentReveal.longNames,paired:currentReveal.records.some(r=>r.prize)});
    currentReveal.layout=layout;overlay.classList.toggle('compact',layout.compact);
    overlay.style.width=width+'px';overlay.style.height=height+'px';
    overlay.style.left=(viewport?.offsetLeft||0)+'px';overlay.style.top=(viewport?.offsetTop||0)+'px';
    card.style.width=layout.width+'px';card.style.height=layout.height+'px';
    card.style.setProperty('--reveal-header',layout.header+'px');card.style.setProperty('--reveal-footer',layout.footer+'px');
    host.style.left=layout.padding+'px';host.style.top=layout.header+'px';
    host.style.width=layout.innerWidth+'px';host.style.height=layout.innerHeight+'px';
    host.style.setProperty('--reveal-columns',layout.columns);
    layout.tiles.forEach((tile,index)=>{
      const fig=figs[index];if(!fig)return;
      const art=fig.children[0],label=fig.children[1],role=label.children[0],name=label.children[1];
      const hideName=fig.dataset.hideName==='true';
      Object.assign(fig.style,{left:tile.x+'px',top:tile.y+'px',width:tile.width+'px',height:tile.height+'px'});
      Object.assign(art.style,{width:tile.artWidth+'px',height:tile.artHeight+'px'});
      Object.assign(label.style,{top:tile.labelTop+'px',height:tile.labelHeight+'px'});
      const roleHeight=hideName?Math.max(18,Math.min(tile.labelHeight,layout.compact?18:22)):(layout.compact?12:14);
      const nameHeight=hideName?0:Math.max(10,tile.labelHeight-roleHeight-3);
      role.style.height=roleHeight+'px';name.style.height=nameHeight+'px';
      name.hidden=hideName;
      if(!hideName)sizeName(name,fig.title,tile.width-8,nameHeight,currentReveal.visibleCount===1?40:currentReveal.visibleCount<=4?28:currentReveal.visibleCount<=6?24:22);
    });
  }
  function figure(name,appearance,caption,options={}) {
    const fig=document.createElement('figure');fig.className='spotlight-entry';fig.dataset.mode=appearance.mode;
    if(options.hideName)fig.dataset.hideName='true';
    const art=WinnerVisuals.element(name,appearance,{caption:caption.startsWith('WINNER')?'WINNER':caption.startsWith('PRIZE')?'PRIZE':'SELECTED'});fig.append(art);
    const label=document.createElement('figcaption'),role=document.createElement('span'),person=document.createElement('strong');
    role.className='spotlight-role';role.textContent=caption;person.className='spotlight-person';
    person.textContent=options.hideName?'':name;person.hidden=!!options.hideName;
    label.append(role,person);fig.append(label);fig.setAttribute('aria-label',caption+': '+name);fig.title=name;
    return fig;
  }
  function renderPage() {
    if(!currentReveal)return;
    const {options,records}=currentReveal,host=get('spotlightVisual'),count=records.length;
    const pageSize=currentReveal.pageSize||10,pages=Math.max(1,Math.ceil(count/pageSize));
    currentReveal.pages=pages;currentReveal.page=Math.max(0,Math.min(pages-1,currentReveal.page));
    const figures=[];
    for(const [i,record] of records.slice(currentReveal.page*pageSize,currentReveal.page*pageSize+pageSize).entries()) {
      const a=WinnerVisuals.normalize(record.appearance,{entry:record.entry,mode:options.mode}),n=currentReveal.page*pageSize+i+1;
      const hideName=!options.pending&&count===1&&!record.prize&&/^\d+$/.test(String(record.entry.name).trim());
      const caption=options.pending?'SELECTED':a.mode==='duck'?'WINNER · '+(record.rank||n):record.prize&&count>1?'WINNER · '+n:'WINNER';
      figures.push(figure(record.entry.name,a,caption,{hideName}));
      if(record.prize)figures.push(figure(record.prize.name,{...a,color:a.prizeColor||a.color,colorIndex:a.prizeColorIndex||0},count>1?'PRIZE · '+n:'PRIZE'));
    }
    host.replaceChildren(...figures);currentReveal.visibleCount=figures.length;
    host.dataset.count=String(figures.length);host.classList.toggle('is-group',count>1);
    get('revealPager').hidden=pages<=1;get('revealPage').textContent=`${currentReveal.page+1} / ${pages}`;
    get('revealPrev').disabled=currentReveal.page===0;get('revealNext').disabled=currentReveal.page===pages-1;
    get('spotlightCard').classList.toggle('has-pages',pages>1);fitReveal();
  }
  async function motion(el,frames,options) {
    if(!el?.animate)return;
    let animation;
    try{animation=el.animate(frames,options);animations.add(animation);await animation.finished;}catch{}
    finally{animations.delete(animation);}
  }
  function cancelMotions(){for(const animation of animations)animation?.cancel?.();animations.clear();}
  async function reveal(options) {
    revealFinish?.();cancelMotions();
    const token=++generation,overlay=get('winnerSpotlight'),card=get('spotlightCard');
    const records=options.records||[{entry:{name:options.name},prize:options.prize?{name:options.prize}:null,appearance:options.appearance,rank:options.rank}];
    const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    measure.font='800 11px system-ui';
    const names=records.flatMap(record=>[record.entry.name,...(record.prize?[record.prize.name]:[])]);
    let worstName='',worstWidth=-1;
    for(const name of names){const width=measure.measureText(name).width;if(width>worstWidth){worstName=name;worstWidth=width;}}
    currentReveal={options,records,page:0,visibleCount:0,manuallyPaged:false,skipRequested:false,worstName,longNames:names.some(name=>name.length>32)};
    const singleNumericWinner=records.length===1&&!records[0].prize&&/^\d+$/.test(String(records[0].entry.name).trim());
    get('spotlightKicker').textContent=singleNumericWinner?'WINNER':(options.label||'WINNER');
    get('spotlightName').textContent=records.map(r=>r.entry.name).slice(0,12).join(', ');
    get('spotlightPrize').textContent=options.prize?'Prize · '+options.prize:'';get('spotlightPrize').hidden=true;
    get('spotlightNote').textContent=options.note||'Congratulations!';
    get('spotlightContinue').textContent=options.pending?'Continue':'Show in winners';
    overlay.dataset.kind=options.pending?'selection':records.length>1?'group':'winner';
    overlay.hidden=false;get('stage').classList.add('is-revealing');
    renderPage();
    await motion(card,reduced?[{opacity:0},{opacity:1}]:[{opacity:0,transform:'translateY(12px) scale(.95)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:reduced?100:380,easing:'cubic-bezier(.16,1,.3,1)'});
    if(token!==generation)return;
    const longest=records.reduce((max,r)=>Math.max(max,r.entry.name.length,r.prize?.name.length||0),0);
    const hold=records.length>1?3200:Math.min(4000,1850+Math.max(0,longest-12)*22);
    await new Promise(resolve=>{
      if(currentReveal.skipRequested){resolve();return;}
      const timer=setTimeout(()=>{
        if(currentReveal?.manuallyPaged||currentReveal?.pages>1)return;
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
  function dismissReveal() {generation++;revealFinish?.();cancelMotions();cleanReveal();}
  get('confirmAccept').addEventListener('click',()=>confirmation?.(true));
  get('confirmCancel').addEventListener('click',()=>confirmation?.(false));
  get('confirmClose').addEventListener('click',()=>confirmation?.(false));
  get('confirmDialog').addEventListener('cancel',event=>{event.preventDefault();confirmation?.(false);});
  get('confirmDialog').addEventListener('close',()=>confirmation?.(false));
  get('spotlightContinue').addEventListener('click',()=>{if(currentReveal)currentReveal.skipRequested=true;revealFinish?.();});
  for(const [id,delta] of [['revealPrev',-1],['revealNext',1]])get(id).addEventListener('click',()=>{if(currentReveal){currentReveal.page+=delta;currentReveal.manuallyPaged=true;renderPage();}});
  // Keep the fixed overlay out of the arena's size container and clipping context.
  document.body.append(get('winnerSpotlight'));
  window.addEventListener('resize',fitReveal);window.visualViewport?.addEventListener('resize',fitReveal);
  return {confirm,reveal,dismissReveal,fitReveal,layoutReveal,nameLayout};
})();
