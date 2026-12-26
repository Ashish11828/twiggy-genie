import { Router, type Response } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../services/auth.js';
import {
  addToCart,
  cancelOrder,
  clearCart,
  getRestaurantMenu,
  getUserOrderMemory,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from '../services/commerce.js';
import { getContextualSuggestions } from '../services/context.js';
import { orderEvents } from '../services/simulator.js';
import type { OrderRecord } from '../types.js';

function parseOptionalNum(val: unknown): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

export function createCommerceRouter(): Router {
  const router = Router();

  router.get('/restaurants', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const q = req.query;
    const result = searchRestaurants(req.user!, {
      query: typeof q.query === 'string' ? q.query : undefined,
      city: typeof q.city === 'string' ? q.city : undefined,
      cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
      veg_only: q.veg_only === 'true',
      jain_only: q.jain_only === 'true',
      max_price: parseOptionalNum(q.max_price),
      min_rating: parseOptionalNum(q.min_rating),
      max_eta_minutes: parseOptionalNum(q.max_eta_minutes),
      min_spice: parseOptionalNum(q.min_spice),
      max_spice: parseOptionalNum(q.max_spice),
      open_only: q.open_only === 'false' ? false : true,
      limit: parseOptionalNum(q.limit) ?? 15,
    });
    res.json(result);
  });

  router.get('/restaurants/:id/menu', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const q = req.query;
      const result = getRestaurantMenu(req.user!, String(req.params.id), {
        query: typeof q.query === 'string' ? q.query : undefined,
        veg_only: q.veg_only === 'true',
        jain_only: q.jain_only === 'true',
        max_price: parseOptionalNum(q.max_price),
        min_spice: parseOptionalNum(q.min_spice),
        max_spice: parseOptionalNum(q.max_spice),
        safe_only: q.safe_only === 'true',
      });
      res.json(result);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Restaurant not found' });
    }
  });

  router.get('/cart', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ cart: viewCart(req.user!) });
  });

  router.post('/cart/items', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { dish_id, quantity, mode, replace_cart } = req.body ?? {};
    if (typeof dish_id !== 'string' || !dish_id.trim()) {
      res.status(400).json({ ok: false, code: 'DISH_NOT_FOUND', error: 'dish_id must be a non-empty string' });
      return;
    }
    const result = addToCart(req.user!, { dish_id, quantity, mode, replace_cart });
    res.status(result.ok ? 200 : 400).json(result);
  });

  router.delete('/cart', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ ok: true, cart: clearCart(req.user!) });
  });

  router.post('/orders/preview', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { delivery_address, special_instructions } = req.body ?? {};
    const result = previewOrder(req.user!, {
      delivery_address: typeof delivery_address === 'string' ? delivery_address : undefined,
      special_instructions: typeof special_instructions === 'string' ? special_instructions : undefined,
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  router.post('/orders', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { confirmation_id, confirm_high_value } = req.body ?? {};
    const result = placeOrder(req.user!, {
      confirmation_id: typeof confirmation_id === 'string' ? confirmation_id : '',
      confirm_high_value: Boolean(confirm_high_value),
    });
    res.status(result.ok ? 201 : 400).json(result);
  });

  router.get('/orders', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const result = trackOrder(req.user!);
    res.json({ orders: result.recent_orders });
  });

  /**
   * G3: Real-time SSE stream pushing live order status updates for the authenticated user.
   */
  router.get('/orders/stream', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const userId = req.user!.id;
    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    // Send initial snapshot of recent orders
    const snapshot = trackOrder(req.user!);
    send('snapshot', { orders: snapshot.recent_orders });

    const onOrderUpdate = (order: OrderRecord) => {
      send('order_update', order);
    };

    orderEvents.on(`user:${userId}`, onOrderUpdate);
    const keepalive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 20_000);

    req.on('close', () => {
      clearInterval(keepalive);
      orderEvents.off(`user:${userId}`, onOrderUpdate);
    });
  });

  router.get('/orders/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const result = trackOrder(req.user!, String(req.params.id));
    res.status(result.ok ? 200 : 404).json(result);
  });

  router.post('/orders/:id/cancel', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const result = cancelOrder(req.user!, String(req.params.id), req.body?.reason);
    res.status(result.ok ? 200 : 400).json(result);
  });

  router.get('/suggestions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json(getContextualSuggestions(req.user!));
  });

  router.get('/memory', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json(getUserOrderMemory(req.user!));
  });

  return router;
}
