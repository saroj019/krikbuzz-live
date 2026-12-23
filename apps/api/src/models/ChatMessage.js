import mongoose from 'mongoose';
import crypto from 'node:crypto';

const chatMessageSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
      default: () => crypto.randomUUID()
    },
    match_id: { type: String, required: true, index: true },
    user_id: { type: String, required: true },
    user_name: { type: String, required: true },
    text: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 500
    },
    created_at: { type: String, default: () => new Date().toISOString() }
  },
  {
    collection: 'chat_messages',
    versionKey: false
  }
);

chatMessageSchema.index(
  { match_id: 1, created_at: -1 },
  { name: 'idx_chat_match_created' }
);

export const ChatMessage =
  mongoose.models.ChatMessage || mongoose.model('ChatMessage', chatMessageSchema);
