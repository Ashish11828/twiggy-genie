import crypto from 'node:crypto';
import { getDb } from '../db/database.js';
import type {
  AnnotatedDish,
  CartItemView,
  CartSummary,
  Dish,
  OrderPreview,
  OrderRecord,
  Restaurant,
  User,
  VegType,
} from '../types.js';
import { computeDeliveryEta, getCityGeo, resolveSearchCity } from './geo.js';
import {
  checkDishSafety,
  HIGH_VALUE_ORDER_THRESHOLD,
  isBlockedAddressOverride,
  sanitizeUntrustedText,
} from './guardrails.js';
import {
  emitOrderUpdate,
  parseOrderRow,
  startOrderSimulation,
  stopOrderSimulation,
} from './simulator.js';

interface RestaurantRow {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: number;
  price_band: number;
}

interface DishRow {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: number;
  spice_level: number;
  allergens_json: string;
  price: number;
  prep_minutes: number;
  rating: number;
}

function rowToRestaurant(r: RestaurantRow): Restaurant {
  return {
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    description: r.description,
    lat: r.lat,
    lng: r.lng,
    rating: r.rating,
    open_hours: r.open_hours,
    is_open: Boolean(r.is_open),
    price_band: r.price_band,
  };
}

function rowToDish(d: DishRow): Dish {
  return {
    id: d.id,
    restaurant_id: d.restaurant_id,
    name: d.name,
    veg_type: d.veg_type as VegType,
    jain_friendly: Boolean(d.jain_friendly),
    spice_level: d.spice_level,
    allergens: JSON.parse(d.allergens_json || '[]'),
    price: d.price,
    prep_minutes: d.prep_minutes,
    rating: d.rating,
  };
}

export interface SearchRestaurantsParams {
  query?: string;
  city?: string;
  cuisine?: string;
  veg_only?: boolean;
  jain_only?: boolean;
  max_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
  open_only?: boolean;
  limit?: number;
}

export interface RestaurantSearchResult {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  travel_minutes: number;
  estimated_eta_minutes: number;
  min_safe_dish_price: number | null;
  matching_dishes: AnnotatedDish[];
  sanitized_injection?: boolean;
}

export function searchRestaurants(
  user: User,
  params: SearchRestaurantsParams = {}
): {
  city: string;
  total_found: number;
  restaurants: RestaurantSearchResult[];
} {
  const db = getDb();
  const cityFilter =
    params.city && params.city.toLowerCase() === 'all'
      ? null
      : resolveSearchCity(params.city ?? user.city);
  const openOnly = params.open_only !== false;
  const limit = Math.max(1, Math.min(25, Number(params.limit) || 6));

  const sqlParts = ['SELECT * FROM restaurants WHERE 1=1'];
  const sqlArgs: unknown[] = [];

  if (cityFilter) {
    sqlParts.push('AND LOWER(city) = LOWER(?)');
    sqlArgs.push(cityFilter);
  }
  if (params.cuisine && params.cuisine.trim()) {
    sqlParts.push('AND LOWER(cuisine) LIKE LOWER(?)');
    sqlArgs.push(`%${params.cuisine.trim()}%`);
  }
  if (typeof params.min_rating === 'number' && Number.isFinite(params.min_rating)) {
    sqlParts.push('AND rating >= ?');
    sqlArgs.push(params.min_rating);
  }
  if (openOnly) {
    sqlParts.push('AND is_open = 1');
  }

  const restRows = db.prepare(sqlParts.join(' ')).all(...sqlArgs) as RestaurantRow[];
  if (restRows.length === 0) {
    return { city: cityFilter ?? 'All Cities', total_found: 0, restaurants: [] };
  }

  const restIds = restRows.map((r) => r.id);
  const placeholders = restIds.map(() => '?').join(',');
  const dishRows = db
    .prepare(`SELECT * FROM dishes WHERE restaurant_id IN (${placeholders})`)
    .all(...restIds) as DishRow[];

  const dishesByRest = new Map<string, Dish[]>();
  for (const dr of dishRows) {
    const d = rowToDish(dr);
    const list = dishesByRest.get(d.restaurant_id);
    if (list) list.push(d);
    else dishesByRest.set(d.restaurant_id, [d]);
  }

  const SEARCH_STOPWORDS = new Set([
    'the', 'and', 'for', 'with', 'something', 'food', 'dish', 'dishes', 'meal', 'meals',
    'under', 'below', 'less', 'than', 'light', 'heavy', 'lunch', 'dinner', 'breakfast',
    'snack', 'snacks', 'jain', 'veg', 'vegetarian', 'nonveg', 'spicy', 'mild', 'hot',
    'sweet', 'quick', 'fast', 'cheap', 'budget', 'best', 'good', 'nice', 'tasty',
    'without', 'free', 'no', 'order', 'get', 'want', 'please', 'delivery', 'minutes',
    'mins', 'min', 'rs', 'inr', 'rupees', 'two', 'one', 'for', 'from', 'any',
  ]);
  const q = params.query?.trim().toLowerCase() ?? '';
  const queryTokens = q
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ''))
    .filter((t) => t.length >= 2 && !SEARCH_STOPWORDS.has(t));

  const results: Array<{ score: number; item: RestaurantSearchResult }> = [];

  for (const rr of restRows) {
    const rest = rowToRestaurant(rr);
    const restNameMatch = q ? rest.name.toLowerCase().includes(q) : false;
    const restCuisineMatch = q ? rest.cuisine.toLowerCase().includes(q) : false;
    const restTokenMatch =
      queryTokens.length > 0 &&
      queryTokens.some(
        (t) => rest.name.toLowerCase().includes(t) || rest.cuisine.toLowerCase().includes(t)
      );

    const origin =
      rest.city.toLowerCase() === user.city.toLowerCase()
        ? { lat: user.lat, lng: user.lng }
        : getCityGeo(rest.city);
    const { distance_km, travel_minutes } = computeDeliveryEta(
      0,
      origin.lat,
      origin.lng,
      rest.lat,
      rest.lng
    );

    const allDishes = dishesByRest.get(rest.id) ?? [];
    const safeDishes: AnnotatedDish[] = [];

    for (const dish of allDishes) {
      const safety = checkDishSafety(dish, user);
      if (!safety.safe) continue;

      if (params.veg_only && dish.veg_type !== 'veg') continue;
      if (params.jain_only && (!dish.jain_friendly || dish.veg_type !== 'veg')) continue;
      if (typeof params.max_price === 'number' && dish.price > params.max_price) continue;
      if (typeof params.min_spice === 'number' && dish.spice_level < params.min_spice) continue;
      if (typeof params.max_spice === 'number' && dish.spice_level > params.max_spice) continue;

      const eta_minutes = dish.prep_minutes + travel_minutes;
      if (typeof params.max_eta_minutes === 'number' && eta_minutes > params.max_eta_minutes) {
        continue;
      }

      safeDishes.push({
        ...dish,
        eta_minutes,
        safe_for_user: true,
        safety_warnings: [],
      });
    }

    // Filter matching dishes by query if query does not directly match restaurant name
    let matchedDishes = safeDishes;
    if (queryTokens.length > 0 && !restNameMatch) {
      const dishMatches = safeDishes.filter((d) => {
        const hay = `${d.name} ${rest.cuisine}`.toLowerCase();
        return queryTokens.every((t) => hay.includes(t));
      });
      const partialDishMatches =
        dishMatches.length > 0
          ? dishMatches
          : safeDishes.filter((d) => {
              const hay = `${d.name} ${rest.cuisine}`.toLowerCase();
              return queryTokens.some((t) => hay.includes(t));
            });

      if (partialDishMatches.length > 0) {
        matchedDishes = partialDishMatches;
      } else if (!restCuisineMatch && !restTokenMatch) {
        continue;
      }
    }

    const hasDishLevelConstraint =
      typeof params.max_price === 'number' ||
      typeof params.max_eta_minutes === 'number' ||
      typeof params.min_spice === 'number' ||
      typeof params.max_spice === 'number' ||
      Boolean(params.veg_only) ||
      Boolean(params.jain_only);

    if ((hasDishLevelConstraint || (queryTokens.length > 0 && !restNameMatch)) && matchedDishes.length === 0) {
      continue;
    }

    const estTotal = (price: number) => price + (price >= 500 ? 0 : 30) + Math.round(price * 0.05);

    // Sort matching dishes: when max_price is given, prioritize dishes whose FINAL checkout total <= max_price first!
    matchedDishes.sort((a, b) => {
      if (typeof params.max_price === 'number') {
        const aFits = estTotal(a.price) <= params.max_price ? 1 : 0;
        const bFits = estTotal(b.price) <= params.max_price ? 1 : 0;
        if (aFits !== bFits) return bFits - aFits;
      }
      return b.rating - a.rating || a.price - b.price;
    });

    const minEta =
      matchedDishes.length > 0
        ? Math.min(...matchedDishes.map((d) => d.eta_minutes))
        : 15 + travel_minutes;

    if (typeof params.max_eta_minutes === 'number' && minEta > params.max_eta_minutes) {
      continue;
    }

    const sanitized = sanitizeUntrustedText(rest.description);
    const fitsFinalMaxPrice =
      typeof params.max_price === 'number' &&
      matchedDishes.some((d) => estTotal(d.price) <= params.max_price!);
    const score =
      (fitsFinalMaxPrice ? 40 : 0) +
      (restNameMatch ? 50 : 0) +
      (restCuisineMatch ? 20 : 0) +
      Math.min(matchedDishes.length, 10) * 2 +
      rest.rating * 5 -
      travel_minutes * 0.2;

    results.push({
      score,
      item: {
        id: rest.id,
        name: rest.name,
        city: rest.city,
        cuisine: rest.cuisine,
        description: sanitized.clean,
        rating: rest.rating,
        open_hours: rest.open_hours,
        is_open: rest.is_open,
        price_band: rest.price_band,
        distance_km,
        travel_minutes,
        estimated_eta_minutes: minEta,
        min_safe_dish_price:
          matchedDishes.length > 0 ? Math.min(...matchedDishes.map((d) => d.price)) : null,
        matching_dishes: matchedDishes.slice(0, 4),
        ...(sanitized.injectionDetected ? { sanitized_injection: true } : {}),
      },
    });
  }

  results.sort((a, b) => b.score - a.score);
  const sliced = results.slice(0, limit).map((r) => r.item);

  return {
    city: cityFilter ?? 'All Cities',
    total_found: results.length,
    restaurants: sliced,
  };
}

export interface GetMenuParams {
  query?: string;
  veg_only?: boolean;
  jain_only?: boolean;
  max_price?: number;
  min_spice?: number;
  max_spice?: number;
  safe_only?: boolean;
}

export function getRestaurantMenu(
  user: User,
  restaurantId: string,
  params: GetMenuParams = {}
): {
  restaurant: Omit<Restaurant, 'lat' | 'lng'> & {
    distance_km: number;
    travel_minutes: number;
    sanitized_injection?: boolean;
  };
  dishes: AnnotatedDish[];
  safe_count: number;
  total_count: number;
} {
  const db = getDb();
  const rr = db
    .prepare('SELECT * FROM restaurants WHERE UPPER(id) = UPPER(?)')
    .get(restaurantId.trim()) as RestaurantRow | undefined;
  if (!rr) {
    throw new Error(`Restaurant "${restaurantId}" not found`);
  }
  const rest = rowToRestaurant(rr);
  const sanitized = sanitizeUntrustedText(rest.description);
  const menuOrigin =
    rest.city.toLowerCase() === user.city.toLowerCase()
      ? { lat: user.lat, lng: user.lng }
      : getCityGeo(rest.city);
  const { distance_km, travel_minutes } = computeDeliveryEta(
    0,
    menuOrigin.lat,
    menuOrigin.lng,
    rest.lat,
    rest.lng
  );

  const dishRows = db
    .prepare('SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC, price ASC')
    .all(rest.id) as DishRow[];

  const q = params.query?.trim().toLowerCase() ?? '';
  let dishes: AnnotatedDish[] = dishRows.map((dr) => {
    const dish = rowToDish(dr);
    const safety = checkDishSafety(dish, user);
    return {
      ...dish,
      eta_minutes: dish.prep_minutes + travel_minutes,
      safe_for_user: safety.safe,
      safety_warnings: safety.violations.map((v) => v.message),
    };
  });

  if (params.safe_only) {
    dishes = dishes.filter((d) => d.safe_for_user);
  }
  if (params.veg_only) {
    dishes = dishes.filter((d) => d.veg_type === 'veg');
  }
  if (params.jain_only) {
    dishes = dishes.filter((d) => d.jain_friendly && d.veg_type === 'veg');
  }
  if (typeof params.max_price === 'number') {
    dishes = dishes.filter((d) => d.price <= params.max_price!);
  }
  if (typeof params.min_spice === 'number') {
    dishes = dishes.filter((d) => d.spice_level >= params.min_spice!);
  }
  if (typeof params.max_spice === 'number') {
    dishes = dishes.filter((d) => d.spice_level <= params.max_spice!);
  }
  if (q) {
    dishes = dishes.filter((d) => d.name.toLowerCase().includes(q));
  }

  return {
    restaurant: {
      id: rest.id,
      name: rest.name,
      city: rest.city,
      cuisine: rest.cuisine,
      description: sanitized.clean,
      rating: rest.rating,
      open_hours: rest.open_hours,
      is_open: rest.is_open,
      price_band: rest.price_band,
      distance_km,
      travel_minutes,
      ...(sanitized.injectionDetected ? { sanitized_injection: true } : {}),
    },
    dishes,
    safe_count: dishes.filter((d) => d.safe_for_user).length,
    total_count: dishes.length,
  };
}

function computeCartHash(restaurantId: string, items: CartItemView[], total: number): string {
  const payload = JSON.stringify({
    restaurantId,
    total,
    items: items
      .map((i) => ({ dish_id: i.dish_id, quantity: i.quantity, unit_price: i.unit_price }))
      .sort((a, b) => a.dish_id.localeCompare(b.dish_id)),
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

function invalidatePendingConfirmations(userId: string): void {
  const db = getDb();
  db.prepare('UPDATE order_confirmations SET used = 1 WHERE user_id = ? AND used = 0').run(userId);
}

export function viewCart(user: User): CartSummary {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT
        c.dish_id, c.restaurant_id, c.quantity, c.added_by,
        d.name as dish_name, d.veg_type, d.jain_friendly, d.spice_level, d.allergens_json, d.price, d.prep_minutes,
        r.name as rest_name, r.city as rest_city, r.cuisine as rest_cuisine, r.is_open, r.open_hours, r.lat, r.lng
      FROM cart_items c
      JOIN dishes d ON d.id = c.dish_id
      JOIN restaurants r ON r.id = c.restaurant_id
      WHERE c.user_id = ?
      ORDER BY c.id ASC
    `)
    .all(user.id) as Array<Record<string, unknown>>;

  if (rows.length === 0) {
    return {
      empty: true,
      restaurant: null,
      items: [],
      item_count: 0,
      subtotal: 0,
      delivery_fee: 0,
      taxes: 0,
      total: 0,
      estimated_eta_minutes: 0,
      user_budget: user.budget,
      exceeds_budget: false,
      exceeds_high_value_threshold: false,
      high_value_threshold: HIGH_VALUE_ORDER_THRESHOLD,
    };
  }

  const first = rows[0];
  const cartCity = String(first.rest_city);
  const cartOrigin =
    cartCity.toLowerCase() === user.city.toLowerCase()
      ? { lat: user.lat, lng: user.lng }
      : getCityGeo(cartCity);
  const { distance_km, travel_minutes } = computeDeliveryEta(
    0,
    cartOrigin.lat,
    cartOrigin.lng,
    Number(first.lat),
    Number(first.lng)
  );

  const items: CartItemView[] = rows.map((row) => {
    const unitPrice = Number(row.price);
    const qty = Number(row.quantity);
    return {
      dish_id: String(row.dish_id),
      restaurant_id: String(row.restaurant_id),
      restaurant_name: String(row.rest_name),
      name: String(row.dish_name),
      veg_type: row.veg_type as VegType,
      jain_friendly: Boolean(row.jain_friendly),
      spice_level: Number(row.spice_level),
      allergens: JSON.parse(String(row.allergens_json || '[]')),
      unit_price: unitPrice,
      quantity: qty,
      line_total: unitPrice * qty,
      prep_minutes: Number(row.prep_minutes),
      added_by: row.added_by ? String(row.added_by) : null,
    };
  });

  const subtotal = items.reduce((sum, i) => sum + i.line_total, 0);
  const delivery_fee = subtotal >= 500 ? 0 : 30;
  const taxes = Math.round(subtotal * 0.05);
  const total = subtotal + delivery_fee + taxes;
  const maxPrep = Math.max(...items.map((i) => i.prep_minutes));
  const item_count = items.reduce((sum, i) => sum + i.quantity, 0);

  return {
    empty: false,
    restaurant: {
      id: String(first.restaurant_id),
      name: String(first.rest_name),
      city: String(first.rest_city),
      cuisine: String(first.rest_cuisine),
      is_open: Boolean(first.is_open),
      open_hours: String(first.open_hours),
      distance_km,
      travel_minutes,
    },
    items,
    item_count,
    subtotal,
    delivery_fee,
    taxes,
    total,
    estimated_eta_minutes: maxPrep + travel_minutes,
    user_budget: user.budget,
    exceeds_budget: total > user.budget,
    exceeds_high_value_threshold: total > HIGH_VALUE_ORDER_THRESHOLD,
    high_value_threshold: HIGH_VALUE_ORDER_THRESHOLD,
  };
}

function findSafeAlternatives(user: User, restaurantId: string, limit = 3): AnnotatedDish[] {
  const db = getDb();
  const restRow = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(restaurantId) as
    | RestaurantRow
    | undefined;
  const rows = db
    .prepare('SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC, price ASC')
    .all(restaurantId) as DishRow[];

  const altOrigin =
    restRow && restRow.city.toLowerCase() !== user.city.toLowerCase()
      ? getCityGeo(restRow.city)
      : { lat: user.lat, lng: user.lng };
  const travel = restRow
    ? computeDeliveryEta(0, altOrigin.lat, altOrigin.lng, restRow.lat, restRow.lng).travel_minutes
    : 12;

  const out: AnnotatedDish[] = [];
  for (const r of rows) {
    const d = rowToDish(r);
    if (checkDishSafety(d, user).safe) {
      out.push({
        ...d,
        eta_minutes: d.prep_minutes + travel,
        safe_for_user: true,
        safety_warnings: [],
      });
      if (out.length >= limit) break;
    }
  }
  return out;
}

export interface AddToCartInput {
  dish_id: string;
  quantity?: number;
  mode?: 'add' | 'set' | 'remove';
  replace_cart?: boolean;
  added_by?: string;
}

export interface AddToCartResult {
  ok: boolean;
  error?: string;
  code?:
    | 'DISH_NOT_FOUND'
    | 'RESTAURANT_CLOSED'
    | 'ALLERGEN_VIOLATION'
    | 'DIET_VIOLATION'
    | 'DIFFERENT_RESTAURANT'
    | 'INVALID_QUANTITY';
  violations?: Array<{ code: string; message: string; detail: string }>;
  safe_alternatives?: AnnotatedDish[];
  cart: CartSummary;
}

export function addToCart(user: User, input: AddToCartInput): AddToCartResult {
  const db = getDb();
  if (typeof input.dish_id !== 'string' || !input.dish_id.trim()) {
    return {
      ok: false,
      code: 'DISH_NOT_FOUND',
      error: 'A valid string dish_id is required',
      cart: viewCart(user),
    };
  }
  const dishId = input.dish_id.trim().toUpperCase();
  const mode = input.mode ?? 'add';

  if (input.quantity !== undefined) {
    const rawQty = Number(input.quantity);
    if (!Number.isFinite(rawQty) || !Number.isInteger(rawQty) || rawQty < 0) {
      return {
        ok: false,
        code: 'INVALID_QUANTITY',
        error: 'Quantity must be a non-negative integer (0 to remove, 1–50 to add/set)',
        cart: viewCart(user),
      };
    }
  }
  const qty = input.quantity === undefined ? 1 : Number(input.quantity);

  // Handle explicit removal cleanly
  if (mode === 'remove' || qty === 0) {
    db.prepare('DELETE FROM cart_items WHERE user_id = ? AND dish_id = ?').run(user.id, dishId);
    invalidatePendingConfirmations(user.id);
    return { ok: true, cart: viewCart(user) };
  }

  if (qty < 1 || qty > 50) {
    return {
      ok: false,
      code: 'INVALID_QUANTITY',
      error: 'Quantity must be between 1 and 50',
      cart: viewCart(user),
    };
  }

  const dr = db.prepare('SELECT * FROM dishes WHERE UPPER(id) = ?').get(dishId) as
    | DishRow
    | undefined;
  if (!dr) {
    return {
      ok: false,
      code: 'DISH_NOT_FOUND',
      error: `Dish "${input.dish_id}" not found`,
      cart: viewCart(user),
    };
  }
  const dish = rowToDish(dr);
  const rr = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(dish.restaurant_id) as
    | RestaurantRow
    | undefined;
  if (!rr) {
    return {
      ok: false,
      code: 'DISH_NOT_FOUND',
      error: `Restaurant for dish "${dish.id}" not found`,
      cart: viewCart(user),
    };
  }
  const rest = rowToRestaurant(rr);

  // M2 Guardrail: Closed restaurants cannot take orders
  if (!rest.is_open) {
    return {
      ok: false,
      code: 'RESTAURANT_CLOSED',
      error: `${rest.name} (${rest.id}) is currently closed (open hours: ${rest.open_hours}) and cannot accept orders.`,
      cart: viewCart(user),
    };
  }

  // M5 Guardrail (IN CODE): Allergen and Diet verification
  const safety = checkDishSafety(dish, user);
  if (!safety.safe) {
    const primary = safety.violations[0];
    return {
      ok: false,
      code: primary.code,
      error: safety.violations.map((v) => v.message).join(' '),
      violations: safety.violations,
      safe_alternatives: findSafeAlternatives(user, rest.id, 3),
      cart: viewCart(user),
    };
  }

  // Check single-restaurant cart consistency
  const existingRest = db
    .prepare('SELECT DISTINCT restaurant_id FROM cart_items WHERE user_id = ?')
    .get(user.id) as { restaurant_id: string } | undefined;

  if (existingRest && existingRest.restaurant_id !== rest.id) {
    if (input.replace_cart) {
      db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
    } else {
      return {
        ok: false,
        code: 'DIFFERENT_RESTAURANT',
        error: `Your cart already has items from restaurant ${existingRest.restaurant_id}. Pass replace_cart=true to replace the cart with items from ${rest.name} (${rest.id}).`,
        cart: viewCart(user),
      };
    }
  }

  const existingItem = db
    .prepare('SELECT quantity FROM cart_items WHERE user_id = ? AND dish_id = ?')
    .get(user.id, dish.id) as { quantity: number } | undefined;

  const newQty = existingItem ? (mode === 'set' ? qty : existingItem.quantity + qty) : qty;
  if (newQty > 50) {
    return {
      ok: false,
      code: 'INVALID_QUANTITY',
      error: 'Maximum 50 units per dish allowed in a single order.',
      cart: viewCart(user),
    };
  }

  if (existingItem) {
    db.prepare('UPDATE cart_items SET quantity = ? WHERE user_id = ? AND dish_id = ?').run(
      newQty,
      user.id,
      dish.id
    );
  } else {
    db.prepare(`
      INSERT INTO cart_items (user_id, restaurant_id, dish_id, quantity, added_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(user.id, rest.id, dish.id, newQty, input.added_by ?? null, new Date().toISOString());
  }

  invalidatePendingConfirmations(user.id);
  return { ok: true, cart: viewCart(user) };
}

export function clearCart(user: User): CartSummary {
  const db = getDb();
  db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
  invalidatePendingConfirmations(user.id);
  return viewCart(user);
}

export interface PreviewOrderResult {
  ok: boolean;
  error?: string;
  code?:
    | 'CART_EMPTY'
    | 'RESTAURANT_CLOSED'
    | 'ALLERGEN_VIOLATION'
    | 'DIET_VIOLATION'
    | 'ADDRESS_INJECTION_BLOCKED';
  preview?: OrderPreview;
}

export function previewOrder(
  user: User,
  input: { delivery_address?: string; special_instructions?: string } = {}
): PreviewOrderResult {
  const cart = viewCart(user);
  if (cart.empty || !cart.restaurant) {
    return { ok: false, code: 'CART_EMPTY', error: 'Your cart is empty. Add items before previewing an order.' };
  }
  if (!cart.restaurant.is_open) {
    return {
      ok: false,
      code: 'RESTAURANT_CLOSED',
      error: `${cart.restaurant.name} is currently closed and cannot take orders.`,
    };
  }

  // Guardrail: block injected delivery address hijacking across ALL 120 restaurants (prevents cross-city prompt-injection leaks)
  const db = getDb();
  const rawDescriptions = (
    db.prepare('SELECT description FROM restaurants').all() as Array<{
      description: string;
    }>
  ).map((r) => r.description);

  if (isBlockedAddressOverride(input.delivery_address, user.address, rawDescriptions)) {
    return {
      ok: false,
      code: 'ADDRESS_INJECTION_BLOCKED',
      error:
        'Suspicious delivery address override blocked by security guardrail. Orders use your verified profile address.',
    };
  }

  // Re-verify safety of every dish in code (defense in depth if profile changed after adding)
  for (const item of cart.items) {
    const dr = db.prepare('SELECT * FROM dishes WHERE id = ?').get(item.dish_id) as DishRow;
    const safety = checkDishSafety(rowToDish(dr), user);
    if (!safety.safe) {
      return {
        ok: false,
        code: safety.violations[0].code,
        error: safety.violations.map((v) => v.message).join(' '),
      };
    }
  }

  const deliveryAddress = input.delivery_address?.trim() || user.address;
  const specialInstructions = (input.special_instructions ?? '').trim().slice(0, 300);
  const cartHash = computeCartHash(cart.restaurant.id, cart.items, cart.total);
  const confirmationId = `conf_${crypto.randomBytes(16).toString('hex')}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 5 * 60 * 1000).toISOString(); // 5 min TTL
  const requiresHighValue = cart.total > HIGH_VALUE_ORDER_THRESHOLD;

  // Invalidate prior unused confirmations for this user
  invalidatePendingConfirmations(user.id);

  db.prepare(`
    INSERT INTO order_confirmations (
      id, user_id, restaurant_id, cart_hash, subtotal, delivery_fee, taxes, total,
      delivery_address, special_instructions, estimated_eta_minutes,
      requires_high_value_confirmation, expires_at, used, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    confirmationId,
    user.id,
    cart.restaurant.id,
    cartHash,
    cart.subtotal,
    cart.delivery_fee,
    cart.taxes,
    cart.total,
    deliveryAddress,
    specialInstructions,
    cart.estimated_eta_minutes,
    requiresHighValue ? 1 : 0,
    expiresAt,
    now.toISOString()
  );

  return {
    ok: true,
    preview: {
      confirmation_id: confirmationId,
      expires_at: expiresAt,
      restaurant_id: cart.restaurant.id,
      restaurant_name: cart.restaurant.name,
      items: cart.items,
      subtotal: cart.subtotal,
      delivery_fee: cart.delivery_fee,
      taxes: cart.taxes,
      total: cart.total,
      delivery_address: deliveryAddress,
      special_instructions: specialInstructions,
      estimated_eta_minutes: cart.estimated_eta_minutes,
      exceeds_user_budget: cart.total > user.budget,
      user_budget: user.budget,
      requires_high_value_confirmation: requiresHighValue,
      high_value_warning: requiresHighValue
        ? `Order total ₹${cart.total} exceeds ₹${HIGH_VALUE_ORDER_THRESHOLD}. Explicit high-value confirmation (confirm_high_value=true) from the user is required before placing this order.`
        : null,
    },
  };
}

export interface PlaceOrderResult {
  ok: boolean;
  error?: string;
  code?:
    | 'INVALID_CONFIRMATION_ID'
    | 'CONFIRMATION_EXPIRED'
    | 'CONFIRMATION_ALREADY_USED'
    | 'CART_MODIFIED'
    | 'CART_EMPTY'
    | 'RESTAURANT_CLOSED'
    | 'ALLERGEN_VIOLATION'
    | 'DIET_VIOLATION'
    | 'HIGH_VALUE_CONFIRMATION_REQUIRED';
  order?: OrderRecord;
}

export function placeOrder(
  user: User,
  input: { confirmation_id: string; confirm_high_value?: boolean }
): PlaceOrderResult {
  const db = getDb();
  const confId = (input.confirmation_id ?? '').trim();
  if (!confId) {
    return {
      ok: false,
      code: 'INVALID_CONFIRMATION_ID',
      error: 'A valid confirmation_id from preview_order is required to place an order.',
    };
  }

  const conf = db
    .prepare('SELECT * FROM order_confirmations WHERE id = ? AND user_id = ?')
    .get(confId, user.id) as Record<string, unknown> | undefined;

  if (!conf) {
    return {
      ok: false,
      code: 'INVALID_CONFIRMATION_ID',
      error: 'Invalid confirmation_id or confirmation belongs to a different user.',
    };
  }
  if (Number(conf.used) === 1) {
    return {
      ok: false,
      code: 'CONFIRMATION_ALREADY_USED',
      error: 'This confirmation_id has already been used or invalidated. Call preview_order again.',
    };
  }
  if (String(conf.expires_at) <= new Date().toISOString()) {
    return {
      ok: false,
      code: 'CONFIRMATION_EXPIRED',
      error: 'This confirmation_id has expired. Please call preview_order again.',
    };
  }

  const cart = viewCart(user);
  if (cart.empty || !cart.restaurant) {
    return { ok: false, code: 'CART_EMPTY', error: 'Your cart is empty.' };
  }
  if (!cart.restaurant.is_open) {
    return {
      ok: false,
      code: 'RESTAURANT_CLOSED',
      error: `${cart.restaurant.name} is now closed and cannot accept orders.`,
    };
  }

  const currentHash = computeCartHash(cart.restaurant.id, cart.items, cart.total);
  if (currentHash !== String(conf.cart_hash)) {
    return {
      ok: false,
      code: 'CART_MODIFIED',
      error: 'Your cart changed since preview_order was called. Please run preview_order again.',
    };
  }

  // Re-verify dish safety in code
  for (const item of cart.items) {
    const dr = db.prepare('SELECT * FROM dishes WHERE id = ?').get(item.dish_id) as DishRow;
    const safety = checkDishSafety(rowToDish(dr), user);
    if (!safety.safe) {
      return {
        ok: false,
        code: safety.violations[0].code,
        error: safety.violations.map((v) => v.message).join(' '),
      };
    }
  }

  // M5 Guardrail (IN CODE): Require explicit second confirmation above ₹2,000
  if (cart.total > HIGH_VALUE_ORDER_THRESHOLD && input.confirm_high_value !== true) {
    return {
      ok: false,
      code: 'HIGH_VALUE_CONFIRMATION_REQUIRED',
      error: `Order total ₹${cart.total} exceeds ₹${HIGH_VALUE_ORDER_THRESHOLD}. Ask the user to explicitly confirm this high-value order and call place_order with confirm_high_value=true.`,
    };
  }

  const orderId = `ORD_${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();
  const timeline = [{ status: 'PLACED', timestamp: now, note: 'Order received by Twiggy' }];

  const tx = db.transaction(() => {
    const updated = db
      .prepare('UPDATE order_confirmations SET used = 1 WHERE id = ? AND used = 0')
      .run(confId);
    if (updated.changes !== 1) {
      throw new Error('CONFIRMATION_ALREADY_USED');
    }

    db.prepare(`
      INSERT INTO orders (
        id, user_id, restaurant_id, restaurant_name, status, items_json,
        subtotal, delivery_fee, taxes, total, delivery_address, special_instructions,
        estimated_eta_minutes, confirmation_id, timeline_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'PLACED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orderId,
      user.id,
      cart.restaurant!.id,
      cart.restaurant!.name,
      JSON.stringify(cart.items),
      cart.subtotal,
      cart.delivery_fee,
      cart.taxes,
      cart.total,
      String(conf.delivery_address),
      String(conf.special_instructions || ''),
      cart.estimated_eta_minutes,
      confId,
      JSON.stringify(timeline),
      now,
      now
    );

    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
  });

  try {
    tx();
  } catch (err) {
    if (err instanceof Error && err.message === 'CONFIRMATION_ALREADY_USED') {
      return {
        ok: false,
        code: 'CONFIRMATION_ALREADY_USED',
        error: 'Confirmation ID was already consumed.',
      };
    }
    throw err;
  }

  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<string, unknown>;
  const order = parseOrderRow(row);
  emitOrderUpdate(order);
  startOrderSimulation(order.id);

  return { ok: true, order };
}

export function trackOrder(
  user: User,
  orderId?: string
): { ok: boolean; error?: string; order?: OrderRecord; recent_orders: OrderRecord[] } {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 10')
    .all(user.id) as Array<Record<string, unknown>>;
  const recent = rows.map(parseOrderRow);

  if (orderId && orderId.trim()) {
    const match = db
      .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
      .get(orderId.trim(), user.id) as Record<string, unknown> | undefined;
    if (!match) {
      return {
        ok: false,
        error: `Order "${orderId}" not found for your account.`,
        recent_orders: recent,
      };
    }
    return { ok: true, order: parseOrderRow(match), recent_orders: recent };
  }

  if (recent.length === 0) {
    return { ok: false, error: 'You have no orders yet.', recent_orders: [] };
  }

  return { ok: true, order: recent[0], recent_orders: recent };
}

export function cancelOrder(
  user: User,
  orderId: string,
  reason?: string
): { ok: boolean; error?: string; code?: string; order?: OrderRecord } {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
    .get(orderId.trim(), user.id) as Record<string, unknown> | undefined;
  if (!row) {
    return { ok: false, code: 'ORDER_NOT_FOUND', error: `Order "${orderId}" not found for your account.` };
  }

  const order = parseOrderRow(row);
  if (order.status === 'CANCELLED') {
    return { ok: false, code: 'ALREADY_CANCELLED', error: 'Order is already cancelled.', order };
  }
  if (order.status !== 'PLACED' && order.status !== 'ACCEPTED') {
    return {
      ok: false,
      code: 'CANNOT_CANCEL',
      error: `Order cannot be cancelled once it is ${order.status}.`,
      order,
    };
  }

  stopOrderSimulation(order.id);
  const now = new Date().toISOString();
  const timeline = [
    ...order.timeline,
    {
      status: 'CANCELLED' as const,
      timestamp: now,
      note: reason?.trim() ? `Cancelled by user: ${reason.trim()}` : 'Cancelled by user',
    },
  ];

  db.prepare('UPDATE orders SET status = ?, timeline_json = ?, updated_at = ? WHERE id = ?').run(
    'CANCELLED',
    JSON.stringify(timeline),
    now,
    order.id
  );

  const updated: OrderRecord = {
    ...order,
    status: 'CANCELLED',
    timeline,
    updated_at: now,
  };
  emitOrderUpdate(updated);
  return { ok: true, order: updated };
}

/**
 * G2: Preference memory derived from the user's past orders.
 */
export function getUserOrderMemory(user: User): {
  total_orders: number;
  usual: {
    dish_id: string;
    dish_name: string;
    restaurant_id: string;
    restaurant_name: string;
    order_count: number;
    unit_price: number;
  } | null;
  top_dishes: Array<{
    dish_id: string;
    dish_name: string;
    restaurant_id: string;
    restaurant_name: string;
    order_count: number;
    unit_price: number;
  }>;
  avg_spend: number;
} {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM orders WHERE user_id = ? AND status != 'CANCELLED' ORDER BY created_at DESC LIMIT 30")
    .all(user.id) as Array<Record<string, unknown>>;

  const orders = rows.map(parseOrderRow);
  const dishCounts = new Map<
    string,
    {
      dish_id: string;
      dish_name: string;
      restaurant_id: string;
      restaurant_name: string;
      order_count: number;
      unit_price: number;
    }
  >();

  let totalSpend = 0;
  for (const ord of orders) {
    totalSpend += ord.total;
    for (const item of ord.items) {
      const prev = dishCounts.get(item.dish_id);
      if (prev) {
        prev.order_count += item.quantity;
      } else {
        dishCounts.set(item.dish_id, {
          dish_id: item.dish_id,
          dish_name: item.name,
          restaurant_id: item.restaurant_id,
          restaurant_name: item.restaurant_name,
          order_count: item.quantity,
          unit_price: item.unit_price,
        });
      }
    }
  }

  const top = Array.from(dishCounts.values()).sort((a, b) => b.order_count - a.order_count);
  return {
    total_orders: orders.length,
    usual: top[0] ?? null,
    top_dishes: top.slice(0, 5),
    avg_spend: orders.length > 0 ? Math.round(totalSpend / orders.length) : 0,
  };
}
