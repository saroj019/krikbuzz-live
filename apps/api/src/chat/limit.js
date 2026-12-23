import crypto from 'node:crypto';
import { RULES } from '../config.js';
import { bus } from '../ws/bus.js';

// Local fallback sliding-window timestamps per userId (used when Redis is not enabled)
const windows = new Map();

/**
 * checkRateLimit(userId, now):
 * Synchronous in-memory sliding window (5 messages per 10 seconds per user).
 */
export function checkRateLimit(userId, now = Date.now()) {
  const windowMs = RULES.CHAT_WINDOW_MS;
  const maxMsgs = RULES.CHAT_MAX_MESSAGES;

  const history = (windows.get(userId) || []).filter((ts) => now - ts < windowMs);

  if (history.length >= maxMsgs) {
    const oldest = history[0];
    const retryAfterMs = Math.max(250, windowMs - (now - oldest));
    windows.set(userId, history);
    return { allowed: false, remaining: 0, retryAfterMs };
  }

  history.push(now);
  windows.set(userId, history);
  return { allowed: true, remaining: maxMsgs - history.length, retryAfterMs: 0 };
}

/**
 * checkRateLimitAsync(userId, now):
 * Uses Redis sorted sets (shared across ALL API instances for G1) when Redis is connected;
 * transparently falls back to in-memory checkRateLimit() otherwise.
 */
export async function checkRateLimitAsync(userId, now = Date.now()) {
  const redis = bus.getRedisClient();
  if (!redis) {
    return checkRateLimit(userId, now);
  }

  const windowMs = RULES.CHAT_WINDOW_MS;
  const maxMsgs = RULES.CHAT_MAX_MESSAGES;
  const key = `krikbuzz:rl:chat:${userId}`;
  const cutoff = now - windowMs;

  try {
    await redis.zremrangebyscore(key, 0, cutoff);
    const count = await redis.zcard(key);

    if (count >= maxMsgs) {
      const oldest = await redis.zrange(key, 0, 0, 'WITHSCORES');
      const oldestTs = oldest.length >= 2 ? Number(oldest[1]) : now;
      const retryAfterMs = Math.max(250, windowMs - (now - oldestTs));
      return { allowed: false, remaining: 0, retryAfterMs };
    }

    const member = `${now}-${crypto.randomUUID().slice(0, 6)}`;
    await redis.multi().zadd(key, now, member).pexpire(key, windowMs + 1000).exec();
    return { allowed: true, remaining: Math.max(0, maxMsgs - count - 1), retryAfterMs: 0 };
  } catch (err) {
    console.warn('[chat-limit] Redis error, falling back to local limiter:', err.message);
    return checkRateLimit(userId, now);
  }
}

export function resetRateLimits() {
  windows.clear();
}
