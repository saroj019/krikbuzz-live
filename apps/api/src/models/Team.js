import mongoose from 'mongoose';
import crypto from 'node:crypto';

const teamSchema = new mongoose.Schema(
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
    name_lower: {
      type: String,
      required: true,
      lowercase: true,
      trim: true
    },
    short_name: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 2,
      maxlength: 5
    },
    city: {
      type: String,
      default: '',
      trim: true,
      maxlength: 60
    },
    logo_color: {
      type: String,
      default: '#10b981',
      trim: true
    },
    created_by: {
      type: String,
      default: null
    },
    created_at: {
      type: String,
      default: () => new Date().toISOString()
    }
  },
  {
    collection: 'teams',
    versionKey: false
  }
);

teamSchema.index({ id: 1 }, { unique: true, name: 'uq_teams_id' });
teamSchema.index({ name_lower: 1 }, { unique: true, name: 'uq_teams_name_lower' });

export const Team = mongoose.models.Team || mongoose.model('Team', teamSchema);
