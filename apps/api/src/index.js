import http from 'node:http';
import { config, validateConfig } from './config.js';
import { closeDb, initDb } from './db/index.js';
import { createApp } from './app.js';
import { attachWsHub } from './ws/hub.js';
import { bus } from './ws/bus.js';
import { startSimulator, stopSimulator } from './sim/loop.js';

async function main() {
  validateConfig();
  const dbInfo = await initDb();
  const busInfo = await bus.init();

  const app = createApp();
  const server = http.createServer(app);
  attachWsHub(server);

  server.listen(config.port, () => {
    console.log(
      `[krikbuzz-api] Listening on http://localhost:${config.port} (instance=${config.instanceId}, db=${dbInfo.driver}, bus=${busInfo.mode}, ws=/ws, ai=${config.aiProvider})`
    );
    if (config.simAutoStart) {
      startSimulator(config.demoMatchId, config.simIntervalMs);
    }
  });

  const shutdown = async () => {
    console.log('\n[krikbuzz-api] Shutting down gracefully...');
    stopSimulator(config.demoMatchId);
    server.close(async () => {
      await bus.close();
      await closeDb();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[krikbuzz-api] Fatal startup error:', err);
  process.exit(1);
});
