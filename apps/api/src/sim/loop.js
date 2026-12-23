import { config } from '../config.js';
import { getMatchById, getBallsForMatchInRecentPair } from '../matches/repo.js';
import { computeScore } from '../matches/score.js';
import { createInitialSimState, generateBall } from './engine.js';
import { saveBall } from './repo.js';
import { bus } from '../ws/bus.js';
import { queueCommentary } from '../ai/commentary.js';
import { scoreOver } from '../predictions/scorer.js';
import { getLeaderboard } from '../predictions/repo.js';
import { summariseInnings } from '../ai/summary.js';
import { notifyWicket } from '../push/service.js';
import { acquireSimLock, releaseSimLock } from './leader.js';

let timer = null;
const steppingLocks = new Set();

export async function publishBallAndPostHooks(matchId, ball, match, meta) {
  // Compute exact up-to-date score right after saving
  const recentBalls = await getBallsForMatchInRecentPair(matchId, ball.innings);
  const score = computeScore(recentBalls);

  // 1. Publish IMMEDIATELY to WebSocket hub — never waits on AI or scoring!
  bus.publish(matchId, {
    type: 'ball',
    seq: ball.seq,
    matchId,
    ball,
    score,
    nextState: {
      innings: match.innings,
      currentOver: match.current_over,
      overStarted: match.over_started
    }
  });

  // 2. Non-blocking background AI commentary (skip if admin supplied manual commentary)
  if (!ball.commentary) {
    queueCommentary(matchId, ball);
  }

  // 3. Score predictions idempotently when an over completes
  if (meta.overCompleted || meta.inningsCompleted) {
    setImmediate(async () => {
      try {
        const result = await scoreOver(matchId, meta.completedInnings, meta.completedOver);
        if (result.scoredCount > 0) {
          const leaderboard = await getLeaderboard(matchId);
          bus.publish(matchId, {
            type: 'leaderboard',
            matchId,
            innings: meta.completedInnings,
            over: meta.completedOver,
            actualRuns: result.actualRuns,
            winningBucket: result.winningBucket,
            leaderboard
          });
        }
      } catch (err) {
        console.error('[sim] Failed to score over:', err.message);
      }
    });
  }

  // 4. Non-blocking G2 innings summary when an innings ends
  if (meta.inningsCompleted) {
    setImmediate(async () => {
      try {
        const summary = await summariseInnings(matchId, meta.completedInnings);
        if (summary) {
          bus.publish(matchId, {
            type: 'summary',
            matchId,
            summary
          });
        }
      } catch (err) {
        console.error('[sim] Failed to summarise innings:', err.message);
      }
    });
  }

  // 5. Non-blocking Web Push wicket alert (Bonus)
  if (ball.wicket) {
    setImmediate(() => {
      notifyWicket(matchId, ball).catch((err) => {
        console.error('[push] Wicket notification failed:', err.message);
      });
    });
  }
}

export async function stepMatch(matchId) {
  if (steppingLocks.has(matchId)) {
    return null;
  }
  steppingLocks.add(matchId);
  try {
    const match = await getMatchById(matchId);
    if (!match) {
      throw new Error(`Match not found: ${matchId}`);
    }
    const currentState =
      match.state_json && Object.keys(match.state_json).length > 0
        ? match.state_json
        : createInitialSimState(match, match.innings || 1);

    const { ballData, matchPatch, meta } = generateBall(match, currentState);
    const { ball, match: updatedMatch } = await saveBall(matchId, ballData, matchPatch);

    await publishBallAndPostHooks(matchId, ball, updatedMatch, meta);
    return ball;
  } finally {
    steppingLocks.delete(matchId);
  }
}

/**
 * restartDemoLoop(): Starts a brand new innings pair while strictly increasing
 * innings number and NEVER resetting seq (per PDF rule #6).
 */
export async function restartDemoLoop(matchId) {
  if (steppingLocks.has(matchId)) {
    return null;
  }
  steppingLocks.add(matchId);
  try {
    const match = await getMatchById(matchId);
    if (!match) {
      throw new Error(`Match not found: ${matchId}`);
    }
    const nextInnings =
      (match.innings || 1) % 2 === 1 ? (match.innings || 1) + 2 : (match.innings || 1) + 1;
    const freshState = createInitialSimState(match, nextInnings);
    const { ballData, matchPatch, meta } = generateBall(match, freshState);
    const { ball, match: updatedMatch } = await saveBall(matchId, ballData, matchPatch);

    await publishBallAndPostHooks(matchId, ball, updatedMatch, meta);
    return ball;
  } finally {
    steppingLocks.delete(matchId);
  }
}

/**
 * startSimulator(): Resumes from DB state and delivers a ball every SIM_INTERVAL_MS.
 */
export function startSimulator(matchId = config.demoMatchId, intervalMs = config.simIntervalMs) {
  if (timer) return;
  const safeInterval = Math.max(1000, intervalMs);
  console.log(`[sim] Starting simulator for "${matchId}" every ${safeInterval}ms.`);

  timer = setInterval(async () => {
    try {
      const isLeader = await acquireSimLock(matchId);
      if (!isLeader) return;
      await stepMatch(matchId);
    } catch (err) {
      console.error('[sim] Tick error:', err.message);
    }
  }, safeInterval);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }
}

export function stopSimulator(matchId = config.demoMatchId) {
  if (timer) {
    clearInterval(timer);
    timer = null;
    releaseSimLock(matchId).catch(() => {});
    console.log('[sim] Simulator stopped.');
  }
}
