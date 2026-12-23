import { config, RULES } from '../config.js';
import { bus } from '../ws/bus.js';

const LOCK_PREFIX = 'krikbuzz:sim-leader:';

// Lua scripts keep renew & release strictly atomic (never delete another instance's lock)
const RENEW_SCRIPT = `
  if redis.call("GET", KEYS[1]) == ARGV[1] then
    return redis.call("PEXPIRE", KEYS[1], ARGV[2])
  else
    return 0
  end
`;

const RELEASE_SCRIPT = `
  if redis.call("GET", KEYS[1]) == ARGV[1] then
    return redis.call("DEL", KEYS[1])
  else
    return 0
  end
`;

let holdingLocalLeadership = false;

/**
 * acquireSimLock(matchId, ttlMs):
 * Ensures only ONE API instance runs the ball simulator when scaled with Redis (G1).
 * Automatically renews the lock if already owned by this instance.
 * Falls back to `true` when running single-instance without Redis.
 */
export async function acquireSimLock(matchId, ttlMs = RULES.SIM_LEADER_TTL_MS) {
  const redis = bus.getRedisClient();
  if (!redis) {
    holdingLocalLeadership = true;
    return true;
  }

  const key = `${LOCK_PREFIX}${matchId}`;
  try {
    // Try acquiring fresh lock with NX + PX expiry
    const acquired = await redis.set(key, config.instanceId, 'PX', ttlMs, 'NX');
    if (acquired === 'OK') {
      holdingLocalLeadership = true;
      return true;
    }

    // Already exists — renew only if WE own it
    const renewed = await redis.eval(RENEW_SCRIPT, 1, key, config.instanceId, String(ttlMs));
    holdingLocalLeadership = Number(renewed) === 1;
    return holdingLocalLeadership;
  } catch (err) {
    console.warn('[leader] Redis lock check failed; skipping tick safely:', err.message);
    holdingLocalLeadership = false;
    return false;
  }
}

export async function releaseSimLock(matchId) {
  const redis = bus.getRedisClient();
  holdingLocalLeadership = false;
  if (!redis) return;

  const key = `${LOCK_PREFIX}${matchId}`;
  try {
    await redis.eval(RELEASE_SCRIPT, 1, key, config.instanceId);
  } catch {
    // Lock auto-expires via TTL
  }
}

export function isSimLeader() {
  return holdingLocalLeadership;
}
