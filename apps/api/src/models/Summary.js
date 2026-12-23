import mongoose from 'mongoose';
import crypto from 'node:crypto';

const summarySchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
      default: () => crypto.randomUUID()
    },
    match_id: { type: String, required: true },
    innings: { type: Number, required: true, min: 1 },
    text: { type: String, required: true },
    highlights: { type: [String], default: [] },
    created_at: { type: String, default: () => new Date().toISOString() }
  },
  {
    collection: 'summaries',
    versionKey: false
  }
);

summarySchema.index(
  { match_id: 1, innings: 1 },
  { unique: true, name: 'uq_summaries_match_innings' }
);

export const Summary = mongoose.models.Summary || mongoose.model('Summary', summarySchema);
