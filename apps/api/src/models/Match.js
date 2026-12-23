import mongoose from 'mongoose';

const matchSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      trim: true
    },
    title: { type: String, required: true },
    team_a: { type: String, required: true },
    team_b: { type: String, required: true },
    team_a_id: { type: String, default: null },
    team_b_id: { type: String, default: null },
    team_a_short: { type: String, required: true, default: 'IND' },
    team_b_short: { type: String, required: true, default: 'AUS' },
    team_a_players: { type: [String], default: [] },
    team_b_players: { type: [String], default: [] },
    venue: { type: String, default: 'Wankhede Stadium, Mumbai' },
    format: { type: String, default: 'T20 (5-over demo loop)' },
    overs_per_innings: { type: Number, default: 5, min: 1 },
    mode: {
      type: String,
      enum: ['simulator', 'manual'],
      default: 'simulator'
    },
    status: {
      type: String,
      enum: ['upcoming', 'live', 'innings_break', 'completed'],
      default: 'live'
    },
    last_seq: { type: Number, default: 0, min: 0 },
    innings: { type: Number, default: 1, min: 1 },
    current_over: { type: Number, default: 1, min: 1 },
    over_started: { type: Boolean, default: false },
    state_json: { type: mongoose.Schema.Types.Mixed, default: {} },
    created_by: { type: String, default: null },
    created_at: { type: String, default: () => new Date().toISOString() },
    updated_at: { type: String, default: () => new Date().toISOString() }
  },
  {
    collection: 'matches',
    versionKey: false
  }
);

matchSchema.index({ id: 1 }, { unique: true, name: 'uq_matches_id' });

export const Match = mongoose.models.Match || mongoose.model('Match', matchSchema);
