import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  Plus,
  Search,
  ShieldAlert,
  Store,
  Terminal,
  Users,
  X,
} from 'lucide-react';
import { API_BASE, api, getStoredToken, type CartSummary, type User } from '../api/client';
import { DietMark, getCuisineImage } from './FoodArt';

/* ---------------- Restaurant & Menu Browser Modal ---------------- */
export const RestaurantDrawer: React.FC<{
  user: User;
  onCartUpdate: (cart: CartSummary) => void;
  onClose: () => void;
}> = ({ user, onCartUpdate, onClose }) => {
  const [query, setQuery] = useState('');
  const [restaurants, setRestaurants] = useState<Array<Record<string, unknown>>>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{
    restaurant: Record<string, unknown>;
    dishes: Array<Record<string, unknown>>;
  } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const loadRestaurants = async (q = '') => {
    const res = await api.getRestaurants({
      city: user.city,
      open_only: 'false',
      ...(q.trim() ? { query: q.trim() } : {}),
    });
    setRestaurants(res.restaurants);
  };

  useEffect(() => {
    void loadRestaurants();
  }, [user.city]);

  const openMenu = async (id: string) => {
    setSelectedId(id);
    setFeedback(null);
    const res = await api.getMenu(id);
    setMenu(res);
  };

  const addDish = async (dishId: string) => {
    setFeedback(null);
    try {
      const res = await api.updateCartItem({ dish_id: dishId, quantity: 1, replace_cart: true });
      onCartUpdate(res.cart);
      setFeedback({ type: 'ok', msg: 'Added to cart!' });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Blocked by guardrail',
      });
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-card wide">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Store size={19} style={{ color: 'var(--accent)' }} />
            <h2 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 20 }}>
              Restaurants in {user.city}
            </h2>
          </div>
          <button className="btn btn-icon" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {feedback && (
          <div
            className={`alert-box ${feedback.type === 'ok' ? 'alert-success' : 'alert-danger'}`}
            style={{ marginBottom: 12 }}
          >
            <span>{feedback.msg}</span>
          </div>
        )}

        {!selectedId ? (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadRestaurants(query);
              }}
              style={{ display: 'flex', gap: 8, marginBottom: 12 }}
            >
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search cuisine, restaurant, or dish…"
                style={{
                  flex: 1,
                  padding: '8px 11px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-strong)',
                }}
              />
              <button className="btn btn-primary" type="submit">
                <Search size={14} /> Search
              </button>
            </form>

            <div className="menu-list">
              {restaurants.map((r) => (
                <div key={String(r.id)} className="dish-card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
                    <img
                      src={getCuisineImage(String(r.cuisine))}
                      alt={String(r.name)}
                      className="menu-thumb"
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 14 }}>{String(r.name)}</strong>
                        <span className={`badge ${r.is_open ? 'badge-veg' : 'badge-danger'}`}>
                          {r.is_open ? 'Open' : 'Closed'}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
                        {String(r.cuisine)} · ★ {String(r.rating)} · {String(r.estimated_eta_minutes)} min ETA
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                        {String(r.description)}
                      </div>
                    </div>
                  </div>
                  <button className="btn btn-sm btn-primary" onClick={() => openMenu(String(r.id))}>
                    Menu
                  </button>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div>
            <button className="btn btn-sm" onClick={() => { setSelectedId(null); setMenu(null); }} style={{ marginBottom: 10 }}>
              ← All Restaurants
            </button>
            {menu && (
              <>
                <div style={{ marginBottom: 12 }}>
                  <h3 style={{ margin: '0 0 2px', fontSize: 18, fontFamily: 'var(--font-serif)' }}>
                    {String(menu.restaurant.name)}
                  </h3>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                    {String(menu.restaurant.cuisine)} · {menu.restaurant.is_open ? 'Open now' : 'Currently closed'} ·{' '}
                    {String(menu.restaurant.description)}
                  </div>
                </div>
                <div className="menu-list">
                  {menu.dishes.map((d) => {
                    const safe = Boolean(d.safe_for_user);
                    const warnings = (d.safety_warnings as string[]) || [];
                    return (
                      <div key={String(d.id)} className={`dish-card ${safe ? '' : 'unsafe'}`}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
                          <img
                            src={getCuisineImage(`${String(menu.restaurant.cuisine)} ${String(d.name)}`)}
                            alt={String(d.name)}
                            className="menu-thumb"
                          />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontWeight: 700, fontSize: 13.5 }}>
                              <DietMark vegType={String(d.veg_type)} jain={Boolean(d.jain_friendly)} />
                              <span>{String(d.name)}</span>
                              <span style={{ color: 'var(--accent)' }}>₹{String(d.price)}</span>
                              {Boolean(d.jain_friendly) && <span className="badge badge-veg">Jain</span>}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                              Spice {String(d.spice_level)}/5 · ETA {String(d.eta_minutes)} min · ★ {String(d.rating)}
                              {Array.isArray(d.allergens) && d.allergens.length > 0
                                ? ` · Allergens: ${(d.allergens as string[]).join(', ')}`
                                : ''}
                            </div>
                            {!safe && warnings.length > 0 && (
                              <div style={{ fontSize: 11.5, color: 'var(--nonveg-red)', marginTop: 3, fontWeight: 600 }}>
                                <ShieldAlert size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                                {warnings[0]}
                              </div>
                            )}
                          </div>
                        </div>
                        <button
                          className={`btn btn-sm ${safe ? 'btn-veg' : ''}`}
                          onClick={() => addDish(String(d.id))}
                        >
                          <Plus size={13} /> Add
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/* ---------------- MCP Setup Modal ---------------- */
export const McpSetupModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [copied, setCopied] = useState(false);
  const token = getStoredToken() ?? '<YOUR_BEARER_TOKEN>';
  const mcpUrl = `${API_BASE || window.location.origin}/mcp`;

  const configSnippet = JSON.stringify(
    {
      mcpServers: {
        twiggy: {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2
  );

  const copyConfig = async () => {
    await navigator.clipboard.writeText(configSnippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-card wide">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Terminal size={19} style={{ color: 'var(--accent)' }} />
            <h2 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 20 }}>
              Connect Any MCP Client to Twiggy
            </h2>
          </div>
          <button className="btn btn-icon" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <p style={{ fontSize: 13.5, color: 'var(--ink-secondary)', marginTop: 0 }}>
          Twiggy exposes a remote <strong>Streamable HTTP MCP Server</strong> at <code>{mcpUrl}</code> with per-user Bearer authentication and all 8 commerce tools (<code>search_restaurants</code>, <code>get_menu</code>, <code>add_to_cart</code>, <code>view_cart</code>, <code>preview_order</code>, <code>place_order</code>, <code>track_order</code>, <code>cancel_order</code>).
        </p>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <strong style={{ fontSize: 12.5 }}>Cursor / MCP Inspector / Claude Config</strong>
          <button className="btn btn-sm" onClick={copyConfig}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? 'Copied!' : 'Copy JSON'}
          </button>
        </div>
        <div className="code-block">{configSnippet}</div>

        <div style={{ marginTop: 14, fontSize: 12.5, color: 'var(--ink-secondary)' }}>
          <strong>Automated eval test token endpoint:</strong>
          <div className="code-block" style={{ marginTop: 6 }}>
            {`curl -X POST ${window.location.origin}/api/eval/token \\\n  -H "Content-Type: application/json" \\\n  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'`}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------------- BONUS: Group Order Host Modal ---------------- */
export const GroupOrderModal: React.FC<{
  user: User;
  onCartUpdate: (cart: CartSummary) => void;
  onClose: () => void;
}> = ({ user, onCartUpdate, onClose }) => {
  const [restaurants, setRestaurants] = useState<Array<Record<string, unknown>>>([]);
  const [selectedRest, setSelectedRest] = useState('');
  const [group, setGroup] = useState<Record<string, unknown> | null>(null);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    void api.getRestaurants({ city: user.city, open_only: 'true', limit: '20' }).then((r) => {
      setRestaurants(r.restaurants);
      if (r.restaurants[0]) setSelectedRest(String(r.restaurants[0].id));
    });
  }, [user.city]);

  const startGroup = async () => {
    if (!selectedRest) return;
    const res = await api.createGroupOrder(selectedRest);
    setGroup(res.group);
  };

  const refreshGroup = async () => {
    if (!group) return;
    const res = await api.getGroupOrder(String(group.code));
    setGroup(res.group);
  };

  const syncToCart = async () => {
    if (!group) return;
    try {
      const res = await api.syncGroupOrder(String(group.code));
      onCartUpdate(res.cart);
      setMsg(
        `Synced ${res.addedCount} item(s) into your cart!` +
          (res.skipped.length > 0 ? ` (${res.skipped.length} skipped by your diet/allergen guardrails)` : '')
      );
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Sync failed');
    }
  };

  const shareUrl = group ? `${window.location.origin}/group/${String(group.code)}` : '';

  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Users size={19} style={{ color: 'var(--accent)' }} />
            <h2 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 20 }}>
              Group Order (Shared Link)
            </h2>
          </div>
          <button className="btn btn-icon" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {!group ? (
          <div className="form-grid">
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
              Pick a restaurant in <strong>{user.city}</strong> and share a link so friends can add their dishes straight into your group cart.
            </p>
            <div className="field">
              <label>Restaurant</label>
              <select value={selectedRest} onChange={(e) => setSelectedRest(e.target.value)}>
                {restaurants.map((r) => (
                  <option key={String(r.id)} value={String(r.id)}>
                    {String(r.name)} ({String(r.cuisine)} · ★ {String(r.rating)})
                  </option>
                ))}
              </select>
            </div>
            <button className="btn btn-primary" onClick={startGroup}>
              <Link2 size={15} /> Create Shareable Group Link
            </button>
          </div>
        ) : (
          <div className="form-grid">
            <div className="alert-box alert-success">
              <span>
                Group <strong>{String(group.code)}</strong> active for{' '}
                <strong>{String(group.restaurant_name)}</strong>!
              </span>
            </div>

            <div style={{ display: 'flex', gap: 6 }}>
              <input
                readOnly
                value={shareUrl}
                style={{
                  flex: 1,
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-strong)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 12,
                }}
              />
              <button
                className="btn"
                onClick={async () => {
                  await navigator.clipboard.writeText(shareUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
              </button>
            </div>

            <div style={{ fontSize: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <strong>Items Added ({((group.items as unknown[]) || []).length})</strong>
                <button className="btn btn-sm" onClick={refreshGroup}>Refresh</button>
              </div>
              {((group.items as Array<Record<string, unknown>>) || []).length === 0 ? (
                <div style={{ color: 'var(--ink-muted)', fontSize: 12.5 }}>
                  Waiting for friends to open the link and add dishes…
                </div>
              ) : (
                ((group.items as Array<Record<string, unknown>>) || []).map((it) => (
                  <div key={String(it.id)} className="cart-item-row">
                    <span>
                      <strong>{String(it.member_name)}</strong>: {String(it.quantity)}× {String(it.dish_name)}
                    </span>
                    <strong>₹{String(it.line_total)}</strong>
                  </div>
                ))
              )}
            </div>

            {msg && <div className="alert-box alert-warn">{msg}</div>}

            <div style={{ display: 'flex', gap: 8 }}>
              <a className="btn" href={shareUrl} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
                Open Friend View
              </a>
              <button className="btn btn-primary" style={{ flex: 1 }} onClick={syncToCart}>
                Sync Group Items to My Cart
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ---------------- BONUS: Public Friend View (/group/:code) ---------------- */
export const PublicGroupOrderPage: React.FC<{ code: string }> = ({ code }) => {
  const [group, setGroup] = useState<Record<string, unknown> | null>(null);
  const [menu, setMenu] = useState<Array<Record<string, unknown>>>([]);
  const [memberName, setMemberName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await api.getGroupOrder(code);
      setGroup(res.group);
      setMenu(res.menu);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Group order not found');
    }
  };

  useEffect(() => {
    void load();
  }, [code]);

  const addItem = async (dishId: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await api.addGroupOrderItem(code, memberName || 'Friend', dishId, 1);
      setGroup(res.group);
      setNotice('Added your dish to the group order!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add dish');
    }
  };

  return (
    <div className="group-page">
      <div className="welcome-hero" style={{ marginBottom: 18 }}>
        <div className="brand-group" style={{ marginBottom: 10 }}>
          <div className="brand-mark">T</div>
          <div>
            <h1 className="brand-title">Twiggy Group Order · {code}</h1>
            <div className="brand-sub">
              {group
                ? `Hosted by ${String(group.host_name)} · ${String(group.restaurant_name)} (${String(group.restaurant_city)})`
                : 'Loading group session…'}
            </div>
          </div>
        </div>

        <div className="field" style={{ maxWidth: 320 }}>
          <label htmlFor="friend-name">Your Name</label>
          <input
            id="friend-name"
            value={memberName}
            onChange={(e) => setMemberName(e.target.value)}
            placeholder="e.g. Rohan"
          />
        </div>

        {error && <div className="alert-box alert-danger" style={{ marginTop: 10 }}>{error}</div>}
        {notice && <div className="alert-box alert-success" style={{ marginTop: 10 }}>{notice}</div>}
      </div>

      {group && (
        <div className="welcome-hero" style={{ marginBottom: 18 }}>
          <h3 style={{ margin: '0 0 8px' }}>
            Current Group Basket (₹{String(group.subtotal)})
          </h3>
          {((group.items as Array<Record<string, unknown>>) || []).length === 0 ? (
            <div style={{ color: 'var(--ink-muted)', fontSize: 13 }}>No dishes added yet. Be the first!</div>
          ) : (
            ((group.items as Array<Record<string, unknown>>) || []).map((it) => (
              <div key={String(it.id)} className="cart-item-row">
                <span>
                  <strong>{String(it.member_name)}</strong> added {String(it.quantity)}× {String(it.dish_name)}
                </span>
                <strong>₹{String(it.line_total)}</strong>
              </div>
            ))
          )}
        </div>
      )}

      <div className="menu-list">
        {menu.map((d) => (
          <div key={String(d.id)} className="dish-card">
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>
                {String(d.name)} · ₹{String(d.price)}{' '}
                <span className={`badge ${d.veg_type === 'veg' ? 'badge-veg' : 'badge-danger'}`}>
                  {String(d.veg_type)}
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                Spice {String(d.spice_level)}/5 · ★ {String(d.rating)}
                {Array.isArray(d.allergens) && d.allergens.length > 0
                  ? ` · Allergens: ${(d.allergens as string[]).join(', ')}`
                  : ''}
              </div>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => addItem(String(d.id))}>
              <Plus size={13} /> Add
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
