/* V26 Christmas finale. It reads committed Monito/Monita pairings; it never
 * draws, changes, or reorders the exchange state. All labels use textContent. */
(() => {
  'use strict';
  const E = window.GiftExchange;
  const controls = document.querySelector('.pair-action-buttons');
  if (!E || !controls) return;
  const replayButton = document.createElement('button');
  replayButton.type = 'button'; replayButton.id = 'replayGiftFinale';
  replayButton.className = 'gift-finale-replay'; replayButton.hidden = true;
  replayButton.textContent = '✦ Replay Christmas Finale';
  controls.append(replayButton);

  const dialog = document.createElement('dialog');
  dialog.id = 'giftFinale'; dialog.className = 'gift-finale';
  dialog.setAttribute('aria-labelledby','finaleTitle');
  dialog.setAttribute('aria-describedby','finaleSubtitle');
  dialog.innerHTML = `
    <div class="finale-sky" aria-hidden="true"><div class="finale-light-string"></div><div class="finale-snow"></div></div>
    <header class="finale-header">
      <div class="finale-logo"><span aria-hidden="true">✦</span><span>MONITO / MONITA</span></div>
      <div class="finale-header-actions"><span id="finaleProgress">A CHRISTMAS CELEBRATION</span><button id="finalePlayMusic" type="button" aria-label="Play Christmas music" title="Play Christmas music">♫</button><button id="finaleClose" type="button" aria-label="Close Christmas finale" title="Close finale">×</button></div>
    </header>
    <div class="finale-content">
      <div class="finale-title-group"><p class="finale-eyebrow">A CHRISTMAS GIFT EXCHANGE</p><h2 id="finaleTitle">The Gift of Giving</h2><p id="finaleSubtitle">A little Christmas magic, shared by everyone.</p><span id="finaleAudioStatus" class="finale-audio-status" aria-live="polite" aria-atomic="true"></span></div>
      <section id="finaleHighlights" class="finale-highlights" aria-label="Gift giving highlights">
        <div class="finale-pair-scene" id="finalePairScene">
          <div class="finale-person finale-from"><span class="finale-person-role">GIVER</span><strong id="finaleGiver">—</strong><small>GIVING WITH LOVE</small></div>
          <div class="finale-transfer" aria-hidden="true"><div class="finale-arc"></div><div class="finale-flying-gift"><span class="finale-gift-box"><i class="finale-gift-bow"></i></span></div><div class="finale-stardust"><i>✦</i><i>✧</i><i>✦</i><i>✧</i><i>✦</i></div><div class="finale-arrival-spark">✦ ✧ ✦</div></div>
          <div class="finale-person finale-to"><span class="finale-person-role">RECIPIENT</span><strong id="finaleRecipient">—</strong><small>RECEIVING WITH JOY</small></div>
        </div>
        <div class="finale-pair-footer"><span class="finale-pair-index" id="finalePairIndex">GIFT PAIR 1</span><div class="finale-track"><span id="finaleTrackFill"></span></div><span id="finaleHighlightsCount">0 / 0</span></div>
        <p id="finaleAnnouncement" class="finale-announcement" role="status" aria-live="polite"></p>
      </section>
      <section id="finaleOverview" class="finale-overview" aria-label="Complete gift exchange" hidden>
        <div class="finale-finished-mark" aria-hidden="true">✦</div>
        <h3>Every Gift Has Found Its Way!</h3>
        <p id="finaleSummary">Everyone gives once and receives once.</p>
        <div class="finale-overview-head"><strong>THE COMPLETE GIFT LIST</strong><span id="finalePageNumber">PAGE 1 / 1</span></div>
        <ol id="finalePairList" class="finale-pair-list" aria-label="All giver and recipient pairs"></ol>
        <div class="finale-page-actions"><button id="finalePrev" type="button">← Previous</button><button id="finaleNext" type="button">Next →</button></div>
      </section>
    </div>
    <footer class="finale-footer"><div class="finale-footer-note">MERRY CHRISTMAS <span aria-hidden="true">✦</span> MADE TO GIVE</div><div class="finale-footer-buttons"><button type="button" id="finaleSkip">View all gift pairs</button><button type="button" id="finaleReplay">↻ Replay highlights</button><button type="button" id="finaleDone">Finish</button></div></footer>`;
  document.body.append(dialog);

  const $ = id => dialog.querySelector('#'+id);
  const snow = dialog.querySelector('.finale-snow'), lightString = dialog.querySelector('.finale-light-string');
  const lights = document.createDocumentFragment(), flakes = document.createDocumentFragment();
  const palette = ['#e8af65','#e87374','#79cb9e','#f4df9b'];
  for(let i=0;i<23;i++) {
    const bulb = document.createElement('i');
    bulb.style.setProperty('--bulb',palette[i%palette.length]);
    bulb.style.animationDelay = (i%7*.27)+'s'; lights.append(bulb);
  }
  for(let i=0;i<32;i++) {
    const flake=document.createElement('i');flake.className='finale-flake';
    flake.style.left=(3+(i*41)%97)+'%';
    flake.style.animationDelay=(-(i*13)%29)+'s';
    flake.style.animationDuration=(8+i%9*1.9)+'s';
    flake.style.width=flake.style.height=(2+i%4*2)+'px';flakes.append(flake);
  }
  lightString.append(lights);snow.append(flakes);

  const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const MAX_HIGHLIGHTS = 36;
  // Desktop: up to 12 gifts per page. Narrow screens use smaller pages so names stay legible.
  const overviewCapacity = () => window.innerHeight < 480 ? 2 : window.innerWidth < 680 ? 4 : window.innerWidth < 900 ? 8 : 12;
  let lastCapacity = overviewCapacity();
  // A clear reveal lasts long enough for the audience to read both names.
  const PAIR_TIME_MS = 6100, ARRIVAL_TIME_MS = 3330;
  let state=null, ordered=[], sequence=[], index=0, page=0, currentTimer=0, arriveTimer=0, runId=0, showingOverview=false;
  const person=(id)=>state?.participants?.[id-1]?.name || '—';
  const clearTimers=()=>{clearTimeout(currentTimer);clearTimeout(arriveTimer);currentTimer=arriveTimer=0;runId++;};
  function audioFinale() {
    try {
      window.ChristmasAudio?.ready?.();
      const started = window.ChristmasAudio?.startFinale?.();
      $('finaleAudioStatus').textContent = started ? 'Christmas music playing' : 'Choose the music icon to enable Christmas music.';
    } catch { $('finaleAudioStatus').textContent = 'Sound unavailable; the gift highlights will continue.'; }
  }
  function showPair() {
    if(!dialog.open || showingOverview) return;
    if(index>=sequence.length) { showOverview(); return; }
    const current=sequence[index], token=runId;
    $('finaleGiver').textContent=person(current.giverId);
    $('finaleRecipient').textContent=person(current.receiverId);
    $('finalePairIndex').textContent='GIFT PAIR '+(index+1);
    $('finaleHighlightsCount').textContent=(index+1)+' / '+sequence.length;
    $('finaleProgress').textContent='HIGHLIGHT '+(index+1)+' OF '+sequence.length;
    $('finaleTrackFill').style.width=((index+1)/sequence.length*100)+'%';
    $('finaleAnnouncement').textContent='A little Christmas magic is on its way…';
    const scene=$('finalePairScene');scene.classList.remove('is-playing','is-arrived');void scene.offsetWidth;
    requestAnimationFrame(()=>{if(dialog.open && runId===token) scene.classList.add('is-playing');});
    arriveTimer=setTimeout(()=>{if(runId===token){scene.classList.add('is-arrived');$('finaleAnnouncement').textContent=person(current.giverId)+' gives a gift to '+person(current.receiverId)+'!';}},prefersReduced?.matches?75:ARRIVAL_TIME_MS);
    currentTimer=setTimeout(()=>{if(runId===token){index++;showPair();}},prefersReduced?.matches?650:PAIR_TIME_MS);
  }
  function overviewLayout() {
    if (!dialog.open || !showingOverview) return;
    const list = $('finalePairList'), visible = list.children.length;
    if (!visible) return;
    const listWidth = list.clientWidth || window.innerWidth * .85;
    const listHeight = list.clientHeight || window.innerHeight * .42;
    const tight = window.innerHeight < 590;
    let columns;
    if (window.innerWidth < 680) columns = 1;
    else if (window.innerWidth < 900) columns = visible <= 2 ? visible : visible <= 4 ? 2 : 3;
    else if (visible === 1) columns = 1;
    else if (visible <= 4) columns = 2;
    else if (visible <= 6) columns = 3;
    else columns = 4;
    const rows = Math.ceil(visible / columns), gap = tight ? 8 : 12;
    const available = (listHeight - gap * (rows - 1) - 6) / rows;
    const cap = visible <= 2 ? (tight ? 195 : 282) : visible <= 4 ? 224 : visible <= 8 ? 176 : 144;
    const minimum = tight ? (window.innerWidth < 680 ? 66 : 74) : visible <= 2 ? 118 : visible <= 4 ? 100 : 82;
    const cardHeight = Math.max(minimum, Math.min(cap, available));
    const cardWidth = (listWidth - gap * (columns - 1) - 6) / columns;
    const large = visible <= 2 && cardHeight >= 160 && cardWidth >= 270;
    const compact = visible >= 7 || cardHeight < 135 || cardWidth < 260;
    list.dataset.layout = large ? 'grand' : compact ? 'compact' : 'standard';
    list.dataset.visible = String(visible);
    list.style.setProperty('--finale-cols', String(columns));
    list.style.setProperty('--finale-card-height', Math.round(cardHeight) + 'px');
    list.style.setProperty('--finale-gap', gap + 'px');
    const nameSize = Math.round(Math.max(15, Math.min(large ? 37 : visible <= 4 ? 28 : 22, cardWidth * (large ? .072 : .08), cardHeight * (large ? .18 : .19))));
    list.style.setProperty('--finale-name-font', nameSize + 'px');
    for (const name of list.querySelectorAll('.finale-list-name')) {
      const length = name.textContent.trim().length;
      const scale = length > 26 ? .78 : length > 19 ? .86 : length > 14 ? .94 : 1;
      name.style.fontSize = Math.max(13, Math.round(nameSize * scale)) + 'px';
    }
  }
  function overviewPage() {
    const capacity = overviewCapacity();
    if (capacity !== lastCapacity) {
      page = Math.floor(page * lastCapacity / capacity);
      lastCapacity = capacity;
    }
    const pages = Math.max(1, Math.ceil(ordered.length / capacity));
    page = Math.max(0, Math.min(pages - 1, page));
    const pagePairs = ordered.slice(page * capacity, (page + 1) * capacity);
    $('finalePageNumber').textContent = 'PAGE ' + (page + 1) + ' / ' + pages;
    const nodes = document.createDocumentFragment();
    const element = (tag, cls, value) => {
      const node = document.createElement(tag);
      if (cls) node.className = cls;
      if (value !== undefined) node.textContent = value;
      return node;
    };
    pagePairs.forEach((pair, i) => {
      const position = page * capacity + i + 1;
      const giverName = person(pair.giverId), recipientName = person(pair.receiverId);
      const li = element('li', 'finale-list-row');
      li.dataset.variant = position % 2 ? 'pine' : 'berry';
      li.style.setProperty('--entry-delay', Math.min(7, i) * 70 + 'ms');
      li.setAttribute('aria-label', 'Gift pair ' + position + ': ' + giverName + ' gives to ' + recipientName);
      const ribbon = element('div', 'finale-list-ribbon');
      ribbon.append(element('span', 'finale-list-order', 'GIFT PAIR ' + String(position).padStart(2, '0')),
                    element('span', 'finale-list-stars', '✦  ✧'));
      const match = element('div', 'finale-list-match');
      for (const [type, name] of [['giver', giverName], ['recipient', recipientName]]) {
        if (type === 'recipient') {
          const bridge = element('div', 'finale-list-bridge');
          const parcel = element('span', 'finale-list-present');
          parcel.setAttribute('aria-hidden', 'true');
          bridge.append(parcel, element('span', 'finale-list-arrow', '→'));
          bridge.setAttribute('aria-hidden', 'true');
          match.append(bridge);
        }
        const personCard = element('div', 'finale-list-person finale-list-' + type);
        const avatar = element('span', 'finale-list-avatar', name.trim().charAt(0).toUpperCase() || '✦');
        avatar.setAttribute('aria-hidden', 'true');
        const role = element('span', 'finale-list-role', type === 'giver' ? 'GIVER' : 'RECIPIENT');
        const strong = element('strong', 'finale-list-name', name);
        strong.title = name;
        personCard.append(avatar, role, strong);
        match.append(personCard);
      }
      li.append(ribbon, match);
      nodes.append(li);
    });
    $('finalePairList').replaceChildren(nodes);
    $('finalePrev').disabled = page === 0;
    $('finaleNext').disabled = page >= pages - 1;
    $('finalePrev').parentElement.hidden = pages <= 1;
    overviewLayout();
    requestAnimationFrame(overviewLayout);
  }
  function showOverview(){
    if(!dialog.open) return;
    clearTimers();showingOverview=true;dialog.classList.add('is-overview');
    $('finaleHighlights').hidden=true;$('finaleOverview').hidden=false;
    $('finaleSkip').hidden=true;$('finaleReplay').hidden=false;
    $('finaleProgress').textContent=ordered.length+' GIFT PAIRS COMPLETE';
    $('finaleSubtitle').textContent='All gifts have found their way home.';
    $('finaleSummary').textContent=ordered.length+' people gave and received a gift. Every connection is worth celebrating.';
    page=0;lastCapacity=overviewCapacity();overviewPage();
    $('finaleReplay').focus({preventScroll:true});
  }
  function play(){
    if(!dialog.open || !state)return;
    clearTimers();showingOverview=false;index=0;dialog.classList.remove('is-overview');
    $('finaleHighlights').hidden=false;$('finaleOverview').hidden=true;
    $('finaleSkip').hidden=false;$('finaleReplay').hidden=true;
    $('finaleSubtitle').textContent=state.config.purpose||'Watch the magic travel from giver to recipient.';
    $('finaleTitle').textContent=state.config.eventName || 'The Gift of Giving';
    $('finaleTrackFill').style.width='0%';
    sequence=ordered.length>MAX_HIGHLIGHTS?ordered.slice(0,MAX_HIGHLIGHTS):ordered;
    if(prefersReduced?.matches){showOverview();return;}
    audioFinale();showPair();$('finaleSkip').focus({preventScroll:true});
  }
  function open(saved){
    let parsed;
    try { parsed=E.validate(saved); }catch{return;}
    if(parsed.phase!=='complete' || parsed.pairs.length!==parsed.participants.length)return;
    state=parsed;ordered=parsed.pairs.slice();
    if(!dialog.open)dialog.showModal();play();
  }
  function close(){clearTimers();if(dialog.open)dialog.close();try{window.ChristmasAudio?.stopFinale?.();}catch{}
    replayButton.focus({preventScroll:true});}
  replayButton.addEventListener('click',()=>{if(state)open(state);});
  $('finaleClose').addEventListener('click',close);$('finaleDone').addEventListener('click',close);
  $('finalePlayMusic').addEventListener('click',()=>{
    try {
      const audio = window.ChristmasAudio;
      const prefs = audio?.status?.()?.settings || {};
      // This explicit click is permitted to enable sound even if music was previously off.
      if (!prefs.music || !prefs.musicVolume) audio?.configure?.({music:true,musicVolume:prefs.musicVolume || 60});
      audioFinale();
    } catch { $('finaleAudioStatus').textContent='Could not enable music. Check your browser sound permissions.'; }
  });
  $('finaleSkip').addEventListener('click',showOverview);$('finaleReplay').addEventListener('click',play);
  $('finalePrev').addEventListener('click',()=>{page--;overviewPage();});
  $('finaleNext').addEventListener('click',()=>{page++;overviewPage();});
  window.addEventListener('resize', () => { if (dialog.open && showingOverview) overviewPage(); });
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  dialog.addEventListener('close',()=>{clearTimers();try{window.ChristmasAudio?.stopFinale?.();}catch{}});
  window.addEventListener('pagehide',()=>{clearTimers();try{window.ChristmasAudio?.stopFinale?.();}catch{}});
  window.addEventListener('christmas-audio-status',event=>{
    if(dialog.open && event.detail?.message) $('finaleAudioStatus').textContent=String(event.detail.message);
  });
  document.addEventListener('gift-exchange:state',event=>{
    const complete=!!event.detail?.completed;
    replayButton.hidden=!complete;
    if(complete)state=event.detail.state;
    else{state=null;if(dialog.open)close();}
  });
  document.addEventListener('gift-exchange:finished',event=>open(event.detail?.state));
  // Testable, read-only transport: no write access to the pairing engine.
  window.MonitoFinale={open,close,play,showOverview,getStatus:()=>({open:dialog.open,overview:showingOverview,highlightIndex:index,total:ordered.length,shown:sequence.length,page})};
})();
