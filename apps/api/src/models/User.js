import mongoose from 'mongoose';
import crypto from 'node:crypto';

const userSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      default: () => crypto.randomUUID()
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 60
    },
    password_hash: {
      type: String,
      required: true
    },
    role: {
      type: String,
      enum: ['fan', 'admin'],
      default: 'fan',
      required: true
    },
    created_at: {
      type: String,
      default: () => new Date().toISOString()
    }
  },
  {
    collection: 'users',
    versionKey: false
  }
);

userSchema.index({ email: 1 }, { unique: true, name: 'uq_users_email' });
userSchema.index({ id: 1 }, { unique: true, name: 'uq_users_id' });

export const User = mongoose.models.User || mongoose.model('User', userSchema);
