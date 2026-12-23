import { Router } from 'express';
import { requireAuth } from '../auth/middleware.js';
import { getMatchById } from '../matches/repo.js';
import { getLeaderboard, getUserPredictions } from './repo.js';
import { getNextPredictableOver } from './rules.js';
import { submitPrediction } from './service.js';

export const predictionsRouter = Router({ mergeParams: true });

// POST /api/matches/:id/predictions (Bearer required)
predictionsRouter.post('/predictions', requireAuth, async (req, res, next) => {
  try {
    const prediction = await submitPrediction({
      userId: req.user.id,
      matchId: req.params.id,
      payload: req.body
    });
    return res.status(201).json({ prediction });
  } catch (err) {
    return next(err);
  }
});

// GET /api/matches/:id/predictions/me (Bearer required)
predictionsRouter.get('/predictions/me', requireAuth, async (req, res, next) => {
  try {
    const match = await getMatchById(req.params.id);
    if (!match) {
      return res.status(404).json({ error: `Match "${req.params.id}" not found` });
    }
    const predictions = await getUserPredictions(req.params.id, req.user.id);
    const nextTarget = getNextPredictableOver(match);
    return res.json({ predictions, nextTarget });
  } catch (err) {
    return next(err);
  }
});

// GET /api/matches/:id/leaderboard (Public)
predictionsRouter.get('/leaderboard', async (req, res, next) => {
  try {
    const match = await getMatchById(req.params.id);
    if (!match) {
      return res.status(404).json({ error: `Match "${req.params.id}" not found` });
    }
    const leaderboard = await getLeaderboard(req.params.id);
    return res.json({ leaderboard });
  } catch (err) {
    return next(err);
  }
});
