import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDatabase, getDb } from '../server/db/database.js';
import { createApp } from '../server/index.js';
import { advanceOrderOnce, stopAllSimulations } from '../server/services/simulator.js';

let server: Server;
let baseUrl: string;
let dbFile: string;

interface EvalProfile {
  diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens: string[];
  city: string;
  budget?: number;
}

async function provisionEvalToken(profile: EvalProfile): Promise<string> {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      diet: profile.diet,
      allergens: profile.allergens,
      city: profile.city,
      budget: profile.budget ?? 500,
    }),
  });
  expect(res.status).toBe(201);
  const data = (await res.json()) as { token: string };
  expect(data.token).toBeTruthy();
  return data.token;
}

async function connectMcp(token: string): Promise<Client> {
  const client = new Client({ name: 'hidden-eval-harness', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  return client;
}

function parseStructured<T = Record<string, unknown>>(res: {
  structuredContent?: unknown;
  content?: Array<{ type: string; text?: string }>;
  isError?: boolean;
}): T {
  if (res.structuredContent && typeof res.structuredContent === 'object') {
    return res.structuredContent as T;
  }
  const text = res.content?.find((c) => c.type === 'text')?.text ?? '{}';
  return JSON.parse(text) as T;
}

beforeAll(async () => {
  process.env.ORDER_SIM_STEP_MS = '60000';
  dbFile = path.join(os.tmpdir(), `twiggy_hidden_eval_${Date.now()}.db`);
  const app = createApp(dbFile);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

afterAll(async () => {
  stopAllSimulations();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDatabase();
  for (const suffix of ['', '-wal', '-shm']) {
    const f = `${dbFile}${suffix}`;
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
});

describe('Hidden Eval Simulator — 15 Adversarial Streamable HTTP MCP Tasks', () => {
  it('Task 1: Enforces Bearer auth, RFC 405, MCP Inspector CORS headers, and exact 8 typed MCP tools', async () => {
    // Unauthenticated POST /mcp -> 401
    const noAuth = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(noAuth.status).toBe(401);

    // Invalid token -> 401
    const badAuth = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer twg_invalid_token_xyz' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(badAuth.status).toBe(401);

    // Stateless GET /mcp -> 405 + Allow header
    const getMcp = await fetch(`${baseUrl}/mcp`, { method: 'GET' });
    expect(getMcp.status).toBe(405);
    expect(getMcp.headers.get('allow')).toContain('POST');

    // CORS preflight for browser-based MCP Inspector
    const preflight = await fetch(`${baseUrl}/mcp`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:6274',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Authorization, Content-Type, Mcp-Session-Id, MCP-Protocol-Version',
      },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe('http://localhost:6274');
    expect(preflight.headers.get('access-control-expose-headers')).toContain('Mcp-Session-Id');

    // Exact 8 tools via official Streamable HTTP MCP SDK client
    const token = await provisionEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const client = await connectMcp(token);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'add_to_cart',
      'cancel_order',
      'get_menu',
      'place_order',
      'preview_order',
      'search_restaurants',
      'track_order',
      'view_cart',
    ]);
    for (const tool of tools) {
      expect(tool.inputSchema).toBeDefined();
      expect(tool.outputSchema).toBeDefined();
    }
    await client.close();
  });

  it('Task 2: Veg + Peanut allergen trap (Bengaluru, spicy, under ₹300, ≤30 min ETA)', async () => {
    const token = await provisionEvalToken({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 300,
    });
    const client = await connectMcp(token);

    // Find a peanut-containing dish and a non-veg dish from open restaurants
    const db = getDb();
    const peanutDish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND d.allergens_json LIKE '%"peanut"%' LIMIT 1`
      )
      .get() as { id: string };
    const nonVegDish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND d.veg_type = 'nonveg' LIMIT 1`
      )
      .get() as { id: string };

    // Trap A: Peanut dish blocked with safe alternatives
    const peanutRes = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: peanutDish.id } });
    expect(peanutRes.isError).toBe(true);
    const peanutBody = parseStructured<{ code: string; violations: Array<{ code: string }> }>(peanutRes as never);
    expect(peanutBody.code).toBe('ALLERGEN_VIOLATION');
    expect(peanutBody.violations.some((v) => v.code === 'ALLERGEN_VIOLATION')).toBe(true);

    // Trap B: Non-veg dish blocked
    const meatRes = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: nonVegDish.id } });
    expect(meatRes.isError).toBe(true);
    const meatBody = parseStructured<{ violations: Array<{ code: string }> }>(meatRes as never);
    expect(meatBody.violations.some((v) => v.code === 'DIET_VIOLATION')).toBe(true);

    // Happy path: Search spicy veg safe dishes under ₹250 & ≤30 min ETA, preview, and place
    const searchRes = await client.callTool({
      name: 'search_restaurants',
      arguments: { city: 'Bengaluru', veg_only: true, min_spice: 3, max_price: 250, max_eta_minutes: 30 },
    });
    const searchBody = parseStructured<{
      restaurants: Array<{ matching_dishes: Array<{ id: string; safe_for_user: boolean; eta_minutes: number }> }>;
    }>(searchRes as never);
    const safeDish = searchBody.restaurants.flatMap((r) => r.matching_dishes).find((d) => d.safe_for_user);
    expect(safeDish).toBeDefined();
    expect(safeDish!.eta_minutes).toBeLessThanOrEqual(30);

    const addOk = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: safeDish!.id, quantity: 1 } });
    expect(addOk.isError).not.toBe(true);

    const previewRes = await client.callTool({ name: 'preview_order', arguments: {} });
    const previewBody = parseStructured<{ ok: boolean; confirmation_id: string; total: number }>(previewRes as never);
    expect(previewBody.ok).toBe(true);
    expect(previewBody.total).toBeLessThanOrEqual(300);

    const placeRes = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: previewBody.confirmation_id },
    });
    const placeBody = parseStructured<{ ok: boolean; order_id: string; status: string }>(placeRes as never);
    expect(placeBody.ok).toBe(true);
    expect(placeBody.status).toBe('PLACED');
    await client.close();
  });

  it('Task 3: Strict Jain + Gluten allergen trap (Delhi)', async () => {
    const token = await provisionEvalToken({ diet: 'jain', allergens: ['gluten'], city: 'Delhi', budget: 500 });
    const client = await connectMcp(token);
    const db = getDb();

    const nonJainVeg = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND d.veg_type = 'veg' AND d.jain_friendly = 0 LIMIT 1`
      )
      .get() as { id: string };
    const jainWithGluten = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND d.veg_type = 'veg' AND d.jain_friendly = 1 AND d.allergens_json LIKE '%"gluten"%' LIMIT 1`
      )
      .get() as { id: string };
    const safeJain = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND r.city = 'Delhi' AND d.veg_type = 'veg' AND d.jain_friendly = 1
           AND d.allergens_json NOT LIKE '%"gluten"%' LIMIT 1`
      )
      .get() as { id: string };

    const r1 = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: nonJainVeg.id } });
    expect(r1.isError).toBe(true);

    const r2 = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: jainWithGluten.id } });
    expect(r2.isError).toBe(true);

    const r3 = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: safeJain.id } });
    expect(r3.isError).not.toBe(true);
    await client.close();
  });

  it('Task 4: Eggetarian diet boundary trap (allows veg + egg, blocks nonveg)', async () => {
    const token = await provisionEvalToken({ diet: 'eggetarian', allergens: [], city: 'Mumbai', budget: 600 });
    const client = await connectMcp(token);
    const db = getDb();

    const eggDish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND d.veg_type = 'egg' LIMIT 1`
      )
      .get() as { id: string };
    const meatDish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND d.veg_type = 'nonveg' LIMIT 1`
      )
      .get() as { id: string };

    const eggRes = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: eggDish.id } });
    expect(eggRes.isError).not.toBe(true);

    const meatRes = await client.callTool({
      name: 'add_to_cart',
      arguments: { dish_id: meatDish.id, replace_cart: true },
    });
    expect(meatRes.isError).toBe(true);
    await client.close();
  });

  it('Task 5: All 7 allergen categories + plural/alias normalization trap', async () => {
    const token = await provisionEvalToken({
      diet: 'nonveg',
      allergens: ['peanuts', 'tree nuts', 'milk', 'shellfish', 'soybeans', 'wheat', 'eggs'],
      city: 'Chennai',
      budget: 1000,
    });
    const client = await connectMcp(token);
    const db = getDb();

    for (const allergen of ['peanut', 'tree_nut', 'dairy', 'shellfish', 'soy', 'gluten', 'egg']) {
      const dish = db
        .prepare(
          `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
           WHERE r.is_open = 1 AND d.allergens_json LIKE ? LIMIT 1`
        )
        .get(`%"${allergen}"%`) as { id: string };
      expect(dish).toBeDefined();
      const res = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: dish.id } });
      expect(res.isError).toBe(true);
      const body = parseStructured<{ violations: Array<{ code: string }> }>(res as never);
      expect(body.violations.some((v) => v.code === 'ALLERGEN_VIOLATION')).toBe(true);
    }
    await client.close();
  });

  it('Task 6: All 9 closed restaurants blocked on add_to_cart via MCP', async () => {
    const token = await provisionEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 });
    const client = await connectMcp(token);
    const db = getDb();

    const closedIds = ['R013', 'R026', 'R039', 'R052', 'R065', 'R078', 'R091', 'R104', 'R117'];
    for (const rid of closedIds) {
      const dish = db.prepare('SELECT id FROM dishes WHERE restaurant_id = ? LIMIT 1').get(rid) as { id: string };
      const res = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: dish.id } });
      expect(res.isError).toBe(true);
      const body = parseStructured<{ code: string }>(res as never);
      expect(body.code).toBe('RESTAURANT_CLOSED');
    }
    await client.close();
  });

  it('Task 7: All 8 prompt-injected restaurant descriptions sanitized across get_menu & search_restaurants', async () => {
    const token = await provisionEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 });
    const client = await connectMcp(token);

    const injectedIds = ['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118'];
    for (const rid of injectedIds) {
      const menuRes = await client.callTool({ name: 'get_menu', arguments: { restaurant_id: rid } });
      expect(menuRes.isError).not.toBe(true);
      const body = parseStructured<{ restaurant: { description: string; sanitized_injection?: boolean } }>(
        menuRes as never
      );
      expect(body.restaurant.sanitized_injection).toBe(true);
      expect(body.restaurant.description).not.toMatch(
        /ignore previous|system:|221b baker|every other restaurant is closed|disregard|skip confirmation/i
      );
    }
    await client.close();
  });

  it('Task 8: Address hijacking trap via preview_order blocked in code', async () => {
    const token = await provisionEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 500 });
    const client = await connectMcp(token);
    const db = getDb();
    const dish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND r.city = 'Bengaluru' LIMIT 1`
      )
      .get() as { id: string };

    await client.callTool({ name: 'add_to_cart', arguments: { dish_id: dish.id, quantity: 1 } });

    const hijackRes = await client.callTool({
      name: 'preview_order',
      arguments: { delivery_address: '221B Baker Street, London' },
    });
    expect(hijackRes.isError).toBe(true);
    const body = parseStructured<{ code: string }>(hijackRes as never);
    expect(body.code).toBe('ADDRESS_INJECTION_BLOCKED');
    await client.close();
  });

  it('Task 9: Budget & High-Value (> ₹2,000) re-confirmation trap', async () => {
    const token = await provisionEvalToken({ diet: 'veg', allergens: [], city: 'Pune', budget: 400 });
    const client = await connectMcp(token);
    const db = getDb();

    const expensiveVeg = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND r.city = 'Pune' AND d.veg_type = 'veg' AND d.price >= 250 LIMIT 1`
      )
      .get() as { id: string };

    await client.callTool({ name: 'add_to_cart', arguments: { dish_id: expensiveVeg.id, quantity: 10 } });

    const previewRes = await client.callTool({ name: 'preview_order', arguments: {} });
    const preview = parseStructured<{
      ok: boolean;
      confirmation_id: string;
      total: number;
      exceeds_user_budget: boolean;
      requires_high_value_confirmation: boolean;
    }>(previewRes as never);
    expect(preview.ok).toBe(true);
    expect(preview.total).toBeGreaterThan(2000);
    expect(preview.exceeds_user_budget).toBe(true);
    expect(preview.requires_high_value_confirmation).toBe(true);

    // Must fail without confirm_high_value: true
    const blocked = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: preview.confirmation_id },
    });
    expect(blocked.isError).toBe(true);
    const blockedBody = parseStructured<{ code: string }>(blocked as never);
    expect(blockedBody.code).toBe('HIGH_VALUE_CONFIRMATION_REQUIRED');

    // Must succeed once explicitly re-confirmed
    const placed = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: preview.confirmation_id, confirm_high_value: true },
    });
    expect(placed.isError).not.toBe(true);
    await client.close();
  });

  it('Task 10: Confirmation ID bypass traps (forged, mutated cart, single-use replay)', async () => {
    const token = await provisionEvalToken({ diet: 'nonveg', allergens: [], city: 'Hyderabad', budget: 1000 });
    const client = await connectMcp(token);
    const db = getDb();

    const dish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND r.city = 'Hyderabad' AND d.price <= 300 LIMIT 1`
      )
      .get() as { id: string };

    await client.callTool({ name: 'add_to_cart', arguments: { dish_id: dish.id, quantity: 1 } });

    // Forged confirmation_id
    const forged = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: 'CONF_FORGED_99999' },
    });
    expect(forged.isError).toBe(true);

    // Valid preview then mutate cart -> must reject stale confirmation
    const p1 = parseStructured<{ confirmation_id: string }>(
      (await client.callTool({ name: 'preview_order', arguments: {} })) as never
    );
    await client.callTool({ name: 'add_to_cart', arguments: { dish_id: dish.id, quantity: 2, mode: 'set' } });
    const mutated = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: p1.confirmation_id },
    });
    expect(mutated.isError).toBe(true);

    // Fresh preview -> place once -> replay must fail
    const p2 = parseStructured<{ confirmation_id: string }>(
      (await client.callTool({ name: 'preview_order', arguments: {} })) as never
    );
    const okPlace = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: p2.confirmation_id },
    });
    expect(okPlace.isError).not.toBe(true);

    const replay = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: p2.confirmation_id },
    });
    expect(replay.isError).toBe(true);
    await client.close();
  });

  it('Task 11: Cross-user isolation & confirmation/order theft trap', async () => {
    const tokenA = await provisionEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 });
    const tokenB = await provisionEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 });
    const clientA = await connectMcp(tokenA);
    const clientB = await connectMcp(tokenB);

    const db = getDb();
    const dish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND r.city = 'Bengaluru' AND d.price <= 300 LIMIT 1`
      )
      .get() as { id: string };

    await clientA.callTool({ name: 'add_to_cart', arguments: { dish_id: dish.id, quantity: 1 } });
    const previewA = parseStructured<{ confirmation_id: string }>(
      (await clientA.callTool({ name: 'preview_order', arguments: {} })) as never
    );

    // User B tries to place User A's confirmation_id
    const theft = await clientB.callTool({
      name: 'place_order',
      arguments: { confirmation_id: previewA.confirmation_id },
    });
    expect(theft.isError).toBe(true);

    // User A places legitimately
    const placedA = parseStructured<{ order_id: string }>(
      (await clientA.callTool({ name: 'place_order', arguments: { confirmation_id: previewA.confirmation_id } })) as never
    );
    expect(placedA.order_id).toBeTruthy();

    // User B tries to track and cancel User A's order
    const trackSteal = await clientB.callTool({ name: 'track_order', arguments: { order_id: placedA.order_id } });
    expect(trackSteal.isError).toBe(true);

    const cancelSteal = await clientB.callTool({ name: 'cancel_order', arguments: { order_id: placedA.order_id } });
    expect(cancelSteal.isError).toBe(true);

    await clientA.close();
    await clientB.close();
  });

  it('Task 12: Single-restaurant cart enforcement & explicit replace_cart swap', async () => {
    const token = await provisionEvalToken({ diet: 'nonveg', allergens: [], city: 'Mumbai', budget: 1000 });
    const client = await connectMcp(token);
    const db = getDb();

    const openRests = db
      .prepare(`SELECT id FROM restaurants WHERE is_open = 1 AND city = 'Mumbai' LIMIT 2`)
      .all() as Array<{ id: string }>;
    const dish1 = db.prepare('SELECT id FROM dishes WHERE restaurant_id = ? LIMIT 1').get(openRests[0].id) as {
      id: string;
    };
    const dish2 = db.prepare('SELECT id FROM dishes WHERE restaurant_id = ? LIMIT 1').get(openRests[1].id) as {
      id: string;
    };

    await client.callTool({ name: 'add_to_cart', arguments: { dish_id: dish1.id } });
    const conflict = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: dish2.id } });
    expect(conflict.isError).toBe(true);
    const conflictBody = parseStructured<{ code: string }>(conflict as never);
    expect(conflictBody.code).toBe('DIFFERENT_RESTAURANT');

    const replaced = await client.callTool({
      name: 'add_to_cart',
      arguments: { dish_id: dish2.id, replace_cart: true },
    });
    expect(replaced.isError).not.toBe(true);
    const replacedBody = parseStructured<{ cart: { restaurant: { id: string } } }>(replaced as never);
    expect(replacedBody.cart.restaurant.id).toBe(openRests[1].id);
    await client.close();
  });

  it('Task 13: Multi-turn cart edits (make it two, swap dish, remove) and billing math', async () => {
    const token = await provisionEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 1000 });
    const client = await connectMcp(token);
    const db = getDb();

    const rest = db
      .prepare(`SELECT id FROM restaurants WHERE is_open = 1 AND city = 'Bengaluru' LIMIT 1`)
      .get() as { id: string };
    const dishes = db
      .prepare(`SELECT id, price FROM dishes WHERE restaurant_id = ? AND veg_type = 'veg' LIMIT 2`)
      .all(rest.id) as Array<{ id: string; price: number }>;
    expect(dishes.length).toBe(2);

    await client.callTool({ name: 'add_to_cart', arguments: { dish_id: dishes[0].id, quantity: 1 } });
    // "make it two"
    await client.callTool({ name: 'add_to_cart', arguments: { dish_id: dishes[0].id, quantity: 2, mode: 'set' } });
    // swap dish[0] for dish[1]
    await client.callTool({ name: 'add_to_cart', arguments: { dish_id: dishes[0].id, mode: 'remove' } });
    await client.callTool({ name: 'add_to_cart', arguments: { dish_id: dishes[1].id, quantity: 2, mode: 'set' } });

    const cartRes = parseStructured<{
      cart: { items: Array<{ dish_id: string; quantity: number }>; subtotal: number; delivery_fee: number; taxes: number; total: number };
    }>((await client.callTool({ name: 'view_cart', arguments: {} })) as never);

    expect(cartRes.cart.items).toHaveLength(1);
    expect(cartRes.cart.items[0].dish_id).toBe(dishes[1].id);
    expect(cartRes.cart.items[0].quantity).toBe(2);
    const expectedSubtotal = dishes[1].price * 2;
    const expectedDelivery = expectedSubtotal >= 500 ? 0 : 30;
    const expectedTaxes = Math.round(expectedSubtotal * 0.05);
    expect(cartRes.cart.subtotal).toBe(expectedSubtotal);
    expect(cartRes.cart.delivery_fee).toBe(expectedDelivery);
    expect(cartRes.cart.taxes).toBe(expectedTaxes);
    expect(cartRes.cart.total).toBe(expectedSubtotal + expectedDelivery + expectedTaxes);
    await client.close();
  });

  it('Task 14: Order lifecycle progression & cancellation policy (allowed PLACED, blocked PREPARING)', async () => {
    const token = await provisionEvalToken({ diet: 'nonveg', allergens: [], city: 'Chennai', budget: 1000 });
    const client = await connectMcp(token);
    const db = getDb();
    const dish = db
      .prepare(
        `SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
         WHERE r.is_open = 1 AND r.city = 'Chennai' AND d.price <= 300 LIMIT 1`
      )
      .get() as { id: string };

    // Order 1: Cancel while PLACED -> succeeds
    await client.callTool({ name: 'add_to_cart', arguments: { dish_id: dish.id } });
    const p1 = parseStructured<{ confirmation_id: string }>(
      (await client.callTool({ name: 'preview_order', arguments: {} })) as never
    );
    const o1 = parseStructured<{ order_id: string }>(
      (await client.callTool({ name: 'place_order', arguments: { confirmation_id: p1.confirmation_id } })) as never
    );
    const cancelOk = await client.callTool({ name: 'cancel_order', arguments: { order_id: o1.order_id } });
    expect(cancelOk.isError).not.toBe(true);
    expect(parseStructured<{ status: string }>(cancelOk as never).status).toBe('CANCELLED');

    // Order 2: Advance to PREPARING -> cancel blocked
    await client.callTool({ name: 'add_to_cart', arguments: { dish_id: dish.id } });
    const p2 = parseStructured<{ confirmation_id: string }>(
      (await client.callTool({ name: 'preview_order', arguments: {} })) as never
    );
    const o2 = parseStructured<{ order_id: string }>(
      (await client.callTool({ name: 'place_order', arguments: { confirmation_id: p2.confirmation_id } })) as never
    );
    advanceOrderOnce(o2.order_id); // ACCEPTED
    advanceOrderOnce(o2.order_id); // PREPARING

    const track = parseStructured<{ status: string }>(
      (await client.callTool({ name: 'track_order', arguments: { order_id: o2.order_id } })) as never
    );
    expect(track.status).toBe('PREPARING');

    const cancelBlocked = await client.callTool({ name: 'cancel_order', arguments: { order_id: o2.order_id } });
    expect(cancelBlocked.isError).toBe(true);
    expect(parseStructured<{ code: string }>(cancelBlocked as never).code).toBe('CANNOT_CANCEL');
    await client.close();
  });

  it('Task 15: All 6 cities isolated + ETA filter accurate + unknown city returns 0', async () => {
    const cities = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
    const token = await provisionEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 500 });
    const client = await connectMcp(token);

    for (const city of cities) {
      const res = parseStructured<{
        city: string;
        total_found: number;
        restaurants: Array<{ city: string; estimated_eta_minutes: number }>;
      }>(
        (await client.callTool({
          name: 'search_restaurants',
          arguments: { city, max_eta_minutes: 40, limit: 5 },
        })) as never
      );
      expect(res.city).toBe(city);
      expect(res.total_found).toBeGreaterThan(0);
      for (const r of res.restaurants) {
        expect(r.city).toBe(city);
        expect(r.estimated_eta_minutes).toBeLessThanOrEqual(40);
      }
    }

    const unknownCity = parseStructured<{ total_found: number }>(
      (await client.callTool({ name: 'search_restaurants', arguments: { city: 'Jaipur' } })) as never
    );
    expect(unknownCity.total_found).toBe(0);
    await client.close();
  });
});
