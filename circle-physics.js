/* Last Ball Standing — deterministic equal-mass disc simulation.
 * Coordinates use a unit-radius ring. There is no chosen winner or per-ball
 * elimination timer: contact, motion and the fixed-width opening produce exits.
 * The entire rigid rim turns clockwise once every ten seconds by default.
 * Rendering must not advance this engine. Call step from the animation clock.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.CirclePhysics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const TAU = Math.PI * 2;
  const FIXED_STEP = 1 / 120;
  const EPSILON = 1e-8;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  function seeded(seed) {
    let value = (Number(seed) >>> 0) || 0x79a4b135;
    return function () {
      value += 0x6D2B79F5;
      let x = value;
      x = Math.imul(x ^ x >>> 15, x | 1);
      x ^= x + Math.imul(x ^ x >>> 7, x | 61);
      return ((x ^ x >>> 14) >>> 0) / 4294967296;
    };
  }

  function randomSeed() {
    const value = new Uint32Array(1);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(value);
      return value[0];
    }
    return Date.now() >>> 0;
  }

  function create(entries, options = {}) {
    if (!Array.isArray(entries)) throw new TypeError('Circle entries must be an array.');
    if (entries.length > 10000) throw new RangeError('Maximum 10,000 circle entries.');
    const seed = options.seed == null ? randomSeed() : Number(options.seed) >>> 0;
    const random = seeded(seed);
    const order = entries.map((entry, index) => ({ entry, sourceIndex: index }));
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const n = order.length;
    const requestedTarget = Number(options.winnerTarget);
    const winnerTarget = n ? clamp(Number.isFinite(requestedTarget) ? Math.floor(requestedTarget) : 1, 1, n) : 0;
    const radius = Math.min(.105, .59 / Math.sqrt(Math.max(1, n)));
    const rim = .014;
    const speed = clamp(Number(options.speed) || .92, .1, 2.6);
    const initialGap = clamp(Number(options.gapWidth) || .48, .1, TAU);
    const rotation = options.gapSpeed == null ? TAU / 10 : Number(options.gapSpeed) || 0;
    const initialAngle = options.gapAngle == null ? random() * TAU : Number(options.gapAngle) || 0;
    const globalRotation = random() * TAU;
    const balls = order.map(({ entry, sourceIndex }, index) => {
      const a = index * 2.399963229728653 + globalRotation;
      const d = Math.sqrt((index + .5) / Math.max(1, n)) * (1 - radius * 1.7 - rim);
      const direction = random() * TAU;
      const x = d * Math.cos(a), y = d * Math.sin(a);
      return {
        entry, index, sourceIndex, r: radius, x, y, px: x, py: y,
        color: /^#[0-9a-f]{6}$/i.test(entry?.color || '') ? entry.color : null,
        colorIndex: Number.isInteger(entry?.colorIndex) ? entry.colorIndex : sourceIndex,
        vx: Math.cos(direction) * speed, vy: Math.sin(direction) * speed,
        active: true, escaped: false, removed: false, exitAt: null
      };
    });
    const sim = {
      seed, balls, radius, rim, winnerTarget,
      gravity: options.gravity == null ? .16 : Number(options.gravity) || 0,
      initialGap, gapWidth: initialGap, initialAngle, gapAngle: initialAngle,
      gapSpeed: rotation,
      previousGapAngle: initialAngle,
      elapsed: 0, accumulator: 0, activeCount: n, escapedCount: 0,
      winners: [], winnerBalls: [], resolved: false,
      winner: null, winnerBall: null, decidedAt: null, done: n === 0, outboundCount: 0,
      bounds: { left: -1.25, top: -1.25, right: 1.25, bottom: 1.25 },
      impactCount: 0, impactStrength: 0, collisionCount: 0, wallCollisionCount: 0,
      steps: 0, lastExitCount: 0
    };
    return sim;
  }

  function setBounds(sim, bounds) {
    if (!bounds || !['left', 'top', 'right', 'bottom'].every(k => Number.isFinite(bounds[k]))) return;
    if (bounds.right <= bounds.left || bounds.bottom <= bounds.top) return;
    sim.bounds = { ...bounds };
  }

  function wrappedAngle(a) {
    return Math.atan2(Math.sin(a), Math.cos(a));
  }

  function opening(sim, angle, distance, radius) {
    if (sim.gapWidth >= TAU - 1e-7) return true;
    const clearance = Math.asin(clamp((radius + sim.rim) / Math.max(.1, distance), 0, 1));
    return Math.abs(wrappedAngle(angle - sim.gapAngle)) < sim.gapWidth / 2 - clearance;
  }

  function impact(sim, amount, wall = false) {
    if (amount < .045) return;
    sim.impactCount++;
    sim.impactStrength = Math.max(sim.impactStrength, Math.min(1, amount / 2.5));
    if (wall) sim.wallCollisionCount++;
    else sim.collisionCount++;
  }

  function consumeImpacts(sim) {
    const event = { count: Math.min(12, sim.impactCount), strength: sim.impactStrength };
    sim.impactCount = 0;
    sim.impactStrength = 0;
    return event;
  }

  function capSpeed(ball) {
    const speed2 = ball.vx * ball.vx + ball.vy * ball.vy;
    if (speed2 > 6.76) {
      const scale = 2.6 / Math.sqrt(speed2);
      ball.vx *= scale; ball.vy *= scale;
    }
  }

  function segmentCircleTime(x, y, dx, dy, radius, entering) {
    const aa = dx * dx + dy * dy;
    if (aa < EPSILON) return null;
    const bb = 2 * (x * dx + y * dy);
    const cc = x * x + y * y - radius * radius;
    const det = bb * bb - 4 * aa * cc;
    if (det < 0) return null;
    const time = (-bb + (entering ? -1 : 1) * Math.sqrt(det)) / (2 * aa);
    return time >= 0 && time <= 1 ? time : null;
  }

  function reflectContact(sim, ball, nx, ny, wallVx = 0, wallVy = 0) {
    const incoming = (ball.vx - wallVx) * nx + (ball.vy - wallVy) * ny;
    if (incoming >= 0) return;
    ball.vx -= 2 * incoming * nx;
    ball.vy -= 2 * incoming * ny;
    impact(sim, -incoming * 2, true);
  }

  function wallContact(sim, ball) {
    if (sim.gapWidth >= TAU - 1e-7) return;
    const contactRadius = ball.r + sim.rim;
    const inner = 1 - contactRadius;
    const oldDistance = Math.hypot(ball.px, ball.py);
    let distance = Math.hypot(ball.x, ball.y);
    if (distance < inner - 1e-6) return;

    // Sweep against the inside of the solid arc. This catches a fast disc at
    // the actual contact time instead of permitting it to tunnel through rim.
    if (oldDistance <= inner + 1e-7 && distance > inner) {
      const dx = ball.x - ball.px, dy = ball.y - ball.py;
      const time = segmentCircleTime(ball.px, ball.py, dx, dy, inner, false);
      if (time !== null) {
        const cx = ball.px + dx * time, cy = ball.py + dy * time;
        const contactAngle = Math.atan2(cy, cx);
        const gateAngle = sim.previousGapAngle + (sim.gapAngle - sim.previousGapAngle) * time;
        if (Math.abs(wrappedAngle(contactAngle - gateAngle)) >= sim.gapWidth / 2) {
          const nx = -cx / inner, ny = -cy / inner;
          reflectContact(sim, ball, nx, ny);
          const remaining = (1 - time) * FIXED_STEP;
          ball.x = cx + nx * 1e-7 + ball.vx * remaining;
          ball.y = cy + ny * 1e-7 + ball.vy * remaining;
          distance = Math.hypot(ball.x, ball.y);
        }
      }
    }

    // Rounded ends are moving circular obstacles. Their contact normal can
    // deflect a disc sideways/outwards; it never reels a partially exiting
    // disc toward the center merely because the opening rotates past it.
    for (const side of [-1, 1]) {
      const angle = sim.gapAngle + side * sim.gapWidth / 2;
      const oldAngle = sim.previousGapAngle + side * sim.gapWidth / 2;
      const px = Math.cos(angle), py = Math.sin(angle);
      const oldPx = Math.cos(oldAngle), oldPy = Math.sin(oldAngle);
      const wallVx = (px - oldPx) / FIXED_STEP, wallVy = (py - oldPy) / FIXED_STEP;
      let rx = ball.x - px, ry = ball.y - py;
      let d = Math.hypot(rx, ry);
      const oldRx = ball.px - oldPx, oldRy = ball.py - oldPy;
      if (Math.hypot(oldRx, oldRy) >= contactRadius) {
        const time = segmentCircleTime(oldRx, oldRy, rx - oldRx, ry - oldRy, contactRadius, true);
        if (time !== null) {
          const capX = oldPx + (px - oldPx) * time, capY = oldPy + (py - oldPy) * time;
          const nx = (oldRx + (rx - oldRx) * time) / contactRadius;
          const ny = (oldRy + (ry - oldRy) * time) / contactRadius;
          reflectContact(sim, ball, nx, ny, wallVx, wallVy);
          const remaining = (1 - time) * FIXED_STEP;
          ball.x = capX + nx * (contactRadius + 1e-7) + ball.vx * remaining;
          ball.y = capY + ny * (contactRadius + 1e-7) + ball.vy * remaining;
          rx = ball.x - px; ry = ball.y - py; d = Math.hypot(rx, ry);
        }
      }
      if (d < contactRadius && d > EPSILON) {
        const nx = rx / d, ny = ry / d;
        const penetration = contactRadius - d + 1e-7;
        ball.x += nx * penetration; ball.y += ny * penetration;
        reflectContact(sim, ball, nx, ny, wallVx, wallVy);
      }
    }

    // Nearest point on the remaining arc. The gap's center angles are handled
    // by the rounded caps above; using a radial clamp there caused old snaps.
    distance = Math.hypot(ball.x, ball.y);
    if (distance < EPSILON) return;
    const angle = Math.atan2(ball.y, ball.x);
    if (Math.abs(wrappedAngle(angle - sim.gapAngle)) < sim.gapWidth / 2) return;
    const separation = Math.abs(distance - 1);
    if (separation >= contactRadius) return;
    const side = distance < 1 ? -1 : 1;
    const nx = ball.x / distance * side, ny = ball.y / distance * side;
    const penetration = contactRadius - separation + 1e-7;
    ball.x += nx * penetration; ball.y += ny * penetration;
    reflectContact(sim, ball, nx, ny);
  }

  function pairContact(sim, a, b, h) {
    const size = a.r + b.r;
    let dx = b.x - a.x, dy = b.y - a.y;
    let distance2 = dx * dx + dy * dy;
    let swept = false;
    if (distance2 >= size * size) {
      // Swept contact avoids tiny discs passing through one another at higher
      // density. Broad-phase cells cover both centers' per-step travel.
      const ox = b.px - a.px, oy = b.py - a.py;
      const sx = dx - ox, sy = dy - oy;
      const aa = sx * sx + sy * sy;
      if (aa < EPSILON || ox * sx + oy * sy >= 0) return;
      const bb = 2 * (ox * sx + oy * sy);
      const cc = ox * ox + oy * oy - size * size;
      const discriminant = bb * bb - 4 * aa * cc;
      if (cc <= 0 || discriminant < 0) return;
      const time = (-bb - Math.sqrt(discriminant)) / (2 * aa);
      if (time < 0 || time > 1) return;
      const ax = a.px + (a.x - a.px) * time;
      const ay = a.py + (a.y - a.py) * time;
      const bx = b.px + (b.x - b.px) * time;
      const by = b.py + (b.y - b.py) * time;
      dx = bx - ax; dy = by - ay;
      distance2 = dx * dx + dy * dy;
      a.x = ax; a.y = ay; b.x = bx; b.y = by;
      a.contactRemaining = b.contactRemaining = (1 - time) * h;
      swept = true;
    }
    let distance = Math.sqrt(distance2);
    if (distance < EPSILON) {
      dx = Math.cos((a.index + b.index) * 2.399963); dy = Math.sin((a.index + b.index) * 2.399963);
      distance = 1;
    }
    const nx = dx / distance, ny = dy / distance;
    const penetration = Math.max(0, size - Math.sqrt(distance2));
    if (penetration > 0) {
      const correction = (penetration + 1e-7) * .5;
      a.x -= correction * nx; a.y -= correction * ny;
      b.x += correction * nx; b.y += correction * ny;
    }
    const relative = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (relative < 0) {
      // Equal masses and an elastic normal impulse. Tangential motion remains.
      a.vx += relative * nx; a.vy += relative * ny;
      b.vx -= relative * nx; b.vy -= relative * ny;
      impact(sim, -relative);
    }
    if (swept) {
      a.x += a.vx * a.contactRemaining; a.y += a.vy * a.contactRemaining;
      b.x += b.vx * b.contactRemaining; b.y += b.vy * b.contactRemaining;
    }
  }

  function solvePairs(sim, h, maxTravel) {
    // Reused typed cell lists avoid allocating thousands of maps/arrays per
    // substep. Queries cover the swept route, including the other disc's travel.
    const size = sim.radius * 2 + 1e-6;
    const offset = 1.3;
    const dimension = Math.ceil(offset * 2 / size) + 2;
    if (!sim.grid || sim.grid.dimension !== dimension) {
      sim.grid = { dimension, head: new Int32Array(dimension * dimension), next: new Int32Array(sim.balls.length) };
    }
    const { head, next } = sim.grid;
    head.fill(-1);
    for (const ball of sim.balls) {
      if (!ball.active) continue;
      const gx = clamp(Math.floor((ball.x + offset) / size), 0, dimension - 1);
      const gy = clamp(Math.floor((ball.y + offset) / size), 0, dimension - 1);
      const key = gy * dimension + gx;
      next[ball.index] = head[key]; head[key] = ball.index;
    }
    const reach = size + maxTravel;
    for (const a of sim.balls) {
      if (!a.active) continue;
      const left = clamp(Math.floor((Math.min(a.x, a.px) - reach + offset) / size), 0, dimension - 1);
      const right = clamp(Math.floor((Math.max(a.x, a.px) + reach + offset) / size), 0, dimension - 1);
      const top = clamp(Math.floor((Math.min(a.y, a.py) - reach + offset) / size), 0, dimension - 1);
      const bottom = clamp(Math.floor((Math.max(a.y, a.py) + reach + offset) / size), 0, dimension - 1);
      for (let gy = top; gy <= bottom; gy++) {
        const row = gy * dimension;
        for (let gx = left; gx <= right; gx++) {
          let index = head[row + gx];
          while (index !== -1) {
            if (index > a.index) pairContact(sim, a, sim.balls[index], h);
            index = next[index];
          }
        }
      }
    }
  }

  function crossingFraction(ball, outer) {
    const dx = ball.x - ball.px, dy = ball.y - ball.py;
    const aa = dx * dx + dy * dy;
    const bb = 2 * (ball.px * dx + ball.py * dy);
    const cc = ball.px * ball.px + ball.py * ball.py - outer * outer;
    const determinant = bb * bb - 4 * aa * cc;
    if (aa < EPSILON || determinant < 0) return 1;
    return clamp((-bb + Math.sqrt(determinant)) / (2 * aa), 0, 1);
  }

  function decide(sim, fraction) {
    if (sim.resolved || sim.activeCount !== sim.winnerTarget || sim.winnerTarget < 1) return;
    const survivors = sim.balls.filter(ball => ball.active).sort((a, b) => a.sourceIndex - b.sourceIndex);
    if (survivors.length !== sim.winnerTarget) return;
    for (const ball of survivors) {
      // Freeze every survivor at the same physical instant, before a later
      // boundary crossing in this tick could eliminate more than requested.
      ball.x = ball.px + (ball.x - ball.px) * fraction;
      ball.y = ball.py + (ball.y - ball.py) * fraction;
      ball.vx = 0; ball.vy = 0;
    }
    sim.winnerBalls = survivors;
    sim.winners = survivors.map(ball => ball.entry);
    sim.winnerBall = survivors.length === 1 ? survivors[0] : null;
    sim.winner = survivors.length === 1 ? survivors[0].entry : null;
    sim.resolved = true;
    sim.decidedAt = sim.elapsed + FIXED_STEP * fraction;
  }

  function entirelyOutside(ball, bounds) {
    return ball.x + ball.r < bounds.left || ball.x - ball.r > bounds.right ||
      ball.y + ball.r < bounds.top || ball.y - ball.r > bounds.bottom;
  }

  function tick(sim) {
    const h = FIXED_STEP;
    // An untouched preview has no selected survivors, even when the target
    // equals the pool. Only advancing the game resolves that valid edge case.
    if (!sim.resolved && sim.activeCount === sim.winnerTarget) decide(sim, 0);
    sim.previousGapAngle = sim.gapAngle;
    sim.gapAngle = sim.initialAngle + sim.gapSpeed * (sim.elapsed + h);
    let maxTravel = 0;
    for (const ball of sim.balls) {
      if (ball.removed || (sim.resolved && ball.active)) continue;
      ball.px = ball.x; ball.py = ball.y;
      ball.vy += sim.gravity * h;
      capSpeed(ball);
      ball.x += ball.vx * h; ball.y += ball.vy * h;
      if (ball.active) {
        maxTravel = Math.max(maxTravel, Math.abs(ball.vx) * h, Math.abs(ball.vy) * h);
        wallContact(sim, ball);
      }
    }
    if (!sim.resolved && sim.activeCount > sim.winnerTarget) {
      solvePairs(sim, h, maxTravel);
      const leaving = [];
      for (const ball of sim.balls) {
        if (!ball.active) continue;
        capSpeed(ball);
        wallContact(sim, ball);
        const outer = 1 + sim.rim + ball.r;
        if (ball.x * ball.x + ball.y * ball.y > outer * outer) {
          leaving.push({ ball, fraction: crossingFraction(ball, outer) });
        }
      }
      leaving.sort((a, b) => a.fraction - b.fraction || a.ball.index - b.ball.index);
      sim.lastExitCount = 0;
      for (const event of leaving) {
        if (sim.activeCount <= sim.winnerTarget) break;
        const ball = event.ball;
        ball.active = false; ball.escaped = true;
        ball.exitAt = sim.elapsed + event.fraction * h;
        sim.activeCount--; sim.escapedCount++; sim.lastExitCount++;
        if (sim.activeCount === sim.winnerTarget) decide(sim, event.fraction);
      }
    }
    let outbound = 0;
    for (const ball of sim.balls) {
      if (!ball.escaped || ball.removed) continue;
      if (entirelyOutside(ball, sim.bounds)) ball.removed = true;
      else outbound++;
    }
    sim.outboundCount = outbound;
    sim.elapsed += h;
    sim.steps++;
    sim.done = sim.resolved && outbound === 0;
  }

  function step(sim, seconds) {
    if (!sim || sim.done || !Number.isFinite(seconds) || seconds <= 0) return sim;
    sim.accumulator += Math.min(.25, seconds);
    while (sim.accumulator + 1e-10 >= FIXED_STEP && !sim.done) {
      sim.accumulator -= FIXED_STEP;
      tick(sim);
    }
    return sim;
  }

  return { create, step, setBounds, consumeImpacts, opening, entirelyOutside, FIXED_STEP };
});
