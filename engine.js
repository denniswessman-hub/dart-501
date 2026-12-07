/** Pure, serializable double-out rules for 2–6 players on 501, 701 or 1001. */
const MAX_UNDO = 100;
const DOUBLE_CODES = [...Array.from({ length: 20 }, (_, i) => `D${i + 1}`), 'D25'];
const HIT_CODES = [
  ...Array.from({ length: 20 }, (_, i) => `S${i + 1}`),
  ...Array.from({ length: 20 }, (_, i) => `T${i + 1}`),
  ...DOUBLE_CODES,
  'S25',
];
const checkoutCache = new Map();
const finalByValue = new Map(DOUBLE_CODES.map(code => [hitValue(code), code]));
const possibleTotals = [new Set([0])];
for (let darts = 1; darts <= 3; darts++) {
  possibleTotals[darts] = new Set();
  for (const prior of possibleTotals[darts - 1]) {
    for (const code of ['MISS', ...HIT_CODES]) possibleTotals[darts].add(prior + hitValue(code));
  }
}

export function hitValue(code) {
  if (code === 'MISS') return 0;
  if (typeof code !== 'string' || !/^[SDT](?:[1-9]|1\d|20|25)$/.test(code) || code === 'T25') {
    throw new Error('Välj en giltig träff på darttavlan.');
  }
  return Number(code.slice(1)) * ({ S: 1, D: 2, T: 3 }[code[0]]);
}

export function hitLabel(code) {
  hitValue(code);
  if (code === 'MISS') return 'Miss';
  if (code === 'D25') return 'Bull';
  if (code === 'S25') return '25';
  return code[0] === 'S' ? code.slice(1) : code;
}

function routeCost(route) {
  const preferredDoubles = [20, 16, 18, 12, 10, 8, 6, 4, 2, 1, 14, 9, 15, 5, 3, 7, 11, 13, 17, 19, 25];
  const finalNumber = Number(route.at(-1).slice(1));
  let cost = route.length * 1000 + preferredDoubles.indexOf(finalNumber) * 2;
  if (finalNumber === 25) cost += 100;
  route.slice(0, -1).forEach((code, index) => {
    const number = Number(code.slice(1));
    cost += ({ S: 0, T: 25, D: 45 }[code[0]]) + (20 - Math.min(number, 20)) * 0.1;
    if (number === 25) cost += 50;
    // When two setup darts are interchangeable, put the higher score first.
    cost -= hitValue(code) * (route.length - index) * 0.001;
  });
  return cost;
}

/** Suggested finishes, always ending on a double. Bull means the inner bull (50). */
export function checkoutRoutes(score, dartsLeft = 3, limit = 3) {
  if (!Number.isInteger(score) || score < 2 || score > 170 ||
      !Number.isInteger(dartsLeft) || dartsLeft < 1 || dartsLeft > 3 || limit < 1) return [];
  const key = `${score}:${dartsLeft}`;
  if (!checkoutCache.has(key)) {
    const routes = [];
    if (finalByValue.has(score)) routes.push([finalByValue.get(score)]);
    if (dartsLeft >= 2) {
      for (const first of HIT_CODES) {
        const remaining = score - hitValue(first);
        if (finalByValue.has(remaining)) routes.push([first, finalByValue.get(remaining)]);
      }
    }
    if (dartsLeft >= 3) {
      for (const first of HIT_CODES) {
        const afterFirst = score - hitValue(first);
        if (afterFirst < 3 || afterFirst > 110) continue;
        for (const second of HIT_CODES) {
          const remaining = afterFirst - hitValue(second);
          if (finalByValue.has(remaining)) routes.push([first, second, finalByValue.get(remaining)]);
        }
      }
    }
    routes.sort((a, b) => routeCost(a) - routeCost(b) || a.join(',').localeCompare(b.join(',')));
    const seen = new Set();
    checkoutCache.set(key, routes.filter(route => {
      const signature = `${route.slice(0, -1).sort().join(',')}/${route.at(-1)}`;
      if (seen.has(signature)) return false;
      seen.add(signature);
      return true;
    }));
  }
  return checkoutCache.get(key).slice(0, Math.floor(limit)).map(route => [...route]);
}

export function minimumCheckoutDarts(score) {
  return checkoutRoutes(score, 3, 1)[0]?.length ?? null;
}

export function createMatch(names = ['Spelare 1', 'Spelare 2'], firstTo = 1, startScore = 501) {
  if (!Array.isArray(names) || names.length < 2 || names.length > 6) throw new Error('En match behöver 2–6 spelare.');
  if (![1, 2, 3, 5].includes(firstTo)) throw new Error('Välj först till 1, 2, 3 eller 5 leg.');
  if (![501, 701, 1001].includes(startScore)) throw new Error('Välj startpoängen 501, 701 eller 1001.');
  return {
    players: names.map((name, i) => ({
      name: String(name ?? '').trim().slice(0, 30) || `Spelare ${i + 1}`,
      score: startScore, legs: 0, points: 0, darts: 0, best: 0, visits: 0,
    })),
    active: 0, starter: 0, leg: 1, firstTo, startScore, status: 'playing', winner: null,
    turn: { start: startScore, hits: [] }, history: [], undo: [],
  };
}

/** Start over with the same players and settings, clearing all match progress. */
export function restartMatch(state) {
  return createMatch(state.players.map(player => player.name), state.firstTo, state.startScore ?? 501);
}

function clone(value) { return JSON.parse(JSON.stringify(value)); }

function beginAction(state) {
  const { undo = [], history, ...rest } = state;
  // History is append-only. Save its length, rather than duplicating the full log
  // into every undo entry or nesting previous undo stacks in local storage.
  const snapshot = { ...clone(rest), historyLength: history.length };
  return { ...clone(rest), history: clone(history), undo: [...undo, snapshot].slice(-MAX_UNDO) };
}

function assertPlaying(state) {
  if (state.status !== 'playing') throw new Error('Legen är klar. Starta nästa leg eller en ny match.');
}

function completeVisit(state, { total, darts, bust = false, finish = false }) {
  const playerIndex = state.active;
  const player = state.players[playerIndex];
  const credited = bust ? 0 : total;
  // A bust spends the complete visit when calculating the standard three-dart average.
  const countedDarts = bust ? 3 : darts;
  player.score = bust ? state.turn.start : state.turn.start - total;
  player.points += credited;
  player.darts += countedDarts;
  player.visits++;
  player.best = Math.max(player.best, credited);
  state.history.push({
    player: playerIndex, leg: state.leg, score: credited, remaining: player.score,
    bust, darts: countedDarts, finish,
  });
  if (finish) {
    player.legs++;
    state.winner = playerIndex;
    state.status = player.legs >= state.firstTo ? 'match-won' : 'leg-won';
  } else {
    state.active = (playerIndex + 1) % state.players.length;
  }
  state.turn = { start: state.players[state.active].score, hits: [] };
  return state;
}

export function throwDart(state, code) {
  assertPlaying(state);
  const value = hitValue(code);
  const next = beginAction(state);
  const player = next.players[next.active];
  next.turn.hits.push(code);
  const remaining = player.score - value;
  const bust = remaining < 0 || remaining === 1 || (remaining === 0 && !code.startsWith('D'));
  if (bust) return completeVisit(next, { total: 0, darts: 3, bust: true });
  player.score = remaining;
  const total = next.turn.start - remaining;
  if (remaining === 0) return completeVisit(next, { total, darts: next.turn.hits.length, finish: true });
  if (next.turn.hits.length === 3) return completeVisit(next, { total, darts: 3 });
  return next;
}

/** Register a whole visit. A checked finish requires explicit confirmation from the scorer. */
export function submitVisit(state, total, { finish = false, darts = 3 } = {}) {
  assertPlaying(state);
  if (state.turn.hits.length) throw new Error('Avsluta eller ångra de registrerade pilarna först.');
  if (!Number.isInteger(darts) || darts < 1 || darts > 3) throw new Error('Välj 1, 2 eller 3 pilar.');
  if (!Number.isInteger(total) || total < 0 || total > 180) throw new Error('Ange en hel poäng mellan 0 och 180.');
  if (!possibleTotals[darts].has(total)) throw new Error(`Poängen ${total} går inte att kasta med ${darts} pilar.`);
  const remaining = state.players[state.active].score - total;
  if (finish && remaining !== 0) throw new Error('En utgång måste ge exakt noll poäng kvar.');
  if (remaining === 0) {
    if (!finish) throw new Error('Bekräfta att sista pilen träffade en dubbel eller bull.');
    if (!checkoutRoutes(total, darts, 1).length) throw new Error('Den här utgången går inte att göra på det valda antalet pilar.');
  }
  const next = beginAction(state);
  return completeVisit(next, { total, darts, bust: remaining < 0 || remaining === 1, finish });
}

/** Explicit bust for total-entry mode, including a zero finish without a double. */
export function bustVisit(state) {
  assertPlaying(state);
  return completeVisit(beginAction(state), { total: 0, darts: 3, bust: true });
}

export function nextLeg(state) {
  if (state.status !== 'leg-won') throw new Error('Det finns ingen avslutad leg att fortsätta från.');
  const next = beginAction(state);
  next.leg++;
  next.starter = (next.starter + 1) % next.players.length;
  next.active = next.starter;
  next.startScore = next.startScore ?? 501;
  next.players.forEach(player => { player.score = next.startScore; });
  next.status = 'playing';
  next.winner = null;
  next.turn = { start: next.startScore, hits: [] };
  return next;
}

export function undoAction(state) {
  if (!state.undo?.length) return clone(state);
  const undo = state.undo.slice(0, -1);
  const { historyLength, ...snapshot } = state.undo.at(-1);
  return { ...clone(snapshot), history: clone(state.history.slice(0, historyLength)), undo: clone(undo) };
}
