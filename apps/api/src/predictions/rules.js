import { RULES } from '../config.js';

export const VALID_BUCKETS = RULES.PREDICTION_BUCKETS; // ['0-5', '6-10', '11+']

export function isValidBucket(bucket) {
  return VALID_BUCKETS.includes(bucket);
}

/**
 * bucketFor(runs): Maps total runs in an over (including extras) to a bucket.
 */
export function bucketFor(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

/**
 * scorePoints(predictedBucket, actualBucket):
 * Exact match = 10 pts, adjacent bucket = 3 pts, otherwise 0 pts.
 */
export function scorePoints(predictedBucket, actualBucket) {
  const pIdx = VALID_BUCKETS.indexOf(predictedBucket);
  const aIdx = VALID_BUCKETS.indexOf(actualBucket);
  if (pIdx === -1 || aIdx === -1) return RULES.POINTS_MISS;
  const dist = Math.abs(pIdx - aIdx);
  if (dist === 0) return RULES.POINTS_EXACT_BUCKET;
  if (dist === 1) return RULES.POINTS_NEIGHBOUR_BUCKET;
  return RULES.POINTS_MISS;
}

/**
 * isOverLocked(requestedInnings, requestedOver, matchState, overHasStarted):
 * An over locks permanently at its very first delivery (including a wide or no-ball).
 */
export function isOverLocked({ innings, over, match, overHasStarted }) {
  if (overHasStarted) return true;
  if (innings < match.innings) return true;
  if (innings === match.innings && over < match.current_over) return true;
  if (innings === match.innings && over === match.current_over && match.over_started) return true;
  return false;
}

/**
 * getNextPredictableOver(match):
 * Predictions are accepted for the next over only (or over 1 of next innings during last over).
 */
export function getNextPredictableOver(match) {
  const oversPerInnings = match.overs_per_innings || RULES.DEMO_OVERS_PER_INNINGS;
  // Before the very first ball of an over, you can predict this over (if not started) or next
  if (!match.over_started) {
    return { innings: match.innings, over: match.current_over };
  }
  if (match.current_over >= oversPerInnings) {
    return { innings: match.innings + 1, over: 1 };
  }
  return { innings: match.innings, over: match.current_over + 1 };
}
