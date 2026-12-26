import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/middleware.js';
import { getBallsSince, getLatestBalls, getMatchById } from './repo.js';
import { getMatchSnapshot, listMatches } from './service.js';
import { createNewMatch, recordManualBall, simulate, updateMatchStatus } from './admin.js';

export const matchesRouter = Router();

matchesRouter.get('/', async (_req, res, next) => {
  try {
    const matches = await listMatches();
    return res.json({ matches });
  } catch (err) {
    return next(err);
  }
});

// Admin-only: start a brand new match
matchesRouter.post('/', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const match = await createNewMatch(req.body || {}, req.user.id);
    return res.status(201).json({ match });
  } catch (err) {
    return next(err);
  }
});

matchesRouter.get('/:id', async (req, res, next) => {
  try {
    const snapshot = await getMatchSnapshot(req.params.id);
    if (!snapshot) {
      return res.status(404).json({ error: `Match "${req.params.id}" not found` });
    }
    return res.json(snapshot);
  } catch (err) {
    return next(err);
  }
});

matchesRouter.get('/:id/balls', async (req, res, next) => {
  try {
    const match = await getMatchById(req.params.id);
    if (!match) {
      return res.status(404).json({ error: `Match "${req.params.id}" not found` });
    }
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : 500;
    if (Number.isNaN(limit) || limit < 1) {
      return res.status(400).json({ error: 'Query param "limit" must be a positive integer.' });
    }

    const useTail = req.query.tail === '1' || req.query.tail === 'true';
    if (useTail) {
      const balls = await getLatestBalls(req.params.id, limit);
      return res.json({ balls, lastSeq: match.last_seq });
    }

    const since = req.query.since !== undefined ? Number(req.query.since) : 0;
    if (Number.isNaN(since) || since < 0) {
      return res.status(400).json({ error: 'Query param "since" must be a non-negative integer.' });
    }
    let balls = await getBallsSince(req.params.id, since, limit);
    if (req.query.limit === undefined) {
      let page = balls;
      while (page.length === 500) {
        page = await getBallsSince(req.params.id, page.at(-1).seq, 500);
        if (page.length > 0) {
          balls = balls.concat(page);
        }
      }
    }
    return res.json({ balls, lastSeq: match.last_seq });
  } catch (err) {
    return next(err);
  }
});

// Admin-only simulation endpoint (M1 contract: 401 no token, 403 fan)
matchesRouter.post('/:id/simulate', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const result = await simulate(req.params.id, req.body || {});
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
});

// Admin-only manual live score update
matchesRouter.post('/:id/manual-ball', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const result = await recordManualBall(req.params.id, req.body || {});
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
});

// Admin-only match status / mode update
matchesRouter.patch('/:id/status', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    const match = await updateMatchStatus(req.params.id, req.body || {});
    return res.json({ match });
  } catch (err) {
    return next(err);
  }
});
