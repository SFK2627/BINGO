/* Event Live gift-exchange engine. Pure JSON state; no DOM, audio or storage. */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.GiftExchange = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const VERSION = 1;
  const MAX_PARTICIPANTS = 10000;
  const MAX_TEXT_LENGTH = 160;
  const MODES = new Set(['separate', 'continuous']);
  const PHASES = new Set(['giver', 'receiver', 'review', 'complete']);

  class GiftExchangeError extends Error {
    constructor(message, code = 'INVALID_STATE') {
      super(message);
      this.name = 'GiftExchangeError';
      this.code = code;
    }
  }

  function fail(message, code) { throw new GiftExchangeError(message, code); }
  function object(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }

  function text(value, label, { empty = true, code = 'INVALID_CONFIG' } = {}) {
    if (typeof value !== 'string') fail(`${label} must be text.`, code);
    const normalized = value.normalize('NFC').trim();
    if (!empty && !normalized) fail(`${label} cannot be blank.`, code);
    let length = 0;
    for (const character of normalized) {
      if (++length > MAX_TEXT_LENGTH) fail(`${label} must be ${MAX_TEXT_LENGTH} characters or fewer.`, code);
    }
    return normalized;
  }

  function normalizeConfig(value, strict = false) {
    if (!object(value)) fail('Exchange settings must be an object.', 'INVALID_CONFIG');
    const eventName = value.eventName === undefined && !strict ? 'Monito / Monita' : value.eventName;
    const purpose = value.purpose === undefined && !strict ? '' : value.purpose;
    const mode = value.mode === undefined && !strict ? 'separate' : value.mode;
    let duration = value.duration === undefined && !strict ? 4 : value.duration;
    if (!strict && typeof duration === 'string' && /^\d+$/.test(duration.trim())) duration = Number(duration.trim());
    if (!MODES.has(mode)) fail('Choose Separate or Continuous gift exchange mode.', 'INVALID_CONFIG');
    if (!Number.isInteger(duration) || duration < 1 || duration > 10) {
      fail('Draw duration must be a whole number from 1 to 10 seconds.', 'INVALID_CONFIG');
    }
    // Only exchange fields are persisted. Audio and controller settings belong
    // outside this state, including when importing a file with extra fields.
    return {
      eventName: text(eventName, 'Event name'),
      purpose: text(purpose, 'Purpose'),
      mode,
      duration
    };
  }

  function nameKey(name) { return name.toLowerCase().normalize('NFC'); }

  function checkDuplicate(name, seen, row) {
    const key = nameKey(name);
    if (seen.has(key)) {
      fail(`Duplicate name "${name}" at row ${row}. Each person needs a unique name; add a surname or nickname.`, 'INVALID_NAMES');
    }
    seen.add(key);
  }

  function normalizeNames(value) {
    const rows = typeof value === 'string' ? value.split(/\r\n|\n|\r/) : value;
    if (!Array.isArray(rows)) fail('Enter one name per line or provide an array of names.', 'INVALID_NAMES');
    const names = [], seen = new Set();
    rows.forEach((value, index) => {
      const name = text(value, `Name at row ${index + 1}`, { code: 'INVALID_NAMES' });
      if (!name) return;
      checkDuplicate(name, seen, index + 1);
      names.push(name);
      if (names.length > MAX_PARTICIPANTS) fail('Use at most 10,000 participants.', 'INVALID_NAMES');
    });
    if (names.length < 2) fail('Add at least 2 different names to start a gift exchange.', 'INVALID_NAMES');
    return names;
  }

  function create(config = {}, names) {
    const normalizedConfig = normalizeConfig(config);
    const participants = normalizeNames(names).map((name, index) => ({ id: index + 1, name }));
    return {
      version: VERSION,
      config: normalizedConfig,
      participants,
      pairs: [],
      pendingGiverId: null,
      firstGiverId: null,
      phase: 'giver'
    };
  }

  function participantId(value, total, label, nullable = false) {
    if (nullable && value === null) return null;
    if (!Number.isInteger(value) || value < 1 || value > total) {
      fail(`${label} must be a participant ID from 1 to ${total}.`);
    }
    return value;
  }

  function roleSets(state) {
    return {
      givers: new Set(state.pairs.map(pair => pair.giverId)),
      receivers: new Set(state.pairs.map(pair => pair.receiverId))
    };
  }

  function remainingRoles(state, sets = roleSets(state)) {
    return {
      givers: state.participants.filter(person => !sets.givers.has(person.id)),
      receivers: state.participants.filter(person => !sets.receivers.has(person.id))
    };
  }

  function validate(value) {
    if (!object(value)) fail('The saved gift exchange must be an object.');
    if (value.version !== VERSION) fail('This gift exchange file has an unsupported version.');
    const config = normalizeConfig(value.config, true);
    if (!Array.isArray(value.participants) || value.participants.length < 2 || value.participants.length > MAX_PARTICIPANTS) {
      fail('A saved exchange must contain 2 to 10,000 participants.');
    }
    const seenNames = new Set();
    const participants = Array.from(value.participants, (person, index) => {
      if (!object(person) || person.id !== index + 1) {
        fail('Participant IDs must be the integers 1, 2, 3… in their saved list order.');
      }
      const name = text(person.name, `Name at row ${index + 1}`, { empty: false, code: 'INVALID_NAMES' });
      checkDuplicate(name, seenNames, index + 1);
      return { id: index + 1, name };
    });
    const total = participants.length;
    if (!Array.isArray(value.pairs) || value.pairs.length > total) fail('The saved pair list is invalid.');
    const usedGivers = new Set(), usedReceivers = new Set();
    const pairs = Array.from(value.pairs, (pair, index) => {
      if (!object(pair)) fail(`Pair ${index + 1} must contain giver and receiver IDs.`);
      const giverId = participantId(pair.giverId, total, `Pair ${index + 1} giver`);
      const receiverId = participantId(pair.receiverId, total, `Pair ${index + 1} receiver`);
      if (giverId === receiverId) fail(`Pair ${index + 1} assigns someone to themselves.`);
      if (usedGivers.has(giverId)) fail(`Pair ${index + 1} repeats a giver.`);
      if (usedReceivers.has(receiverId)) fail(`Pair ${index + 1} repeats a receiver.`);
      usedGivers.add(giverId); usedReceivers.add(receiverId);
      return { giverId, receiverId };
    });
    const pendingGiverId = participantId(value.pendingGiverId, total, 'Pending giver', true);
    const firstGiverId = participantId(value.firstGiverId, total, 'First giver', true);
    const phase = value.phase;
    if (!PHASES.has(phase)) fail('The saved exchange has an invalid draw phase.');
    const state = { version: VERSION, config, participants, pairs, pendingGiverId, firstGiverId, phase };
    const last = pairs.at(-1);

    if (phase === 'giver') {
      if (pendingGiverId !== null || pairs.length >= total) fail('The giver phase cannot have a pending giver or a finished pair list.');
    } else if (phase === 'receiver') {
      if (pendingGiverId === null || usedGivers.has(pendingGiverId) || pairs.length >= total) {
        fail('The receiver phase needs one unassigned pending giver.');
      }
    } else if (phase === 'review') {
      if (!last || pendingGiverId !== last.giverId) fail('The review phase must retain the latest pair’s giver.');
    } else if (phase === 'complete') {
      if (pairs.length !== total || pendingGiverId !== null) fail('A completed exchange must contain every pair and no pending giver.');
    }

    if (config.mode === 'separate') {
      if (firstGiverId !== null) fail('Separate mode does not reserve a first giver.');
      const remaining = remainingRoles(state, { givers: usedGivers, receivers: usedReceivers });
      // In a complete bipartite matching with only self-edges forbidden, two
      // or more unmatched people per side always permit completion. Only the
      // single identical giver/receiver case can be a dead end.
      if (remaining.givers.length === 1 && remaining.givers[0].id === remaining.receivers[0].id) {
        fail('This saved result leaves the final person assigned to themselves. Undo the last pair before saving.');
      }
    } else {
      if (phase === 'giver') {
        if (pairs.length || firstGiverId !== null) fail('Continuous mode draws a giver only at the start.');
      } else if (firstGiverId === null) {
        fail('Continuous mode must remember its first giver.');
      }
      for (let index = 0; index < pairs.length; index++) {
        const expectedGiver = index === 0 ? firstGiverId : pairs[index - 1].receiverId;
        if (pairs[index].giverId !== expectedGiver) fail(`Pair ${index + 1} breaks the continuous exchange chain.`);
        if (index < total - 1 && pairs[index].receiverId === firstGiverId) {
          fail('The first giver can receive only the final gift in Continuous mode.');
        }
      }
      if (pairs.length === total && last.receiverId !== firstGiverId) fail('The final pair must close the continuous exchange chain.');
      if (phase === 'receiver') {
        const expected = last ? last.receiverId : firstGiverId;
        if (pendingGiverId !== expected) fail('The next giver must be the previous receiver in Continuous mode.');
      }
    }
    return state;
  }

  function eligible(state, role) {
    if (role !== 'giver' && role !== 'receiver') fail('Choose the giver or receiver role.', 'INVALID_ROLE');
    if (state.phase !== role) return [];
    const remaining = remainingRoles(state);
    if (role === 'giver') return remaining.givers;
    const giverId = state.pendingGiverId;
    if (state.config.mode === 'continuous') {
      if (state.pairs.length === state.participants.length - 1) {
        return remaining.receivers.filter(person => person.id === state.firstGiverId && person.id !== giverId);
      }
      return remaining.receivers.filter(person => person.id !== giverId && person.id !== state.firstGiverId);
    }
    let people = remaining.receivers.filter(person => person.id !== giverId);
    if (remaining.givers.length === 2) {
      const otherGiverId = remaining.givers.find(person => person.id !== giverId).id;
      // Do not spend the only receiver who would keep the last giver from
      // drawing themselves. All retained choices have a full completion.
      people = people.filter(person => {
        const finalReceiver = remaining.receivers.find(candidate => candidate.id !== person.id);
        return finalReceiver.id !== otherGiverId;
      });
    }
    return people;
  }

  function candidates(state, role) { return eligible(validate(state), role); }

  function randomIndex(length, rng) {
    if (rng !== undefined && typeof rng !== 'function') fail('The random source must be a function.', 'INVALID_RANDOM');
    if (length < 1) fail('There are no eligible people for this draw.', 'NO_CANDIDATES');
    if (rng !== undefined) {
      const value = rng();
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 1) {
        fail('The random source must return a number from 0 up to, but not including, 1.', 'INVALID_RANDOM');
      }
      return Math.floor(value * length);
    }
    if (length === 1) return 0;
    let crypto = root && root.crypto;
    if (!crypto && typeof require === 'function') {
      try { crypto = require('node:crypto').webcrypto; } catch {}
    }
    if (!crypto || typeof crypto.getRandomValues !== 'function') {
      fail('Secure random draws need a browser with crypto.getRandomValues support.', 'INVALID_RANDOM');
    }
    // Rejection sampling avoids modulo bias for every candidate count.
    const limit = 4294967296 - (4294967296 % length);
    const words = new Uint32Array(1);
    do { crypto.getRandomValues(words); } while (words[0] >= limit);
    return words[0] % length;
  }

  function requirePhase(state, phase, action) {
    if (state.phase !== phase) fail(`${action} is unavailable during the ${state.phase} phase.`, 'WRONG_PHASE');
  }

  function drawGiver(input, rng) {
    const state = validate(input);
    requirePhase(state, 'giver', 'Drawing a giver');
    const people = eligible(state, 'giver');
    const person = people[randomIndex(people.length, rng)];
    return {
      ...state,
      pendingGiverId: person.id,
      firstGiverId: state.config.mode === 'continuous' ? person.id : null,
      phase: 'receiver'
    };
  }

  function drawReceiver(input, rng) {
    const state = validate(input);
    requirePhase(state, 'receiver', 'Drawing a receiver');
    const people = eligible(state, 'receiver');
    const person = people[randomIndex(people.length, rng)];
    return {
      ...state,
      pairs: [...state.pairs, { giverId: state.pendingGiverId, receiverId: person.id }],
      phase: 'review'
    };
  }

  function advance(input) {
    const state = validate(input);
    requirePhase(state, 'review', 'Continuing the exchange');
    if (state.pairs.length === state.participants.length) return { ...state, pendingGiverId: null, phase: 'complete' };
    if (state.config.mode === 'continuous') {
      return { ...state, pendingGiverId: state.pairs.at(-1).receiverId, phase: 'receiver' };
    }
    return { ...state, pendingGiverId: null, phase: 'giver' };
  }

  function undo(input) {
    const state = validate(input);
    if (state.pairs.length) {
      const last = state.pairs.at(-1);
      return { ...state, pairs: state.pairs.slice(0, -1), pendingGiverId: last.giverId, phase: 'receiver' };
    }
    if (state.pendingGiverId !== null) return { ...state, pendingGiverId: null, firstGiverId: null, phase: 'giver' };
    fail('There is no draw to undo yet.', 'NOTHING_TO_UNDO');
  }

  function canUndo(input) {
    const state = validate(input);
    return state.pairs.length > 0 || state.pendingGiverId !== null;
  }

  function summary(input) {
    const state = validate(input);
    const person = id => id === null ? null : { ...state.participants[id - 1] };
    const last = state.pairs.at(-1);
    return {
      total: state.participants.length,
      paired: state.pairs.length,
      remaining: state.participants.length - state.pairs.length,
      phase: state.phase,
      mode: state.config.mode,
      pendingGiver: person(state.pendingGiverId),
      firstGiver: person(state.firstGiverId),
      lastPair: last ? { giver: person(last.giverId), receiver: person(last.receiverId) } : null,
      canDrawGiver: state.phase === 'giver',
      canDrawReceiver: state.phase === 'receiver',
      canAdvance: state.phase === 'review',
      canUndo: state.pairs.length > 0 || state.pendingGiverId !== null,
      isFinalReview: state.phase === 'review' && state.pairs.length === state.participants.length,
      complete: state.phase === 'complete'
    };
  }

  function exportState(input) { return JSON.stringify(validate(input), null, 2) + '\n'; }

  function importState(input) {
    let state = input;
    if (typeof input === 'string') {
      try { state = JSON.parse(input); }
      catch { fail('This file is not valid gift-exchange JSON. Choose an exported exchange file.'); }
    }
    return validate(state);
  }

  return Object.freeze({
    VERSION, MAX_PARTICIPANTS, MAX_TEXT_LENGTH, GiftExchangeError,
    create, candidates, drawGiver, drawReceiver, advance, undo,
    canUndo, summary, validate, importState, exportState
  });
});
