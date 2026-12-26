import React, { useState } from 'react';
import { CheckCircle2, Clock, MapPin, XCircle } from 'lucide-react';
import { api, type OrderRecord } from '../api/client';
import { OrderStageMotion } from './FoodArt';

const STAGES: Array<{ key: OrderRecord['status']; label: string }> = [
  { key: 'PLACED', label: 'Placed' },
  { key: 'ACCEPTED', label: 'Accepted' },
  { key: 'PREPARING', label: 'Preparing' },
  { key: 'OUT_FOR_DELIVERY', label: 'On the way' },
  { key: 'DELIVERED', label: 'Delivered' },
];

interface OrderTrackerProps {
  order: OrderRecord;
  compact?: boolean;
  onUpdated?: (order: OrderRecord) => void;
}

export const OrderTracker: React.FC<OrderTrackerProps> = ({ order, compact, onUpdated }) => {
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stageIdx = STAGES.findIndex((s) => s.key === order.status);
  const isCancelled = order.status === 'CANCELLED';
  const canCancel = order.status === 'PLACED' || order.status === 'ACCEPTED';

  const handleCancel = async () => {
    setCancelling(true);
    setError(null);
    try {
      const res = await api.cancelOrder(order.id, 'Cancelled from Genie UI');
      onUpdated?.(res.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel order');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="order-card" style={compact ? { maxWidth: 520, width: '100%' } : undefined}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <strong style={{ fontSize: 14 }}>{order.restaurant_name}</strong>
            <span
              className={`badge ${
                isCancelled
                  ? 'badge-danger'
                  : order.status === 'DELIVERED'
                    ? 'badge-veg'
                    : 'badge-warn'
              }`}
            >
              {order.status.replace(/_/g, ' ')}
            </span>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontFamily: 'var(--font-mono)' }}>
            {order.id} · ₹{order.total}
          </div>
        </div>
        {canCancel && (
          <button
            className="btn btn-sm btn-danger-ghost"
            onClick={handleCancel}
            disabled={cancelling}
          >
            {cancelling ? 'Cancelling...' : 'Cancel'}
          </button>
        )}
      </div>

      {!isCancelled ? (
        <div>
          <div className="order-steps">
            {STAGES.map((st, idx) => (
              <div
                key={st.key}
                className={`order-step-bar ${
                  idx < stageIdx ? 'done' : idx === stageIdx ? 'current' : ''
                }`}
              />
            ))}
          </div>
          <div className="order-step-labels" style={{ marginTop: 4 }}>
            {STAGES.map((st) => (
              <span key={st.key}>{st.label}</span>
            ))}
          </div>
          <OrderStageMotion status={order.status} />
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--nonveg-red)' }}>
          <XCircle size={15} />
          <span>Order cancelled</span>
        </div>
      )}

      <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
        {order.items.map((it) => `${it.quantity}× ${it.name}`).join(', ')}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--ink-muted)', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <Clock size={12} />
          ETA {order.estimated_eta_minutes} min
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <MapPin size={12} />
          {order.delivery_address}
        </span>
      </div>

      {order.timeline.length > 0 && (
        <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)', borderTop: '1px solid var(--border-subtle)', paddingTop: 7 }}>
          <CheckCircle2 size={12} style={{ verticalAlign: '-2px', marginRight: 5, color: 'var(--veg-green)' }} />
          {order.timeline[order.timeline.length - 1].note}
        </div>
      )}

      {error && <div style={{ fontSize: 12, color: 'var(--nonveg-red)' }}>{error}</div>}
    </div>
  );
};
