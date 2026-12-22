export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export type VegType = 'veg' | 'egg' | 'nonveg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface User {
  id: string;
  email: string;
  name: string;
  diet: Diet;
  allergens: string[];
  city: string;
  address: string;
  lat: number;
  lng: number;
  budget: number;
  created_at: string;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface AnnotatedDish extends Dish {
  eta_minutes: number;
  safe_for_user: boolean;
  safety_warnings: string[];
}

export interface CartItemView {
  dish_id: string;
  restaurant_id: string;
  restaurant_name: string;
  name: string;
  veg_type: VegType;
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
  items: CartItemView[];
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

export interface OrderTimelineEntry {
  status: OrderStatus;
  timestamp: string;
  note: string;
}

export interface OrderRecord {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: OrderStatus;
  items: CartItemView[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  delivery_address: string;
  special_instructions: string;
  estimated_eta_minutes: number;
  confirmation_id: string;
  timeline: OrderTimelineEntry[];
  created_at: string;
  updated_at: string;
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItemView[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  delivery_address: string;
  special_instructions: string;
  estimated_eta_minutes: number;
  exceeds_user_budget: boolean;
  user_budget: number;
  requires_high_value_confirmation: boolean;
  high_value_warning: string | null;
}

export interface ToolCallTrace {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result: unknown;
  duration_ms: number;
  blocked?: boolean;
  guardrail_code?: string;
}

export interface GroupOrderView {
  code: string;
  host_name: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_city: string;
  status: 'OPEN' | 'CHECKED_OUT';
  items: Array<{
    id: number;
    member_name: string;
    dish_id: string;
    dish_name: string;
    price: number;
    quantity: number;
    line_total: number;
  }>;
  subtotal: number;
  created_at: string;
}
