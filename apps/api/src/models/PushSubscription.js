import mongoose from 'mongoose';
import crypto from 'node:crypto';

const pushSubscriptionSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      default: () => crypto.randomUUID()
    },
    endpoint: {
      type: String,
      required: true
    },
    match_id: {
      type: String,
      default: 'demo'
    },
    user_id: {
      type: String,
      default: null
    },
    subscription: {
      type: mongoose.Schema.Types.Mixed,
      required: true
    },
    created_at: {
      type: String,
      default: () => new Date().toISOString()
    }
  },
  {
    collection: 'push_subscriptions',
    versionKey: false
  }
);

pushSubscriptionSchema.index({ endpoint: 1 }, { unique: true, name: 'uq_push_endpoint' });
pushSubscriptionSchema.index({ match_id: 1 }, { name: 'idx_push_match_id' });

export const PushSubscription =
  mongoose.models.PushSubscription ||
  mongoose.model('PushSubscription', pushSubscriptionSchema);
