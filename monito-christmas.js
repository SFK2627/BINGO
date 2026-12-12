/* Event Live V14 — layered, adjustable Christmas snow.
 * Decoration preferences are separate from the gift-exchange state.
 * One bounded animation loop; changing density keeps the existing flakes.
 */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const canvas = byId('giftSnow'), toggle = byId('snowGift');
  if (!canvas || !toggle) return;
  let ctx;
  try { ctx = canvas.getContext('2d', { alpha: true }); } catch {}
  if (!ctx) { toggle.disabled = true; toggle.title = 'Snow is unavailable'; return; }

  const panel = byId('snowPanel'), closeButton = byId('snowClose');
  const densityInput = byId('snowDensity'), densityOut = byId('snowDensityOut');
  const statusText = byId('snowStatus'), summary = byId('snowSummary');
  const presetButtons = [...document.querySelectorAll('[data-snow-preset]')];
  const KEY = 'eventlive_monito_snow_v2', OLD_KEY = 'eventlive_monito_snow_v1';
  const PRESETS = Object.freeze({ off: 0, light: 25, medium: 60, heavy: 100 });
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const protectSelector = '.gift-nav,.gift-event-copy,.gift-stats,.stage-guidance,.gift-card-head,.gift-result,.gift-ready-hint,.pair-actions,.gift-footer,.history-header,.history-pager,.pair-names,.pair-no,.pairs-empty,[data-snow-protect],button,input,select,textarea';
  let density = PRESETS.medium, lastNonzero = density, frame = 0, lastPaint = 0;
  let width = 1, height = 1, ratio = 1, budget = 1, activeCount = 0, paintedCount = 0;
  let pageActive = true, zonesDirty = true, safeZones = [], spriteTheme = '', spriteRatio = 0;
  let returnFocus = null, migrate = false;
  const flakes = [], layers = [[], [], []], sprites = [];

  function validPercent(value, nonzero = false) {
    return typeof value === 'number' && Number.isInteger(value) && value >= (nonzero ? 1 : 0) && value <= 100;
  }
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved?.version !== 2 || !validPercent(saved.density)) throw Error('Invalid snow preference');
      density = saved.density;
      lastNonzero = validPercent(saved.lastNonzero, true) ? saved.lastNonzero : density || PRESETS.medium;
    } else {
      const legacy = localStorage.getItem(OLD_KEY);
      if (legacy === 'off' || legacy === 'on') {
        density = legacy === 'off' ? 0 : PRESETS.medium;
        migrate = true;
      }
    }
  } catch {
    // A damaged/blocked decoration preference must never block the live game.
    density = PRESETS.medium; lastNonzero = PRESETS.medium;
    try {
      const legacy = localStorage.getItem(OLD_KEY);
      if (legacy === 'off' || legacy === 'on') {
        density = legacy === 'off' ? 0 : PRESETS.medium; migrate = true;
      }
    } catch {}
  }
  if (density > 0) lastNonzero = density;

  function presetName() {
    return Object.keys(PRESETS).find(key => PRESETS[key] === density) || 'custom';
  }
  function label() {
    const name = presetName();
    return name[0].toUpperCase() + name.slice(1);
  }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify({ version: 2, density, lastNonzero })); } catch {}
  }
  function updateControls() {
    const name = label();
    if (densityInput) {
      densityInput.value = String(density);
      densityInput.setAttribute('aria-valuetext', density ? name + ' snowfall, ' + density + ' percent' : 'Snow off');
    }
    if (densityOut) densityOut.textContent = density + '%';
    if (summary) summary.textContent = name;
    if (statusText) statusText.textContent = !density ? 'Snow is off. Choose a level to bring it back.'
      : motion?.matches ? name + ' snow · still for reduced motion.'
      : name + ' snowfall · changes appear immediately.';
    for (const button of presetButtons) button.setAttribute('aria-pressed', String(button.dataset.snowPreset === presetName()));
    toggle.removeAttribute?.('aria-pressed');
    toggle.setAttribute('aria-label', 'Snowfall settings: ' + name + (density ? ', ' + density + ' percent' : ''));
    toggle.title = 'Adjust snowfall';
    document.body.dataset.snow = density ? 'on' : 'off';
    document.body.dataset.snowDensity = String(density);
    document.body.dataset.snowPreset = presetName();
  }

  function makeFlake(index) {
    const layer = index % 7 === 0 ? 2 : index % 3 === 0 ? 1 : 0;
    const flake = {
      index, layer, x: Math.random() * width, y: Math.random() * height,
      phase: Math.random() * Math.PI * 2, age: Math.random() * 20,
      speed: [16, 27, 39][layer] + Math.random() * [13, 17, 20][layer],
      sway: [5, 9, 15][layer] + Math.random() * 5,
      alpha: [.48, .67, .82][layer] + Math.random() * .13,
      size: [2.5, 4, 6.3][layer] * (.8 + Math.random() * .35),
      turn: Math.random() * Math.PI * 2,
      spin: (Math.random() - .5) * .24
    };
    flakes.push(flake); layers[layer].push(flake);
    return flake;
  }
  function densityCount() {
    return density ? Math.max(1, Math.round(budget * density / 100)) : 0;
  }
  function makeSprites(light) {
    spriteTheme = light ? 'light' : 'dark'; spriteRatio = ratio; sprites.length = 0;
    for (let layer = 0; layer < 3; layer++) {
      const sprite = document.createElement('canvas');
      const logical = 30, center = logical / 2;
      sprite.width = sprite.height = Math.round(logical * ratio);
      const c = sprite.getContext('2d');
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      c.lineCap = 'round'; c.lineJoin = 'round';
      c.shadowColor = light ? '#446b8a' : '#b7deff';
      c.shadowBlur = light ? 2.8 : 2.1;
      c.fillStyle = '#ffffff'; c.strokeStyle = light ? '#e6f6ff' : '#fffaf0';
      if (layer < 2) {
        c.beginPath(); c.arc(center, center, layer === 0 ? 5.2 : 6.2, 0, Math.PI * 2); c.fill();
        if (light) { c.shadowBlur = 0; c.lineWidth = 1; c.strokeStyle = '#87a8bc'; c.stroke(); }
      } else {
        c.lineWidth = 1.65;
        for (let arm = 0; arm < 6; arm++) {
          c.save(); c.translate(center, center); c.rotate(arm * Math.PI / 3);
          c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -9);
          c.moveTo(0, -5); c.lineTo(-2.8, -7.1); c.moveTo(0, -5); c.lineTo(2.8, -7.1);
          c.stroke(); c.restore();
        }
        c.shadowBlur = 0; c.fillStyle = '#ffffff'; c.beginPath(); c.arc(center, center, 1.6, 0, Math.PI * 2); c.fill();
      }
      sprites.push(sprite);
    }
  }
  function collectSafeZones() {
    zonesDirty = false;
    const zones = [];
    for (const el of document.querySelectorAll(protectSelector)) {
      if (el.hidden || el.closest?.('[hidden],dialog:not([open])')) continue;
      const rect = el.getBoundingClientRect?.();
      if (!rect || !rect.width || !rect.height || rect.right < 0 || rect.bottom < 0 || rect.left > width || rect.top > height) continue;
      const style = window.getComputedStyle?.(el);
      // Keep the name card protected from the first reveal frame. Its opacity
      // can still be zero when the class mutation starts the entrance animation.
      const revealedResult = el.classList?.contains('gift-result') && el.closest?.('.gift-card')?.classList.contains('is-revealed');
      if (style && (style.display === 'none' || (!revealedResult && (style.visibility === 'hidden' || Number(style.opacity) === 0)))) continue;
      const pad = el.classList?.contains('gift-result') ? 18 : 5;
      const zone = { left: rect.left - pad, top: rect.top - pad, right: rect.right + pad, bottom: rect.bottom + pad };
      if (zones.some(x => x.left <= zone.left && x.top <= zone.top && x.right >= zone.right && x.bottom >= zone.bottom)) continue;
      // Drop rectangles covered by this larger one to keep each paint inexpensive.
      for (let i = zones.length - 1; i >= 0; i--)
        if (zone.left <= zones[i].left && zone.top <= zones[i].top && zone.right >= zones[i].right && zone.bottom >= zones[i].bottom) zones.splice(i, 1);
      zones.push(zone);
    }
    safeZones = zones;
  }
  function isProtected(x, y, r) {
    return safeZones.some(zone => x + r > zone.left && x - r < zone.right && y + r > zone.top && y - r < zone.bottom);
  }
  function paint(seconds = 0) {
    ctx.clearRect(0, 0, width, height); paintedCount = 0;
    if (!density) return;
    if (zonesDirty) collectSafeZones();
    const light = document.body.classList.contains('light');
    if (spriteTheme !== (light ? 'light' : 'dark') || spriteRatio !== ratio) makeSprites(light);
    for (const layer of layers) for (const flake of layer) {
      if (flake.index >= activeCount) continue;
      if (seconds) {
        flake.age += seconds; flake.y += flake.speed * seconds;
        flake.x += (Math.sin(flake.age * .48 + flake.phase) * flake.sway + 3 + flake.layer * 2) * seconds;
        flake.turn += flake.spin * seconds;
        if (flake.y > height + 16) { flake.y = -16; flake.x = Math.random() * width; }
        if (flake.x > width + 16) flake.x = -16;
        else if (flake.x < -16) flake.x = width + 16;
      }
      const drawnRadius = flake.size * 1.55;
      if (isProtected(flake.x, flake.y, drawnRadius)) continue;
      ctx.globalAlpha = Math.min(1, flake.alpha + (light ? .08 : 0));
      if (flake.layer === 2) {
        ctx.save(); ctx.translate(flake.x, flake.y); ctx.rotate(flake.turn);
        ctx.drawImage(sprites[flake.layer], -drawnRadius, -drawnRadius, drawnRadius * 2, drawnRadius * 2); ctx.restore();
      } else ctx.drawImage(sprites[flake.layer], flake.x - drawnRadius, flake.y - drawnRadius, drawnRadius * 2, drawnRadius * 2);
      paintedCount++;
    }
    ctx.globalAlpha = 1;
  }
  function canAnimate() {
    return density > 0 && pageActive && !document.hidden && !motion?.matches;
  }
  function stop() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0; lastPaint = 0;
  }
  function tick(now) {
    frame = 0;
    if (!canAnimate()) { lastPaint = 0; return; }
    // A small clock tolerance avoids falling to 20 fps when 60 Hz frame times
    // round just below the exact 33.333... ms boundary.
    if (!lastPaint || now - lastPaint >= 1000 / 30 - .6) {
      paint(lastPaint ? Math.min(.08, (now - lastPaint) / 1000) : 0); lastPaint = now;
    }
    frame = requestAnimationFrame(tick);
  }
  function ensureLoop() {
    if (!canAnimate()) { stop(); return; }
    if (!frame) frame = requestAnimationFrame(tick);
  }
  function refresh() {
    zonesDirty = true;
    if (pageActive && !document.hidden) paint(0);
    ensureLoop();
  }
  function resize() {
    const previousWidth = width, previousHeight = height;
    width = Math.max(1, window.innerWidth); height = Math.max(1, window.innerHeight);
    ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    for (const flake of flakes) { flake.x *= width / previousWidth; flake.y *= height / previousHeight; }
    const cap = width < 700 ? 230 : 420, floor = width < 700 ? 110 : 190;
    budget = Math.min(cap, Math.max(floor, Math.round(Math.sqrt(width * height) * .38)));
    while (flakes.length < budget) makeFlake(flakes.length);
    activeCount = densityCount(); refresh();
  }
  function setDensity(value, save = true) {
    if ((typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === '') return false;
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return false;
    density = Math.round(Math.max(0, Math.min(100, numeric)));
    if (density > 0) lastNonzero = density;
    activeCount = densityCount(); updateControls();
    if (save) persist();
    if (pageActive && !document.hidden) paint(0);
    ensureLoop(); return true;
  }
  function setPreset(value, save = true) {
    return Object.hasOwn(PRESETS, value) ? setDensity(PRESETS[value], save) : false;
  }
  function setSnow(value, save = true) {
    return setDensity(value ? density || lastNonzero : 0, save);
  }
  function closePanel(restoreFocus = true) {
    if (!panel || panel.hidden) return;
    panel.hidden = true; toggle.setAttribute('aria-expanded', 'false'); zonesDirty = true;
    if (restoreFocus) (returnFocus?.isConnected === false ? toggle : returnFocus || toggle).focus?.({ preventScroll: true });
    returnFocus = null; refresh();
  }
  function openPanel() {
    if (!panel) return;
    if (!panel.hidden) { closePanel(); return; }
    returnFocus = document.activeElement || toggle;
    panel.hidden = false; toggle.setAttribute('aria-expanded', 'true');
    zonesDirty = true; (densityInput || closeButton)?.focus?.({ preventScroll: true }); refresh();
  }
  toggle.setAttribute('aria-controls', 'snowPanel'); toggle.setAttribute('aria-expanded', 'false');
  toggle.addEventListener('click', openPanel);
  closeButton?.addEventListener('click', () => closePanel());
  densityInput?.addEventListener('input', () => setDensity(densityInput.value));
  for (const button of presetButtons) button.addEventListener('click', () => setPreset(button.dataset.snowPreset));
  document.addEventListener('pointerdown', event => {
    if (panel && !panel.hidden && !panel.contains(event.target) && !toggle.contains(event.target)) closePanel(false);
  });
  document.addEventListener('focusin', event => {
    if (panel && !panel.hidden && !panel.contains(event.target) && !toggle.contains(event.target)) closePanel(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && panel && !panel.hidden) { event.preventDefault(); closePanel(); }
  });
  // Actual content changes are measured once, outside the particle loop.
  if (window.MutationObserver) {
    const observer = new MutationObserver(() => {
      zonesDirty = true;
      if (!frame && density && pageActive && !document.hidden) {
        frame = requestAnimationFrame(() => { frame = 0; refresh(); });
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'open'] });
  } else {
    document.addEventListener('click', () => { zonesDirty = true; });
  }
  window.addEventListener('resize', resize);
  window.addEventListener('pagehide', () => { pageActive = false; stop(); closePanel(false); });
  window.addEventListener('pageshow', () => { pageActive = true; refresh(); });
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : refresh());
  motion?.addEventListener?.('change', () => { updateControls(); refresh(); });

  window.GiftChristmas = {
    setSnow, setDensity, setPreset, refresh,
    status: () => ({
      enabled: density > 0, density, preset: presetName(), lastNonzero,
      animated: canAnimate() && !!frame, count: activeCount, paintedCount,
      bufferedCount: flakes.length, maximumCount: budget, reducedMotion: !!motion?.matches,
      panelOpen: !!panel && !panel.hidden, protectedZones: safeZones.length
    })
  };
  if (panel) panel.hidden = true;
  resize(); updateControls();
  if (migrate) persist();
})();

