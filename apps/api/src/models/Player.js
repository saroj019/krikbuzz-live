import mongoose from 'mongoose';
import crypto from 'node:crypto';

const playerSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      default: () => crypto.randomUUID()
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 60
    },
    user_id: {
      type: String,
      default: null
    },
    team_id: {
      type: String,
      default: null,
      index: true
    },
    team_name: {
      type: String,
      default: null
    },
    role: {
      type: String,
      enum: ['batter', 'bowler', 'all-rounder', 'wicket-keeper'],
      default: 'batter',
      required: true
    },
    batting_style: {
      type: String,
      enum: ['right-hand', 'left-hand'],
      default: 'right-hand'
    },
    bowling_style: {
      type: String,
      default: '',
      trim: true,
      maxlength: 40
    },
    jersey_number: {
      type: Number,
      default: null,
      min: 0,
      max: 999
    },
    bio: {
      type: String,
      default: '',
      trim: true,
      maxlength: 200
    },
    status: {
      type: String,
      enum: ['active', 'free_agent'],
      default: 'free_agent'
    },
    created_at: {
      type: String,
      default: () => new Date().toISOString()
    },
    updated_at: {
      type: String,
      default: () => new Date().toISOString()
    }
  },
  {
    collection: 'players',
    versionKey: false
  }
);

playerSchema.index({ id: 1 }, { unique: true, name: 'uq_players_id' });
// Each logged-in user can register at most one player profile linked to their account
playerSchema.index(
  { user_id: 1 },
  {
    unique: true,
    partialFilterExpression: { user_id: { $type: 'string' } },
    name: 'uq_players_user_id'
  }
);

export const Player = mongoose.models.Player || mongoose.model('Player', playerSchema);
