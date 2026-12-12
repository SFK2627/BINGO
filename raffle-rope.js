/* Event Live — Cut the Rope.
 * The host supplies the winner. This module only animates that result: a
 * fixed-step pendulum, a real severing point, and an uninterrupted free fall.
 * Drawing/resizing never chooses an entry or advances time a second time.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.RaffleRope = api;
  root.initLineScene = function (sc) {
    sc.ropeScene = api.create(sc.shown || [], sc.winner, {
      seed: sc.seed, durationSeconds: sc.durationSeconds
    });
    sc.racers = sc.ropeScene.cards;
    return sc;
  };
  root.drawLineScene = function (sc, progress) {
    return api.draw(sc, progress, { ctx, width: W, height: H,
      light: typeof document !== 'undefined' && document.body.classList.contains('light') });
  };
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const TAU = Math.PI * 2;
  const STEP = 1 / 120;
  const GRAVITY = 12;
  const LENGTH = 1.32;
  const HALF_HEIGHT = .45;
  const ROPE_LENGTH = LENGTH - HALF_HEIGHT;
  const CUT_FRACTION = .53;
  const COLORS = ['#ffd460', '#f89b9d', '#77deda', '#c0a2ff', '#b6e67e', '#f3acd8', '#88bafa', '#ffb074'];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = v => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };

  function seeded(seed) {
    let state = Number(seed) >>> 0;
    return () => {
      state += 0x6D2B79F5;
      let v = state;
      v = Math.imul(v ^ v >>> 15, v | 1);
      v ^= v + Math.imul(v ^ v >>> 7, v | 61);
      return ((v ^ v >>> 14) >>> 0) / 4294967296;
    };
  }

  function seedValue() {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const seed = new Uint32Array(1);
      crypto.getRandomValues(seed);
      return seed[0];
    }
    return Date.now() >>> 0;
  }

  function label(entry) {
    return String(entry && typeof entry === 'object'
      ? (entry.name ?? entry.label ?? entry.number ?? '') : entry ?? '');
  }

  function create(entries, winner, options = {}) {
    if (!Array.isArray(entries)) throw new TypeError('Rope entries must be an array.');
    const seed = options.seed == null ? seedValue() : Number(options.seed) >>> 0;
    const random = seeded(seed);
    const winnerIndex = winner == null ? -1 : entries.findIndex(entry => entry === winner ||
      (entry?.id != null && winner?.id != null && entry.id === winner.id));
    if (winner != null && winnerIndex < 0) throw new Error('The selected rope must belong to the eligible pool.');
    // Keep sufficient physical time for the last released card to leave the
    // canvas under gravity. The host still controls the on-screen duration.
    const duration = Number.isFinite(Number(options.durationSeconds)) ? Number(options.durationSeconds) : 8;
    const totalSteps = Math.ceil(clamp(duration, 8, 18) / STEP);
    const totalSeconds = totalSteps * STEP;
    const order = entries.map((_, index) => index).filter(index => index !== winnerIndex);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const firstCut = .85;
    const lastCut = totalSeconds - 3.35;
    const cutSteps = new Map(winnerIndex < 0 ? [] : order.map((index, rank) =>
      [index, Math.ceil((order.length === 1 ? Math.min(2, lastCut)
        : firstCut + (lastCut - firstCut) * rank / Math.max(1, order.length - 1)) / STEP)]));
    const cards = entries.map((entry, index) => {
      const theta = (random() - .5) * .20;
      const omega = (random() - .5) * .22;
      const colorIndex = Number.isInteger(entry?.colorIndex) ? entry.colorIndex : index;
      const color = /^#[0-9a-f]{6}$/i.test(entry?.color || '')
        ? entry.color : COLORS[(colorIndex % COLORS.length + COLORS.length) % COLORS.length];
      const cutStep = cutSteps.get(index) ?? Infinity;
      return {
        entry, id: entry?.id ?? index, index, i: index, label: label(entry), color, colorIndex,
        selected: index === winnerIndex, attached: true, theta, omega,
        x: LENGTH * Math.sin(theta), y: LENGTH * Math.cos(theta),
        vx: LENGTH * omega * Math.cos(theta), vy: -LENGTH * omega * Math.sin(theta),
        angle: -theta, spin: -omega, tension: GRAVITY * Math.cos(theta) + LENGTH * omega * omega,
        cutStep, cutTime: cutStep * STEP, exit: cutStep / totalSteps,
        cut: null, upper: null, tail: null, released: null, exited: false
      };
    });
    return { seed, entries: entries.slice(), selectedEntry: winner ?? null, selectedIndex: winnerIndex,
      cards, cutOrder: winnerIndex < 0 ? [] : order, totalSteps, totalSeconds, durationSeconds: duration,
      steps: 0, elapsed: 0, progress: 0, phase: 'ready', cutCount: 0,
      remaining: entries.length, events: [], layout: null };
  }

  function attachment(card) {
    return { x: card.x + Math.sin(card.angle) * HALF_HEIGHT,
      y: card.y - Math.cos(card.angle) * HALF_HEIGHT };
  }

  function sever(model, card) {
    const endpoint = attachment(card);
    const cut = { x: endpoint.x * CUT_FRACTION, y: endpoint.y * CUT_FRACTION,
      time: model.elapsed, step: model.steps, theta: card.theta, omega: card.omega };
    card.cut = cut;
    card.released = { x: card.x, y: card.y, vx: card.vx, vy: card.vy,
      angle: card.angle, spin: card.spin, tension: card.tension, time: model.elapsed };
    card.attached = false;
    const upperLength = ROPE_LENGTH * CUT_FRACTION;
    card.upper = { theta: card.theta, omega: card.omega,
      length: upperLength, velocity: -.32, restLength: upperLength * .92 };
    // The loose lower rope is a short Verlet chain. Its last point is attached
    // to the rotating card; the cut end is free, so it trails and recoils.
    const count = 4;
    card.tail = Array.from({ length: count + 1 }, (_, i) => {
      const q = i / count;
      const x = cut.x + (endpoint.x - cut.x) * q;
      const y = cut.y + (endpoint.y - cut.y) * q;
      const radius = Math.hypot(x, y);
      const vx = radius * card.omega * Math.cos(card.theta);
      const vy = -radius * card.omega * Math.sin(card.theta);
      return { x, y, previousX: x - vx * STEP, previousY: y - vy * STEP };
    });
    model.cutCount++;
    model.remaining--;
    model.events.push({ type: 'cut', entryId: card.id,
      strength: clamp(card.tension / GRAVITY * .5, .25, .75), time: model.elapsed });
  }

  function upperRope(card) {
    const rope = card.upper;
    rope.omega += (-(GRAVITY / Math.max(.2, rope.length)) * Math.sin(rope.theta)
      - 1.2 * rope.omega) * STEP;
    rope.theta += rope.omega * STEP;
    rope.velocity += (115 * (rope.restLength - rope.length) - 12 * rope.velocity) * STEP;
    rope.length += rope.velocity * STEP;
  }

  function lowerRope(card) {
    const nodes = card.tail;
    const endpoint = attachment(card);
    const last = nodes.length - 1;
    for (let i = 0; i < last; i++) {
      const point = nodes[i];
      const vx = (point.x - point.previousX) * .993;
      const vy = (point.y - point.previousY) * .993;
      point.previousX = point.x; point.previousY = point.y;
      point.x += vx; point.y += vy + GRAVITY * STEP * STEP;
    }
    const segment = ROPE_LENGTH * (1 - CUT_FRACTION) / last;
    for (let iteration = 0; iteration < 5; iteration++) {
      nodes[last].x = endpoint.x; nodes[last].y = endpoint.y;
      for (let i = last - 1; i >= 0; i--) {
        const a = nodes[i], b = nodes[i + 1];
        const dx = b.x - a.x, dy = b.y - a.y;
        const distance = Math.max(1e-7, Math.hypot(dx, dy));
        const adjustment = (distance - segment) / distance;
        const share = i + 1 === last ? 1 : .5;
        a.x += dx * adjustment * share;
        a.y += dy * adjustment * share;
        if (i + 1 !== last) {
          b.x -= dx * adjustment * .5;
          b.y -= dy * adjustment * .5;
        }
      }
    }
    nodes[last].x = endpoint.x; nodes[last].y = endpoint.y;
  }

  function tick(model) {
    model.steps++;
    model.elapsed = model.steps * STEP;
    for (const card of model.cards) {
      if (card.attached) {
        card.omega += (-(GRAVITY / LENGTH) * Math.sin(card.theta) - .045 * card.omega) * STEP;
        card.theta += card.omega * STEP;
        card.x = LENGTH * Math.sin(card.theta);
        card.y = LENGTH * Math.cos(card.theta);
        card.vx = LENGTH * card.omega * Math.cos(card.theta);
        card.vy = -LENGTH * card.omega * Math.sin(card.theta);
        card.angle = -card.theta;
        card.spin = -card.omega;
        card.tension = GRAVITY * Math.cos(card.theta) + LENGTH * card.omega * card.omega;
        if (model.steps === card.cutStep) sever(model, card);
      } else {
        // No teleport, opacity change, or disappearance clock: momentum is
        // inherited at the snip, then gravity carries the solid card away.
        card.vx *= Math.exp(-.025 * STEP);
        card.vy += GRAVITY * STEP;
        card.x += card.vx * STEP;
        card.y += card.vy * STEP;
        card.spin *= Math.exp(-.045 * STEP);
        card.angle += card.spin * STEP;
        upperRope(card);
        lowerRope(card);
        if (!card.exited && card.y - HALF_HEIGHT > 64) {
          card.exited = true;
          model.events.push({ type: 'exit', entryId: card.id, strength: 0, time: model.elapsed });
        }
      }
    }
  }

  function advance(model, value) {
    const progress = clamp(Number(value) || 0, 0, 1);
    const target = Math.floor(progress * model.totalSteps + 1e-8);
    if (target < model.steps) {
      const fresh = create(model.entries, model.selectedEntry,
        { seed: model.seed, durationSeconds: model.durationSeconds });
      Object.assign(model, fresh);
    }
    while (model.steps < target) tick(model);
    model.progress = progress;
    model.phase = progress === 0 ? 'ready'
      : progress === 1 && model.selectedIndex >= 0 ? 'complete' : 'cutting';
    return model;
  }

  function consumeEvents(model) { return model.events.splice(0); }

  function layout(width, height, count) {
    const w = Math.max(1, Number(width) || 1), h = Math.max(1, Number(height) || 1);
    const margin = clamp(w * .018, 8, 26), top = clamp(h * .09, 27, 48);
    const bottom = clamp(h * .08, 24, 40), usableH = Math.max(1, h - top - bottom);
    let best = null;
    for (let columns = 1; columns <= Math.max(1, Math.min(count, 12)); columns++) {
      const rows = Math.max(1, Math.ceil(count / columns));
      const cellW = Math.max(1, (w - 2 * margin) / columns), cellH = usableH / rows;
      const unit = Math.max(.1, Math.min(cellW * .27, cellH * .43, 180));
      const score = unit - (rows * columns - count) * .01;
      if (!best || score > best.score) best = { columns, rows, cellW, cellH, unit, score };
    }
    const cardW = Math.max(.1, Math.min(best.cellW * .82, best.unit * 3.2, 420));
    const cardH = best.unit * HALF_HEIGHT * 2;
    return { width: w, height: h, margin, top, bottom, ...best, cardW, cardH,
      fontSize: clamp(cardH * .55, 8, 54) };
  }

  function anchor(view, index, count) {
    const row = Math.floor(index / view.columns);
    const inRow = Math.min(view.columns, count - row * view.columns);
    return { x: view.width / 2 + ((index % view.columns) - (inRow - 1) / 2) * view.cellW,
      y: view.top + row * view.cellH + Math.min(12, view.cellH * .08) };
  }

  function projected(card, view, count) {
    const a = anchor(view, card.index, count);
    const x = a.x + card.x * view.unit, y = a.y + card.y * view.unit;
    const dx = Math.abs(Math.cos(card.angle)) * view.cardW * .5 +
      Math.abs(Math.sin(card.angle)) * view.cardH * .5;
    const dy = Math.abs(Math.sin(card.angle)) * view.cardW * .5 +
      Math.abs(Math.cos(card.angle)) * view.cardH * .5;
    return { anchor: a, x, y, left: x - dx, right: x + dx, top: y - dy, bottom: y + dy,
      visible: y - dy < view.height && x + dx > 0 && x - dx < view.width && y + dy > 0 };
  }

  function ink(color) {
    const hex = color.slice(1);
    const value = parseInt(hex.slice(0, 2), 16) * .2126 +
      parseInt(hex.slice(2, 4), 16) * .7152 + parseInt(hex.slice(4, 6), 16) * .0722;
    return value > 145 ? '#152c3c' : '#ffffff';
  }

  function rounded(ctx, x, y, w, h, radius, fill, stroke, strokeWidth = 1) {
    ctx.beginPath();
    ctx.roundRect(x, y, Math.max(.1, w), Math.max(.1, h), Math.max(.1, Math.min(radius, w / 2, h / 2)));
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = strokeWidth; ctx.stroke(); }
  }

  function textLine(ctx, value, x, y, size, color, maxWidth) {
    ctx.font = `750 ${Math.max(1, size)}px system-ui, sans-serif`;
    ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(value), x, y, Math.max(.1, maxWidth));
  }

  function fitLines(ctx, value, width, height) {
    const source = String(value).trim();
    const words = source.split(/\s+/);
    const numeric = /^[+\-\d.,]+$/.test(source);
    let font = Math.max(Math.min(9, height * .75),
      Math.min(numeric ? 58 : 36, height * (numeric || words.length === 1 ? .65 : .55)));
    const minimum = Math.min(font, 9);
    let lines = [source];
    const fit = size => {
      ctx.font = `750 ${Math.max(1, size)}px system-ui, sans-serif`;
      if (ctx.measureText(source).width <= width) return [source];
      if (words.length < 2 || height < size * 2.35) return null;
      let split = null, score = Infinity;
      for (let i = 1; i < words.length; i++) {
        const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
        const wa = ctx.measureText(a).width, wb = ctx.measureText(b).width;
        if (Math.max(wa, wb) <= width && Math.abs(wa - wb) < score) {
          split = [a, b]; score = Math.abs(wa - wb);
        }
      }
      return split;
    };
    while (font > minimum) {
      const candidate = fit(font);
      if (candidate) { lines = candidate; return { lines, font }; }
      font -= .5;
    }
    const candidate = fit(minimum);
    if (candidate) return { lines: candidate, font: minimum };
    ctx.font = `750 ${Math.max(1, minimum)}px system-ui, sans-serif`;
    let clipped = Array.from(source);
    while (clipped.length > 1 && ctx.measureText(clipped.join('') + '…').width > width) clipped.pop();
    return { lines: [clipped.join('') + '…'], font: minimum };
  }

  function drawCard(ctx, card, view, bounds, complete) {
    if (!bounds.visible) return;
    const w = view.cardW, h = view.cardH, winner = complete && card.selected;
    ctx.save();
    ctx.translate(bounds.x, bounds.y); ctx.rotate(card.angle);
    // One color belongs to this entry throughout the card, cut, and reveal.
    rounded(ctx, -w / 2, -h / 2 + Math.max(2, h * .09), w, h, h * .20, '#00000038');
    rounded(ctx, -w / 2, -h / 2, w, h, h * .20, card.color,
      winner ? '#fff2b5' : '#ffffff3d', winner ? Math.max(1.4, h * .07) : 1);
    const gloss = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    gloss.addColorStop(0, '#ffffff3a'); gloss.addColorStop(.5, '#ffffff00'); gloss.addColorStop(1, '#0000000e');
    rounded(ctx, -w / 2 + 1, -h / 2 + 1, w - 2, h - 2, h * .18, gloss);
    const label = fitLines(ctx, card.label, Math.max(1, w - Math.max(8, h * .35)), h);
    label.lines.forEach((line, index) => textLine(ctx, line, 0,
      (index - (label.lines.length - 1) / 2) * label.font * 1.13, label.font, ink(card.color), w - 7));
    ctx.restore();
  }

  function ropePath(ctx, points, unit, color, width) {
    if (points.length < 2) return;
    ctx.beginPath(); ctx.moveTo(points[0].x * unit, points[0].y * unit);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x * unit, points[i].y * unit);
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.strokeStyle = '#fff5cf55'; ctx.lineWidth = Math.max(.4, width * .25); ctx.stroke();
  }

  function drawRopes(ctx, card, view, at, light) {
    const unit = view.unit, width = clamp(unit * .065, 1.3, 4.6);
    ctx.save(); ctx.translate(at.x, at.y);
    if (card.attached) {
      ropePath(ctx, [{ x: 0, y: 0 }, attachment(card)], unit, light ? '#8e6738' : '#d4b77d', width);
    } else {
      const upper = card.upper;
      ropePath(ctx, [{ x: 0, y: 0 }, { x: Math.sin(upper.theta) * upper.length,
        y: Math.cos(upper.theta) * upper.length }], unit, light ? '#a3835d' : '#b7a27f', width);
      // Loose rope keeps full opacity and exits with the falling card.
      if (card.tail.some(point => at.y + point.y * unit < view.height + width))
        ropePath(ctx, card.tail, unit, light ? '#8e6738' : '#d4b77d', width);
      const age = card.cut ? (view.elapsed - card.cut.time) : Infinity;
      if (age >= 0 && age < .13) {
        const q = age / .13;
        const sx = card.cut.x * unit, sy = card.cut.y * unit;
        ctx.lineWidth = Math.max(1, width * .45); ctx.strokeStyle = '#ffe7ad';
        for (let i = 0; i < 5; i++) {
          const angle = i * TAU / 5 + .3, r1 = (1 + q * 5) * width, r2 = r1 + width * 1.4;
          ctx.beginPath(); ctx.moveTo(sx + Math.cos(angle) * r1, sy + Math.sin(angle) * r1);
          ctx.lineTo(sx + Math.cos(angle) * r2, sy + Math.sin(angle) * r2); ctx.stroke();
        }
      }
    }
    ctx.beginPath(); ctx.arc(0, 0, clamp(unit * .085, 2.1, 6), 0, TAU);
    ctx.fillStyle = light ? '#b18043' : '#dfbd7a'; ctx.fill();
    ctx.beginPath(); ctx.arc(-unit * .02, -unit * .02, clamp(unit * .032, .7, 2.3), 0, TAU);
    ctx.fillStyle = '#fff0bb'; ctx.fill();
    ctx.restore();
  }

  function drawScissors(ctx, model, view) {
    if (model.phase === 'ready' || model.phase === 'complete' || !model.cutOrder.length) return;
    const time = model.elapsed;
    let index = model.cutOrder.findIndex(i => model.cards[i].cutTime + .055 >= time);
    if (index < 0) return;
    const card = model.cards[model.cutOrder[index]];
    const previous = index > 0 ? model.cards[model.cutOrder[index - 1]] : null;
    const startTime = previous ? previous.cutTime + .055 : .05;
    const at = anchor(view, card.index, model.cards.length);
    const point = card.cut || { x: Math.sin(card.theta) * ROPE_LENGTH * CUT_FRACTION,
      y: Math.cos(card.theta) * ROPE_LENGTH * CUT_FRACTION };
    let x = at.x + point.x * view.unit, y = at.y + point.y * view.unit;
    const progress = clamp((time - startTime) / Math.max(.02, card.cutTime - startTime), 0, 1);
    const move = smooth(progress / .75);
    let fromX = x - Math.max(32, view.unit), fromY = y - Math.max(12, view.unit * .3);
    if (previous) {
      const old = anchor(view, previous.index, model.cards.length);
      fromX = old.x + previous.cut.x * view.unit; fromY = old.y + previous.cut.y * view.unit;
    }
    x = fromX + (x - fromX) * move;
    y = fromY + (y - fromY) * move - Math.sin(move * Math.PI) * Math.min(30, view.cellH * .2);
    const closure = smooth((progress - .78) / .22);
    const post = Math.max(0, time - card.cutTime) / .055;
    const open = 1 - closure + post * .45;
    const size = clamp(view.unit * .70, 15, 38);
    ctx.save(); ctx.translate(x, y); ctx.scale(size / 38, size / 38);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const sign of [-1, 1]) {
      const spread = sign * (2 + 11 * open);
      ctx.beginPath(); ctx.moveTo(-21, spread); ctx.lineTo(17, -spread * 17 / 21);
      ctx.strokeStyle = '#13293e'; ctx.lineWidth = 7; ctx.stroke();
      ctx.strokeStyle = '#e8edf0'; ctx.lineWidth = 4; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(-24, spread * 1.20, 7, 5.5, -sign * .2, 0, TAU);
      ctx.strokeStyle = '#ffad74'; ctx.lineWidth = 4; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, 0, 3.6, 0, TAU); ctx.fillStyle = '#adbdc7'; ctx.fill();
    ctx.beginPath(); ctx.arc(-.7, -.7, 1.3, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.restore();
  }

  function draw(sc, progress, options) {
    if (!sc.ropeScene || !Array.isArray(sc.ropeScene.cards)) sc.ropeScene = create(sc.shown || [], sc.winner,
      { seed: sc.seed, durationSeconds: sc.durationSeconds });
    const model = advance(sc.ropeScene, progress), { ctx, light = false } = options;
    if (!ctx || typeof ctx.fillRect !== 'function') throw new Error('Rope drawing surface is unavailable');
    const view = layout(options.width, options.height, model.cards.length);
    view.elapsed = model.elapsed;
    model.layout = view;
    sc.racers = model.cards;
    const width = view.width, height = view.height;
    ctx.save();
    const background = ctx.createLinearGradient(0, 0, width, height);
    background.addColorStop(0, light ? '#f6f1e6' : '#152b3b');
    background.addColorStop(1, light ? '#e5e6df' : '#091722');
    ctx.fillStyle = background; ctx.fillRect(0, 0, width, height);
    const spotlight = ctx.createRadialGradient(width * .5, height * .2, 0, width * .5, height * .2, width * .65);
    spotlight.addColorStop(0, light ? '#ffffff77' : '#72b6b60b'); spotlight.addColorStop(1, '#ffffff00');
    ctx.fillStyle = spotlight; ctx.fillRect(0, 0, width, height);
    const headSize = clamp(height * .035, 10, 15);
    const heading = model.phase === 'complete' && model.selectedIndex >= 0 ? 'WINNER'
      : model.phase === 'ready' ? 'CUT THE ROPE · READY'
        : `${model.remaining} OF ${model.cards.length} ROPES REMAINING`;
    textLine(ctx, heading, width / 2, Math.max(13, view.top * .42), headSize,
      light ? '#71582e' : '#f9dfab', width - 18);
    for (let row = 0; row < view.rows; row++) {
      const first = anchor(view, row * view.columns, model.cards.length);
      const inRow = Math.min(view.columns, model.cards.length - row * view.columns);
      if (!inRow) continue;
      const start = first.x - view.cellW * .40;
      const end = first.x + (inRow - 1 + .40) * view.cellW;
      rounded(ctx, start, first.y - 3, end - start, Math.max(4, view.unit * .12), 3,
        light ? '#a8afa5' : '#496778', light ? '#d1d2bc' : '#6e8c99', .7);
    }
    // Fixtures are behind the cards; released cards remain solid in front of
    // every rig until their rotated bounds physically cross the canvas edge.
    const bounds = model.cards.map(card => projected(card, view, model.cards.length));
    model.cards.forEach((card, index) => drawRopes(ctx, card, view, bounds[index].anchor, light));
    model.cards.filter(card => card.attached).forEach(card =>
      drawCard(ctx, card, view, bounds[card.index], model.phase === 'complete'));
    model.cards.filter(card => !card.attached).sort((a, b) => a.cutTime - b.cutTime).forEach(card =>
      drawCard(ctx, card, view, bounds[card.index], false));
    drawScissors(ctx, model, view);
    const poolCount = Number(sc.poolCount) || model.cards.length;
    const note = poolCount > model.cards.length
      ? `${model.cards.length} shown · all ${poolCount.toLocaleString()} entries are eligible`
      : `${poolCount.toLocaleString()} eligible ${poolCount === 1 ? 'entry' : 'entries'}`;
    // This fixed footer is a foreground panel, not a fade applied to a card.
    ctx.fillStyle = light ? '#e5e6df' : '#091722';
    ctx.fillRect(0, height - Math.max(20, view.bottom * .7), width, Math.max(20, view.bottom * .7));
    textLine(ctx, note, width / 2, height - Math.max(11, view.bottom * .35), clamp(height * .026, 8, 12),
      light ? '#52646a' : '#bad0d7', width - 14);
    ctx.restore();
    return model;
  }

  return { create, advance, consumeEvents, layout, anchor, projected, attachment, draw,
    constants: Object.freeze({ STEP, GRAVITY, LENGTH, HALF_HEIGHT, ROPE_LENGTH, CUT_FRACTION }) };
});
