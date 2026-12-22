import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Dish, Restaurant } from '../types.js';
import { getCityGeo } from '../services/geo.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let dbInstance: Database.Database | null = null;

function resolveDataDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'data'),
    path.resolve(__dirname, '../../data'),
    path.resolve(__dirname, '../../../data'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'restaurants.json'))) {
      return dir;
    }
  }
  throw new Error(`Could not locate Twiggy dataset directory (checked: ${candidates.join(', ')})`);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function initDatabase(dbPath?: string): Database.Database {
  const target = dbPath ?? process.env.DATABASE_PATH ?? path.resolve(process.cwd(), 'twiggy.db');
  const db = new Database(target);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      diet TEXT NOT NULL DEFAULT 'nonveg',
      allergens_json TEXT NOT NULL DEFAULT '[]',
      city TEXT NOT NULL DEFAULT 'Bengaluru',
      address TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      budget INTEGER NOT NULL DEFAULT 500,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_tokens (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_auth_tokens_user ON auth_tokens(user_id);

    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      cuisine TEXT NOT NULL,
      description TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      rating REAL NOT NULL,
      open_hours TEXT NOT NULL,
      is_open INTEGER NOT NULL,
      price_band INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants(city);
    CREATE INDEX IF NOT EXISTS idx_restaurants_cuisine ON restaurants(cuisine);

    CREATE TABLE IF NOT EXISTS dishes (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      veg_type TEXT NOT NULL,
      jain_friendly INTEGER NOT NULL,
      spice_level INTEGER NOT NULL,
      allergens_json TEXT NOT NULL,
      price INTEGER NOT NULL,
      prep_minutes INTEGER NOT NULL,
      rating REAL NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_dishes_restaurant ON dishes(restaurant_id);
    CREATE INDEX IF NOT EXISTS idx_dishes_veg ON dishes(veg_type);
    CREATE INDEX IF NOT EXISTS idx_dishes_price ON dishes(price);

    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      dish_id TEXT NOT NULL REFERENCES dishes(id),
      quantity INTEGER NOT NULL,
      added_by TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, dish_id)
    );
    CREATE INDEX IF NOT EXISTS idx_cart_user ON cart_items(user_id);

    CREATE TABLE IF NOT EXISTS order_confirmations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id TEXT NOT NULL,
      cart_hash TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      delivery_fee INTEGER NOT NULL,
      taxes INTEGER NOT NULL,
      total INTEGER NOT NULL,
      delivery_address TEXT NOT NULL,
      special_instructions TEXT NOT NULL DEFAULT '',
      estimated_eta_minutes INTEGER NOT NULL,
      requires_high_value_confirmation INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_confirmations_user ON order_confirmations(user_id);

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id TEXT NOT NULL,
      restaurant_name TEXT NOT NULL,
      status TEXT NOT NULL,
      items_json TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      delivery_fee INTEGER NOT NULL,
      taxes INTEGER NOT NULL,
      total INTEGER NOT NULL,
      delivery_address TEXT NOT NULL,
      special_instructions TEXT NOT NULL DEFAULT '',
      estimated_eta_minutes INTEGER NOT NULL,
      confirmation_id TEXT NOT NULL,
      timeline_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);

    CREATE TABLE IF NOT EXISTS group_orders (
      code TEXT PRIMARY KEY,
      host_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      host_name TEXT NOT NULL,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      restaurant_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS group_order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_code TEXT NOT NULL REFERENCES group_orders(code) ON DELETE CASCADE,
      member_name TEXT NOT NULL,
      dish_id TEXT NOT NULL REFERENCES dishes(id),
      dish_name TEXT NOT NULL,
      price INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_group_items_code ON group_order_items(group_code);
  `);

  seedDatasetIfNeeded(db);
  dbInstance = db;
  return db;
}

export function getDb(): Database.Database {
  if (!dbInstance) {
    return initDatabase();
  }
  return dbInstance;
}

export function closeDatabase(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

function seedDatasetIfNeeded(db: Database.Database): void {
  const restCount = (db.prepare('SELECT COUNT(*) as c FROM restaurants').get() as { c: number }).c;
  if (restCount === 0) {
    const dataDir = resolveDataDir();
    const restaurants = JSON.parse(
      fs.readFileSync(path.join(dataDir, 'restaurants.json'), 'utf-8')
    ) as Restaurant[];
    const dishes = JSON.parse(
      fs.readFileSync(path.join(dataDir, 'dishes.json'), 'utf-8')
    ) as Dish[];

    const insertRest = db.prepare(`
      INSERT INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
      VALUES (@id, @name, @city, @cuisine, @description, @lat, @lng, @rating, @open_hours, @is_open, @price_band)
    `);
    const insertDish = db.prepare(`
      INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens_json, price, prep_minutes, rating)
      VALUES (@id, @restaurant_id, @name, @veg_type, @jain_friendly, @spice_level, @allergens_json, @price, @prep_minutes, @rating)
    `);

    const tx = db.transaction(() => {
      for (const r of restaurants) {
        insertRest.run({
          ...r,
          is_open: r.is_open ? 1 : 0,
        });
      }
      for (const d of dishes) {
        insertDish.run({
          ...d,
          jain_friendly: d.jain_friendly ? 1 : 0,
          allergens_json: JSON.stringify(d.allergens ?? []),
        });
      }
    });
    tx();
  }

  // Seed default demo user with 2 past orders for G2 preference memory showcase
  const demoExists = db.prepare('SELECT id FROM users WHERE email = ?').get('demo@twiggy.in');
  if (!demoExists) {
    const geo = getCityGeo('Bengaluru');
    const now = new Date().toISOString();
    const userId = 'U_DEMO_001';
    db.prepare(`
      INSERT INTO users (id, email, password_hash, name, diet, allergens_json, city, address, lat, lng, budget, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      userId,
      'demo@twiggy.in',
      hashPassword('twiggy123'),
      'Aarav Sharma',
      'veg',
      JSON.stringify(['peanut']),
      'Bengaluru',
      geo.defaultAddress,
      geo.lat,
      geo.lng,
      500,
      now
    );

    // Seed two delivered historical orders from R001 so G2 preference memory works immediately
    const pastDish = db
      .prepare("SELECT * FROM dishes WHERE restaurant_id = 'R001' AND veg_type = 'veg' AND allergens_json = '[]' LIMIT 1")
      .get() as { id: string; name: string; price: number; prep_minutes: number; spice_level: number } | undefined;
    const pastRest = db.prepare("SELECT id, name FROM restaurants WHERE id = 'R001'").get() as
      | { id: string; name: string }
      | undefined;

    if (pastDish && pastRest) {
      for (let i = 1; i <= 2; i++) {
        const ts = new Date(Date.now() - i * 86400_000 * 3).toISOString();
        const items = [
          {
            dish_id: pastDish.id,
            restaurant_id: pastRest.id,
            restaurant_name: pastRest.name,
            name: pastDish.name,
            veg_type: 'veg',
            jain_friendly: false,
            spice_level: pastDish.spice_level,
            allergens: [],
            unit_price: pastDish.price,
            quantity: 1,
            line_total: pastDish.price,
            prep_minutes: pastDish.prep_minutes,
          },
        ];
        const taxes = Math.round(pastDish.price * 0.05);
        const deliveryFee = pastDish.price >= 500 ? 0 : 30;
        const total = pastDish.price + taxes + deliveryFee;
        db.prepare(`
          INSERT INTO orders (
            id, user_id, restaurant_id, restaurant_name, status, items_json,
            subtotal, delivery_fee, taxes, total, delivery_address, special_instructions,
            estimated_eta_minutes, confirmation_id, timeline_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'DELIVERED', ?, ?, ?, ?, ?, ?, '', 22, ?, ?, ?, ?)
        `).run(
          `ORD_SEED_00${i}`,
          userId,
          pastRest.id,
          pastRest.name,
          JSON.stringify(items),
          pastDish.price,
          deliveryFee,
          taxes,
          total,
          geo.defaultAddress,
          `CONF_SEED_00${i}`,
          JSON.stringify([
            { status: 'PLACED', timestamp: ts, note: 'Order placed' },
            { status: 'DELIVERED', timestamp: ts, note: 'Delivered to customer' },
          ]),
          ts,
          ts
        );
      }
    }
  }
}
