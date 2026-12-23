import { RULES } from '../config.js';

/**
 * computeScore(balls): Pure, deterministic score calculator.
 * Computes runs, wickets, legal overs ("completed.balls"), run rate,
 * batting & bowling figures, and current-over timeline from stored balls.
 */
export function formatOvers(legalBalls) {
  const completed = Math.floor(legalBalls / RULES.BALLS_PER_OVER);
  const rem = legalBalls % RULES.BALLS_PER_OVER;
  return `${completed}.${rem}`;
}

export function computeRunRate(runs, legalBalls) {
  if (legalBalls <= 0) return 0;
  return Number(((runs * RULES.BALLS_PER_OVER) / legalBalls).toFixed(2));
}

export function computeScore(balls = []) {
  if (!Array.isArray(balls) || balls.length === 0) {
    return {
      innings: 1,
      battingTeam: '',
      bowlingTeam: '',
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      overs: '0.0',
      runRate: 0,
      extras: 0,
      fours: 0,
      sixes: 0,
      target: null,
      requiredRuns: null,
      lastSeq: 0,
      currentOver: 1,
      currentOverBalls: [],
      recentBalls: [],
      batters: [],
      bowlers: [],
      previousInnings: null
    };
  }

  const ordered = [...balls].sort((a, b) => a.seq - b.seq);
  const latestInnings = ordered[ordered.length - 1].innings;
  const currentInningsBalls = ordered.filter((b) => b.innings === latestInnings);

  // Check if this is the 2nd innings of a pair (even innings number = chase!)
  let previousInnings = null;
  let target = null;
  if (latestInnings % 2 === 0) {
    const prevBalls = ordered.filter((b) => b.innings === latestInnings - 1);
    if (prevBalls.length > 0) {
      const prevSummary = summarizeInnings(prevBalls);
      previousInnings = prevSummary;
      target = prevSummary.runs + 1;
    }
  }

  const summary = summarizeInnings(currentInningsBalls);
  const requiredRuns = target !== null ? Math.max(0, target - summary.runs) : null;

  // Determine active over number
  const lastBall = currentInningsBalls[currentInningsBalls.length - 1];
  const currentLegalInLastOver = currentInningsBalls.filter(
    (b) => b.over === lastBall.over && b.legal
  ).length;
  const currentOver =
    currentLegalInLastOver >= RULES.BALLS_PER_OVER ? lastBall.over + 1 : lastBall.over;

  const currentOverBalls = currentInningsBalls.filter((b) => b.over === currentOver);

  return {
    ...summary,
    innings: latestInnings,
    target,
    requiredRuns,
    lastSeq: ordered[ordered.length - 1].seq,
    currentOver,
    currentOverBalls,
    recentBalls: currentInningsBalls.slice(-12),
    previousInnings
  };
}

export function summarizeInnings(balls = []) {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extras = 0;
  let fours = 0;
  let sixes = 0;

  const batterMap = new Map();
  const bowlerMap = new Map();

  for (const b of balls) {
    runs += b.runs || 0;
    extras += b.extras || 0;
    if (b.legal) legalBalls += 1;
    if (b.wicket) wickets += 1;
    const batRuns = b.runs_off_bat ?? (b.extras ? 0 : b.runs || 0);
    if (batRuns === 4) fours += 1;
    if (batRuns === 6) sixes += 1;

    // Batter stats (wides do not count as a ball faced)
    if (b.batter) {
      const st = batterMap.get(b.batter) || {
        name: b.batter,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        out: false,
        dismissal: null
      };
      st.runs += batRuns;
      if (b.extra_type !== 'wide') st.balls += 1;
      if (batRuns === 4) st.fours += 1;
      if (batRuns === 6) st.sixes += 1;
      if (b.wicket) {
        st.out = true;
        st.dismissal = b.wicket_type || 'out';
      }
      batterMap.set(b.batter, st);
    }

    // Bowler stats (byes/legbyes don't charge bowler runs; wides/noballs aren't legal balls)
    if (b.bowler) {
      const bw = bowlerMap.get(b.bowler) || {
        name: b.bowler,
        runs: 0,
        legalBalls: 0,
        wickets: 0
      };
      const chargeBowler =
        b.extra_type === 'bye' || b.extra_type === 'legbye' ? 0 : b.runs || 0;
      bw.runs += chargeBowler;
      if (b.legal) bw.legalBalls += 1;
      if (b.wicket && b.wicket_type !== 'run out') bw.wickets += 1;
      bowlerMap.set(b.bowler, bw);
    }
  }

  const batters = Array.from(batterMap.values()).map((st) => ({
    ...st,
    strikeRate: st.balls > 0 ? Number(((st.runs * 100) / st.balls).toFixed(1)) : 0
  }));

  const bowlers = Array.from(bowlerMap.values()).map((bw) => ({
    ...bw,
    overs: formatOvers(bw.legalBalls),
    economy: bw.legalBalls > 0 ? Number(((bw.runs * 6) / bw.legalBalls).toFixed(2)) : 0
  }));

  const last = balls[balls.length - 1];
  return {
    battingTeam: last?.batting_team || '',
    bowlingTeam: last?.bowling_team || '',
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: computeRunRate(runs, legalBalls),
    extras,
    fours,
    sixes,
    batters,
    bowlers
  };
}
