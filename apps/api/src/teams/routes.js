import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/middleware.js';
import {
  adminAddPlayerToTeam,
  adminCreateTeam,
  adminDeleteTeam,
  adminRemovePlayerFromTeam,
  getTeamsWithPlayers,
  getTeamWithPlayers
} from './service.js';

export const teamsRouter = Router();

// Public: list all teams with their player rosters
teamsRouter.get('/', async (_req, res, next) => {
  try {
    const teams = await getTeamsWithPlayers();
    return res.json({ teams });
  } catch (err) {
    return next(err);
  }
});

teamsRouter.get('/:id', async (req, res, next) => {
  try {
    const team = await getTeamWithPlayers(req.params.id);
    if (!team) {
      return res.status(404).json({ error: 'Team not found' });
    }
    return res.json({ team });
  } catch (err) {
    return next(err);
  }
});

// Admin-only: create team
teamsRouter.post('/', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const team = await adminCreateTeam(req.body || {}, req.user.id);
    return res.status(201).json({ team });
  } catch (err) {
    return next(err);
  }
});

// Admin-only: delete team (players return to free agent pool)
teamsRouter.delete('/:id', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const result = await adminDeleteTeam(req.params.id);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

// Admin-only: add a new player or assign an existing registered player to a team
teamsRouter.post('/:id/players', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const player = await adminAddPlayerToTeam(req.params.id, req.body || {});
    return res.status(201).json({ player });
  } catch (err) {
    return next(err);
  }
});

// Admin-only: remove a player from a team (back to free agent pool)
teamsRouter.delete('/:id/players/:playerId', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const player = await adminRemovePlayerFromTeam(req.params.id, req.params.playerId);
    return res.json({ player });
  } catch (err) {
    return next(err);
  }
});
