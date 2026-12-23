import { RULES } from '../config.js';
import { getMemory, isMongo, stripId } from '../db/index.js';
import { Ball, Match, Summary } from '../models/index.js';

const STATUS_RANK = {
  live: 0,
  innings_break: 1,
  upcoming: 2,
  completed: 3
};

export async function listMatches() {
  if (isMongo()) {
    const docs = await Match.find({}).lean();
    return docs
      .map(stripId)
      .sort(
        (a, b) =>
          (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9) ||
          a.id.localeCompare(b.id)
      );
  }
  return getMemory().listMatches();
}

export async function getMatchById(id) {
  if (isMongo()) {
    return stripId(await Match.findOne({ id }).lean());
  }
  return getMemory().getMatch(id);
}

export async function createMatch(doc) {
  if (isMongo()) {
    const created = await Match.create(doc);
    return stripId(created);
  }
  return getMemory().createMatch(doc);
}

export async function updateMatchFields(id, patch) {
  const updatedPatch = { ...patch, updated_at: new Date().toISOString() };
  if (isMongo()) {
    const doc = await Match.findOneAndUpdate(
      { id },
      { $set: updatedPatch },
      { new: true, lean: true }
    );
    return stripId(doc);
  }
  return getMemory().updateMatch(id, updatedPatch);
}

export async function getBallsSince(matchId, sinceSeq = 0, limit = RULES.REPLAY_BATCH_LIMIT) {
  const safeSince = Math.max(0, Number.isFinite(Number(sinceSeq)) ? Math.floor(Number(sinceSeq)) : 0);
  const safeLimit = Math.min(Math.max(1, Number(limit) || RULES.REPLAY_BATCH_LIMIT), 2000);

  if (isMongo()) {
    const docs = await Ball.find({ match_id: matchId, seq: { $gt: safeSince } })
      .sort({ seq: 1 })
      .limit(safeLimit)
      .lean();
    return docs.map(stripId);
  }
  return getMemory().getBallsSince(matchId, safeSince, safeLimit);
}

/**
 * getLatestBalls(matchId, limit):
 * Returns the newest `limit` balls ordered ascending by seq.
 * Ensures the live UI always shows current deliveries even after days of play.
 */
export async function getLatestBalls(matchId, limit = 120) {
  const safeLimit = Math.min(Math.max(1, Number(limit) || 120), 1000);

  if (isMongo()) {
    const docs = await Ball.find({ match_id: matchId })
      .sort({ seq: -1 })
      .limit(safeLimit)
      .lean();
    return docs.reverse().map(stripId);
  }
  return getMemory().getLatestBalls(matchId, safeLimit);
}

export async function getAllBallsForInnings(matchId, innings) {
  if (isMongo()) {
    const docs = await Ball.find({ match_id: matchId, innings }).sort({ seq: 1 }).lean();
    return docs.map(stripId);
  }
  return getMemory().getBallsForInnings(matchId, innings);
}

export async function getBallsForMatchInRecentPair(matchId, currentInnings) {
  const startInnings = currentInnings % 2 === 0 ? currentInnings - 1 : currentInnings;
  if (isMongo()) {
    const docs = await Ball.find({ match_id: matchId, innings: { $gte: startInnings } })
      .sort({ seq: 1 })
      .lean();
    return docs.map(stripId);
  }
  return getMemory()
    .getAllBalls(matchId)
    .filter((b) => b.innings >= startInnings);
}

export async function getBallsForOver(matchId, innings, over) {
  if (isMongo()) {
    const docs = await Ball.find({ match_id: matchId, innings, over }).sort({ seq: 1 }).lean();
    return docs.map(stripId);
  }
  return getMemory().getBallsForOver(matchId, innings, over);
}

export async function hasOverStarted(matchId, innings, over) {
  if (isMongo()) {
    const found = await Ball.exists({ match_id: matchId, innings, over });
    return Boolean(found);
  }
  return getMemory().hasOverStarted(matchId, innings, over);
}

export async function getSummaries(matchId) {
  if (isMongo()) {
    const docs = await Summary.find({ match_id: matchId }).sort({ innings: -1 }).limit(5).lean();
    return docs.map(stripId);
  }
  return getMemory().getSummaries(matchId);
}
