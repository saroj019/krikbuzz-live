import { getMemory, isMongo, stripId } from '../db/index.js';
import { Player } from '../models/index.js';

export async function createPlayer(data) {
  const docData = {
    name: data.name.trim(),
    user_id: data.userId || null,
    team_id: data.teamId || null,
    team_name: data.teamName || null,
    role: data.role || 'batter',
    batting_style: data.battingStyle || 'right-hand',
    bowling_style: (data.bowlingStyle || '').trim(),
    jersey_number: data.jerseyNumber ?? null,
    bio: (data.bio || '').trim(),
    status: data.teamId ? 'active' : 'free_agent',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  if (isMongo()) {
    const doc = await Player.create(docData);
    return stripId(doc);
  }
  return getMemory().createPlayer(docData);
}

export async function listPlayers(filter = {}) {
  if (isMongo()) {
    const query = {};
    if (filter.teamId) query.team_id = filter.teamId;
    if (filter.role) query.role = filter.role;
    if (filter.status) query.status = filter.status;
    const docs = await Player.find(query).sort({ name: 1 }).lean();
    return docs.map(stripId);
  }
  return getMemory().listPlayers({
    team_id: filter.teamId,
    role: filter.role,
    status: filter.status
  });
}

export async function getPlayerById(id) {
  if (isMongo()) {
    return stripId(await Player.findOne({ id }).lean());
  }
  return getMemory().getPlayerById(id);
}

export async function getPlayerByUserId(userId) {
  if (isMongo()) {
    return stripId(await Player.findOne({ user_id: userId }).lean());
  }
  return getMemory().getPlayerByUserId(userId);
}

export async function updatePlayerById(id, patch) {
  const updatedPatch = {
    ...patch,
    updated_at: new Date().toISOString()
  };

  if (isMongo()) {
    const doc = await Player.findOneAndUpdate(
      { id },
      { $set: updatedPatch },
      { new: true, lean: true }
    );
    return stripId(doc);
  }
  return getMemory().updatePlayer(id, updatedPatch);
}
