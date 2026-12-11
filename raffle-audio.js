/* Event Live V11 audio mixer. Local assets also work from file:// without fetch.
   Last Ball Standing uses an original pitched mallet/bass score, tonal contact
   taps and its own winner cues. There is no noise generator in the Circle path. */
(() => {
  'use strict';
  const DEFAULTS = { volume: 85, musicVolume: 25, sfx: true, music: false, voice: true, spinStyle: 'show' };
  const ONLINE_SPIN = 'https://sfxmint.com/dl/prize-wheel-spin-13.mp3';
  const tracks = new Map();
  const ramps = new WeakMap();
  const WINNER_TRACKS=['winner-studio','fanfare-studio','circle-win','circle-round'];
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
        if (token !== record.token) return;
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
    if (!settings.sfx) {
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

  function impact(strength = .3, kind = 'ball') {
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
    stopTicks(fadeMs); stopAmbient(fadeMs);
    for (const name of ['spin-studio', 'race-studio', 'suspense-studio', 'circle-play', 'circle-contact', 'online-spin']) stopTrack(tracks.get(name),false,fadeMs);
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
    if ((mode === 'ball' || ((mode === 'wheel' || mode === 'dual') && style === 'bingo')) && typeof BingoSound !== 'undefined') {
      BingoSound.start(settings.volume / 100, settings.sfx);
      return;
    }
    if (mode === 'duck') { playTrack('race-studio', { loop: true }); return; }
    if (mode === 'circle') { lastImpactAt=-Infinity;startAmbient();return; }
    if (mode === 'line') { playTrack('suspense-studio', { loop: true }); return; }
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
    if (mode === 'ball' && typeof BingoSound !== 'undefined') {
      // Wait for the original Bingo context before starting its async chime.
      // A stop during resume invalidates this callback, so it cannot sound late.
      const token = drawToken, bingoContext = BingoSound.ready();
      const playBingo = () => {
        if (token === drawToken && settings.sfx && settings.volume > 0) {
          BingoSound.reveal(settings.volume / 100, settings.sfx, complete);
        }
      };
      if (bingoContext?.state === 'suspended') bingoContext.resume().then(playBingo).catch(() => {});
      else playBingo();
    } else {
      for (const name of WINNER_TRACKS) stopTrack(tracks.get(name));
      const cue=mode==='circle'?(complete?'circle-round':'circle-win'):(complete?'fanfare-studio':'winner-studio');
      playTrack(cue,{fadeIn:120});
    }
    revealTimer = setTimeout(() => { musicDucked = false; setVolumes(); }, complete ? (mode==='circle'?3300:2850) : 1950);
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
      previewTimer=setTimeout(stopPreview,mode==='ball'?1500:mode==='circle'?3350:2900);
      report('Winner sound preview');
    } else {
      previewKind = 'spin';
      const length = Math.min(4, Math.max(2.5, Number(options.seconds) || 3.2));
      // Circle owns its full sound set even while the shared sound controls
      // are open; never switch its background music to a wheel preview.
      const previewMode=kind==='spinStyle'&&mode!=='circle'?'wheel':mode;
      startDraw(previewMode,length,settings.spinStyle);
      previewTimer = setTimeout(stopPreview, kind === 'volume' ? 1800 : length * 1000);
      report(mode==='circle'?'Last Ball Standing · clean mallet preview':'Spin preview · volume updates live');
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
})();
