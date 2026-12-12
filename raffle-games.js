/* Event Live — original canvas games.
 * Wheel/race/line reveal the raffle selection. Circle Survival uses an actual
 * collision simulation and returns its surviving entry as the draw result.
 * Every duck stays in one shared river. Its identity and seeded movement stay
 * consistent while the pack changes position and approaches one finish line.
 */
const gameColors = ['#ffd460', '#f89b9d', '#77deda', '#c0a2ff', '#b6e67e', '#f3acd8', '#88bafa', '#ffb074'];
const gameLimits = { duck: 10000, line: 24, circle: 10000 };

function gameEntryColor(entry, fallbackIndex = 0) {
  if (/^#[0-9a-f]{6}$/i.test(entry?.color || '')) return entry.color;
  const index = Number.isInteger(entry?.colorIndex) ? entry.colorIndex : fallbackIndex;
  return gameColors[(index % gameColors.length + gameColors.length) % gameColors.length];
}

function gameScene(sc) {
  if (sc.mode === 'circle') return initCircleScene(sc, { seed: sc.seed, winnerTarget: sc.winnerTarget });
  if (sc.mode === 'duck') return initDuckRaceScene(sc);
  if (sc.mode === 'line') return initLineScene(sc);
  const n = sc.shown.length;
  // Motion randomness is separate from the secure winner draw. One seed keeps
  // a 10,000-entry field from making thousands of crypto calls on each frame.
  let motionSeed = random(2147483646) + 1;
  const motionRandom = () => {
    motionSeed = (motionSeed * 16807) % 2147483647;
    return (motionSeed - 1) / 2147483646;
  };
  const order = sc.shown.filter(entry => entry.id !== sc.winner?.id);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(motionRandom() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const ranks = new Map(order.map((entry, index) => [entry.id, index + 1]));
  const ballRadius = Math.min(.19, .72 / Math.sqrt(Math.max(1, n)));
  sc.racers = sc.shown.map((entry, index) => {
    const phase = motionRandom() * TAU;
    const angle = index * 2.399963229728653;
    const radius = Math.sqrt((index + .5) / Math.max(1, n)) * (.91 - ballRadius);
    const winner = entry.id === sc.winner?.id;
    const rank = winner ? 0 : ranks.get(entry.id);
    return {
      entry, i: index, color: gameEntryColor(entry, index), phase,
      x: radius * Math.cos(angle), y: radius * Math.sin(angle),
      vx: Math.cos(phase) * (.4 + motionRandom() * .4),
      vy: Math.sin(phase) * (.4 + motionRandom() * .4),
      exit: winner ? Infinity : .18 + .68 * rank / Math.max(1, n - (sc.winner ? 1 : 0)),
      rank
    };
  });
  sc.ballRadius = ballRadius;
  sc.simT = 0;
  sc.background = null;
  sc.duckHitboxes = [];
  return sc;
}

function capsule(x, y, w, h, fill, stroke) {
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(.1, w), Math.max(.1, h), Math.max(.1, Math.min(w, h) * .25));
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function gameCaption(sc, t, label, extra = '') {
  const fs = Math.max(9, Math.min(13, H * .037));
  text(label, W / 2, Math.max(13, fs + 4), fs, '#f2f7fd', W - 16);
  if (extra) text(extra, W / 2, H - 10, Math.max(8, fs - 2), '#a9becf', W - 16);
}

function visibleNote(sc) {
  return sc.poolCount > sc.shown.length
    ? `${sc.shown.length} shown · all ${sc.poolCount.toLocaleString()} entries are eligible`
    : `${sc.poolCount.toLocaleString()} eligible entries`;
}

const duckSprites = new Map();
function duckSprite(index, customColor, highResolution = true) {
  const color = gameEntryColor({ color: customColor, colorIndex: index }, index);
  const key = color + (highResolution ? ':large' : ':race');
  if (duckSprites.has(key)) return duckSprites.get(key);
  const cv = document.createElement('canvas');
  cv.width = highResolution ? 540 : 216;
  cv.height = highResolution ? 360 : 144;
  const c = cv.getContext('2d');
  // Keep the entire silhouette inside both sprite resolutions. The old
  // centered 2.3x transform clipped the top of the head before any reveal.
  c.translate(cv.width / 2, cv.height * .55);
  c.scale(2.15 * cv.width / 216, 2.15 * cv.height / 144);
  c.lineJoin = 'round';

  const body = c.createLinearGradient(-8, -14, 5, 23);
  body.addColorStop(0, '#fffbe0');
  body.addColorStop(.3, color);
  body.addColorStop(1, '#967039');
  c.fillStyle = body;
  c.strokeStyle = '#332c3980';
  c.lineWidth = .9;
  c.beginPath();
  c.moveTo(-35, -5);
  c.quadraticCurveTo(-42, -18, -27, -10);
  c.quadraticCurveTo(-18, -7, -7, -11);
  c.quadraticCurveTo(22, -20, 31, 0);
  c.bezierCurveTo(40, 18, 6, 27, -23, 17);
  c.quadraticCurveTo(-37, 12, -35, -5);
  c.fill();
  c.stroke();

  c.fillStyle = '#fff7d942';
  c.beginPath();
  c.ellipse(-10, 3, 19, 10, -.16, 0, TAU);
  c.fill();
  c.strokeStyle = '#8f673746';
  c.stroke();
  c.strokeStyle = '#ffffff5c';
  c.lineWidth = 1.7;
  c.beginPath();
  c.ellipse(-10, 1, 14, 6, -.16, Math.PI, Math.PI * 1.8);
  c.stroke();

  const head = c.createRadialGradient(9, -25, 1, 15, -15, 21);
  head.addColorStop(0, '#fffbe0');
  head.addColorStop(.5, color);
  head.addColorStop(1, '#b57b30');
  circle(c, 16, -15, 18.5, head);
  c.fillStyle = '#f79b40';
  c.beginPath();
  c.moveTo(29, -14);
  c.quadraticCurveTo(45, -17, 43, -8);
  c.quadraticCurveTo(38, -3, 28, -8);
  c.closePath();
  c.fill();
  c.strokeStyle = '#a45e28';
  c.lineWidth = .8;
  c.stroke();
  circle(c, 22, -20, 3.2, '#142334');
  circle(c, 23, -21, 1, '#fff');
  c.strokeStyle = '#ffffff83';
  c.lineWidth = 2;
  c.beginPath();
  c.arc(15, -15, 13.6, 3.9, 5.08);
  c.stroke();
  duckSprites.set(key, cv);
  return cv;
}

function initDuckRaceScene(sc) {
  let seed = sc.seed == null ? random(2147483646) + 1 : (Number(sc.seed) >>> 0) || 1;
  sc.duckSeed = seed;
  const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  const entries = sc.shown || [];
  const supplied = Array.isArray(sc.winners) && sc.winners.length ? sc.winners : sc.winner ? [sc.winner] : [];
  const requestedTarget = Number(sc.winnerTarget);
  const target = entries.length ? Math.max(1, Math.min(entries.length,
    Number.isFinite(requestedTarget) ? Math.floor(requestedTarget) : Math.max(1, supplied.length))) : 0;
  if (supplied.length && supplied.length !== target) throw new Error('Duck winner count must match the round target.');
  const entryById = new Map(entries.map(entry => [entry.id, entry]));
  const selectedIds = new Set();
  const winners = supplied.map(entry => {
    if (!entryById.has(entry.id) || selectedIds.has(entry.id)) throw new Error('Duck winners must be distinct eligible entries.');
    selectedIds.add(entry.id); return entryById.get(entry.id);
  });
  const winnerRanks = new Map(winners.map((entry, i) => [entry.id, i + 1]));
  const others = entries.filter(entry => !selectedIds.has(entry.id));
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1)); [others[i], others[j]] = [others[j], others[i]];
  }
  const ranks = new Map(others.map((entry, i) => [entry.id, i + 1]));
  sc.winners = winners; sc.winner = winners[0] || null; sc.winnerTarget = target;
  sc.duckFinishers = []; sc.duckFinisherDetails = []; sc.duckFinishedIds = new Set();
  sc.duckAllFinished = false;
  // Several ducks can stand behind one another on each visible starting
  // position. They share the *same beak X* and are full size, rather than a
  // squashed column of tiny ducks. Once GO fires they spread across the river.
  const startRows = Math.max(4, Math.min(9, Math.round(Math.max(1,H-60)/50)));
  sc.racers = entries.map((entry, i) => {
    const label = String(entry.name), words = label.trim().split(/\s+/);
    const tag = label.length <= 6 || /^[+\-\d.,]+$/.test(label) ? label
      : words.length > 1 ? words.slice(0, 4).map(word => Array.from(word)[0]).join('') : Array.from(label).slice(0, 5).join('') + '…';
    const finishRank = winnerRanks.get(entry.id) || null;
    const finishQ = finishRank == null ? null : target === 1 ? .96 : .68 + .28 * (finishRank - 1) / (target - 1);
    return { entry, i, color: gameEntryColor(entry, i),
      colorIndex: Number.isInteger(entry.colorIndex) ? entry.colorIndex : i, tag,
      phase: rand() * TAU, phase2: rand() * TAU, sway: .065 + rand() * .035,
      start: 0, riverY: ((i % startRows) + .5) / startRows,
      cruiseY: (i + .5) / Math.max(1, entries.length),
      finishRank, finishQ, selected: finishRank != null,
      rank: finishRank == null ? winners.length + ranks.get(entry.id) : finishRank - 1,
      nonwinnerFinish: finishRank == null ? .68 + .26 * (1 - (ranks.get(entry.id) - 1) / Math.max(1, others.length - 1)) : 0 };
  });
  sc.duckHitboxes = sc.racers.map(racer => ({ entry: racer.entry, id: racer.entry.id,
    index: racer.i, racer, label: String(racer.entry.name), visible: true, alpha: 1,
    color: racer.color, colorIndex: racer.colorIndex, finishRank: racer.finishRank,
    duckBounds: {}, labelBounds: null }));
  sc.duckIds = sc.racers.map(racer => racer.entry.id);
  sc.duckRenderOrder = [...sc.duckHitboxes];
  sc.duckView = null;
  sc.background = null;
  sc.raceCacheKey = null;
  return sc;
}

function duckRaceLayout(sc) {
  const total=sc.racers.length,margin=Math.max(7,Math.min(18,W*.018));
  // ONE full-height river and ONE consistently large duck size. Participants
  // may naturally overlap at the shared starting line; no scoreboard above.
  const top=H>220?38:H>140?32:Math.max(24,H*.17);
  const bottom=Math.max(top+1,H-25),height=Math.max(1,bottom-top);
  const duckSize=Math.max(18,Math.min(105,Math.max(58,H*.175),W*.24));
  const worldHeight=height,focus=false,overviewWidth=0;
  const trackRight=W-margin,riverWidth=Math.max(1,trackRight-margin);
  const finishX=Math.max(margin+2,trackRight-duckSize*.65);
  const startX=Math.min(finishX-1,margin+duckSize*.96);
  return {sharedRiver:true,focus,page:0,pages:1,size:total,start:0,count:total,total,
    top,bottom,height,worldHeight,margin,riverWidth,trackRight,startX,finishX,
    courseWidth:Math.max(1,finishX-startX),duckSize,startDuckSize:duckSize,winnerSize:duckSize,
    labelFontSize:Math.max(11,Math.min(18,duckSize*.23)),dense:false,
    fullNames:total<=16,persistentLabels:false,
    overviewWidth,cameraY:0,maxCameraY:0,visibleIds:sc.duckIds};
}

function positionDuckCamera(sc,layout,q,leader) {
  layout.cameraY=0;layout.visibleIds=sc.duckIds;layout.count=layout.total;
  for(const hit of sc.duckHitboxes)hit.visible=true;
}

function drawDuckOverview(sc,layout) {
  if(!layout.focus)return;
  const x=layout.trackRight+10,y=layout.top,w=W-x-5,h=layout.height;
  capsule(x,y,w,h,'#082b3ee8','#b7d9d66b');
  const inset=6,iw=Math.max(1,w-inset*2),ih=Math.max(1,h-38),iy=y+24;
  const bandY=iy+layout.cameraY/layout.worldHeight*ih,bandH=layout.height/layout.worldHeight*ih;
  ctx.fillStyle='#d1fff820';ctx.fillRect(x+inset,bandY,iw,bandH);
  ctx.strokeStyle='#fbe2a7';ctx.lineWidth=1;ctx.strokeRect(x+inset,bandY,iw,bandH);
  for(const hit of sc.duckHitboxes){
    const px=x+inset+Math.min(1,hit.progress)*(iw-4)+2;
    const py=iy+hit.worldY/layout.worldHeight*ih;
    circle(ctx,px,py,sc.racers.length<100?2:1,hit.color);
  }
  text('ALL '+layout.total,x+w/2,y+11,Math.min(10,w*.15),'#fff4ce',w-4);
  text('FIELD VIEW',x+w/2,y+h-7,Math.min(8,w*.12),'#b8d9d7',w-4);
  sc.duckOverviewBounds={x,y:iy,width:w,height:ih};
}

function raceLabel(c, value, maxWidth) {
  if (c.measureText(value).width <= maxWidth) return value;
  let lo = 0, hi = value.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (c.measureText(value.slice(0, mid) + '…').width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo ? value.slice(0, lo) + '…' : '…';
}

function raceBackground(sc, layout) {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.ceil(W)); cv.height = Math.max(1, Math.ceil(H));
  const c = cv.getContext('2d');
  const water = c.createLinearGradient(0, 0, W * .17, H);
  water.addColorStop(0, '#174e66'); water.addColorStop(.42, '#167b8b'); water.addColorStop(1, '#104558');
  c.fillStyle = water; c.fillRect(0, 0, W, H);
  const glow = c.createRadialGradient(W * .45, H * .36, 0, W * .45, H * .36, Math.max(W, H) * .6);
  glow.addColorStop(0, '#65c6c721'); glow.addColorStop(1, '#2a8f9c00');
  c.fillStyle = glow; c.fillRect(0, 0, W, H);
  // One uninterrupted river: only the two outer banks and one finish banner.
  for (const bank of [0, 1]) {
    c.beginPath();
    c.moveTo(0, bank ? H : 0); c.lineTo(W, bank ? H : 0);
    c.lineTo(W, bank ? H - 19 : 20);
    c.bezierCurveTo(W * .7, bank ? H - 25 : 27, W * .32, bank ? H - 13 : 14, 0, bank ? H - 20 : 23);
    c.closePath(); c.fillStyle = bank ? '#183d3c' : '#214646'; c.fill();
    c.strokeStyle = '#9bce9e30'; c.lineWidth = 2; c.stroke();
    for (let i = 0; i < 15; i++) {
      const x = (i + .3) / 15 * W, y = bank ? H - 12 : 11;
      c.strokeStyle = i % 2 ? '#8ab58e64' : '#b8c88251'; c.lineWidth = 1.3;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - 4, y + (bank ? -9 : 8));
      c.moveTo(x, y); c.lineTo(x + 5, y + (bank ? -7 : 6)); c.stroke();
    }
  }
  const check = Math.max(4, Math.min(11, H * .021));
  c.strokeStyle = '#e7f8e1ac'; c.lineWidth = Math.max(1, Math.min(2, W * .002));
  c.setLineDash([5, 5]); c.beginPath(); c.moveTo(layout.startX, layout.top);
  c.lineTo(layout.startX, layout.bottom); c.stroke(); c.setLineDash([]);
  for (let row = 0; row < Math.ceil(layout.height / check); row++) {
    for (let col = 0; col < 2; col++) {
      c.fillStyle = (row + col) % 2 ? '#f7f9ebdf' : '#143340e8';
      c.fillRect(layout.finishX + col * check, layout.top + row * check,
        check, Math.min(check, layout.bottom - layout.top - row * check));
    }
  }
  c.font = `900 ${Math.max(8, Math.min(12, W * .025))}px system-ui`;
  c.fillStyle = '#fff0bd'; c.textAlign = 'center'; c.textBaseline = 'middle';
  if(H>140){
    c.fillText('START', layout.startX, layout.top - 12, Math.max(28, W * .16));
    c.fillText('FINISH', layout.finishX + check, layout.top - 12, Math.max(28, W * .16));
  }
  sc.background = cv;
}

function duckProgressAt(racer, q) {
  const u = racer.selected ? q / racer.finishQ : q;
  const pace = Math.abs(u - 1) < 1e-12 ? 1 : u + Math.sin(Math.PI * u)
    * (.055 * Math.sin(TAU * u + racer.phase) + .014 * Math.sin(TAU * 2 * u + racer.phase2));
  return racer.selected ? pace : racer.nonwinnerFinish * pace;
}

function duckRacePositions(sc, t, layout) {
  const q = Math.max(0, Math.min(1, (t - .09) / .91));
  const envelope = Math.sin(Math.PI * q);
  const arrivals = [];
  let leader = null, furthest = null;
  for (const hit of sc.duckHitboxes) {
    const racer = hit.racer, winner = racer.selected;
    // Every participant starts at exactly zero; only the seeded race motion
    // spreads the pack after GO. Each supplied winner crosses in rank order.
    hit.progress = duckProgressAt(racer, q);
    const scatter = q*q*(3-2*q);
    const baseline = racer.riverY + scatter*(racer.cruiseY-racer.riverY);
    const swayRoom = Math.min(racer.sway, baseline * .6, (1 - baseline) * .6);
    hit.riverY = baseline + envelope * (swayRoom * Math.sin(TAU * .75 * q + racer.phase)
      + Math.min(.025, swayRoom * .4) * Math.sin(TAU * 1.45 * q + racer.phase2));
    hit.duckSize = layout.duckSize;
    const passed = Math.max(0, hit.progress - 1) * layout.courseWidth;
    const exitRoom = Math.max(1, layout.winnerSize * .48);
    hit.beakX = layout.startX + layout.courseWidth * Math.min(1, hit.progress)
      + exitRoom * (1 - Math.exp(-passed / exitRoom));
    hit.centerX = hit.beakX - hit.duckSize * .46;
    const pad = Math.max(layout.startDuckSize, layout.winnerSize) * .42;
    hit.centerY = layout.top + pad + Math.max(1, layout.worldHeight - pad * 2) * hit.riverY;
    const motion = Math.min(1, q / .08) * (winner && q > racer.finishQ ? Math.max(0, 1 - (q - racer.finishQ) / .10) : 1);
    const bob = Math.sin(q * 52 + racer.phase) * Math.min(3.4, hit.duckSize * .045) * motion;
    hit.centerY += bob; hit.worldY=hit.centerY-layout.top;
    hit.motion = motion; hit.paddlePhase = q * 105 + racer.phase;
    const bounds = hit.duckBounds;
    bounds.x = hit.centerX - hit.duckSize / 2; bounds.y = hit.centerY - hit.duckSize * .39;
    bounds.width = hit.duckSize; bounds.height = hit.duckSize * 2 / 3;
    hit.x = bounds.x; hit.y = bounds.y; hit.width = bounds.width; hit.height = bounds.height;
    hit.selected = winner; hit.crossedFinish = hit.progress >= 1; hit.labelBounds = null; hit.labelVisible = false;
    if (!furthest || hit.progress > furthest.progress) furthest = hit;
    if (!hit.crossedFinish && (!leader || hit.progress > leader.progress)) leader = hit;
    if (hit.crossedFinish && !sc.duckFinishedIds.has(hit.id)) {
      // The analytic curve is monotonic and equals one exactly at finishQ.
      // Sort those actual crossings when one animation frame spans several.
      arrivals.push({ hit, time: .09 + .91 * racer.finishQ });
    }
  }
  const finalFinisher=sc.duckHitboxes.find(hit=>hit.finishRank===sc.winnerTarget&&hit.crossedFinish);
  positionDuckCamera(sc,layout,q,finalFinisher||leader||furthest);
  arrivals.sort((a, b) => a.time - b.time || a.hit.index - b.hit.index);
  for (const arrival of arrivals) {
    const hit = arrival.hit;
    if (sc.duckFinishedIds.has(hit.id)) continue;
    sc.duckFinishedIds.add(hit.id); sc.duckFinishers.push(hit.entry);
    sc.duckFinisherDetails.push({ entry: hit.entry, id: hit.id, rank: sc.duckFinishers.length,
      time: arrival.time, color: hit.color, colorIndex: hit.colorIndex });
  }
  sc.duckAllFinished = sc.winners.length > 0 && sc.duckFinishers.length === sc.winnerTarget;
  sc.duckRaceProgress = q;
  sc.duckLeaderId = (leader || furthest)?.entry.id ?? null;
  sc.duckLayout = layout;
  return leader || furthest;
}

function drawRiverDuck(hit, t) {
  const ds = hit.duckSize, x = hit.centerX, y = hit.centerY;
  if (ds < 3) {
    ctx.fillStyle = hit.racer.color;
    ctx.fillRect(x - ds * .4, y - ds * .1, ds * .8, ds * .43);
    return;
  }
  if (ds >= 15) {
    ctx.strokeStyle = '#d6fff17d'; ctx.lineWidth = Math.min(1.9, ds * .025);
    const ripple = Math.sin(hit.paddlePhase * .45) * .013 * hit.motion;
    ctx.beginPath(); ctx.ellipse(x - ds * .04, y + ds * .23, ds * (.43 + ripple), ds * .065, 0, 0, TAU); ctx.stroke();
    for (let wake = 0; wake < 3; wake++) {
      const strength = hit.motion * (1 - wake * .18);
      if (strength <= .01) continue;
      const wave = Math.sin(hit.paddlePhase * .55 - wake) * .024;
      ctx.strokeStyle = `rgba(202,255,242,${.23 + strength * .33})`;
      ctx.beginPath(); ctx.ellipse(x - ds * (.25 + wake * .25), y + ds * (.21 + wave * .3),
        ds * (.29 + wake * .18), ds * (.04 + wake * .025 + wave * .3), 0, .15, Math.PI * 1.85); ctx.stroke();
    }
    if (hit.motion > .01) {
      ctx.save(); ctx.globalAlpha = .48;
      for (let foot = 0; foot < 2; foot++) {
        const paddle = Math.sin(hit.paddlePhase + foot * Math.PI);
        ctx.beginPath(); ctx.ellipse(x + ds * (-.18 + foot * .24 + paddle * .035),
          y + ds * (.22 + paddle * .026), ds * .085, ds * .032, paddle * .45, 0, TAU);
        ctx.fillStyle = '#ffb75b'; ctx.fill();
      }
      ctx.restore();
    }
  }
  ctx.drawImage(duckSprite(hit.colorIndex, hit.color, false), hit.duckBounds.x, hit.duckBounds.y, ds, ds * 2 / 3);
  if (hit.crossedFinish) {
    ctx.strokeStyle = '#fff0a8'; ctx.lineWidth = Math.max(1.5, Math.min(3, ds * .035));
    ctx.beginPath(); ctx.ellipse(x, y - ds * .025, ds * .51, ds * .38, 0, 0, TAU); ctx.stroke();
    if (ds >= 28) {
      const badge = Math.min(15, Math.max(8, ds * .12));
      circle(ctx, x + ds * .27, y - ds * .32, badge, '#ffe09a');
      text(String(hit.finishRank), x + ds * .27, y - ds * .32, badge * 1.1, '#53391d', badge * 1.7);
    }
  }
}

function duckNameLabels(sc, layout, t) {
  // Stable, duck-attached labels. There is no separate roster or proximity
  // hiding: overlap is intentional, with a fixed paint order and zero blinking.
  const ordered = sc.duckRenderOrder.filter(hit => hit.visible && !hit.crossedFinish)
    .concat(sc.duckRenderOrder.filter(hit => hit.visible && hit.crossedFinish));
  for (const hit of ordered) {
    const ds = hit.duckSize, font = Math.max(10, Math.min(21, ds * .185));
    const label = hit.racer.tag;
    ctx.font = `900 ${font}px system-ui`;
    const desiredWidth = ctx.measureText(label).width + 12;
    const width = Math.min(ds * .83, Math.max(31, desiredWidth));
    const height = Math.max(16, ds * .255);
    const x = Math.max(layout.margin, Math.min(layout.trackRight - width,
      hit.centerX - ds * .08 - width / 2));
    const y = Math.max(layout.top, Math.min(layout.bottom - height,
      hit.centerY + ds * .10 - height / 2));
    capsule(x,y,width,height,'#fffdf1f5',hit.crossedFinish?'#ffe19c':hit.color);
    ctx.textAlign='center'; ctx.textBaseline='middle';ctx.fillStyle='#203947';
    ctx.fillText(label,x+width/2,y+height/2,width-9);
    hit.labelVisible=true;hit.labelText=label;
    hit.labelBounds={x,y,width,height};
  }
}

function raceDraw(sc, t) {
  const layout = duckRaceLayout(sc), key = [W, H, layout.total, layout.duckSize,layout.overviewWidth].join(':');
  if (!sc.background || sc.raceCacheKey !== key) {
    raceBackground(sc, layout); sc.raceCacheKey = key;
  }
  ctx.drawImage(sc.background, 0, 0, W, H);
  if (!sc.racers.length) return;
  const leader = duckRacePositions(sc, t, layout), q = sc.duckRaceProgress;
  // Moving water highlights travel across the single shared course.
  ctx.strokeStyle = '#d1faf323'; ctx.lineWidth = 1;
  for (let i = 0; i < 22; i++) {
    const x = ((i * .61803398875 - q * .37) % 1 + 1) % 1 * W;
    const y = layout.top + (i * .38196601125 % 1) * layout.height;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 15, y + 2, x + 31, y); ctx.stroke();
  }
  // Stable painter order from entry ID. Re-sorting by changing Y caused whole
  // ducks / name tags to pop in front or behind their neighbours on overtakes.
  const order = sc.duckRenderOrder;
  ctx.save();ctx.beginPath();ctx.rect(0,layout.top,layout.trackRight,layout.height);ctx.clip();
  for (const hit of order) if (hit.visible&&!hit.crossedFinish) drawRiverDuck(hit, t);
  // Every actual finisher remains visible above the continuing field.
  for (const hit of order) if (hit.visible&&hit.crossedFinish) drawRiverDuck(hit, t);
  duckNameLabels(sc, layout, t);ctx.restore();drawDuckOverview(sc,layout);
  sc.duckRosterBounds = [];
  if (t > 0 && t < .09) {
    const count = Math.max(1, Math.ceil((.09 - t) / .09 * 3)), dim = Math.min(66, W * .22, H * .34);
    capsule(W / 2 - dim / 2, H / 2 - dim / 2, dim, dim, '#09283de6', '#baf6ed83');
    text(String(count), W / 2, H / 2, dim * .59, '#fff3c8', dim * .8);
  } else if (t >= .09 && t < .13) {
    const dim = Math.min(66, W * .22, H * .34);
    capsule(W / 2 - dim * .7, H / 2 - dim / 2, dim * 1.4, dim, '#09283de6', '#baf6ed83');
    text('GO', W / 2, H / 2, dim * .49, '#fff3c8', dim * 1.2);
  }
  const finished = sc.duckFinishers.length;
  const top = sc.duckAllFinished ? (sc.winnerTarget === 1 ? `WINNER · ${sc.duckFinishers[0].name}` : `FIRST ${sc.winnerTarget} FINISHED`)
    : q > 0 ? `${finished}/${sc.winnerTarget} FINISHED · LEADING ${leader?.entry.name || ''}`
      : `FIRST ${sc.winnerTarget} TO FINISH · READY`;
  text(top, W * .43, 12, Math.min(12, Math.max(8, W * .027)), '#f6f6dc', W * .74);
  const footer = `${layout.total.toLocaleString()} full-size ducks · shared river · first ${sc.winnerTarget} win`;
  text(footer, W / 2, H - 9, Math.min(11, Math.max(8, W * .023)), '#d1f3f0', W - 16);
}

function lineDraw(sc, t) {
  return drawLineScene(sc, t);
}

// Circle physics advances only through CirclePhysics.step, never during paint.
function initCircleScene(sc, options = {}) {
  sc.physics = CirclePhysics.create(sc.shown || [], { winnerTarget: sc.winnerTarget, ...options });
  sc.racers = sc.physics.balls;
  for (const ball of sc.racers) {
    ball.color = gameEntryColor(ball.entry, ball.sourceIndex);
  }
  sc.winner = null;
  sc.winners = [];
  sc.background = null;
  return sc;
}

function circleBall(x, y, radius, ball, winner) {
  if (radius < 4) {
    circle(ctx, x, y, radius, ball.color);
    return;
  }
  const gloss = ctx.createRadialGradient(x - radius * .34, y - radius * .42, radius * .02, x, y, radius);
  gloss.addColorStop(0, '#fff9e1');
  gloss.addColorStop(.25, ball.color);
  gloss.addColorStop(.78, ball.color);
  gloss.addColorStop(1, '#2b3f50');
  circle(ctx, x + radius * .05, y + radius * .12, radius * .99, '#0000002b');
  circle(ctx, x, y, radius, gloss);
  ctx.strokeStyle = winner ? '#fff5bf' : '#ffffff82';
  ctx.lineWidth = winner ? Math.max(1.5, radius * .07) : Math.max(.6, radius * .035);
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.stroke();
  circle(ctx, x, y + radius * .02, radius * .74, '#fff9eef5');
  if (radius < 7) return;
  const numeric = /^[0-9]+$/.test(ball.entry.name);
  const label = numeric ? ball.entry.name : shortBall(ball.entry.name);
  const fs = Math.min(44, radius * (numeric ? .89 : .60));
  ctx.font = `850 ${fs}px system-ui`;
  const fitted = Math.max(4, Math.min(fs, fs * (radius * 1.25) / Math.max(1, ctx.measureText(label).width)));
  text(label, x, y + radius * .02, fitted, '#1c2d41', radius * 1.28);
}

function circleBackground(sc) {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.ceil(W)); cv.height = Math.max(1, Math.ceil(H));
  const c = cv.getContext('2d');
  const back = c.createRadialGradient(W / 2, H / 2, 5, W / 2, H / 2, Math.max(W, H) * .65);
  back.addColorStop(0, '#1c3a51');
  back.addColorStop(.65, '#0d2033');
  back.addColorStop(1, '#071320');
  c.fillStyle = back; c.fillRect(0, 0, W, H);
  sc.background = cv; sc.circleBackW = W; sc.circleBackH = H;
}

function circleDraw(sc) {
  if (!sc.physics) initCircleScene(sc, { seed: sc.seed, winnerTarget: sc.winnerTarget });
  const sim = sc.physics;
  if (!sc.background || sc.circleBackW !== W || sc.circleBackH !== H) circleBackground(sc);
  ctx.drawImage(sc.background, 0, 0, W, H);
  const top = 30, bottom = 24;
  const R = Math.max(3, Math.min((W - 28) * .46, Math.max(8, H - top - bottom) * .46));
  const x = W / 2, y = top + Math.max(8, H - top - bottom) / 2;
  const bounds = { left: -x / R, top: -y / R, right: (W - x) / R, bottom: (H - y) / R };
  CirclePhysics.setBounds(sim, bounds);
  const gap = sim.gapAngle, gapWidth = sim.gapWidth;
  sc.circleLayout = { x, y, radius: R, ballRadius: R * sim.radius, count: sim.balls.length, bounds };
  sc.winner = sim.winner;
  sc.winners = sim.winners;

  circle(ctx, x, y + 4, R * 1.026, '#020b1655');
  const floor = ctx.createRadialGradient(x - R * .3, y - R * .4, 0, x, y, R);
  floor.addColorStop(0, '#2a4e65'); floor.addColorStop(1, '#122c40');
  circle(ctx, x, y, R, floor);
  ctx.lineCap = 'round';
  if (gapWidth < TAU - .0001) {
    for (const rim of [
      { width: .056, color: '#041522' },
      { width: .035, color: '#6198aa' },
      { width: .014, color: '#d0f1ee' }
    ]) {
      ctx.lineWidth = Math.max(1, R * rim.width);
      ctx.strokeStyle = rim.color;
      ctx.beginPath();
      ctx.arc(x, y, R, gap + gapWidth / 2, gap + TAU - gapWidth / 2);
      ctx.stroke();
    }
    for (const angle of [gap - gapWidth / 2, gap + gapWidth / 2]) {
      circle(ctx, x + R * Math.cos(angle), y + R * Math.sin(angle), Math.max(1.2, R * sim.rim), '#ffdc99');
    }
  }

  // Escaped balls retain their real position and full opacity. They leave the
  // visible area by motion; a whole-disc bounds check is the only culling rule.
  sc.circleHitboxes = [];
  for (const ball of sim.balls) {
    if (ball.removed || CirclePhysics.entirelyOutside(ball, bounds)) continue;
    const px = x + ball.x * R, py = y + ball.y * R, radius = ball.r * R;
    const winner = sim.resolved && ball.active;
    if (winner) {
      ctx.strokeStyle = '#fff0a64d'; ctx.lineWidth = Math.max(1, radius * .07);
      ctx.beginPath(); ctx.arc(px, py, radius * 1.25, 0, TAU); ctx.stroke();
    }
    circleBall(px, py, radius, ball, winner);
    sc.circleHitboxes.push({ entry: ball.entry, x: px, y: py, radius, alpha: 1,
      color: ball.color, colorIndex: ball.colorIndex, winner,
      active: ball.active, escaped: ball.escaped });
  }
  const target = sim.winnerTarget === 1 ? 'LAST BALL WINS' : `LAST ${sim.winnerTarget} WIN`;
  const heading = sim.elapsed === 0 ? `${sim.balls.length.toLocaleString()} BALLS READY · ${target}` : sim.resolved
    ? (sim.winnerTarget === 1 ? 'LAST BALL STANDING' : `${sim.winnerTarget} SURVIVORS`)
    : `${sim.activeCount.toLocaleString()} LEFT · ${Math.floor(sim.elapsed)}s · ${target}`;
  text(heading, W / 2, 15, Math.min(12, Math.max(9, W * .025)), '#ecf6f4', Math.max(80, W - 150));
}
