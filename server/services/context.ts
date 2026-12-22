import type { User } from '../types.js';
import { getUserOrderMemory, searchRestaurants } from './commerce.js';

interface WeatherProfile {
  condition: string;
  temp_c: number;
  vibe: string;
  preferredCuisines: string[];
  minSpice?: number;
}

const CITY_WEATHER: Record<string, WeatherProfile> = {
  Bengaluru: {
    condition: 'Light drizzle & breezy',
    temp_c: 22,
    vibe: 'Crisp rainy weather calls for hot dosas, steaming sambar, or spicy biryani',
    preferredCuisines: ['South Indian', 'Biryani', 'Street Food'],
    minSpice: 3,
  },
  Mumbai: {
    condition: 'Warm coastal breeze',
    temp_c: 29,
    vibe: 'Warm sea breeze pairs great with coastal flavours, chaat, or light bowls',
    preferredCuisines: ['Street Food', 'Seafood', 'Healthy'],
  },
  Delhi: {
    condition: 'Cool & crisp',
    temp_c: 18,
    vibe: 'Chilly Delhi air is made for rich North Indian gravies and warm kebabs',
    preferredCuisines: ['North Indian', 'Biryani', 'Street Food'],
    minSpice: 3,
  },
  Hyderabad: {
    condition: 'Pleasant evening',
    temp_c: 26,
    vibe: 'Perfect weather for fragrant Hyderabadi Biryani and spicy starters',
    preferredCuisines: ['Biryani', 'South Indian', 'North Indian'],
    minSpice: 3,
  },
  Chennai: {
    condition: 'Warm & sunny',
    temp_c: 31,
    vibe: 'Light South Indian comfort meals or chilled desserts hit the spot',
    preferredCuisines: ['South Indian', 'Desserts', 'Healthy'],
  },
  Pune: {
    condition: 'Cool & pleasant',
    temp_c: 23,
    vibe: 'Pleasant Pune weather is ideal for crispy street food or wholesome thalis',
    preferredCuisines: ['Street Food', 'North Indian', 'South Indian'],
  },
};

function getIstSlot(date = new Date()): {
  slot: string;
  greeting: string;
  cuisines: string[];
  maxSpice?: number;
} {
  // IST = UTC + 5:30
  const utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes();
  const istHour = Math.floor(((utcMinutes + 330) % 1440) / 60);

  if (istHour >= 6 && istHour < 11) {
    return {
      slot: 'Breakfast',
      greeting: 'Good morning',
      cuisines: ['South Indian', 'Healthy'],
      maxSpice: 3,
    };
  }
  if (istHour >= 11 && istHour < 16) {
    return {
      slot: 'Lunch',
      greeting: 'Lunchtime',
      cuisines: ['North Indian', 'Biryani', 'South Indian', 'Healthy'],
    };
  }
  if (istHour >= 16 && istHour < 19) {
    return {
      slot: 'Evening Snacks',
      greeting: 'Chai-time cravings',
      cuisines: ['Street Food', 'Desserts', 'South Indian'],
    };
  }
  if (istHour >= 19 && istHour < 23) {
    return {
      slot: 'Dinner',
      greeting: 'Good evening',
      cuisines: ['Biryani', 'North Indian', 'Chinese', 'Seafood'],
    };
  }
  return {
    slot: 'Late Night',
    greeting: 'Late-night bites',
    cuisines: ['Biryani', 'Chinese', 'Desserts', 'Street Food'],
  };
}

export function getContextualSuggestions(user: User) {
  const timeCtx = getIstSlot();
  const weather = CITY_WEATHER[user.city] ?? CITY_WEATHER.Bengaluru;
  const memory = getUserOrderMemory(user);

  const search = searchRestaurants(user, {
    city: user.city,
    max_price: user.budget,
    open_only: true,
    limit: 6,
  });

  const preferredSet = new Set([...timeCtx.cuisines, ...weather.preferredCuisines]);
  const picks: Array<{
    dish_id: string;
    dish_name: string;
    restaurant_id: string;
    restaurant_name: string;
    cuisine: string;
    price: number;
    eta_minutes: number;
    spice_level: number;
    reason: string;
  }> = [];

  for (const r of search.restaurants) {
    if (!preferredSet.has(r.cuisine) && picks.length >= 2) continue;
    const dish = r.matching_dishes[0];
    if (!dish) continue;
    picks.push({
      dish_id: dish.id,
      dish_name: dish.name,
      restaurant_id: r.id,
      restaurant_name: r.name,
      cuisine: r.cuisine,
      price: dish.price,
      eta_minutes: dish.eta_minutes,
      spice_level: dish.spice_level,
      reason: `${timeCtx.slot} pick · ${weather.condition}`,
    });
    if (picks.length >= 4) break;
  }

  return {
    time_slot: timeCtx.slot,
    greeting: timeCtx.greeting,
    city: user.city,
    weather: {
      condition: weather.condition,
      temp_c: weather.temp_c,
      vibe: weather.vibe,
    },
    usual: memory.usual,
    picks,
  };
}
