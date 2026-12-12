'use strict';
const $=id=>document.getElementById(id), canvas=$('arena'), ctx=canvas.getContext('2d',{alpha:false});
const ruleFields=['eventName','purpose','type','dualSequence','kind','count','names','order','prizeText','batch','target','mode','duration','repeat'];
const audioFields=['volume','musicVolume','sfx','music','voice','spinStyle'];
const KEY='eventlive_raffle_v4', TAU=Math.PI*2, palette=['#b82e55','#2557a7','#087d79','#7046ac','#986014','#346e95','#a33377','#32764a'];
const lines=s=>String(s||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean), integer=(v,a,b)=>Math.min(b,Math.max(a,Math.floor(Number(v)||a)));
const storage={get(k){try{return JSON.parse(localStorage.getItem(k))}catch{return null}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}}};
const read=k=>$(k).type==='checkbox'?$(k).checked:$(k).value;
function fill(c,fields){for(const k of fields)if(c&&Object.hasOwn(c,k)){if($(k).type==='checkbox')$(k).checked=!!c[k];else $(k).value=c[k]}}
function config(){return Object.fromEntries(ruleFields.map(k=>[k,read(k)]))}
function audioConfig(){return Object.fromEntries(audioFields.map(k=>[k,read(k)]))}
const randbuf=new Uint32Array(1);
function random(n){if(n<1)throw Error('No eligible entries');const limit=4294967296-4294967296%n;do{crypto.getRandomValues(randbuf)}while(randbuf[0]>=limit);return randbuf[0]%n}
function shuffle(arr){const a=[...arr];for(let i=a.length-1;i>0;i--){const j=random(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
function arranged(a,order){if(order==='shuffle')return shuffle(a);if(order==='alpha')return [...a].sort((x,y)=>x.localeCompare(y,undefined,{numeric:true,sensitivity:'base'}));return a}
function emptySession(){return {c:{eventName:'',purpose:'',type:'single',dualSequence:'both',kind:'number',count:'',names:'',order:'original',prizeText:'',batch:'',target:'',mode:'wheel',duration:'6',repeat:false},pool:[],prizes:[],goal:0,history:[],round:1,roundStart:0,roundLimits:{},pending:null}}
function isEmpty(){return state.goal===0&&!state.pool.length}
function requireInt(value,label,max=10000){const n=Number(value);if(String(value).trim()===''||!Number.isInteger(n)||n<1||n>max)throw Error(label+' must be a whole number from 1 to '+max.toLocaleString()+'.');return n}
function makeSession(c){c={...c,dualSequence:validSequence(c.dualSequence)};requireInt(c.batch,'Winners per round');requireInt(c.duration,'Animation duration',30);if(c.kind==='number')requireInt(c.count,'Total numbers');if(c.type==='single')requireInt(c.target,'Overall winner target');const names=c.kind==='number'?Array.from({length:integer(c.count,1,10000)},(_,i)=>String(i+1)):lines(c.names);const awards=lines(c.prizeText);if(names.length>10000||awards.length>10000)throw Error('Maximum 10,000 participant or prize entries per session.');const pool=arranged(names,c.order).map((name,id)=>WinnerVisuals.decorate({name,id}));const prizes=arranged(awards,c.order).map((name,id)=>WinnerVisuals.decorate({name,id}));const goal=c.type==='dual'?prizes.length:integer(c.target,1,10000);if(!pool.length)throw Error('Add at least one participant.');if(!goal)throw Error('Add at least one prize.');if(!c.repeat&&goal>pool.length)throw Error('Winner target exceeds participants. Add entries, reduce the target, or allow repeat winners.');return {c,pool,prizes,goal,history:[],round:1,roundStart:0,roundLimits:{},pending:null}}
function validSequence(v){return ['both','participant','prize'].includes(v)?v:'both'}
function sequence(){return validSequence(state.c.dualSequence)}
function pending(){return state.c.type==='dual'?state.pending||null:null}
function nextSide(){const p=pending();return p?(p.entry?'prize':'participant'):sequence()}
function sideLabel(s){return drawSideWord(s)}
let revealRecord=null, revealGroup=null, activeDrawSide=null, drawPhase='idle';
function awaitingReveal(record){return record===revealRecord||!!revealGroup?.has(record)}
let state,busy=false,roundPage=0,histPage=0,viewedRound=null,lastRenderedState=null,lastError='',scene=null,W=1,H=1,dpr=1,theme={ink:'#fff',arena:'#111b2a',muted:'#aab9cc',accent:'#ffd36b'},renderQueued=false;
function restore(){const saved=storage.get(KEY);if(saved?.state?.c&&Array.isArray(saved.state.history)&&Array.isArray(saved.state.pool)&&Array.isArray(saved.state.prizes)){state=saved.state;state.c.dualSequence=validSequence(state.c.dualSequence);state.pending=state.pending||null;state.roundLimits=historicalLimits(state);fill(state.c,ruleFields);fill(saved.audio,audioFields);return}const old=storage.get('eventlive_raffle_v1');if(old?.state?.c){try{const c={...config(),...old.state.c};if(c.mode==='slot'||!['wheel','ball','duck','line','circle'].includes(c.mode))c.mode='ball';const s=old.state,starts=(s.rounds||[]).map(r=>r.length).filter(Number.isInteger);let r=0;const history=s.history.map((x,i)=>{while(r+1<starts.length&&i>=starts[r+1])r++;return {...x,round:r+1}});state={c,pool:s.pool,prizes:s.prizes,goal:s.goal,history,round:Math.max(1,starts.length),roundStart:starts.at(-1)||0};fill(c,ruleFields);fill(old.config,['voice']);const v=localStorage.getItem('event_volume');if(v!==null)$('volume').value=v;return}catch(e){console.warn('Previous session could not be restored',e)}}state=emptySession();fill(state.c,ruleFields)}
function save(){if(!storage.set(KEY,{state,audio:audioConfig()}))lastError='Local storage unavailable. Export results before leaving.'}
function remaining(){return Math.max(0,Math.min(state.goal-state.history.length,state.c.repeat?Infinity:state.pool.length,state.c.type==='dual'?state.prizes.length:Infinity))}

function isBatchMode(c=state.c){return c.type!=='dual'&&['duck','circle'].includes(c.mode)}
function capacity(){
 if(isEmpty())return 0;
 const drawn=roundEntries().length,field=isBatchMode()?state.pool.length+(state.c.repeat?0:drawn):Infinity;
 return Math.max(drawn,Math.min(integer(state.c.batch,1,10000),state.goal-state.roundStart,field));
}
function roundTarget(){return Math.max(0,Math.min(remaining(),capacity()-roundEntries().length,state.pool.length))}
function appearanceOf(record){return WinnerVisuals.normalize(record.appearance,{entry:record.entry,mode:state.c.type==='dual'?'dual':state.c.mode})}
function hydrateSession(s){
 s.pool=s.pool.map(WinnerVisuals.decorate);s.prizes=s.prizes.map(WinnerVisuals.decorate);
 s.history=s.history.map(record=>{const r={...record,entry:WinnerVisuals.decorate(record.entry),prize:record.prize?WinnerVisuals.decorate(record.prize):null};try{r.appearance=WinnerVisuals.normalize(r.appearance,{entry:r.entry,mode:s.c.type==='dual'?'dual':s.c.mode})}catch{r.appearance=WinnerVisuals.normalize(null,{entry:r.entry,mode:s.c.type==='dual'?'dual':s.c.mode})}return r;});
 if(s.pending?.entry)s.pending.entry=s.pool.find(e=>e.id===s.pending.entry.id)||WinnerVisuals.decorate(s.pending.entry);
 if(s.pending?.prize)s.pending.prize=s.prizes.find(e=>e.id===s.pending.prize.id)||WinnerVisuals.decorate(s.pending.prize);
 return s;
}
function captureAppearance(entry,prize=null,side='participant'){
 const list=side==='prize'?state.prizes:state.pool,index=list.findIndex(e=>e.id===entry.id),pi=prize?state.prizes.findIndex(e=>e.id===prize.id):-1;
 return WinnerVisuals.capture(scene,entry,prize,{mode:state.c.type==='dual'?'dual':state.c.mode,wheelColor:palette[Math.max(0,index)%palette.length],prizeColor:pi>=0?palette[pi%palette.length]:null});
}
function showWinnerDetail(record){
 const a=appearanceOf(record),arts=[WinnerVisuals.element(record.entry.name,a)];
 if(record.prize)arts.push(WinnerVisuals.element(record.prize.name,{...a,color:a.prizeColor||a.color,colorIndex:a.prizeColorIndex||0},{caption:'PRIZE'}));
 $('detailVisual').replaceChildren(...arts);$('detailName').textContent=record.entry.name;$('detailPrize').textContent=record.prize?'Prize · '+record.prize.name:'';openDialog('detailDialog');
}

function historicalLimits(s){const limits={};for(const x of s.history)if(x.round<s.round)limits[x.round]=(limits[x.round]||0)+1;return limits}
function roundEntries(){return state.history.slice(state.roundStart)}
function completeRound(){return roundEntries().length>=capacity()||!remaining()}
function slotsPerPage(){return 10}
function updateSetup(){const c=config(),names=lines(c.names),n=c.kind==='number'?(Number(c.count)>0?integer(c.count,1,10000):0):names.length;$('numberBox').hidden=c.kind!=='number';$('nameBox').hidden=c.kind==='number';$('prizes').hidden=c.type!=='dual';$('sequenceBox').hidden=c.type!=='dual';$('target').disabled=c.type==='dual';$('target').parentElement.hidden=c.type==='dual';$('targetAuto').hidden=c.type!=='dual';$('targetAuto').textContent=lines(c.prizeText).length+' prizes';for(const b of document.querySelectorAll('[data-step=target]'))b.disabled=c.type==='dual';$('targetHint').textContent=c.type==='dual'?`Automatic: ${lines(c.prizeText).length} prizes.`:'Total winners across all rounds.';$('mode').disabled=c.type==='dual';$('modeChooser').hidden=c.type==='dual';for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===c.mode));$('modeHint').textContent=c.mode==='duck'?'One start, one shared river. The first N finishers complete the round. All ducks start level at the left line.':c.mode==='line'?'Suspended entries swing, ropes are cut and released entries fall. The final attached entry wins. Up to 24 featured from the full eligible list.':c.mode==='circle'?'The whole ring rotates clockwise. Its opening stays the same size from start to finish. Real collisions decide the last N survivors in one round.':'Every eligible entry has an equal chance.';$('info').textContent=`${n.toLocaleString()} participants${c.kind==='name'?' · '+(names.length-new Set(names).size)+' duplicate labels':''}${c.type==='dual'?' · '+lines(c.prizeText).length+' prizes (automatic winner target)':''}`;const physical=c.type==='single'&&c.mode==='circle';$('durationLabel').textContent=physical?'Finish condition':'Animation duration (seconds)';$('duration').hidden=physical;$('duration').disabled=physical;$('circleFinish').hidden=!physical;$('durationNote').hidden=!physical;$('circleFinish').textContent='Last '+(Number(c.batch)||1)+' inside win';if(physical&&(!Number.isInteger(Number($('duration').value))||Number($('duration').value)<1||Number($('duration').value)>30))$('duration').value='12';updateSequenceLabels(c);updateAudioLabels()}
const modeNames={wheel:'Wheel of Names',ball:'Bingo Ball Draw',duck:'Duck Race',line:'Cut the Rope',circle:'Last Ball Standing'};
function abbreviate(s,n=12){return s.length<=n?s:s.slice(0,n-1)+'…'}
function shortBall(s){if(s.length<=7)return s;const w=s.trim().split(/\s+/);return w.length>1?w.map(x=>x[0]).join('').slice(0,5):abbreviate(s,7)}
function latest(){return state.history.at(-1)}
function renderResult(){const x=roundEntries().filter(r=>!awaitingReveal(r)).at(-1),p=pending();$('dualStep').hidden=state.c.type!=='dual';$('dualStep').textContent=state.c.type==='dual'?(sequence()==='both'?'Both wheels':p?'Step 2 / 2':'Step 1 / 2'):'';if(p){$('resultLabel').textContent=busy?'DRAW IN PROGRESS':p.entry?participantWord().toUpperCase()+' SELECTED':'PRIZE SELECTED';$('result').textContent=p.entry?.name||p.prize?.name;$('resultPrize').hidden=false;$('resultPrize').textContent='Next: draw '+drawSideWord(p.entry?'prize':'participant').toLowerCase();$('roundStatus').textContent=`Round ${state.round}`;fitResult();return}$('resultLabel').textContent=busy?'DRAW IN PROGRESS':x?'LATEST WINNER':isEmpty()?'GET STARTED':'READY TO DRAW';$('result').textContent=x?x.entry.name:isEmpty()?'Your next event':'Good luck, everyone!';$('resultPrize').hidden=!x?.prize;$('resultPrize').textContent=x?.prize?'Prize · '+x.prize.name:'';$('roundStatus').textContent=`Round ${state.round}`;fitResult()}
function fitResult(){for(const [id,max,min] of [['result',Math.min(38,Math.max(17,innerWidth*.038)),12],['resultPrize',Math.min(23,Math.max(12,innerWidth*.023)),10]]){let el=$(id);if(el.hidden)continue;el.style.fontSize=max+'px';const maxHeight=innerWidth>=850&&innerHeight>=540?Math.max(48,$('resultBar').clientHeight*.35):innerHeight<530?32:innerHeight<720?49:76;let n=max;while(el.offsetHeight>maxHeight&&n>min)el.style.fontSize=(--n)+'px'}}

function renderRound(){
 const view=Math.max(1,Math.min(state.round,viewedRound??state.round));
 const current=view===state.round;
 // Browsing a past round changes only the presentation, never the active draw.
 const r=current?roundEntries().filter(x=>!awaitingReveal(x)):state.history.filter(x=>Number(x.round||1)===view);
 const cap=current?capacity():Math.max(r.length,Number(state.roundLimits?.[view])||0);
 const size=slotsPerPage(),pages=Math.max(1,Math.ceil(cap/size));
 roundPage=Math.min(Math.max(0,roundPage),pages-1);
 const count=Math.min(size,Math.max(0,cap-roundPage*size)),box=$('roundBalls'),panel=$('roundSection');
 // Seven to ten visible entries use horizontal artwork + readable name cards.
 // Pages are only created once a round exceeds ten entries.
 // Gallery sizing follows the available room; ten awards per page, with
 // original colored 3-D winner art. A broad bottom gallery replaces tiny
 // sidebar mini-cards for groups of seven to ten.
 const wide=count>=7;
 panel.classList.remove('is-ten');
 panel.classList.add('is-auto-fit');
 panel.dataset.winnerCount=String(count);
 $('stage').classList.toggle('has-ten-winners',wide);
 $('stage').classList.toggle('is-winners-wide',wide);
 box.style.setProperty('--cols',Math.max(1,Math.min(5,count)));
 const fragment=document.createDocumentFragment();
 for(let i=0;i<count;i++){
  const k=roundPage*size+i,record=r[k],el=document.createElement(record?'button':'div');el.className='winner '+(record?'filled':'empty');el.dataset.slot=String(k);
  const a=record?appearanceOf(record):WinnerVisuals.normalize({mode:state.c.type==='dual'?'dual':state.c.mode,color:'#627084',colorIndex:0});
  el.dataset.mode=a.mode;el.dataset.color=a.color;
  if(record){el.type='button';el.title=record.entry.name+(record.prize?' — '+record.prize.name:'');el.setAttribute('aria-label',`Round ${view} winner ${k+1}: ${el.title}`);el.onclick=()=>showWinnerDetail(record);}
  el.append(WinnerVisuals.element(record?record.entry.name:String(k+1),a,{placeholder:!record}));
  const name=document.createElement('span');name.className='name';name.textContent=record?record.entry.name:'Pending';el.append(name);
  if(record?.rank){const rank=document.createElement('span');rank.className='finish-rank';rank.textContent='FINISH #'+record.rank;el.append(rank);}
  if(record?.prize){const prize=document.createElement('span');prize.className='prize';prize.style.setProperty('--prize-color',a.prizeColor||a.color);prize.textContent='Prize · '+record.prize.name;el.append(prize);}
  fragment.append(el);
 }
 if(!count){const note=document.createElement('p');note.className='round-empty';note.textContent='Winning entries will appear here.';fragment.append(note);}
 box.replaceChildren(fragment);
 $('roundHeading').textContent=`Round ${view} winners`;
 $('roundCount').textContent=`${r.length} / ${cap}`;
 $('roundSeen').hidden=current;
 $('roundHistoryNav').hidden=state.round<2;
 $('viewedRoundStatus').textContent=`${view} / ${state.round}`;
 $('previousRound').disabled=view<=1;
 $('followingRound').disabled=view>=state.round;
 $('roundPager').hidden=pages<=1;$('roundPageLabel').textContent=`${roundPage+1} / ${pages}`;
 $('prevRoundPage').disabled=roundPage===0;$('nextRoundPage').disabled=roundPage>=pages-1;
 fitCards();
 fitWinnerGallery();
}

// Fit the largest possible circular art and its full-size label within
// the actual gallery, not a fixed 6/10 card size. No changes to result IDs,
// colors, artwork engine, winner selection or saved records.
function fitWinnerGallery(){
 const panel=$('roundSection'),host=$('roundBalls');
 if(!panel?.classList.contains('is-auto-fit'))return;
 const count=host.children.length;
 if(!count||host.querySelector('.round-empty'))return;
 const width=host.clientWidth||panel.clientWidth;
 const height=host.clientHeight||Math.max(100,panel.clientHeight-45);
 if(width<1||height<1)return;
 let best=null;
 for(let cols=1;cols<=Math.min(count,5);cols++){
   const rows=Math.ceil(count/cols),gap=width<480?5:width<700?7:10;
   const cellW=(width-gap*(cols-1))/cols,cellH=(height-gap*(rows-1))/rows;
   const showPrize=Boolean(host.querySelector('.winner .prize'));
   const font=Math.max(10,Math.min(19,cellW*.14,cellH*.21));
   const labelSpace=showPrize?font*3.3+7:font*2.30+6;
   const art=Math.max(0,Math.min(255,cellW-3,(cellH-labelSpace)*10/9));
   const score=art-(cols*rows-count)*.85;
   if(!best||score>best.score+.1)best={cols,rows,gap,font,art,score};
 }
 // Four people read better as a true 2 x 2 arrangement, especially
 // on phones where a single narrow row wastes half the gallery height.
 if(count===4 && best.cols!==2){
   const cols=2,rows=2,gap=width<480?5:10;
   const cellW=(width-gap)/2,cellH=(height-gap)/2;
   const font=Math.max(11,Math.min(19,cellW*.14,cellH*.19));
   const showPrize=Boolean(host.querySelector('.winner .prize'));
   const labelSpace=showPrize?font*3.3+7:font*2.3+6;
   best={cols,rows,gap,font,art:Math.max(22,Math.min(255,cellW-3,(cellH-labelSpace)*10/9))};
 }
 const {cols,rows,gap}=best;
 const labelFont=best.font,art=Math.max(22,best.art);
 // Center the last incomplete row without altering winner order.
 for(const card of host.querySelectorAll('.winner'))card.style.gridColumnStart='';
 const tail=count%cols;
 if(tail>0 && count>cols){
   const first=host.children[count-tail];
   if(first)first.style.gridColumnStart=String(Math.floor((cols-tail)/2)+1);
 }
 host.style.setProperty('--winner-cols',String(cols));
 host.style.setProperty('--winner-rows',String(rows));
 host.style.setProperty('--winner-gap',gap+'px');
 host.style.setProperty('--winner-art-size',Math.floor(art)+'px');
 host.style.setProperty('--winner-label-size',labelFont.toFixed(1)+'px');
 panel.dataset.layout=cols+'x'+rows;
}

function fitCards(){
 for(const el of document.querySelectorAll('.winner .name,.winner .prize')){el.style.fontSize='';el.style.display='';el.style.webkitBoxOrient='';el.style.webkitLineClamp='';el.style.overflow='';}
}

function render(){
 // Loading/replacing a session returns the viewer to the newest round.
 if(lastRenderedState!==state){lastRenderedState=state;viewedRound=null;}
 const c=state.c,r=roundEntries(),left=remaining(),done=completeRound(),dual=c.type==='dual',batch=isBatchMode();
 $('emptyStage').hidden=!isEmpty();$('stage').classList.toggle('unconfigured',isEmpty());$('stage').classList.toggle('is-ball',!dual&&c.mode==='ball');$('stage').classList.toggle('is-batch',batch);
 const title=c.eventName?.trim()||(isEmpty()?'New raffle':'Live Raffle');
 $('eventHeading').textContent=title;$('presentationName').textContent=title;$('presentationName').title=title;
 $('eventPurpose').textContent=c.purpose?.trim()||'Your next lucky winner awaits.';$('presentationPurpose').textContent=c.purpose?.trim()||'';
 $('modeLabel').textContent=(dual?'DUAL RAFFLE':modeNames[c.mode]||'RAFFLE').toUpperCase();$('eligibleStat').textContent=state.pool.length.toLocaleString();
 $('awardedStat').textContent=`${state.history.length-(revealRecord?1:0)-(revealGroup?.size||0)} / ${state.goal}`;
 const start=batch?(c.mode==='duck'?`START RACE · FIRST ${roundTarget()} WIN`:`START SURVIVAL · LAST ${roundTarget()} WIN`):`Draw winner #${r.length+1}`;
 $('draw').textContent=busy?(drawPhase==='revealing'?'WINNER REVEAL':dual?dualButtonLabel(true):c.mode==='duck'?'RACE IN PROGRESS…':c.mode==='circle'?'SURVIVAL IN PROGRESS…':'DRAWING…'):isEmpty()?'Set up raffle':!left?'Raffle complete':done?(batch?'START NEXT ROUND':'Start next round'):dual?dualButtonLabel(false):start;
 $('draw').disabled=busy||(!left&&!isEmpty());
 for(const id of ['newRaffle','editParticipants','editTargets','toggleSetup','toggleHistory','toggleFiles'])$(id).disabled=busy;
 $('autoDraw').hidden=batch;$('autoDraw').textContent='Auto round';$('autoDraw').disabled=busy||done||!left;
 $('undo').disabled=busy||(!state.history.length&&!pending());$('undo').textContent=pending()?'↶ Cancel selection':state.history.at(-1)?.runId?'↶ Undo round':'↶ Undo';
 $('arenaTag').textContent=busy?'LIVE DRAW':isEmpty()?'NEW RAFFLE':!left?'COMPLETE':done?'ROUND COMPLETE':r.length?'WINNERS SAVED':'READY';
 $('circleLiveStatus').hidden=isEmpty()||dual||c.mode!=='circle';
 if(!busy)$('circleLiveStatus').textContent=done?`${r.length} survivors saved`:`${state.pool.length.toLocaleString()} balls · last ${roundTarget()} win`;
 $('status').textContent=lastError||(isEmpty()?'No raffle configured · choose Setup to begin':busy?'Round in progress · please wait':!left?'All available winners awarded':done?'Round complete · start the next round when ready':dual?(pending()?'Selection locked · next: '+drawSideWord(nextSide()).toLowerCase():sequence()==='both'?'One click draws '+participantWord().toLowerCase()+' + prize':drawSideWord(nextSide())+' first · two manual steps'):batch?(c.mode==='duck'?`One race · first ${roundTarget()} finishers win`:`One survival game · last ${roundTarget()} inside win`):'Manual draw · one click, one winner');
 syncDualUI();renderResult();renderRound();syncRaceTools();
}
function openDialog(id){const d=$(id);if(!d.open)d.showModal()}
function closeDialog(id){if($(id).open)$(id).close()}
function showSetupTab(tab){if(tab!=='audio')stopPreview();const mapping={entries:'panelEntries',rules:'panelRules',audio:'panelAudio'};for(const [k,id] of Object.entries(mapping))$(id).hidden=k!==tab;for(const b of document.querySelectorAll('[data-setup-tab]'))b.setAttribute('aria-selected',String(b.dataset.setupTab===tab));$('setupDialog').querySelector('.dialog-body').scrollTop=0}
function openSetup(focus){if(busy)return;fill(state.c,ruleFields);$('setupError').textContent='';$('setupNotice').textContent=isEmpty()?'Start with a clean slate. Set the participant list and winner targets.':pending()?'A dual selection is locked. Cancel or finish it before editing participants or draw rules.':state.history.length?`${state.history.length} ${state.history.length===1?'winner':'winners'} already saved. Changes keep past results. Awarded entries must remain in the list.`:'Edit any setting below. Changes take effect when you save.';$('apply').textContent=isEmpty()?'Create raffle':'Save changes';updateSetup();showSetupTab(focus==='batch'||focus==='target'?'rules':'entries');openDialog('setupDialog');const body=$('setupDialog').querySelector('.dialog-body');body.scrollTop=0;if(focus)requestAnimationFrame(()=>{$(focus).focus({preventScroll:true});$(focus).scrollIntoView({block:'nearest',behavior:'instant'})})}
async function freshRaffle() {
 if (busy) return;
 if (!isEmpty() && !await EventUI.confirm({
  title:'Start a new raffle?',
  message:'This clears the current event, participants, prizes and winner history.',
  note:'Saved presets and exported files stay available. You can load them again anytime.',
  accept:'Start fresh', cancel:'Keep this raffle'
 })) return;
 if (busy) return;
 RaffleAudio.stopAll(); EventUI.dismissReveal(); revealRecord=null;drawPhase='idle';activeDrawSide=null;
 state=emptySession(); roundPage=histPage=0; viewedRound=null; lastError='';
 fill(state.c,ruleFields); closeDialog('setupDialog'); save(); render(); preview(); openSetup();
}
function keepHistory(c){const next=makeSession(c);if(!state.history.length&&!pending())return next;const old=state.c,changes=ruleFields.filter(k=>!(k==='target'&&c.type==='dual')&&String(old[k]??'')!==String(c[k]??''));if(pending()){if(changes.some(k=>!['eventName','purpose','duration'].includes(k)))throw Error('Finish or cancel the pending dual selection before changing entries or draw rules.');return {...state,c:{...old,eventName:c.eventName,purpose:c.purpose,duration:c.duration}}}if(c.type!==old.type||c.repeat!==old.repeat)throw Error('Changing raffle type or repeat-winner rules requires New Raffle. Existing results have been preserved.');if(next.goal<state.history.length)throw Error('Overall winner target cannot be less than the '+state.history.length+' winners already awarded.');
 const sameRoster=['kind','count','names','order'].every(k=>String(old[k])===String(c[k]));const samePrizes=['prizeText','order'].every(k=>String(old[k])===String(c[k]));
 const full=(pool,items)=>[...new Map([...pool,...items].map(x=>[x.id,x])).values()].sort((a,b)=>a.id-b.id);
 if(sameRoster)next.pool=full(state.pool,state.history.map(r=>r.entry));if(samePrizes)next.prizes=full(state.prizes,state.history.map(r=>r.prize).filter(Boolean));
 const match=(available,label)=>{const byName=new Map(),seen=new Map();for(const x of available){if(!byName.has(x.name))byName.set(x.name,[]);byName.get(x.name).push(x)}return oldItem=>{if(seen.has(oldItem.id))return seen.get(oldItem.id);const x=byName.get(oldItem.name)?.shift();if(!x)throw Error('Keep already awarded '+label+' "'+oldItem.name+'" in the setup, or use New Raffle.');seen.set(oldItem.id,x);return x}};
 const exact=(a)=>{const ids=new Map(a.map(x=>[x.id,x]));return x=>ids.get(x.id)};const matchEntry=sameRoster?exact(next.pool):match(next.pool,'participant'),matchPrize=samePrizes?exact(next.prizes):match(next.prizes,'prize');const history=state.history.map(r=>({...r,entry:matchEntry(r.entry),prize:r.prize?matchPrize(r.prize):null}));const used=new Set(history.map(r=>r.entry.id)),usedPrizes=new Set(history.filter(r=>r.prize).map(r=>r.prize.id));const pool=c.repeat?next.pool:next.pool.filter(x=>!used.has(x.id)),prizes=next.prizes.filter(x=>!usedPrizes.has(x.id));
 if(sameRoster){const byId=new Map(pool.map(x=>[x.id,x]));const keep=state.pool.map(x=>byId.get(x.id)).filter(Boolean);if(keep.length===pool.length)pool.splice(0,pool.length,...keep)}if(samePrizes){const byId=new Map(prizes.map(x=>[x.id,x]));const keep=state.prizes.map(x=>byId.get(x.id)).filter(Boolean);if(keep.length===prizes.length)prizes.splice(0,prizes.length,...keep)}
 for(const r of history){r.poolIndex=Math.max(0,Math.min(r.poolIndex,next.pool.length-1));r.prizeIndex=r.prize?Math.max(0,Math.min(r.prizeIndex,next.prizes.length-1)):-1}return {...next,pool,prizes,history,round:state.round,roundStart:state.roundStart,roundLimits:historicalLimits(state),pending:null}}
function applySetup(){if(busy)return;try{const next=keepHistory(config());state=next;roundPage=Math.floor(Math.max(0,roundEntries().length-1)/slotsPerPage());lastError='';stopPreview();closeDialog('setupDialog');save();render();preview()}catch(e){$('setupError').textContent=e.message;if(/Winners per round|Overall winner target|Animation duration|Winner target|repeat-winner rules/i.test(e.message))showSetupTab('rules');else if(/Total numbers|participant|prize|raffle type/i.test(e.message))showSetupTab('entries')}}
function nextRound(){if(busy||!remaining()||!completeRound())return;state.roundLimits=historicalLimits(state);state.roundLimits[state.round]=roundEntries().length;state.round++;state.roundStart=state.history.length;roundPage=0;viewedRound=null;lastError='';save();render();preview()}

function undo(){
 if(busy)return;
 if(pending()){state.pending=null;lastError='Selection cancelled. Both entries remain eligible.';save();render();preview();return;}
 if(!state.history.length)return;
 const last=state.history.at(-1),removed=[];
 if(last.runId){while(state.history.at(-1)?.runId===last.runId)removed.push(state.history.pop());}
 else removed.push(state.history.pop());
 if(!state.c.repeat){
  const restoring=last.runId?[...removed].sort((a,b)=>a.poolIndex-b.poolIndex):removed;
  for(const x of restoring)state.pool.splice(Math.min(x.poolIndex??state.pool.length,state.pool.length),0,x.entry);
 }
 for(const x of removed)if(x.prize)state.prizes.splice(Math.min(x.prizeIndex??state.prizes.length,state.prizes.length),0,x.prize);
 state.round=last.round||1;if(state.roundLimits)for(const key of Object.keys(state.roundLimits))if(Number(key)>=state.round)delete state.roundLimits[key];
 state.roundStart=state.history.findIndex(r=>(r.round||1)===state.round);if(state.roundStart<0)state.roundStart=state.history.length;
 roundPage=Math.floor(Math.max(0,roundEntries().length-1)/slotsPerPage());lastError=last.runId?'Round undone. All its winners are eligible again.':'';save();render();preview();
}
// Cached wheel bitmaps: slices and labels are painted once per draw, not per frame.
function getTheme(){const s=getComputedStyle(document.body);theme={ink:s.getPropertyValue('--ink').trim(),arena:s.getPropertyValue('--arena').trim(),muted:s.getPropertyValue('--muted').trim(),accent:s.getPropertyValue('--accent').trim()}}
function fitText(c,s,max,size,min=5){c.font=`800 ${size}px system-ui`;while(c.measureText(s).width>max&&size>min)c.font=`800 ${--size}px system-ui`;return size}
function wrapText(c,s,max){let out=[],line='';for(const word of s.split(/\s+/)){if(c.measureText(word).width>max){if(line){out.push(line);line=''}let chunk='';for(const ch of word){if(chunk&&c.measureText(chunk+ch).width>max){out.push(chunk);chunk=''}chunk+=ch}line=chunk;continue}if(line&&c.measureText(line+' '+word).width>max){out.push(line);line=word}else line+=(line?' ':'')+word}if(line)out.push(line);return out}
function text(s,x,y,size=20,color=theme.ink,max=Infinity){ctx.fillStyle=color;ctx.font=`750 ${Math.max(5,size)}px system-ui`;ctx.textAlign='center';ctx.textBaseline='middle';if(Number.isFinite(max))ctx.fillText(String(s),x,y,Math.max(1,max));else ctx.fillText(String(s),x,y)}
function circle(c,x,y,r,fill){c.beginPath();c.arc(x,y,Math.max(.1,r),0,TAU);c.fillStyle=fill;c.fill()}
function wheelBitmap(a){const d=1536,cv=document.createElement('canvas');cv.width=cv.height=d;const c=cv.getContext('2d'),r=d/2-8,step=TAU/Math.max(1,a.length);if(!a.length){circle(c,d/2,d/2,r,'#435267');return cv}c.translate(d/2,d/2);for(let i=0;i<a.length;i++){const t=i*step;c.beginPath();c.moveTo(0,0);c.arc(0,0,r,t,t+step+.00012);c.closePath();c.fillStyle=palette[i%palette.length];c.fill();if(a.length<=160){c.strokeStyle='rgba(255,255,255,.24)';c.lineWidth=1.4;c.stroke()}if(a.length<=160){c.save();const mid=t+step/2;c.rotate(mid);const size=Math.min(85,Math.max(9,step*r*.70));c.font=`800 ${size}px system-ui`;c.fillStyle='#fff';const flip=Math.cos(mid)<0;c.textAlign=flip?'left':'right';c.textBaseline='middle';const label=a[i].name;let shown=label;while(shown.length>1&&c.measureText(shown).width>r*.69)shown=shown.slice(0,-1);if(shown!==label)shown=shown.slice(0,-1)+'…';if(flip)c.rotate(Math.PI);c.fillText(shown,(flip?-1:1)*r*.92,0);c.restore()}}c.strokeStyle='#e5c47c';c.lineWidth=13;c.beginPath();c.arc(0,0,r,0,TAU);c.stroke();return cv}
function drawWheel(bitmap,x,y,r,angle,caption){if(r<5)return;ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.drawImage(bitmap,-r,-r,2*r,2*r);ctx.restore();const hub=Math.max(7,r*.10);circle(ctx,x,y,hub,'#d4ad59');circle(ctx,x,y,hub*.79,'#fff4d5');circle(ctx,x,y,hub*.40,'#a47d37');ctx.fillStyle='#fff4d5';ctx.beginPath();ctx.moveTo(x-r*.075,y-r-6);ctx.lineTo(x+r*.075,y-r-6);ctx.lineTo(x,y-r+Math.max(7,r*.10));ctx.closePath();ctx.fill();ctx.strokeStyle='#a47d37';ctx.lineWidth=1.2;ctx.stroke();if(caption)text(caption,x,y+r+Math.min(13,r*.1+3),Math.min(14,Math.max(8,r*.1)),theme.muted,r*2)}
function wheelLayout(dual){const pad=12,usableH=Math.max(1,H-(dual?48:30)),usableW=Math.max(1,W-2*pad);if(!dual){const r=Math.max(1,Math.min(usableW/2,usableH/2));return [{x:W/2,y:H/2,r}] }const vertical=W/H<1.02;const r=Math.max(1,Math.min(vertical?usableW/2:usableW/4,vertical?Math.max(1,H-72)/4:usableH/2));return vertical?[{x:W/2,y:H/4-1,r},{x:W/2,y:H*3/4-1,r}]:[{x:W/4,y:H/2-4,r},{x:W*3/4,y:H/2-4,r}]}
function endAngle(a,w){return -Math.PI/2-(a.findIndex(x=>x.id===w.id)+.5)*TAU/a.length}
function ballDraw(name,t=1,color=scene?.winner?.color||'#ffd460'){
 const value=String(name),numeric=/^\d+$/.test(value);
 const r=Math.max(2,Math.min(W*.45,H*.44)),x=W/2,y=H/2,faceRadius=r*.76;
 ctx.fillStyle='#0002';ctx.beginPath();ctx.ellipse(x,Math.min(H-3,y+r*.98),r*.76,Math.max(1,r*.065),0,0,TAU);ctx.fill();
 const g=ctx.createRadialGradient(x-r*.36,y-r*.40,0,x,y,r);
 g.addColorStop(0,'#fffdf6');g.addColorStop(.26,color);g.addColorStop(.72,color);g.addColorStop(1,'#34445a');
 circle(ctx,x,y,r,g);circle(ctx,x,y,faceRadius,'#fffdf6');
 ctx.strokeStyle=color;ctx.lineWidth=Math.max(1,r*.012);ctx.beginPath();ctx.arc(x,y,faceRadius,0,TAU);ctx.stroke();
 // Safe rectangles stay inside the circular white face at every screen size.
 const maxWidth=faceRadius*2*(numeric?.86:.68),maxHeight=faceRadius*2*(numeric?.50:.68);
 const layout=size=>{
  ctx.font=`900 ${size}px system-ui`;
  const rows=numeric?[value]:wrapText(ctx,value,maxWidth),metrics=rows.map(row=>ctx.measureText(row));
  const width=Math.max(0,...metrics.map(m=>m.width));
  const height=numeric?(metrics[0]?.actualBoundingBoxAscent||size*.75)+(metrics[0]?.actualBoundingBoxDescent||size*.04):rows.length*size*1.06;
  return {rows,metrics,width,height};
 };
 let low=6,high=Math.max(6,faceRadius*2*1.2),size=6,block=layout(6);
 for(let i=0;i<15;i++){
  const candidate=(low+high)/2,test=layout(candidate);
  if(test.width<=maxWidth&&test.height<=maxHeight){size=candidate;block=test;low=candidate}else high=candidate;
 }
 size=Math.floor(size);block=layout(size);
 const maxLines=Math.max(1,Math.floor(maxHeight/(size*1.06)));
 let rows=block.rows;
 if(!numeric&&rows.length>maxLines){rows=rows.slice(0,maxLines);let last=rows.at(-1);while(last.length&&ctx.measureText(last+'…').width>maxWidth)last=last.slice(0,-1);rows[rows.length-1]=last+'…'}
 ctx.fillStyle='#18273a';ctx.font=`900 ${size}px system-ui`;ctx.textAlign='center';ctx.textBaseline='alphabetic';
 rows.forEach((row,i)=>{const m=ctx.measureText(row),ascent=m.actualBoundingBoxAscent||size*.75,descent=m.actualBoundingBoxDescent||size*.04;ctx.fillText(row,x,y+(i-(rows.length-1)/2)*size*1.06+(ascent-descent)/2,maxWidth)});
 return {x,y,radius:r,faceRadius,numeric,fontSize:size,rows,maxWidth,maxHeight,label:value};
}
// A drawing error must never leave an empty black canvas with no explanation.
// Retain the rest of the page and show a useful, readable recovery screen.
const canvasDrawWarnings = new Set();
function paintFallback(sc,error){
 const mode=sc?.mode||'raffle',message=error?.message||String(error);
 const key=mode+':'+message;
 if(!canvasDrawWarnings.has(key)){console.error('[Raffle] '+mode+' drawing failed:',error);canvasDrawWarnings.add(key)}
 try{
  ctx.setTransform(dpr,0,0,dpr,0,0);
  const bg=ctx.createLinearGradient(0,0,W,H);bg.addColorStop(0,'#16334a');bg.addColorStop(1,'#10243c');
  ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillStyle='#ffe3a0';ctx.font='800 '+Math.max(17,Math.min(27,W*.032))+'px system-ui';
  ctx.fillText('Game animation needs refreshing',W/2,H*.40,Math.max(20,W-32));
  ctx.fillStyle='#d1e1f2';ctx.font='650 '+Math.max(11,Math.min(16,W*.02))+'px system-ui';
  ctx.fillText('Replace the matching raffle scripts from the V22 patch.',W/2,H*.52,Math.max(20,W-32));
  const note=document.getElementById('status');if(note)note.textContent='Animation could not render: '+message;
 }catch(fallbackError){console.warn('[Raffle] Could not draw recovery message',fallbackError)}
}
function paint(sc=scene){
 try{
  if(sc?.mode==='dual'){drawDualScene(sc);return}
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle=theme.arena;ctx.fillRect(0,0,W,H);
  if(!sc||W<2||H<2)return;
  const t=sc.t??0;
  if(sc.mode==='wheel'||sc.mode==='dual'){
   const layouts=wheelLayout(sc.mode==='dual');
   layouts.forEach((p,i)=>{const a=sc.angles[i]||0;drawWheel(sc.bitmaps[i],p.x,p.y,p.r,a,sc.mode==='dual'?(i?'PRIZE':'PARTICIPANT'):'')});
   if(sc.poolCount>160&&sc.mode==='wheel')text(`${sc.poolCount.toLocaleString()} entries · full pool included`,W/2,H-6,9,theme.muted,W-10);
  }else if(sc.mode==='ball'){
   if(sc.ballRevealed)sc.resultLayout=ballDraw(sc.display||sc.winner?.name||'?',1,sc.resultAppearance?.color||sc.winner?.color);
   else drawBallMachine(sc,t);
  }else if(sc.mode==='duck'){raceDraw(sc,t);window.DuckCameraUI?.sync(sc)}
  else if(sc.mode==='line'){
   // Cut the Rope is drawn by the same frame renderer at rest, during the cut,
   // and after a resize. No automatic timer is required to show ready cards.
   if(!window.RaffleRope||typeof window.drawLineScene!=='function')throw Error('Cut the Rope module is missing');
   lineDraw(sc,t);
  }else circleDraw(sc,t);
 }catch(error){paintFallback(sc,error)}
}
function resize(){const rect=$('arenaWrap').getBoundingClientRect();W=Math.max(1,rect.width-2);H=Math.max(1,rect.height-2);dpr=Math.min(devicePixelRatio||1,1.75);const w=Math.max(1,Math.round(W*dpr)),h=Math.max(1,Math.round(H*dpr));if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}paint();fitDualValues();fitCards();EventUI.fitReveal()}
function samples(pool,winner,mode){if(mode==='duck'||mode==='circle')return [...pool];const max=gameLimits[mode]||24;const others=pool.filter(x=>x.id!==winner?.id);return shuffle([...(winner?[winner]:[]),...shuffle(others).slice(0,max-(winner?1:0))])}
function newScene(winner=null,prize=null,options={}){
 const c=state.c,mode=c.type==='dual'?'dual':c.mode;
 const sc={mode,t:0,durationSeconds:integer(c.duration,1,30),winner:mode==='circle'?null:winner,poolCount:state.pool.length,winnerTarget:options.winnerTarget??Math.max(1,roundTarget()),winners:options.winners||(winner?[winner]:[])};
 if(mode==='duck')sc.duckCamera=window.DuckCameraUI?.createState()||{mode:'large',follow:true,y:0};
 if(mode==='wheel'||mode==='dual'){
  sc.bitmaps=[wheelBitmap(state.pool)];sc.angles=[0];
  if(mode==='dual'){
   sc.bitmaps.push(wheelBitmap(state.prizes));sc.angles.push(0);const p=pending();
   if(p?.entry)sc.angles[0]=endAngle(state.pool,p.entry);
   if(p?.prize)sc.angles[1]=endAngle(state.prizes,p.prize);
  }
 }else if(mode==='ball'){sc.display='';sc.shown=[...state.pool];initBallMachine(sc,sc.shown,winner)}
 else if(mode==='circle'){
  sc.shown=[...state.pool];initCircleScene(sc,{seed:random(4294967295)});
 }else{sc.shown=samples(state.pool,winner,mode);gameScene(sc)}
 return sc;
}
function preview(){
 if(isEmpty()){scene=null;paint();syncRaceTools();return}
 try{
  scene=newScene();
  // The winner remains in Round Winners; the stage is always a ready drum.
  paint();syncRaceTools();
 }catch(error){
  scene={mode:state.c.mode,t:0,shown:[...state.pool],poolCount:state.pool.length};
  paintFallback(scene,error);
 }
}
function animate(winner,prize,side='both'){const old=scene;scene=newScene(winner,prize);syncRaceTools();const sc=scene,ms=integer(state.c.duration,1,30)*1000;const end=sc.mode==='dual'?[side==='prize'?null:endAngle(state.pool,winner),side==='participant'?null:endAngle(state.prizes,prize)]:sc.mode==='wheel'?[endAngle(state.pool,winner)]:[];if(sc.mode==='dual'&&old?.mode==='dual'&&pending()){if(side==='prize')sc.angles[0]=endAngle(state.pool,pending().entry);if(side==='participant')sc.angles[1]=endAngle(state.prizes,pending().prize);}const started=performance.now();return new Promise((resolve,reject)=>{function step(now){try{const t=Math.min(1,(now-started)/ms),ease=1-Math.pow(1-t,3);sc.t=t;if(end.length)sc.angles=end.map((v,i)=>v===null?sc.angles[i]:v-TAU*5*(1-ease));if(sc.mode==='ball'&&t===1)sc.display=winner.name;if(sc.mode==='duck'||sc.mode==='line'||sc.mode==='circle')sc.t=t;paint(sc);playPhysicalContacts(sc);if(t<1)requestAnimationFrame(step);else resolve()}catch(e){reject(e)}}requestAnimationFrame(step)})}
// Consume simulation events only on the active draw path. Repaints stay silent.
function playPhysicalContacts(sc){
 if(sc.mode==='ball'&&sc.ballMachine){
  const impact=RaffleBallMachine.consumeImpacts(sc.ballMachine);
  if(impact.count>0)RaffleAudio.impact(impact.strength,'lotto');
 }else if(sc.mode==='line'&&sc.ropeScene){
  for(const event of RaffleRope.consumeEvents(sc.ropeScene)){
   if(event.type==='cut')RaffleAudio.impact(event.strength,'rope-cut');
  }
 }
}
// Audio settings are live; previews and actual draws share the same mixer.
function stopPreview(){RaffleAudio.stopPreview();musicSync(false)}
function musicSync(start=false){RaffleAudio.configure(audioConfig());RaffleAudio.musicSync(start,state.c.type==='dual'?'dual':state.c.mode)}
function updateAudioLabels(){
 $('volumeOut').textContent=$('volume').value+'%';
 $('musicOut').textContent=$('musicVolume').value+'%';
 RaffleAudio.configure(audioConfig());
}
function audioPreviewOptions(){return {mode:read('type')==='dual'?'dual':read('mode'),seconds:Number(read('duration'))||6}}
function announce(x){RaffleAudio.speak(`Winner: ${x.entry.name}${x.prize?'. Prize: '+x.prize.name:''}`)}
function syncRaceTools(){
 $('arenaWrap').dataset.game=state?.c.type==='dual'?'dual':state?.c.mode||'wheel';
 window.DuckCameraUI?.sync(scene);
}
function revealTarget(slot){return $('roundBalls').querySelector(`[data-slot="${slot}"] .winner-art`)}
function commitPair(entry,prize,poolIndex,prizeIndex){
 const rec={entry,prize,poolIndex,prizeIndex,round:state.round,appearance:captureAppearance(entry,prize)};
 if(!state.c.repeat)state.pool.splice(poolIndex,1);
 if(prize)state.prizes.splice(prizeIndex,1);
 state.pending=null;state.history.push(rec);revealRecord=rec;
 viewedRound=null;roundPage=Math.floor((roundEntries().length-1)/slotsPerPage());
 // Save the selected result before presenting it, so a reload cannot lose a winner.
 save();render();return rec;
}

function commitBatch(entries,run){
 const current=new Map(state.pool.map(e=>[e.id,e])),incoming=new Set(),records=[];
 for(const selected of entries){
  if(run.committed.has(selected.id))continue;
  if(incoming.has(selected.id)||!current.has(selected.id))throw Error('Invalid repeated finisher or survivor.');
  incoming.add(selected.id);const entry=current.get(selected.id);
  records.push({entry,prize:null,poolIndex:run.indices.get(entry.id),prizeIndex:-1,round:state.round,appearance:captureAppearance(entry),runId:run.id,...(run.mode==='duck'?{rank:run.offset+run.records.length+records.length+1}:{})});
 }
 if(!records.length)return;
 for(const r of records)run.committed.add(r.entry.id);
 if(!state.c.repeat)state.pool=state.pool.filter(entry=>!incoming.has(entry.id));
 state.history.push(...records);run.records.push(...records);revealRecord=null;for(const record of records)revealGroup?.add(record);
 viewedRound=null;roundPage=Math.floor((roundEntries().length-1)/slotsPerPage());save();render();
}
function animateDuckRound(run){
 const winners=shuffle(state.pool).slice(0,run.target);
 scene=newScene(null,null,{winners,winnerTarget:run.target});const sc=scene,ms=integer(state.c.duration,1,30)*1000;
 let elapsed=0,last=performance.now();paint(sc);
 return new Promise((resolve,reject)=>{
  function frame(now){try{
   const delta=document.hidden?0:Math.min(100,Math.max(0,now-last));last=now;elapsed+=delta;sc.t=Math.min(1,elapsed/ms);paint(sc);
   commitBatch(sc.duckFinishers||[],run);
   $('status').textContent=run.records.length?`${run.records.length} / ${run.target} finished · latest: ${run.records.at(-1).entry.name}`:`One race · first ${run.target} finishers win`;
   if(sc.t>=1){if(run.records.length!==run.target)throw Error('Race did not return the full winner group.');resolve(run.records);}else requestAnimationFrame(frame);
  }catch(error){reject(error);}}
  requestAnimationFrame(frame);
 });
}
function animateCircleRound(run){
 scene=newScene(null,null,{winnerTarget:run.target});const sc=scene;let last=performance.now(),lastStatus=-1,selected=false;paint(sc);
 return new Promise((resolve,reject)=>{
  function frame(now){try{
   const seconds=document.hidden?0:Math.min(.05,Math.max(0,(now-last)/1000));last=now;CirclePhysics.step(sc.physics,seconds);
   const impact=CirclePhysics.consumeImpacts(sc.physics);if(impact?.count)RaffleAudio.impact(impact.strength,'ball');
   if(sc.physics.resolved&&!selected){selected=true;sc.winners=[...sc.physics.winners];sc.winner=sc.winners.length===1?sc.winners[0]:null;commitBatch(sc.winners,run);}
   sc.t=sc.physics.resolved?1:0;paint(sc);
   if(now-lastStatus>=200){$('circleLiveStatus').textContent=sc.physics.resolved?`${run.target} survivors`:`${sc.physics.activeCount} inside · last ${run.target} win`;$('status').textContent=sc.physics.resolved?'Winners decided · letting escaped balls leave the arena':`Physical survival · ${sc.physics.activeCount} inside · target ${run.target} · ${Math.floor(sc.physics.elapsed)}s`;lastStatus=now;}
   if(sc.physics.done){if(run.records.length!==run.target)throw Error('Survival did not return the full group.');resolve(run.records);}else requestAnimationFrame(frame);
  }catch(error){reject(error);}}
  requestAnimationFrame(frame);
 });
}
async function drawBatchRound(){
 if(busy||!remaining()||completeRound())return;
 const run={id:`round-${state.round}-${state.history.length}-${Date.now().toString(36)}`,mode:state.c.mode,target:roundTarget(),offset:roundEntries().length,indices:new Map(state.pool.map((e,i)=>[e.id,i])),records:[],committed:new Set()};
 if(!run.target)return;
 revealGroup=new Set();stopPreview();busy=true;drawPhase='animating';activeDrawSide=null;lastError='';RaffleAudio.ready();musicSync(true);render();
 RaffleAudio.configure(audioConfig());RaffleAudio.startDraw(run.mode,integer(state.c.duration,1,30),read('spinStyle'));
 try{
  if(run.mode==='duck')await animateDuckRound(run);else await animateCircleRound(run);
  drawPhase='revealing';render();RaffleAudio.reveal({complete:true,mode:run.mode});
  RaffleAudio.speak(`${run.records.length} ${run.mode==='duck'?'finishers':'survivors'}. ${run.records.slice(0,6).map(r=>r.entry.name).join('. ')}`);
  await EventUI.reveal({records:run.records,mode:run.mode,label:`ROUND ${state.round} · ${run.records.length} WINNERS`,note:run.mode==='duck'?'First across the finish. Congratulations!':'The last inside. Congratulations!'});
 }catch(error){console.error(error);lastError='Round interrupted. Finished selections are saved. Start again to complete the remaining places.';preview();}
 finally{revealRecord=null;revealGroup=null;EventUI.dismissReveal();RaffleAudio.stopDraw();busy=false;drawPhase='idle';activeDrawSide=null;render();save();}
}
async function animateDraw(entry,prize,side,onSelected){
 const mode=state.c.type==='dual'?'dual':state.c.mode;
 drawPhase='animating';activeDrawSide=side;render();
 RaffleAudio.configure(audioConfig());
 RaffleAudio.startDraw(mode,integer(state.c.duration,1,30),read('spinStyle'));
 try{
  // Duck and Circle use one group animation in drawBatchRound().
  await animate(entry,prize,side);return entry;
 }catch(error){RaffleAudio.stopDraw();throw error}
 // Successful audio is handed straight to reveal(), which crossfades it.
}
async function draw(auto=false){
 if(busy||!remaining()||completeRound())return;
 if(isBatchMode())return drawBatchRound();
 stopPreview();busy=true;drawPhase='preparing';activeDrawSide=null;lastError='';musicSync(true);RaffleAudio.ready();render();
 const count=auto?Math.min(remaining(),capacity()-roundEntries().length):1;
 let landedSlot=null;
 try{
  for(let i=0;i<count&&remaining();i++){
   const dual=state.c.type==='dual',seq=sequence();let p=pending();
   if(dual&&seq!=='both'&&!p){
    const side=seq,idx=random(side==='participant'?state.pool.length:state.prizes.length);
    const item=(side==='participant'?state.pool:state.prizes)[idx];
    await animateDraw(side==='participant'?item:null,side==='prize'?item:null,side);
    state.pending=side==='participant'?{entry:item,poolIndex:idx}:{prize:item,prizeIndex:idx};p=state.pending;
    drawPhase='revealing';save();render();RaffleAudio.reveal({complete:false,mode:'dual'});
    await EventUI.reveal({name:item.name,appearance:captureAppearance(item,null,side),label:drawSideWord(side).toUpperCase()+' SELECTED',pending:true,note:'Next: draw '+drawSideWord(side==='participant'?'prize':'participant').toLowerCase(),target:()=>$(side==='participant'?'dualEntryValue':'dualPrizeValue')});
    if(!auto)break;
   }
   let poolIndex,entry,rec=null;
   const prizeIndex=dual?(p?.prize?p.prizeIndex:random(state.prizes.length)):-1,prize=prizeIndex>=0?state.prizes[prizeIndex]:null;

   poolIndex=p?.entry?p.poolIndex:random(state.pool.length);entry=state.pool[poolIndex];
   await animateDraw(entry,prize,dual&&p?(p.entry?'prize':'participant'):'both');
   rec=commitPair(entry,prize,poolIndex,prizeIndex);
   const slot=roundEntries().length-1;drawPhase='revealing';render();
   RaffleAudio.reveal({complete:completeRound(),mode:dual?'dual':state.c.mode});announce(rec);
   await EventUI.reveal({name:entry.name,prize:prize?.name,appearance:rec.appearance,label:`WINNER ${slot+1} · ROUND ${state.round}`,note:completeRound()?'Round complete · congratulations!':'Congratulations!',target:()=>revealTarget(slot)});
   if(scene?.mode==='ball')preview();
   revealRecord=null;landedSlot=slot;drawPhase='preparing';render();
   $('roundBalls').querySelector(`[data-slot="${slot}"]`)?.classList.add('just-awarded');
   if(i<count-1)await new Promise(resolve=>setTimeout(resolve,350));
  }
 }catch(error){console.error(error);lastError='Draw interrupted. Completed selections are saved. Try again.';preview()}
 finally{
  revealRecord=null;EventUI.dismissReveal();RaffleAudio.stopDraw();busy=false;drawPhase='idle';activeDrawSide=null;render();
  if(landedSlot!==null)$('roundBalls').querySelector(`[data-slot="${landedSlot}"]`)?.classList.add('just-awarded');
  save();
 }
}

function renderHistory(){
 const size=10,n=state.history.length,pages=Math.max(1,Math.ceil(n/size));histPage=Math.max(0,Math.min(histPage,pages-1));const frag=document.createDocumentFragment();
 state.history.slice(histPage*size,(histPage+1)*size).forEach((record,i)=>{
  const el=document.createElement('button');el.type='button';el.className='record';el.dataset.mode=appearanceOf(record).mode;el.onclick=()=>showWinnerDetail(record);
  el.append(WinnerVisuals.element(record.entry.name,appearanceOf(record)));
  const copy=document.createElement('div'),name=document.createElement('b'),meta=document.createElement('span');name.textContent=`${histPage*size+i+1}. ${record.entry.name}`;
  meta.textContent=`Round ${record.round||1}${record.rank?' · finish #'+record.rank:''}${record.prize?' · '+record.prize.name:''}`;copy.append(name,meta);el.append(copy);frag.append(el);
 });
 if(!n){const p=document.createElement('p');p.textContent='No winners yet.';frag.append(p);}
 $('history').replaceChildren(frag);$('historyInfo').textContent=`${state.c.eventName||'Live Raffle'} · ${n} winners`;$('histPage').textContent=`${histPage+1} / ${pages}`;$('histPrev').disabled=histPage===0;$('histNext').disabled=histPage>=pages-1;
}
function exportCsv(){const esc=s=>'"'+String(s??'').replace(/^[=+\-@\t\r]/,"'$&").replace(/"/g,'""')+'"';const rows=[['Event','Purpose','Round','Winner','Prize'],...state.history.map(r=>[state.c.eventName,state.c.purpose,r.round,r.entry.name,r.prize?.name])];const u=URL.createObjectURL(new Blob(['\ufeff',rows.map(r=>r.map(esc).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='raffle-results.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
// Events are registered after initialization; mode changes cannot leave a half-built scene.
restore();hydrateSession(state);try{document.body.classList.toggle('light',localStorage.getItem('event_theme')==='light')}catch{}getTheme();$('theme').setAttribute('aria-label',document.body.classList.contains('light')?'Switch to dark mode':'Switch to light mode');$('theme').dataset.tip=document.body.classList.contains('light')?'Switch to Dark Mode':'Switch to Light Mode';updateSetup();render();preview();resize();save();
RaffleAudio.onStatus(message=>{$('audioStatus').textContent=message;$('audioStatus').dataset.playing=String(/playing|preview|listening/i.test(message)&&!/stopped|enable|muted|off/i.test(message))});
new ResizeObserver(resize).observe($('arenaWrap'));
new ResizeObserver(()=>requestAnimationFrame(fitWinnerGallery)).observe($('roundSection'));window.addEventListener('resize',()=>{if(renderQueued)return;renderQueued=true;requestAnimationFrame(()=>{renderQueued=false;renderRound();fitResult();resize()})});
for(const b of document.querySelectorAll('[data-setup-tab]'))b.onclick=()=>showSetupTab(b.dataset.setupTab);$('toggleSetup').onclick=()=>openSetup();$('newRaffle').onclick=freshRaffle;$('emptySetup').onclick=()=>openSetup();$('editParticipants').onclick=()=>openSetup(state.c.kind==='name'?'names':'count');$('editTargets').onclick=()=>openSetup('batch');for(const b of document.querySelectorAll('[data-step]'))b.onclick=()=>{const el=$(b.dataset.step);if(el.disabled)return;el.value=String(Math.max(1,Math.min(10000,(Number(el.value)||0)+Number(b.dataset.delta))));updateSetup()};$('toggleHistory').onclick=()=>{histPage=Math.max(0,Math.ceil(state.history.length/10)-1);renderHistory();openDialog('historyDialog')};for(const e of document.querySelectorAll('[data-close]'))e.onclick=()=>closeDialog(e.dataset.close);for(const k of ruleFields)$(k).addEventListener('input',updateSetup);for(const k of audioFields)$(k).addEventListener('input',()=>{updateAudioLabels();RaffleAudio.preview(k,audioPreviewOptions());save()});
$('testSpin').onclick=()=>{updateAudioLabels();RaffleAudio.preview('spin',audioPreviewOptions())};
$('testSound').onclick=()=>{updateAudioLabels();RaffleAudio.preview('winner',audioPreviewOptions())};
$('stopSound').onclick=stopPreview;
$('setupDialog').addEventListener('close',stopPreview);
$('apply').onclick=applySetup;$('saveTitle').onclick=()=>{if(busy)return;state.c.eventName=$('eventName').value;state.c.purpose=$('purpose').value;save();closeDialog('setupDialog');render()};$('draw').onclick=()=>{if(isEmpty())return openSetup();if(completeRound()){nextRound();if(isBatchMode())return draw(false);return;}return draw(false)};$('autoDraw').onclick=()=>draw(true);$('undo').onclick=undo;
$('previousRound').onclick=()=>{viewedRound=Math.max(1,(viewedRound??state.round)-1);roundPage=0;renderRound()};
$('followingRound').onclick=()=>{const next=Math.min(state.round,(viewedRound??state.round)+1);viewedRound=next===state.round?null:next;roundPage=0;renderRound()};
$('prevRoundPage').onclick=()=>{roundPage--;renderRound()};$('nextRoundPage').onclick=()=>{roundPage++;renderRound()};$('histPrev').onclick=()=>{histPage--;renderHistory()};$('histNext').onclick=()=>{histPage++;renderHistory()};$('export').onclick=exportCsv;
$('theme').onclick=()=>{document.body.classList.toggle('light');try{localStorage.setItem('event_theme',document.body.classList.contains('light')?'light':'dark')}catch{}$('theme').setAttribute('aria-label',document.body.classList.contains('light')?'Switch to dark mode':'Switch to light mode');$('theme').dataset.tip=document.body.classList.contains('light')?'Switch to Dark Mode':'Switch to Light Mode';getTheme();paint()};function applyPresentation(on){
 document.body.classList.toggle('presentation',on);$('presentationHeading').hidden=!on;
 $('full').setAttribute('aria-pressed',String(on));$('full').setAttribute('aria-label',on?'Exit fullscreen':'Enter fullscreen');
 $('full').dataset.tip=on?'Exit Fullscreen':'Enter Fullscreen';
 const label=$('full').querySelector('.screen-label');if(label)label.textContent=on?'Exit full screen':'Full screen';
 if(!on&&lastError.startsWith('Expanded view ·')){lastError='';render()}else renderRound();
 fitResult();resize();
}
$('full').onclick=async()=>{
 if(document.fullscreenElement){try{await document.exitFullscreen()}catch{applyPresentation(false)};return}
 if(document.body.classList.contains('presentation')){applyPresentation(false);return}
 applyPresentation(true);
 try{await document.documentElement.requestFullscreen()}
 catch{lastError='Expanded view · press the fullscreen button again to return';$('status').textContent=lastError}
};
document.addEventListener('fullscreenchange',()=>applyPresentation(!!document.fullscreenElement));
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!document.fullscreenElement&&document.body.classList.contains('presentation')&&!document.querySelector('dialog[open]'))applyPresentation(false)});
// Host-friendly draw shortcut. Prevent held-key repeats and never steal Space
// from forms, menus, buttons, overlays, or browser dialogs.
document.addEventListener('keydown',event=>{
 if(event.code!=='Space'&&event.key!==' ')return;
 const target=event.target;
 if(event.repeat||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.isComposing||event.defaultPrevented)return;
 if(document.querySelector('dialog[open]')||$('gamesMenu').open||!$('winnerSpotlight').hidden||busy)return;
 if(target?.closest?.('button,a,summary,input,textarea,select,[contenteditable="true"],[role="button"],[role="textbox"]'))return;
 if(!target||!(target===document.body||target===document.documentElement||target.closest?.('main,header,#stage,canvas,section,div')))return;
 event.preventDefault();
 if(!$('draw').disabled)$('draw').click();
});


for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{const m=b.dataset.mode;$('mode').value=m;if(['duck','line'].includes(m)&&Number($('duration').value)<8)$('duration').value=m==='duck'?'15':'12';updateSetup()};

// Compact game navigation; Escape and outside clicks close its menu.
$('gamesMenu').addEventListener('keydown',event=>{if(event.key==='Escape'){$('gamesMenu').open=false;$('gamesMenu').querySelector('summary').focus()}});
document.addEventListener('click',event=>{if(!$('gamesMenu').contains(event.target))$('gamesMenu').open=false});

// Recover from styles/fonts finishing after the first canvas measurement.
window.addEventListener('load',()=>requestAnimationFrame(()=>{try{resize()}catch(error){paintFallback(scene,error)}}));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)requestAnimationFrame(()=>{try{resize()}catch(error){paintFallback(scene,error)}})});
