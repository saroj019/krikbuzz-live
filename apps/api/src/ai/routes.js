import { Router } from 'express';
import { requireAuth } from '../auth/middleware.js';
import { getMatchById } from '../matches/repo.js';
import { askMatch } from './ask.js';

export const aiRouter = Router({ mergeParams: true });

// POST /api/matches/:id/ask (Bearer required) -> { answer, intent, grounded }
aiRouter.post('/ask', requireAuth, async (req, res, next) => {
  try {
    const match = await getMatchById(req.params.id);
    if (!match) {
      return res.status(404).json({ error: `Match "${req.params.id}" not found` });
    }
    const result = await askMatch(req.params.id, req.body?.question);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});
