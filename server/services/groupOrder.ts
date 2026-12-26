import crypto from 'node:crypto';
import { getDb } from '../db/database.js';
import type { GroupOrderView, User } from '../types.js';
import { addToCart } from './commerce.js';
import { checkDishSafety } from './guardrails.js';

export function createGroupOrder(user: User, restaurantId: string): GroupOrderView {
  const db = getDb();
  const rest = db
    .prepare('SELECT id, name, city, is_open FROM restaurants WHERE UPPER(id) = UPPER(?)')
    .get(restaurantId.trim()) as
    | { id: string; name: string; city: string; is_open: number }
    | undefined;
  if (!rest) {
    throw new Error(`Restaurant "${restaurantId}" not found`);
  }
  if (!rest.is_open) {
    throw new Error(`${rest.name} is currently closed and cannot start a group order`);
  }

  const code = `GRP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  db.prepare(`
    INSERT INTO group_orders (code, host_user_id, host_name, restaurant_id, restaurant_name, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'OPEN', ?)
  `).run(code, user.id, user.name, rest.id, rest.name, new Date().toISOString());

  return getGroupOrder(code)!;
}

export function getGroupOrder(code: string): GroupOrderView | null {
  const db = getDb();
  const g = db
    .prepare(`
      SELECT g.*, r.city as restaurant_city
      FROM group_orders g
      JOIN restaurants r ON r.id = g.restaurant_id
      WHERE UPPER(g.code) = UPPER(?)
    `)
    .get(code.trim()) as Record<string, unknown> | undefined;
  if (!g) return null;

  const items = db
    .prepare('SELECT * FROM group_order_items WHERE group_code = ? ORDER BY id ASC')
    .all(String(g.code)) as Array<Record<string, unknown>>;

  const mapped = items.map((it) => {
    const price = Number(it.price);
    const qty = Number(it.quantity);
    return {
      id: Number(it.id),
      member_name: String(it.member_name),
      dish_id: String(it.dish_id),
      dish_name: String(it.dish_name),
      price,
      quantity: qty,
      line_total: price * qty,
    };
  });

  return {
    code: String(g.code),
    host_name: String(g.host_name),
    restaurant_id: String(g.restaurant_id),
    restaurant_name: String(g.restaurant_name),
    restaurant_city: String(g.restaurant_city),
    status: g.status as 'OPEN' | 'CHECKED_OUT',
    items: mapped,
    subtotal: mapped.reduce((s, i) => s + i.line_total, 0),
    created_at: String(g.created_at),
  };
}

export function addGroupOrderItem(
  code: string,
  memberName: string,
  dishId: string,
  quantity = 1
): GroupOrderView {
  const db = getDb();
  const group = getGroupOrder(code);
  if (!group) throw new Error('Group order not found');
  if (group.status !== 'OPEN') throw new Error('Group order is already closed');

  const dish = db
    .prepare('SELECT * FROM dishes WHERE UPPER(id) = UPPER(?) AND restaurant_id = ?')
    .get(dishId.trim(), group.restaurant_id) as Record<string, unknown> | undefined;
  if (!dish) {
    throw new Error(`Dish "${dishId}" does not belong to ${group.restaurant_name}`);
  }

  // Also check host's allergen safety if member didn't specify otherwise (warning info)
  const host = db
    .prepare('SELECT diet, allergens_json FROM users WHERE id = (SELECT host_user_id FROM group_orders WHERE code = ?)')
    .get(group.code) as { diet: string; allergens_json: string } | undefined;

  if (host) {
    const hostAllergens = JSON.parse(host.allergens_json || '[]') as string[];
    const safety = checkDishSafety(
      {
        id: String(dish.id),
        restaurant_id: String(dish.restaurant_id),
        name: String(dish.name),
        veg_type: dish.veg_type as 'veg' | 'egg' | 'nonveg',
        jain_friendly: Boolean(dish.jain_friendly),
        spice_level: Number(dish.spice_level),
        allergens: JSON.parse(String(dish.allergens_json || '[]')),
        price: Number(dish.price),
        prep_minutes: Number(dish.prep_minutes),
        rating: Number(dish.rating),
      },
      { diet: 'nonveg', allergens: hostAllergens }
    );
    if (!safety.safe) {
      throw new Error(
        `Cannot add "${dish.name}" to group order: host has a declared allergen (${safety.violations[0].detail}).`
      );
    }
  }

  const qty = Math.max(1, Math.min(20, Math.floor(Number(quantity) || 1)));
  db.prepare(`
    INSERT INTO group_order_items (group_code, member_name, dish_id, dish_name, price, quantity, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    group.code,
    memberName.trim().slice(0, 40) || 'Friend',
    String(dish.id),
    String(dish.name),
    Number(dish.price),
    qty,
    new Date().toISOString()
  );

  return getGroupOrder(group.code)!;
}

export function syncGroupOrderToHostCart(user: User, code: string) {
  const db = getDb();
  const groupRow = db
    .prepare('SELECT * FROM group_orders WHERE UPPER(code) = UPPER(?) AND host_user_id = ?')
    .get(code.trim(), user.id) as Record<string, unknown> | undefined;
  if (!groupRow) {
    throw new Error('Group order not found or you are not the host');
  }

  const group = getGroupOrder(String(groupRow.code))!;
  if (group.items.length === 0) {
    throw new Error('No items have been added to this group order yet');
  }

  const rest = db
    .prepare('SELECT is_open, name FROM restaurants WHERE id = ?')
    .get(group.restaurant_id) as { is_open: number; name: string } | undefined;
  if (!rest || !rest.is_open) {
    throw new Error(`${rest?.name ?? group.restaurant_name} is currently closed and cannot accept orders`);
  }

  const skipped: Array<{ dish_name: string; member_name: string; reason: string }> = [];
  let addedCount = 0;

  // Clear host cart and invalidate stale confirmations before syncing group items
  db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
  db.prepare('UPDATE order_confirmations SET used = 1 WHERE user_id = ? AND used = 0').run(user.id);

  for (const item of group.items) {
    const res = addToCart(user, {
      dish_id: item.dish_id,
      quantity: item.quantity,
      replace_cart: addedCount === 0,
      added_by: item.member_name,
    });
    if (res.ok) {
      addedCount++;
    } else {
      skipped.push({
        dish_name: item.dish_name,
        member_name: item.member_name,
        reason: res.error ?? 'Blocked by dietary/allergen guardrail',
      });
    }
  }

  return { group, addedCount, skipped };
}
