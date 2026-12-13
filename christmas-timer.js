/* EVENT LIVE V35 — festive timer with louder ticks and soft-focus backdrop.
   No changes to raffle draws, participants, winners or saved sessions. */
(() => {
  'use strict';
  const launch = document.getElementById('openChristmasTimer');
  const stage = document.getElementById('stage');
  if (!launch || !stage) return;

  const panel = document.createElement('section');
  panel.id = 'christmasTimerPanel';
  panel.className = 'xmas-timer';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'false');
  panel.setAttribute('aria-labelledby', 'xmasTimerHeading');
  panel.setAttribute('aria-describedby', 'xmasTimerHelp');
  panel.hidden = true;
  panel.innerHTML = `
    <div class="xmas-timer-decoration" aria-hidden="true">
      <span class="xmas-timer-holly holly-left"></span><span class="xmas-timer-holly holly-right"></span>
      <span class="xmas-timer-holly holly-bottom-left"></span><span class="xmas-timer-holly holly-bottom-right"></span>
      <i class="xmas-snowfall-flake" style="--snow-x:10%;--snow-delay:-4s;--snow-speed:8s"></i>
      <i class="xmas-snowfall-flake" style="--snow-x:28%;--snow-delay:-1s;--snow-speed:11s"></i>
      <i class="xmas-snowfall-flake" style="--snow-x:53%;--snow-delay:-6s;--snow-speed:9s"></i>
      <i class="xmas-snowfall-flake" style="--snow-x:71%;--snow-delay:-2s;--snow-speed:12s"></i>
      <i class="xmas-snowfall-flake" style="--snow-x:89%;--snow-delay:-7s;--snow-speed:10s"></i>
    </div>
    <div class="xmas-timer-heading-row" id="xmasTimerDragHandle">
      <span class="xmas-timer-icon" aria-hidden="true">✦</span>
      <div class="xmas-timer-heading-copy">
        <p class="xmas-timer-eyebrow">A LITTLE CHRISTMAS MAGIC</p>
        <h2 id="xmasTimerHeading">Timer</h2>
      </div>
      <button type="button" class="xmas-timer-close" id="xmasTimerClose" aria-label="Close timer window" title="Hide timer (timer continues)">×</button>
    </div>
    <div class="xmas-timer-main">
      <div class="xmas-timer-modes" role="group" aria-label="Timer mode">
        <button type="button" id="xmasModeUp" class="xmas-timer-mode" aria-pressed="false" title="Count from zero upward"><span aria-hidden="true">↗</span> COUNT UP</button>
        <button type="button" id="xmasModeDown" class="xmas-timer-mode is-selected" aria-pressed="true" title="Count down from a set time"><span aria-hidden="true">↘</span> COUNT DOWN</button>
      </div>
      <div class="xmas-countdown-stage" id="xmasTimerDisplayArea">
        <p class="xmas-timer-subtitle" id="xmasTimerHelp">TIME REMAINING</p>
        <div class="xmas-ring" id="xmasTimerRing" style="--xmas-timer-progress:100%">
          <div class="xmas-ring-center">
            <strong id="xmasTime" aria-label="Time remaining" aria-live="off">05:00</strong>
            <span id="xmasTimerState" class="xmas-timer-state">READY TO START</span>
          </div>
        </div>
        <p class="xmas-timer-cheer" aria-hidden="true">❄ &nbsp; Merry Christmas! &nbsp; ❄</p>
      </div>
      <div class="xmas-timer-settings">
        <div class="xmas-timer-fields">
          <label for="xmasTimerMinutes">MINUTES<input id="xmasTimerMinutes" type="number" min="0" max="999" step="1" inputmode="numeric" value="5" aria-label="Timer minutes"></label>
          <span class="xmas-timer-colon" aria-hidden="true">:</span>
          <label for="xmasTimerSeconds">SECONDS<input id="xmasTimerSeconds" type="number" min="0" max="59" step="1" inputmode="numeric" value="0" aria-label="Timer seconds"></label>
        </div>
        <div class="xmas-timer-presets" role="group" aria-label="Quick timer times">
          <button type="button" data-xmas-preset="60">1 min</button>
          <button type="button" data-xmas-preset="180">3 min</button>
          <button type="button" data-xmas-preset="300">5 min</button>
          <button type="button" data-xmas-preset="600">10 min</button>
        </div>
        <div class="xmas-timer-actions">
          <button type="button" id="xmasTimerStart" class="xmas-timer-start">▶ START</button>
          <button type="button" id="xmasTimerPause" class="xmas-timer-pause" disabled>Ⅱ PAUSE</button>
          <button type="button" id="xmasTimerStop" class="xmas-timer-stop" hidden disabled>■ STOP</button>
          <button type="button" id="xmasTimerReset" class="xmas-timer-reset">↻ RESET</button>
        </div>
        <label class="xmas-timer-sound-label" for="xmasTimerSound"><input id="xmasTimerSound" type="checkbox" checked><span>Festive timer sounds</span></label>
        <p id="xmasTimerMessage" class="xmas-timer-message" role="status" aria-live="polite">Set your time and start the timer.</p>
      </div>
    </div>`;
  // A non-blocking visual backdrop: blur the raffle behind the floating timer,
  // but preserve drag, close and underlying game state. Fullscreen re-parents both.
  const backdrop = document.createElement('div');
  backdrop.id = 'christmasTimerBackdrop';
  backdrop.className = 'xmas-timer-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');
  backdrop.hidden = true;
  document.body.append(backdrop, panel);

  const $ = id => panel.querySelector('#' + id);
  const minutesInput = $('xmasTimerMinutes'), secondsInput = $('xmasTimerSeconds');
  const display = $('xmasTime'), stateLabel = $('xmasTimerState'), ring = $('xmasTimerRing');
  const startButton = $('xmasTimerStart'), pauseButton = $('xmasTimerPause'), stopButton = $('xmasTimerStop'), resetButton = $('xmasTimerReset');
  const modeUpButton = $('xmasModeUp'), modeDownButton = $('xmasModeDown');
  const subtitle = $('xmasTimerHelp'), fields = panel.querySelector('.xmas-timer-fields'), presets = panel.querySelector('.xmas-timer-presets');
  const message = $('xmasTimerMessage'), soundBox = $('xmasTimerSound');
  const headerDigits = document.getElementById('timerHeaderRemaining');
  const dragHandle = $('xmasTimerDragHandle');

  let timerMode = 'down', selectedSeconds = 300, remainingSeconds = 300, phase = 'ready', endAt = 0, interval = null;
  // The two timer modes retain independent elapsed/remaining time and status.
  // A mode change automatically pauses the active mode; it never erases progress.
  const modeStates = {
    up:   { remainingSeconds: 0, phase: 'ready' },
    down: { remainingSeconds: 300, selectedSeconds: 300, phase: 'ready' }
  };
  let lastWholeSecond = -1, audioContext = null, hadPosition = false, drag = null;
  const limit = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const fmt = (value, direction = timerMode) => {
    // Count-up displays elapsed whole seconds, countdown displays remaining
    // whole seconds. Both stay at MM:SS regardless of mode, for consistency.
    const whole = Math.max(0, direction === 'up' ? Math.floor(value + .000001) : Math.ceil(value - .000001));
    return String(Math.floor(whole / 60)).padStart(2, '0') + ':' + String(whole % 60).padStart(2, '0');
  };
  const open = () => !panel.hidden;
  const getSeconds = () => {
    const min = limit(Math.floor(Number(minutesInput.value) || 0), 0, 999);
    const sec = limit(Math.floor(Number(secondsInput.value) || 0), 0, 59);
    minutesInput.value = String(min);secondsInput.value = String(sec).padStart(2, '0');
    return min * 60 + sec;
  };
  const updateHeader = () => {
    const active = phase === 'running' || phase === 'paused' || phase === 'done';
    launch.classList.toggle('has-countdown', active);
    launch.classList.toggle('timer-finished', phase === 'done');
    launch.setAttribute('aria-expanded', String(open()));
    const label = timerMode === 'up' ? 'Count Up' : 'Count Down';
    launch.setAttribute('aria-label', active ? `${label} timer: ${fmt(remainingSeconds)}. ${phase}.` : 'Timer');
    launch.dataset.tip = active ? `${label} · ${fmt(remainingSeconds)}` : 'Timer';
    if (headerDigits) { headerDigits.textContent = fmt(remainingSeconds); headerDigits.hidden = !active; }
  };

  function playTone(hz, duration, at, volume = .055, type = 'sine') {
    if (!soundBox.checked) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioContext) audioContext = new AC();
      if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
      const now = audioContext.currentTime + at, osc = audioContext.createOscillator(), gain = audioContext.createGain();
      osc.type = type;osc.frequency.setValueAtTime(hz, now);
      gain.gain.setValueAtTime(.00001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + .015);
      gain.gain.exponentialRampToValueAtTime(.00001, now + duration);
      osc.connect(gain);gain.connect(audioContext.destination);
      osc.start(now);osc.stop(now + duration + .02);
    } catch {} // The countdown itself must always work without audio.
  }
  // Festive clockwork tick. Louder and clearer than V34, still softer than
  // a reveal fanfare. Tones overlap briefly instead of making harsh static.
  const tickSound = (urgent = false) => {
    playTone(urgent ? 1318.5 : 1046.5, urgent ? .112 : .088, 0, urgent ? .145 : .103, 'triangle');
    playTone(urgent ? 880 : 698.46, urgent ? .090 : .074, .008, urgent ? .060 : .043, 'sine');
  };
  function finishSound() {
    [659.25,783.99,987.77,1318.5].forEach((hz,i)=>playTone(hz,.48,i*.13,.09));
    [523.25,659.25,783.99].forEach((hz,i)=>playTone(hz,.65,.5+i*.09,.055,'triangle'));
  }

  function wholeSecond() {
    return timerMode === 'up'
      ? Math.max(0, Math.floor(remainingSeconds + .000001))
      : Math.max(0, Math.ceil(remainingSeconds - .000001));
  }
  function syncElapsed() {
    if (phase !== 'running') return;
    remainingSeconds = timerMode === 'up'
      ? Math.max(0, (Date.now() - endAt) / 1000)
      : Math.max(0, (endAt - Date.now()) / 1000);
  }
  function paint() {
    const whole = wholeSecond();
    panel.dataset.timerMode = timerMode;
    subtitle.textContent = timerMode === 'up' ? 'ELAPSED TIME' : 'TIME REMAINING';
    display.setAttribute('aria-label', timerMode === 'up' ? 'Elapsed time' : 'Time remaining');
    display.textContent = fmt(remainingSeconds);
    // Keep the timer circle and number size stable while its digits change.
    display.classList.toggle('is-long', (timerMode === 'down' ? selectedSeconds : remainingSeconds) >= 100 * 60);
    stateLabel.textContent = timerMode === 'up'
      ? (phase === 'running' ? 'COUNTING UP' : phase === 'paused' ? 'PAUSED' : phase === 'stopped' ? 'STOPPED' : 'READY TO START')
      : (phase === 'done' ? "TIME'S UP!" : phase === 'running' ? 'COUNTING DOWN' : phase === 'paused' ? 'PAUSED' : 'READY TO START');
    // Up: the golden ring fills every minute, then begins a new lap. Down:
    // the golden ring depletes against the configured duration.
    const ringFraction = timerMode === 'up'
      ? ((remainingSeconds % 60) / 60)
      : (remainingSeconds / Math.max(1, selectedSeconds));
    ring.style.setProperty('--xmas-timer-progress', (100 * limit(ringFraction, 0, 1)).toFixed(2) + '%');
    panel.classList.toggle('is-finished', timerMode === 'down' && phase === 'done');
    panel.classList.toggle('is-running', phase === 'running');
    panel.classList.toggle('is-urgent', timerMode === 'down' && phase === 'running' && whole > 0 && whole <= 10);
    startButton.textContent = phase === 'paused' ? '▶ RESUME' : (phase === 'stopped' || phase === 'done') ? '▶ START AGAIN' : '▶ START';
    startButton.disabled = phase === 'running';
    pauseButton.disabled = phase !== 'running';
    stopButton.hidden = timerMode !== 'up';
    stopButton.disabled = timerMode !== 'up' || !['running','paused'].includes(phase);
    fields.hidden = timerMode === 'up';
    presets.hidden = timerMode === 'up';
    modeUpButton.classList.toggle('is-selected', timerMode === 'up');
    modeDownButton.classList.toggle('is-selected', timerMode === 'down');
    modeUpButton.setAttribute('aria-pressed', String(timerMode === 'up'));
    modeDownButton.setAttribute('aria-pressed', String(timerMode === 'down'));
    for (const field of [minutesInput, secondsInput]) field.disabled = timerMode === 'up' || phase === 'running';
    panel.querySelectorAll('[data-xmas-preset]').forEach(btn => btn.disabled = timerMode === 'up' || phase === 'running');
    if (whole !== lastWholeSecond) { lastWholeSecond = whole; updateHeader(); }
  }
  function stopInterval() { if (interval !== null) { clearInterval(interval); interval = null; } }
  function tick() {
    if (phase !== 'running') return;
    const previous = wholeSecond();
    syncElapsed();
    const nowWhole = wholeSecond();
    if (nowWhole > 0 && nowWhole !== previous) tickSound(timerMode === 'down' && nowWhole <= 10);
    if (timerMode === 'down' && remainingSeconds <= 0) {
      remainingSeconds = 0; phase = 'done'; stopInterval();finishSound();
      message.textContent = "Time's up!";
    }
    paint();
  }
  function unlockAudio() {
    if (!soundBox.checked) return;
    try {
      const AC=window.AudioContext||window.webkitAudioContext;
      if(AC && !audioContext) audioContext=new AC();
      audioContext?.resume?.().catch?.(()=>{});
    } catch {}
  }
  function start() {
    if (phase === 'running') return;
    unlockAudio();
    if (timerMode === 'down') {
      if (phase !== 'paused') {
        selectedSeconds = getSeconds();
        if (selectedSeconds < 1) { message.textContent = 'Please set at least one second.'; minutesInput.focus(); return; }
        remainingSeconds = selectedSeconds;
      }
      endAt = Date.now() + remainingSeconds * 1000;
    } else {
      // Start again after STOP resets to zero; PAUSE/RESUME retains elapsed time.
      if (phase !== 'paused') remainingSeconds = 0;
      endAt = Date.now() - remainingSeconds * 1000;
    }
    phase = 'running'; message.textContent = timerMode === 'up' ? 'Stopwatch is running.' : 'Timer is running.';
    stopInterval(); interval = setInterval(tick, 85); paint();
  }
  function pause() {
    if (phase !== 'running') return;
    syncElapsed();
    stopInterval();phase = 'paused';message.textContent = 'Paused — resume when you’re ready.';paint();
  }
  function stop() {
    if (timerMode !== 'up' || !['running','paused'].includes(phase)) return;
    syncElapsed();stopInterval();phase = 'stopped';
    message.textContent = `Final elapsed time: ${fmt(remainingSeconds)}.`;paint();
  }
  function reset() {
    stopInterval();
    if (timerMode === 'up') {
      remainingSeconds = 0;
      message.textContent = 'Ready to count up from 00:00.';
    } else {
      selectedSeconds = getSeconds() || selectedSeconds;
      if (!Number.isFinite(selectedSeconds) || selectedSeconds < 1) selectedSeconds = 300;
      remainingSeconds = selectedSeconds;
      message.textContent = 'Ready for a new timer.';
    }
    phase = 'ready';lastWholeSecond = -1;paint();
  }
  function newPreset(seconds) {
    if (timerMode !== 'down') return;
    minutesInput.value = String(Math.floor(seconds / 60));secondsInput.value = String(seconds % 60).padStart(2, '0');
    stopInterval();phase = 'ready';selectedSeconds = remainingSeconds = seconds;lastWholeSecond = -1;
    message.textContent = `Ready for ${fmt(seconds)}.`;paint();
  }
  function editTime() {
    if (timerMode !== 'down' || phase === 'running') return;
    if (phase === 'paused' || phase === 'done') phase = 'ready';
    selectedSeconds = getSeconds();remainingSeconds = selectedSeconds;lastWholeSecond = -1;
    message.textContent = selectedSeconds ? 'Press Start when you’re ready.' : 'Please set at least one second.';
    paint();
  }
  function setMode(nextMode) {
    if (!['up','down'].includes(nextMode) || nextMode === timerMode) return;
    // Preserve elapsed/remaining time when moving between modes. A running
    // timer is automatically paused, never reset, before changing modes.
    if (phase === 'running') { syncElapsed();stopInterval();phase='paused'; }
    if (timerMode === 'down') {
      if (phase === 'ready') {
        selectedSeconds = getSeconds();
        remainingSeconds = selectedSeconds;
      }
      modeStates.down = { phase, remainingSeconds, selectedSeconds };
    } else {
      modeStates.up = { phase, remainingSeconds };
    }
    timerMode = nextMode;
    const snapshot=modeStates[nextMode];
    phase=snapshot.phase;
    remainingSeconds=snapshot.remainingSeconds;
    if (nextMode === 'down') selectedSeconds=snapshot.selectedSeconds;
    lastWholeSecond=-1;
    if (nextMode === 'up') {
      message.textContent = phase === 'paused' ? 'Count Up paused — press Resume.' : phase === 'stopped' ? `Final elapsed time: ${fmt(remainingSeconds)}.` : 'Start from 00:00. Press Stop to finish.';
    } else {
      message.textContent = phase === 'paused' ? 'Count Down paused — press Resume.' : phase === 'done' ? "Time's up!" : 'Set your time and start the timer.';
    }
    paint();
  }
  function placeDefault() {
    const rect = panel.getBoundingClientRect();
    const w = rect.width || Math.min(640, window.innerWidth - 20);
    const h = rect.height || 0;
    const x = Math.max(10, (window.innerWidth - w) / 2);
    const y = Math.max(10, (window.innerHeight - h) / 2);
    panel.style.left = Math.round(x) + 'px';panel.style.top = Math.round(y) + 'px';
  }
  function stayOnScreen() {
    if (!open()) return;
    const rect = panel.getBoundingClientRect();
    const left = limit(rect.left, 8, Math.max(8, window.innerWidth - rect.width - 8));
    const top = limit(rect.top, 8, Math.max(8, window.innerHeight - rect.height - 8));
    panel.style.left = Math.round(left) + 'px';panel.style.top = Math.round(top) + 'px';
  }
  function adoptFullscreenLayer() {
    const parent = document.fullscreenElement || document.body;
    // Keep the dim/blur layer below the panel in the fullscreen top layer.
    if(backdrop.parentNode !== parent || panel.parentNode !== parent) parent.append(backdrop, panel);
  }
  function show() {
    if (open()) {hide();return;}
    adoptFullscreenLayer();
    backdrop.hidden=false;
    panel.hidden = false;
    if (!hadPosition) {placeDefault(); hadPosition = true;} else stayOnScreen();
    updateHeader();$('xmasTimerClose').focus({preventScroll:true});
  }
  function hide() {
    if (!open()) return;
    panel.hidden = true;backdrop.hidden=true;drag = null;
    updateHeader();(document.fullscreenElement?fullscreenLaunch:launch).focus({preventScroll:true});
  }
  function fullscreenSync() {
    adoptFullscreenLayer();
    fullscreenLaunch.hidden = !document.fullscreenElement;
    if (open()) stayOnScreen();
  }

  // When the raffle stage itself is fullscreen, show a small independent
  // launcher inside that element so the timer remains accessible.
  const fullscreenLaunch = document.createElement('button');
  fullscreenLaunch.id = 'fullscreenChristmasTimer';
  fullscreenLaunch.type = 'button';
  fullscreenLaunch.className = 'fullscreen-xmas-timer-launch';
  fullscreenLaunch.textContent = '⏱';
  fullscreenLaunch.title = 'Timer';
  fullscreenLaunch.setAttribute('aria-label','Timer');
  fullscreenLaunch.hidden = true;
  stage.append(fullscreenLaunch);

  launch.addEventListener('click', show);
  fullscreenLaunch.addEventListener('click', show);
  $('xmasTimerClose').addEventListener('click', hide);
  startButton.addEventListener('click', start);
  pauseButton.addEventListener('click', pause);
  stopButton.addEventListener('click', stop);
  resetButton.addEventListener('click', reset);
  modeUpButton.addEventListener('click', () => setMode('up'));
  modeDownButton.addEventListener('click', () => setMode('down'));
  [minutesInput, secondsInput].forEach(field => { field.addEventListener('change', editTime);field.addEventListener('input', () => { if (phase !== 'running') { phase = 'ready'; }}); });
  panel.querySelectorAll('[data-xmas-preset]').forEach(button => button.addEventListener('click', () => newPreset(Number(button.dataset.xmasPreset))));
  document.addEventListener('keydown', event => {if (event.key === 'Escape' && open()) hide();});
  panel.addEventListener('keydown', event => { if (event.code === 'Space' || event.key === ' ') event.stopPropagation(); });
  document.addEventListener('keydown', event => {
    if (open() && (event.code === 'Space' || event.key === ' ') && !panel.contains(event.target)) {
      // Prevent the host's SPACE-to-draw shortcut while the floating timer is open.
      event.preventDefault();event.stopImmediatePropagation();
    }
  }, true);
  dragHandle.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('button') || window.innerWidth < 350) return;
    const rect = panel.getBoundingClientRect();
    drag = {pointer:event.pointerId,dx:event.clientX - rect.left,dy:event.clientY - rect.top};
    dragHandle.setPointerCapture?.(event.pointerId);
    panel.classList.add('dragging');
  });
  dragHandle.addEventListener('pointermove', event => {
    if (!drag || drag.pointer !== event.pointerId) return;
    const rect = panel.getBoundingClientRect();
    panel.style.left = Math.round(limit(event.clientX - drag.dx, 8, Math.max(8, window.innerWidth - rect.width - 8))) + 'px';
    panel.style.top = Math.round(limit(event.clientY - drag.dy, 8, Math.max(8, window.innerHeight - rect.height - 8))) + 'px';
  });
  const endDrag = () => {drag=null;panel.classList.remove('dragging');};
  dragHandle.addEventListener('pointerup', endDrag);dragHandle.addEventListener('pointercancel', endDrag);
  document.addEventListener('fullscreenchange', fullscreenSync);
  window.addEventListener('resize', stayOnScreen);
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('pagehide', () => {stopInterval();backdrop.hidden=true;audioContext?.close?.().catch(()=>{});});
  paint();updateHeader();

  // Lightweight diagnostic surface for regression tests (read-only).
  window.ChristmasTimer = {
    getStatus: () => ({mode:timerMode,phase,remainingSeconds,selectedSeconds,visible:open(),blurVisible:!backdrop.hidden,sound:soundBox.checked}),
    open: show,
    close: hide
  };
})();
