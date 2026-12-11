/* Two clear stages for one participant/prize pair. View state never picks a result. */
'use strict';
function participantWord(c = state.c) {
  if (c.kind === 'number') return 'Number';
  const entries = lines(c.names);
  return entries.length && entries.every(name => /^\d+$/.test(name)) ? 'Number' : 'Name';
}

function drawSideWord(side, c = state.c) {
  return side === 'participant' ? participantWord(c) : side === 'prize' ? 'Prize' : participantWord(c) + ' + Prize';
}

function dualButtonLabel(drawing = false) {
  const side = drawing ? activeDrawSide || nextSide() : nextSide();
  return (drawing ? 'DRAWING ' : 'DRAW ') + drawSideWord(side).toUpperCase() + (drawing ? '…' : '');
}

function updateSequenceLabels(c = config()) {
  const word = participantWord(c);
  const select = $('dualSequence');
  for (const option of select.options) {
    option.textContent = option.value === 'participant' ? word + ' first → Prize' :
      option.value === 'prize' ? 'Prize first → ' + word : word + ' + Prize together';
  }
}

function syncDualUI() {
  const dual = state.c.type === 'dual' && !isEmpty();
  $('stage').classList.toggle('is-dual', dual);
  $('dualStage').hidden = !dual;
  $('arena').hidden = dual;
  $('arenaTag').hidden = dual;
  if (!dual) return;
  const word = participantWord(), locked = pending();
  const last = roundEntries().at(-1);
  const announcing = drawPhase === 'revealing';
  const priorPair = !locked && (!busy || announcing) ? last : null;
  const sequenceText = sequence() === 'both' ? word + ' + Prize together' :
    sequence() === 'participant' ? word + ' → Prize' : 'Prize → ' + word;
  const step = sequence() === 'both' ? 'ONE DRAW · ONE PAIR' : locked ? 'STEP 2 OF 2' : 'STEP 1 OF 2';
  $('dualGuideOrder').textContent = sequenceText;
  $('dualGuideStep').textContent = completeRound() && !locked ? 'ROUND COMPLETE' : step;
  $('dualEntryLabel').textContent = word.toUpperCase();
  $('entryWheel').setAttribute('aria-label', word + ' wheel');
  $('dualEntryCount').textContent = state.pool.length.toLocaleString() + ' ' + word.toLowerCase() + (state.pool.length === 1 ? '' : 's') + ' remaining';
  $('dualPrizeCount').textContent = state.prizes.length.toLocaleString() + ' prize' + (state.prizes.length === 1 ? '' : 's') + ' remaining';

  for (const side of ['participant', 'prize']) {
    const prefix = side === 'participant' ? 'dualEntry' : 'dualPrize';
    const panel = $(side === 'participant' ? 'entryPanel' : 'prizePanel');
    const value = side === 'participant' ? locked?.entry : locked?.prize;
    const previous = side === 'participant' ? priorPair?.entry : priorPair?.prize;
    const spinning = busy && drawPhase === 'animating' && (activeDrawSide === 'both' || activeDrawSide === side);
    const next = !busy && remaining() > 0 && !completeRound() && (nextSide() === 'both' || nextSide() === side);
    panel.dataset.state = spinning ? 'drawing' : value ? 'selected' : next ? 'next' : previous ? 'previous' : 'waiting';
    $(prefix + 'State').textContent = spinning ? 'DRAWING ' + drawSideWord(side).toUpperCase() : value ? 'SELECTED' : next ? 'NEXT DRAW' : previous ? 'LAST PAIR' : 'WAITING';
    $(prefix + 'ValueLabel').textContent = value ? 'Selected ' + drawSideWord(side).toLowerCase() : previous ? 'Previous ' + drawSideWord(side).toLowerCase() : spinning ? 'Choosing ' + drawSideWord(side).toLowerCase() : 'Ready for ' + drawSideWord(side).toLowerCase();
    $(prefix + 'Value').textContent = value?.name || previous?.name || (spinning ? 'Drawing…' : '—');
    $(prefix + 'Value').title = value?.name || previous?.name || '';
    $(prefix + 'Value').classList.toggle('has-value', !!(value || previous));
    fitDualValue($(prefix + 'Value'));
  }
  const active = nextSide();
  $('dualInstruction').textContent = busy ? (drawPhase === 'revealing' ? 'Selection revealed' : 'Drawing ' + drawSideWord(activeDrawSide || active).toLowerCase() + '…') :
    !remaining() ? 'Every prize has been awarded.' : completeRound() ? 'This round is complete. Start the next round when ready.' :
    locked ? 'Selected ' + drawSideWord(locked.entry ? 'participant' : 'prize').toLowerCase() + ' stays locked. Next: draw ' + drawSideWord(active).toLowerCase() + '.' :
    sequence() === 'both' ? 'One click draws a ' + word.toLowerCase() + ' and a prize together.' : 'First draw the ' + drawSideWord(active).toLowerCase() + '. Then complete the pair.';
}

function fitDualValue(element) {
  let size = Math.min(31, Math.max(17, element.clientWidth * .09));
  element.style.fontSize = size + 'px';
  const availableHeight = Math.max(22, element.parentElement.clientHeight - 28);
  while ((element.scrollHeight > availableHeight || element.scrollWidth > element.clientWidth) && size > 11) {
    element.style.fontSize = --size + 'px';
  }
}

function paintDualWheel(target, bitmap, angle) {
  const rect = target.parentElement.getBoundingClientRect();
  const width = Math.max(1, rect.width), height = Math.max(1, rect.height);
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const pw = Math.round(width * ratio), ph = Math.round(height * ratio);
  if (target.width !== pw || target.height !== ph) { target.width = pw; target.height = ph; }
  const c = target.getContext('2d');
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.clearRect(0, 0, width, height);
  const radius = Math.max(1, Math.min(width - 22, height - 22) / 2);
  const x = width / 2, y = height / 2 + 2;
  if (radius < 4 || !bitmap) return;
  c.save(); c.translate(x, y); c.rotate(angle);
  c.drawImage(bitmap, -radius, -radius, radius * 2, radius * 2);
  c.restore();
  const hub = Math.max(7, radius * .095);
  circle(c, x, y, hub, '#c89942');
  circle(c, x, y, hub * .78, '#fff4d2');
  circle(c, x, y, hub * .38, '#9b712f');
  c.fillStyle = '#fff3c8'; c.strokeStyle = '#9d7133'; c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(x - Math.max(7, radius * .065), y - radius - 8);
  c.lineTo(x + Math.max(7, radius * .065), y - radius - 8);
  c.lineTo(x, y - radius + Math.max(10, radius * .09));
  c.closePath(); c.fill(); c.stroke();
  target.dataset.diameter = String(radius * 2);
  target.dataset.centerX = String(x); target.dataset.centerY = String(y);
}

function drawDualScene(sc) {
  const vertical = W / Math.max(1, H) < .83;
  $('dualBoards').classList.toggle('vertical', vertical);
  paintDualWheel($('entryWheel'), sc.bitmaps[0], sc.angles[0] || 0);
  paintDualWheel($('prizeWheel'), sc.bitmaps[1], sc.angles[1] || 0);
}

function fitDualValues(){if(!$('dualStage').hidden){fitDualValue($('dualEntryValue'));fitDualValue($('dualPrizeValue'))}}
