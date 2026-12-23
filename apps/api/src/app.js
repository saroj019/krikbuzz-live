import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { authRouter } from './auth/routes.js';
import { matchesRouter } from './matches/routes.js';
import { teamsRouter } from './teams/routes.js';
import { playersRouter } from './players/routes.js';
import { pushRouter } from './push/routes.js';
import { bus } from './ws/bus.js';
import { isSimLeader } from './sim/leader.js';
import { predictionsRouter } from './predictions/routes.js';
import { chatRouter } from './chat/routes.js';
import { aiRouter } from './ai/routes.js';

export function createApp() {
  const app = express();

  const allowedOrigins = config.corsOrigin === '*'
    ? true
    : config.corsOrigin.split(',').map((o) => o.trim());

  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true
    })
  );
  app.use(express.json({ limit: '100kb' }));

  // Required contract: GET /api/health -> { "status": "ok" }
  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  // Instance diagnostics (helpful for G1 multi-instance verification)
  app.get('/api/status', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      instanceId: config.instanceId,
      busMode: bus.getMode(),
      simulatorLeader: isSimLeader(),
      aiProvider: config.aiProvider
    });
  });

  // Feature routers
  app.use('/api/auth', authRouter);
  app.use('/api/teams', teamsRouter);
  app.use('/api/players', playersRouter);
  app.use('/api/push', pushRouter);
  app.use('/api/matches', matchesRouter);
  app.use('/api/matches/:id', predictionsRouter);
  app.use('/api/matches/:id', chatRouter);
  app.use('/api/matches/:id', aiRouter);

  // 404 handler
  app.use((req, res) => {
    res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
  });

  // Global error handler
  app.use((err, _req, res, _next) => {
    const status = err.status || 500;
    if (status >= 500) {
      console.error('[api] Server error:', err);
    }
    const payload = {
      error: status >= 500 ? 'Internal server error' : err.message
    };
    if (err.retryAfterMs) {
      res.set('Retry-After', String(Math.ceil(err.retryAfterMs / 1000)));
      payload.retryAfterMs = err.retryAfterMs;
    }
    res.status(status).json(payload);
  });

  return app;
}
