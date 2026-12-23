import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { config } from '../config.js';
import {
  Ball,
  ChatMessage,
  Match,
  Player,
  Prediction,
  PushSubscription,
  SEED_MATCHES,
  Summary,
  Team,
  User
} from '../models/index.js';
import { createMemoryStore } from './memory.js';

let memory = null;

export function isMongo() {
  return config.dbDriver === 'mongodb';
}

export function getMemory() {
  if (!memory) {
    throw new Error('Memory store not initialized. Call initDb() first.');
  }
  return memory;
}

/** Remove Mongo's internal _id so API JSON stays clean & consistent. */
export function stripId(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const { _id, ...rest } = plain;
  void _id;
  return rest;
}

/**
 * Resolve DB name from explicit env var, URI path, or fallback 'krikbuzz_live'.
 */
export function resolveDbName(uri, explicitName) {
  if (explicitName) return explicitName;
  try {
    const parsed = new URL(uri);
    const pathname = parsed.pathname.replace(/^\//, '');
    if (pathname) return pathname;
  } catch {
    // Ignore malformed URL fallback
  }
  return 'krikbuzz_live';
}

/**
 * Ensures all Mongoose model indexes exist and seeds default matches idempotently.
 */
async function ensureModelIndexes(Model) {
  try {
    await Model.createIndexes();
  } catch (err) {
    // Ignore harmless name-only conflict when an equivalent index already exists in Atlas/Compass
    if (err.code === 85 || err.code === 86) {
      console.warn(`[db] Index warning for ${Model.modelName}: ${err.message}`);
      return;
    }
    throw err;
  }
}

export async function syncMongooseIndexesAndSeed() {
  await Promise.all([
    ensureModelIndexes(User),
    ensureModelIndexes(Match),
    ensureModelIndexes(Ball),
    ensureModelIndexes(Prediction),
    ensureModelIndexes(ChatMessage),
    ensureModelIndexes(Summary),
    ensureModelIndexes(Team),
    ensureModelIndexes(Player),
    ensureModelIndexes(PushSubscription)
  ]);

  const now = new Date().toISOString();
  for (const m of SEED_MATCHES) {
    await Match.updateOne(
      { id: m.id },
      {
        $setOnInsert: {
          ...m,
          created_at: now,
          updated_at: now
        }
      },
      { upsert: true }
    );
  }
}

export async function initDb() {
  if (isMongo()) {
    const dbName = resolveDbName(config.mongodbUri, config.mongodbDbName);

    mongoose.set('strictQuery', true);
    await mongoose.connect(config.mongodbUri, {
      dbName,
      maxPoolSize: 20,
      serverSelectionTimeoutMS: 8000
    });

    await syncMongooseIndexesAndSeed();

    // Sync admin account from env vars (never hardcoded)
    if (config.adminEmail && config.adminPassword) {
      const hash = await bcrypt.hash(config.adminPassword, 10);
      await User.updateOne(
        { email: config.adminEmail },
        {
          $set: {
            name: config.adminName,
            password_hash: hash,
            role: 'admin'
          },
          $setOnInsert: {
            id: crypto.randomUUID(),
            email: config.adminEmail,
            created_at: new Date().toISOString()
          }
        },
        { upsert: true }
      );
      console.log(`[db] Admin synced from env: ${config.adminEmail}`);
    }

    console.log(`[db] Connected to MongoDB via Mongoose (db="${dbName}").`);
    return { driver: 'mongodb', dbName };
  }

  // Zero-setup local development / test store
  memory = createMemoryStore();
  if (config.adminEmail && config.adminPassword) {
    const hash = await bcrypt.hash(config.adminPassword, 10);
    memory.upsertAdmin({
      email: config.adminEmail,
      name: config.adminName,
      password_hash: hash
    });
    console.log(`[db] Memory admin synced from env: ${config.adminEmail}`);
  }
  console.log('[db] Running with in-memory dev store (set DB_DRIVER=mongodb for MongoDB Compass).');
  return { driver: 'memory' };
}

export async function closeDb() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  memory = null;
}
