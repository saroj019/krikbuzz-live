import test from 'node:test';
import assert from 'node:assert/strict';
import { computeScore, formatOvers, computeRunRate } from '../apps/api/src/matches/score.js';
import { bucketFor, isOverLocked, scorePoints } from '../apps/api/src/predictions/rules.js';
import { applyOutcomeToState, createInitialSimState, generateBall } from '../apps/api/src/sim/engine.js';
import { checkRateLimit, resetRateLimits } from '../apps/api/src/chat/limit.js';
import { formatAnswer } from '../apps/api/src/ai/ask.js';

test('formatOvers counts legal balls only', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(98), '16.2');
});

test('computeRunRate returns 0 before the first legal ball', () => {
  assert.equal(computeRunRate(0, 0), 0);
  assert.equal(computeRunRate(2, 0), 0);
  assert.equal(computeRunRate(12, 6), 12);
  assert.equal(computeRunRate(15, 10), 9);
});

test('computeScore handles wides, no-balls, boundaries, and wickets', () => {
  const balls = [
    { seq: 1, innings: 1, over: 1, ball: 0, legal: false, runs: 1, runs_off_bat: 0, extras: 1, extra_type: 'wide', wicket: false, batter: 'Rohit', bowler: 'Starc', batting_team: 'India', bowling_team: 'Australia', event_label: 'WD' },
    { seq: 2, innings: 1, over: 1, ball: 1, legal: true, runs: 4, runs_off_bat: 4, extras: 0, extra_type: null, wicket: false, batter: 'Rohit', bowler: 'Starc', batting_team: 'India', bowling_team: 'Australia', event_label: '4' },
    { seq: 3, innings: 1, over: 1, ball: 1, legal: false, runs: 1, runs_off_bat: 0, extras: 1, extra_type: 'noball', wicket: false, batter: 'Rohit', bowler: 'Starc', batting_team: 'India', bowling_team: 'Australia', event_label: 'NB' },
    { seq: 4, innings: 1, over: 1, ball: 2, legal: true, runs: 6, runs_off_bat: 6, extras: 0, extra_type: null, wicket: false, batter: 'Rohit', bowler: 'Starc', batting_team: 'India', bowling_team: 'Australia', event_label: '6' },
    { seq: 5, innings: 1, over: 1, ball: 3, legal: true, runs: 0, runs_off_bat: 0, extras: 0, extra_type: null, wicket: true, wicket_type: 'bowled', batter: 'Rohit', bowler: 'Starc', batting_team: 'India', bowling_team: 'Australia', event_label: 'W' }
  ];

  const s = computeScore(balls);
  assert.equal(s.runs, 12);
  assert.equal(s.wickets, 1);
  assert.equal(s.legalBalls, 3);
  assert.equal(s.overs, '0.3');
  assert.equal(s.extras, 2);
  assert.equal(s.fours, 1);
  assert.equal(s.sixes, 1);
  assert.equal(s.runRate, 24);
  assert.equal(s.batters[0].runs, 10);
  assert.equal(s.batters[0].balls, 4); // wide excluded, noball/4/6/W counted
  assert.equal(s.bowlers[0].wickets, 1);
});

test('prediction bucket boundaries (0, 5, 6, 10, 11)', () => {
  assert.equal(bucketFor(0), '0-5');
  assert.equal(bucketFor(5), '0-5');
  assert.equal(bucketFor(6), '6-10');
  assert.equal(bucketFor(10), '6-10');
  assert.equal(bucketFor(11), '11+');
  assert.equal(bucketFor(24), '11+');
});

test('prediction scoring awards 10 exact, 3 neighbour, 0 otherwise', () => {
  assert.equal(scorePoints('0-5', '0-5'), 10);
  assert.equal(scorePoints('6-10', '6-10'), 10);
  assert.equal(scorePoints('0-5', '6-10'), 3);
  assert.equal(scorePoints('6-10', '11+'), 3);
  assert.equal(scorePoints('0-5', '11+'), 0);
  assert.equal(scorePoints('11+', '0-5'), 0);
});

test('isOverLocked enforces lock at first delivery', () => {
  const match = { innings: 1, current_over: 2, over_started: true };
  assert.equal(isOverLocked({ innings: 1, over: 1, match, overHasStarted: false }), true);
  assert.equal(isOverLocked({ innings: 1, over: 2, match, overHasStarted: false }), true);
  assert.equal(isOverLocked({ innings: 1, over: 3, match, overHasStarted: false }), false);
  assert.equal(isOverLocked({ innings: 1, over: 3, match, overHasStarted: true }), true);
  assert.equal(isOverLocked({ innings: 2, over: 1, match, overHasStarted: false }), false);
});

test('simulator advances overs and strictly increments innings across loop', () => {
  const match = {
    id: 'demo',
    team_a: 'India',
    team_b: 'Australia',
    overs_per_innings: 1,
    innings: 1
  };
  let state = createInitialSimState(match, 1);
  // Deterministic RNG returning 0.35 (single) -> 6 legal balls complete 1-over innings
  let meta;
  for (let i = 0; i < 6; i += 1) {
    const out = generateBall(match, state, () => 0.35);
    state = out.nextState;
    meta = out.meta;
  }
  assert.equal(meta.inningsCompleted, true);
  assert.equal(state.innings, 2);
  assert.equal(state.over, 1);
  assert.equal(state.target, 7);
});

test('chat rate limit enforces 5 messages per 10 seconds', () => {
  resetRateLimits();
  const t0 = 1_000_000;
  for (let i = 0; i < 5; i += 1) {
    assert.equal(checkRateLimit('user-1', t0 + i * 500).allowed, true);
  }
  assert.equal(checkRateLimit('user-1', t0 + 3000).allowed, false);
  assert.equal(checkRateLimit('user-1', t0 + 10_001).allowed, true);
});

test('formatAnswer refuses unsupported questions without inventing data', () => {
  const res = formatAnswer({ intent: 'unsupported' });
  assert.equal(res.grounded, false);
  assert.match(res.answer, /stored ball-by-ball data/i);

  const scored = formatAnswer({
    intent: 'score',
    score: {
      battingTeam: 'India',
      runs: 45,
      wickets: 2,
      overs: '4.3',
      innings: 1,
      runRate: 10,
      target: null,
      requiredRuns: null
    }
  });
  assert.equal(scored.grounded, true);
  assert.match(scored.answer, /45\/2/);
  assert.match(scored.answer, /4\.3 overs/);
});

test('applyOutcomeToState uses custom team players for manual scoring', () => {
  const match = {
    id: 'custom-final',
    team_a: 'Royal XI',
    team_b: 'Titans',
    team_a_players: ['Aarav', 'Rohan', 'Kabir'],
    team_b_players: ['Dev', 'Vikram'],
    overs_per_innings: 2,
    innings: 1
  };
  const state = createInitialSimState(match, 1);
  assert.deepEqual(state.batRoster, ['Aarav', 'Rohan', 'Kabir']);
  assert.equal(state.battingTeam, 'Royal XI');
  assert.equal(state.bowlingTeam, 'Titans');

  const out = applyOutcomeToState(
    match,
    state,
    {
      kind: 'six',
      runs: 6,
      runsOffBat: 6,
      extras: 0,
      extraType: null,
      legal: true,
      wicket: false,
      label: '6'
    },
    { commentary: 'Huge six over long-on!' }
  );
  assert.equal(out.ballData.batter, 'Aarav');
  assert.equal(out.ballData.runs, 6);
  assert.equal(out.ballData.commentary, 'Huge six over long-on!');
  assert.equal(out.nextState.inningsRuns, 6);
});

test('memory store getLatestBalls returns newest deliveries in ascending seq order', async () => {
  const { createMemoryStore } = await import('../apps/api/src/db/memory.js');
  const store = createMemoryStore();
  for (let i = 1; i <= 10; i += 1) {
    store.appendBallTransaction(
      'demo',
      () => ({ innings: 1, over: 1, ball: i, legal: true, runs: 1, event_label: '1' }),
      { innings: 1, current_over: 1, over_started: true }
    );
  }
  const latest = store.getLatestBalls('demo', 3);
  assert.deepEqual(latest.map((b) => b.seq), [8, 9, 10]);
  const since = store.getBallsSince('demo', 7, 10);
  assert.deepEqual(since.map((b) => b.seq), [8, 9, 10]);
});

test('checkRateLimitAsync falls back cleanly without Redis', async () => {
  const { checkRateLimitAsync, resetRateLimits: reset } = await import(
    '../apps/api/src/chat/limit.js'
  );
  reset();
  const base = 2_000_000;
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await checkRateLimitAsync('async-user', base + i * 100)).allowed, true);
  }
  assert.equal((await checkRateLimitAsync('async-user', base + 1000)).allowed, false);
});

test('heuristicClassify refuses player-specific and crowd questions cleanly', async () => {
  const { heuristicClassify } = await import('../apps/api/src/ai/ask.js');
  assert.equal(heuristicClassify('Rohit Sharma ke kitne runs?'), 'unsupported');
  assert.equal(heuristicClassify('stadium mein kitne log?'), 'unsupported');
  assert.equal(heuristicClassify('How many people are in the stadium?'), 'unsupported');
  assert.equal(heuristicClassify('How many runs did Kohli score?'), 'unsupported');
  assert.equal(heuristicClassify('What is the current score?'), 'score');
  assert.equal(heuristicClassify('How many runs needed to win?'), 'score');
  assert.equal(heuristicClassify('Who is the top scorer?'), 'topScorer');
});

test('commentary cacheKeyFor distinguishes different run values', async () => {
  const { cacheKeyFor } = await import('../apps/api/src/ai/commentary.js');
  const k1 = cacheKeyFor({ event_label: 'WD', runs: 1, extra_type: 'wide', wicket_type: null, batter: 'A', bowler: 'B' });
  const k2 = cacheKeyFor({ event_label: 'WD', runs: 5, extra_type: 'wide', wicket_type: null, batter: 'A', bowler: 'B' });
  assert.notEqual(k1, k2);
});
