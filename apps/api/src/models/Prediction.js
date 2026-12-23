import mongoose from 'mongoose';
import crypto from 'node:crypto';

const predictionSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
      default: () => crypto.randomUUID()
    },
    user_id: { type: String, required: true, index: true },
    match_id: { type: String, required: true, index: true },
    innings: { type: Number, required: true, min: 1 },
    over: { type: Number, required: true, min: 1 },
    bucket: {
      type: String,
      enum: ['0-5', '6-10', '11+'],
      required: true
    },
    points: { type: Number, default: null },
    scored: { type: Boolean, default: false },
    actual_runs: { type: Number, default: null },
    created_at: { type: String, default: () => new Date().toISOString() },
    scored_at: { type: String, default: null }
  },
  {
    collection: 'predictions',
    versionKey: false
  }
);

// DB-level guarantee: one prediction per fan per over per match
predictionSchema.index(
  { user_id: 1, match_id: 1, innings: 1, over: 1 },
  { unique: true, name: 'uq_predictions_user_match_innings_over' }
);
predictionSchema.index(
  { match_id: 1, innings: 1, over: 1 },
  { name: 'idx_predictions_match_innings_over' }
);

export const Prediction =
  mongoose.models.Prediction || mongoose.model('Prediction', predictionSchema);
