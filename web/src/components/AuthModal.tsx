import React, { useState } from 'react';
import { ShieldAlert, User as UserIcon, X } from 'lucide-react';
import { api, setStoredToken, type User } from '../api/client';
import { AuthCulinaryShowcase, TwiggyLogo } from './FoodArt';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGENS = ['peanut', 'dairy', 'egg', 'gluten', 'shellfish', 'soy', 'tree_nut'];

interface AuthModalProps {
  mode: 'auth' | 'profile';
  user: User | null;
  onSuccess: (user: User, token?: string) => void;
  onClose?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ mode, user, onSuccess, onClose }) => {
  const [tab, setTab] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState(user?.email ?? 'demo@twiggy.in');
  const [password, setPassword] = useState('twiggy123');
  const [name, setName] = useState(user?.name ?? '');
  const [diet, setDiet] = useState<User['diet']>(user?.diet ?? 'veg');
  const [allergens, setAllergens] = useState<string[]>(user?.allergens ?? []);
  const [city, setCity] = useState(user?.city ?? 'Bengaluru');
  const [address, setAddress] = useState(user?.address ?? '');
  const [budget, setBudget] = useState(String(user?.budget ?? 500));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'profile') {
        const res = await api.updateProfile({
          name,
          diet,
          allergens,
          city,
          address,
          budget: Number(budget) || 500,
        });
        onSuccess(res.user);
      } else if (tab === 'login') {
        const res = await api.login(email, password);
        setStoredToken(res.token);
        onSuccess(res.user, res.token);
      } else {
        const res = await api.signup({
          email,
          password,
          name,
          diet,
          allergens,
          city,
          address,
          budget: Number(budget) || 500,
        });
        setStoredToken(res.token);
        onSuccess(res.user, res.token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const formCard = (
    <div className={`modal-card ${mode === 'auth' ? 'auth-form-card' : ''}`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
          {mode === 'profile' ? (
            <div className="brand-mark" style={{ width: 38, height: 38 }}>
              <UserIcon size={18} />
            </div>
          ) : (
            <TwiggyLogo size={42} />
          )}
          <div>
            <h2 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: 21 }}>
              {mode === 'profile' ? 'Dietary & Delivery Profile' : 'Welcome to Twiggy Genie'}
            </h2>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                {mode === 'profile'
                  ? 'Your diet and allergy preferences protect every meal you order.'
                  : 'Sign in or create a profile with your diet, allergens & city.'}
              </div>
            </div>
          </div>
          {onClose && (
            <button className="btn btn-icon" onClick={onClose} aria-label="Close modal">
              <X size={16} />
            </button>
          )}
        </div>

        {mode === 'auth' && (
          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <button
              type="button"
              className={`btn ${tab === 'login' ? 'btn-primary' : ''}`}
              style={{ flex: 1 }}
              onClick={() => setTab('login')}
            >
              Sign In
            </button>
            <button
              type="button"
              className={`btn ${tab === 'signup' ? 'btn-primary' : ''}`}
              style={{ flex: 1 }}
              onClick={() => {
                setTab('signup');
                if (email === 'demo@twiggy.in') {
                  setEmail('');
                  setPassword('');
                }
              }}
            >
              Create Account
            </button>
          </div>
        )}

        {error && (
          <div className="alert-box alert-danger" style={{ marginBottom: 12 }}>
            <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        <form className="form-grid" onSubmit={handleSubmit}>
          {mode === 'auth' && (
            <>
              <div className="field">
                <label htmlFor="auth-email">Email</label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
              <div className="field">
                <label htmlFor="auth-password">Password</label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
            </>
          )}

          {(mode === 'profile' || tab === 'signup') && (
            <>
              <div className="field">
                <label htmlFor="prof-name">Full Name</label>
                <input
                  id="prof-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Priya Nair"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div className="field">
                  <label htmlFor="prof-city">City</label>
                  <select id="prof-city" value={city} onChange={(e) => setCity(e.target.value)}>
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="prof-diet">Diet</label>
                  <select
                    id="prof-diet"
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as User['diet'])}
                  >
                    <option value="veg">Vegetarian</option>
                    <option value="jain">Jain (No Onion/Garlic)</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-Vegetarian</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 130px', gap: 10 }}>
                <div className="field">
                  <label htmlFor="prof-addr">Delivery Address</label>
                  <input
                    id="prof-addr"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Leave blank for city default"
                  />
                </div>
                <div className="field">
                  <label htmlFor="prof-budget">Budget (₹)</label>
                  <input
                    id="prof-budget"
                    type="number"
                    min={100}
                    max={10000}
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label>Allergies to Avoid (optional — tap to select)</label>
                <div className="allergen-grid">
                  {ALLERGENS.map((a) => {
                    const label = a
                      .replace('_', ' ')
                      .replace(/\b\w/g, (ch) => ch.toUpperCase());
                    const selected = allergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        aria-pressed={selected}
                        className={`allergen-pill ${selected ? 'selected' : ''}`}
                        onClick={() => toggleAllergen(a)}
                      >
                        {selected ? `✓ Avoid ${label}` : label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          <button type="submit" className="btn btn-primary" disabled={busy} style={{ marginTop: 4 }}>
            {busy
              ? 'Please wait...'
              : mode === 'profile'
                ? 'Save Profile'
                : tab === 'login'
                  ? 'Sign In'
                  : 'Create Account & Start Ordering'}
          </button>

          {mode === 'auth' && tab === 'login' && (
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', textAlign: 'center' }}>
              Demo account pre-filled: <code>demo@twiggy.in</code> / <code>twiggy123</code> (Veg, No Peanuts, Bengaluru)
            </div>
          )}
        </form>
    </div>
  );

  if (mode === 'auth') {
    return (
      <div className="auth-split-shell">
        <AuthCulinaryShowcase />
        <div className="auth-form-pane">{formCard}</div>
      </div>
    );
  }

  return <div className="modal-backdrop">{formCard}</div>;
};
