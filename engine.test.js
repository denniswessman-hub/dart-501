import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, throwDart, submitVisit, bustVisit, nextLeg, undoAction,
  checkoutRoutes, minimumCheckoutDarts, hitValue, hitLabel } from './engine.js';

function at(score, firstTo = 1) {
  const state = createMatch(['Ada', 'Bo'], firstTo);
  state.players[0].score = score;
  state.turn.start = score;
  return state;
}

test('new match has two named players on 501 and validated match length', () => {
  const state = createMatch(['  Ada  ', ''], 3);
  assert.equal(state.players[0].name, 'Ada');
  assert.equal(state.players[1].name, 'Spelare 2');
  assert.deepEqual(state.players.map(p => p.score), [501, 501]);
  assert.equal(state.active, 0);
  assert.equal(state.firstTo, 3);
  assert.throws(() => createMatch(['Ada']));
  assert.throws(() => createMatch(undefined, 4));
});

test('all dart segments have correct values and invalid segments are rejected', () => {
  for (let n = 1; n <= 20; n++) {
    assert.equal(hitValue(`S${n}`), n);
    assert.equal(hitValue(`D${n}`), 2 * n);
    assert.equal(hitValue(`T${n}`), 3 * n);
  }
  assert.equal(hitValue('S25'), 25);
  assert.equal(hitValue('D25'), 50);
  assert.equal(hitValue('MISS'), 0);
  assert.equal(hitLabel('D25'), 'Bull');
  assert.equal(hitLabel('S20'), '20');
  for (const code of ['T25', 'S0', 'S21', 'T60', '', null]) assert.throws(() => hitValue(code));
});

test('checkout feasibility matches an independent exhaustive value search for every score and dart count', () => {
  const values = new Set([0, 25, 50]);
  for (let n = 1; n <= 20; n++) for (let multiplier = 1; multiplier <= 3; multiplier++) values.add(n * multiplier);
  const doubles = Array.from({ length: 20 }, (_, i) => 2 * (i + 1)).concat(50);
  const feasible = [new Set(), new Set(doubles), new Set(doubles), new Set(doubles)];
  for (const final of doubles) for (const first of values) {
    feasible[2].add(first + final);
    feasible[3].add(first + final);
    for (const second of values) feasible[3].add(first + second + final);
  }
  for (let darts = 1; darts <= 3; darts++) for (let score = 0; score <= 181; score++) {
    const routes = checkoutRoutes(score, darts, 3);
    assert.equal(routes.length > 0, feasible[darts].has(score), `${score}, ${darts} darts`);
    for (const route of routes) {
      assert.ok(route.length <= darts);
      assert.equal(route.reduce((sum, code) => sum + hitValue(code), 0), score);
      assert.ok(route.at(-1).startsWith('D'));
      let remaining = score;
      for (const code of route.slice(0, -1)) {
        remaining -= hitValue(code);
        assert.ok(remaining >= 2, `premature bust on ${route}`);
      }
    }
  }
  for (const score of [169, 168, 166, 165, 163, 162, 159]) assert.deepEqual(checkoutRoutes(score), []);
  assert.deepEqual(checkoutRoutes(170, 3, 1), [['T20', 'T20', 'D25']]);
  assert.equal(minimumCheckoutDarts(50), 1);
  assert.equal(minimumCheckoutDarts(100), 2);
  assert.equal(minimumCheckoutDarts(170), 3);
  assert.equal(minimumCheckoutDarts(169), null);
});

test('returned checkout routes cannot corrupt subsequent cached suggestions', () => {
  const route = checkoutRoutes(170);
  route[0][0] = 'MISS';
  assert.equal(checkoutRoutes(170)[0][0], 'T20');
});

test('three individual darts debit the active player and alternate the turn', () => {
  const initial = createMatch();
  const one = throwDart(initial, 'T20');
  assert.equal(one.players[0].score, 441);
  assert.equal(one.active, 0);
  assert.equal(one.turn.hits.length, 1);
  assert.equal(initial.players[0].score, 501);
  const end = throwDart(throwDart(one, 'T20'), 'T20');
  assert.equal(end.players[0].score, 321);
  assert.equal(end.players[0].points, 180);
  assert.equal(end.players[0].best, 180);
  assert.equal(end.players[0].darts, 3);
  assert.equal(end.players[0].visits, 1);
  assert.equal(end.active, 1);
  assert.deepEqual(end.turn, { start: 501, hits: [] });
  assert.equal(end.history[0].score, 180);
});

test('bust restores the full visit after earlier scoring, charges three darts, and switches player', () => {
  for (const code of ['S20', 'T20', 'S19']) {
    const one = throwDart(at(40), 'S20');
    const end = throwDart(one, code);
    assert.equal(end.players[0].score, 40);
    assert.equal(end.players[0].points, 0);
    assert.equal(end.players[0].darts, 3);
    assert.equal(end.history[0].bust, true);
    assert.equal(end.history[0].score, 0);
    assert.equal(end.active, 1);
  }
});

test('misses count as darts and three misses complete a zero-point visit', () => {
  let state = createMatch();
  for (let i = 0; i < 3; i++) state = throwDart(state, 'MISS');
  assert.equal(state.players[0].score, 501);
  assert.equal(state.players[0].darts, 3);
  assert.equal(state.active, 1);
  assert.equal(state.history[0].bust, false);
});

test('a double or inner bull finishes with the actual number of darts used', () => {
  for (const [score, codes] of [[40, ['D20']], [50, ['D25']], [170, ['T20', 'T20', 'D25']]]) {
    let state = at(score);
    for (const code of codes) state = throwDart(state, code);
    assert.equal(state.status, 'match-won');
    assert.equal(state.winner, 0);
    assert.equal(state.players[0].score, 0);
    assert.equal(state.players[0].legs, 1);
    assert.equal(state.players[0].darts, codes.length);
    assert.equal(state.history[0].finish, true);
    assert.throws(() => throwDart(state, 'S20'));
    assert.throws(() => submitVisit(state, 20));
  }
});

test('total entry rejects impossible and malformed visits without changing input state', () => {
  const state = createMatch();
  for (const total of [-1, 181, 179, 178, 176, 175, 173, 172, 169, 1.5, '60', NaN]) {
    assert.throws(() => submitVisit(state, total), String(total));
  }
  assert.equal(state.players[0].score, 501);
  assert.equal(state.undo.length, 0);
  assert.equal(submitVisit(state, 180).players[0].score, 321);
  assert.equal(submitVisit(state, 0).players[0].darts, 3);
  assert.throws(() => submitVisit(throwDart(state, 'S20'), 20));
  assert.throws(() => submitVisit(state, 60, { darts: 0 }));
});

test('total entry checks double-out confirmation, checkout feasibility, and dart count', () => {
  assert.throws(() => submitVisit(at(40), 40), /Bekräfta/);
  assert.throws(() => submitVisit(at(170), 170, { finish: true, darts: 2 }));
  assert.throws(() => submitVisit(at(159), 159, { finish: true }));
  assert.throws(() => submitVisit(at(60), 40, { finish: true }));
  const state = submitVisit(at(100), 100, { finish: true, darts: 2 });
  assert.equal(state.status, 'match-won');
  assert.equal(state.players[0].darts, 2);
  const missThenDouble = submitVisit(at(40), 40, { finish: true, darts: 2 });
  assert.equal(missThenDouble.players[0].darts, 2);
});

test('aggregate overthrows, one remaining, and explicit invalid-double finishes are busts', () => {
  for (const total of [60, 39]) {
    const state = submitVisit(at(40), total);
    assert.equal(state.players[0].score, 40);
    assert.equal(state.history[0].bust, true);
    assert.equal(state.active, 1);
  }
  const state = bustVisit(throwDart(at(40), 'S20'));
  assert.equal(state.players[0].score, 40);
  assert.equal(state.players[0].darts, 3);
});

test('leg starts alternate regardless of winner and match ends at the target', () => {
  let state = throwDart(at(40, 2), 'D20');
  assert.equal(state.status, 'leg-won');
  state = nextLeg(state);
  assert.equal(state.leg, 2);
  assert.equal(state.starter, 1);
  assert.equal(state.active, 1);
  assert.deepEqual(state.players.map(p => p.score), [501, 501]);
  assert.equal(state.players[0].legs, 1);
  assert.equal(state.players[0].points, 40);
  state.players[1].score = 32;
  state.turn.start = 32;
  state = throwDart(state, 'D16');
  assert.equal(state.status, 'leg-won');
  state = nextLeg(state);
  assert.equal(state.starter, 0);
  assert.equal(state.active, 0);
  state.players[0].score = 50;
  state.turn.start = 50;
  state = throwDart(state, 'D25');
  assert.equal(state.status, 'match-won');
  assert.equal(state.players[0].legs, 2);
  assert.throws(() => nextLeg(state));
});

test('undo restores each dart, bust, finish and next-leg transition after JSON persistence', () => {
  let state = at(60, 2);
  const initial = structuredClone(state);
  state = throwDart(state, 'S20');
  const one = structuredClone(state);
  state = throwDart(state, 'T20');
  state = JSON.parse(JSON.stringify(state));
  assert.deepEqual(undoAction(state), one);
  assert.deepEqual(undoAction(undoAction(state)), initial);
  state = throwDart(one, 'D20');
  const won = structuredClone(state);
  state = nextLeg(state);
  assert.deepEqual(undoAction(state), won);
  assert.deepEqual(undoAction(won), one);
  assert.deepEqual(undoAction(initial), initial);
});

test('undo stack stays bounded and does not recursively duplicate history or undo', () => {
  let state = createMatch();
  for (let i = 0; i < 110; i++) state = submitVisit(state, 0);
  assert.equal(state.undo.length, 100);
  assert.equal(state.history.length, 110);
  assert.ok(state.undo.every(snapshot => !('undo' in snapshot) && !('history' in snapshot)));
  for (let i = 0; i < 100; i++) state = undoAction(state);
  assert.equal(state.history.length, 10);
  assert.equal(state.undo.length, 0);
  assert.deepEqual(state.players.map(player => player.visits), [5, 5]);
});
