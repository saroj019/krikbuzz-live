import { Router } from 'express';
import { requireAuth } from '../auth/middleware.js';
import { getMatchById } from '../matches/repo.js';
import { listRecentMessages } from './repo.js';
import { postMessage } from './service.js';

export const chatRouter = Router({ mergeParams: true });

chatRouter.get('/chat', async (req, res, next) => {
  try {
    const match = await getMatchById(req.params.id);
    if (!match) {
      return res.status(404).json({ error: `Match "${req.params.id}" not found` });
    }
    const messages = await listRecentMessages(req.params.id, 60);
    return res.json({ messages });
  } catch (err) {
    return next(err);
  }
});

chatRouter.post('/chat', requireAuth, async (req, res, next) => {
  try {
    const message = await postMessage({
      matchId: req.params.id,
      user: req.user,
      payload: req.body
    });
    return res.status(201).json({ message });
  } catch (err) {
    return next(err);
  }
});
