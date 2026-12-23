import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { resolveDbName } from '../apps/api/src/db/index.js';
import { User } from '../apps/api/src/models/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(rootDir, '.env') });

export async function seedAdmin() {
  const mongodbUri = process.env.MONGODB_URI;
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  const adminName = (process.env.ADMIN_NAME || 'Match Admin').trim();

  if (!mongodbUri) {
    throw new Error('MONGODB_URI is required to seed admin.');
  }
  if (!adminEmail || !adminPassword) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD env vars are required (no passwords in repo!).');
  }
  if (adminPassword.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters long.');
  }

  const dbName = resolveDbName(mongodbUri, process.env.MONGODB_DB_NAME);
  mongoose.set('strictQuery', true);
  await mongoose.connect(mongodbUri, {
    dbName,
    serverSelectionTimeoutMS: 8000
  });

  try {
    const passwordHash = await bcrypt.hash(adminPassword, 10);

    await User.updateOne(
      { email: adminEmail },
      {
        $set: {
          name: adminName,
          password_hash: passwordHash,
          role: 'admin'
        },
        $setOnInsert: {
          id: crypto.randomUUID(),
          email: adminEmail,
          created_at: new Date().toISOString()
        }
      },
      { upsert: true }
    );

    const admin = await User.findOne({ email: adminEmail }, { _id: 0, password_hash: 0 }).lean();
    console.log(`[seed] Admin ready in "${dbName}": ${admin.email} (role=${admin.role})`);
    return admin;
  } finally {
    await mongoose.disconnect();
  }
}

const isDirectRun = process.argv[1] === fileURLToPath(import.meta.url);
if (isDirectRun) {
  seedAdmin().catch((err) => {
    console.error('[seed] Failed:', err.message);
    process.exit(1);
  });
}
