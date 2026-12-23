import { RULES } from '../config.js';

const ROSTERS = {
  India: {
    batters: [
      'Rohit Sharma',
      'Yashasvi Jaiswal',
      'Virat Kohli',
      'Suryakumar Yadav',
      'Rishabh Pant',
      'Hardik Pandya',
      'Ravindra Jadeja',
      'Axar Patel',
      'Jasprit Bumrah',
      'Arshdeep Singh',
      'Kuldeep Yadav'
    ],
    bowlers: [
      'Jasprit Bumrah',
      'Arshdeep Singh',
      'Hardik Pandya',
      'Kuldeep Yadav',
      'Axar Patel'
    ]
  },
  Australia: {
    batters: [
      'Travis Head',
      'Mitchell Marsh',
      'David Warner',
      'Glenn Maxwell',
      'Marcus Stoinis',
      'Josh Inglis',
      'Tim David',
      'Pat Cummins',
      'Mitchell Starc',
      'Adam Zampa',
      'Josh Hazlewood'
    ],
    bowlers: [
      'Mitchell Starc',
      'Pat Cummins',
      'Josh Hazlewood',
      'Adam Zampa',
      'Marcus Stoinis'
    ]
  }
};

function rosterFor(teamName, customPlayers) {
  if (Array.isArray(customPlayers) && customPlayers.length > 0) {
    const clean = customPlayers.map((p) => String(p).trim()).filter(Boolean);
    if (clean.length > 0) {
      return {
        batters: clean,
        bowlers: [...clean].reverse()
      };
    }
  }
  if (ROSTERS[teamName]) return ROSTERS[teamName];
  return {
    batters: Array.from({ length: 11 }, (_, i) => `${teamName} Batter ${i + 1}`),
    bowlers: Array.from({ length: 5 }, (_, i) => `${teamName} Bowler ${i + 1}`)
  };
}

export function createInitialSimState(match, inningsNumber = 1) {
  const isOdd = inningsNumber % 2 === 1;
  const battingTeam = isOdd ? match.team_a : match.team_b;
  const bowlingTeam = isOdd ? match.team_b : match.team_a;
  const battingRosterList = isOdd ? match.team_a_players : match.team_b_players;
  const bowlingRosterList = isOdd ? match.team_b_players : match.team_a_players;
  const batRoster = rosterFor(battingTeam, battingRosterList).batters;
  const bowlRoster = rosterFor(bowlingTeam, bowlingRosterList).bowlers;

  return {
    innings: inningsNumber,
    battingTeam,
    bowlingTeam,
    over: 1,
    legalInOver: 0,
    ballSeqInOver: 0,
    inningsRuns: 0,
    inningsWickets: 0,
    strikerIdx: 0,
    nonStrikerIdx: 1,
    nextBatterIdx: 2,
    bowlerIdx: 0,
    batRoster,
    bowlRoster,
    target: null,
    prevInningsRuns: null
  };
}

function pickWeightedOutcome(rng) {
  const r = rng();
  if (r < 0.24) return { kind: 'dot', runs: 0, runsOffBat: 0, extras: 0, extraType: null, legal: true, wicket: false, label: '0' };
  if (r < 0.56) return { kind: 'single', runs: 1, runsOffBat: 1, extras: 0, extraType: null, legal: true, wicket: false, label: '1' };
  if (r < 0.68) return { kind: 'double', runs: 2, runsOffBat: 2, extras: 0, extraType: null, legal: true, wicket: false, label: '2' };
  if (r < 0.70) return { kind: 'triple', runs: 3, runsOffBat: 3, extras: 0, extraType: null, legal: true, wicket: false, label: '3' };
  if (r < 0.81) return { kind: 'four', runs: 4, runsOffBat: 4, extras: 0, extraType: null, legal: true, wicket: false, label: '4' };
  if (r < 0.87) return { kind: 'six', runs: 6, runsOffBat: 6, extras: 0, extraType: null, legal: true, wicket: false, label: '6' };
  if (r < 0.91) return { kind: 'wide', runs: 1, runsOffBat: 0, extras: 1, extraType: 'wide', legal: false, wicket: false, label: 'WD' };
  if (r < 0.93) return { kind: 'noball', runs: 1, runsOffBat: 0, extras: 1, extraType: 'noball', legal: false, wicket: false, label: 'NB' };
  if (r < 0.945) return { kind: 'legbye', runs: 1, runsOffBat: 0, extras: 1, extraType: 'legbye', legal: true, wicket: false, label: '1LB' };
  const wicketTypes = ['caught', 'bowled', 'lbw', 'caught behind', 'run out'];
  const wType = wicketTypes[Math.floor(rng() * wicketTypes.length)];
  return { kind: 'wicket', runs: 0, runsOffBat: 0, extras: 0, extraType: null, legal: true, wicket: true, wicketType: wType, label: 'W' };
}

/**
 * generateBall(match, currentState, rng):
 * Pure state machine that produces the next delivery and next simulator state.
 * Handles strike rotation, wides/no-balls, wickets, bowler change, over completion,
 * innings end, and continuous demo looping with strictly increasing innings numbers.
 */
export function applyOutcomeToState(match, currentState, outcome, overrides = {}) {
  const state =
    currentState && currentState.battingTeam
      ? structuredClone(currentState)
      : createInitialSimState(match, overrides.innings || match.innings || 1);

  if (overrides.innings && overrides.innings !== state.innings) {
    const fresh = createInitialSimState(match, overrides.innings);
    Object.assign(state, fresh);
  }

  const oversPerInnings = match.overs_per_innings || RULES.DEMO_OVERS_PER_INNINGS;
  const batter = overrides.batter || state.batRoster[state.strikerIdx] || 'Batter';
  const nonStriker = overrides.nonStriker || state.batRoster[state.nonStrikerIdx] || 'Partner';
  const bowler =
    overrides.bowler || state.bowlRoster[state.bowlerIdx % state.bowlRoster.length] || 'Bowler';

  const ballOver = overrides.over || state.over;
  const ballInnings = state.innings;
  const ballNum = outcome.legal ? state.legalInOver + 1 : state.legalInOver;

  const ballData = {
    innings: ballInnings,
    over: ballOver,
    ball: ballNum,
    legal: outcome.legal,
    runs: outcome.runs,
    runs_off_bat: outcome.runsOffBat,
    extras: outcome.extras,
    extra_type: outcome.extraType,
    wicket: outcome.wicket,
    wicket_type: outcome.wicketType || null,
    batter,
    non_striker: nonStriker,
    bowler,
    batting_team: state.battingTeam,
    bowling_team: state.bowlingTeam,
    event_label: outcome.label,
    commentary: overrides.commentary || null
  };

  // Advance state
  state.over = ballOver;
  state.inningsRuns += outcome.runs;
  state.ballSeqInOver += 1;

  if (outcome.legal) {
    state.legalInOver += 1;
  }

  if (outcome.wicket) {
    state.inningsWickets += 1;
    if (state.nextBatterIdx < state.batRoster.length) {
      state.strikerIdx = state.nextBatterIdx;
      state.nextBatterIdx += 1;
    }
  } else if (
    outcome.runsOffBat % 2 === 1 ||
    (outcome.extraType === 'legbye' && outcome.runs % 2 === 1) ||
    (outcome.extraType === 'bye' && outcome.runs % 2 === 1)
  ) {
    // Rotate strike on odd runs
    [state.strikerIdx, state.nonStrikerIdx] = [state.nonStrikerIdx, state.strikerIdx];
  }

  const overCompleted = state.legalInOver >= RULES.BALLS_PER_OVER;
  const targetChased = state.target !== null && state.inningsRuns >= state.target;
  const allOut = state.inningsWickets >= RULES.WICKETS_ALL_OUT;
  const oversFinished = overCompleted && state.over >= oversPerInnings;
  const inningsCompleted = targetChased || allOut || oversFinished;

  let nextState = state;
  let matchPatch = {};

  if (inningsCompleted) {
    const nextInnings = state.innings + 1;
    const isNextChase = nextInnings % 2 === 0;
    nextState = createInitialSimState(match, nextInnings);
    if (isNextChase) {
      nextState.target = state.inningsRuns + 1;
      nextState.prevInningsRuns = state.inningsRuns;
    }
    matchPatch = {
      status: overrides.autoCompleteOnSecondInnings && state.innings % 2 === 0 ? 'completed' : 'live',
      innings: overrides.autoCompleteOnSecondInnings && state.innings % 2 === 0 ? state.innings : nextInnings,
      current_over: overrides.autoCompleteOnSecondInnings && state.innings % 2 === 0 ? state.over : 1,
      over_started: false,
      state_json: nextState
    };
  } else if (overCompleted) {
    // End of over: swap strike and rotate bowler
    [nextState.strikerIdx, nextState.nonStrikerIdx] = [
      nextState.nonStrikerIdx,
      nextState.strikerIdx
    ];
    nextState.over += 1;
    nextState.legalInOver = 0;
    nextState.ballSeqInOver = 0;
    nextState.bowlerIdx = (nextState.bowlerIdx + 1) % nextState.bowlRoster.length;
    matchPatch = {
      status: 'live',
      innings: nextState.innings,
      current_over: nextState.over,
      over_started: false,
      state_json: nextState
    };
  } else {
    matchPatch = {
      status: 'live',
      innings: nextState.innings,
      current_over: nextState.over,
      over_started: true,
      state_json: nextState
    };
  }

  return {
    ballData,
    nextState,
    matchPatch,
    meta: {
      overCompleted,
      completedOver: ballOver,
      completedInnings: ballInnings,
      inningsCompleted
    }
  };
}

export function generateBall(match, currentState, rng = Math.random) {
  const outcome = pickWeightedOutcome(rng);
  return applyOutcomeToState(match, currentState, outcome);
}
