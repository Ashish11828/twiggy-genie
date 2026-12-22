import { Router, type Request, type Response } from 'express';
import { getDb } from '../db/database.js';
import { type AuthenticatedRequest, requireAuth } from '../services/auth.js';
import {
  addGroupOrderItem,
  createGroupOrder,
  getGroupOrder,
  syncGroupOrderToHostCart,
} from '../services/groupOrder.js';
import { viewCart } from '../services/commerce.js';

export function createGroupRouter(): Router {
  const router = Router();

  router.post('/group-orders', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const restaurantId = String(req.body?.restaurant_id ?? '').trim();
      if (!restaurantId) {
        res.status(400).json({ error: 'restaurant_id is required' });
        return;
      }
      const group = createGroupOrder(req.user!, restaurantId);
      res.status(201).json({ group });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create group order' });
    }
  });

  // Publicly viewable by shared link so friends can inspect menu and add dishes
  router.get('/group-orders/:code', (req: Request, res: Response) => {
    const group = getGroupOrder(String(req.params.code));
    if (!group) {
      res.status(404).json({ error: 'Group order not found' });
      return;
    }
    const db = getDb();
    const dishes = db
      .prepare('SELECT id, name, veg_type, jain_friendly, spice_level, allergens_json, price, rating FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC, price ASC')
      .all(group.restaurant_id)
      .map((d: unknown) => {
        const r = d as Record<string, unknown>;
        return {
          id: String(r.id),
          name: String(r.name),
          veg_type: String(r.veg_type),
          jain_friendly: Boolean(r.jain_friendly),
          spice_level: Number(r.spice_level),
          allergens: JSON.parse(String(r.allergens_json || '[]')),
          price: Number(r.price),
          rating: Number(r.rating),
        };
      });

    res.json({ group, menu: dishes });
  });

  // Public friend endpoint for adding dishes to the shared group order
  router.post('/group-orders/:code/items', (req: Request, res: Response) => {
    try {
      const { member_name, dish_id, quantity } = req.body ?? {};
      if (!dish_id) {
        res.status(400).json({ error: 'dish_id is required' });
        return;
      }
      const group = addGroupOrderItem(
        String(req.params.code),
        String(member_name ?? 'Friend'),
        String(dish_id),
        Number(quantity ?? 1)
      );
      res.status(201).json({ group });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to add item' });
    }
  });

  // Host pulls all group items into their Twiggy cart for preview & checkout
  router.post('/group-orders/:code/sync', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const result = syncGroupOrderToHostCart(req.user!, String(req.params.code));
      res.json({
        ...result,
        cart: viewCart(req.user!),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to sync group order' });
    }
  });

  return router;
}
