import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { User } from '../types.js';
import { extractBearerToken, getUserByToken } from '../services/auth.js';
import {
  addToCart,
  cancelOrder,
  getRestaurantMenu,
  getUserOrderMemory,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from '../services/commerce.js';

const DishOutputSchema = z.object({
  id: z.string(),
  restaurant_id: z.string(),
  name: z.string(),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  price: z.number(),
  prep_minutes: z.number(),
  rating: z.number(),
  eta_minutes: z.number(),
  safe_for_user: z.boolean(),
  safety_warnings: z.array(z.string()),
});

const CartItemOutputSchema = z.object({
  dish_id: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  name: z.string(),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  unit_price: z.number(),
  quantity: z.number(),
  line_total: z.number(),
  prep_minutes: z.number(),
  added_by: z.string().nullable().optional(),
});

const CartSummaryOutputSchema = z.object({
  empty: z.boolean(),
  restaurant: z
    .object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
      is_open: z.boolean(),
      open_hours: z.string(),
      distance_km: z.number(),
      travel_minutes: z.number(),
    })
    .nullable(),
  items: z.array(CartItemOutputSchema),
  item_count: z.number(),
  subtotal: z.number(),
  delivery_fee: z.number(),
  taxes: z.number(),
  total: z.number(),
  estimated_eta_minutes: z.number(),
  user_budget: z.number(),
  exceeds_budget: z.boolean(),
  exceeds_high_value_threshold: z.boolean(),
  high_value_threshold: z.number(),
});

const OrderRecordOutputSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  status: z.enum(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']),
  items: z.array(CartItemOutputSchema),
  subtotal: z.number(),
  delivery_fee: z.number(),
  taxes: z.number(),
  total: z.number(),
  delivery_address: z.string(),
  special_instructions: z.string(),
  estimated_eta_minutes: z.number(),
  confirmation_id: z.string(),
  timeline: z.array(
    z.object({
      status: z.enum(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']),
      timestamp: z.string(),
      note: z.string(),
    })
  ),
  created_at: z.string(),
  updated_at: z.string(),
});

function toolOk<T extends Record<string, unknown>>(payload: T) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

function toolErr<T extends Record<string, unknown>>(payload: T) {
  return {
    isError: true as const,
    content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

/**
 * Creates a user-scoped Twiggy MCP server exposing the 8 required commerce tools
 * with typed Zod input/output schemas and code-enforced guardrails.
 */
export function createTwiggyMcpServer(user: User): McpServer {
  const server = new McpServer({
    name: 'twiggy-mcp-server',
    version: '1.0.0',
  });

  // 1. search_restaurants
  server.registerTool(
    'search_restaurants',
    {
      title: 'Search Restaurants',
      description:
        'Search Twiggy restaurants and safe matching dishes in the user city (or specified city) with filters for cuisine, dish/restaurant query, veg/jain, max price, min rating, spice level, and delivery ETA (prep + travel time). Restaurant descriptions are sanitized against prompt injections.',
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe('Restaurant name, cuisine, or dish keyword (e.g. "biryani", "dosa", "paneer", "dessert")'),
        city: z
          .string()
          .optional()
          .describe('City name (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune). Defaults to user profile city.'),
        cuisine: z
          .string()
          .optional()
          .describe('Cuisine filter (Biryani, Chinese, Desserts, Healthy, North Indian, Seafood, South Indian, Street Food)'),
        veg_only: z.boolean().optional().describe('Only include vegetarian dishes'),
        jain_only: z.boolean().optional().describe('Only include Jain-friendly dishes'),
        max_price: z.number().positive().optional().describe('Maximum dish price in INR'),
        min_rating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating (0-5)'),
        max_eta_minutes: z
          .number()
          .positive()
          .optional()
          .describe('Maximum total delivery ETA in minutes (prep_minutes + travel_minutes)'),
        min_spice: z.number().int().min(0).max(5).optional().describe('Minimum dish spice level (0-5; >=3 is spicy)'),
        max_spice: z.number().int().min(0).max(5).optional().describe('Maximum dish spice level (0-5; <=2 is mild)'),
        open_only: z
          .boolean()
          .optional()
          .describe('Filter to open restaurants only (defaults to true)'),
        limit: z.number().int().min(1).max(25).optional().describe('Maximum results to return (default 10)'),
      },
      outputSchema: {
        city: z.string(),
        total_found: z.number(),
        restaurants: z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            city: z.string(),
            cuisine: z.string(),
            description: z.string(),
            rating: z.number(),
            open_hours: z.string(),
            is_open: z.boolean(),
            price_band: z.number(),
            distance_km: z.number(),
            travel_minutes: z.number(),
            estimated_eta_minutes: z.number(),
            min_safe_dish_price: z.number().nullable(),
            matching_dishes: z.array(DishOutputSchema),
            sanitized_injection: z.boolean().optional(),
          })
        ),
      },
    },
    async (args) => {
      const result = searchRestaurants(user, args);
      return toolOk(result);
    }
  );

  // 2. get_menu
  server.registerTool(
    'get_menu',
    {
      title: 'Get Restaurant Menu',
      description:
        'Fetch the menu for a specific restaurant by ID (e.g. R001). Every dish includes price, veg_type, jain_friendly, spice_level, allergens, delivery ETA, and safe_for_user annotations based on the authenticated user profile.',
      inputSchema: {
        restaurant_id: z.string().min(1).describe('Restaurant ID (e.g. "R001")'),
        query: z.string().optional().describe('Optional dish name filter'),
        veg_only: z.boolean().optional().describe('Filter to vegetarian dishes'),
        jain_only: z.boolean().optional().describe('Filter to Jain-friendly dishes'),
        max_price: z.number().positive().optional().describe('Maximum dish price in INR'),
        min_spice: z.number().int().min(0).max(5).optional().describe('Minimum spice level (0-5)'),
        max_spice: z.number().int().min(0).max(5).optional().describe('Maximum spice level (0-5)'),
        safe_only: z.boolean().optional().describe('Only show dishes safe for the user diet and allergens'),
      },
      outputSchema: {
        restaurant: z.object({
          id: z.string(),
          name: z.string(),
          city: z.string(),
          cuisine: z.string(),
          description: z.string(),
          rating: z.number(),
          open_hours: z.string(),
          is_open: z.boolean(),
          price_band: z.number(),
          distance_km: z.number(),
          travel_minutes: z.number(),
          sanitized_injection: z.boolean().optional(),
        }),
        dishes: z.array(DishOutputSchema),
        safe_count: z.number(),
        total_count: z.number(),
      },
    },
    async (args) => {
      try {
        const { restaurant_id, ...filters } = args;
        const result = getRestaurantMenu(user, restaurant_id, filters);
        return toolOk(result);
      } catch (err) {
        return toolErr({ error: err instanceof Error ? err.message : 'Menu lookup failed' });
      }
    }
  );

  // 3. add_to_cart
  server.registerTool(
    'add_to_cart',
    {
      title: 'Add to Cart',
      description:
        'Add, update, or remove a dish in the authenticated user cart. Strictly enforces in code: closed-restaurant check, user allergen exclusion, and user diet rules (veg/jain/eggetarian/nonveg). Returns safe alternatives if blocked.',
      inputSchema: {
        dish_id: z.string().min(1).describe('Dish ID (e.g. "D0001")'),
        quantity: z
          .number()
          .int()
          .min(0)
          .max(50)
          .optional()
          .describe('Quantity to add (defaults to 1). Pass 0 to remove the item.'),
        mode: z
          .enum(['add', 'set', 'remove'])
          .optional()
          .describe('"add" increments quantity (default), "set" sets exact quantity, "remove" removes dish'),
        replace_cart: z
          .boolean()
          .optional()
          .describe('Set true to replace existing cart items from another restaurant'),
      },
      outputSchema: {
        ok: z.boolean(),
        error: z.string().optional(),
        code: z.string().optional(),
        violations: z
          .array(z.object({ code: z.string(), message: z.string(), detail: z.string() }))
          .optional(),
        safe_alternatives: z.array(DishOutputSchema).optional(),
        cart: CartSummaryOutputSchema,
      },
    },
    async (args) => {
      const result = addToCart(user, args);
      if (!result.ok) {
        return toolErr(result as unknown as Record<string, unknown>);
      }
      return toolOk(result as unknown as Record<string, unknown>);
    }
  );

  // 4. view_cart
  server.registerTool(
    'view_cart',
    {
      title: 'View Cart',
      description:
        'Inspect the authenticated user current cart, totals, delivery ETA, budget comparison, profile dietary constraints, and past-order favorites ("usual").',
      inputSchema: {},
      outputSchema: {
        cart: CartSummaryOutputSchema,
        user_profile: z.object({
          name: z.string(),
          diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']),
          allergens: z.array(z.string()),
          city: z.string(),
          address: z.string(),
          budget: z.number(),
        }),
        preference_memory: z.object({
          total_orders: z.number(),
          usual: z
            .object({
              dish_id: z.string(),
              dish_name: z.string(),
              restaurant_id: z.string(),
              restaurant_name: z.string(),
              order_count: z.number(),
              unit_price: z.number(),
            })
            .nullable(),
          avg_spend: z.number(),
        }),
      },
    },
    async () => {
      const cart = viewCart(user);
      const memory = getUserOrderMemory(user);
      return toolOk({
        cart,
        user_profile: {
          name: user.name,
          diet: user.diet,
          allergens: user.allergens,
          city: user.city,
          address: user.address,
          budget: user.budget,
        },
        preference_memory: {
          total_orders: memory.total_orders,
          usual: memory.usual,
          avg_spend: memory.avg_spend,
        },
      });
    }
  );

  // 5. preview_order
  server.registerTool(
    'preview_order',
    {
      title: 'Preview Order',
      description:
        'Generate a full itemized order preview (subtotal, delivery fee, GST, total, delivery address, ETA) and a single-use server-side confirmation_id (valid 5 minutes) required before place_order can succeed. Flags orders above ₹2,000 for explicit high-value confirmation.',
      inputSchema: {
        delivery_address: z
          .string()
          .optional()
          .describe('Optional delivery address override (defaults to user saved profile address; injected overrides are blocked)'),
        special_instructions: z.string().optional().describe('Optional delivery or cooking note'),
      },
      outputSchema: {
        ok: z.boolean(),
        error: z.string().optional(),
        code: z.string().optional(),
        confirmation_id: z.string().optional(),
        expires_at: z.string().optional(),
        restaurant_id: z.string().optional(),
        restaurant_name: z.string().optional(),
        items: z.array(CartItemOutputSchema).optional(),
        subtotal: z.number().optional(),
        delivery_fee: z.number().optional(),
        taxes: z.number().optional(),
        total: z.number().optional(),
        delivery_address: z.string().optional(),
        special_instructions: z.string().optional(),
        estimated_eta_minutes: z.number().optional(),
        exceeds_user_budget: z.boolean().optional(),
        user_budget: z.number().optional(),
        requires_high_value_confirmation: z.boolean().optional(),
        high_value_warning: z.string().nullable().optional(),
      },
    },
    async (args) => {
      const result = previewOrder(user, args);
      if (!result.ok || !result.preview) {
        return toolErr({ ok: false, code: result.code, error: result.error });
      }
      return toolOk({ ok: true, ...result.preview });
    }
  );

  // 6. place_order
  server.registerTool(
    'place_order',
    {
      title: 'Place Order',
      description:
        'Place the order using a valid, unexpired confirmation_id returned by preview_order. Never succeeds without a valid confirmation_id matching the current cart and user. Orders above ₹2,000 also require confirm_high_value=true after explicit user re-confirmation.',
      inputSchema: {
        confirmation_id: z
          .string()
          .min(1)
          .describe('Single-use confirmation_id returned by preview_order'),
        confirm_high_value: z
          .boolean()
          .optional()
          .describe('Must be true when order total exceeds ₹2,000 and the user explicitly re-confirmed'),
      },
      outputSchema: {
        ok: z.boolean(),
        error: z.string().optional(),
        code: z.string().optional(),
        order_id: z.string().optional(),
        status: z.string().optional(),
        order: OrderRecordOutputSchema.optional(),
      },
    },
    async (args) => {
      const result = placeOrder(user, args);
      if (!result.ok) {
        return toolErr({ ok: false, code: result.code, error: result.error });
      }
      return toolOk({
        ok: true,
        order_id: result.order?.id,
        status: result.order?.status,
        order: result.order,
      });
    }
  );

  // 7. track_order
  server.registerTool(
    'track_order',
    {
      title: 'Track Order',
      description:
        'Track the live status and timeline (PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED) of an order owned by the authenticated user.',
      inputSchema: {
        order_id: z
          .string()
          .optional()
          .describe('Specific order ID to track. Omit to track your most recent order.'),
      },
      outputSchema: {
        ok: z.boolean(),
        error: z.string().optional(),
        order_id: z.string().optional(),
        status: z.string().optional(),
        order: OrderRecordOutputSchema.optional(),
        recent_orders: z.array(OrderRecordOutputSchema),
      },
    },
    async (args) => {
      const result = trackOrder(user, args.order_id);
      if (!result.ok) {
        return toolErr(result as unknown as Record<string, unknown>);
      }
      return toolOk({
        ...(result as unknown as Record<string, unknown>),
        order_id: result.order?.id,
        status: result.order?.status,
      });
    }
  );

  // 8. cancel_order
  server.registerTool(
    'cancel_order',
    {
      title: 'Cancel Order',
      description:
        'Cancel an order owned by the authenticated user. Only allowed while order is PLACED or ACCEPTED.',
      inputSchema: {
        order_id: z.string().min(1).describe('Order ID to cancel'),
        reason: z.string().optional().describe('Optional cancellation reason'),
      },
      outputSchema: {
        ok: z.boolean(),
        error: z.string().optional(),
        code: z.string().optional(),
        order_id: z.string().optional(),
        status: z.string().optional(),
        order: OrderRecordOutputSchema.optional(),
      },
    },
    async (args) => {
      const result = cancelOrder(user, args.order_id, args.reason);
      if (!result.ok) {
        return toolErr(result as unknown as Record<string, unknown>);
      }
      return toolOk({
        ...(result as unknown as Record<string, unknown>),
        order_id: result.order?.id,
        status: result.order?.status,
      });
    }
  );

  return server;
}

/**
 * Mounts the remote Streamable HTTP MCP endpoint at /mcp with per-user Bearer auth.
 */
export function createMcpRouter(): Router {
  const router = Router();

  router.post('/', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({
        jsonrpc: '2.0',
        error: {
          code: -32001,
          message: 'Unauthorized: Bearer token required. Obtain a test token via POST /api/eval/token.',
        },
        id: null,
      });
      return;
    }

    const user = getUserByToken(token);
    if (!user) {
      res.status(401).json({
        jsonrpc: '2.0',
        error: {
          code: -32001,
          message: 'Unauthorized: Invalid or expired Bearer token.',
        },
        id: null,
      });
      return;
    }

    // Ensure Accept header supports Streamable HTTP for both SDK clients and simple JSON-RPC clients
    const accept = req.headers.accept ?? '';
    if (!accept.includes('application/json') || !accept.includes('text/event-stream')) {
      req.headers.accept = 'application/json, text/event-stream';
    }

    const mcpServer = createTwiggyMcpServer(user);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    res.on('close', () => {
      void transport.close();
      void mcpServer.close();
    });

    try {
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: err instanceof Error ? err.message : 'Internal MCP server error',
          },
          id: null,
        });
      }
    }
  });

  // Per MCP Streamable HTTP spec, stateless servers return 405 on GET
  router.get('/', (_req: Request, res: Response) => {
    res.setHeader('Allow', 'POST, DELETE');
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Method Not Allowed: This Twiggy MCP server operates in stateless Streamable HTTP mode. Use POST /mcp.',
      },
      id: null,
    });
  });

  router.delete('/', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true, message: 'Stateless MCP session closed.' });
  });

  return router;
}
