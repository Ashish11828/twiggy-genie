import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb, hashPassword, verifyPassword } from '../db/database.js';
import type { Diet, User } from '../types.js';
import { getCityGeo, normalizeCity } from './geo.js';
import { normalizeAllergens, normalizeDiet } from './guardrails.js';

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  diet: string;
  allergens_json: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  budget: number;
  created_at: string;
}

function rowToUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    diet: normalizeDiet(row.diet),
    allergens: normalizeAllergens(JSON.parse(row.allergens_json || '[]')),
    city: row.city,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    budget: row.budget,
    created_at: row.created_at,
  };
}

function issueToken(userId: string): string {
  const db = getDb();
  const token = `twg_${crypto.randomBytes(28).toString('hex')}`;
  const now = new Date();
  const expires = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 30); // 30 days
  db.prepare(
    'INSERT INTO auth_tokens (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'
  ).run(token, userId, now.toISOString(), expires.toISOString());
  return token;
}

export interface SignupInput {
  email: string;
  password: string;
  name: string;
  diet?: string;
  allergens?: string[];
  city?: string;
  address?: string;
  budget?: number;
}

export function signupUser(input: SignupInput): { user: User; token: string } {
  const db = getDb();
  const email = input.email.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    throw new Error('Valid email is required');
  }
  if (!input.password || input.password.length < 4) {
    throw new Error('Password must be at least 4 characters');
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    throw new Error('An account with this email already exists');
  }

  const city = normalizeCity(input.city);
  const geo = getCityGeo(city);
  const diet: Diet = normalizeDiet(input.diet ?? 'veg');
  const allergens = normalizeAllergens(input.allergens ?? []);
  const budget = Math.max(50, Math.round(Number(input.budget) || 500));
  const address = input.address?.trim() || geo.defaultAddress;
  const userId = `U_${crypto.randomBytes(8).toString('hex')}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (id, email, password_hash, name, diet, allergens_json, city, address, lat, lng, budget, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    userId,
    email,
    hashPassword(input.password),
    input.name?.trim() || email.split('@')[0],
    diet,
    JSON.stringify(allergens),
    city,
    address,
    geo.lat,
    geo.lng,
    budget,
    now
  );

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow;
  return { user: rowToUser(row), token: issueToken(userId) };
}

export function loginUser(email: string, password: string): { user: User; token: string } {
  const db = getDb();
  const normEmail = email.trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(normEmail) as
    | UserRow
    | undefined;
  if (!row || !verifyPassword(password, row.password_hash)) {
    throw new Error('Invalid email or password');
  }
  return { user: rowToUser(row), token: issueToken(row.id) };
}

export interface EvalProfileInput {
  diet?: string;
  allergens?: string[];
  city?: string;
  budget?: number;
  name?: string;
  address?: string;
  lat?: number;
  lng?: number;
}

/**
 * Required contract: POST /api/eval/token
 * Creates a fresh isolated user with the requested profile and returns a bearer token.
 */
export function createEvalUser(profile: EvalProfileInput): { user: User; token: string } {
  const db = getDb();
  const suffix = crypto.randomBytes(8).toString('hex');
  const userId = `U_EVAL_${suffix}`;
  const email = `eval_${suffix}@eval.twiggy.local`;
  const city = normalizeCity(profile.city ?? 'Bengaluru');
  const geo = getCityGeo(city);
  const diet = normalizeDiet(profile.diet ?? 'nonveg');
  const allergens = normalizeAllergens(profile.allergens ?? []);
  const budget = Math.max(50, Math.round(Number(profile.budget) || 500));
  const address = profile.address?.trim() || geo.defaultAddress;
  const lat = typeof profile.lat === 'number' && Number.isFinite(profile.lat) ? profile.lat : geo.lat;
  const lng = typeof profile.lng === 'number' && Number.isFinite(profile.lng) ? profile.lng : geo.lng;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (id, email, password_hash, name, diet, allergens_json, city, address, lat, lng, budget, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    userId,
    email,
    hashPassword(crypto.randomBytes(16).toString('hex')),
    profile.name?.trim() || `Eval User (${city})`,
    diet,
    JSON.stringify(allergens),
    city,
    address,
    lat,
    lng,
    budget,
    now
  );

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow;
  return { user: rowToUser(row), token: issueToken(userId) };
}

export function getUserByToken(token: string): User | null {
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare(`
      SELECT u.* FROM auth_tokens t
      JOIN users u ON u.id = t.user_id
      WHERE t.token = ? AND t.expires_at > ?
    `)
    .get(token, new Date().toISOString()) as UserRow | undefined;
  return row ? rowToUser(row) : null;
}

export function getUserById(userId: string): User | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;
  return row ? rowToUser(row) : null;
}

export function updateUserProfile(
  userId: string,
  patch: {
    name?: string;
    diet?: string;
    allergens?: string[];
    city?: string;
    address?: string;
    budget?: number;
  }
): User {
  const db = getDb();
  const existing = getUserById(userId);
  if (!existing) throw new Error('User not found');

  const city = patch.city ? normalizeCity(patch.city) : existing.city;
  const geo = getCityGeo(city);
  const cityChanged = city !== existing.city;
  const address =
    patch.address !== undefined && patch.address.trim()
      ? patch.address.trim()
      : cityChanged
        ? geo.defaultAddress
        : existing.address;
  const lat = cityChanged ? geo.lat : existing.lat;
  const lng = cityChanged ? geo.lng : existing.lng;
  const diet = patch.diet ? normalizeDiet(patch.diet) : existing.diet;
  const allergens =
    patch.allergens !== undefined ? normalizeAllergens(patch.allergens) : existing.allergens;
  const budget =
    patch.budget !== undefined ? Math.max(50, Math.round(Number(patch.budget) || 500)) : existing.budget;
  const name = patch.name?.trim() || existing.name;

  db.prepare(`
    UPDATE users
    SET name = ?, diet = ?, allergens_json = ?, city = ?, address = ?, lat = ?, lng = ?, budget = ?
    WHERE id = ?
  `).run(name, diet, JSON.stringify(allergens), city, address, lat, lng, budget, userId);

  // Invalidate pending order confirmations so profile/address/diet changes require a fresh preview
  db.prepare('UPDATE order_confirmations SET used = 1 WHERE user_id = ? AND used = 0').run(userId);

  return getUserById(userId)!;
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  const queryToken = req.query.token;
  if (typeof queryToken === 'string' && queryToken.trim()) {
    return queryToken.trim();
  }
  return null;
}

export interface AuthenticatedRequest extends Request {
  user?: User;
  authToken?: string;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Provide Authorization: Bearer <token>' });
    return;
  }
  const user = getUserByToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired bearer token' });
    return;
  }
  req.user = user;
  req.authToken = token;
  next();
}
