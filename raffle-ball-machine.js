/* Event Live — the Bingo-style raffle drum.
 * This module never selects a winner. The host supplies the uniformly selected
 * entry; every eligible entry has one stable ball throughout the mixing scene.
 * Coordinates and motion are independent of canvas size. Repainting a progress
 * value (including after resize/theme changes) never advances or rerolls motion.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.RaffleBallMachine = api;
  root.initBallMachine = function (sc, entries, winner) {
    sc.ballMachine = api.create(entries, winner, { seed: sc.seed });
    return sc;
  };
  root.drawBallMachine = function (sc, progress) {
    return api.draw(sc, progress, { ctx, width: W, height: H, dpr,
      theme, light: document.body.classList.contains('light') });
  };
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const TAU = Math.PI * 2;
  const STEP = 1 / 90;
  const TOTAL_STEPS = 450;
  const PICK_STEP = 360;
  const COLORS = ['#f77b7e', '#ffc767', '#60c6dd', '#b09af2', '#7edab1',
    '#ffac74', '#a0bcec', '#ef8bba', '#e5d47b', '#88c7d0'];
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const smooth = t => t * t * (3 - 2 * t);

  function seeded(seed) {
    let state = (Number(seed) >>> 0) || 0x71a3bc09;
    return () => {
      state += 0x6D2B79F5;
      let v = state;
      v = Math.imul(v ^ v >>> 15, v | 1);
      v ^= v + Math.imul(v ^ v >>> 7, v | 61);
      return ((v ^ v >>> 14) >>> 0) / 4294967296;
    };
  }

  function motionSeed() {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const value = new Uint32Array(1);
      crypto.getRandomValues(value);
      return value[0];
    }
    return Date.now() >>> 0;
  }

  function entryLabel(entry) {
    return String(entry && typeof entry === 'object'
      ? (entry.name ?? entry.label ?? entry.number ?? '') : entry ?? '');
  }

  function briefLabel(label) {
    if (label.length <= 6) return label;
    if (/^[+\-\d.,]+$/.test(label)) return label;
    const words = label.trim().split(/\s+/);
    if (words.length > 1) return words.slice(0, 4).map(word => Array.from(word)[0]).join('');
    return Array.from(label).slice(0, 5).join('') + '…';
  }

  function create(entries, winner, options = {}) {
    if (!Array.isArray(entries)) throw new TypeError('Ball machine entries must be an array.');
    const seed = options.seed == null ? motionSeed() : Number(options.seed) >>> 0;
    const random = seeded(seed);
    const count = entries.length;
    const radius = Math.min(.18, .62 / Math.sqrt(Math.max(1, count)));
    const angleOffset = random() * TAU;
    const selectedIndex = winner == null ? -1 : entries.findIndex(entry =>
      entry === winner || (entry && winner && entry.id != null && entry.id === winner.id));
    if (winner != null && selectedIndex < 0) throw new Error('The selected ball must belong to the eligible pool.');
    const balls = entries.map((entry, index) => {
      const angle = angleOffset + index * 2.399963229728653;
      const distance = Math.sqrt((index + .5) / Math.max(1, count)) * (1 - radius - .045);
      const direction = random() * TAU;
      const speed = .9 + random() * .5;
      const label = entryLabel(entry);
      return { entry, id: entry && typeof entry === 'object' ? (entry.id ?? index) : index,
        index, label, shortLabel: briefLabel(label),
        colorIndex: Number.isInteger(entry?.colorIndex) ? entry.colorIndex % COLORS.length : index % COLORS.length,
        color: /^#[0-9a-f]{6}$/i.test(entry?.color || '') ? entry.color.toLowerCase() : COLORS[index % COLORS.length],
        x: Math.cos(angle) * distance, y: Math.sin(angle) * distance, r: radius,
        vx: Math.cos(direction) * speed, vy: Math.sin(direction) * speed,
        phase: random() * TAU, selected: index === selectedIndex, extracted: false };
    });
    const colorGroups = new Map();
    for (const ball of balls) { if (!colorGroups.has(ball.color)) colorGroups.set(ball.color, []); colorGroups.get(ball.color).push(ball); }
    return { seed, count, balls, colorGroups, radius, selectedIndex,
      selectedId: selectedIndex < 0 ? null : balls[selectedIndex].id,
      selectedEntry: selectedIndex < 0 ? null : entries[selectedIndex],
      progress: 0, steps: 0, elapsed: 0, phase: 'ready', selectedStart: null,
      wallContacts: 0, ballContacts: 0, cache: null, grid: null, hitboxes: null };
  }

  function wall(ball, model) {
    const limit = 1 - ball.r - .022;
    const distance = Math.hypot(ball.x, ball.y);
    if (distance <= limit || distance === 0) return;
    const nx = ball.x / distance, ny = ball.y / distance;
    ball.x = nx * limit; ball.y = ny * limit;
    const outward = ball.vx * nx + ball.vy * ny;
    if (outward > 0) {
      ball.vx -= 2 * outward * nx;
      ball.vy -= 2 * outward * ny;
      model.wallContacts++;
    }
  }

  function contacts(model) {
    const cellSize = model.radius * 2 + 1e-6;
    const dimension = Math.ceil(2.1 / cellSize) + 2;
    if (!model.grid) model.grid = { dimension, head: new Int32Array(dimension * dimension),
      next: new Int32Array(model.count) };
    const { head, next } = model.grid;
    head.fill(-1);
    for (const ball of model.balls) {
      if (ball.extracted) continue;
      const gx = clamp(Math.floor((ball.x + 1.05) / cellSize), 0, dimension - 1);
      const gy = clamp(Math.floor((ball.y + 1.05) / cellSize), 0, dimension - 1);
      const key = gy * dimension + gx;
      ball.cellX = gx; ball.cellY = gy;
      next[ball.index] = head[key]; head[key] = ball.index;
    }
    for (const a of model.balls) {
      if (a.extracted) continue;
      for (let gy = Math.max(0, a.cellY - 1); gy <= Math.min(dimension - 1, a.cellY + 1); gy++) {
        for (let gx = Math.max(0, a.cellX - 1); gx <= Math.min(dimension - 1, a.cellX + 1); gx++) {
          let index = head[gy * dimension + gx];
          while (index !== -1) {
            if (index > a.index) {
              const b = model.balls[index], dx = b.x - a.x, dy = b.y - a.y;
              const size = a.r + b.r, distance2 = dx * dx + dy * dy;
              if (distance2 < size * size && distance2 > 1e-12) {
                const distance = Math.sqrt(distance2), nx = dx / distance, ny = dy / distance;
                const correction = (size - distance) * .5;
                a.x -= nx * correction; a.y -= ny * correction;
                b.x += nx * correction; b.y += ny * correction;
                const incoming = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
                if (incoming < 0) {
                  a.vx += incoming * nx; a.vy += incoming * ny;
                  b.vx -= incoming * nx; b.vy -= incoming * ny;
                  model.ballContacts++;
                }
              }
            }
            index = next[index];
          }
        }
      }
    }
  }

  function tick(model) {
    const time = model.steps * STEP;
    for (const ball of model.balls) {
      if (ball.extracted) continue;
      // Air-driven tumbling, with independently phased jets and real contact
      // responses. These visual forces never participate in winner selection.
      ball.vx += (Math.sin(time * 3.1 + ball.phase) * .72 - ball.x * .13) * STEP;
      ball.vy += (.14 + Math.cos(time * 2.7 + ball.phase * 1.3) * .66) * STEP;
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed > 1.8) { ball.vx *= 1.8 / speed; ball.vy *= 1.8 / speed; }
      ball.x += ball.vx * STEP; ball.y += ball.vy * STEP;
      wall(ball, model);
    }
    if (model.count > 1) contacts(model);
    for (const ball of model.balls) if (!ball.extracted) wall(ball, model);
    model.steps++;
    model.elapsed = model.steps * STEP;
    if (model.steps === PICK_STEP && model.selectedIndex >= 0) {
      const selected = model.balls[model.selectedIndex];
      model.selectedStart = { x: selected.x, y: selected.y, r: selected.r };
      selected.extracted = true;
    }
  }

  function cubic(a, b, c, d, t) {
    const u = 1 - t;
    return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  }

  function advance(model, progress) {
    const requested = Number.isFinite(progress) ? clamp(progress, 0, 1) : 0;
    const next = Math.max(model.progress, requested);
    const targetSteps = Math.floor(next * TOTAL_STEPS + 1e-8);
    while (model.steps < targetSteps) tick(model);
    model.progress = next;
    model.phase = next === 0 ? 'ready' : model.selectedStart && next >= .8
      ? (next < .92 ? 'selecting' : next < 1 ? 'chute' : 'selected') : 'mixing';
    if (model.selectedStart && model.selectedIndex >= 0) {
      const ball = model.balls[model.selectedIndex], start = model.selectedStart;
      if (next <= .92) {
        const t = smooth(clamp((next - .8) / .12, 0, 1));
        ball.x = cubic(start.x, start.x * .65, 0, 0, t);
        ball.y = cubic(start.y, Math.min(.78, start.y + .13), .58, .94, t);
        ball.r = start.r;
      } else {
        const t = smooth(clamp((next - .92) / .08, 0, 1));
        ball.x = 0;
        ball.y = .94 + .20 * t;
        ball.r = start.r + (Math.max(start.r, .14) - start.r) * t;
      }
    }
    return model;
  }

  function layout(width, height) {
    const radius = Math.max(1, Math.min(Math.max(2, width - 26) / 2.08, Math.max(2, height - 36) / 2.6));
    const top = 25 + Math.max(0, height - 36 - radius * 2.6) / 2;
    const x = width / 2, y = top + radius;
    return { x, y, radius, diameter: radius * 2,
      dome: { x, y, radius },
      chute: { x: x - radius * .27, y: y + radius * .87, width: radius * .54,
        height: radius * .43, outletX: x, outletY: y + radius * 1.14 },
      base: { x: x - radius * .62, y: y + radius * 1.28, width: radius * 1.24, height: radius * .24 },
      bounds: { left: x - radius * 1.04, top: y - radius * 1.04,
        right: x + radius * 1.04, bottom: y + radius * 1.60 } };
  }

  function makeCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(width)); canvas.height = Math.max(1, Math.ceil(height));
    return canvas;
  }

  function disc(c, x, y, radius, fill) {
    c.beginPath(); c.arc(x, y, Math.max(.01, radius), 0, TAU);
    c.fillStyle = fill; c.fill();
  }

  function roundRect(c, x, y, width, height, r) {
    const radius = Math.min(r, width / 2, height / 2);
    c.beginPath(); c.moveTo(x + radius, y); c.lineTo(x + width - radius, y);
    c.quadraticCurveTo(x + width, y, x + width, y + radius);
    c.lineTo(x + width, y + height - radius); c.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    c.lineTo(x + radius, y + height); c.quadraticCurveTo(x, y + height, x, y + height - radius);
    c.lineTo(x, y + radius); c.quadraticCurveTo(x, y, x + radius, y); c.closePath();
  }

  function cacheScene(model, view, geometry) {
    const { width, height } = view, light = !!view.light;
    const palette = view.theme || {};
    const arena = palette.arena || (light ? '#edf3f8' : '#111b2a');
    const key = `${width}|${height}|${arena}|${light}|${view.dpr || 1}`;
    if (model.cache?.key === key) return model.cache;
    const scale = clamp(view.dpr || 1, 1, 2);
    const back = makeCanvas(width * scale, height * scale);
    const front = makeCanvas(width * scale, height * scale);
    const b = back.getContext('2d'), f = front.getContext('2d');
    b.scale(scale, scale); f.scale(scale, scale);
    const { x, y, radius: r, base } = geometry;
    b.fillStyle = arena; b.fillRect(0, 0, width, height);
    const halo = b.createRadialGradient(x, y, r * .25, x, y, r * 1.35);
    halo.addColorStop(0, light ? '#b8d9ed48' : '#3c66904a');
    halo.addColorStop(1, '#7699bd00');
    disc(b, x, y, r * 1.35, halo);
    b.fillStyle = light ? '#25354720' : '#00000055';
    b.beginPath(); b.ellipse(x, y + r * 1.56, r * .65, r * .045, 0, 0, TAU); b.fill();

    const funnel = b.createLinearGradient(x - r * .27, 0, x + r * .27, 0);
    funnel.addColorStop(0, '#9b6a32'); funnel.addColorStop(.35, '#ffe3a0');
    funnel.addColorStop(.65, '#f4c575'); funnel.addColorStop(1, '#9a6838');
    b.beginPath(); b.moveTo(x - r * .27, y + r * .86); b.lineTo(x + r * .27, y + r * .86);
    b.lineTo(x + r * .22, y + r * 1.31); b.lineTo(x - r * .22, y + r * 1.31); b.closePath();
    b.fillStyle = funnel; b.fill(); b.strokeStyle = '#ffe3a2'; b.lineWidth = Math.max(1, r * .012); b.stroke();
    roundRect(b, x - r * .16, y + r * 1.01, r * .32, r * .28, r * .05);
    b.fillStyle = light ? '#3b3c3f' : '#182638'; b.fill();
    const baseGold = b.createLinearGradient(0, base.y, 0, base.y + base.height);
    baseGold.addColorStop(0, '#ffe2a0'); baseGold.addColorStop(.40, '#dfae5c'); baseGold.addColorStop(1, '#a67133');
    roundRect(b, base.x, base.y, base.width, base.height, r * .065);
    b.fillStyle = baseGold; b.fill(); b.strokeStyle = '#ffe3a2'; b.lineWidth = Math.max(1.3, r * .012); b.stroke();
    b.font = `900 ${Math.max(7, Math.min(17, r * .075))}px system-ui`;
    b.fillStyle = '#49301a'; b.textAlign = 'center'; b.textBaseline = 'middle';
    b.fillText('RAFFLE DRAW', x, base.y + base.height * .54, base.width * .72);
    for (const side of [-1, 1]) {
      disc(b, x + side * r * .48, base.y + base.height * .52, Math.max(1.5, r * .020), '#f4fff5');
      disc(b, x + side * r * .48, base.y + base.height * .52, Math.max(.7, r * .008), '#a0e4c7');
    }

    const glass = b.createRadialGradient(x - r * .35, y - r * .44, r * .04, x, y, r);
    glass.addColorStop(0, light ? '#ffffffbc' : '#a3cbe13f');
    glass.addColorStop(.65, light ? '#d4e4ed70' : '#35608732');
    glass.addColorStop(1, light ? '#adc8d88a' : '#172c4890');
    disc(b, x, y, r, glass);

    f.save(); f.beginPath(); f.arc(x, y, r * .99, 0, TAU); f.clip();
    const sheen = f.createLinearGradient(x - r * .78, y - r * .70, x - r * .24, y + r * .17);
    sheen.addColorStop(0, '#ffffff00'); sheen.addColorStop(.45, light ? '#ffffff70' : '#ffffff35');
    sheen.addColorStop(1, '#ffffff00');
    f.fillStyle = sheen; f.beginPath(); f.ellipse(x - r * .43, y - r * .34, r * .17, r * .52, -.55, 0, TAU); f.fill();
    const lowerShade = f.createRadialGradient(x, y - r * .3, r * .9, x, y - r * .3, r * 1.4);
    lowerShade.addColorStop(0, '#101c3300'); lowerShade.addColorStop(1, light ? '#344d6025' : '#07132145');
    disc(f, x, y, r, lowerShade); f.restore();
    for (const rim of [
      { r: 1.018, width: .020, color: '#e7bd6866' },
      { r: 1, width: .020, color: light ? '#6e8a9cbf' : '#dcecff9f' },
      { r: .992, width: .007, color: '#ffffffab' }
    ]) {
      f.beginPath(); f.arc(x, y, r * rim.r, 0, TAU); f.lineWidth = Math.max(.7, r * rim.width);
      f.strokeStyle = rim.color; f.stroke();
    }
    f.beginPath(); f.arc(x, y, r * .94, -Math.PI * .91, -Math.PI * .35);
    f.lineWidth = Math.max(1, r * .013); f.strokeStyle = '#ffffff73'; f.lineCap = 'round'; f.stroke();
    model.cache = { key, back, front, sprites: new Map(), scale };
    return model.cache;
  }

  function ballSprite(cache, color, label, pixelRadius) {
    const shown = pixelRadius >= 7 ? briefLabel(label) : '';
    const logicalSize = Math.max(16, Math.min(220, Math.ceil(pixelRadius * 2.16)));
    const key = `${color}|${shown}|${logicalSize}`;
    if (cache.sprites.has(key)) return cache.sprites.get(key);
    const bitmap = makeCanvas(logicalSize * cache.scale, logicalSize * cache.scale);
    const c = bitmap.getContext('2d'); c.scale(cache.scale, cache.scale);
    const mid = logicalSize / 2, radius = logicalSize * .46;
    const gradient = c.createRadialGradient(mid - radius * .35, mid - radius * .42, 0, mid, mid, radius);
    gradient.addColorStop(0, '#fffdf4'); gradient.addColorStop(.25, color);
    gradient.addColorStop(.72, color); gradient.addColorStop(1, '#37435b');
    disc(c, mid, mid, radius, gradient);
    c.strokeStyle = '#ffffffb8'; c.lineWidth = Math.max(.6, radius * .04); c.stroke();
    if (shown) {
      disc(c, mid, mid + radius * .025, radius * .67, '#fffdf2');
      let font = Math.max(6, radius * .86);
      c.font = `900 ${font}px system-ui`;
      while (font > 5 && c.measureText(shown).width > radius * 1.15) c.font = `900 ${--font}px system-ui`;
      c.fillStyle = '#223047'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(shown, mid, mid + radius * .045, radius * 1.18);
    }
    cache.sprites.set(key, bitmap);
    return bitmap;
  }

  function drawBody(c, cache, ball, x, y, radius) {
    const bitmap = ballSprite(cache, ball.color, ball.label, radius);
    const size = radius * 2 / .92;
    c.drawImage(bitmap, x - size / 2, y - size / 2, size, size);
  }

  function draw(sc, progress, view) {
    const model = sc.ballMachine;
    if (!model) throw new Error('Initialize the ball machine before drawing it.');
    advance(model, progress);
    const c = view.ctx, width = Math.max(1, view.width), height = Math.max(1, view.height);
    const geometry = layout(width, height);
    const { x, y, radius: r } = geometry;
    const cache = cacheScene(model, { ...view, width, height }, geometry);
    c.save();
    c.drawImage(cache.back, 0, 0, width, height);
    c.save(); c.beginPath(); c.arc(x, y, r * .982, 0, TAU); c.clip();
    c.save(); c.translate(x, y); c.rotate(model.elapsed * 1.15);
    c.setLineDash([Math.max(2, r * .016), Math.max(5, r * .07)]);
    c.strokeStyle = view.light ? '#b9965650' : '#f5dca43a'; c.lineWidth = Math.max(1, r * .008);
    c.beginPath(); c.arc(0, 0, r * .81, 0, TAU); c.stroke(); c.restore();
    const extracting = !!model.selectedStart && model.progress > .8;
    const small = model.radius * r < 3.5;
    if (small) {
      // Every tiny ball is still drawn. Batching paths by color avoids 10,000
      // separate image uploads/fills when the complete pool is dense.
      for (const [color, balls] of model.colorGroups) {
        c.beginPath();
        for (const ball of balls) {
          if (extracting && ball.selected) continue;
          const px = x + ball.x * r, py = y + ball.y * r, pr = ball.r * r;
          c.moveTo(px + pr, py); c.arc(px, py, pr, 0, TAU);
        }
        c.fillStyle = color; c.fill();
      }
    } else {
      for (const ball of model.balls) {
        if (extracting && ball.selected) continue;
        drawBody(c, cache, ball, x + ball.x * r, y + ball.y * r, ball.r * r);
      }
    }
    c.restore();
    c.drawImage(cache.front, 0, 0, width, height);
    if (extracting) {
      const ball = model.balls[model.selectedIndex];
      drawBody(c, cache, ball, x + ball.x * r, y + ball.y * r, ball.r * r);
    }
    c.font = `800 ${Math.max(8, Math.min(12, width * .027))}px system-ui`;
    c.fillStyle = view.theme?.muted || (view.light ? '#4b6075' : '#b5c4d7');
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const caption = model.phase === 'ready' ? `${model.count.toLocaleString()} BALLS READY`
      : model.phase === 'mixing' ? `MIXING ${model.count.toLocaleString()} ENTRIES`
        : model.phase === 'selected' ? 'SELECTED BALL' : 'DRAWING THE BALL';
    c.fillText(caption, width / 2, 12, Math.max(1, width - 24));
    c.restore();
    sc.ballMachineLayout = geometry;
    if (!model.hitboxes) model.hitboxes = model.balls.map(ball => ({ id: ball.id,
      entry: ball.entry, label: ball.label, color: ball.color, colorIndex: ball.colorIndex, selected: ball.selected, alpha: 1 }));
    for (const ball of model.balls) {
      const hit = model.hitboxes[ball.index];
      hit.x = x + ball.x * r; hit.y = y + ball.y * r; hit.radius = ball.r * r;
      hit.inDrum = !ball.extracted || Math.hypot(ball.x, ball.y) + ball.r <= 1;
      hit.phase = ball.extracted ? model.phase : 'drum';
    }
    sc.ballMachineHitboxes = model.hitboxes;
    return model;
  }

  return { create, advance, draw, layout, briefLabel, COLORS, STEP };
});
