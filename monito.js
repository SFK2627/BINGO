/* Event Live V13 — manual Monito / Monita host controller.
 * Pairing lives in monito-engine.js. A draw is saved exactly once before its
 * gift opens, so refreshes, resizing and animation never choose a new name.
 */
(() => {
  'use strict';
  const E = window.GiftExchange;
  const $ = id => document.getElementById(id);
  const STORE = 'eventlive_monito_v1';
  const FORMAT = 'event-live-monito';
  const DEFAULT_AUDIO = { volume: 70, sfx: true, music: true, musicVolume: 25 };
  const DEFAULT_CONFIG = { eventName: 'Monito / Monita', purpose: '', mode: 'separate', duration: 4 };
  let state = null, audioPrefs = { ...DEFAULT_AUDIO }, busy = null;
  let drawTimer = 0, drawToken = 0, toastTimer = 0, pairPage = 0;
  let loadIntent = 'session', loadToken = 0, confirmResolver = null, savingSetup = false;
  let storageWarning = '';
  let summarizedState = null, cachedSummary = null;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');

  function audioSettings(value = audioPrefs) {
    return { volume: value.volume, sfx: value.sfx, music: value.music, musicVolume: value.musicVolume };
  }
  function audioCall(method, ...args) {
    try { return window.ChristmasAudio?.[method]?.(...args); }
    catch { return null; } // Playback failure must not undo or reroll a pairing.
  }
  function normalizeAudio(value) {
    return {
      volume: Math.max(0, Math.min(100, Number.isFinite(Number(value?.volume)) ? Number(value.volume) : 70)),
      sfx: value?.sfx !== false, music: value?.music !== false,
      musicVolume: Math.max(0, Math.min(100, Number.isFinite(Number(value?.musicVolume)) ? Number(value.musicVolume) : 25))
    };
  }
  function persist() {
    try {
      localStorage.setItem(STORE, JSON.stringify({ version: 1, state, audio: audioPrefs }));
      storageWarning = '';
    } catch {
      storageWarning = 'Browser autosave is unavailable. Use Files → Save session.';
    }
  }
  function restore() {
    try {
      const raw = localStorage.getItem(STORE);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved.version !== 1) throw Error('Unsupported saved version');
      state = saved.state == null ? null : E.validate(saved.state);
      audioPrefs = normalizeAudio(saved.audio);
    } catch {
      storageWarning = 'Your previous session could not be restored. Load a saved file or start a new gift exchange.';
    }
  }
  function toast(message) {
    const el = $('toast');
    if (el) { el.textContent = message; el.hidden = !message; }
    if ($('filesDialog').open && $('fileStatus')) $('fileStatus').textContent = message;
    clearTimeout(toastTimer);
    if (message) toastTimer = setTimeout(() => { if (el) el.hidden = true; }, 5000);
  }
  function openDialog(id) {
    const el = $(id);
    if (!el.open) el.showModal();
  }
  function closeDialog(id) {
    const el = $(id);
    if (el.open) el.close();
  }
  function confirmAction(title, message, acceptLabel = 'Continue') {
    if (confirmResolver) return Promise.resolve(false);
    $('confirmTitle').textContent = title;
    $('confirmMessage').textContent = message;
    $('confirmAccept').textContent = acceptLabel;
    openDialog('confirmDialog');
    $('confirmCancel').focus({ preventScroll: true });
    return new Promise(resolve => { confirmResolver = resolve; });
  }
  function answerConfirm(accepted) {
    const resolve = confirmResolver;
    confirmResolver = null;
    closeDialog('confirmDialog');
    resolve?.(accepted);
  }
  function hasProgress() { return !!state && (state.pairs.length > 0 || state.pendingGiverId != null); }
  function participant(s, id) { return id == null ? null : s.participants[id - 1]; }
  function latestPair(s) { return s?.pairs.at(-1) || null; }
  function summaryFor(s) {
    if (s !== summarizedState) { summarizedState = s; cachedSummary = s ? E.summary(s) : null; }
    return cachedSummary;
  }
  function namesFromText(value) { return String(value).replace(/^\uFEFF/, '').split(/\r\n?|\n/).map(v => v.trim()).filter(Boolean); }

  function phaseCopy(s) {
    if (!s) return ['Set up your gift exchange', 'Add your names, then draw the giver and recipient.'];
    if (busy) return [busy.role === 'giver' ? 'Opening the giver’s gift…' : 'Who will receive this gift?', 'Wait for the name to appear. One click, one draw.'];
    if (s.phase === 'giver') return ['1 · Draw the GIVER', 'Open the gift on the left first. Then draw its recipient.'];
    if (s.phase === 'receiver') return ['2 · Draw the RECIPIENT', s.config.mode === 'continuous' && s.pairs.length ? 'The previous recipient is now the giver. Draw who receives their gift.' : 'The giver is locked in. Open the gift on the right to reveal the recipient.'];
    if (s.phase === 'complete') return ['Your gift exchange is complete!', 'Everyone gives once and receives once. Your full gift list is ready to save.'];
    if (s.pairs.length === s.participants.length) return ['Every gift has a recipient', 'Each person gives one gift and receives one gift.'];
    return ['Gift pair revealed', s.config.mode === 'continuous' ? 'Next pair: the recipient on the right becomes the giver on the left.' : 'Next pair: draw a new giver, then draw their recipient.'];
  }
  function pairsPerPage() {
    const configured = parseInt(getComputedStyle(document.body).getPropertyValue('--history-page-size'), 10);
    return Number.isFinite(configured) && configured > 0 ? configured : window.innerWidth < 900 || window.innerHeight < 560 ? 2 : 6;
  }
  function renderPairs(s) {
    const pairs = s?.pairs || [], size = pairsPerPage();
    const pages = Math.max(1, Math.ceil(pairs.length / size));
    pairPage = Math.max(0, Math.min(pairPage, pages - 1));
    const frag = document.createDocumentFragment();
    pairs.slice(pairPage * size, (pairPage + 1) * size).forEach((pair, index) => {
      const row = document.createElement('li'); row.className = 'gift-pair-row';
      const no = document.createElement('span'); no.className = 'pair-no'; no.textContent = String(pairPage * size + index + 1).padStart(2, '0');
      const names = document.createElement('div'); names.className = 'pair-names';
      const giver = document.createElement('span'); giver.className = 'pair-giver'; giver.textContent = participant(s, pair.giverId).name;
      const arrow = document.createElement('span'); arrow.className = 'pair-arrow'; arrow.textContent = '→'; arrow.setAttribute('aria-label', 'gives to');
      const receiver = document.createElement('span'); receiver.className = 'pair-receiver'; receiver.textContent = participant(s, pair.receiverId).name;
      giver.title = giver.textContent; receiver.title = receiver.textContent;
      row.title = `${giver.textContent} → ${receiver.textContent}`;
      names.append(giver, arrow, receiver); row.append(no, names); frag.append(row);
    });
    $('pairsList').replaceChildren(frag);
    $('pairsEmpty').hidden = pairs.length > 0;
    $('pairsPage').textContent = `${pairPage + 1} / ${pages}`;
    $('prevPairs').disabled = pairPage === 0;
    $('nextPairs').disabled = pairPage >= pages - 1;
  }
  function fitName(el) {
    el.style.fontSize = '';
    if (!el.clientHeight || !el.clientWidth) return;
    let font = parseFloat(getComputedStyle(el).fontSize) || 32;
    for (let i = 0; i < 30 && font > 13 && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1); i++) {
      font = Math.max(13, font * .93); el.style.fontSize = font + 'px';
    }
  }
  function render() {
    const s = busy?.before || state;
    const summary = summaryFor(s);
    const pair = latestPair(s);
    const reviewed = s && ['review', 'complete'].includes(s.phase);
    const giver = s ? participant(s, reviewed ? pair?.giverId : s.pendingGiverId) : null;
    const receiver = reviewed ? participant(s, pair.receiverId) : null;
    document.body.dataset.phase = s?.phase || 'empty';
    document.body.dataset.busy = String(!!busy);
    $('giftTitle').textContent = s?.config.eventName || 'Monito / Monita';
    $('giftPurpose').textContent = s?.config.purpose || 'A little Christmas magic for everyone.';
    $('participantCount').textContent = String(s?.participants.length || 0);
    $('pairCount').textContent = `${s?.pairs.length || 0} / ${s?.participants.length || 0}`;
    $('modeBadge').textContent = s?.config.mode === 'continuous' ? 'Recipient → next giver' : 'Draw both roles';
    const [title, hint] = phaseCopy(s);
    $('phaseTitle').textContent = title; $('phaseHint').textContent = hint;
    $('giverName').textContent = busy?.role === 'giver' ? '…' : giver?.name || 'Who is giving?';
    $('receiverName').textContent = busy?.role === 'receiver' ? '…' : receiver?.name || 'Who will receive this gift?';
    $('giverName').title = giver?.name || ''; $('receiverName').title = receiver?.name || '';
    $('giverCard').classList.toggle('is-revealed', !!giver && busy?.role !== 'giver');
    $('receiverCard').classList.toggle('is-revealed', !!receiver && busy?.role !== 'receiver');
    $('giverCard').classList.toggle('is-drawing', busy?.role === 'giver');
    $('receiverCard').classList.toggle('is-drawing', busy?.role === 'receiver');
    $('giverState').textContent = busy?.role === 'giver' ? 'DRAWING' : giver ? 'GIVER' : 'DRAW FIRST';
    $('receiverState').textContent = busy?.role === 'receiver' ? 'DRAWING' : receiver ? 'RECIPIENT' : giver ? 'DRAW NEXT' : 'WAITING';
    $('drawGiver').disabled = !!busy || (!!s && !summary.canDrawGiver);
    $('drawGiver').textContent = busy?.role === 'giver' ? 'Drawing…' : !s ? '＋ Add names to begin' : giver ? '✓ Giver selected' : 'Draw GIVER';
    $('drawReceiver').disabled = !!busy || !summary?.canDrawReceiver;
    $('drawReceiver').textContent = busy?.role === 'receiver' ? 'Drawing…' : receiver ? '✓ Recipient selected' : 'Draw RECIPIENT';
    $('nextPair').hidden = !s || !reviewed;
    $('nextPair').disabled = !!busy || s?.phase === 'complete';
    $('nextPair').textContent = s?.phase === 'complete' ? '✓ Gift exchange complete' : summary?.isFinalReview ? 'Finish gift exchange ✓' : 'Next pair →';
    $('undoPair').disabled = !!busy || !summary?.canUndo;
    for (const id of ['setupGift', 'filesGift', 'newGift']) $(id).disabled = !!busy;
    for (const id of ['saveSession', 'savePresetFile', 'saveNames', 'exportPairs']) if ($(id)) $(id).disabled = !state || (id === 'exportPairs' && !state.pairs.length);
    $('status').textContent = storageWarning || (busy ? 'Manual draw · wait for the gift to open.' : s ? 'A little Christmas magic with every gift.' : 'Paste names in Setup. No spreadsheet needed.');
    renderPairs(s);
    document.dispatchEvent(new CustomEvent('gift-exchange:state', { detail: { completed: s?.phase === 'complete', state: s?.phase === 'complete' ? s : null } }));
    requestAnimationFrame(() => { fitName($('giverName')); fitName($('receiverName')); });
  }

  function cancelAnimation() {
    drawToken++; loadToken++; clearTimeout(drawTimer); drawTimer = 0; busy = null;
    audioCall('stopEffectsOnly');
  }
  function draw(role) {
    if (busy) return;
    if (!state) { openSetup(); return; }
    const before = state;
    let next;
    try { next = role === 'giver' ? E.drawGiver(state) : E.drawReceiver(state); }
    catch (error) { toast(error.message); return; }
    audioCall('stopPreview'); audioCall('configure', audioSettings());
    const seconds = reducedMotion?.matches ? .65 : next.config.duration;
    const token = ++drawToken;
    busy = { role, before, token };
    state = next; persist(); render();
    document.body.style.setProperty('--draw-duration', seconds + 's');
    audioCall('startDraw', 'gift', seconds);
    drawTimer = setTimeout(() => {
      if (drawToken !== token) return;
      drawTimer = 0; busy = null;
      if (role === 'receiver') pairPage = Math.floor((state.pairs.length - 1) / pairsPerPage());
      render();
      audioCall('reveal', { complete: role === 'receiver' && state.pairs.length === state.participants.length });
      const focus = role === 'giver' ? $('drawReceiver') : $('nextPair');
      focus.focus({ preventScroll: true });
    }, seconds * 1000);
  }
  function advance() {
    if (busy || !state) return;
    try {
      const carried = state.config.mode === 'continuous' && state.pairs.length < state.participants.length;
      state = E.advance(state); persist(); render();
      if (state.phase === 'complete') { document.dispatchEvent(new CustomEvent('gift-exchange:finished', { detail: { state } })); }
      if (carried) {
        const card = $('giverCard'); card.classList.remove('is-carrying');
        void card.offsetWidth; card.classList.add('is-carrying');
        setTimeout(() => card.classList.remove('is-carrying'), 900);
      }
      (state.phase === 'receiver' ? $('drawReceiver') : state.phase === 'giver' ? $('drawGiver') : $('filesGift')).focus({ preventScroll: true });
    } catch (error) { toast(error.message); }
  }
  function undo() {
    if (busy || !state || !E.canUndo(state)) return;
    try { state = E.undo(state); audioCall('stopEffectsOnly'); persist(); render(); toast('The last selection was undone. You can draw again.'); }
    catch (error) { toast(error.message); }
  }

  function updateNamesCount() {
    const n = namesFromText($('giftNames').value).length;
    $('namesCount').textContent = `${n.toLocaleString()} ${n === 1 ? 'name' : 'names'} · minimum 2`;
  }
  function openSetup() {
    if (busy) return;
    loadToken++;
    audioCall('stopPreview');
    const c = state?.config || DEFAULT_CONFIG;
    $('giftEvent').value = c.eventName; $('giftPurposeInput').value = c.purpose;
    $('giftMode').value = c.mode; $('giftDuration').value = String(c.duration);
    $('giftNames').value = state?.participants.map(p => p.name).join('\n') || '';
    $('giftVolume').value = String(audioPrefs.volume); $('giftSound').checked = audioPrefs.sfx;
    $('giftMusic').checked = audioPrefs.music; $('giftMusicVolume').value = String(audioPrefs.musicVolume);
    $('giftMusicVolumeOut').textContent = audioPrefs.musicVolume + '%';
    $('audioStatus').textContent = 'Choose a preview to hear your sound settings.';
    if ($('giftVolumeOut')) $('giftVolumeOut').textContent = audioPrefs.volume + '%';
    $('setupError').textContent = ''; updateNamesCount(); openDialog('setupDialog');
  }
  function readDraft() {
    return E.create({ eventName: $('giftEvent').value, purpose: $('giftPurposeInput').value, mode: $('giftMode').value, duration: Number($('giftDuration').value) }, namesFromText($('giftNames').value));
  }
  function draftAudio() { return normalizeAudio({ volume: $('giftVolume').value, sfx: $('giftSound').checked, music: $('giftMusic').checked, musicVolume: $('giftMusicVolume').value }); }
  async function applySetup(event) {
    event?.preventDefault();
    if (busy || savingSetup) return;
    loadToken++;
    savingSetup = true;
    try {
      const created = readDraft();
      const sameRoster = !!state && state.config.mode === created.config.mode && JSON.stringify(state.participants) === JSON.stringify(created.participants);
      if (!sameRoster && hasProgress()) {
        const accepted = await confirmAction('Start again with this list?', 'The participant list or pairing mode has changed. Applying it starts a new exchange and clears the current pairs. Save your session in Files first if you want to keep it.', 'Apply & restart');
        if (!accepted) return;
      }
      state = sameRoster ? E.validate({ ...state, config: created.config }) : created;
      audioPrefs = draftAudio(); pairPage = 0;
      audioCall('stopEffectsOnly'); audioCall('configure', audioSettings());
      persist(); closeDialog('setupDialog'); render();
      toast(sameRoster ? 'Settings updated. Your existing pairs are preserved.' : 'Ready to begin. Draw the giver first.');
    } catch (error) { $('setupError').textContent = error.message; }
    finally { savingSetup = false; }
  }
  async function newGift() {
    if (busy) return;
    loadToken++;
    if (state && !(await confirmAction('Start a new gift exchange?', 'This clears the current participants, pending selection and gift pairs. Your downloaded files are kept.', 'Start empty'))) return;
    cancelAnimation(); state = null; audioPrefs = { ...DEFAULT_AUDIO }; pairPage = 0;
    persist(); render(); openSetup();
  }

  function filename(suffix, extension) {
    const title = (state?.config.eventName || 'monito-monita').normalize('NFKD').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64) || 'monito-monita';
    return `${title}-${suffix}.${extension}`;
  }
  function download(content, name, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a'); a.href = url; a.download = name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast('Downloaded ' + name);
  }
  function saveSession() {
    if (!state) return;
    download(JSON.stringify({ format: FORMAT, version: 1, type: 'session', savedAt: new Date().toISOString(), state: E.validate(state), audio: audioPrefs }, null, 2), filename('session', 'json'), 'application/json');
  }
  function savePreset() {
    if (!state) return;
    download(JSON.stringify({ format: FORMAT, version: 1, type: 'setup', config: state.config, names: state.participants.map(p => p.name), audio: audioPrefs }, null, 2), filename('setup', 'json'), 'application/json');
  }
  function saveNames() {
    const names = $('setupDialog').open ? namesFromText($('giftNames').value) : state?.participants.map(p => p.name) || [];
    if (!names.length) { toast('Add participant names first.'); return; }
    download(names.join('\n') + '\n', filename('names', 'txt'), 'text/plain;charset=utf-8');
  }
  function csvCell(value) {
    let text = String(value);
    if (/^[\s]*[=+@\-\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }
  function exportPairs() {
    if (!state?.pairs.length) return;
    const rows = [['Pair', 'Giver', 'Recipient'], ...state.pairs.map((pair, i) => [i + 1, participant(state, pair.giverId).name, participant(state, pair.receiverId).name])];
    download('\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n'), filename('gift-pairs', 'csv'), 'text/csv;charset=utf-8');
  }
  function chooseFile(intent) {
    if (busy) return;
    loadToken++;
    loadIntent = intent;
    $('fileInput').accept = intent === 'names' ? '.txt,text/plain' : '.json,application/json';
    $('fileInput').value = ''; $('fileInput').click();
  }
  function decodeFile(text) {
    let data;
    try { data = JSON.parse(text.replace(/^\uFEFF/, '')); }
    catch { throw Error('This is not valid JSON. Choose a saved Monito / Monita setup or session.'); }
    if (data?.format !== FORMAT || data?.version !== 1) throw Error('Choose a Monito / Monita setup or session saved from this page.');
    let imported;
    if (data.type === 'session') imported = E.validate(data.state);
    else if (data.type === 'setup' && Array.isArray(data.names)) imported = E.create(data.config, data.names);
    else throw Error('This Monito / Monita file format is not supported.');
    return { state: imported, audio: normalizeAudio(data.audio) };
  }
  async function fileChanged() {
    const file = $('fileInput').files?.[0];
    if (!file || busy) return;
    const intent = loadIntent;
    const token = ++loadToken, startingState = state;
    const stillCurrent = () => token === loadToken && state === startingState && !busy;
    try {
      if (file.size > 4 * 1024 * 1024) throw Error('This file is too large. The maximum size is 4 MB.');
      const text = await file.text();
      if (!stillCurrent()) return;
      if (intent === 'names') {
        const names = namesFromText(text);
        if (names.length > 10000) throw Error('Maximum 10,000 participants.');
        if (!names.length) throw Error('No names were found. Use a text file with one name per line.');
        if (! $('setupDialog').open) { closeDialog('filesDialog'); openSetup(); }
        $('giftNames').value = names.join('\n'); updateNamesCount();
        $('setupError').textContent = ''; toast('Names loaded. Review the list, then choose Save setup.');
      } else {
        const imported = decodeFile(text);
        if (state && !(await confirmAction('Load this gift exchange?', `Load “${imported.state.config.eventName}” with ${imported.state.participants.length} participants and ${imported.state.pairs.length} saved pairs? This replaces the current exchange.`, 'Load file'))) return;
        if (!stillCurrent()) return;
        cancelAnimation(); state = imported.state; audioPrefs = imported.audio;
        pairPage = Math.max(0, Math.ceil(state.pairs.length / pairsPerPage()) - 1);
        audioCall('configure', audioSettings()); persist(); closeDialog('filesDialog'); render();
        toast('Gift exchange loaded, including the pending selection and saved pairs.');
      }
    } catch (error) {
      if (stillCurrent()) { toast(error.message); if ($('setupDialog').open) $('setupError').textContent = error.message; }
    } finally { if (token === loadToken) $('fileInput').value = ''; }
  }

  function setTheme(light) {
    document.body.classList.toggle('light', light);
    window.GiftChristmas?.refresh?.();
    $('themeGift').setAttribute('aria-label', light ? 'Use dark theme' : 'Use light theme');
    $('themeGift').setAttribute('aria-pressed', String(light));
    try { localStorage.setItem('event_theme', light ? 'light' : 'dark'); } catch {}
  }
  function fullscreenState() {
    const full = !!document.fullscreenElement;
    document.body.classList.toggle('presentation', full);
    $('fullGift').setAttribute('aria-pressed', String(full));
    $('fullGift').setAttribute('aria-label', full ? 'Exit fullscreen' : 'Enter fullscreen');
    $('fullGift').title = full ? 'Exit fullscreen' : 'Enter fullscreen'; render();
  }
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      else toast('Fullscreen is not available in this browser.');
    } catch { toast('Fullscreen could not open. Try your browser’s fullscreen button.'); }
  }
  function previewSound(kind = 'spin') {
    const prefs = draftAudio();
    if ($('giftVolumeOut')) $('giftVolumeOut').textContent = prefs.volume + '%';
    $('giftMusicVolumeOut').textContent = prefs.musicVolume + '%';
    audioCall('configure', audioSettings(prefs)); audioCall('preview', kind, { seconds: 3 });
  }

  $('drawGiver').onclick = () => draw('giver'); $('drawReceiver').onclick = () => draw('receiver');
  $('nextPair').onclick = advance; $('undoPair').onclick = undo;
  $('setupGift').onclick = openSetup; $('newGift').onclick = newGift;
  $('filesGift').onclick = () => { if (!busy) { audioCall('stopPreview'); if ($('fileStatus')) $('fileStatus').textContent = ''; openDialog('filesDialog'); } };
  $('closeFiles').onclick = () => closeDialog('filesDialog');
  $('filesDialog').addEventListener('close', () => { loadToken++; });
  $('setupForm').addEventListener('submit', applySetup);
  $('cancelSetup').onclick = () => closeDialog('setupDialog');
  $('setupDialog').addEventListener('close', () => { loadToken++; audioCall('stopPreview'); audioCall('configure', audioSettings()); });
  $('giftNames').addEventListener('input', updateNamesCount);
  $('giftVolume').addEventListener('input', () => previewSound('volume'));
  $('giftSound').addEventListener('change', () => previewSound('spin'));
  $('giftMusic').addEventListener('change', () => previewSound('music'));
  $('giftMusicVolume').addEventListener('input', () => previewSound('musicVolume'));
  $('previewGiftMusic').onclick = () => previewSound('music');
  $('previewGiftReveal').onclick = () => previewSound('winner');
  $('stopGiftAudio').onclick = () => { audioCall('stopAll'); toast('All sound stopped. Draw or preview to play again.'); };
  if ($('previewGiftSound')) $('previewGiftSound').onclick = () => previewSound('spin');
  if ($('stopGiftSound')) $('stopGiftSound').onclick = () => audioCall('stopPreview');
  $('themeGift').onclick = () => setTheme(!document.body.classList.contains('light'));
  $('fullGift').onclick = fullscreen; document.addEventListener('fullscreenchange', fullscreenState);
  $('prevPairs').onclick = () => { pairPage--; renderPairs(busy?.before || state); };
  $('nextPairs').onclick = () => { pairPage++; renderPairs(busy?.before || state); };
  $('confirmAccept').onclick = () => answerConfirm(true); $('confirmCancel').onclick = () => answerConfirm(false);
  if ($('confirmClose')) $('confirmClose').onclick = () => answerConfirm(false);
  $('confirmDialog').addEventListener('cancel', event => { event.preventDefault(); answerConfirm(false); });
  $('confirmDialog').addEventListener('close', () => { if (confirmResolver) answerConfirm(false); });
  $('saveSession').onclick = saveSession; $('savePresetFile').onclick = savePreset;
  $('saveNames').onclick = saveNames; $('loadNames').onclick = () => chooseFile('names');
  if ($('setupNamesLoad')) $('setupNamesLoad').onclick = () => chooseFile('names');
  if ($('setupNamesSave')) $('setupNamesSave').onclick = saveNames;
  $('exportPairs').onclick = exportPairs; $('loadSession').onclick = () => chooseFile('session');
  $('fileInput').addEventListener('change', fileChanged);
  window.addEventListener('resize', render);
  window.addEventListener('pagehide', cancelAnimation);
  // Back/forward cache restores the committed selection, never a stuck gift
  // shake. Playback still waits for the host's next explicit click.
  window.addEventListener('pageshow', render);
  // V41: One-clicker-step flow, including finishing and replaying the finale.
  // DOWN follows whichever *existing* action the host can currently click:
  // giver -> recipient -> next pair -> finish exchange -> finish finale -> replay.
  // UP keeps the V40 undo behavior before exchange completion.
  const lastClickerPress = {down:-Infinity,up:-Infinity};
  let lastSceneTransition = -Infinity;
  document.addEventListener('keydown', event => {
    const down = ['ArrowDown','PageDown'].includes(event.code) || ['ArrowDown','PageDown'].includes(event.key);
    const up = ['ArrowUp','PageUp'].includes(event.code) || ['ArrowUp','PageUp'].includes(event.key);
    if ((!down&&!up) || event.repeat || event.defaultPrevented || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || busy) return;
    const target=event.target, active=document.activeElement;
    if (target?.isContentEditable || active?.isContentEditable ||
        target?.closest?.('input,select,textarea,[contenteditable="true"],[role="textbox"]') ||
        active?.closest?.('input,select,textarea,[contenteditable="true"],[role="textbox"]')) return;
    // The Christmas finale is the one dialog the clicker is allowed to control.
    // Settings, file dialogs and confirmation prompts remain protected.
    if (document.querySelector('dialog[open]:not(#giftFinale)') ||
        (document.getElementById('snowPanel')?.hidden===false)) return;
    let button;
    if ($('giftFinale')?.open) {
      // DOWN selects the actual Finish button, even during the highlights.
      // The pairing data is already committed and is never re-drawn.
      if (down) button=$('finaleDone');
    } else {
      if (!state) return;
      if (state.phase==='complete') {
        // On the completed gift-exchange page DOWN replays the Christmas finale.
        if (down) button=$('replayGiftFinale');
      } else if (up) button=$('undoPair');
      else if (state.phase==='giver') button=$('drawGiver');
      else if (state.phase==='receiver') button=$('drawReceiver');
      else if (state.phase==='review') button=$('nextPair');
    }
    if (!button || button.disabled || button.hidden) return;
    event.preventDefault(); // Prevent PageDown scrolling the projected display.
    const direction=up?'up':'down', now=performance.now();
    // Give high-impact scene transitions extra protection from clicker bounce.
    const isSceneTransition=['nextPair','finaleDone','replayGiftFinale'].includes(button.id) &&
      (button.id!=='nextPair' || !!summaryFor(state)?.isFinalReview);
    if (now-lastClickerPress[direction]<650 ||
        (isSceneTransition && now-lastSceneTransition<1100)) return;
    lastClickerPress[direction]=now;
    if (isSceneTransition) lastSceneTransition=now;
    button.click(); // Reuse UI handlers and existing state/animation safeguards.
  });

  document.addEventListener('keydown', event => {
    if (event.code !== 'Space' || event.repeat || busy || document.querySelector('dialog[open]')) return;
    if (event.target?.closest?.('button,a,input,select,textarea,[contenteditable=true]')) return;
    event.preventDefault();
    if (!state || state.phase === 'giver') draw('giver');
    else if (state.phase === 'receiver') draw('receiver');
    else if (state.phase === 'review') advance();
  });

  audioCall('onStatus', message => { $('audioStatus').textContent = String(message || 'Ready'); });
  restore();
  try { setTheme(localStorage.getItem('event_theme') === 'light'); } catch { setTheme(false); }
  audioCall('configure', audioSettings());
  pairPage = Math.max(0, Math.ceil((state?.pairs.length || 0) / pairsPerPage()) - 1);
  render();
})();
