export interface CityGeo {
  city: string;
  lat: number;
  lng: number;
  defaultAddress: string;
}

export const CITY_COORDINATES: Record<string, CityGeo> = {
  Bengaluru: {
    city: 'Bengaluru',
    lat: 12.968,
    lng: 77.5871,
    defaultAddress: '12th Main, Indiranagar, Bengaluru 560038',
  },
  Mumbai: {
    city: 'Mumbai',
    lat: 19.059,
    lng: 72.8782,
    defaultAddress: 'Linking Road, Bandra West, Mumbai 400050',
  },
  Delhi: {
    city: 'Delhi',
    lat: 28.6225,
    lng: 77.2146,
    defaultAddress: 'Connaught Place, Block B, New Delhi 110001',
  },
  Hyderabad: {
    city: 'Hyderabad',
    lat: 17.3892,
    lng: 78.4804,
    defaultAddress: 'Road No. 12, Banjara Hills, Hyderabad 500034',
  },
  Chennai: {
    city: 'Chennai',
    lat: 13.0689,
    lng: 80.2747,
    defaultAddress: 'Khader Nawaz Khan Road, Nungambakkam, Chennai 600006',
  },
  Pune: {
    city: 'Pune',
    lat: 18.5116,
    lng: 73.8745,
    defaultAddress: 'Lane 7, Koregaon Park, Pune 411001',
  },
};

export const SUPPORTED_CITIES = Object.keys(CITY_COORDINATES);

export function normalizeCity(input?: string | null): string {
  if (!input || !input.trim()) return 'Bengaluru';
  const resolved = resolveSearchCity(input);
  return SUPPORTED_CITIES.includes(resolved) ? resolved : 'Bengaluru';
}

/**
 * Normalizes known Indian city aliases (e.g. Bangalore -> Bengaluru, Bombay -> Mumbai)
 * while preserving unknown city names verbatim so searches for unsupported cities return 0 results.
 */
export function resolveSearchCity(input?: string | null): string {
  if (!input || !input.trim()) return 'Bengaluru';
  const trimmed = input.trim();
  const key = trimmed.toLowerCase();
  const aliases: Record<string, string> = {
    bangalore: 'Bengaluru',
    bengaluru: 'Bengaluru',
    blr: 'Bengaluru',
    mumbai: 'Mumbai',
    bombay: 'Mumbai',
    delhi: 'Delhi',
    'new delhi': 'Delhi',
    ncr: 'Delhi',
    hyderabad: 'Hyderabad',
    hyd: 'Hyderabad',
    chennai: 'Chennai',
    madras: 'Chennai',
    pune: 'Pune',
  };
  if (aliases[key]) return aliases[key];
  const exact = SUPPORTED_CITIES.find((c) => c.toLowerCase() === key);
  return exact ?? trimmed;
}

export function getCityGeo(city?: string | null): CityGeo {
  return CITY_COORDINATES[normalizeCity(city)];
}

/**
 * Great-circle Haversine distance in kilometers.
 */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Compute road travel minutes from Haversine distance.
 * Assumes ~25 km/h effective urban scooter speed (~2.4 min/km) + 3 min pickup buffer,
 * clamped to [5, 45] minutes.
 */
export function computeTravelMinutes(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return 10;
  return Math.max(5, Math.min(45, Math.round(distanceKm * 2.4 + 3)));
}

/**
 * Delivery ETA = prep_minutes + distance-based travel time.
 */
export function computeDeliveryEta(
  prepMinutes: number,
  userLat: number,
  userLng: number,
  restLat: number,
  restLng: number
): { distance_km: number; travel_minutes: number; eta_minutes: number } {
  const distance_km = haversineKm(userLat, userLng, restLat, restLng);
  const travel_minutes = computeTravelMinutes(distance_km);
  return {
    distance_km,
    travel_minutes,
    eta_minutes: prepMinutes + travel_minutes,
  };
}
