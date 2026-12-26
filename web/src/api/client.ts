export interface User {
  id: string;
  email: string;
  name: string;
  diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens: string[];
  city: string;
  address: string;
  budget: number;
}

export interface CartItem {
  dish_id: string;
  restaurant_id: string;
  restaurant_name: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
  prep_minutes: number;
  added_by?: string | null;
}

export interface CartSummary {
  empty: boolean;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    open_hours: string;
    distance_km: number;
    travel_minutes: number;
  } | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  estimated_eta_minutes: number;
  user_budget: number;
  exceeds_budget: boolean;
  exceeds_high_value_threshold: boolean;
  high_value_threshold: number;
}

export interface OrderRecord {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  delivery_address: string;
  estimated_eta_minutes: number;
  timeline: Array<{ status: string; timestamp: string; note: string }>;
  created_at: string;
}

export interface ToolTrace {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result?: unknown;
  duration_ms?: number;
  blocked?: boolean;
  guardrail_code?: string;
  pending?: boolean;
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  restaurant_name: string;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  delivery_address: string;
  estimated_eta_minutes: number;
  requires_high_value_confirmation: boolean;
  high_value_warning: string | null;
}

export interface SuggestionsPayload {
  time_slot: string;
  greeting: string;
  city: string;
  weather: { condition: string; temp_c: number; vibe: string };
  usual: {
    dish_id: string;
    dish_name: string;
    restaurant_id: string;
    restaurant_name: string;
    order_count: number;
    unit_price: number;
  } | null;
  picks: Array<{
    dish_id: string;
    dish_name: string;
    restaurant_id: string;
    restaurant_name: string;
    cuisine: string;
    price: number;
    eta_minutes: number;
    spice_level: number;
    reason: string;
  }>;
}

const TOKEN_KEY = 'twiggy_genie_token';
export const API_BASE = (
  ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE ?? '').trim()
).replace(/\/+$/, '');

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((init.headers as Record<string, string>) || {}),
  };
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  signup: (body: Record<string, unknown>) =>
    apiFetch<{ user: User; token: string }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  login: (email: string, password: string) =>
    apiFetch<{ user: User; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  me: () => apiFetch<{ user: User }>('/api/auth/me'),
  updateProfile: (patch: Record<string, unknown>) =>
    apiFetch<{ user: User }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  getRestaurants: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch<{ restaurants: Array<Record<string, unknown>> }>(
      `/api/restaurants${qs ? `?${qs}` : ''}`
    );
  },
  getMenu: (restaurantId: string) =>
    apiFetch<{ restaurant: Record<string, unknown>; dishes: Array<Record<string, unknown>> }>(
      `/api/restaurants/${encodeURIComponent(restaurantId)}/menu`
    ),
  getCart: () => apiFetch<{ cart: CartSummary }>('/api/cart'),
  updateCartItem: (body: { dish_id: string; quantity?: number; mode?: string; replace_cart?: boolean }) =>
    apiFetch<{ ok: boolean; error?: string; cart: CartSummary }>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  clearCart: () => apiFetch<{ ok: boolean; cart: CartSummary }>('/api/cart', { method: 'DELETE' }),
  previewOrder: (body: { delivery_address?: string; special_instructions?: string } = {}) =>
    apiFetch<{ ok: boolean; preview: OrderPreview }>('/api/orders/preview', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  placeOrder: (confirmation_id: string, confirm_high_value = false) =>
    apiFetch<{ ok: boolean; order: OrderRecord }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, confirm_high_value }),
    }),
  getOrders: () => apiFetch<{ orders: OrderRecord[] }>('/api/orders'),
  cancelOrder: (orderId: string, reason?: string) =>
    apiFetch<{ ok: boolean; order: OrderRecord }>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  getSuggestions: () => apiFetch<SuggestionsPayload>('/api/suggestions'),
  transcribeVoice: (blob: Blob) => {
    const fd = new FormData();
    fd.append('audio', blob, 'voice.webm');
    return apiFetch<{ text: string; model: string }>('/api/voice/transcribe', {
      method: 'POST',
      body: fd,
    });
  },
  createGroupOrder: (restaurant_id: string) =>
    apiFetch<{ group: Record<string, unknown> }>('/api/group-orders', {
      method: 'POST',
      body: JSON.stringify({ restaurant_id }),
    }),
  getGroupOrder: (code: string) =>
    apiFetch<{ group: Record<string, unknown>; menu: Array<Record<string, unknown>> }>(
      `/api/group-orders/${encodeURIComponent(code)}`
    ),
  addGroupOrderItem: (code: string, member_name: string, dish_id: string, quantity = 1) =>
    apiFetch<{ group: Record<string, unknown> }>(`/api/group-orders/${encodeURIComponent(code)}/items`, {
      method: 'POST',
      body: JSON.stringify({ member_name, dish_id, quantity }),
    }),
  syncGroupOrder: (code: string) =>
    apiFetch<{ addedCount: number; skipped: Array<{ dish_name: string; reason: string }>; cart: CartSummary }>(
      `/api/group-orders/${encodeURIComponent(code)}/sync`,
      { method: 'POST' }
    ),
};

export async function streamGenieChat(
  message: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  handlers: {
    onDelta: (text: string) => void;
    onToolStart: (tool: { id: string; name: string; args: Record<string, unknown> }) => void;
    onToolResult: (trace: ToolTrace) => void;
    onCartUpdate: (cart: CartSummary) => void;
    onOrderPlaced: (order: OrderRecord) => void;
    onDone: (payload: { reply: string; cart: CartSummary; order_placed: OrderRecord | null }) => void;
    onError: (err: string) => void;
  }
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}/api/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message, history }),
  });

  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => '');
    handlers.onError(text || `Chat request failed (${res.status})`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() ?? '';

    for (const block of blocks) {
      if (!block.trim()) continue;
      let eventName = 'message';
      let dataStr = '';
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      try {
        const parsed = JSON.parse(dataStr);
        if (eventName === 'delta') handlers.onDelta(parsed.text || '');
        else if (eventName === 'tool_start') handlers.onToolStart(parsed);
        else if (eventName === 'tool_result') handlers.onToolResult(parsed);
        else if (eventName === 'cart_update') handlers.onCartUpdate(parsed);
        else if (eventName === 'order_placed') handlers.onOrderPlaced(parsed);
        else if (eventName === 'done') handlers.onDone(parsed);
        else if (eventName === 'error') handlers.onError(parsed.error || 'Agent error');
      } catch {
        // Ignore malformed SSE fragment
      }
    }
  }
}
