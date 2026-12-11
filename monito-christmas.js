/* Decorative snowfall. It never touches gift identities or pairing state. */
(() => {
  'use strict';
  const canvas = document.getElementById('giftSnow');
  const toggle = document.getElementById('snowGift');
  if (!canvas || !toggle) return;
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) { toggle.disabled = true; toggle.title = 'Snow is unavailable'; return; }
  const KEY = 'eventlive_monito_snow_v1';
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let enabled = !motion?.matches, frame = 0, last = 0, width = 1, height = 1, ratio = 1;
  let flakes = [];
  try { const saved = localStorage.getItem(KEY); if (saved === 'on' || saved === 'off') enabled = saved === 'on'; } catch {}

  function stop() { if (frame) cancelAnimationFrame(frame); frame = 0; last = 0; }
  function paint(seconds = 0) {
    ctx.clearRect(0, 0, width, height);
    if (!enabled) return;
    const light = document.body.classList.contains('light');
    for (const flake of flakes) {
      if (seconds) {
        flake.y += flake.speed * seconds;
        flake.x += Math.sin(flake.y * .014 + flake.phase) * 4 * seconds;
        if (flake.y > height + 5) { flake.y = -5; flake.x = Math.random() * width; }
      }
      ctx.globalAlpha = flake.alpha;
      ctx.fillStyle = light ? '#527764' : '#fff7df';
      ctx.beginPath(); ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function tick(now) {
    frame = 0;
    if (!enabled || document.hidden || motion?.matches) { last = 0; return; }
    if (!last || now - last >= 1000 / 30) {
      paint(last ? Math.min(.08, (now - last) / 1000) : 0);
      last = now;
    }
    frame = requestAnimationFrame(tick);
  }
  function resume() {
    stop(); paint();
    if (enabled && !document.hidden && !motion?.matches) frame = requestAnimationFrame(tick);
  }
  function resize() {
    width = Math.max(1, window.innerWidth); height = Math.max(1, window.innerHeight);
    ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const count = width < 650 ? 20 : 34;
    flakes = Array.from({ length: count }, () => ({
      x: Math.random() * width, y: Math.random() * height, radius: .7 + Math.random() * 1.6,
      speed: 9 + Math.random() * 15, phase: Math.random() * Math.PI * 2, alpha: .16 + Math.random() * .30
    }));
    resume();
  }
  function setSnow(value, persist = true) {
    enabled = !!value;
    toggle.setAttribute('aria-pressed', String(enabled));
    toggle.setAttribute('aria-label', enabled ? 'Turn snow off' : 'Turn snow on');
    toggle.title = enabled ? (motion?.matches ? 'Snow on · still for reduced motion' : 'Turn gentle snow off') : 'Turn gentle snow on';
    document.body.dataset.snow = enabled ? 'on' : 'off';
    if (persist) try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch {}
    resume();
  }
  toggle.addEventListener('click', () => setSnow(!enabled));
  window.addEventListener('resize', resize);
  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', resume);
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : resume());
  motion?.addEventListener?.('change', () => setSnow(enabled, false));
  window.GiftChristmas = { setSnow, refresh: resume, status: () => ({ enabled, animated: !!frame, count: flakes.length, reducedMotion: !!motion?.matches }) };
  resize(); setSnow(enabled, false);
})();
