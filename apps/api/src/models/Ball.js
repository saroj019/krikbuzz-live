import mongoose from 'mongoose';
import crypto from 'node:crypto';

const ballSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      default: () => crypto.randomUUID()
    },
    match_id: { type: String, required: true, index: true },
    seq: { type: Number, required: true, min: 1 },
    innings: { type: Number, required: true, min: 1 },
    over: { type: Number, required: true, min: 1 },
    ball: { type: Number, required: true, min: 0 },
    legal: { type: Boolean, required: true, default: true },
    runs: { type: Number, required: true, default: 0, min: 0 },
    runs_off_bat: { type: Number, default: 0, min: 0 },
    extras: { type: Number, default: 0, min: 0 },
    extra_type: {
      type: String,
      enum: ['wide', 'noball', 'bye', 'legbye', null],
      default: null
    },
    wicket: { type: Boolean, default: false },
    wicket_type: { type: String, default: null },
    batter: { type: String, required: true },
    non_striker: { type: String, default: '' },
    bowler: { type: String, required: true },
    batting_team: { type: String, required: true },
    bowling_team: { type: String, required: true },
    event_label: { type: String, required: true, default: '0' },
    commentary: { type: String, default: null },
    created_at: { type: String, default: () => new Date().toISOString() }
  },
  {
    collection: 'balls',
    versionKey: false
  }
);

// Guarantees strict per-match monotonic sequence with zero duplicates
ballSchema.index({ match_id: 1, seq: 1 }, { unique: true, name: 'uq_balls_match_seq' });
ballSchema.index(
  { match_id: 1, innings: 1, over: 1 },
  { name: 'idx_balls_match_innings_over' }
);

export const Ball = mongoose.models.Ball || mongoose.model('Ball', ballSchema);
