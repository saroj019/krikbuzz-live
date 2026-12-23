import { getMemory, isMongo, stripId } from '../db/index.js';
import { Player, Team } from '../models/index.js';

export async function createTeam({ name, shortName, city = '', logoColor = '#10b981', createdBy = null }) {
  const payload = {
    name: name.trim(),
    name_lower: name.trim().toLowerCase(),
    short_name: shortName.trim().toUpperCase(),
    city: city.trim(),
    logo_color: logoColor || '#10b981',
    created_by: createdBy,
    created_at: new Date().toISOString()
  };

  if (isMongo()) {
    const doc = await Team.create(payload);
    return stripId(doc);
  }
  return getMemory().createTeam(payload);
}

export async function listTeams() {
  if (isMongo()) {
    const docs = await Team.find({}).sort({ created_at: -1 }).lean();
    return docs.map(stripId);
  }
  return getMemory().listTeams();
}

export async function getTeamById(id) {
  if (isMongo()) {
    return stripId(await Team.findOne({ id }).lean());
  }
  return getMemory().getTeam(id);
}

export async function deleteTeamById(id) {
  if (isMongo()) {
    const deleted = await Team.findOneAndDelete({ id }).lean();
    if (!deleted) return false;
    await Player.updateMany(
      { team_id: id },
      { $set: { team_id: null, team_name: null, status: 'free_agent', updated_at: new Date().toISOString() } }
    );
    return true;
  }
  return getMemory().deleteTeam(id);
}
