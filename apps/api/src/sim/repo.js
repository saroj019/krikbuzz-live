import { getMemory, isMongo, stripId } from '../db/index.js';
import { Ball, Match } from '../models/index.js';

/**
 * saveBall():
 * Atomically increments matches.last_seq using Mongoose findOneAndUpdate ($inc),
 * then inserts the Ball document protected by unique index (match_id, seq).
 * Works on standalone local MongoDB Compass instances (no replica set required).
 */
export async function saveBall(matchId, ballData, matchPatch) {
  if (isMongo()) {
    const now = new Date().toISOString();

    const updatedMatch = await Match.findOneAndUpdate(
      { id: matchId },
      {
        $inc: { last_seq: 1 },
        $set: {
          status: matchPatch.status,
          innings: matchPatch.innings,
          current_over: matchPatch.current_over,
          over_started: matchPatch.over_started,
          state_json: matchPatch.state_json || {},
          updated_at: now
        }
      },
      { new: true, lean: true }
    );

    if (!updatedMatch) {
      const err = new Error(`Match not found: ${matchId}`);
      err.status = 404;
      throw err;
    }

    const ballDoc = await Ball.create({
      match_id: matchId,
      seq: Number(updatedMatch.last_seq),
      ...ballData,
      created_at: now
    });

    return {
      ball: stripId(ballDoc),
      match: stripId(updatedMatch)
    };
  }

  return getMemory().appendBallTransaction(matchId, () => ballData, matchPatch);
}
