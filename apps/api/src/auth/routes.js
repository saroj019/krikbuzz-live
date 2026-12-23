import { Router } from 'express';
import { getUserById, login, signup } from './service.js';
import { requireAuth } from './middleware.js';

export const authRouter = Router();

authRouter.post('/signup', async (req, res, next) => {
  try {
    const result = await signup(req.body);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const result = await login(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await getUserById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.json({ user });
  } catch (err) {
    return next(err);
  }
});
