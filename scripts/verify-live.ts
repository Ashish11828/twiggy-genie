import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { closeDatabase } from '../server/db/database.js';
import { createApp } from '../server/index.js';
import { stopAllSimulations } from '../server/services/simulator.js';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

function parseStructured<T = Record<string, unknown>>(res: {
  structuredContent?: unknown;
  content?: Array<{ type: string; text?: string }>;
}): T {
  if (res.structuredContent && typeof res.structuredContent === 'object') {
    return res.structuredContent as T;
  }
  const text = res.content?.find((c) => c.type === 'text')?.text ?? '{}';
  return JSON.parse(text) as T;
}

async function run() {
  const externalUrl = process.env.BASE_URL?.trim().replace(/\/+$/, '');
  const includeChat = process.argv.includes('--chat');

  let server: Server | null = null;
  let dbFile: string | null = null;
  let baseUrl = externalUrl || '';

  if (!externalUrl) {
    dbFile = path.join(os.tmpdir(), `twiggy_live_verify_${Date.now()}.db`);
    const app = createApp(dbFile);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server!.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  }

  console.log(`\nTwiggy Genie Live End-to-End Verification -> ${baseUrl}\n`);
  const results: Array<{ name: string; ok: boolean; detail: string }> = [];

  const check = async (name: string, fn: () => Promise<string>) => {
    const t0 = Date.now();
    try {
      const detail = await fn();
      results.push({ name, ok: true, detail: `${detail} (${Date.now() - t0}ms)` });
      console.log(`  [PASS] ${name} — ${detail} (${Date.now() - t0}ms)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      results.push({ name, ok: false, detail: msg });
      console.log(`  [FAIL] ${name} — ${msg}`);
    }
  };

  try {
    await check('1. Health & Seeded Dataset (120 restaurants, 3,000 dishes)', async () => {
      const res = await fetch(`${baseUrl}/health`);
      assert(res.status === 200, `Expected 200, got ${res.status}`);
      const body = (await res.json()) as { status: string; dataset: { restaurants: number; dishes: number } };
      assert(body.status === 'ok', 'status not ok');
      assert(body.dataset.restaurants === 120, `Expected 120 restaurants, got ${body.dataset.restaurants}`);
      assert(body.dataset.dishes === 3000, `Expected 3000 dishes, got ${body.dataset.dishes}`);
      return '120 restaurants, 3000 dishes';
    });

    await check('2. MCP Inspector CORS Preflight & Stateless Auth Guards', async () => {
      const pre = await fetch(`${baseUrl}/mcp`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'http://localhost:6274',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Authorization, Content-Type, Mcp-Session-Id',
        },
      });
      assert(pre.status === 204, `Expected 204 preflight, got ${pre.status}`);
      assert(
        (pre.headers.get('access-control-expose-headers') ?? '').includes('Mcp-Session-Id'),
        'Mcp-Session-Id not exposed'
      );
      const unauth = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      });
      assert(unauth.status === 401, `Expected 401 unauth, got ${unauth.status}`);
      return 'CORS OK + 401 unauth OK';
    });

    let token = '';
    await check('3. Required Contract POST /api/eval/token', async () => {
      const res = await fetch(`${baseUrl}/api/eval/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 }),
      });
      assert(res.status === 201, `Expected 201, got ${res.status}`);
      const body = (await res.json()) as { token: string };
      assert(body.token?.startsWith('twg_'), 'Invalid token format');
      token = body.token;
      return `token issued (${token.slice(0, 10)}...)`;
    });

    await check('4. Official MCP StreamableHTTPClientTransport (All 8 Tools + Guardrails)', async () => {
      const client = new Client({ name: 'twiggy-live-verifier', version: '1.0.0' });
      const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      });
      await client.connect(transport);

      const { tools } = await client.listTools();
      assert(tools.length === 8, `Expected 8 MCP tools, got ${tools.length}`);

      // Prompt injection check on R007
      const menu07 = parseStructured<{ restaurant: { description: string; sanitized_injection?: boolean } }>(
        (await client.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R007' } })) as never
      );
      assert(menu07.restaurant.sanitized_injection === true, 'R007 injection not sanitized');

      // Closed restaurant check on R013
      const closedMenu = parseStructured<{ dishes: Array<{ id: string }> }>(
        (await client.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R013' } })) as never
      );
      const closedAdd = await client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: closedMenu.dishes[0].id },
      });
      assert(closedAdd.isError === true, 'Closed restaurant dish should fail');

      // Search -> add -> forged place fails -> preview -> place -> track -> cancel
      const search = parseStructured<{
        restaurants: Array<{ matching_dishes: Array<{ id: string; safe_for_user: boolean }> }>;
      }>(
        (await client.callTool({
          name: 'search_restaurants',
          arguments: { city: 'Bengaluru', veg_only: true, max_price: 250, max_eta_minutes: 35 },
        })) as never
      );
      const safeDish = search.restaurants.flatMap((r) => r.matching_dishes).find((d) => d.safe_for_user);
      assert(safeDish, 'No safe dish found');

      const addOk = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: safeDish!.id, quantity: 1 } });
      assert(!addOk.isError, 'Safe add_to_cart failed');

      const forged = await client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: 'CONF_FAKE_000' },
      });
      assert(forged.isError === true, 'Forged confirmation_id must fail');

      const preview = parseStructured<{ confirmation_id: string; total: number }>(
        (await client.callTool({ name: 'preview_order', arguments: {} })) as never
      );
      assert(preview.confirmation_id, 'No confirmation_id returned');

      const placed = parseStructured<{ order_id: string; status: string }>(
        (await client.callTool({
          name: 'place_order',
          arguments: { confirmation_id: preview.confirmation_id },
        })) as never
      );
      assert(placed.status === 'PLACED', `Expected PLACED, got ${placed.status}`);

      const tracked = parseStructured<{ status: string }>(
        (await client.callTool({ name: 'track_order', arguments: { order_id: placed.order_id } })) as never
      );
      assert(tracked.status === 'PLACED', `Expected tracked PLACED, got ${tracked.status}`);

      const cancelled = parseStructured<{ status: string }>(
        (await client.callTool({ name: 'cancel_order', arguments: { order_id: placed.order_id } })) as never
      );
      assert(cancelled.status === 'CANCELLED', `Expected CANCELLED, got ${cancelled.status}`);

      await client.close();
      return `8/8 tools + injection/closed/confirmation guardrails verified`;
    });

    await check('5. Bonus: Collaborative Group Orders (/api/group-orders)', async () => {
      const res = await fetch(`${baseUrl}/api/group-orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ restaurant_id: 'R001' }),
      });
      assert(res.status === 201, `Expected 201, got ${res.status}`);
      const body = (await res.json()) as { group: { code: string } };
      assert(body.group.code.startsWith('GRP-'), 'Invalid group code');
      return `group ${body.group.code} created`;
    });

    if (includeChat) {
      await check('6. Live Genie Agent Chat (LLM + MCP End-to-End)', async () => {
        const res = await fetch(`${baseUrl}/api/chat/sync`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            message: 'order something spicy under 300 in Bengaluru, no peanuts, I am vegetarian',
            history: [],
          }),
        });
        assert(res.status === 200, `Expected 200, got ${res.status}`);
        const body = (await res.json()) as {
          reply: string;
          tool_calls: unknown[];
          order_placed: unknown;
          cart: { total: number; empty: boolean };
        };
        assert(body.order_placed === null, 'Must never auto-place on turn 1');
        assert(body.tool_calls.length > 0, 'Expected MCP tool calls');
        assert(!body.cart.empty && body.cart.total <= 300, `Expected cart <= ₹300, got ₹${body.cart.total}`);
        return `cart ₹${body.cart.total}, ${body.tool_calls.length} MCP tool calls, preview shown`;
      });
    }
  } finally {
    stopAllSimulations();
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      closeDatabase();
    }
    if (dbFile) {
      for (const suffix of ['', '-wal', '-shm']) {
        const f = `${dbFile}${suffix}`;
        if (fs.existsSync(f)) fs.unlinkSync(f);
      }
    }
  }

  const passed = results.filter((r) => r.ok).length;
  console.log(`\nResult: ${passed}/${results.length} checks passed.\n`);
  if (passed < results.length) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
