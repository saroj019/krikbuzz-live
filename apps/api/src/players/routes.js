import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/middleware.js';
import {
  adminCreatePlayer,
  adminUpdatePlayer,
  getAllPlayers,
  getMyPlayerProfile,
  registerUserAsPlayer,
  updateMyPlayerProfile
} from './service.js';

export const playersRouter = Router();

// Public: browse all registered players (filterable by teamId, role, status)
playersRouter.get('/', async (req, res, next) => {
  try {
    const players = await getAllPlayers(req.query);
    return res.json({ players });
  } catch (err) {
    return next(err);
  }
});

// Bearer: logged-in user fetches their own player profile
playersRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const player = await getMyPlayerProfile(req.user.id);
    return res.json({ player });
  } catch (err) {
    return next(err);
  }
});

// Bearer: logged-in user registers themselves as a player
playersRouter.post('/register', requireAuth, async (req, res, next) => {
  try {
    const player = await registerUserAsPlayer(req.user, req.body || {});
    return res.status(201).json({ player });
  } catch (err) {
    return next(err);
  }
});

// Bearer: logged-in user updates their own player profile
playersRouter.put('/me', requireAuth, async (req, res, next) => {
  try {
    const player = await updateMyPlayerProfile(req.user.id, req.body || {});
    return res.json({ player });
  } catch (err) {
    return next(err);
  }
});

// Admin-only: create player directly
playersRouter.post('/', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const player = await adminCreatePlayer(req.body || {});
    return res.status(201).json({ player });
  } catch (err) {
    return next(err);
  }
});

// Admin-only: assign/update player team, role, or details
playersRouter.patch('/:id', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const player = await adminUpdatePlayer(req.params.id, req.body || {});
    return res.json({ player });
  } catch (err) {
    return next(err);
  }
});
