import { z } from 'zod';
import { getTeamById } from '../teams/repo.js';
import {
  createPlayer,
  getPlayerById,
  getPlayerByUserId,
  listPlayers,
  updatePlayerById
} from './repo.js';

export const PLAYER_ROLES = ['batter', 'bowler', 'all-rounder', 'wicket-keeper'];
export const BATTING_STYLES = ['right-hand', 'left-hand'];

export const registerPlayerSchema = z.object({
  name: z.string().trim().min(2, 'Player name must be at least 2 characters').max(60).optional(),
  role: z.enum(PLAYER_ROLES).default('batter'),
  battingStyle: z.enum(BATTING_STYLES).default('right-hand'),
  bowlingStyle: z.string().trim().max(40).optional().default(''),
  jerseyNumber: z.union([z.coerce.number().int().min(0).max(999), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v === '' || v === undefined ? null : v)),
  bio: z.string().trim().max(200).optional().default('')
});

export const adminCreatePlayerSchema = registerPlayerSchema.extend({
  name: z.string().trim().min(2, 'Player name must be at least 2 characters').max(60),
  teamId: z.string().trim().optional().nullable()
});

export const adminUpdatePlayerSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  role: z.enum(PLAYER_ROLES).optional(),
  battingStyle: z.enum(BATTING_STYLES).optional(),
  bowlingStyle: z.string().trim().max(40).optional(),
  jerseyNumber: z.union([z.coerce.number().int().min(0).max(999), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v === '' || v === undefined ? undefined : v)),
  bio: z.string().trim().max(200).optional(),
  teamId: z.string().trim().optional().nullable()
});

export async function getAllPlayers(query = {}) {
  const filter = {};
  if (query.teamId) filter.teamId = String(query.teamId);
  if (query.role && PLAYER_ROLES.includes(String(query.role))) filter.role = String(query.role);
  if (query.status === 'active' || query.status === 'free_agent') {
    filter.status = String(query.status);
  }
  return listPlayers(filter);
}

export async function getMyPlayerProfile(userId) {
  return getPlayerByUserId(userId);
}

export async function registerUserAsPlayer(user, payload) {
  const existing = await getPlayerByUserId(user.id);
  if (existing) {
    const err = new Error('You are already registered as a player. Use update to edit your profile.');
    err.status = 409;
    throw err;
  }

  const parsed = registerPlayerSchema.safeParse(payload);
  if (!parsed.success) {
    const err = new Error(parsed.error.issues[0]?.message || 'Invalid player profile data');
    err.status = 400;
    throw err;
  }

  try {
    return await createPlayer({
      name: parsed.data.name || user.name,
      userId: user.id,
      teamId: null,
      teamName: null,
      role: parsed.data.role,
      battingStyle: parsed.data.battingStyle,
      bowlingStyle: parsed.data.bowlingStyle,
      jerseyNumber: parsed.data.jerseyNumber,
      bio: parsed.data.bio
    });
  } catch (err) {
    if (err.code === 11000 || err.code === '23505') {
      const dup = new Error('You are already registered as a player.');
      dup.status = 409;
      throw dup;
    }
    throw err;
  }
}

export async function updateMyPlayerProfile(userId, payload) {
  const existing = await getPlayerByUserId(userId);
  if (!existing) {
    const err = new Error('Player profile not found. Please register first.');
    err.status = 404;
    throw err;
  }

  const parsed = registerPlayerSchema.safeParse(payload);
  if (!parsed.success) {
    const err = new Error(parsed.error.issues[0]?.message || 'Invalid player profile data');
    err.status = 400;
    throw err;
  }

  const patch = {
    name: parsed.data.name || existing.name,
    role: parsed.data.role,
    batting_style: parsed.data.battingStyle,
    bowling_style: parsed.data.bowlingStyle,
    jersey_number: parsed.data.jerseyNumber,
    bio: parsed.data.bio
  };

  return updatePlayerById(existing.id, patch);
}

export async function adminCreatePlayer(payload) {
  const parsed = adminCreatePlayerSchema.safeParse(payload);
  if (!parsed.success) {
    const err = new Error(parsed.error.issues[0]?.message || 'Invalid player data');
    err.status = 400;
    throw err;
  }

  let team = null;
  if (parsed.data.teamId) {
    team = await getTeamById(parsed.data.teamId);
    if (!team) {
      const err = new Error('Selected team not found');
      err.status = 404;
      throw err;
    }
  }

  return createPlayer({
    name: parsed.data.name,
    userId: null,
    teamId: team ? team.id : null,
    teamName: team ? team.name : null,
    role: parsed.data.role,
    battingStyle: parsed.data.battingStyle,
    bowlingStyle: parsed.data.bowlingStyle,
    jerseyNumber: parsed.data.jerseyNumber,
    bio: parsed.data.bio
  });
}

export async function adminUpdatePlayer(playerId, payload) {
  const existing = await getPlayerById(playerId);
  if (!existing) {
    const err = new Error('Player not found');
    err.status = 404;
    throw err;
  }

  const parsed = adminUpdatePlayerSchema.safeParse(payload);
  if (!parsed.success) {
    const err = new Error(parsed.error.issues[0]?.message || 'Invalid player update');
    err.status = 400;
    throw err;
  }

  const patch = {};
  if (parsed.data.name !== undefined) patch.name = parsed.data.name;
  if (parsed.data.role !== undefined) patch.role = parsed.data.role;
  if (parsed.data.battingStyle !== undefined) patch.batting_style = parsed.data.battingStyle;
  if (parsed.data.bowlingStyle !== undefined) patch.bowling_style = parsed.data.bowlingStyle;
  if (parsed.data.jerseyNumber !== undefined) patch.jersey_number = parsed.data.jerseyNumber;
  if (parsed.data.bio !== undefined) patch.bio = parsed.data.bio;

  if (parsed.data.teamId !== undefined) {
    if (!parsed.data.teamId) {
      patch.team_id = null;
      patch.team_name = null;
      patch.status = 'free_agent';
    } else {
      const team = await getTeamById(parsed.data.teamId);
      if (!team) {
        const err = new Error('Target team not found');
        err.status = 404;
        throw err;
      }
      patch.team_id = team.id;
      patch.team_name = team.name;
      patch.status = 'active';
    }
  }

  return updatePlayerById(playerId, patch);
}
