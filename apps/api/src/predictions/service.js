import { z } from 'zod';
import { getMatchById, hasOverStarted } from '../matches/repo.js';
import { insertPrediction } from './repo.js';
import { getNextPredictableOver, isOverLocked, isValidBucket } from './rules.js';

const predictionSchema = z.object({
  innings: z.coerce.number().int().min(1),
  over: z.coerce.number().int().min(1),
  bucket: z.string().trim()
});

/**
 * submitPrediction(): Validates bucket, checks lock state against live DB,
 * and inserts prediction (unique key prevents duplicate submissions).
 */
export async function submitPrediction({ userId, matchId, payload }) {
  const match = await getMatchById(matchId);
  if (!match) {
    const err = new Error(`Match "${matchId}" not found`);
    err.status = 404;
    throw err;
  }

  const parsed = predictionSchema.safeParse(payload);
  if (!parsed.success) {
    const err = new Error(parsed.error.issues[0]?.message || 'Invalid prediction payload');
    err.status = 400;
    throw err;
  }

  const { innings, over, bucket } = parsed.data;
  if (!isValidBucket(bucket)) {
    const err = new Error('Invalid bucket. Must be one of: "0-5", "6-10", "11+".');
    err.status = 400;
    throw err;
  }

  const started = await hasOverStarted(matchId, innings, over);
  if (isOverLocked({ innings, over, match, overHasStarted: started })) {
    const err = new Error(`Over ${over} (innings ${innings}) is already locked.`);
    err.status = 409;
    throw err;
  }

  const next = getNextPredictableOver(match);
  if (innings !== next.innings || over !== next.over) {
    const err = new Error(
      `Only the next over (innings ${next.innings}, over ${next.over}) is open for prediction.`
    );
    err.status = 409;
    throw err;
  }

  try {
    const prediction = await insertPrediction({ userId, matchId, innings, over, bucket });
    return prediction;
  } catch (err) {
    if (err.code === 11000 || err.code === '23505') {
      const dupErr = new Error('You already submitted a prediction for this over.');
      dupErr.status = 409;
      throw dupErr;
    }
    throw err;
  }
}
