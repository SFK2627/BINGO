/* Event Live V13 — original Christmas score and local audio mixer.
 * The score is generated once into audio-clock buffers. Matching stereo WAVs
 * provide an offline fallback. No noise synthesis or external recording.
 */
(() => {
  'use strict';
  const DEFAULTS = { volume: 70, sfx: true, music: true, musicVolume: 25 };
  const LENGTHS = { music: 24, draw: 6, rise: 1.35, reveal: 2.8, complete: 4.5 };
  const EFFECTS = ['draw', 'rise', 'reveal', 'complete'];
  // These URLs are streams, not WebAudio buffers. Play directly in an HTMLAudioElement.
  // Do not set crossOrigin: remote MP3 playback does not require CORS, but the
  // crossOrigin=anonymous setting from V27 prevented playback on some hosts.
  const EXTERNAL_SOURCES = Object.freeze({
    music: 'https://audio.jukehost.co.uk/01a26817-6ca7-71ef-ab83-37db14a29959',
    highlight: 'https://audio.jukehost.co.uk/01a26817-6f93-72e6-aa79-55fe711ba8ac'
  });
  const records = new Map(), buffers = new Map(), rawScores = new Map(), voices = new Set(), mediaRamps = new WeakMap();
  let preparationStarted = false, preparationState = 'idle', preparationWorker = null, workerURL = '';
  let settings = { ...DEFAULTS }, context = null, onStatus = null;
  let drawing = null, drawToken = 0, riseTimer = 0, buildTimer = 0, restoreTimer = 0;
  let previewKind = '', previewTimer = 0, previewOwnMusic = false;
  let musicWanted = false, musicDuck = 1, stoppedUntilGesture = false;
  const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, Number(value) || 0));
  const report = message => {
    if (typeof onStatus === 'function') onStatus(message);
    try { window.dispatchEvent(new CustomEvent('christmas-audio-status', { detail: { message } })); } catch {}
  };

  // A newly composed 6/8 Christmas miniature: melodic celesta, occasional
  // higher bells, voiced string chords and short plucked bass/arpeggios.
  // The same function exports every bundled WAV; the runtime has no fetch.
  function compose(kind, sampleRate = 44100) {
    const duration = LENGTHS[kind], length = Math.round(duration * sampleRate);
    const left = new Float32Array(length), right = new Float32Array(length);
    const loop = kind === 'music' || kind === 'draw';
    const presets = {
      celesta: { ratios: [1, 2.003, 3.97, 5.01], levels: [.79, .155, .045, .01], times: [.67, .31, .14, .09], attack: .009, release: .16 },
      bell: { ratios: [1, 2.01, 2.98, 4.97], levels: [.76, .15, .065, .025], times: [1.0, .53, .26, .12], attack: .008, release: .22 },
      string: { ratios: [1, .9982, 2, 3], levels: [.56, .22, .16, .06], times: [30, 30, 18, 12], attack: .15, release: .42 },
      pluck: { ratios: [1, 2, 3, 4], levels: [.82, .14, .035, .005], times: [.22, .10, .055, .04], attack: .008, release: .08 },
      bass: { ratios: [1, 2, 3, 4], levels: [.90, .09, .01, 0], times: [.30, .12, .055, .04], attack: .014, release: .10 }
    };
    function note(at, midi, level, life, instrument = 'celesta', pan = 0) {
      const voice = presets[instrument], start = Math.round(at * sampleRate);
      const count = Math.round(life * sampleRate), hz = 440 * Math.pow(2, (midi - 69) / 12);
      const step = voice.ratios.map(r => Math.PI * 2 * hz * r / sampleRate);
      const sn = step.map(Math.sin), cs = step.map(Math.cos);
      const fall = voice.times.map(t => Math.exp(-1 / (sampleRate * t)));
      const p = (clamp(pan, -1, 1) + 1) * Math.PI / 4;
      const gainL = Math.cos(p) * level, gainR = Math.sin(p) * level;
      let s0 = 0, s1 = 0, s2 = 0, s3 = 0, c0 = 1, c1 = 1, c2 = 1, c3 = 1;
      let d0 = 1, d1 = 1, d2 = 1, d3 = 1;
      const a = voice.levels, attack = voice.attack, release = Math.min(voice.release, life * .35);
      for (let i = 0; i < count; i++) {
        const t = i / sampleRate;
        const inX = t < attack ? t / attack : 1;
        const outX = t > life - release ? (life - t) / release : 1;
        // Smoothstep envelopes have zero derivative at both ends.
        const envelope = inX * inX * (3 - 2 * inX) * outX * outX * (3 - 2 * outX);
        const value = (s0 * d0 * a[0] + s1 * d1 * a[1] + s2 * d2 * a[2] + s3 * d3 * a[3]) * envelope;
        const index = loop ? (start + i) % length : start + i;
        if (index >= length) break;
        left[index] += value * gainL; right[index] += value * gainR;
        let next = s0 * cs[0] + c0 * sn[0]; c0 = c0 * cs[0] - s0 * sn[0]; s0 = next;
        next = s1 * cs[1] + c1 * sn[1]; c1 = c1 * cs[1] - s1 * sn[1]; s1 = next;
        next = s2 * cs[2] + c2 * sn[2]; c2 = c2 * cs[2] - s2 * sn[2]; s2 = next;
        next = s3 * cs[3] + c3 * sn[3]; c3 = c3 * cs[3] - s3 * sn[3]; s3 = next;
        d0 *= fall[0]; d1 *= fall[1]; d2 *= fall[2]; d3 *= fall[3];
      }
    }
    function strings(at, chord, level, life = 1.88) {
      chord.forEach((midi, i) => note(at, midi, level, life, 'string', (i - 1) * .38));
    }
    if (kind === 'music') {
      const chords = [
        [62, 66, 69], [62, 66, 69], [59, 62, 67], [57, 61, 64],
        [59, 62, 66], [59, 64, 67], [59, 62, 67], [57, 61, 67],
        [62, 66, 69], [57, 61, 66], [59, 62, 67], [62, 66, 69],
        [59, 64, 67], [57, 61, 64], [62, 66, 69], [57, 61, 67]
      ];
      const bass = [38, 38, 43, 45, 47, 40, 43, 45, 38, 42, 43, 42, 40, 45, 38, 45];
      const melody = [
        [[0,74],[2,78],[3,81]], [[0,83],[1.5,81],[3,78],[5,76]],
        [[0,79],[2,78],[3,76],[5,74]], [[0,73],[2,76],[3,81]],
        [[0,78],[1.5,76],[3,74],[5,71]], [[0,76],[2,79],[3,83]],
        [[0,81],[1.5,79],[3,78],[5,76]], [[0,73],[2,76],[3,69]],
        [[0,81],[2,86],[3,83],[5,81]], [[0,78],[2,81],[3,76],[5,73]],
        [[0,79],[1.5,83],[3,81],[5,79]], [[0,78],[2,76],[3,74]],
        [[0,76],[2,79],[3,83],[5,81]], [[0,76],[1.5,73],[3,69],[5,73]],
        [[0,74],[2,78],[3,81],[5,78]], [[0,76],[2,73],[3,69],[5,73]]
      ];
      chords.forEach((chord, bar) => {
        const at = bar * 1.5;
        strings(at, chord, .035);
        note(at, bass[bar], .19, .78, 'bass', -.06);
        note(at + .75, bass[bar] + 12, .075, .58, 'pluck', .08);
        [0, 2, 3, 5].forEach((step, i) => note(at + step * .25, chord[[0, 2, 1, 2][i]], .055, .62, 'pluck', i % 2 ? .26 : -.26));
        melody[bar].forEach(([step, midi], i) => note(at + step * .25, midi, i === 0 ? .20 : .165, 1.60, 'celesta', i % 2 ? .17 : -.17));
        if (bar % 4 === 0) note(at, 86, .045, 2.25, 'bell', .38);
      });
    } else if (kind === 'draw') {
      // Soft, non-cadential Christmas shimmer. Deliberately NOT a reveal
      // melody; only the standalone reveal cue celebrates the winner.
      const steps = [78, 81, 76, 79, 83, 78, 81, 76, 79, 83, 78, 81];
      for(let i=0;i<steps.length;i++) {
        const at=i*.5;
        note(at,steps[i],.10,.49,'celesta', i%2 ? .33 : -.33);
        note(at+.18,[74,76,71,73][i%4],.044,.24,'pluck', i%2 ? -.28 : .28);
      }
      [0.74,2.24,3.74,5.24].forEach((at,i)=> note(at,[86,88,85,86][i],.032,.35,'bell', i%2 ? .5 : -.5));
    } else if (kind === 'rise') {
      [74, 76, 78, 79, 81, 83, 85].forEach((midi, i) => note(.025 + i * .105, midi, .17 + i * .012, .60, 'celesta', -.3 + i * .1));
      note(.54, 81, .10, .70, 'bell', .2);
    } else if (kind === 'reveal') {
      [[0,74],[.13,78],[.27,81],[.46,86]].forEach(([at,midi], i) => note(at, midi, .28 + i * .025, 1.65, 'bell', -.2 + i * .13));
      strings(.40, [62, 66, 69], .10, 1.78);
      note(.42, 38, .27, .95, 'bass', 0);
      [74, 78, 81].forEach((midi, i) => note(.48 + i * .035, midi, .16, 1.60, 'celesta', (i - 1) * .35));
    } else if (kind === 'complete') {
      [[0,74],[.15,78],[.30,81],[.50,86],[1.00,83],[1.22,81],[1.48,79],[1.70,78],[2.02,76],[2.24,73],[2.50,74],[2.65,86]].forEach(([at,midi], i) => note(at, midi, i === 11 ? .34 : .25, 1.37, 'bell', i % 2 ? .22 : -.22));
      strings(.43, [62, 66, 69], .075, 1.55);
      strings(1.28, [59, 62, 67], .065, 1.22);
      strings(1.92, [57, 61, 64], .065, 1.00);
      strings(2.48, [62, 66, 69], .10, 1.46);
      note(.48, 38, .24, .9, 'bass'); note(1.32, 43, .16, .65, 'bass');
      note(1.95, 45, .15, .6, 'bass'); note(2.50, 38, .29, 1.1, 'bass');
    }
    // Short, deterministic cross-channel reflections add a chamber-like space
    // without noise or an impulse-response dependency. Loop tails wrap exactly.
    const dryL = left.slice(), dryR = right.slice();
    for (const [seconds, level] of [[.087,.14],[.173,.085],[.289,.05],[.431,.028]]) {
      const delay = Math.round(seconds * sampleRate);
      for (let i = 0; i < length; i++) {
        const target = i + delay;
        if (!loop && target >= length) break;
        const index = target >= length ? target - length : target;
        left[index] += dryR[i] * level; right[index] += dryL[i] * level;
      }
    }
    if (!loop) {
      const tail = Math.round(.10 * sampleRate);
      for (let i = Math.max(0, length - tail); i < length; i++) {
        const x = (length - 1 - i) / tail, fade = x * x * (3 - 2 * x);
        left[i] *= fade; right[i] *= fade;
      }
    }
    const ceiling = { music: .48, draw: .42, rise: .18, reveal: .56, complete: .60 }[kind];
    let peak = 0;
    for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
    const scale = peak ? ceiling / peak : 1;
    for (let i = 0; i < length; i++) { left[i] *= scale; right[i] *= scale; }
    return { channels: [left, right], sampleRate, duration };
  }

  function prepare() {
    if (preparationStarted) return;
    preparationStarted = true; preparationState = 'fallback';
    // Preload local WAVs without playing them. They can start immediately while
    // the score is prepared, or remain the fallback in a restricted browser.
    for (const kind of Object.keys(LENGTHS)) {
      try {
        const r = record(kind);
        if (!r.audio) { r.audio = new Audio(`audio/christmas-${kind}.wav`); r.audio.preload = 'auto'; r.audio.volume = 0; }
      } catch {}
    }
    if (!window.Worker || !window.Blob || !window.URL?.createObjectURL || !(window.AudioContext || window.webkitAudioContext)) return;
    try {
      const program = `'use strict'; const LENGTHS=${JSON.stringify(LENGTHS)}; const clamp=${clamp.toString()}; const compose=${compose.toString()}; self.onmessage=event=>{try{const kind=event.data,score=compose(kind,44100);self.postMessage({kind,channels:score.channels,sampleRate:score.sampleRate,duration:score.duration},score.channels.map(channel=>channel.buffer));}catch{self.postMessage({kind:event.data,error:true});}};`;
      workerURL = URL.createObjectURL(new Blob([program], { type: 'text/javascript' }));
      preparationWorker = new Worker(workerURL); preparationState = 'preparing';
      let completed = 0;
      const cleanup = () => {
        preparationWorker?.terminate(); preparationWorker = null;
        if (workerURL) { URL.revokeObjectURL(workerURL); workerURL = ''; }
      };
      preparationWorker.onmessage = event => {
        const score = event.data;
        if (!score.error && Object.hasOwn(LENGTHS, score.kind)) rawScores.set(score.kind, score);
        // Cache only. Finishing work must never start or restart any playback.
        if (++completed === Object.keys(LENGTHS).length) { preparationState = rawScores.size === 5 ? 'ready' : 'fallback'; cleanup(); }
      };
      preparationWorker.onerror = () => { preparationState = 'fallback'; cleanup(); };
      for (const kind of ['draw', 'rise', 'reveal', 'complete', 'music']) preparationWorker.postMessage(kind);
    } catch {
      preparationState = 'fallback';
      preparationWorker?.terminate(); preparationWorker = null;
      if (workerURL) { URL.revokeObjectURL(workerURL); workerURL = ''; }
    }
  }
  function ready() {
    prepare();
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!context) context = new AC();
      if (context.state === 'suspended') {
        const resumed = context.resume();
        resumed?.catch?.(() => {});
      }
      return context;
    } catch { return null; }
  }
  function buffer(kind) {
    if (buffers.has(kind)) return buffers.get(kind);
    const score = rawScores.get(kind);
    if (!score) return null;
    const audio = context.createBuffer(2, score.channels[0].length, score.sampleRate);
    score.channels.forEach((channel, index) => audio.getChannelData(index).set(channel));
    buffers.set(kind, audio); return audio;
  }
  function record(kind) {
    if (!records.has(kind)) records.set(kind, {
      kind, group: kind === 'music' || kind === 'highlight' ? 'music' : 'effects',
      active: false, token: 0, level: 1, starts: 0, voice: null, audio: null,
      fallbackTimer: 0, backend: '', failedExternal: false
    });
    return records.get(kind);
  }
  function volume(r) {
    return r.level * (r.group === 'music' ? (settings.music ? settings.musicVolume / 100 * musicDuck : 0) : (settings.sfx ? settings.volume / 100 : 0));
  }
  function mediaVolume(audio, target, milliseconds = 90, after) {
    const existing = mediaRamps.get(audio); if (existing) clearInterval(existing);
    const from = audio.volume, start = performance.now();
    if (milliseconds <= 0 || from === target) { audio.volume = target; mediaRamps.delete(audio); after?.(); return; }
    const timer = setInterval(() => {
      const t = Math.min(1, (performance.now() - start) / milliseconds);
      audio.volume = clamp(from + (target - from) * t, 0, 1);
      if (t === 1) { clearInterval(timer); mediaRamps.delete(audio); after?.(); }
    }, 8);
    mediaRamps.set(audio, timer);
  }
  function gainTarget(param, target, milliseconds = 90) {
    const now = context.currentTime;
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
    else { const value = param.value; param.cancelScheduledValues(now); param.setValueAtTime(value, now); }
    param.linearRampToValueAtTime(target, now + milliseconds / 1000);
  }
  function updateVolume(r, milliseconds = 90) {
    if (!r.active) return;
    if (r.voice && !r.voice.released) gainTarget(r.voice.gain.gain, volume(r), milliseconds);
    if (r.backend === 'media' && r.audio) mediaVolume(r.audio, volume(r), milliseconds);
  }
  function updateVolumes(milliseconds = 90) { for (const r of records.values()) updateVolume(r, milliseconds); }
  function releaseVoice(voice) {
    if (voice.released) return;
    voice.released = true; voices.delete(voice);
    try { voice.source.disconnect(); voice.gain.disconnect(); } catch {}
    if (voice.record.voice === voice) voice.record.voice = null;
  }
  function stopVoice(voice, milliseconds = 100) {
    if (!voice || voice.released) return;
    try {
      if (context.state !== 'running' || milliseconds <= 0) {
        voice.gain.gain.cancelScheduledValues(context.currentTime);
        voice.gain.gain.setValueAtTime(0, context.currentTime);
        voice.source.stop(context.currentTime); releaseVoice(voice);
      } else {
        gainTarget(voice.gain.gain, 0, milliseconds);
        voice.source.stop(context.currentTime + milliseconds / 1000 + .004);
      }
    } catch { releaseVoice(voice); }
  }
  function stopRecord(r, milliseconds = 100) {
    if (!r) return;
    r.active = false;
    const token = ++r.token;
    clearTimeout(r.fallbackTimer); r.fallbackTimer = 0;
    stopVoice(r.voice, milliseconds);
    if (r.audio) mediaVolume(r.audio, 0, milliseconds, () => {
      if (r.token !== token) return;
      r.audio.pause(); try { r.audio.currentTime = 0; } catch {}
    });
  }
  function mediaStart(r, token, loop, fade) {
    if (token !== r.token || !r.active) return;
    r.backend = 'media';
    if (!r.audio) { r.audio = new Audio(); r.audio.preload = 'auto'; }
    const audio = r.audio;
    const external = EXTERNAL_SOURCES[r.kind] || '';
    const custom = !!external && !r.failedExternal;
    const source = custom ? external : `audio/christmas-${r.kind === 'highlight' ? 'music' : r.kind}.wav`;
    clearTimeout(r.fallbackTimer); r.fallbackTimer = 0;
    audio.pause(); try { audio.currentTime = 0; } catch {}
    // Remove any old anonymous CORS mode before assigning a new source.
    // This permits ordinary cross-origin MP3 playback without an Access-Control-Allow-Origin header.
    audio.removeAttribute?.('crossorigin');
    audio.volume = 0; audio.loop = loop;
    audio.src = source;
    audio.onended = () => {
      if (r.token === token && !loop) { r.active = false; audio.volume = 0; }
    };
    const fail = (reason) => {
      if (r.token !== token || !r.active) return;
      clearTimeout(r.fallbackTimer); r.fallbackTimer = 0;
      if (custom && !r.failedExternal) {
        r.failedExternal = true;
        report(`Custom ${r.kind === 'highlight' ? 'finale' : 'Christmas'} MP3 could not play (${reason}); using bundled audio instead.`);
        mediaStart(r, token, loop, fade);
        return;
      }
      report('Audio could not play. Check the audio folder and browser permissions.');
    };
    audio.onerror = () => fail('load error');
    if (custom) {
      r.fallbackTimer = setTimeout(() => fail('timeout'), 6500);
    }
    try {
      const started = audio.play();
      Promise.resolve(started).then(() => {
        if (r.token !== token || !r.active) return;
        clearTimeout(r.fallbackTimer); r.fallbackTimer = 0;
        mediaVolume(audio, volume(r), fade);
        if (custom) report(r.kind === 'highlight' ? 'Custom highlight MP3 playing' : 'Custom Christmas MP3 playing');
      }).catch(error => {
        if (r.token !== token || !r.active) return;
        if (error?.name === 'NotAllowedError') {
          clearTimeout(r.fallbackTimer); r.fallbackTimer = 0;
          r.active=false;
          report('Click anywhere in the gift exchange to start Christmas music.');
          return;
        }
        fail('playback error');
      });
    } catch (error) {
      if (error?.name === 'NotAllowedError') report('Browser blocked autoplay. Click Play music to enable sound.');
      else fail('playback error');
    }
  }
  function play(kind, { loop = false, fade = 140, level = 1 } = {}) {
    const r = record(kind);
    stopRecord(r, 0); r.active = true; r.level = level; r.starts++; r.failedExternal = false;
    const token = ++r.token;
    // V28: this branch must run BEFORE creating any generated WebAudio buffer.
    // V27 wrongly used the generated song whenever Web Audio was available.
    if (EXTERNAL_SOURCES[kind] || kind === 'highlight' || kind === 'draw') { mediaStart(r, token, loop, fade); return r; }
    const c = ready();
    if (!c) { mediaStart(r, token, loop, fade); return r; }
    try {
      const prepared = buffer(kind);
      if (!prepared) { mediaStart(r, token, loop, fade); return r; }
      const source = c.createBufferSource(), gain = c.createGain();
      source.buffer = prepared; source.loop = loop;
      if (loop) { source.loopStart = 0; source.loopEnd = source.buffer.duration; }
      const voice = { source, gain, record: r, token, released: false };
      r.voice = voice; r.backend = 'buffer'; voices.add(voice);
      gain.gain.setValueAtTime(0, c.currentTime);
      gain.gain.linearRampToValueAtTime(volume(r), c.currentTime + fade / 1000);
      source.connect(gain); gain.connect(c.destination);
      source.onended = () => {
        releaseVoice(voice);
        if (r.token === token && r.backend === 'buffer' && !loop) r.active = false;
      };
      source.start(c.currentTime + .006);
      r.fallbackTimer = setTimeout(() => {
        if (r.token !== token || !r.active || r.voice !== voice || c.state === 'running') return;
        stopVoice(voice, 0); mediaStart(r, token, loop, fade);
      }, 300);
    } catch {
      if (r.voice) stopVoice(r.voice, 0);
      mediaStart(r, token, loop, fade);
    }
    return r;
  }
  function stopEffects(milliseconds = 100) {
    drawToken++; clearTimeout(riseTimer); clearInterval(buildTimer); clearTimeout(restoreTimer);
    riseTimer = buildTimer = restoreTimer = 0; drawing = null;
    for (const kind of EFFECTS) stopRecord(records.get(kind), milliseconds);
  }
  function musicStart() {
    if (!settings.music) return;
    const r = records.get('music');
    if (r?.active) updateVolume(r, 220);
    else play('music', { loop: true, fade: 700 });
  }
  function setDuck(value, milliseconds = 220) {
    musicDuck = value;
    for (const kind of ['music', 'highlight']) {
      const r = records.get(kind);
      if (r) updateVolume(r, milliseconds);
    }
  }
  // Continual ambient music after the first permitted user gesture.
  // Browsers will not allow audible autoplay on page load without interaction.
  function startAmbience() {
    if (!settings.music || settings.musicVolume <= 0 || stoppedUntilGesture) return false;
    musicWanted=true;
    if (records.get('highlight')?.active) return true;
    musicStart();
    return true;
  }
  function stopEffectsOnly() {
    stopPreview();stopEffects(100);setDuck(1,350);
  }
  // The gifted MP3 #2 is a continuous soundtrack for the whole finale,
  // not a 4.5-second 'winner' preview. The soundtrack is stopped on exit.
  function startFinale() {
    stopPreview();
    stoppedUntilGesture = false;
    if (!settings.music || settings.musicVolume <= 0) {
      report('Turn on Background Music and raise Music Volume to hear the finale.');
      return false;
    }
    const old = records.get('music');
    if (old?.active) stopRecord(old, 190);
    setDuck(1, 0);
    play('highlight', { loop: true, fade: 320, level: 1 });
    return true;
  }
  function stopFinale() {
    const track = records.get('highlight');
    if (track?.active) stopRecord(track, 250);
    if (settings.music && !stoppedUntilGesture) startAmbience();
  }


  function configure(next = {}) {
    prepare();
    settings = { ...settings, ...next };
    settings.volume = clamp(settings.volume, 0, 100);
    settings.musicVolume = clamp(settings.musicVolume, 0, 100);
    settings.sfx = !!settings.sfx; settings.music = !!settings.music;
    if (!settings.sfx || settings.volume === 0) {
      stopEffects(); setDuck(1);
      if (previewKind && previewKind !== 'music') { clearTimeout(previewTimer); previewKind = ''; }
    }
    if (!settings.music) {
      stopRecord(records.get('music'), 100); stopRecord(records.get('highlight'), 100);
      musicWanted = false; previewOwnMusic = false;
      if (previewKind === 'music') { clearTimeout(previewTimer); previewKind = ''; }
    }
    updateVolumes();
    if (settings.music && musicWanted && !stoppedUntilGesture) musicStart();
    return { ...settings };
  }
  function beginDraw(seconds, isPreview) {
    stopEffects(110);
    const length = clamp(seconds || 4, 1, 30);
    const effectsOn = settings.sfx && settings.volume > 0;
    drawing = { seconds: length, preview: isPreview, startedAt: performance.now() };
    // Heavy ducking ensures a mastered remote MP3 never overpowers the draw.
    // Allow it to remain barely audible as a bed, even at 100% Music Volume.
    setDuck(.085, 125);
    if (effectsOn) {
      // V30: festive orchestral Christmas motion: rhythmic bells, sleigh-jingle
      // clusters, plucked strings and rolling harp. An anticipation loop, with
      // NO resolution or reveal fanfare at its end. Always play the bundled WAV
      // so all browsers hear the same previewed sound, even with Web Audio.
      play('draw', { loop: true, fade: 160, level: .96 });
    }
    if (!isPreview && settings.music) startAmbience();
  }
  function startDraw(mode, seconds) {
    if (typeof mode === 'number') seconds = mode;
    stopPreview(); stoppedUntilGesture = false; startAmbience(); beginDraw(seconds, false);
  }
  function cue(complete) {
    const kind = complete ? 'complete' : 'reveal';
    // Prepare a first-use cue before beginning the fade, so buffer creation
    // cannot leave a silent gap between the outgoing bed and the new chord.
    if (settings.sfx && settings.volume > 0 && context) { try { buffer(kind); } catch {} }
    stopEffects(240);
    if (!settings.sfx || settings.volume <= 0) { setDuck(1); return; }
    setDuck(.14, 155); play(kind, { fade: 145 });
    restoreTimer = setTimeout(() => { restoreTimer = 0; setDuck(1, 850); }, LENGTHS[kind] * 1000);
  }
  function reveal(options = {}) {
    // A controller reveal timer may still fire after the host presses Stop.
    // Only a fresh explicit Draw/Preview can enable sound again.
    if (stoppedUntilGesture) return;
    stopPreview(); cue(!!options.complete);
  }
  function stopPreview() {
    const active = !!previewKind;
    clearTimeout(previewTimer); previewTimer = 0;
    if (previewKind && previewKind !== 'music') stopEffects(100);
    if (previewOwnMusic) stopRecord(records.get('music'), 140);
    previewKind = ''; previewOwnMusic = false;
    // Do not briefly boost MP3 loudness when a live draw/reveal calls stopPreview.
    if (active && !drawing) setDuck(1, 220);
    if (active) report('Preview stopped');
  }
  function preview(kind = 'spin', options = {}) {
    if (kind === 'music' || kind === 'musicVolume') {
      if (!settings.music) { stopPreview(); report('Christmas music is off'); return; }
      stoppedUntilGesture = false;
      // 'Preview music' also activates the persistent ambience, not an 8-sec snippet.
      stopPreview(); previewOwnMusic=false; previewKind='';
      startAmbience();
      report(settings.musicVolume ? 'Christmas music playing · volume updates live' : 'Music muted · 0%'); return;
    }
    if (!settings.sfx || settings.volume <= 0) { stopPreview(); report(settings.sfx ? 'Effects muted · 0%' : 'Gift sound effects are off'); return; }
    stoppedUntilGesture = false;
    if (kind === 'volume' && (previewKind === 'spin' || previewKind === 'winner' || (drawing && !drawing.preview) || records.get('reveal')?.active || records.get('complete')?.active)) {
      if (previewKind === 'spin') { clearTimeout(previewTimer); previewTimer = setTimeout(stopPreview, 1800); }
      updateVolumes(); report('Effects volume updates live'); return;
    }
    stopPreview();
    if (kind === 'winner') {
      previewKind = 'winner'; cue(!!options.complete);
      previewTimer = setTimeout(stopPreview, (options.complete ? LENGTHS.complete : LENGTHS.reveal) * 1000 + 80);
      report(options.complete ? 'Christmas finale preview' : 'Gift reveal preview');
    } else {
      const seconds = clamp(options.seconds || 3, 1, 10);
      previewKind = 'spin'; beginDraw(seconds, true);
      previewTimer = setTimeout(stopPreview, kind === 'volume' ? 1800 : seconds * 1000);
      report('Christmas draw preview · volume updates live');
    }
  }
  function stopAll() {
    stopPreview(); stopEffects(100);
    musicWanted = false; musicDuck = 1; stoppedUntilGesture = true;
    for (const r of records.values()) stopRecord(r, 100);
    // Also cancel older sources still fading after a new cue replaced them.
    for (const voice of voices) stopVoice(voice, 100);
    report('All sounds stopped');
  }
  function status() {
    return {
      settings: { ...settings }, preview: previewKind, drawing: drawing ? { ...drawing } : null,
      contextState: context?.state || 'not-started', musicStarted: !!records.get('music')?.active,
      musicWanted, musicDuck, stoppedUntilGesture, sources: voices.size, cachedBuffers: buffers.size, preparedScores: rawScores.size, preparationState,
      tracks: [...records.values()].filter(r => r.active).map(r => ({
        name: 'christmas-' + r.kind, kind: r.kind, group: r.group, backend: r.backend,
        starts: r.starts, level: r.level, volume: volume(r), paused: r.backend === 'media' ? r.audio?.paused : false
      }))
    };
  }
  window.ChristmasAudio = { configure, ready, startDraw, reveal, preview, stopPreview, stopEffectsOnly, startAmbience, stopAll, startFinale, stopFinale, status,
    onStatus(callback) { onStatus = callback; } };
  // The first pointer/keyboard action unlocks media in Chrome/Edge/Safari.
  // Subsequent clicks don't restart a track that is already running.
  document.addEventListener('pointerdown',()=>{ if (!stoppedUntilGesture) startAmbience(); },true);
  document.addEventListener('keydown',event=>{ if (!event.repeat && !stoppedUntilGesture) startAmbience(); },true);
  window.addEventListener('pagehide', stopAll);
})();
