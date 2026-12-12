/* Event Live V15 audio mixer. Local assets also work from file:// without fetch.
   Last Ball Standing uses an original pitched mallet/bass score, tonal contact
   taps and its own winner cues. There is no noise generator in the Circle path. */
(() => {
  'use strict';
  const DEFAULTS = { volume: 85, musicVolume: 25, sfx: true, music: false, voice: true, spinStyle: 'show' };
  const ONLINE_SPIN = 'https://sfxmint.com/dl/prize-wheel-spin-13.mp3';
  const tracks = new Map();
  const ramps = new WeakMap();
  const WINNER_TRACKS=['winner-studio','fanfare-studio','circle-win','circle-round','lotto-reveal','lotto-round','lotto-v20-reveal','lotto-v20-round'];
  const PHYSICAL_TRACKS=['rope-loop','rope-cut'];
  // Independent V20 lotto sound set: new bundled WAVs play offline even from file://.
  const LOTTO_V20_TRACKS=['lotto-v20-loop','lotto-v20-contact','lotto-v20-reveal','lotto-v20-round'];
  const MUSIC_TRACKS=['music-studio','circle-music'];
  let settings = { ...DEFAULTS };
  let context = null, effectsGain = null, compressor = null;
  let liveSources = new Set(), sampleBank = null;
  let currentDraw = null, drawToken = 0, tickTimer = 0, fallbackTimer = 0;
  let previewKind = '', previewTimer = 0, previewMusic = false, previewVoice = false, previewToken = 0;
  let musicDucked = false, revealTimer = 0, speechTimer = 0;
  let musicStarted = false, musicFailed = false, musicMode = 'wheel';
  let onStatus = null;
  let ambientBuffer = null, ambient = null;
  const ambientSources = new Set();
  let lastImpactAt = -Infinity, impactsAccepted = 0;
  const contactSources = new Set();
  const physicalRaw=new Map(),physicalBuffers=new Map(),physicalVoices=new Set();
  let physicalPreparation='idle',physicalBed=null,physicalLastImpact=-Infinity,physicalImpactsAccepted=0;

  const clamp = (n, min, max) => Math.min(max, Math.max(min, Number(n) || 0));
  const effectsVolume = () => settings.sfx ? settings.volume / 100 : 0;
  const musicVolume = () => settings.music ? settings.musicVolume / 100 * (musicDucked ? .24 : 1) : 0;
  function report(message) { if (typeof onStatus === 'function') onStatus(message); }

  function ready() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!context) {
        context = new AC();
        effectsGain = context.createGain();
        compressor = context.createDynamicsCompressor();
        compressor.threshold.value = -12;
        compressor.knee.value = 18;
        compressor.ratio.value = 4;
        compressor.attack.value = .005;
        compressor.release.value = .12;
        effectsGain.gain.value = effectsVolume();
        effectsGain.connect(compressor);
        compressor.connect(context.destination);
      }
      if (context.state === 'suspended') context.resume().catch(() => {});
      return context;
    } catch { return null; }
  }

  function rampVolume(track, target, duration = 65, after) {
    const prior = ramps.get(track);
    if (prior) clearInterval(prior);
    target = clamp(target, 0, 1);
    const from = track.volume, begun = performance.now();
    if (duration <= 0) { track.volume = target; after?.(); return; }
    const timer = setInterval(() => {
      const t = Math.min(1, (performance.now() - begun) / duration);
      track.volume = from + (target - from) * t;
      if (t === 1) { clearInterval(timer); ramps.delete(track); after?.(); }
    }, 8);
    ramps.set(track, timer);
  }

  function makeTrack(name, group = 'effects', remote = false) {
    if (tracks.has(name)) return tracks.get(name);
    const audio = new Audio(remote ? ONLINE_SPIN : `audio/${name}.wav`);
    audio.preload = remote ? 'none' : 'auto';
    audio.volume = 0;
    const record = { name, audio, group, active: false, token: 0, level: 1 };
    tracks.set(name, record);
    return record;
  }

  function targetVolume(record) {
    return record.level * (record.group === 'music' ? musicVolume() : effectsVolume());
  }

  function stopTrack(record, immediate = false, fadeMs = 80) {
    if (!record) return;
    record.active = false;
    const token = ++record.token;
    const stop = () => {
      if (token !== record.token) return;
      record.audio.pause();
      try { record.audio.currentTime = 0; } catch {}
    };
    rampVolume(record.audio, 0, immediate ? 0 : fadeMs, stop);
  }

  function playTrack(name, { loop = false, group = 'effects', level = 1, remote = false, fadeIn = 90, onError } = {}) {
    const record = makeTrack(name, group, remote);
    stopTrack(record, true);
    record.active = true;
    const token = ++record.token;
    record.level = level;
    record.audio.loop = loop;
    record.audio.playbackRate = 1;
    record.audio.onerror = () => { if (record.active && token === record.token) onError?.(); };
    record.audio.onended = () => {
      if (token === record.token) { record.active = false; record.audio.volume = 0; }
    };
    try {
      const play = record.audio.play();
      play?.then(() => {
        if (token !== record.token) { if (!record.active) record.audio.pause(); return; }
        if (!record.active) { record.audio.pause(); return; }
        rampVolume(record.audio, targetVolume(record), fadeIn);
      }).catch(() => { if (record.active && token === record.token) onError?.(); });
      // Volume changes are applied even when the browser returns no play promise.
      rampVolume(record.audio, targetVolume(record), fadeIn);
    } catch { onError?.(); }
    return record;
  }

  function setVolumes() {
    for (const record of tracks.values()) {
      if (record.active) rampVolume(record.audio, targetVolume(record));
    }
    if (context && effectsGain) {
      const t = context.currentTime;
      effectsGain.gain.cancelScheduledValues(t);
      effectsGain.gain.setTargetAtTime(effectsVolume(), t, .018);
    }
    if (typeof BingoSound !== 'undefined') BingoSound.set(settings.volume / 100, settings.sfx);
  }

  function configure(next = {}) {
    settings = { ...settings, ...next };
    settings.volume = clamp(settings.volume, 0, 100);
    settings.musicVolume = clamp(settings.musicVolume, 0, 100);
    for (const field of ['sfx', 'music', 'voice']) settings[field] = !!settings[field];
    if (!['show', 'bingo', 'online'].includes(settings.spinStyle)) settings.spinStyle = 'show';
    if (!settings.sfx || settings.volume === 0) {
      stopDraw();
      for (const record of tracks.values()) if (record.group === 'effects') stopTrack(record);
    }
    if (!settings.music) {
      for(const name of MUSIC_TRACKS)stopTrack(tracks.get(name));
      musicStarted = false;
      previewMusic = false;
    }
    if (!settings.voice || settings.volume === 0) cancelSpeech();
    setVolumes();
    return { ...settings };
  }

  // A deterministic, purely tonal score. The same recipe is used to export
  // the local WAV files; loop tails wrap into the beginning of the buffer.
  // Smooth note envelopes prevent hard edges without adding any noise/hiss.
  function circleClipData(kind, rate = 44100) {
    const durations={play:10,music:20,contact:.18,win:1.95,round:3.30};
    const duration=durations[kind]||durations.play;
    const length=Math.round(duration*rate), data=new Float32Array(length);
    const looping=kind==='play'||kind==='music';
    const note=(at,midi,level,life=.58,voice='mallet')=>{
      const frequency=440*Math.pow(2,(midi-69)/12);
      const start=Math.round(at*rate),count=Math.round(life*rate);
      const attackTime=voice==='bass'?.018:.010;
      const tailTime=Math.min(.08,life*.30);
      // Recurrence oscillators and exponential envelopes avoid millions of
      // trig/exp calls at the first Draw click; this buffer is then reused.
      const step=2*Math.PI*frequency/rate,sinStep=Math.sin(step),cosStep=Math.cos(step);
      const times=voice==='bass'?[.24,.09,.045]:voice==='tap'?[.035,.017,.045]:[.22,.075,.045];
      const falls=times.map(v=>Math.exp(-1/(rate*v)));
      let sine=0,cosine=1,d1=1,d2=1,d3=1;
      for(let i=0;i<count;i++){
        const t=i/rate;
        const attack=t<attackTime?Math.sin(t/attackTime*Math.PI/2)**2:1;
        const release=t>life-tailTime?Math.cos((t-(life-tailTime))/tailTime*Math.PI/2)**2:1;
        const second=2*sine*cosine;
        let tone;
        if(voice==='bass')tone=.87*sine*d1+.13*second*d2;
        else if(voice==='tap')tone=.90*sine*d1+.10*second*d2;
        else tone=.82*sine*d1+.16*second*d2+.02*(3*sine-4*sine*sine*sine)*d3;
        const index=looping?(start+i)%length:start+i;
        if(index<length)data[index]+=level*tone*attack*release;
        const nextSine=sine*cosStep+cosine*sinStep;
        cosine=cosine*cosStep-sine*sinStep;sine=nextSine;
        d1*=falls[0];d2*=falls[1];d3*=falls[2];
      }
    };
    if(looping){
      const chords=[[60,64,67,72],[57,60,64,69],[53,57,60,65],[55,59,62,67]];
      const beat=.625,bars=kind==='music'?8:4;
      for(let bar=0;bar<bars;bar++){
        const chord=chords[bar%4],at=bar*beat*4;
        const beats=kind==='music'?[0,1,2,3]:[0,.75,1.5,2.5,3.25];
        const order=kind==='music'?[0,1,2,1]:[0,2,1,3,2];
        const levels=kind==='music'?[.11,.075,.095,.065]:[.22,.16,.19,.15,.17];
        beats.forEach((v,i)=>note(at+v*beat,chord[order[i]],levels[i],kind==='music'?.88:.62));
        note(at,chord[0]-12,kind==='music'?.15:.16,.68,'bass');
        note(at+beat*2,chord[0]-12,kind==='music'?.11:.10,.58,'bass');
      }
    }else if(kind==='contact'){
      note(0,67,.80,.18,'tap');
    }else if(kind==='win'){
      [[0,72,.40],[.13,76,.37],[.27,79,.36],[.46,84,.43]].forEach(([t,n,v])=>note(t,n,v,.88));
      [60,64,67].forEach(n=>note(.46,n,.11,1.20));
      note(.46,48,.24,.80,'bass');
    }else if(kind==='round'){
      [[0,72,.36],[.13,76,.34],[.26,79,.34],[.42,84,.40],[.88,81,.30],[1.05,79,.30],[1.24,76,.30],[1.46,84,.44]].forEach(([t,n,v])=>note(t,n,v,1.00));
      [60,64,67].forEach(n=>{note(.42,n,.09,.90);note(1.46,n,.13,1.55)});
      note(.42,48,.24,.72,'bass');note(1.46,48,.28,1.00,'bass');
    }
    return data;
  }

  function makeAmbient() {
    if(ambientBuffer||!context)return ambientBuffer;
    const data=circleClipData('play',context.sampleRate);
    ambientBuffer=context.createBuffer(1,data.length,context.sampleRate);
    ambientBuffer.getChannelData(0).set(data);
    return ambientBuffer;
  }

  function startAmbient() {
    const c = ready(), token = drawToken;
    if (!c) {
      playTrack('circle-play', { loop:true, level:.92, fadeIn:220 });
      return;
    }
    try {
      const source = c.createBufferSource(), gain = c.createGain();
      source.buffer = makeAmbient(); source.loop = true;
      source.loopStart = 0; source.loopEnd = source.buffer.duration;
      gain.gain.setValueAtTime(0, c.currentTime);
      gain.gain.linearRampToValueAtTime(.92, c.currentTime + .22);
      source.connect(gain); gain.connect(effectsGain);
      const item = { source, gain, active:true, startedAt:c.currentTime };
      ambient = item; ambientSources.add(item);
      item.release = () => {
        if (item.released) return;
        item.released = true;item.active = false;ambientSources.delete(item);
        source.disconnect();gain.disconnect();
        if (ambient === item) ambient = null;
      };
      source.onended = item.release;
      source.start(c.currentTime + .005);
      // Some browsers expose Web Audio but refuse or indefinitely suspend
      // resume(). Keep a gesture-initiated local media fallback, with cancellation
      // checked again so closing settings cannot produce a delayed sound.
      fallbackTimer = setTimeout(() => {
        if (token !== drawToken || currentDraw?.mode !== 'circle' || ambient !== item || !item.active || c.state === 'running') return;
        stopAmbient(0);
        playTrack('circle-play',{loop:true,level:.92,fadeIn:220,onError:()=>report('Sound could not start. Tap the sound preview again.')});
      },300);
    } catch {
      playTrack('circle-play', { loop:true, level:.92, fadeIn:220 });
    }
  }

  function stopAmbient(fadeMs = 90) {
    if (!context) return;
    const fade = Math.max(.015, fadeMs / 1000), now = context.currentTime;
    for (const item of ambientSources) {
      // Already fading sources should also stop when Stop/New/pagehide is used.
      item.active = false;
      try {
        if (context.state !== 'running') {
          item.gain.gain.cancelScheduledValues(now);
          item.gain.gain.setValueAtTime(0,now);
          item.source.stop(now);item.release?.();
          continue;
        }
        if (item.gain.gain.cancelAndHoldAtTime) item.gain.gain.cancelAndHoldAtTime(now);
        else item.gain.gain.cancelScheduledValues(now);
        item.gain.gain.linearRampToValueAtTime(0, now + fade);
        item.source.stop(now + fade + .005);
      } catch {}
    }
    ambient = null;
  }

  // Original physical-draw sound set. The deterministic recipe is also the
  // source of the bundled WAVs. Long loops render only inside a local Worker;
  // a Draw click never synthesizes their samples on the UI thread.
  function physicalClipData(kind, sampleRate = 44100) {
    const lengths = { 'lotto-loop':8, 'lotto-contact':.12, 'lotto-reveal':2.20, 'lotto-round':3.10, 'rope-loop':8, 'rope-cut':.10 };
    const length = Math.round(lengths[kind] * sampleRate), data = new Float32Array(length);
    const loop = kind.endsWith('-loop');
    const smooth = x => x <= 0 ? 0 : x >= 1 ? 1 : x*x*(3-2*x);
    function tone(at, hz, level, life, voice = 'mallet') {
      const presets = {
        mallet:{ratios:[1,2.015,3.94],levels:[.84,.13,.03],decay:[.32,.12,.06],attack:.009,tail:.12},
        bell:{ratios:[1,2,3.01],levels:[.85,.12,.03],decay:[.63,.22,.10],attack:.012,tail:.18},
        bass:{ratios:[1,2,3],levels:[.92,.07,.01],decay:[.24,.09,.04],attack:.012,tail:.08},
        contact:{ratios:[1,1.69,2.41],levels:[.75,.20,.05],decay:[.018,.012,.008],attack:.0025,tail:.024},
        snip:{ratios:[1,1.52,2.09],levels:[.72,.20,.08],decay:[.009,.008,.006],attack:.0018,tail:.018}
      };
      const p = presets[voice], count = Math.round(life*sampleRate), atFrame = Math.round(at*sampleRate);
      const step = p.ratios.map(r=>2*Math.PI*hz*r/sampleRate), sn=step.map(Math.sin), cs=step.map(Math.cos);
      const falls=p.decay.map(t=>Math.exp(-1/(sampleRate*t)));
      const sine=[0,0,0], cosine=[1,1,1], decay=[1,1,1];
      const tail=Math.min(p.tail,life*.4);
      for(let frame=0;frame<count;frame++) {
        const t=frame/sampleRate, envelope=smooth(t/p.attack)*smooth((life-t)/tail);
        let value=0;
        for(let i=0;i<3;i++) {
          value+=p.levels[i]*sine[i]*decay[i];
          const next=sine[i]*cs[i]+cosine[i]*sn[i];
          cosine[i]=cosine[i]*cs[i]-sine[i]*sn[i];sine[i]=next;decay[i]*=falls[i];
        }
        const index=loop?(atFrame+frame)%length:atFrame+frame;
        if(index>=length)break;
        data[index]+=value*level*envelope;
      }
    }
    const note=(at,midi,level,life,voice)=>tone(at,440*Math.pow(2,(midi-69)/12),level,life,voice);
    if(kind==='lotto-loop') {
      // Integral cycles over eight seconds make both the circulating motor
      // and its amplitude modulation continuous at the repeat boundary.
      for(let i=0;i<length;i++) {
        const t=i/sampleRate, phase=2*Math.PI*t;
        const turn=.79+.14*Math.sin(phase*1.5)+.07*Math.sin(phase*3.75);
        const motor=.073*Math.sin(phase*84)+.025*Math.sin(phase*168)+.009*Math.sin(phase*252);
        const paddles=.007*Math.sin(phase*420)*(1+.3*Math.sin(phase*12));
        data[i]=motor*turn+paddles;
      }
      for(let i=0;i<32;i++) {
        // Quiet paddle pulses form the mechanism; actual simulated contacts
        // provide the foreground ticks separately through impact().
        tone(i*.25,112,.031,.13,'bass');
        tone(i*.25+.11,588,.020,.07,'contact');
      }
    } else if(kind==='rope-loop') {
      const chords=[[50,57,62],[50,57,65],[48,55,62],[45,57,61]];
      chords.forEach((chord,bar)=>{
        const at=bar*2;
        note(at,chord[0]-12,.105,.62,'bass');
        [0,.5,1,1.5].forEach((beat,i)=>note(at+beat,chord[[0,2,1,2][i]],i===0?.14:.10,.67,'mallet'));
      });
    } else if(kind==='lotto-contact') {
      tone(0,710,.42,.12,'contact');
      tone(.012,364,.12,.08,'contact');
    } else if(kind==='rope-cut') {
      tone(0,1440,.30,.05,'snip');
      tone(.026,920,.26,.065,'snip');
      tone(.015,244,.11,.07,'contact');
    } else {
      const round=kind==='lotto-round';
      [[.01,62,.31],[.15,66,.29],[.29,69,.28],[.46,74,.35]].forEach(([t,n,v])=>note(t,n,v,1.18,'bell'));
      [50,57,66].forEach(n=>note(.46,n,.09,1.2,'mallet'));
      note(.46,38,.24,.84,'bass');
      if(round) {
        [[1.08,69,.23],[1.27,73,.24],[1.48,74,.36]].forEach(([t,n,v])=>note(t,n,v,1.37,'bell'));
        [50,57,62].forEach(n=>note(1.48,n,.11,1.37,'mallet'));
        note(1.48,38,.26,.95,'bass');
      }
    }
    // Short deterministic reflections soften the dry reveals. They contain
    // no noise impulse, no recording, and do not change the contact timing.
    if(kind==='lotto-reveal'||kind==='lotto-round') {
      const dry=data.slice();
      for(const [delay,level] of [[.071,.13],[.149,.06]]) {
        const offset=Math.round(delay*sampleRate);
        for(let i=offset;i<length;i++)data[i]+=dry[i-offset]*level;
      }
    }
    if(!loop) {
      const tail=Math.round(.035*sampleRate);
      for(let i=Math.max(0,length-tail);i<length;i++)data[i]*=smooth((length-1-i)/tail);
    }
    // Fixed ceilings leave headroom for real contacts and the outgoing bed.
    // Never normalize a quiet motor into a full-volume buzz.
    const ceiling={'lotto-loop':.18,'rope-loop':.24,'lotto-contact':.44,'rope-cut':.38,'lotto-reveal':.48,'lotto-round':.50}[kind];
    let peak=0;for(const value of data)peak=Math.max(peak,Math.abs(value));
    if(peak>ceiling)for(let i=0;i<length;i++)data[i]*=ceiling/peak;
    return data;
  }

  function preparePhysicalAudio() {
    if(physicalPreparation!=='idle')return;
    physicalPreparation='fallback';
    for(const name of PHYSICAL_TRACKS) { try { makeTrack(name); } catch {} }
    if(!window.Worker||!window.Blob||!window.URL?.createObjectURL||!(window.AudioContext||window.webkitAudioContext))return;
    let worker, url='';
    const cleanup=()=>{worker?.terminate();if(url){URL.revokeObjectURL(url);url='';}};
    try {
      const program=`'use strict';const compose=${physicalClipData.toString()};self.onmessage=event=>{try{const kind=event.data,data=compose(kind,44100);self.postMessage({kind,data},[data.buffer]);}catch{self.postMessage({kind:event.data,error:true});}};`;
      url=URL.createObjectURL(new Blob([program],{type:'text/javascript'}));
      worker=new Worker(url);physicalPreparation='preparing';
      let complete=0;
      worker.onmessage=event=>{
        const message=event.data;
        if(!message.error&&PHYSICAL_TRACKS.includes(message.kind)&&message.data?.length)physicalRaw.set(message.kind,message.data);
        // Completion only caches samples. A fallback already playing stays
        // on that backend until the next deliberate Draw or Preview.
        if(++complete===PHYSICAL_TRACKS.length){physicalPreparation=physicalRaw.size===PHYSICAL_TRACKS.length?'ready':'fallback';cleanup();}
      };
      worker.onerror=()=>{physicalPreparation='fallback';cleanup();};
      for(const kind of PHYSICAL_TRACKS)worker.postMessage(kind);
    }catch{physicalPreparation='fallback';cleanup();}
  }

  function physicalBuffer(name) {
    if(physicalBuffers.has(name))return physicalBuffers.get(name);
    const data=physicalRaw.get(name);
    if(!data||!context)return null;
    const buffer=context.createBuffer(1,data.length,44100);
    buffer.getChannelData(0).set(data);physicalBuffers.set(name,buffer);return buffer;
  }

  function playPhysical(name,{loop=false,level=1,fadeIn=90,role='contact'}={}) {
    const buffer=context?.state==='running'?physicalBuffer(name):null;
    if(!buffer) {
      // WAV and Web Audio contain the same samples. Fallback starts inside
      // the original user action, never in a resume/worker completion callback.
      const track=playTrack(name,{loop,level,fadeIn,onError:()=>report('Sound could not play. Keep the audio folder beside raffle.html.')});
      return {backend:'media',track};
    }
    const source=context.createBufferSource(),gain=context.createGain(),now=context.currentTime;
    source.buffer=buffer;source.loop=loop;
    if(loop){source.loopStart=0;source.loopEnd=buffer.duration;}
    gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(level,now+fadeIn/1000);
    source.connect(gain);gain.connect(effectsGain);
    const item={name,source,gain,role,active:true,startedAt:now,backend:'webaudio'};
    item.release=()=>{
      if(item.released)return;item.released=true;item.active=false;physicalVoices.delete(item);
      try{source.disconnect();gain.disconnect();}catch{}
    };
    source.onended=item.release;physicalVoices.add(item);source.start(now+.004);return item;
  }

  function stopPhysical(fadeMs=90) {
    for(const item of physicalVoices) {
      item.active=false;
      try {
        const now=context.currentTime;
        if(context.state!=='running'||fadeMs<=0) {
          item.gain.gain.cancelScheduledValues(now);item.gain.gain.setValueAtTime(0,now);
          item.source.stop(now);item.release();continue;
        }
        if(item.gain.gain.cancelAndHoldAtTime)item.gain.gain.cancelAndHoldAtTime(now);
        else {const value=item.gain.gain.value;item.gain.gain.cancelScheduledValues(now);item.gain.gain.setValueAtTime(value,now);}
        item.gain.gain.linearRampToValueAtTime(0,now+fadeMs/1000);
        item.source.stop(now+fadeMs/1000+.004);
      }catch{item.release();}
    }
    physicalBed=null;
  }

  function physicalImpact(strength,kind) {
    const mode=currentDraw?.mode;
    if(!settings.sfx||settings.volume<=0||!((mode==='ball'&&kind==='lotto')||(mode==='line'&&kind==='rope-cut')))return false;
    const power=clamp(strength,0,1),now=performance.now()/1000,interval=kind==='lotto'?.14:.12;
    if(power<.07||now-physicalLastImpact<interval||[...physicalVoices].filter(item=>item.role==='contact'&&item.active).length>=3)return false;
    physicalLastImpact=now;physicalImpactsAccepted++;
    playPhysical(kind==='lotto'?'lotto-v20-contact':'rope-cut',{level:kind==='lotto'?.18+.16*Math.sqrt(power):.38+.28*Math.sqrt(power),fadeIn:2,role:'contact'});
    return true;
  }

  function impact(strength = .3, kind = 'ball') {
    if(kind==='lotto'||kind==='rope-cut')return physicalImpact(strength,kind);
    if(!currentDraw||currentDraw.mode!=='circle'||!settings.sfx||settings.volume<=0)return false;
    const liveContext=context?.state==='running';
    // One wall clock keeps the rate limiter stable when suspended Web Audio
    // becomes available after the local media fallback has already started.
    const now=performance.now()/1000;
    if(now-lastImpactAt<.18||contactSources.size>=4)return false;
    const power=clamp(strength,0,1);
    if(power<.04)return false;
    lastImpactAt=now;impactsAccepted++;
    const level=.06+.10*Math.sqrt(power);
    if(liveContext)hit('contact',context.currentTime+.003,level,kind==='wall'?.89:1,true);
    else {
      const tap=playTrack('circle-contact',{level,fadeIn:8});
      tap.audio.playbackRate=kind==='wall'?.89:1;
    }
    return true;
  }

  function makeSamples(only) {
    if (!context) return;
    sampleBank ||= {};
    const rate = context.sampleRate;
    const rng = (() => { let seed = 811; return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2147483648 - 1); })();
    for (const [name, duration] of [['wood', .065], ['brush', .12], ['tom', .24], ['contact', .18]]) {
      if(sampleBank[name]||(only&&only!==name))continue;
      const buffer = context.createBuffer(1, Math.ceil(rate * duration), rate);
      const data = buffer.getChannelData(0);
      if(name==='contact'){data.set(circleClipData('contact',rate));sampleBank[name]=buffer;continue;}
      let softNoise = 0;
      for (let i = 0; i < data.length; i++) {
        const t = i / rate, attack = Math.min(1, t / .0025);
        softNoise = softNoise * .60 + rng() * .40;
        if (name === 'wood') data[i] = attack * Math.exp(-t * 110) * (.58 * Math.sin(2 * Math.PI * 1450 * t) + .22 * Math.sin(2 * Math.PI * 2140 * t) + softNoise * .28);
        if (name === 'brush') data[i] = attack * Math.exp(-t * 35) * (softNoise * .55 + .10 * Math.sin(2 * Math.PI * 174 * t));
        if (name === 'tom') data[i] = attack * Math.exp(-t * 19) * Math.sin(2 * Math.PI * (76 * t + 29 * .04 * (1 - Math.exp(-t / .04)))) * .70;
      }
      sampleBank[name] = buffer;
    }
  }

  function hit(name, when, level = .2, rate = 1, contact = false) {
    if (!context || !effectsGain || !settings.sfx || settings.volume <= 0) return;
    makeSamples(name);
    if (liveSources.size > 36) return;
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = sampleBank[name];
    source.playbackRate.value = rate;
    gain.gain.value = level;
    source.connect(gain); gain.connect(effectsGain);
    const item = { source, gain, contact };
    liveSources.add(item);
    if (contact) contactSources.add(item);
    source.onended = () => {
      liveSources.delete(item); contactSources.delete(item);
      source.disconnect(); gain.disconnect();
    };
    source.start(Math.max(context.currentTime, when));
  }

  function stopTicks(fadeMs = 70) {
    clearInterval(tickTimer); tickTimer = 0;
    if (!context) return;
    for (const item of liveSources) {
      try {
        const t = context.currentTime;
        item.gain.gain.cancelScheduledValues(t);
        item.gain.gain.setTargetAtTime(0, t, Math.max(.008,fadeMs/5000));
        item.source.stop(t + Math.max(.02,fadeMs/1000));
      } catch {}
    }
  }

  function runTicks(seconds, token) {
    const c = ready();
    if (!c) return;
    makeSamples();
    const began = c.currentTime;
    let next = began + .03, count = 0;
    const schedule = () => {
      if (!currentDraw || drawToken !== token) return;
      while (next < c.currentTime + .10 && next < began + seconds) {
        const phase = Math.min(1, (next - began) / Math.max(.1, seconds));
        const interval = .042 + .245 * Math.pow(phase, 3.25);
        hit('wood', next, .32 - phase * .10, 1.07 - phase * .18);
        if (count % 3 === 0 && phase < .83) hit('brush', next, .22);
        if (count % 12 === 0) hit('tom', next, .20);
        next += interval; count++;
      }
    };
    schedule(); tickTimer = setInterval(schedule, 35);
  }

  function stopDraw({ fadeMs = 90, keepMusicDucked = false } = {}) {
    drawToken++;
    clearTimeout(fallbackTimer); fallbackTimer = 0;
    stopTicks(fadeMs); stopAmbient(fadeMs); stopPhysical(fadeMs);
    for (const name of ['spin-studio', 'race-studio', 'suspense-studio', 'circle-play', 'circle-contact', 'online-spin', ...PHYSICAL_TRACKS, ...LOTTO_V20_TRACKS]) stopTrack(tracks.get(name),false,fadeMs);
    if (typeof BingoSound !== 'undefined') BingoSound.stop();
    currentDraw = null;
    musicDucked = keepMusicDucked;
    setVolumes();
  }

  function startDraw(mode = 'wheel', seconds = 6, style = settings.spinStyle) {
    stopDraw();
    for (const name of WINNER_TRACKS) stopTrack(tracks.get(name));
    cancelSpeech();
    clearTimeout(revealTimer);
    musicSync(false,mode);
    ready();
    if (!settings.sfx || settings.volume <= 0) return;
    seconds = clamp(seconds, 1, 30);
    const token = drawToken;
    currentDraw = { mode, seconds, style };
    musicDucked = true; setVolumes();
    if (((mode === 'wheel' || mode === 'dual') && style === 'bingo') && typeof BingoSound !== 'undefined') {
      BingoSound.start(settings.volume / 100, settings.sfx);
      return;
    }
    if (mode === 'duck') { playTrack('race-studio', { loop: true }); return; }
    if (mode === 'circle') { lastImpactAt=-Infinity;startAmbient();return; }
    if (mode === 'ball') {
      // The new lottery rattle has no connection to BingoLive's shake sound.
      physicalLastImpact=-Infinity;
      physicalBed=playPhysical('lotto-v20-loop',{loop:true,level:.92,fadeIn:260,role:'bed'});return;
    }
    if (mode === 'line') {
      preparePhysicalAudio();physicalLastImpact=-Infinity;
      physicalBed=playPhysical('rope-loop',{loop:true,fadeIn:220,role:'bed'});return;
    }
    let fallenBack = false;
    const local = () => {
      if (drawToken !== token || !currentDraw || fallenBack) return;
      fallenBack = true;
      stopTrack(tracks.get('online-spin'));
      playTrack('spin-studio', { loop: true, level: .65 });
      runTicks(seconds, token);
    };
    if (style === 'online') {
      const record = playTrack('online-spin', { remote: true, loop: true, onError: local });
      fallbackTimer = setTimeout(() => {
        if (record.audio.paused || record.audio.readyState < 2) local();
      }, 650);
    } else local();
  }

  function reveal({ complete = false, mode = 'wheel' } = {}) {
    // The caller leaves draw audio alive on successful animation completion.
    // Outgoing bed and incoming stinger overlap through this coordinated handoff.
    stopDraw({fadeMs:240,keepMusicDucked:true});
    clearTimeout(revealTimer);
    if (!settings.sfx || settings.volume <= 0) return;
    musicDucked = true; setVolumes();
    if (mode === 'ball') {
      for (const name of WINNER_TRACKS) stopTrack(tracks.get(name));
      playPhysical(complete?'lotto-v20-round':'lotto-v20-reveal',{fadeIn:95,role:'cue'});
    } else {
      for (const name of WINNER_TRACKS) stopTrack(tracks.get(name));
      const cue=mode==='circle'?(complete?'circle-round':'circle-win'):(complete?'fanfare-studio':'winner-studio');
      playTrack(cue,{fadeIn:120});
    }
    revealTimer = setTimeout(() => { musicDucked = false; setVolumes(); }, complete ? (mode==='circle'?3300:mode==='ball'?3100:2850) : mode==='ball'?2200:1950);
  }

  function musicSync(start=false,mode=musicMode) {
    if(typeof mode==='string')musicMode=mode;
    const name=musicMode==='circle'?'circle-music':'music-studio';
    for(const other of MUSIC_TRACKS)if(other!==name&&tracks.get(other)?.active)stopTrack(tracks.get(other),false,160);
    if(!settings.music){for(const track of MUSIC_TRACKS)stopTrack(tracks.get(track));musicStarted=false;return;}
    if(start||musicStarted){
      const record=tracks.get(name);musicStarted=true;
      if(!record?.active||record.audio.paused){
        musicFailed=false;
        playTrack(name,{group:'music',loop:true,fadeIn:160,onError:()=>{musicFailed=true;report('Music could not play. Keep the audio folder beside raffle.html.')}});
      }else rampVolume(record.audio,targetVolume(record));
    }
  }

  function cancelSpeech() {
    clearTimeout(speechTimer); speechTimer = 0;
    try { window.speechSynthesis?.cancel(); } catch {}
  }

  function speak(text, { delay = 350, onEnd } = {}) {
    cancelSpeech();
    if (!settings.voice || settings.volume <= 0 || !('speechSynthesis' in window)) return;
    speechTimer = setTimeout(() => {
      if (!settings.voice || settings.volume <= 0) return;
      try {
        const voice = new SpeechSynthesisUtterance(String(text));
        voice.volume = settings.volume / 100;
        voice.rate = .96;
        voice.pitch = 1;
        if (typeof onEnd === 'function') {
          voice.onend = onEnd;
          voice.onerror = onEnd;
        }
        window.speechSynthesis.speak(voice);
      } catch {}
    }, delay);
  }

  function stopPreview() {
    const wasActive = !!(previewKind || previewMusic || previewVoice);
    previewToken++;
    clearTimeout(previewTimer); previewTimer = 0;
    if (previewKind) {
      stopDraw();
      clearTimeout(revealTimer);
      for (const name of WINNER_TRACKS) stopTrack(tracks.get(name));
      if (previewVoice) cancelSpeech();
    }
    if (previewMusic) {
      for(const name of MUSIC_TRACKS)stopTrack(tracks.get(name));
      musicStarted = false;
    }
    previewMusic = false; previewVoice = false; previewKind = '';
    if (wasActive) report('Preview stopped');
  }

  function preview(kind = 'spin', options = {}) {
    ready();
    const mode = options.mode || 'wheel';
    if (kind === 'voice') {
      stopPreview();
      if (settings.voice && settings.volume > 0) {
        previewKind = 'voice'; previewVoice = true;
        const token = previewToken;
        speak('Sound check. Your next lucky winner is ready.', { delay: 0, onEnd: () => {
          if (token === previewToken && previewKind === 'voice') stopPreview();
        } });
        previewTimer = setTimeout(stopPreview, 6000);
        report('Voice preview');
      } else { cancelSpeech(); report('Voice announcements off'); }
      return;
    }
    if (kind === 'music' || kind === 'musicVolume') {
      if (!settings.music) { stopPreview(); report('Background music off'); return; }
      if (previewKind !== 'music') {
        stopPreview();
        previewMusic = !musicStarted;
        previewKind = 'music';
      }
      musicSync(true,mode);
      clearTimeout(previewTimer);
      previewTimer = setTimeout(stopPreview, 8000);
      report(settings.musicVolume ? 'Music preview · volume updates live' : 'Music muted · 0%');
      return;
    }
    if (!settings.sfx || settings.volume <= 0) {
      stopPreview();
      report(settings.sfx ? 'Effects muted · 0%' : 'Game sound effects off');
      return;
    }
    // Slider dragging adjusts the same sample, rather than spawning repeated clips.
    if (kind === 'volume' && previewKind === 'spin') {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(stopPreview,1800);
      setVolumes();
      report('Effects preview · volume updates live');
      return;
    }
    stopPreview();
    if (kind === 'winner') {
      previewKind = 'winner';
      reveal({ complete: true, mode });
      previewTimer=setTimeout(stopPreview,mode==='ball'?3150:mode==='circle'?3350:2900);
      report('Winner sound preview');
    } else {
      previewKind = 'spin';
      const length = Math.min(4, Math.max(2.5, Number(options.seconds) || 3.2));
      // Circle owns its full sound set even while the shared sound controls
      // are open; never switch its background music to a wheel preview.
      const previewMode=kind==='spinStyle'&&!['circle','ball','line'].includes(mode)?'wheel':mode;
      startDraw(previewMode,length,settings.spinStyle);
      previewTimer = setTimeout(stopPreview, kind === 'volume' ? 1800 : length * 1000);
      report(mode==='circle'?'Last Ball Standing · clean mallet preview':mode==='ball'?'Lotto drum · new rolling-ball preview':mode==='line'?'Cut the Rope · suspense preview':'Spin preview · volume updates live');
    }
  }

  function stopAll() {
    stopPreview(); stopDraw(); cancelSpeech();
    clearTimeout(revealTimer); clearTimeout(fallbackTimer);
    for (const record of tracks.values()) stopTrack(record);
    musicStarted = false; musicDucked = false;
  }

  function status() {
    return {
      settings: { ...settings }, preview: previewKind, drawing: currentDraw ? { ...currentDraw } : null,
      contextState: context?.state || 'not-started', synthSources: liveSources.size,
      ambient: { active:!!ambient?.active, sources:ambientSources.size, bufferDuration:ambientBuffer?.duration||0, kind:'tonal-mallet-loop' },
      impacts: { accepted:impactsAccepted, active:contactSources.size+(tracks.get('circle-contact')?.active?1:0) },
      physical: { preparation:physicalPreparation, preparedClips:physicalRaw.size, active:!!physicalBed&&(physicalBed.backend==='media'?physicalBed.track.active:physicalBed.active), backend:physicalBed?.backend||'', voices:physicalVoices.size, contacts:physicalImpactsAccepted },
      musicStarted,musicFailed,musicMode,
      tracks: [...tracks.values()].filter(r => r.active).map(r => ({
        name: r.name, volume: r.audio.volume, paused: r.audio.paused, currentTime: r.audio.currentTime,
        readyState: r.audio.readyState, error: r.audio.error?.code || null
      }))
    };
  }

  window.RaffleAudio = { configure, ready, startDraw, stopDraw, reveal, impact, preview, stopPreview, musicSync, speak, stopAll, status,
    onStatus(callback) { onStatus = callback; } };
  window.addEventListener('pagehide', stopAll);
  preparePhysicalAudio();
})();
