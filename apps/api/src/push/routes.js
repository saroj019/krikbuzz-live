import { Router } from 'express';
import { optionalAuth } from '../auth/middleware.js';
import { config } from '../config.js';
import { isPushEnabled, subscribePush, unsubscribePush } from './service.js';

export const pushRouter = Router();

pushRouter.get('/vapid-key', (_req, res) => {
  return res.json({
    enabled: isPushEnabled(),
    publicKey: isPushEnabled() ? config.vapidPublicKey : null
  });
});

pushRouter.post('/subscribe', optionalAuth, async (req, res, next) => {
  try {
    const saved = await subscribePush(req.body || {}, req.user?.id || null);
    return res.status(201).json({
      subscribed: true,
      enabled: isPushEnabled(),
      id: saved.id
    });
  } catch (err) {
    return next(err);
  }
});

pushRouter.post('/unsubscribe', async (req, res, next) => {
  try {
    const deleted = await unsubscribePush(req.body?.endpoint);
    return res.json({ unsubscribed: deleted });
  } catch (err) {
    return next(err);
  }
});
