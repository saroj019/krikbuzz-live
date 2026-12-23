import { getMemory, isMongo, stripId } from '../db/index.js';
import { ChatMessage } from '../models/index.js';

export async function saveMessage({ matchId, userId, userName, text }) {
  if (isMongo()) {
    const doc = await ChatMessage.create({
      match_id: matchId,
      user_id: userId,
      user_name: userName,
      text,
      created_at: new Date().toISOString()
    });
    return stripId(doc);
  }
  return getMemory().insertChatMessage({
    match_id: matchId,
    user_id: userId,
    user_name: userName,
    text
  });
}

export async function listRecentMessages(matchId, limit = 50) {
  if (isMongo()) {
    const docs = await ChatMessage.find({ match_id: matchId })
      .sort({ created_at: -1 })
      .limit(limit)
      .lean();
    return docs.map(stripId).reverse();
  }
  return getMemory().listChatMessages(matchId, limit);
}
