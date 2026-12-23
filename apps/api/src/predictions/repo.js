import { getMemory, isMongo, stripId } from '../db/index.js';
import { Prediction } from '../models/index.js';

export async function insertPrediction({ userId, matchId, innings, over, bucket }) {
  if (isMongo()) {
    const doc = await Prediction.create({
      user_id: userId,
      match_id: matchId,
      innings,
      over,
      bucket,
      points: null,
      scored: false,
      actual_runs: null,
      created_at: new Date().toISOString(),
      scored_at: null
    });
    return stripId(doc);
  }
  return getMemory().insertPrediction({
    user_id: userId,
    match_id: matchId,
    innings,
    over,
    bucket
  });
}

export async function getUserPredictions(matchId, userId) {
  if (isMongo()) {
    const docs = await Prediction.find({ match_id: matchId, user_id: userId })
      .sort({ innings: -1, over: -1 })
      .limit(30)
      .lean();
    return docs.map(stripId);
  }
  return getMemory().getUserPredictions(matchId, userId);
}

export async function getUnscoredPredictionsForOver(matchId, innings, over) {
  if (isMongo()) {
    const docs = await Prediction.find({
      match_id: matchId,
      innings,
      over,
      scored: false
    }).lean();
    return docs.map(stripId);
  }
  return getMemory().getUnscoredPredictionsForOver(matchId, innings, over);
}

export async function markPredictionScored(id, points, actualRuns) {
  if (isMongo()) {
    const updated = await Prediction.findOneAndUpdate(
      { id, scored: false },
      {
        $set: {
          scored: true,
          points,
          actual_runs: actualRuns,
          scored_at: new Date().toISOString()
        }
      },
      { new: true, lean: true }
    );
    return stripId(updated);
  }
  return getMemory().markPredictionScored(id, points, actualRuns);
}

export async function getLeaderboard(matchId) {
  if (isMongo()) {
    const rows = await Prediction.aggregate([
      { $match: { match_id: matchId } },
      {
        $group: {
          _id: '$user_id',
          points: {
            $sum: {
              $cond: [{ $eq: ['$scored', true] }, { $ifNull: ['$points', 0] }, 0]
            }
          },
          predictions_count: { $sum: 1 },
          exact_hits: {
            $sum: {
              $cond: [
                { $and: [{ $eq: ['$scored', true] }, { $eq: ['$points', 10] }] },
                1,
                0
              ]
            }
          }
        }
      },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: 'id',
          as: 'userDoc'
        }
      },
      {
        $project: {
          _id: 0,
          user_id: '$_id',
          name: { $ifNull: [{ $arrayElemAt: ['$userDoc.name', 0] }, 'Fan'] },
          points: 1,
          predictions_count: 1,
          exact_hits: 1
        }
      },
      { $sort: { points: -1, exact_hits: -1, name: 1 } },
      { $limit: 50 }
    ]);

    return rows.map((row, idx) => ({ rank: idx + 1, ...row }));
  }
  return getMemory().getLeaderboard(matchId);
}
