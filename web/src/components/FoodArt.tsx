import React from 'react';

/**
 * Bespoke Twiggy Genie brand emblem:
 * Royal purple-to-emerald badge with serving cloche, fresh "Twiggy" leaf sprig,
 * sparkle star, and gently animated rising genie steam.
 */
export const TwiggyLogo: React.FC<{ size?: number; className?: string }> = ({
  size = 40,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`twiggy-logo-svg ${className}`}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="tgLogoBg" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
        <stop stopColor="#7C3AED" />
        <stop offset="0.58" stopColor="#5B21B6" />
        <stop offset="1" stopColor="#059669" />
      </linearGradient>
      <linearGradient id="tgLogoLeaf" x1="36" y1="10" x2="52" y2="24" gradientUnits="userSpaceOnUse">
        <stop stopColor="#6EE7B7" />
        <stop offset="1" stopColor="#10B981" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#tgLogoBg)" />
    <path
      className="steam-wisp steam-1"
      d="M27 25 C25 20 30 17 28 12"
      stroke="#EDE9FE"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
    <path
      className="steam-wisp steam-2"
      d="M35 23 C33 18 38 15 36 10"
      stroke="#A7F3D0"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
    <path d="M40 24 C45 16 52 15 53 19 C54 24 47 28 40 24 Z" fill="url(#tgLogoLeaf)" />
    <path d="M16 39 C16 29.5 23.2 24 32 24 C40.8 24 48 29.5 48 39 Z" fill="#FFFFFF" fillOpacity="0.96" />
    <rect x="13" y="39.5" width="38" height="4.5" rx="2.25" fill="#6EE7B7" />
    <path
      d="M19 45.5 H45 L42.5 51 C41.5 53 39.5 54 37.2 54 H26.8 C24.5 54 22.5 53 21.5 51 Z"
      fill="#DDD6FE"
    />
    <path
      d="M19 19 L20.4 22 L23.4 23.4 L20.4 24.8 L19 27.8 L17.6 24.8 L14.6 23.4 L17.6 22 Z"
      fill="#6EE7B7"
    />
  </svg>
);

/**
 * Authentic FSSAI-style Indian dietary indicator (green veg, amber egg, crimson non-veg).
 */
export const DietMark: React.FC<{ vegType?: 'veg' | 'egg' | 'nonveg' | string; jain?: boolean }> = ({
  vegType = 'veg',
  jain,
}) => {
  const kind = vegType === 'nonveg' ? 'nonveg' : vegType === 'egg' ? 'egg' : 'veg';
  const label = jain ? 'Jain Vegetarian' : kind === 'nonveg' ? 'Non-Vegetarian' : kind === 'egg' ? 'Contains Egg' : 'Vegetarian';
  return (
    <span className={`diet-mark diet-mark-${kind}`} title={label} aria-label={label}>
      <span className="diet-mark-dot" />
    </span>
  );
};

/**
 * Steaming copper/terracotta Biryani Handi with rising animated steam wisps.
 */
export const SteamingHandi: React.FC<{ size?: number; className?: string }> = ({
  size = 76,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 96 96"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`food-svg steaming-handi ${className}`}
    aria-hidden="true"
  >
    {/* Rising steam wisps */}
    <path
      className="steam-wisp steam-1"
      d="M34 36 C30 28, 38 22, 34 13"
      stroke="#D94E28"
      strokeWidth="2.6"
      strokeLinecap="round"
      opacity="0.72"
    />
    <path
      className="steam-wisp steam-2"
      d="M48 34 C44 24, 53 18, 48 8"
      stroke="#E07A2F"
      strokeWidth="2.8"
      strokeLinecap="round"
      opacity="0.82"
    />
    <path
      className="steam-wisp steam-3"
      d="M62 36 C58 28, 66 22, 62 13"
      stroke="#D94E28"
      strokeWidth="2.6"
      strokeLinecap="round"
      opacity="0.72"
    />

    {/* Saffron garnish rice mound */}
    <ellipse cx="48" cy="48" rx="25" ry="9" fill="#F8D27C" />
    <path d="M31 47 Q40 40 48 45 Q56 40 65 47" fill="#F4BA4E" />
    {/* Cilantro & saffron flecks */}
    <circle cx="40" cy="45" r="2" fill="#1D7A4C" />
    <circle cx="53" cy="44" r="2.1" fill="#1D7A4C" />
    <circle cx="47" cy="48" r="1.8" fill="#D94E28" />
    <circle cx="58" cy="47" r="1.6" fill="#D94E28" />

    {/* Terracotta / copper handi pot */}
    <path
      d="M21 48 C19 66, 29 79, 48 79 C67 79, 77 66, 75 48 Z"
      fill="url(#handiGrad)"
      stroke="#8A2D14"
      strokeWidth="2.2"
    />
    {/* Rim */}
    <rect x="18" y="45" width="60" height="7" rx="3.5" fill="#C4411E" stroke="#8A2D14" strokeWidth="2" />
    {/* Decorative hammered band */}
    <path d="M25 60 Q48 66 71 60" stroke="#F8D27C" strokeWidth="1.8" strokeDasharray="3 4" opacity="0.75" />
    {/* Specular shine */}
    <path d="M29 56 C28 63, 31 69, 36 72" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" opacity="0.32" />
    {/* Ground shadow */}
    <ellipse cx="48" cy="84" rx="24" ry="4" fill="#1F1915" opacity="0.1" />

    <defs>
      <linearGradient id="handiGrad" x1="22" y1="48" x2="74" y2="79" gradientUnits="userSpaceOnUse">
        <stop stopColor="#E6643C" />
        <stop offset="0.55" stopColor="#C94521" />
        <stop offset="1" stopColor="#9A3115" />
      </linearGradient>
    </defs>
  </svg>
);

/**
 * Crispy Masala Dosa with sambar & coconut chutney bowls.
 */
export const MasalaDosaArt: React.FC<{ size?: number }> = ({ size = 62 }) => (
  <svg width={size} height={size} viewBox="0 0 80 80" fill="none" aria-hidden="true">
    {/* Banana leaf / plate */}
    <ellipse cx="40" cy="54" rx="33" ry="16" fill="#E6F5ED" stroke="#1D7A4C" strokeWidth="1.8" />
    {/* Crispy golden dosa cone */}
    <path
      d="M14 52 L60 30 C64 28 68 35 64 41 L28 60 C21 63 12 58 14 52 Z"
      fill="url(#dosaGrad)"
      stroke="#9E621C"
      strokeWidth="1.8"
    />
    {/* Crispy roast texture */}
    <path d="M26 50 L54 37" stroke="#A8691C" strokeWidth="1.5" strokeLinecap="round" opacity="0.5" />
    <path d="M32 54 L57 42" stroke="#A8691C" strokeWidth="1.4" strokeLinecap="round" opacity="0.4" />
    {/* Sambar bowl */}
    <circle cx="55" cy="56" r="8" fill="#D94E28" stroke="#8A2D14" strokeWidth="1.5" />
    <circle cx="55" cy="55" r="5" fill="#F07B32" />
    {/* Coconut chutney bowl */}
    <circle cx="38" cy="61" r="6.5" fill="#FFFBF5" stroke="#B8A99A" strokeWidth="1.5" />
    <circle cx="38" cy="60.5" r="2" fill="#1D7A4C" />
    <defs>
      <linearGradient id="dosaGrad" x1="15" y1="54" x2="64" y2="34" gradientUnits="userSpaceOnUse">
        <stop stopColor="#F4C16B" />
        <stop offset="1" stopColor="#D78A2D" />
      </linearGradient>
    </defs>
  </svg>
);

/**
 * Sizzling Paneer Tikka Skewer with bell peppers and herbs.
 */
export const PaneerTikkaArt: React.FC<{ size?: number }> = ({ size = 60 }) => (
  <svg width={size} height={size} viewBox="0 0 80 80" fill="none" aria-hidden="true">
    {/* Skewer */}
    <line x1="14" y1="64" x2="66" y2="16" stroke="#7A6A5E" strokeWidth="2.8" strokeLinecap="round" />
    {/* Grilled paneer cubes */}
    <rect x="22" y="42" width="15" height="15" rx="4" transform="rotate(-12 22 42)" fill="#E97D32" stroke="#9B3918" strokeWidth="1.8" />
    <rect x="37" y="29" width="15" height="15" rx="4" transform="rotate(-12 37 29)" fill="#F0943E" stroke="#9B3918" strokeWidth="1.8" />
    {/* Char marks */}
    <line x1="26" y1="47" x2="33" y2="45" stroke="#5A1E0C" strokeWidth="1.8" strokeLinecap="round" opacity="0.65" />
    <line x1="41" y1="34" x2="48" y2="32" stroke="#5A1E0C" strokeWidth="1.8" strokeLinecap="round" opacity="0.65" />
    {/* Bell pepper / onion rings */}
    <circle cx="37" cy="43" r="4.5" fill="#1D7A4C" />
    <circle cx="54" cy="27" r="4.5" fill="#C43B2B" />
    {/* Sizzle sparkles */}
    <circle cx="24" cy="28" r="2" fill="#E07A2F" className="sizzle-dot" />
    <circle cx="57" cy="45" r="2.2" fill="#D94E28" className="sizzle-dot sizzle-delay" />
  </svg>
);

/**
 * Warm Kulhad Masala Chai / Sweet Bowl.
 */
export const KulhadChaiArt: React.FC<{ size?: number }> = ({ size = 56 }) => (
  <svg width={size} height={size} viewBox="0 0 80 80" fill="none" aria-hidden="true">
    <path className="steam-wisp steam-1" d="M34 26 C31 20 37 16 34 10" stroke="#B86B11" strokeWidth="2.2" strokeLinecap="round" />
    <path className="steam-wisp steam-2" d="M46 25 C43 19 49 14 46 8" stroke="#D94E28" strokeWidth="2.2" strokeLinecap="round" />
    {/* Clay kulhad cup */}
    <path d="M24 34 L56 34 L50 66 C49.5 68.5 45 70 40 70 C35 70 30.5 68.5 30 66 Z" fill="#D27948" stroke="#8C421C" strokeWidth="2" />
    <ellipse cx="40" cy="34" rx="16" ry="5" fill="#F2D0A4" stroke="#8C421C" strokeWidth="1.8" />
    <ellipse cx="40" cy="34" rx="11.5" ry="3" fill="#B56E38" />
    <path d="M27 46 Q40 50 53 46" stroke="#8C421C" strokeWidth="1.4" opacity="0.5" />
  </svg>
);

/**
 * Signature animated Chef Cooking Scene (inspired by Wolt / Deliveroo kinetic kitchen art):
 * Live chef tossing a sizzling wok over dancing flames, flying spices/veggies in arcs,
 * bubbling side pot, and curling steam wisps — pure GPU-accelerated SVG + CSS motion.
 */
export const ChefCookingScene: React.FC<{ size?: number; compact?: boolean; className?: string }> = ({
  size = 180,
  compact = false,
  className = '',
}) => (
  <svg
    width={size}
    height={Math.round(size * 0.78)}
    viewBox="0 0 240 188"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`chef-scene-svg ${compact ? 'chef-compact' : ''} ${className}`}
    aria-hidden="true"
  >
    <defs>
      <radialGradient id="hearthGlowGrad" cx="50%" cy="60%" r="50%">
        <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.45" />
        <stop offset="55%" stopColor="#7C3AED" stopOpacity="0.18" />
        <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="chefApronGrad" x1="72" y1="90" x2="132" y2="150" gradientUnits="userSpaceOnUse">
        <stop stopColor="#7C3AED" />
        <stop offset="1" stopColor="#059669" />
      </linearGradient>
      <linearGradient id="wokGrad" x1="126" y1="108" x2="206" y2="146" gradientUnits="userSpaceOnUse">
        <stop stopColor="#3B2F4A" />
        <stop offset="1" stopColor="#18122B" />
      </linearGradient>
    </defs>

    {/* Warm pulsing kitchen hearth halo */}
    <ellipse cx="145" cy="116" rx="88" ry="62" fill="url(#hearthGlowGrad)" className="chef-hearth-glow" />

    {/* Kitchen counter / stove top */}
    <rect x="20" y="156" width="204" height="12" rx="6" fill="#2E1065" fillOpacity="0.82" />
    <rect x="132" y="150" width="76" height="7" rx="3.5" fill="#4C1D95" />

    {/* Bubbling side spice pot (left) */}
    <g className="side-pot-group">
      <path className="steam-wisp steam-2" d="M48 112 C44 102 52 95 48 86" stroke="#A7F3D0" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M30 124 H68 L64 152 C63 155 58 156 49 156 C40 156 35 155 34 152 Z" fill="#059669" stroke="#064E3B" strokeWidth="2" />
      <rect x="26" y="120" width="46" height="6" rx="3" fill="#10B981" stroke="#064E3B" strokeWidth="1.8" />
      <circle cx="44" cy="116" r="2.6" fill="#6EE7B7" className="toss-item toss-1" />
      <circle cx="54" cy="115" r="2.1" fill="#FDE68A" className="toss-item toss-3" />
    </g>

    {/* Animated Chef Character */}
    <g className="chef-body-group">
      {/* Torso & coat */}
      <path
        d="M72 156 V106 C72 92 84 84 100 84 C116 84 128 92 128 106 V156 Z"
        fill="#FFFFFF"
        stroke="#2E1065"
        strokeWidth="2.2"
      />
      {/* Purple-emerald chef apron */}
      <path
        d="M84 106 H116 L120 156 H80 Z"
        fill="url(#chefApronGrad)"
      />
      {/* Neckerchief */}
      <path d="M88 86 L100 97 L112 86 Z" fill="#10B981" />

      {/* Bobbing Head & Toque Hat */}
      <g className="chef-head-group">
        {/* Neck & Face */}
        <circle cx="100" cy="67" r="18" fill="#F2B88A" stroke="#2E1065" strokeWidth="2" />
        {/* Happy focused eyes & smile */}
        <circle cx="95" cy="65" r="2" fill="#18122B" />
        <circle cx="107" cy="65" r="2" fill="#18122B" />
        <path d="M96 73 Q102 78 108 73" stroke="#18122B" strokeWidth="2" strokeLinecap="round" fill="none" />
        {/* Warm cheeks */}
        <circle cx="90" cy="70" r="2.8" fill="#F472B6" opacity="0.35" />
        <circle cx="112" cy="70" r="2.8" fill="#F472B6" opacity="0.35" />
        {/* Iconic tall white Chef Toque Hat */}
        <path
          d="M82 52 C74 44 79 30 90 31 C93 21 108 21 111 31 C122 30 127 44 118 52 Z"
          fill="#FFFFFF"
          stroke="#2E1065"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <rect x="82" y="48" width="36" height="8" rx="3" fill="#EDE9FE" stroke="#2E1065" strokeWidth="2" />
      </g>

      {/* Animated stirring/tossing arm + wok */}
      <g className="chef-arm-wok-group">
        {/* Chef forearm gripping handle */}
        <path d="M118 108 C126 116 132 120 140 120" stroke="#FFFFFF" strokeWidth="10" strokeLinecap="round" />
        <path d="M118 108 C126 116 132 120 140 120" stroke="#2E1065" strokeWidth="2" strokeLinecap="round" />
        <circle cx="141" cy="120" r="5.5" fill="#F2B88A" stroke="#2E1065" strokeWidth="1.8" />

        {/* Wok handle */}
        <line x1="136" y1="120" x2="152" y2="122" stroke="#18122B" strokeWidth="5" strokeLinecap="round" />

        {/* Sizzling Wok / Kadhai */}
        <path
          d="M145 118 C147 139 160 146 177 146 C194 146 207 139 209 118 Z"
          fill="url(#wokGrad)"
          stroke="#0F172A"
          strokeWidth="2.2"
        />
        <path d="M144 118 H210" stroke="#A78BFA" strokeWidth="2.4" strokeLinecap="round" />
        {/* Golden curry/rice glow inside wok */}
        <ellipse cx="177" cy="118" rx="28" ry="5" fill="#F59E0B" />
      </g>
    </g>

    {/* Flying Tossed Ingredients in Parabolic Arcs */}
    <g className="chef-tossed-ingredients">
      {/* Paneer cube */}
      <rect x="160" y="96" width="9" height="9" rx="2.5" fill="#FBBF24" stroke="#92400E" strokeWidth="1.4" className="wok-fly fly-1" />
      {/* Fresh green herb / bell pepper */}
      <circle cx="177" cy="90" r="5" fill="#10B981" stroke="#065F46" strokeWidth="1.4" className="wok-fly fly-2" />
      {/* Red chili / tomato */}
      <circle cx="192" cy="96" r="4.5" fill="#EF4444" stroke="#991B1B" strokeWidth="1.4" className="wok-fly fly-3" />
      {/* Saffron / masala spark */}
      <path d="M170 76 L172 80 L176 82 L172 84 L170 88 L168 84 L164 82 L168 80 Z" fill="#FDE68A" className="wok-fly fly-4" />
      <circle cx="185" cy="80" r="2.6" fill="#C4B5FD" className="wok-fly fly-2" />
    </g>

    {/* Rising Aromatic Steam Plumes */}
    <g>
      <path className="steam-wisp steam-1" d="M161 98 C155 82 167 70 161 52" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" />
      <path className="steam-wisp steam-2" d="M177 94 C171 76 184 64 177 44" stroke="#6EE7B7" strokeWidth="3" strokeLinecap="round" />
      <path className="steam-wisp steam-3" d="M193 98 C187 82 199 70 193 54" stroke="#DDD6FE" strokeWidth="2.6" strokeLinecap="round" />
    </g>

    {/* Dancing Gas Stove Flames Under Wok */}
    <g className="stove-flames">
      <path
        className="flame-lick flame-1"
        d="M158 150 C155 143 160 138 162 135 C165 139 167 144 164 150 Z"
        fill="#F97316"
      />
      <path
        className="flame-lick flame-2"
        d="M172 150 C168 140 175 132 177 128 C181 133 184 141 180 150 Z"
        fill="#FBBF24"
      />
      <path
        className="flame-lick flame-3"
        d="M188 150 C186 143 190 138 192 135 C195 139 197 144 194 150 Z"
        fill="#F97316"
      />
      {/* Blue/emerald hot gas burner core */}
      <ellipse cx="177" cy="149" rx="18" ry="2.5" fill="#34D399" opacity="0.85" />
    </g>
  </svg>
);

/**
 * Animated Chef Cooking Loader shown while Genie searches kitchens and prepares orders.
 */
export const CookingLoader: React.FC<{ label?: string }> = ({
  label = 'Chef Genie is cooking up safe picks from live kitchens…',
}) => (
  <div className="cooking-loader" role="status" aria-live="polite">
    <ChefCookingScene size={66} compact />
    <span className="cooking-loader-text">{label}</span>
  </div>
);

/**
 * Live Delivery Scooter / Kitchen Prep animation for OrderTracker stages.
 */
export const OrderStageMotion: React.FC<{
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
}> = ({ status }) => {
  if (status === 'CANCELLED') return null;

  if (status === 'OUT_FOR_DELIVERY') {
    return (
      <div className="tracker-motion-strip" aria-hidden="true">
        <div className="scooter-track">
          <div className="scooter-road" />
          <svg width="46" height="30" viewBox="0 0 60 38" fill="none" className="scooter-svg">
            {/* Speed lines */}
            <line x1="2" y1="15" x2="10" y2="15" stroke="#D94E28" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
            <line x1="4" y1="21" x2="11" y2="21" stroke="#E07A2F" strokeWidth="1.8" strokeLinecap="round" opacity="0.5" />
            {/* Delivery box */}
            <rect x="13" y="9" width="14" height="12" rx="3" fill="#D94E28" stroke="#8A2D14" strokeWidth="1.6" />
            <text x="17.5" y="18" fill="#FFF" fontSize="8" fontWeight="700">T</text>
            {/* Scooter body */}
            <path d="M16 25 H39 L44 13 H49" stroke="#1F1915" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M27 25 L35 16 H43 L46 25 Z" fill="#F4BA4E" stroke="#8A2D14" strokeWidth="1.5" />
            {/* Wheels */}
            <circle cx="20" cy="29" r="5" fill="#1F1915" />
            <circle cx="20" cy="29" r="2" fill="#FAF6F0" />
            <circle cx="46" cy="29" r="5" fill="#1F1915" />
            <circle cx="46" cy="29" r="2" fill="#FAF6F0" />
          </svg>
        </div>
        <span className="tracker-motion-caption">Hot meal on the way to your doorstep</span>
      </div>
    );
  }

  if (status === 'PREPARING') {
    return (
      <div className="tracker-motion-strip" aria-hidden="true">
        <CookingLoader label="Chef is preparing your order fresh…" />
      </div>
    );
  }

  if (status === 'DELIVERED') {
    return (
      <div className="tracker-motion-strip tracker-delivered-strip" aria-hidden="true">
        <SteamingHandi size={32} />
        <span className="tracker-motion-caption">Delivered hot — enjoy your meal!</span>
      </div>
    );
  }

  return (
    <div className="tracker-motion-strip" aria-hidden="true">
      <span className="kitchen-ping" />
      <span className="tracker-motion-caption">
        {status === 'PLACED' ? 'Sending order to the kitchen…' : 'Kitchen accepted — firing up the stove!'}
      </span>
    </div>
  );
};

/**
 * Maps a cuisine or dish name to one of our curated editorial Indian food photographs.
 */
export function getCuisineImage(label?: string | null): string {
  const s = (label ?? '').toLowerCase();
  if (/biryani|pulao|rice|hyderabadi|mutton|chicken/.test(s)) return '/images/dish-biryani.jpg';
  if (/south|dosa|idli|vada|uttapam|sambar|appam|kerala|chettinad/.test(s)) return '/images/dish-dosa.jpg';
  if (/dessert|sweet|gulab|jamun|kheer|halwa|rasmalai|ice|cake|chai|tea|coffee|lassi|kulfi/.test(s)) {
    return '/images/dish-dessert.jpg';
  }
  return '/images/dish-paneer.jpg';
}

/**
 * Interactive Cuisine Photo Cards with real editorial photography.
 */
export const CUISINE_CARDS: Array<{
  name: string;
  tagline: string;
  eta: string;
  prompt: string;
  image: string;
}> = [
  {
    name: 'Biryani',
    tagline: 'Fragrant dum pots',
    eta: '22 min',
    prompt: 'Show me the best biryani in my city under 350 and preview one',
    image: '/images/dish-biryani.jpg',
  },
  {
    name: 'South Indian',
    tagline: 'Crisp dosas & sambar',
    eta: '18 min',
    prompt: 'Order a crisp South Indian meal under 300 that arrives fast',
    image: '/images/dish-dosa.jpg',
  },
  {
    name: 'North Indian',
    tagline: 'Tandoor & curries',
    eta: '25 min',
    prompt: 'Get me a popular North Indian main course safe for my profile',
    image: '/images/dish-paneer.jpg',
  },
  {
    name: 'Desserts & Chai',
    tagline: 'Warm sweets & kulhad',
    eta: '16 min',
    prompt: 'Find me a safe dessert under 200 and preview the order',
    image: '/images/dish-dessert.jpg',
  },
];

const MARQUEE_DISHES = [
  { title: 'Hyderabadi Dum Biryani', meta: '24 min · Allergen Checked', img: '/images/dish-biryani.jpg' },
  { title: 'Ghee Roast Masala Dosa', meta: '19 min · Crisp & Veg', img: '/images/dish-dosa.jpg' },
  { title: 'Smoky Tandoori Paneer', meta: '26 min · Jain Options', img: '/images/dish-paneer.jpg' },
  { title: 'Gulab Jamun & Kulhad Chai', meta: '15 min · Warm Sweet', img: '/images/dish-dessert.jpg' },
];

/**
 * Editorial Culinary Showcase panel for the Sign-In / Onboarding screen
 * with Ken Burns feast banner, rising steam overlay, and infinite dish photo marquee.
 */
export const AuthCulinaryShowcase: React.FC = () => (
  <div className="auth-showcase" aria-hidden="true">
    <div className="auth-showcase-inner">
      <div className="auth-kicker">6 INDIAN CITIES · 120 KITCHENS · 3,000 DISHES</div>
      <h1 className="auth-hero-title">
        Cravings handled safely, from handi to doorstep.
      </h1>
      <p className="auth-hero-copy">
        Speak or type in English or Hinglish. Twiggy Genie remembers your diet, allergens, budget, and
        always previews your full bill before placing an order.
      </p>

      {/* Animated Widescreen Indian Feast Hero Frame */}
      <div className="feast-hero-frame">
        <img
          src="/images/hero-feast.jpg"
          alt="Indian culinary spread with steaming biryani, masala dosa, paneer tikka, and kulhad chai"
          className="feast-hero-img"
        />
        <div className="feast-hero-scrim" />
        {/* Delicate rising steam wisps floating above the warm feast */}
        <svg className="feast-steam-overlay" viewBox="0 0 220 90" fill="none">
          <path className="steam-wisp steam-1" d="M78 72 C72 52, 86 38, 78 16" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" opacity="0.65" />
          <path className="steam-wisp steam-2" d="M104 76 C97 54, 112 36, 104 12" stroke="#FFF6E8" strokeWidth="3.2" strokeLinecap="round" opacity="0.72" />
          <path className="steam-wisp steam-3" d="M130 70 C124 52, 138 38, 130 18" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" opacity="0.58" />
        </svg>
        <div className="feast-floating-pill feast-chef-pill">
          <ChefCookingScene size={82} compact />
          <div>
            <strong>Chefs Cooking Live Now</strong>
            <span>Avg ETA 22 min · Diet &amp; Allergen Protected</span>
          </div>
        </div>
      </div>

      {/* Continuous Smooth Food Photography Marquee */}
      <div className="dish-marquee-viewport">
        <div className="dish-marquee-track">
          {[...MARQUEE_DISHES, ...MARQUEE_DISHES].map((item, idx) => (
            <div key={`${item.title}-${idx}`} className="dish-marquee-card">
              <img src={item.img} alt={item.title} className="dish-marquee-thumb" />
              <div className="dish-marquee-info">
                <strong>{item.title}</strong>
                <span>{item.meta}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="auth-trust-row">
        <span>120 Curated Kitchens</span>
        <span>Allergy &amp; Diet Protected</span>
        <span>Live Kitchen-to-Door Tracking</span>
      </div>
    </div>
  </div>
);

/**
 * Interactive gliding Dish Photo Marquee usable inside the Welcome screen.
 */
export const DishMarqueeStrip: React.FC<{ onPick?: (prompt: string) => void }> = ({ onPick }) => {
  const items = [
    {
      title: 'Hyderabadi Dum Biryani',
      meta: '22 min · Fragrant & Spicy',
      img: '/images/dish-biryani.jpg',
      prompt: 'Find me a spicy biryani under 350 and preview the order',
    },
    {
      title: 'Ghee Roast Masala Dosa',
      meta: '18 min · Crisp South Indian',
      img: '/images/dish-dosa.jpg',
      prompt: 'Order a crisp masala dosa under 250 and preview it',
    },
    {
      title: 'Smoky Tandoori Paneer',
      meta: '25 min · North Indian',
      img: '/images/dish-paneer.jpg',
      prompt: 'Get me smoky paneer tikka safe for my profile and preview it',
    },
    {
      title: 'Gulab Jamun & Kulhad Chai',
      meta: '15 min · Warm Sweet',
      img: '/images/dish-dessert.jpg',
      prompt: 'Find me a safe dessert under 200 and preview the order',
    },
  ];

  return (
    <div className="dish-marquee-viewport">
      <div className="dish-marquee-track">
        {[...items, ...items].map((item, idx) => (
          <button
            key={`${item.title}-${idx}`}
            type="button"
            className="dish-marquee-card dish-marquee-btn"
            onClick={() => onPick?.(item.prompt)}
          >
            <img src={item.img} alt={item.title} className="dish-marquee-thumb" />
            <div className="dish-marquee-info">
              <strong>{item.title}</strong>
              <span>{item.meta}</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};

/**
 * Full-viewport animated culinary background (Wolt/Deliveroo-inspired kinetic kitchen):
 * Flowing Emerald Green & Royal Purple waves + floating food photo medallions
 * + live animated Chef tossing a wok over dancing flames!
 */
export const CulinaryAmbientBackdrop: React.FC = () => (
  <div className="ambient-culinary-bg" aria-hidden="true">
    <div className="ambient-wave-bg" />
    <div className="ambient-orb ambient-orb-1" />
    <div className="ambient-orb ambient-orb-2" />
    <div className="ambient-orb ambient-orb-3" />

    <div className="ambient-drift-layer">
      {/* Live animated Chef cooking in the background canvas */}
      <div className="bg-live-chef bg-chef-left">
        <ChefCookingScene size={196} />
      </div>
      <div className="bg-live-chef bg-chef-right">
        <ChefCookingScene size={168} />
      </div>

      {/* Real circular floating food photo medallions — clearly visible in motion at t=0 */}
      <div className="bg-food-medallion med-1">
        <img src="/images/dish-biryani.jpg" alt="" />
      </div>
      <div className="bg-food-medallion med-2">
        <img src="/images/dish-dosa.jpg" alt="" />
      </div>
      <div className="bg-food-medallion med-3">
        <img src="/images/dish-paneer.jpg" alt="" />
      </div>
      <div className="bg-food-medallion med-4">
        <img src="/images/dish-dessert.jpg" alt="" />
      </div>
      <div className="bg-food-medallion med-5">
        <img src="/images/dish-biryani.jpg" alt="" />
      </div>
      <div className="bg-food-medallion med-6">
        <img src="/images/dish-dosa.jpg" alt="" />
      </div>

      {/* Floating warm culinary illustrations */}
      <div className="ambient-motif motif-1">
        <SteamingHandi size={74} />
      </div>
      <div className="ambient-motif motif-2">
        <MasalaDosaArt size={68} />
      </div>
      <div className="ambient-motif motif-3">
        <PaneerTikkaArt size={64} />
      </div>
      <div className="ambient-motif motif-4">
        <KulhadChaiArt size={60} />
      </div>
    </div>
  </div>
);




