/* Event Live — balanced, fast, paddle-free air-mixed raffle drum.
 * Winner selection belongs to the host. This scene preserves every entry and
 * shows that already-selected ball tumbling into the lower gate.
 * The fixed simulation clock is independent of paint rate, size and theme.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.RaffleBallMachine = api;
  root.initBallMachine = function (sc, entries, winner) {
    sc.ballMachine = api.create(entries, winner, { seed: sc.seed, durationSeconds: sc.durationSeconds });
    return sc;
  };
  root.drawBallMachine = function (sc, progress) {
    return api.draw(sc, progress, { ctx, width: W, height: H, dpr,
      theme, light: document.body.classList.contains('light') });
  };
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const TAU = Math.PI * 2, STEP = 1 / 90, INNER = .978;
  const COLORS = ['#f77b7e', '#ffc767', '#60c6dd', '#b09af2', '#7edab1',
    '#ffac74', '#a0bcec', '#ef8bba', '#e5d47b', '#88c7d0'];
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const smooth = t => t * t * (3 - 2 * t);
  const mod = (n, d) => (n % d + d) % d;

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
      const value = new Uint32Array(1); crypto.getRandomValues(value); return value[0];
    }
    return Date.now() >>> 0;
  }
  function entryLabel(entry) {
    return String(entry && typeof entry === 'object'
      ? (entry.name ?? entry.label ?? entry.number ?? '') : entry ?? '');
  }
  function briefLabel(label) {
    label = String(label);
    if (label.length <= 6 || /^[+\-\d.,]+$/.test(label)) return label;
    const words = label.trim().split(/\s+/);
    return words.length > 1 ? words.slice(0, 4).map(word => Array.from(word)[0]).join('')
      : Array.from(label).slice(0, 5).join('') + '…';
  }

  function create(entries, winner, options = {}) {
    if (!Array.isArray(entries)) throw new TypeError('Ball machine entries must be an array.');
    const seed = options.seed == null ? motionSeed() : Number(options.seed) >>> 0;
    const random = seeded(seed), count = entries.length;
    const radius = Math.min(.18, .61 / Math.sqrt(Math.max(1, count)));
    // Dense pools keep every body. A bounded 45/60 Hz physics clock and one
    // spatial-hash contact pass avoid quadratic work and large sprite caches.
    const stepSeconds = count > 2000 ? 1 / 45 : count > 400 ? 1 / 60 : STEP;
    const duration = clamp(Number(options.durationSeconds) || 5, 4, 12);
    const totalSteps = Math.round(duration / stepSeconds);
    const maxSpeed = Math.min(4.4, radius * 2.25 / stepSeconds);
    const driveRate = Math.min(4.15, maxSpeed * 2.15);
    const angleOffset = random() * TAU;
    const selectedIndex = winner == null ? -1 : entries.findIndex(entry =>
      entry === winner || (entry && winner && entry.id != null && entry.id === winner.id));
    if (winner != null && selectedIndex < 0) throw new Error('The selected ball must belong to the eligible pool.');
    const balls = entries.map((entry, index) => {
      const angle = angleOffset + index * 2.399963229728653;
      const distance = Math.sqrt((index + .5) / Math.max(1, count)) * (INNER - radius - .035);
      const label = entryLabel(entry), colorIndex = Number.isInteger(entry?.colorIndex)
        ? mod(entry.colorIndex, COLORS.length) : index % COLORS.length;
      const x = Math.cos(angle) * distance, y = Math.sin(angle) * distance;
      return { entry, id: entry && typeof entry === 'object' ? (entry.id ?? index) : index,
        index, label, shortLabel: briefLabel(label), colorIndex,
        color: /^#[0-9a-f]{6}$/i.test(entry?.color || '') ? entry.color.toLowerCase() : COLORS[colorIndex],
        // Begin with tangential momentum instead of a still cluster, so the
        // start-up vortex does not compress the initial distribution.
        x, y, r: radius, vx: -y * 1.85, vy: x * 1.85,
        angle: random() * TAU, omega: (random() - .5) * 2.3,
        // Orient the numbered sticker on the actual spherical surface. These
        // rotations are driven by velocity and impacts, not a decorative ring.
        yaw: (random() - .5) * 1.1, pitch: (random() - .5) * .9,
        roll: (random() - .5) * .30,
        spinX: (random() - .5) * 5, spinY: (random() - .5) * 5,
        airPhase: random() * TAU, liftPhase: random() * TAU,
        selected: index === selectedIndex, captured: false, extracted: false };
    });
    const colorGroups = new Map();
    for (const ball of balls) {
      if (!colorGroups.has(ball.color)) colorGroups.set(ball.color, []);
      colorGroups.get(ball.color).push(ball);
    }
    return { seed, count, balls, colorGroups, radius, selectedIndex,
      selectedId: selectedIndex < 0 ? null : balls[selectedIndex].id,
      selectedEntry: selectedIndex < 0 ? null : entries[selectedIndex],
      progress: 0, steps: 0, elapsed: 0, phase: 'ready', selectedStart: null,
      stepSeconds, totalSteps, duration: totalSteps * stepSeconds,
      captureStep: Math.round(totalSteps * .66), gateStep: Math.round(totalSteps * .88),
      landStep: Math.round(totalSteps * .975), maxSpeed, driveRate,
      rotorAngle: angleOffset, rotorSpeed: 0, gateOpen: 0, gateHalfWidth: radius + .018,
      wallContacts: 0, ballContacts: 0, airTurns: 0,
      impulses: { count: 0, strength: 0 }, cache: null, grid: null, hitboxes: null };
  }

  function recordImpact(model, speed) {
    if (speed < .16) return;
    model.impulses.count++;
    model.impulses.strength = Math.max(model.impulses.strength, clamp((speed - .12) / 1.9, 0, 1));
  }
  // The host may consume this once per animation frame. Drawing never plays
  // audio, and painting an already-simulated frame cannot create a new impact.
  function consumeImpacts(model) {
    const result = { count: model.impulses.count, strength: model.impulses.strength, kind: 'lotto' };
    model.impulses.count = 0; model.impulses.strength = 0; return result;
  }

  function wall(ball, model) {
    if (ball.captured) return;
    const limit = INNER - ball.r, distance2 = ball.x * ball.x + ball.y * ball.y;
    if (distance2 <= limit * limit || !distance2) return;
    const distance = Math.sqrt(distance2);
    let nx = ball.x / distance, ny = ball.y / distance;
    ball.x = nx * limit; ball.y = ny * limit;
    // When the moving pickup presses a neighbour against the circular wall,
    // resolve both constraints together. Repeated radial projections alone
    // trap the neighbour under the pickup and leave visibly overlapping balls.
    // The two circle intersections are the exact free positions along the wall.
    const chosen = model.selectedStart && model.balls[model.selectedIndex];
    if (chosen && !chosen.extracted) {
      const gap = ball.r + chosen.r + 1e-6;
      const dx = ball.x - chosen.x, dy = ball.y - chosen.y;
      if (dx * dx + dy * dy < gap * gap) {
        const length = Math.hypot(chosen.x, chosen.y);
        if (length > 1e-8) {
          const along = (limit * limit + length * length - gap * gap) / (2 * length);
          if (Math.abs(along) <= limit) {
            const ux = chosen.x / length, uy = chosen.y / length;
            const across = Math.sqrt(Math.max(0, limit * limit - along * along));
            const side = ux * ball.y - uy * ball.x;
            const sign = side ? Math.sign(side) : (ball.index % 2 ? 1 : -1);
            ball.x = ux * along - uy * across * sign;
            ball.y = uy * along + ux * across * sign;
            nx = ball.x / limit; ny = ball.y / limit;
          }
        }
      }
    }
    const outward = ball.vx * nx + ball.vy * ny;
    if (outward > 0) {
      ball.vx -= 1.78 * outward * nx; ball.vy -= 1.78 * outward * ny;
      const tx = -ny, ty = nx;
      const slip = ball.vx * tx + ball.vy * ty + ball.omega * ball.r - model.rotorSpeed * INNER;
      const friction = clamp(-slip / 3, -outward * .13, outward * .13);
      ball.vx += friction * tx; ball.vy += friction * ty; ball.omega += 2 * friction / ball.r;
      model.wallContacts++; recordImpact(model, outward);
    }
  }

  function contacts(model) {
    let maximum = 0;
    const cellSize = model.radius * 2 + 1e-6;
    const dimension = Math.ceil(2.1 / cellSize) + 2;
    if (!model.grid) model.grid = { head: new Int32Array(dimension * dimension), next: new Int32Array(model.count) };
    const { head, next } = model.grid;
    head.fill(-1);
    for (const ball of model.balls) {
      if (ball.extracted) continue;
      const gx = clamp(Math.floor((ball.x + 1.05) / cellSize), 0, dimension - 1);
      const gy = clamp(Math.floor((ball.y + 1.05) / cellSize), 0, dimension - 1);
      const key = gy * dimension + gx;
      ball.cellX = gx; ball.cellY = gy; next[ball.index] = head[key]; head[key] = ball.index;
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
              if (distance2 < size * size) {
                const distance = Math.sqrt(distance2), nx = distance > 1e-9 ? dx / distance : 1;
                const ny = distance > 1e-9 ? dy / distance : 0;
                maximum = Math.max(maximum, size - distance);
                const ia = a.captured ? 0 : 1, ib = b.captured ? 0 : 1, inverse = ia + ib;
                if (inverse) {
                  const correction = (size - distance + 1e-6) / inverse;
                  a.x -= nx * correction * ia; a.y -= ny * correction * ia;
                  b.x += nx * correction * ib; b.y += ny * correction * ib;
                  const incoming = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
                  if (incoming < 0) {
                    const impulse = -(1.82 * incoming) / inverse;
                    a.vx -= impulse * nx * ia; a.vy -= impulse * ny * ia;
                    b.vx += impulse * nx * ib; b.vy += impulse * ny * ib;
                    const tx = -ny, ty = nx;
                    const slip = (b.vx - a.vx) * tx + (b.vy - a.vy) * ty - a.omega * a.r - b.omega * b.r;
                    const friction = clamp(-slip / (3 * inverse), -.09 * impulse, .09 * impulse);
                    a.vx -= friction * tx * ia; a.vy -= friction * ty * ia;
                    b.vx += friction * tx * ib; b.vy += friction * ty * ib;
                    a.omega -= 2 * friction * ia / a.r; b.omega -= 2 * friction * ib / b.r;
                    model.ballContacts++; recordImpact(model, -incoming * .65);
                  }
                }
              }
            }
            index = next[index];
          }
        }
      }
    }
    return maximum;
  }

  function cubic(a, b, c, d, t) {
    const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  }
  function cubicVelocity(a, b, c, d, t, duration) {
    const u = 1 - t; return (3 * u * u * (b - a) + 6 * u * t * (c - b) + 3 * t * t * (d - c)) / duration;
  }
  function capture(model) {
    if (model.selectedIndex < 0 || model.selectedStart) return;
    const ball = model.balls[model.selectedIndex];
    const duration = (model.gateStep - model.captureStep) * model.stepSeconds;
    const fallTime = (model.landStep - model.gateStep) * model.stepSeconds;
    const gateY = INNER - ball.r - .008, outletY = 1.25;
    const exitSpeed = Math.min(.48, (outletY - gateY) / fallTime * .5);
    // A visible suction collar carries the chosen ball to the one-ball valve.
    // Its path stays inside the convex drum; it remains a solid collider while
    // travelling, instead of disappearing and being painted over other balls.
    let cx = ball.x + ball.vx * duration / 3, cy = ball.y + ball.vy * duration / 3;
    const max = INNER - ball.r - .008, length = Math.hypot(cx, cy);
    if (length > max) { cx *= max / length; cy *= max / length; }
    model.selectedStart = { x: ball.x, y: ball.y, r: ball.r, cx, cy, gateY, outletY,
      duration, fallTime, exitSpeed, gravity: 2 * (outletY - gateY - exitSpeed * fallTime) / (fallTime * fallTime) };
    ball.captured = true;
  }
  function moveSelected(model, time) {
    const path = model.selectedStart;
    if (!path) return;
    const ball = model.balls[model.selectedIndex], captureTime = model.captureStep * model.stepSeconds;
    const gateTime = model.gateStep * model.stepSeconds, landTime = model.landStep * model.stepSeconds;
    if (time <= gateTime) {
      const t = clamp((time - captureTime) / path.duration, 0, 1);
      const cy2 = path.gateY - path.exitSpeed * path.duration / 3;
      ball.x = cubic(path.x, path.cx, 0, 0, t);
      ball.y = cubic(path.y, path.cy, cy2, path.gateY, t);
      ball.vx = cubicVelocity(path.x, path.cx, 0, 0, t, path.duration);
      ball.vy = cubicVelocity(path.y, path.cy, cy2, path.gateY, t, path.duration);
    } else if (time < landTime) {
      const t = time - gateTime;
      ball.x = 0; ball.y = path.gateY + path.exitSpeed * t + .5 * path.gravity * t * t;
      ball.vx = 0; ball.vy = path.exitSpeed + path.gravity * t;
    } else {
      const incoming = path.exitSpeed + path.gravity * path.fallTime;
      const remaining = model.duration - landTime;
      const bounceSpeed = Math.min(incoming * .11, remaining * path.gravity * .40);
      const bounceTime = 2 * bounceSpeed / path.gravity, t = time - landTime;
      ball.x = 0; ball.vx = 0;
      ball.y = t < bounceTime ? path.outletY - bounceSpeed * t + .5 * path.gravity * t * t : path.outletY;
      ball.vy = t < bounceTime ? -bounceSpeed + path.gravity * t : 0;
      if (!path.landed) { path.landed = true; recordImpact(model, incoming * .65); }
    }
    ball.extracted = ball.y - ball.r >= INNER;
  }

  function tick(model) {
    const dt = model.stepSeconds, nextTime = (model.steps + 1) * dt;
    if (model.steps === model.captureStep) capture(model);
    const ramp = smooth(clamp(nextTime / .24, 0, 1));
    // Keep the remaining balls circulating through extraction. Only ease the
    // airflow slightly at the very end rather than braking as soon as a ball
    // is selected (that slowdown previously caused a centre pile-up).
    const finishBrake = smooth(clamp((nextTime - model.duration * .91) / (model.duration * .09), 0, 1));
    model.rotorSpeed = model.driveRate * ramp * (1 - .12 * finishBrake);
    model.rotorAngle += model.rotorSpeed * dt;
    if (model.selectedStart) moveSelected(model, nextTime);
    for (const ball of model.balls) {
      if (!ball.captured) {
        // Fast, paddle-free pneumatic vortex. A tangential swirl plus moving
        // radial pressure pulses mixes bodies THROUGH the centre, instead of
        // attaching them to the wall or an invisible rigid spinning arm.
        const r = Math.hypot(ball.x, ball.y);
        // Counter-moving airflow cells keep balls from orbiting as a rigid
        // necklace. Each seed occupies its own turn and tumble phase.
        const wave = nextTime * 4.7 + ball.airPhase;
        const phase = nextTime * 3.9 + ball.liftPhase;
        const circulation = model.rotorSpeed * (1.04 - .24 * r)
          * (1 + .19 * Math.sin(phase * .63 + ball.airPhase));
        const movingJetX = 1.08 * Math.sin(wave + ball.y * 4.8)
          + .47 * Math.sin(phase * 1.57 + ball.x * 2.6)
          + .24 * Math.sin(nextTime * 2.27 + ball.y * 7.0);
        const movingJetY = .93 * Math.cos(phase + ball.x * 4.9)
          + .46 * Math.cos(wave * .84 - ball.y * 3.5)
          - .19 * Math.sin(nextTime * 1.71 + ball.x * 8.2);
        // Balance inward curvature against the CURRENT swirl speed. A fixed
        // centre-pull made all balls collapse toward the hub as mixing slowed;
        // too little pull parks them around the rim. Keeping curvature tied to
        // circulation lets the circulating stream occupy the full bowl.
        const centreReturn = .77 * circulation * circulation + .42 * Math.max(0, r - .72);
        const travellingPulse = 1.34 * Math.sin(nextTime * 6.6 + ball.airPhase);
        const lift = .65 * Math.max(0, ball.y + .28)
          * (1 + Math.sin(nextTime * 5.1 + ball.airPhase));
        ball.vx += ((-circulation * ball.y + movingJetX - ball.vx) * 2.6
          - centreReturn * ball.x + travellingPulse * Math.cos(phase)) * dt;
        ball.vy += ((circulation * ball.x + movingJetY - ball.vy) * 2.6
          - centreReturn * ball.y - lift + .28) * dt;
        const speed = Math.hypot(ball.vx, ball.vy);
        if (speed > model.maxSpeed) { ball.vx *= model.maxSpeed / speed; ball.vy *= model.maxSpeed / speed; }
        ball.x += ball.vx * dt; ball.y += ball.vy * dt;
        wall(ball, model);
      }
      ball.omega = clamp(ball.omega * (1 - .12 * dt), -24, 24);
      ball.angle += ball.omega * dt;
      // Rolling inertia: translational movement and every physical collision
      // transfer velocity to the ball's surface. The number/logo turns with
      // the ball, including while it travels down the pickup chute.
      const rollingScale = Math.max(.035, ball.r);
      const sx = clamp(ball.vy / rollingScale, -25, 25);
      const sy = clamp(-ball.vx / rollingScale, -25, 25);
      const follow = 1 - Math.exp(-2.7 * dt);
      ball.spinX = clamp(ball.spinX + (sx - ball.spinX) * follow, -26, 26);
      ball.spinY = clamp(ball.spinY + (sy - ball.spinY) * follow, -26, 26);
      ball.pitch += ball.spinX * dt;
      ball.yaw += ball.spinY * dt;
      ball.roll += ball.omega * dt * .55;
    }
    const passes = model.count <= 180 ? (model.selectedStart ? 24 : 8)
      : model.count <= 800 ? (model.selectedStart ? 8 : 4) : 1;
    for (let pass = 0; pass < passes; pass++) {
      const residual = model.count > 1 ? contacts(model) : 0;
      for (const ball of model.balls) wall(ball, model);
      if (pass >= 2 && residual < model.radius * .006) break;
    }
    model.steps++; model.elapsed = nextTime;
    const gateStart = model.gateStep - Math.max(1, Math.round(model.totalSteps * .05));
    model.gateOpen = model.selectedStart ? smooth(clamp((model.steps - gateStart) / (model.gateStep - gateStart), 0, 1)) : 0;
  }

  function advance(model, progress) {
    const requested = Number.isFinite(progress) ? clamp(progress, 0, 1) : 0;
    const next = Math.max(model.progress, requested);
    const targetSteps = Math.floor(next * model.totalSteps + 1e-8);
    while (model.steps < targetSteps) tick(model);
    model.progress = next;
    model.phase = next === 0 ? 'ready' : model.selectedStart
      ? (model.steps < model.gateStep ? 'collecting' : next < 1 ? 'chute' : 'selected') : 'mixing';
    return model;
  }

  function layout(width, height) {
    const radius = Math.max(1, Math.min(Math.max(2, width - 24) / 2.10, Math.max(2, height - 34) / 2.65));
    const top = 23 + Math.max(0, height - 34 - radius * 2.65) / 2;
    const x = width / 2, y = top + radius;
    return { x, y, radius, diameter: radius * 2, dome: { x, y, radius },
      chute: { x: x - radius * .25, y: y + radius * .84, width: radius * .50,
        height: radius * .61, outletX: x, outletY: y + radius * 1.25 },
      base: { x: x - radius * .62, y: y + radius * 1.46, width: radius * 1.24, height: radius * .14 },
      bounds: { left: x - radius * 1.04, top: y - radius * 1.04,
        right: x + radius * 1.04, bottom: y + radius * 1.62 } };
  }
  function makeCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(width)); canvas.height = Math.max(1, Math.ceil(height)); return canvas;
  }
  function disc(c, x, y, radius, fill) {
    c.beginPath(); c.arc(x, y, Math.max(.01, radius), 0, TAU); c.fillStyle = fill; c.fill();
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
    const arena = view.theme?.arena || (light ? '#edf3f8' : '#111b2a');
    const key = `${width}|${height}|${arena}|${light}|${view.dpr || 1}`;
    if (model.cache?.key === key) return model.cache;
    const scale = clamp(view.dpr || 1, 1, 2);
    const back = makeCanvas(width * scale, height * scale), front = makeCanvas(width * scale, height * scale);
    const b = back.getContext('2d'), f = front.getContext('2d'); b.scale(scale, scale); f.scale(scale, scale);
    const { x, y, radius: r, base } = geometry;
    b.fillStyle = arena; b.fillRect(0, 0, width, height);
    const halo = b.createRadialGradient(x, y, r * .25, x, y, r * 1.35);
    halo.addColorStop(0, light ? '#c3dce99a' : '#294b644a'); halo.addColorStop(1, '#7699bd00'); disc(b, x, y, r * 1.35, halo);
    b.fillStyle = light ? '#25354720' : '#00000055'; b.beginPath();
    b.ellipse(x, y + r * 1.625, r * .63, r * .025, 0, 0, TAU); b.fill();

    const gold = b.createLinearGradient(x - r * .26, 0, x + r * .26, 0);
    gold.addColorStop(0, '#977143'); gold.addColorStop(.28, '#f1d79a'); gold.addColorStop(.55, '#d4b371'); gold.addColorStop(1, '#8b663b');
    roundRect(b, x - r * .25, y + r * .87, r * .5, r * .59, r * .06); b.fillStyle = gold; b.fill();
    roundRect(b, x - r * .207, y + r * .92, r * .414, r * .51, r * .045);
    const tube = b.createLinearGradient(x - r * .20, 0, x + r * .20, 0);
    tube.addColorStop(0, light ? '#8ea6b8' : '#142334'); tube.addColorStop(.28, light ? '#d0e1ea' : '#294154');
    tube.addColorStop(.75, light ? '#afc5d4' : '#1e3546'); tube.addColorStop(1, light ? '#7d9aac' : '#101c2a'); b.fillStyle = tube; b.fill();
    b.strokeStyle = '#f8e5ba90'; b.lineWidth = Math.max(.8, r * .008); b.stroke();
    roundRect(b, base.x, base.y, base.width, base.height, r * .04); b.fillStyle = gold; b.fill();
    b.strokeStyle = '#ffe1a399'; b.lineWidth = Math.max(.8, r * .008); b.stroke();
    b.font = `800 ${Math.max(7, Math.min(13, r * .055))}px system-ui`;
    b.fillStyle = '#46351e'; b.textAlign = 'center'; b.textBaseline = 'middle';
    b.fillText('LIVE DRAW', x, base.y + base.height * .53, base.width * .64);
    for (const side of [-1, 1]) disc(b, x + side * r * .48, base.y + base.height * .50, Math.max(1.3, r * .016), '#e5ffe7');

    const glass = b.createRadialGradient(x - r * .35, y - r * .44, r * .04, x, y, r);
    glass.addColorStop(0, light ? '#fffffff2' : '#3852689a');
    glass.addColorStop(.65, light ? '#dbe8efc9' : '#1c334e9a');
    glass.addColorStop(1, light ? '#adc8d8cf' : '#0f2034e0'); disc(b, x, y, r, glass);
    // The lower outlet is genuinely open in the front rim. Sliding shutters
    // below cover it while mixing, then retract before the ball passes through.
    const half = Math.asin(model.gateHalfWidth / INNER);
    for (const rim of [ { r: 1.018, w: .020, color: '#e7bd6866' },
      { r: 1, w: .020, color: light ? '#69889bbf' : '#dcecff9f' }, { r: .992, w: .007, color: '#ffffffab' } ]) {
      f.beginPath(); f.arc(x, y, r * rim.r, Math.PI / 2 + half, Math.PI / 2 + TAU - half);
      f.lineWidth = Math.max(.7, r * rim.w); f.strokeStyle = rim.color; f.stroke();
    }
    f.save(); f.beginPath(); f.arc(x, y, r * .99, 0, TAU); f.clip();
    const sheen = f.createLinearGradient(x - r * .78, y - r * .70, x - r * .24, y + r * .17);
    sheen.addColorStop(0, '#ffffff00'); sheen.addColorStop(.45, light ? '#ffffff50' : '#ffffff22'); sheen.addColorStop(1, '#ffffff00');
    f.fillStyle = sheen; f.beginPath(); f.ellipse(x - r * .43, y - r * .34, r * .15, r * .48, -.55, 0, TAU); f.fill(); f.restore();
    f.beginPath(); f.arc(x, y, r * .94, -Math.PI * .91, -Math.PI * .35);
    f.lineWidth = Math.max(1, r * .013); f.strokeStyle = '#ffffff62'; f.lineCap = 'round'; f.stroke();
    // Two reflective outlet rails sit outside the ball's constant-radius path.
    for (const side of [-1, 1]) {
      f.strokeStyle = '#f4e6c197'; f.lineWidth = Math.max(1, r * .009);
      f.beginPath(); f.moveTo(x + side * r * .21, y + r * 1.035); f.lineTo(x + side * r * .21, y + r * 1.41); f.stroke();
    }
    model.cache = { key, back, front, sprites: new Map(), scale }; return model.cache;
  }

  // The cached texture is the *unmarked sphere*. Rendering the numbers as a
  // separately projected decal makes the whole ball visibly turn in 3D.
  function ballSprite(cache, color, pixelRadius) {
    const logicalSize = Math.max(16, Math.min(240, Math.ceil(pixelRadius * 2.16)));
    const key = `${color}|${logicalSize}`;
    if (cache.sprites.has(key)) return cache.sprites.get(key);
    const bitmap = makeCanvas(logicalSize * cache.scale, logicalSize * cache.scale);
    const c = bitmap.getContext('2d'); c.scale(cache.scale, cache.scale);
    const mid = logicalSize / 2, radius = logicalSize * .46;
    const gradient = c.createRadialGradient(mid-radius*.40, mid-radius*.47, radius*.06, mid+radius*.12, mid+radius*.15, radius*1.25);
    gradient.addColorStop(0, '#ffffff'); gradient.addColorStop(.22, color);
    gradient.addColorStop(.69, color); gradient.addColorStop(.92, '#294058');
    gradient.addColorStop(1, '#132438');
    disc(c,mid,mid,radius,gradient);
    c.lineWidth=Math.max(.6,radius*.043); c.strokeStyle='#ffffff9e'; c.stroke();
    c.beginPath();c.arc(mid-radius*.08,mid-radius*.07,radius*.72,3.89,5.12);
    c.lineWidth=Math.max(.65,radius*.10);c.strokeStyle='#ffffff5c';c.lineCap='round';c.stroke();
    cache.sprites.set(key,bitmap);return bitmap;
  }
  function projection(ball) {
    const sx=Math.sin(ball.yaw),cy=Math.cos(ball.yaw),cx=Math.cos(ball.yaw);
    const sy=Math.sin(ball.pitch),cp=Math.cos(ball.pitch);
    const nx=sx*cp,ny=-sy,cs=Math.cos(ball.roll),sn=Math.sin(ball.roll);
    return {x:nx*cs-ny*sn,y:nx*sn+ny*cs,z:cx*cp};
  }
  function drawBody(c, cache, ball, x, y, radius) {
    const bitmap=ballSprite(cache,ball.color,radius),size=radius*2/.92;
    c.drawImage(bitmap,x-size/2,y-size/2,size,size);
    if(radius<5)return;
    const o=projection(ball);
    c.save();c.beginPath();c.arc(x,y,radius*.965,0,TAU);c.clip();
    // Two equatorial paint bands move with the ball, so the turn remains
    // obvious even while the numbered face is pointing away from the camera.
    c.save();c.translate(x,y);c.rotate(ball.roll + ball.yaw*.25);
    c.strokeStyle='#fffefa76';c.lineWidth=Math.max(.5,radius*.078);
    const flatten=.08+Math.abs(Math.cos(ball.pitch))*.72;
    c.beginPath();c.ellipse(0,0,radius*.80,radius*flatten,0,.10,Math.PI*.97);c.stroke();
    c.restore();
    if(radius>=7&&o.z>-.035){
      const cx=x+o.x*radius*.65,cy=y+o.y*radius*.65;
      const tangent=Math.atan2(o.y,o.x||1e-8);
      const squeeze=clamp(o.z,.045,1),decalR=radius*.61;
      c.save();c.translate(cx,cy);c.rotate(Math.abs(o.x)+Math.abs(o.y)<.03?ball.roll*.35:tangent);
      c.scale(squeeze,1);
      disc(c,0,0,decalR,'#fffbef');
      c.beginPath();c.arc(0,0,decalR,0,TAU);
      c.lineWidth=Math.max(.55,radius*.043);c.strokeStyle='#a6a0a366';c.stroke();
      const shown=briefLabel(ball.label);
      let font=Math.max(6,radius*.81);
      c.font=`900 ${font}px system-ui`;
      while(font>5&&c.measureText(shown).width>decalR*1.67)c.font=`900 ${--font}px system-ui`;
      c.fillStyle='#172b3d';c.textAlign='center';c.textBaseline='middle';
      c.fillText(shown,0,radius*.045,decalR*1.70);
      c.restore();
    }
    // The fixed specular reflection confirms the glass/sphere curvature; the
    // rotating paint beneath it produces a recognisable 3D lotto-ball roll.
    c.beginPath();c.ellipse(x-radius*.34,y-radius*.40,radius*.28,radius*.12,-.45,0,TAU);
    c.fillStyle='#ffffff78';c.fill();
    c.restore();
  }
  function drawGate(c, model, geometry, light) {
    const { x, y, radius: r } = geometry, half = Math.asin(model.gateHalfWidth / INNER);
    const open = model.gateOpen;
    c.lineCap = 'butt'; c.lineWidth = Math.max(1.5, r * .026);
    c.strokeStyle = light ? '#8c7b60' : '#d6be8d';
    if (open < 1) {
      c.beginPath(); c.arc(x, y, r * .991, Math.PI / 2 + half * open, Math.PI / 2 + half); c.stroke();
      c.beginPath(); c.arc(x, y, r * .991, Math.PI / 2 - half, Math.PI / 2 - half * open); c.stroke();
    }
    for (const side of [-1, 1]) {
      disc(c, x + side * model.gateHalfWidth * r, y + Math.sqrt(1 - model.gateHalfWidth ** 2) * r, Math.max(1, r * .018), '#bd9c64');
    }
    if (model.selectedStart && model.steps < model.gateStep) {
      const ball = model.balls[model.selectedIndex], rr = ball.r * r;
      // A restrained, visible air pickup collar explains why one existing ball
      // is guided to the outlet; the other bodies still collide with it.
      c.strokeStyle = light ? '#537c8f88' : '#d3f1ff88'; c.lineWidth = Math.max(1, rr * .09);
      c.beginPath(); c.arc(x + ball.x * r, y + ball.y * r, rr * 1.12, .12, Math.PI - .12); c.stroke();
    }
  }

  function draw(sc, progress, view) {
    const model = sc.ballMachine;
    if (!model) throw new Error('Initialize the ball machine before drawing it.');
    advance(model, progress);
    const c = view.ctx, width = Math.max(1, view.width), height = Math.max(1, view.height);
    const geometry = layout(width, height), { x, y, radius: r } = geometry;
    const cache = cacheScene(model, { ...view, width, height }, geometry);
    c.save(); c.drawImage(cache.back, 0, 0, width, height);
    c.save(); c.beginPath(); c.arc(x, y, r * .985, 0, TAU); c.clip();
    const crossing = model.selectedStart && model.steps >= model.gateStep;
    if (model.radius * r < 3.5) {
      for (const [color, balls] of model.colorGroups) {
        c.beginPath();
        for (const ball of balls) {
          if (crossing && ball.selected) continue;
          const px = x + ball.x * r, py = y + ball.y * r, pr = ball.r * r;
          c.moveTo(px + pr, py); c.arc(px, py, pr, 0, TAU);
        }
        c.fillStyle = color; c.fill();
      }
    } else {
      for (const ball of model.balls) {
        if (crossing && ball.selected) continue;
        drawBody(c, cache, ball, x + ball.x * r, y + ball.y * r, ball.r * r);
      }
    }
    c.restore();
    // The travelling ball is painted once, through the actual opening, before
    // the transparent front glass/rails. Its radius and colour never change.
    if (crossing) {
      const ball = model.balls[model.selectedIndex];
      drawBody(c, cache, ball, x + ball.x * r, y + ball.y * r, ball.r * r);
    }
    c.drawImage(cache.front, 0, 0, width, height); drawGate(c, model, geometry, view.light);
    c.font = `800 ${Math.max(8, Math.min(12, width * .027))}px system-ui`;
    c.fillStyle = view.theme?.muted || (view.light ? '#4b6075' : '#b5c4d7');
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const caption = model.phase === 'ready' ? `${model.count.toLocaleString()} BALLS READY`
      : model.phase === 'mixing' ? `MIXING ${model.count.toLocaleString()} ENTRIES`
        : model.phase === 'selected' ? 'WINNING BALL' : 'DRAWING THE BALL';
    c.fillText(caption, width / 2, 11, Math.max(1, width - 24)); c.restore();
    sc.ballMachineLayout = geometry;
    if (!model.hitboxes) model.hitboxes = model.balls.map(ball => ({ id: ball.id,
      entry: ball.entry, label: ball.label, color: ball.color, colorIndex: ball.colorIndex, selected: ball.selected, alpha: 1 }));
    for (const ball of model.balls) {
      const hit = model.hitboxes[ball.index];
      hit.x = x + ball.x * r; hit.y = y + ball.y * r; hit.radius = ball.r * r;
      hit.inDrum = Math.hypot(ball.x, ball.y) + ball.r <= INNER + 1e-6;
      hit.phase = ball.captured ? model.phase : 'drum';
    }
    sc.ballMachineHitboxes = model.hitboxes; return model;
  }

  return { create, advance, draw, layout, briefLabel, consumeImpacts, COLORS, STEP };
});
