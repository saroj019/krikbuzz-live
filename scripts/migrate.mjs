import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { resolveDbName, syncMongooseIndexesAndSeed } from '../apps/api/src/db/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(rootDir, '.env') });

async function migrate() {
  const mongodbUri = process.env.MONGODB_URI;
  if (!mongodbUri) {
    console.error('Error: MONGODB_URI is required to sync Mongoose indexes and seed matches.');
    process.exit(1);
  }

  const dbName = resolveDbName(mongodbUri, process.env.MONGODB_DB_NAME);
  mongoose.set('strictQuery', true);
  await mongoose.connect(mongodbUri, {
    dbName,
    serverSelectionTimeoutMS: 8000
  });

  try {
    await syncMongooseIndexesAndSeed();
    console.log(`[migrate] Mongoose indexes & demo matches ready in "${dbName}".`);
  } finally {
    await mongoose.disconnect();
  }
}

migrate().catch((err) => {
  console.error('[migrate] Failed:', err.message);
  process.exit(1);
});
