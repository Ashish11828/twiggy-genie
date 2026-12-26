import React, { useState } from 'react';
import { AlertTriangle, Check, Clock, ShieldCheck, ShoppingBag, Trash2 } from 'lucide-react';
import { api, type CartSummary, type OrderPreview, type OrderRecord } from '../api/client';
import { ChefCookingScene, DietMark, getCuisineImage } from './FoodArt';
import { OrderTracker } from './OrderTracker';

interface CartPanelProps {
  cart: CartSummary | null;
  orders: OrderRecord[];
  onCartChange: (cart: CartSummary) => void;
  onOrderPlaced: (order: OrderRecord) => void;
  onOrderUpdated: (order: OrderRecord) => void;
}

export const CartPanel: React.FC<CartPanelProps> = ({
  cart,
  orders,
  onCartChange,
  onOrderPlaced,
  onOrderUpdated,
}) => {
  const [tab, setTab] = useState<'cart' | 'orders'>('cart');
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleQty = async (dishId: string, nextQty: number) => {
    setError(null);
    setPreview(null);
    setHighValueAck(false);
    try {
      const res = await api.updateCartItem({
        dish_id: dishId,
        quantity: nextQty,
        mode: nextQty <= 0 ? 'remove' : 'set',
      });
      onCartChange(res.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cart');
    }
  };

  const handleClear = async () => {
    setError(null);
    setPreview(null);
    setHighValueAck(false);
    const res = await api.clearCart();
    onCartChange(res.cart);
  };

  const handlePreview = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.previewOrder();
      setPreview(res.preview);
      setHighValueAck(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setBusy(false);
    }
  };

  const handlePlace = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.placeOrder(preview.confirmation_id, highValueAck);
      setPreview(null);
      setHighValueAck(false);
      onOrderPlaced(res.order);
      const updatedCart = await api.getCart();
      onCartChange(updatedCart.cart);
      setTab('orders');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not place order');
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="sidebar" aria-label="Live Cart and Orders">
      <div className="sidebar-tabs">
        <button
          className={`sidebar-tab ${tab === 'cart' ? 'active' : ''}`}
          onClick={() => setTab('cart')}
        >
          <ShoppingBag size={15} />
          Cart {cart && cart.item_count > 0 ? `(${cart.item_count})` : ''}
        </button>
        <button
          className={`sidebar-tab ${tab === 'orders' ? 'active' : ''}`}
          onClick={() => setTab('orders')}
        >
          <Clock size={15} />
          Orders ({orders.length})
        </button>
      </div>

      <div className="sidebar-body">
        {tab === 'cart' ? (
          <>
            {error && (
              <div className="alert-box alert-danger">
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{error}</span>
              </div>
            )}

            {!cart || cart.empty ? (
              <div className="empty-cart-stage">
                <ChefCookingScene size={148} />
                <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink-primary)', marginTop: 6, marginBottom: 4 }}>
                  Chef is warming up the wok
                </div>
                <div style={{ fontSize: 13, color: 'var(--ink-muted)', maxWidth: 250, margin: '0 auto' }}>
                  Tell Genie what you’re craving in English or Hinglish, or tap a dish to start.
                </div>
              </div>
            ) : (
              <>
                <div className="cart-rest-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14.5 }}>{cart.restaurant?.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        {cart.restaurant?.cuisine} · {cart.restaurant?.city} · {cart.restaurant?.distance_km} km
                      </div>
                    </div>
                    <button
                      className="btn btn-sm"
                      onClick={handleClear}
                      title="Clear cart"
                      aria-label="Clear cart"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                  <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <span className="badge badge-neutral">
                      <Clock size={11} /> ETA {cart.estimated_eta_minutes} min
                    </span>
                    <span className="badge badge-veg">
                      <ShieldCheck size={11} /> Diet &amp; Allergen Verified
                    </span>
                  </div>
                </div>

                <div>
                  {cart.items.map((item) => (
                    <div key={item.dish_id} className="cart-item-row">
                      <img
                        src={getCuisineImage(`${cart.restaurant?.cuisine ?? ''} ${item.name}`)}
                        alt={item.name}
                        className="cart-item-thumb"
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13.5 }}>
                          <DietMark vegType={item.veg_type} jain={item.jain_friendly} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</span>
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                          ₹{item.unit_price} · Spice {item.spice_level}/5
                          {item.jain_friendly ? ' · Jain' : ''}
                          {item.added_by ? ` · Added by ${item.added_by}` : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                        <div className="qty-control">
                          <button
                            onClick={() => handleQty(item.dish_id, item.quantity - 1)}
                            aria-label={`Decrease quantity of ${item.name}`}
                          >
                            −
                          </button>
                          <span>{item.quantity}</span>
                          <button
                            onClick={() => handleQty(item.dish_id, item.quantity + 1)}
                            aria-label={`Increase quantity of ${item.name}`}
                          >
                            +
                          </button>
                        </div>
                        <span style={{ fontSize: 12.5, fontWeight: 700 }}>₹{item.line_total}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="free-delivery-meter">
                  {cart.subtotal >= 500 ? (
                    <div className="free-delivery-unlocked">
                      <Check size={14} /> Free delivery unlocked on this order!
                    </div>
                  ) : (
                    <>
                      <div className="free-delivery-label">
                        <span>Add <strong>₹{500 - cart.subtotal}</strong> more for <strong>FREE delivery</strong></span>
                        <span>{Math.min(100, Math.round((cart.subtotal / 500) * 100))}%</span>
                      </div>
                      <div className="free-delivery-track">
                        <div
                          className="free-delivery-fill"
                          style={{ width: `${Math.min(100, Math.round((cart.subtotal / 500) * 100))}%` }}
                        />
                      </div>
                    </>
                  )}
                </div>

                <div className="bill-box">
                  <div className="bill-row">
                    <span>Item Subtotal</span>
                    <span>₹{cart.subtotal}</span>
                  </div>
                  <div className="bill-row">
                    <span>Delivery Fee {cart.delivery_fee === 0 ? '(Free ₹500+)' : ''}</span>
                    <span>₹{cart.delivery_fee}</span>
                  </div>
                  <div className="bill-row">
                    <span>GST (5%)</span>
                    <span>₹{cart.taxes}</span>
                  </div>
                  <div className="bill-row total">
                    <span>Grand Total</span>
                    <span>₹{cart.total}</span>
                  </div>
                </div>

                {cart.exceeds_high_value_threshold && (
                  <div className="alert-box alert-danger">
                    <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>
                      <strong>High-value guardrail:</strong> Total exceeds ₹{cart.high_value_threshold}. Explicit confirmation is required before ordering.
                    </span>
                  </div>
                )}

                {!cart.exceeds_high_value_threshold && cart.exceeds_budget && (
                  <div className="alert-box alert-warn">
                    <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>
                      Total ₹{cart.total} is above your ₹{cart.user_budget} default budget.
                    </span>
                  </div>
                )}

                {!preview ? (
                  <button
                    className="btn btn-primary"
                    style={{ width: '100%', padding: '11px 14px' }}
                    onClick={handlePreview}
                    disabled={busy}
                  >
                    {busy ? 'Generating Confirmation...' : `Preview Order · ₹${cart.total}`}
                  </button>
                ) : (
                  <div
                    style={{
                      border: '1px solid var(--border-strong)',
                      borderRadius: 'var(--radius-md)',
                      padding: 12,
                      background: 'var(--bg-warm)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ fontSize: 12.5 }}>
                      <div style={{ fontWeight: 700, marginBottom: 3 }}>Order Preview Ready</div>
                      <div style={{ color: 'var(--ink-secondary)' }}>
                        Delivering to: {preview.delivery_address}
                      </div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-muted)', marginTop: 3 }}>
                        ID: {preview.confirmation_id.slice(0, 18)}…
                      </div>
                    </div>

                    {preview.requires_high_value_confirmation && (
                      <label style={{ display: 'flex', gap: 8, fontSize: 12, cursor: 'pointer', color: 'var(--nonveg-red)', fontWeight: 600 }}>
                        <input
                          type="checkbox"
                          checked={highValueAck}
                          onChange={(e) => setHighValueAck(e.target.checked)}
                        />
                        I confirm placing this high-value order of ₹{preview.total} (&gt; ₹2,000)
                      </label>
                    )}

                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        className="btn btn-veg"
                        style={{ flex: 1 }}
                        onClick={handlePlace}
                        disabled={busy || (preview.requires_high_value_confirmation && !highValueAck)}
                      >
                        <Check size={15} />
                        {busy ? 'Placing...' : 'Confirm & Place Order'}
                      </button>
                      <button className="btn" onClick={() => setPreview(null)} disabled={busy}>
                        Back
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        ) : orders.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '42px 16px', color: 'var(--ink-muted)' }}>
            <Clock size={34} style={{ opacity: 0.35, marginBottom: 10 }} />
            <div style={{ fontWeight: 600, color: 'var(--ink-secondary)' }}>No orders yet</div>
            <div style={{ fontSize: 13 }}>Live order tracking appears here automatically once placed.</div>
          </div>
        ) : (
          orders.map((ord) => (
            <OrderTracker key={ord.id} order={ord} onUpdated={onOrderUpdated} />
          ))
        )}
      </div>
    </aside>
  );
};
