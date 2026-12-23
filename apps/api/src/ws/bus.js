import { EventEmitter } from 'node:events';
import Redis from 'ioredis';
import { config } from '../config.js';

const CHANNEL_PREFIX = 'krikbuzz:match:';

/**
 * Pub/Sub Bus (G1: Scales WebSocket hub across multiple API instances via Redis).
 *
 * - When REDIS_URL is configured and reachable, publish() writes to Redis Pub/Sub
 *   and subscribe() listens on the Redis subscriber connection so EVERY instance's
 *   WebSocket hub fans out every ball, commentary, chat, leaderboard, and summary event.
 * - When REDIS_URL is unset or Redis is unreachable, it transparently falls back to
 *   an in-process EventEmitter so single-instance dev & tests always work smoothly.
 */
class MatchBus extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(200);
    this.pubClient = null;
    this.subClient = null;
    this.redisReady = false;
    this.subscribedChannels = new Set();
  }

  getRedisClient() {
    return this.redisReady ? this.pubClient : null;
  }

  getMode() {
    return this.redisReady ? 'redis' : 'local';
  }

  async init() {
    if (!config.redisUrl) {
      return { mode: 'local' };
    }

    try {
      const opts = {
        maxRetriesPerRequest: 2,
        enableOfflineQueue: false,
        lazyConnect: true,
        connectTimeout: 4000
      };

      const pub = new Redis(config.redisUrl, opts);
      const sub = new Redis(config.redisUrl, opts);

      pub.on('error', (err) => {
        if (this.redisReady) {
          console.warn('[bus] Redis pub error (falling back if disconnected):', err.message);
        }
      });
      sub.on('error', (err) => {
        if (this.redisReady) {
          console.warn('[bus] Redis sub error:', err.message);
        }
      });

      await Promise.all([pub.connect(), sub.connect()]);

      sub.on('message', (channel, raw) => {
        if (!channel.startsWith(CHANNEL_PREFIX)) return;
        const matchId = channel.slice(CHANNEL_PREFIX.length);
        try {
          const payload = JSON.parse(raw);
          this.emit(`match:${matchId}`, payload);
        } catch {
          // Ignore malformed pub/sub message
        }
      });

      this.pubClient = pub;
      this.subClient = sub;
      this.redisReady = true;

      // Subscribe any channels registered prior to Redis init
      for (const matchId of this.subscribedChannels) {
        await this.subClient.subscribe(`${CHANNEL_PREFIX}${matchId}`);
      }

      console.log(`[bus] Redis Pub/Sub connected (instance=${config.instanceId}).`);
      return { mode: 'redis' };
    } catch (err) {
      console.warn(`[bus] Redis unavailable (${err.message}); using local EventEmitter bus.`);
      this.redisReady = false;
      return { mode: 'local', error: err.message };
    }
  }

  publish(matchId, payload) {
    if (this.redisReady && this.pubClient) {
      const channel = `${CHANNEL_PREFIX}${matchId}`;
      this.pubClient.publish(channel, JSON.stringify(payload)).catch((err) => {
        console.warn('[bus] Redis publish failed, delivering locally:', err.message);
        this.emit(`match:${matchId}`, payload);
      });
      return;
    }
    this.emit(`match:${matchId}`, payload);
  }

  subscribe(matchId, handler) {
    const localKey = `match:${matchId}`;
    this.on(localKey, handler);
    this.subscribedChannels.add(matchId);

    if (this.redisReady && this.subClient && this.listenerCount(localKey) === 1) {
      this.subClient.subscribe(`${CHANNEL_PREFIX}${matchId}`).catch((err) => {
        console.warn('[bus] Redis subscribe failed:', err.message);
      });
    }

    return () => {
      this.off(localKey, handler);
      if (this.listenerCount(localKey) === 0) {
        this.subscribedChannels.delete(matchId);
        if (this.redisReady && this.subClient) {
          this.subClient.unsubscribe(`${CHANNEL_PREFIX}${matchId}`).catch(() => {});
        }
      }
    };
  }

  async close() {
    this.redisReady = false;
    const tasks = [];
    if (this.pubClient) tasks.push(this.pubClient.quit().catch(() => {}));
    if (this.subClient) tasks.push(this.subClient.quit().catch(() => {}));
    await Promise.all(tasks);
    this.pubClient = null;
    this.subClient = null;
  }
}

export const bus = new MatchBus();
