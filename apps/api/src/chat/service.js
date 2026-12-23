import { z } from 'zod';
import { RULES } from '../config.js';
import { getMatchById } from '../matches/repo.js';
import { checkRateLimitAsync } from './limit.js';
import { moderate } from '../ai/moderate.js';
import { saveMessage } from './repo.js';
import { bus } from '../ws/bus.js';

const messageSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(RULES.CHAT_MAX_LENGTH, `Message must be ${RULES.CHAT_MAX_LENGTH} characters or less`)
});

/**
 * postMessage(): Strict order required by M5:
 * Auth (route middleware) -> validate -> rate limit (429) -> moderate (422) -> save -> broadcast.
 */
export async function postMessage({ matchId, user, payload }) {
  const match = await getMatchById(matchId);
  if (!match) {
    const err = new Error(`Match "${matchId}" not found`);
    err.status = 404;
    throw err;
  }

  const parsed = messageSchema.safeParse(payload);
  if (!parsed.success) {
    const err = new Error(parsed.error.issues[0]?.message || 'Invalid chat message');
    err.status = 400;
    throw err;
  }

  const { text } = parsed.data;

  // 1. Sliding window rate limit (shared via Redis when configured; 5 / 10s -> 429)
  const limit = await checkRateLimitAsync(user.id);
  if (!limit.allowed) {
    const err = new Error('Rate limit exceeded: max 5 messages per 10 seconds.');
    err.status = 429;
    err.retryAfterMs = limit.retryAfterMs;
    throw err;
  }

  // 2. Moderation: fast blocklist + LLM check -> 422 Unprocessable Entity
  const verdict = await moderate(text);
  if (!verdict.allowed) {
    const err = new Error(verdict.reason || 'Message blocked by moderation guidelines.');
    err.status = 422;
    throw err;
  }

  // 3. Persist approved message only
  const saved = await saveMessage({
    matchId,
    userId: user.id,
    userName: user.name,
    text
  });

  // 4. Broadcast live to match room
  bus.publish(matchId, {
    type: 'chat',
    matchId,
    message: saved
  });

  return saved;
}
