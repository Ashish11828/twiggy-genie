import React, { useEffect, useMemo, useState } from 'react';
import { CloudSun, LogOut, Sparkles, Store, Users } from 'lucide-react';
import {
  API_BASE,
  api,
  getStoredToken,
  setStoredToken,
  type CartSummary,
  type OrderRecord,
  type SuggestionsPayload,
  type User,
} from './api/client';
import { AuthModal } from './components/AuthModal';
import { CartPanel } from './components/CartPanel';
import { ChatPanel } from './components/ChatPanel';
import { CulinaryAmbientBackdrop, TwiggyLogo } from './components/FoodArt';
import {
  GroupOrderModal,
  McpSetupModal,
  PublicGroupOrderPage,
  RestaurantDrawer,
} from './components/Modals';

export const App: React.FC = () => {
  // Check if user opened a shared Group Order link (/group/GRP-XXXXXX)
  const groupMatch = window.location.pathname.match(/^\/group\/([A-Za-z0-9-]+)$/);
  if (groupMatch) {
    return <PublicGroupOrderPage code={groupMatch[1]} />;
  }

  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [cart, setCart] = useState<CartSummary | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestionsPayload | null>(null);

  const [showProfile, setShowProfile] = useState(false);
  const [showRestaurants, setShowRestaurants] = useState(false);
  const [showMcp, setShowMcp] = useState(false);
  const [showGroup, setShowGroup] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  // Human-factors ergonomics: Esc closes any open modal or drawer immediately
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowProfile(false);
        setShowRestaurants(false);
        setShowMcp(false);
        setShowGroup(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const loadUserData = async () => {
    const [cartRes, ordRes, sugRes] = await Promise.all([
      api.getCart(),
      api.getOrders(),
      api.getSuggestions(),
    ]);
    setCart(cartRes.cart);
    setOrders(ordRes.orders);
    setSuggestions(sugRes);
  };

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    api
      .me()
      .then((res) => {
        setUser(res.user);
        return loadUserData();
      })
      .catch(() => {
        setStoredToken(null);
      })
      .finally(() => setAuthChecked(true));
  }, []);

  // G3: Subscribe to real-time SSE order status pushes whenever signed in
  useEffect(() => {
    if (!user) return;
    const token = getStoredToken();
    if (!token) return;

    const es = new EventSource(`${API_BASE}/api/orders/stream?token=${encodeURIComponent(token)}`);
    es.addEventListener('snapshot', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as { orders: OrderRecord[] };
        if (Array.isArray(data.orders)) setOrders(data.orders);
      } catch {
        // ignore
      }
    });
    es.addEventListener('order_update', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as OrderRecord;
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === updated.id);
          return exists
            ? prev.map((o) => (o.id === updated.id ? updated : o))
            : [updated, ...prev];
        });
      } catch {
        // ignore
      }
    });

    return () => es.close();
  }, [user?.id]);

  const ordersById = useMemo(() => {
    const map: Record<string, OrderRecord> = {};
    for (const o of orders) map[o.id] = o;
    return map;
  }, [orders]);

  const handleOrderUpsert = (ord: OrderRecord) => {
    setOrders((prev) => {
      const exists = prev.some((o) => o.id === ord.id);
      return exists ? prev.map((o) => (o.id === ord.id ? ord : o)) : [ord, ...prev];
    });
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setCart(null);
    setOrders([]);
    setSuggestions(null);
  };

  if (!authChecked) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', height: '100vh', color: 'var(--ink-muted)' }}>
        Loading Twiggy Genie…
      </div>
    );
  }

  return (
    <div className="app-shell">
      <CulinaryAmbientBackdrop />
      <header className="topbar">
        <div className="brand-group">
          <TwiggyLogo size={40} />
          <div>
            <h1 className="brand-title">Twiggy Genie</h1>
            <div className="brand-sub">
              <span className="status-live-dot" aria-hidden="true" />
              Fresh Indian Food · 6 Cities
            </div>
          </div>
        </div>

        {user && (
          <div className="topbar-actions">
            {suggestions && (
              <span className="context-chip" title={suggestions.weather.vibe}>
                <CloudSun size={14} style={{ color: 'var(--accent)' }} />
                {suggestions.city} · {suggestions.weather.temp_c}°C · {suggestions.time_slot}
              </span>
            )}
            <button className="btn btn-sm" onClick={() => setShowRestaurants(true)}>
              <Store size={14} /> Menus
            </button>
            <button className="btn btn-sm" onClick={() => setShowGroup(true)}>
              <Users size={14} /> Group Order
            </button>
            <button className="btn btn-sm" onClick={() => setShowMcp(true)} title="Connect external AI assistants">
              <Sparkles size={14} /> Connect AI
            </button>
            <button className="btn btn-sm" onClick={handleLogout} title="Sign out" aria-label="Sign out">
              <LogOut size={14} />
            </button>
          </div>
        )}
      </header>

      {!user ? (
        <AuthModal
          mode="auth"
          user={null}
          onSuccess={(loggedInUser) => {
            setUser(loggedInUser);
            notify(`Welcome back, ${loggedInUser.name.split(' ')[0]}!`);
            void loadUserData();
          }}
        />
      ) : (
        <main className="workspace">
          <ChatPanel
            user={user}
            suggestions={suggestions}
            ordersById={ordersById}
            onCartUpdate={setCart}
            onOrderPlaced={(order) => {
              handleOrderUpsert(order);
              notify(`Order placed at ${order.restaurant_name} — live tracking started!`);
            }}
            onOrderUpdated={handleOrderUpsert}
            onOpenProfile={() => setShowProfile(true)}
          />
          <CartPanel
            cart={cart}
            orders={orders}
            onCartChange={setCart}
            onOrderPlaced={(order) => {
              handleOrderUpsert(order);
              notify(`Order placed at ${order.restaurant_name}!`);
            }}
            onOrderUpdated={handleOrderUpsert}
          />
        </main>
      )}

      {user && showProfile && (
        <AuthModal
          mode="profile"
          user={user}
          onSuccess={(updated) => {
            setUser(updated);
            setShowProfile(false);
            notify(`Profile updated · ${updated.diet.toUpperCase()} in ${updated.city}`);
            void loadUserData();
          }}
          onClose={() => setShowProfile(false)}
        />
      )}

      {user && showRestaurants && (
        <RestaurantDrawer
          user={user}
          onCartUpdate={(nextCart) => {
            setCart(nextCart);
            notify('Cart updated!');
          }}
          onClose={() => setShowRestaurants(false)}
        />
      )}

      {user && showGroup && (
        <GroupOrderModal
          user={user}
          onCartUpdate={(nextCart) => {
            setCart(nextCart);
            notify('Group order items synced to cart!');
          }}
          onClose={() => setShowGroup(false)}
        />
      )}

      {user && showMcp && <McpSetupModal onClose={() => setShowMcp(false)} />}

      {toast && (
        <div className="hf-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
};
