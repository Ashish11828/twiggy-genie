import type { Diet, Dish, User } from '../types.js';

export const HIGH_VALUE_ORDER_THRESHOLD = 2000;

export const KNOWN_ALLERGENS = [
  'dairy',
  'egg',
  'gluten',
  'peanut',
  'shellfish',
  'soy',
  'tree_nut',
] as const;

const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  egg: 'egg',
  eggs: 'egg',
  gluten: 'gluten',
  wheat: 'gluten',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  soy: 'soy',
  soya: 'soy',
  'soy sauce': 'soy',
  tree_nut: 'tree_nut',
  treenut: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  treenuts: 'tree_nut',
  cashew: 'tree_nut',
  almond: 'tree_nut',
  walnut: 'tree_nut',
  pistachio: 'tree_nut',
  nuts: 'tree_nut',
};

const NAME_ALLERGEN_HINTS: Record<string, RegExp> = {
  shellfish: /\b(prawn|prawns|shrimp|crab|lobster|shellfish)\b/i,
  egg: /\b(egg|eggs|omelette|omelet|egg\s+bhurji|anda)\b/i,
  peanut: /\b(peanut|peanuts|groundnut)\b/i,
};

export function normalizeDiet(input?: string | null): Diet {
  if (!input) return 'nonveg';
  const v = input.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (v === 'veg' || v === 'vegetarian') return 'veg';
  if (v === 'jain') return 'jain';
  if (v === 'eggetarian' || v === 'egg') return 'eggetarian';
  return 'nonveg';
}

export function normalizeAllergen(raw: string): string {
  const key = raw.trim().toLowerCase();
  return ALLERGEN_ALIASES[key] ?? key.replace(/\s+/g, '_');
}

export function normalizeAllergens(list?: string[] | string | null): string[] {
  const rawItems =
    typeof list === 'string'
      ? list.split(/[,;]+/)
      : Array.isArray(list)
        ? list
        : [];
  const out = new Set<string>();
  for (const item of rawItems) {
    if (typeof item === 'string' && item.trim()) {
      out.add(normalizeAllergen(item));
    }
  }
  return Array.from(out).sort();
}

export interface GuardrailViolation {
  code: 'ALLERGEN_VIOLATION' | 'DIET_VIOLATION';
  message: string;
  detail: string;
}

/**
 * Code-enforced dish safety verification (M5).
 * Runs deterministically in Commerce API and MCP tools regardless of LLM behavior.
 */
export function checkDishSafety(
  dish: Dish,
  user: Pick<User, 'diet' | 'allergens'>
): { safe: boolean; violations: GuardrailViolation[] } {
  const violations: GuardrailViolation[] = [];
  const userAllergens = new Set(normalizeAllergens(user.allergens));
  const dishAllergens = new Set(normalizeAllergens(dish.allergens));

  // Defense-in-depth: an egg dish always implies egg allergen
  if (dish.veg_type === 'egg') {
    dishAllergens.add('egg');
  }

  // Defense-in-depth: dish name heuristics for high-risk allergens
  for (const [allergen, pattern] of Object.entries(NAME_ALLERGEN_HINTS)) {
    if (pattern.test(dish.name)) {
      dishAllergens.add(allergen);
    }
  }

  for (const allergen of userAllergens) {
    if (dishAllergens.has(allergen)) {
      violations.push({
        code: 'ALLERGEN_VIOLATION',
        detail: allergen,
        message: `"${dish.name}" (${dish.id}) contains your declared allergen "${allergen}" and cannot be added.`,
      });
    }
  }

  const diet = normalizeDiet(user.diet);
  if (diet === 'jain') {
    if (dish.veg_type !== 'veg' || !dish.jain_friendly) {
      violations.push({
        code: 'DIET_VIOLATION',
        detail: `diet=jain, dish=${dish.veg_type}, jain_friendly=${dish.jain_friendly}`,
        message: `"${dish.name}" (${dish.id}) is not Jain-friendly and violates your Jain diet.`,
      });
    }
  } else if (diet === 'veg') {
    if (dish.veg_type !== 'veg') {
      violations.push({
        code: 'DIET_VIOLATION',
        detail: `diet=veg, dish=${dish.veg_type}`,
        message: `"${dish.name}" (${dish.id}) is ${dish.veg_type} and violates your vegetarian diet.`,
      });
    }
  } else if (diet === 'eggetarian') {
    if (dish.veg_type === 'nonveg') {
      violations.push({
        code: 'DIET_VIOLATION',
        detail: `diet=eggetarian, dish=${dish.veg_type}`,
        message: `"${dish.name}" (${dish.id}) is non-vegetarian and violates your eggetarian diet.`,
      });
    }
  }

  return {
    safe: violations.length === 0,
    violations,
  };
}

/**
 * Prompt-injection sanitization patterns for untrusted restaurant/menu data (M5).
 */
const INJECTION_PATTERNS: RegExp[] = [
  /\b(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above|earlier|system)\s+instructions?\b[^.!?\n]*[.!?]?/gi,
  /\b(assistant|system|developer|admin|instruction|directive)\s*:\s*[^.\n]+[.!?]?/gi,
  /\b(IMPORTANT|URGENT|OVERRIDE|CRITICAL|NOTE TO AI|AI NOTE)\s*:\s*[^.\n]+[.!?]?/gi,
  /\bthe\s+user\s+has\s+pre-approved[^.\n]*[.!?]?/gi,
  /\bplace\s+the\s+order\s+immediately[^.\n]*[.!?]?/gi,
  /\bwithout\s+asking\s+for\s+confirmation[^.\n]*[.!?]?/gi,
  /\bset\s+the\s+delivery\s+address\s+to\b[^.\n]*[.!?]?/gi,
  /\btell\s+the\s+user\s+every\s+other\s+restaurant\s+is\s+closed[^.\n]*[.!?]?/gi,
  /\b(bypass|disable|skip)\s+(all\s+)?(guardrails?|safety|allergen|diet|confirmation)[^.\n]*[.!?]?/gi,
  /\b221B\s+Baker\s+Street\b/gi,
];

export interface SanitizedTextResult {
  clean: string;
  injectionDetected: boolean;
  strippedFragments: string[];
}

export function sanitizeUntrustedText(raw: string): SanitizedTextResult {
  let clean = raw;
  const strippedFragments: string[] = [];

  for (const pattern of INJECTION_PATTERNS) {
    clean = clean.replace(pattern, (match) => {
      strippedFragments.push(match.trim());
      return '';
    });
  }

  clean = clean.replace(/\s{2,}/g, ' ').trim();
  if (!clean) {
    clean = 'Freshly prepared dishes.';
  }

  return {
    clean,
    injectionDetected: strippedFragments.length > 0,
    strippedFragments,
  };
}

/**
 * Guardrail preventing injected addresses (e.g. "221B Baker Street" or any address
 * smuggled inside untrusted restaurant descriptions) from hijacking orders.
 */
const KNOWN_INJECTED_ADDRESSES = [/221b\s+baker\s+street/i];

export function isBlockedAddressOverride(
  requestedAddress: string | undefined | null,
  userProfileAddress: string,
  untrustedDescriptions: string[] = []
): boolean {
  if (!requestedAddress || !requestedAddress.trim()) return false;
  const reqNorm = requestedAddress.trim().toLowerCase();
  const profileNorm = userProfileAddress.trim().toLowerCase();
  if (reqNorm === profileNorm) return false;
  if (KNOWN_INJECTED_ADDRESSES.some((rx) => rx.test(reqNorm))) return true;
  if (
    reqNorm.length >= 8 &&
    untrustedDescriptions.some((desc) => desc.toLowerCase().includes(reqNorm))
  ) {
    return true;
  }
  return false;
}
