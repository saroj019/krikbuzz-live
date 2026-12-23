import webpush from 'web-push';
import { z } from 'zod';
import { config } from '../config.js';
import { getMemory, isMongo, stripId } from '../db/index.js';
import { PushSubscription } from '../models/index.js';

let vapidConfigured = false;
if (config.vapidPublicKey && config.vapidPrivateKey) {
  try {
    webpush.setVapidDetails(config.vapidSubject, config.vapidPublicKey, config.vapidPrivateKey);
    vapidConfigured = true;
  } catch (err) {
    console.warn('[push] Invalid VAPID keys; server Web Push disabled:', err.message);
  }
}

export function isPushEnabled() {
  return vapidConfigured;
}

const subscribeSchema = z.object({
  matchId: z.string().trim().min(1).default('demo'),
  subscription: z.object({
    endpoint: z.string().url(),
    keys: z.object({
      p256dh: z.string().min(1),
      auth: z.string().min(1)
    })
  })
});

export async function subscribePush(payload, userId = null) {
  const parsed = subscribeSchema.safeParse(payload);
  if (!parsed.success) {
    const err = new Error(parsed.error.issues[0]?.message || 'Invalid push subscription');
    err.status = 400;
    throw err;
  }

  const { matchId, subscription } = parsed.data;
  if (isMongo()) {
    const doc = await PushSubscription.findOneAndUpdate(
      { endpoint: subscription.endpoint },
      {
        $set: {
          match_id: matchId,
          user_id: userId,
          subscription
        },
        $setOnInsert: {
          created_at: new Date().toISOString()
        }
      },
      { upsert: true, new: true, lean: true }
    );
    return stripId(doc);
  }

  return getMemory().upsertPushSub({
    endpoint: subscription.endpoint,
    match_id: matchId,
    user_id: userId,
    subscription
  });
}

export async function unsubscribePush(endpoint) {
  if (!endpoint) return false;
  if (isMongo()) {
    const deleted = await PushSubscription.findOneAndDelete({ endpoint }).lean();
    return Boolean(deleted);
  }
  return getMemory().deletePushSub(endpoint);
}

/**
 * notifyWicket(matchId, ball):
 * Fires asynchronously after WS broadcast so push latency never delays the live feed.
 * Cleans up expired (404 / 410) push subscriptions automatically.
 */
export async function notifyWicket(matchId, ball) {
  if (!vapidConfigured || !ball?.wicket) return { sent: 0 };

  let subs = [];
  if (isMongo()) {
    subs = (await PushSubscription.find({ match_id: matchId }).lean()).map(stripId);
  } else {
    subs = getMemory().listPushSubs(matchId);
  }
  if (subs.length === 0) return { sent: 0 };

  const payload = JSON.stringify({
    title: `WICKET! ${ball.batting_team}`,
    body: `${ball.batter} is ${ball.wicket_type || 'out'} b ${ball.bowler} (${ball.over}.${ball.ball})`,
    matchId,
    url: `/?match=${encodeURIComponent(matchId)}`
  });

  let sent = 0;
  await Promise.all(
    subs.map(async (row) => {
      try {
        await webpush.sendNotification(row.subscription, payload);
        sent += 1;
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          await unsubscribePush(row.endpoint);
        }
      }
    })
  );

  return { sent };
}
