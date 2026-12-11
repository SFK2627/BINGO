/* Bingo's original rolling track and oscillator sequences, adapted to the raffle mixer.
   bingo.html remains byte-for-byte unchanged. */
const BingoSound=(()=>{
 const MIX_SOUND_URL='https://audio.jukehost.co.uk/01a1dee6-6f9e-73f3-b242-9747bfaefb0c';
 let ac=null,mix=null,active=false,token=0,timer=0,vol=0.85,enabled=true,oscillators=new Set();
 function ready(){try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return null;ac??=new AC();if(ac.state==='suspended')ac.resume().catch(()=>{});return ac}catch{return null}}
 function ping(frequency,delay=0,duration=.13,kind='sine',volume=.13,group='effects'){
  if(!enabled||!ac||ac.state!=='running'||vol<=0)return;const t=ac.currentTime+delay,osc=ac.createOscillator(),gain=ac.createGain();osc.type=kind;osc.frequency.setValueAtTime(frequency,t);gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(Math.max(.001,volume*vol),t+.012);gain.gain.exponentialRampToValueAtTime(.0001,t+duration);osc.connect(gain);gain.connect(ac.destination);oscillators.add(osc);osc.onended=()=>{oscillators.delete(osc);osc.disconnect();gain.disconnect()};osc.start(t);osc.stop(t+duration+.018)
 }
 function synth(){if(!active)return;[160,193,235,273,320,376,440,510].forEach((n,i)=>{ping(n,i*.13,.095,i%2?'triangle':'square',.024+i*.002,'rolling');if(i%2===0)ping(66+i*7,i*.13+.045,.065,'sine',.032,'rolling')});timer=setTimeout(synth,1080)}
 function stop(){active=false;token++;clearTimeout(timer);timer=0;if(mix){mix.pause();try{mix.currentTime=0}catch{}}for(const o of oscillators){try{o.stop()}catch{}}oscillators.clear()}
 function set(v,on){vol=Math.max(0,Math.min(1,Number(v)||0));enabled=!!on;if(mix)mix.volume=enabled?vol:0;if(!enabled)stop()}
 function start(v,on){stop();set(v,on);ready();if(!enabled||!vol)return;active=true;const mine=token;let fallbackStarted=false;const fallback=()=>{if(!active||mine!==token||fallbackStarted)return;fallbackStarted=true;try{mix?.pause()}catch{}synth()};try{mix??=new Audio(MIX_SOUND_URL);mix.preload='auto';mix.loop=true;mix.volume=vol;mix.currentTime=0;mix.play().catch(fallback);setTimeout(()=>{if(active&&mine===token&&(!mix||mix.paused||mix.readyState<2))fallback()},550)}catch{fallback()}}
 async function reveal(v,on,winner=false){stop();set(v,on);const c=ready();if(!c||!enabled)return;try{if(c.state==='suspended')await c.resume();ping(196,0,.20,'triangle',.09);ping(523.25,.06,.23,'sine',.10);ping(783.99,.18,.3,'sine',.13);ping(1046.5,.29,.35,'triangle',.12);if(winner)[523,659,784,1047].forEach((f,i)=>ping(f,.68+i*.12,.32,'sine',.12))}catch{}}
 return {ready,start,stop,reveal,set};
})();
