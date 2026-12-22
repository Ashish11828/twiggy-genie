import { EventEmitter } from 'node:events';
import { getDb } from '../db/database.js';
import type { OrderRecord, OrderStatus, OrderTimelineEntry } from '../types.js';

export const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(200);

const LIFECYCLE_STAGES: Array<{ status: OrderStatus; note: string }> = [
  { status: 'PLACED', note: 'Order received by Twiggy' },
  { status: 'ACCEPTED', note: 'Restaurant accepted your order' },
  { status: 'PREPARING', note: 'Chef is freshly preparing your dishes' },
  { status: 'OUT_FOR_DELIVERY', note: 'Delivery partner picked up your order and is on the way' },
  { status: 'DELIVERED', note: 'Order delivered! Enjoy your meal.' },
];

const activeTimers = new Map<string, NodeJS.Timeout>();

function getStepIntervalMs(): number {
  const raw = Number(process.env.ORDER_SIM_STEP_MS);
  if (Number.isFinite(raw) && raw >= 50) return raw;
  return 10_000;
}

export function parseOrderRow(row: Record<string, unknown>): OrderRecord {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    restaurant_id: String(row.restaurant_id),
    restaurant_name: String(row.restaurant_name),
    status: row.status as OrderStatus,
    items: JSON.parse(String(row.items_json || '[]')),
    subtotal: Number(row.subtotal),
    delivery_fee: Number(row.delivery_fee),
    taxes: Number(row.taxes),
    total: Number(row.total),
    delivery_address: String(row.delivery_address),
    special_instructions: String(row.special_instructions || ''),
    estimated_eta_minutes: Number(row.estimated_eta_minutes),
    confirmation_id: String(row.confirmation_id),
    timeline: JSON.parse(String(row.timeline_json || '[]')),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function emitOrderUpdate(order: OrderRecord): void {
  orderEvents.emit(`order:${order.id}`, order);
  orderEvents.emit(`user:${order.user_id}`, order);
}

export function advanceOrderOnce(orderId: string): OrderRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;

  const order = parseOrderRow(row);
  if (order.status === 'CANCELLED' || order.status === 'DELIVERED') {
    stopOrderSimulation(orderId);
    return order;
  }

  const currentIdx = LIFECYCLE_STAGES.findIndex((s) => s.status === order.status);
  if (currentIdx < 0 || currentIdx >= LIFECYCLE_STAGES.length - 1) {
    stopOrderSimulation(orderId);
    return order;
  }

  const nextStage = LIFECYCLE_STAGES[currentIdx + 1];
  const now = new Date().toISOString();
  const timeline: OrderTimelineEntry[] = [
    ...order.timeline,
    { status: nextStage.status, timestamp: now, note: nextStage.note },
  ];

  db.prepare('UPDATE orders SET status = ?, timeline_json = ?, updated_at = ? WHERE id = ?').run(
    nextStage.status,
    JSON.stringify(timeline),
    now,
    orderId
  );

  const updated: OrderRecord = {
    ...order,
    status: nextStage.status,
    timeline,
    updated_at: now,
  };

  emitOrderUpdate(updated);
  if (nextStage.status === 'DELIVERED') {
    stopOrderSimulation(orderId);
  }
  return updated;
}

export function startOrderSimulation(orderId: string): void {
  stopOrderSimulation(orderId);
  const intervalMs = getStepIntervalMs();
  const scheduleNext = () => {
    const timer = setTimeout(() => {
      activeTimers.delete(orderId);
      const updated = advanceOrderOnce(orderId);
      if (updated && updated.status !== 'DELIVERED' && updated.status !== 'CANCELLED') {
        scheduleNext();
      }
    }, intervalMs);
    timer.unref();
    activeTimers.set(orderId, timer);
  };
  scheduleNext();
}

export function stopOrderSimulation(orderId: string): void {
  const timer = activeTimers.get(orderId);
  if (timer) {
    clearTimeout(timer);
    activeTimers.delete(orderId);
  }
}

export function stopAllSimulations(): void {
  for (const timer of activeTimers.values()) {
    clearTimeout(timer);
  }
  activeTimers.clear();
}
