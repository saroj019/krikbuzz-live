import { z } from 'zod';
import { createPlayer, getPlayerById, listPlayers, updatePlayerById } from '../players/repo.js';
import { registerPlayerSchema } from '../players/service.js';
import { createTeam, deleteTeamById, getTeamById, listTeams } from './repo.js';

const createTeamSchema = z.object({
  name: z.string().trim().min(2, 'Team name must be at least 2 characters').max(60),
  shortName: z.string().trim().min(2, 'Short code must be 2–5 letters').max(5),
  city: z.string().trim().max(60).optional().default(''),
  logoColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a 6-digit hex code')
    .optional()
    .default('#10b981')
});

const addTeamPlayerSchema = z.union([
  z.object({ playerId: z.string().trim().min(1) }),
  registerPlayerSchema.extend({
    name: z.string().trim().min(2, 'Player name must be at least 2 characters').max(60)
  })
]);

export async function getTeamsWithPlayers() {
  const [teams, players] = await Promise.all([listTeams(), listPlayers()]);
  const byTeam = new Map();
  for (const p of players) {
    if (!p.team_id) continue;
    if (!byTeam.has(p.team_id)) byTeam.set(p.team_id, []);
    byTeam.get(p.team_id).push(p);
  }
  return teams.map((t) => ({
    ...t,
    players: byTeam.get(t.id) || [],
    player_count: (byTeam.get(t.id) || []).length
  }));
}

export async function getTeamWithPlayers(teamId) {
  const team = await getTeamById(teamId);
  if (!team) return null;
  const players = await listPlayers({ teamId });
  return { ...team, players, player_count: players.length };
}

export async function adminCreateTeam(payload, adminUserId) {
  const parsed = createTeamSchema.safeParse(payload);
  if (!parsed.success) {
    const err = new Error(parsed.error.issues[0]?.message || 'Invalid team data');
    err.status = 400;
    throw err;
  }

  try {
    const team = await createTeam({
      name: parsed.data.name,
      shortName: parsed.data.shortName,
      city: parsed.data.city,
      logoColor: parsed.data.logoColor,
      createdBy: adminUserId
    });
    return { ...team, players: [], player_count: 0 };
  } catch (err) {
    if (err.code === 11000 || err.code === '23505') {
      const dup = new Error(`Team "${parsed.data.name}" already exists.`);
      dup.status = 409;
      throw dup;
    }
    throw err;
  }
}

export async function adminAddPlayerToTeam(teamId, payload) {
  const team = await getTeamById(teamId);
  if (!team) {
    const err = new Error('Team not found');
    err.status = 404;
    throw err;
  }

  const parsed = addTeamPlayerSchema.safeParse(payload);
  if (!parsed.success) {
    const err = new Error(parsed.error.issues[0]?.message || 'Invalid player payload');
    err.status = 400;
    throw err;
  }

  // Case 1: Assign an existing registered user/free-agent player to this team
  if ('playerId' in parsed.data) {
    const existing = await getPlayerById(parsed.data.playerId);
    if (!existing) {
      const err = new Error('Registered player not found');
      err.status = 404;
      throw err;
    }
    return updatePlayerById(existing.id, {
      team_id: team.id,
      team_name: team.name,
      status: 'active'
    });
  }

  // Case 2: Create a brand new player directly inside this team
  return createPlayer({
    name: parsed.data.name,
    userId: null,
    teamId: team.id,
    teamName: team.name,
    role: parsed.data.role,
    battingStyle: parsed.data.battingStyle,
    bowlingStyle: parsed.data.bowlingStyle,
    jerseyNumber: parsed.data.jerseyNumber,
    bio: parsed.data.bio
  });
}

export async function adminRemovePlayerFromTeam(teamId, playerId) {
  const player = await getPlayerById(playerId);
  if (!player || player.team_id !== teamId) {
    const err = new Error('Player not found in this team');
    err.status = 404;
    throw err;
  }
  return updatePlayerById(playerId, {
    team_id: null,
    team_name: null,
    status: 'free_agent'
  });
}

export async function adminDeleteTeam(teamId) {
  const ok = await deleteTeamById(teamId);
  if (!ok) {
    const err = new Error('Team not found');
    err.status = 404;
    throw err;
  }
  return { deleted: true };
}
