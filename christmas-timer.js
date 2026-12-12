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
  const startButton = $('xmasTimerStart'), pauseButton = $('xmasTimerPause'), resetButton = $('xmasTimerReset');
  const message = $('xmasTimerMessage'), soundBox = $('xmasTimerSound');
  const headerDigits = document.getElementById('timerHeaderRemaining');
  const dragHandle = $('xmasTimerDragHandle');

  let selectedSeconds = 300, remainingSeconds = 300, phase = 'ready', endAt = 0, interval = null;
  let lastWholeSecond = -1, audioContext = null, hadPosition = false, drag = null;
  const limit = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const fmt = value => {
    const whole = Math.max(0, Math.ceil(value - .000001));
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
    launch.setAttribute('aria-label', active ? `Timer: ${fmt(remainingSeconds)}. ${phase}.` : 'Timer');
    launch.dataset.tip = active ? `Timer · ${fmt(remainingSeconds)}` : 'Timer';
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

  function paint() {
    const whole = Math.max(0, Math.ceil(remainingSeconds - .000001));
    display.textContent = fmt(remainingSeconds);
    // Keep the digit font size constant for the entire configured timer.
    display.classList.toggle('is-long', selectedSeconds >= 100 * 60);
    stateLabel.textContent = phase === 'done' ? "TIME'S UP!" : phase === 'running' ? 'COUNTING DOWN' : phase === 'paused' ? 'PAUSED' : 'READY TO START';
    ring.style.setProperty('--xmas-timer-progress', (100 * limit(remainingSeconds / Math.max(1, selectedSeconds), 0, 1)).toFixed(2) + '%');
    panel.classList.toggle('is-finished', phase === 'done');
    panel.classList.toggle('is-running', phase === 'running');
    panel.classList.toggle('is-urgent', phase === 'running' && whole > 0 && whole <= 10);
    startButton.textContent = phase === 'paused' ? '▶ RESUME' : phase === 'done' ? '▶ START AGAIN' : '▶ START';
    startButton.disabled = phase === 'running';
    pauseButton.disabled = phase !== 'running';
    for (const field of [minutesInput, secondsInput]) field.disabled = phase === 'running';
    panel.querySelectorAll('[data-xmas-preset]').forEach(btn => btn.disabled = phase === 'running');
    if (whole !== lastWholeSecond) { lastWholeSecond = whole; updateHeader(); }
  }
  function stopInterval() { if (interval !== null) { clearInterval(interval); interval = null; } }
  function tick() {
    if (phase !== 'running') return;
    const previous = Math.ceil(remainingSeconds - .000001);
    remainingSeconds = Math.max(0, (endAt - Date.now()) / 1000);
    const nowWhole = Math.ceil(remainingSeconds - .000001);
    if (nowWhole > 0 && nowWhole !== previous) tickSound(nowWhole <= 10);
    if (remainingSeconds <= 0) {
      remainingSeconds = 0; phase = 'done'; stopInterval();finishSound();
      message.textContent = "Time's up!";
    }
    paint();
  }
  function start() {
    if (phase === 'running') return;
    if (soundBox.checked) {
      // Resume Web Audio inside the user gesture (autoplay-safe).
      try {
        const AC=window.AudioContext||window.webkitAudioContext;
        if(AC && !audioContext) audioContext=new AC();
        audioContext?.resume?.().catch?.(()=>{});
      } catch {}
    }
    if (phase === 'paused') {
      if (remainingSeconds <= 0) return;
    } else {
      selectedSeconds = getSeconds();
      if (selectedSeconds < 1) { message.textContent = 'Please set at least one second.'; minutesInput.focus(); return; }
      remainingSeconds = selectedSeconds;
    }
    endAt = Date.now() + remainingSeconds * 1000;
    phase = 'running'; message.textContent = 'Timer is running.';
    stopInterval(); interval = setInterval(tick, 85); paint();
  }
  function pause() {
    if (phase !== 'running') return;
    remainingSeconds = Math.max(0, (endAt - Date.now()) / 1000);
    stopInterval();phase = 'paused';message.textContent = 'Paused — resume when you’re ready.';paint();
  }
  function reset() {
    stopInterval();
    selectedSeconds = getSeconds() || selectedSeconds;
    if (!Number.isFinite(selectedSeconds) || selectedSeconds < 1) selectedSeconds = 300;
    remainingSeconds = selectedSeconds;phase = 'ready';lastWholeSecond = -1;
    message.textContent = 'Ready for a new timer.';paint();
  }
  function newPreset(seconds) {
    minutesInput.value = String(Math.floor(seconds / 60));secondsInput.value = String(seconds % 60).padStart(2, '0');
    stopInterval();phase = 'ready';selectedSeconds = remainingSeconds = seconds;lastWholeSecond = -1;
    message.textContent = `Ready for ${fmt(seconds)}.`;paint();
  }
  function editTime() {
    if (phase === 'running') return;
    if (phase === 'paused' || phase === 'done') phase = 'ready';
    selectedSeconds = getSeconds();remainingSeconds = selectedSeconds;lastWholeSecond = -1;
    message.textContent = selectedSeconds ? "Press Start when you're ready." : 'Please set at least one second.';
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
  resetButton.addEventListener('click', reset);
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
    getStatus: () => ({phase,remainingSeconds,selectedSeconds,visible:open(),blurVisible:!backdrop.hidden,sound:soundBox.checked}),
    open: show,
    close: hide
  };
})();
