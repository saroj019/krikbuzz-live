import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../config.js';
import { getMemory, isMongo, stripId } from '../db/index.js';
import { User } from '../models/index.js';

const BCRYPT_ROUNDS = 10;

export const signupSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60)
});

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required')
});

function toPublicUser(row) {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    createdAt: row.created_at
  };
}

function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

export function verifyToken(token) {
  return jwt.verify(token, config.jwtSecret);
}

/**
 * signup(): Validates input, hashes password with bcrypt, always creates a 'fan'.
 * (Role cannot be elevated via signup payload — admins are seeded server-side only.)
 */
export async function signup(payload) {
  const parsed = signupSchema.safeParse(payload);
  if (!parsed.success) {
    const err = new Error(parsed.error.issues[0]?.message || 'Invalid signup input');
    err.status = 400;
    throw err;
  }

  const email = parsed.data.email.toLowerCase();
  const { name, password } = parsed.data;
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  try {
    let userRow;
    if (isMongo()) {
      const created = await User.create({
        email,
        name,
        password_hash: passwordHash,
        role: 'fan',
        created_at: new Date().toISOString()
      });
      userRow = stripId(created);
    } else {
      userRow = getMemory().createUser({
        email,
        name,
        password_hash: passwordHash,
        role: 'fan'
      });
    }

    const user = toPublicUser(userRow);
    return { token: signToken(user), user };
  } catch (err) {
    if (err.code === 11000 || err.code === '23505') {
      const dupErr = new Error('An account with this email already exists');
      dupErr.status = 409;
      throw dupErr;
    }
    throw err;
  }
}

/**
 * login(): Checks password hash using bcrypt constant-time compare, returns signed JWT.
 */
export async function login(payload) {
  const parsed = loginSchema.safeParse(payload);
  if (!parsed.success) {
    const err = new Error(parsed.error.issues[0]?.message || 'Invalid login input');
    err.status = 400;
    throw err;
  }

  const email = parsed.data.email.toLowerCase();
  const { password } = parsed.data;

  let userRow = null;
  if (isMongo()) {
    userRow = stripId(await User.findOne({ email }).lean());
  } else {
    userRow = getMemory().findUserByEmail(email);
  }

  if (!userRow) {
    const err = new Error('Invalid email or password');
    err.status = 401;
    throw err;
  }

  const ok = await bcrypt.compare(password, userRow.password_hash);
  if (!ok) {
    const err = new Error('Invalid email or password');
    err.status = 401;
    throw err;
  }

  const user = toPublicUser(userRow);
  return { token: signToken(user), user };
}

export async function getUserById(id) {
  let row = null;
  if (isMongo()) {
    row = stripId(await User.findOne({ id }, { password_hash: 0 }).lean());
  } else {
    row = getMemory().findUserById(id);
  }
  return row ? toPublicUser(row) : null;
}
