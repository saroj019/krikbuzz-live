import { getBallsForMatchInRecentPair, getMatchById } from '../matches/repo.js';
import { computeScore } from '../matches/score.js';

/**
 * runIntent(intent, matchId):
 * Computes every single stat directly from stored DB balls — NEVER lets an LLM
 * invent or guess a number.
 */
export async function runIntent(intent, matchId) {
  const match = await getMatchById(matchId);
  if (!match) return null;

  const balls = await getBallsForMatchInRecentPair(matchId, match.innings);
  if (balls.length === 0) {
    return { intent, empty: true, match };
  }

  const score = computeScore(balls);
  const currentInningsBalls = balls.filter((b) => b.innings === score.innings);

  switch (intent) {
    case 'topScorer': {
      const top = [...score.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
      return { intent, match, score, top };
    }
    case 'topWicketTaker': {
      const top = [...score.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
      return { intent, match, score, top };
    }
    case 'score': {
      return { intent, match, score };
    }
    case 'runRate': {
      return { intent, match, score };
    }
    case 'boundaries': {
      return { intent, match, score };
    }
    case 'lastOver': {
      const lastBall = currentInningsBalls[currentInningsBalls.length - 1];
      const overNum = lastBall.over;
      const overBalls = currentInningsBalls.filter((b) => b.over === overNum);
      const overRuns = overBalls.reduce((sum, b) => sum + (b.runs || 0), 0);
      const overWickets = overBalls.filter((b) => b.wicket).length;
      return {
        intent,
        match,
        score,
        lastOver: {
          over: overNum,
          runs: overRuns,
          wickets: overWickets,
          events: overBalls.map((b) => b.event_label)
        }
      };
    }
    case 'recentWickets': {
      const wickets = currentInningsBalls.filter((b) => b.wicket).slice(-5);
      return { intent, match, score, wickets };
    }
    default:
      return { intent: 'unsupported', match, score };
  }
}
