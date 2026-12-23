import { getBallsForOver } from '../matches/repo.js';
import { getUnscoredPredictionsForOver, markPredictionScored } from './repo.js';
import { bucketFor, scorePoints } from './rules.js';

/**
 * scoreOver(): Idempotently awards 10 (exact), 3 (neighbour), or 0 points
 * for all unscored predictions on the completed over. Safe to call twice.
 */
export async function scoreOver(matchId, innings, over) {
  const balls = await getBallsForOver(matchId, innings, over);
  if (balls.length === 0) {
    return { scoredCount: 0, actualRuns: 0, winningBucket: '0-5' };
  }

  const actualRuns = balls.reduce((sum, b) => sum + (b.runs || 0), 0);
  const winningBucket = bucketFor(actualRuns);
  const pending = await getUnscoredPredictionsForOver(matchId, innings, over);

  let scoredCount = 0;
  for (const pred of pending) {
    const pts = scorePoints(pred.bucket, winningBucket);
    const updated = await markPredictionScored(pred.id, pts, actualRuns);
    if (updated) scoredCount += 1;
  }

  return { scoredCount, actualRuns, winningBucket };
}
