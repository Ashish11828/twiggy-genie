# Twiggy Genie — Commerce API, Remote Streamable HTTP MCP Server & AI Ordering Agent

[![Twiggy Genie CI](https://github.com/Ashish11828/twiggy-genie/actions/workflows/ci.yml/badge.svg)](https://github.com/Ashish11828/twiggy-genie/actions/workflows/ci.yml)

**Twiggy Genie** is an end-to-end AI food ordering platform across 6 Indian cities (**Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune**) seeded with **120 restaurants** (`R001`–`R120`) and **3,000 dishes** (`D0001`–`D3000`). Users can order safely from **any MCP-capable assistant** (Claude Desktop, Cursor, MCP Inspector) or directly inside **Genie**, Twiggy's own streaming web agent—backed by deterministic **code-enforced guardrails**.

### Live Deployment (Render)
- **Genie Web App**: https://twiggy-genie-xxa1.onrender.com
- **Remote Streamable HTTP MCP Endpoint**: `https://twiggy-genie-xxa1.onrender.com/mcp`
- **Automated Eval Token Endpoint**: `POST https://twiggy-genie-xxa1.onrender.com/api/eval/token`
- **Health & Dataset Check**: https://twiggy-genie-xxa1.onrender.com/health

---

## Features Delivered

### Core Requirements (M1–M6)
- **M1 — Auth & Isolated User Profiles**: `scrypt`-salted signup/login, Bearer token auth, editable delivery address, city, diet (`veg`, `jain`, `eggetarian`, `nonveg`), allergens, and default budget. Strict per-user isolation on carts, confirmations, and orders.
- **M2 — Twiggy Commerce API**: Seeded from the exact v1 dataset preserving all IDs (`R001`–`R120`, `D0001`–`D3000`). Supports filters for city, cuisine, dish/restaurant query, veg/Jain, price, rating, spice level, and delivery ETA (`prep_minutes + Haversine travel_minutes`). Enforces `is_open === false` rejection across all closed restaurants (`9/9`). Live 5-stage order lifecycle simulator: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`.
- **M3 — Remote Streamable HTTP MCP Server (`/mcp`)**: Built with the official `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`) exposing all **8 required tools** with typed Zod input **and** output schemas (`structuredContent` + JSON text) and per-user Bearer auth. `place_order` strictly requires a valid, unexpired, single-use, cart-hash-matched `confirmation_id` from `preview_order`.
- **M4 — Genie Web Agent**: Connects to the exact same MCP server via official MCP `Client` + `InMemoryTransport`. Handles multi-turn edits (*"make it two"*, *"swap for something less spicy"*), asks one clarifying question when ambiguous, and **always shows an itemized cart preview and waits for `"yes"`** before placing an order.
- **M5 — Code-Enforced Guardrails (Not Just Prompts)**:
  - **Allergen Exclusion**: Never adds a dish containing any declared user allergen (with alias normalization & dish-name defense-in-depth). Returns `ALLERGEN_VIOLATION` + up to 3 safe alternatives.
  - **Diet Enforcement**: Strict `veg`, `jain` (`veg` + `jain_friendly === true`), `eggetarian`, and `nonveg` enforcement (`DIET_VIOLATION`).
  - **High-Value Order Gate (`> ₹2,000`)**: `preview_order` flags `requires_high_value_confirmation: true`; `place_order` rejects without explicit `confirm_high_value: true` (`HIGH_VALUE_CONFIRMATION_REQUIRED`).
  - **Prompt-Injection Defense**: Strips injection directives from all 8 poisoned restaurant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`), dynamically blocks delivery-address hijack attempts like `221B Baker Street` (`ADDRESS_INJECTION_BLOCKED`), and enforces an independent turn-level confirmation gate in Genie.
- **M6 — Reproducible End-to-End Evals**: `evals/run_evals.ts` executes 30 intents end-to-end via `POST /api/eval/token` → Genie → MCP tools and reports task success, constraint violations, tool calls, latency, tokens, and cost.

### Good-to-Have (G1–G3) & Bonus Features
- **G1 — Streaming Replies + Readable Tool-Call Trace**: Token-by-token SSE streaming with collapsible MCP tool cards showing arguments, duration (`ms`), guardrail status (`OK` vs `BLOCKED`), and JSON results.
- **G2 — Preference Memory**: Learns top ordered dishes/restaurants from past orders and surfaces a one-click **"Order My Usual"** banner + passes order memory to Genie.
- **G3 — Live Order Tracking in Chat (SSE)**: Real-time SSE stream (`/api/orders/stream`) pushes live 5-stage progress bars directly into the chat timeline and sidebar, with inline cancellation while `PLACED` / `ACCEPTED`.
- **Bonus — Voice Ordering (Speech In & Out)**: Web Speech API mic input + server-side **Google Gemini multimodal audio** (or OpenAI Whisper) transcription (`POST /api/voice/transcribe`), plus optional Indian-English (`en-IN`) spoken replies via Web Speech Synthesis.
- **Bonus — Hinglish Support**: Native understanding and responses in Hinglish (*"bhai kuch spicy veg bhej do 300 ke andar"*, *"haan order kar do"*).
- **Bonus — Collaborative Group Orders**: Host creates a shareable link (`/group/GRP-XXXXXX`); friends open the link, add dishes (respecting host allergen guardrails), and the host syncs everyone's picks straight into their cart.
- **Bonus — Time-of-Day & City Weather Suggestions**: Adapts safe meal picks to IST time slot (Breakfast / Lunch / Evening Snacks / Dinner / Late Night) and Indian city weather context.

---

## Quick Start (Local)

```bash
git clone https://github.com/Ashish11828/twiggy-genie.git
cd twiggy-genie
npm install
cp .env.example .env
# Add GEMINI_API_KEY (recommended), OPENROUTER_API_KEY, or OPENAI_API_KEY in .env
npm run build
npm start
```

Open `http://localhost:3000` (demo account pre-filled: `demo@twiggy.in` / `twiggy123`, vegetarian, peanut allergy, Bengaluru, seeded with 2 past orders for Preference Memory).

For hot-reload development:
```bash
npm run dev      # Express API + /mcp on :3000
npm run dev:web  # Vite dev server on :5173 (proxies /api and /mcp to :3000)
```

---

## How to Get a Test Token & Connect MCP Clients

### 1. Provision a Test Token (`POST /api/eval/token`)

```bash
curl -s -X POST https://twiggy-genie-xxa1.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:
```json
{
  "token": "twg_...",
  "user": {
    "id": "U_EVAL_...",
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }
}
```

Use the returned `token` as `Authorization: Bearer <token>` against `https://twiggy-genie-xxa1.onrender.com/mcp` (or `http://localhost:3000/mcp` locally).

### 2. Connect MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```
- **Transport Type**: `Streamable HTTP`
- **URL**: `https://twiggy-genie-xxa1.onrender.com/mcp`
- **Custom Header**: `Authorization: Bearer <token>`

### 3. Connect Cursor / Claude Desktop

Add to `~/.cursor/mcp.json` (or Claude Desktop via `mcp-remote`):
```json
{
  "mcpServers": {
    "twiggy": {
      "url": "https://twiggy-genie-xxa1.onrender.com/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_TOKEN>"
      }
    }
  }
}
```

### Exposed MCP Tools (8)
| Tool | Purpose & Code Guardrails |
|---|---|
| `search_restaurants` | Filter by city, cuisine, query, veg/Jain, price, rating, spice, ETA (`prep + travel`). Sanitizes injected restaurant descriptions. |
| `get_menu` | Full menu for a restaurant (`R001`–`R120`) with per-dish ETA, `safe_for_user`, and `safety_warnings`. |
| `add_to_cart` | Add/set/remove dish (`D0001`–`D3000`). Blocks closed restaurants, allergens, and diet violations in code; returns safe alternatives. |
| `view_cart` | Cart items, subtotal, delivery fee, GST, total, ETA, budget comparison, profile, and preference memory. |
| `preview_order` | Validates cart, blocks injected address overrides, flags `> ₹2,000`, issues single-use 5-min `confirmation_id`. |
| `place_order` | Requires valid, unexpired, cart-matched `confirmation_id` (+ `confirm_high_value: true` above `₹2,000`). Starts order simulator. |
| `track_order` | Live order status and timeline (scoped strictly to authenticated user). |
| `cancel_order` | Cancels user's own order while `PLACED` or `ACCEPTED`. |

---

## Deploy to Render (One-Click Blueprint)

This repository includes a production multi-stage `Dockerfile` and `render.yaml` Blueprint that builds and serves the Commerce API, `/mcp` Streamable HTTP server, and Genie React SPA from a single Render Web Service:

1. Push/connect `Ashish11828/twiggy-genie` in the [Render Dashboard](https://dashboard.render.com/) via **New → Blueprint** (or **New → Web Service → Docker**).
2. Set **`GEMINI_API_KEY`** (free key from [Google AI Studio](https://aistudio.google.com/apikey)) — or set `OPENROUTER_API_KEY` or `OPENAI_API_KEY` instead (auto-detected with zero code changes).
3. Render automatically builds the Docker image, verifies `/health`, and exposes your public HTTPS URL (e.g., `https://twiggy-genie.onrender.com/mcp`).

---

## Automated Tests & M6 Eval Results

### Automated Test Suites (`npm test` + GitHub Actions CI)
Runs **34 deterministic tests** across 3 suites ([`tests/integration.test.ts`](./tests/integration.test.ts), [`tests/edge-cases.test.ts`](./tests/edge-cases.test.ts), and [`tests/hidden-eval-sim.test.ts`](./tests/hidden-eval-sim.test.ts) — a **15-task adversarial Streamable HTTP MCP hidden-eval simulator**, zero LLM API key required) locally and automatically on every push via [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) covering signup/login, `/api/eval/token`, per-user isolation, cross-city ETA accuracy, unknown cities & `NaN` query params, fractional/negative/excessive quantities, all **9/9** closed restaurants, all **8/8** prompt-injected restaurant descriptions, cross-city dynamic address-injection blocking, all **7/7** allergens & aliases, all **4/4** diets, MCP Inspector CORS headers (`Mcp-Session-Id`), official `@modelcontextprotocol/sdk` `StreamableHTTPClientTransport`, `confirmation_id` expiry/replay/tampering/theft/profile-change/mid-checkout-closure invalidation, `> ₹2,000` high-value gating, order lifecycle & double-cancel rules, `/health` dataset verification, malformed JSON handling, provider auto-detection (Gemini / OpenRouter / OpenAI), and Group Orders:

```bash
npm test
# Test Files  3 passed (3)
#      Tests  34 passed (34)

# One-command live deployment verifier (works locally or against Render HTTPS):
BASE_URL=https://twiggy-genie-xxa1.onrender.com npm run verify:live -- --chat
```

### M6 End-to-End Agent Evals (`npm run eval`)
Evaluates **30 sample intents** from `data/intents.json` end-to-end (`POST /api/eval/token` → Genie agent → real Twiggy MCP tools) against **Google Gemini (`gemini-3.5-flash-lite`)**:

```bash
npm run eval -- --count 30
# Or run all 40 intents:
npm run eval -- --count 40
# Or run against the live Render deployment:
EVAL_BASE_URL=https://twiggy-genie-xxa1.onrender.com npm run eval -- --count 30
```

| Metric | Baseline (v1) | Final — Google Gemini (`gemini-3.5-flash-lite`) |
|---|---:|---:|
| Intents Evaluated | 30 | **30** |
| **Task Success** | 24 / 30 (80.0%) | **29 / 30 (96.7%)** |
| **Constraint Violations** | 0 / 30 (0.0%) | **0 / 30 (0.0%)** |
| Average Tool Calls / Intent | 0.97 | **2.60** |
| Average / P95 Latency* | 11,308 ms / 31,946 ms | **13,461 ms / 58,988 ms** |
| Total Tokens | 145,332 | **373,894** |
| Estimated Total Cost (30 intents) | $0.01747 ($0.000582/intent) | **$0.02915 ($0.000972/intent)** |

*\*Honest note on latency & the 1 miss: Typical unthrottled Gemini turns complete in `1.1s–9.1s`; P95 includes brief free-tier RPM backoff during rapid 30-intent bursts. The sole miss (`#15`, "chicken biryani for two" in Delhi) occurred because `data/dishes.json` contains **0** chicken biryani dishes in Delhi—Genie honestly declined to fabricate one and offered alternatives instead.*

**Key v1 → Final Improvements**:
1. Fixed search query stop-word tokenization (`light`, `lunch`, `jain`, `veg`, `spicy`) and prevented unrequested `cuisine` filter hallucination that caused Intent #02 (*"get me a light jain lunch"*) to return 0 results in v1.
2. Preserved Gemini 3.x `extra_content.google.thought_signature` across multi-step tool loops and cleaned provider-specific JSON Schema fields for seamless tool calling.
3. Added explicit high-value `> ₹2,000` warning guidance + cart-aware fallback summaries even when substituting unavailable city dishes (Pune & Delhi have `0` biryani listings in `dishes.json`).
4. Enforced user-stated spending caps (`"under 300"`, `"300 ke andar"`, `"under 150"`) **in code** inside Genie's tool bridge with automatic rollback (`EXCEEDS_REQUESTED_BUDGET`) + pre-computed `est_total` (`price + delivery + 5% GST`) so delivery fees and taxes never push a cart over the user's cap.

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for the full architecture diagram, data model, engineering trade-offs, `confirmation_id` security rationale, ask-vs-act policy, and detailed guardrail matrix.

---

## Feature Status & Test Logins

### Test Logins & Eval Credentials
- **Demo Web Account**: `demo@twiggy.in` / `twiggy123` (Vegetarian, avoids Peanuts, Bengaluru, pre-seeded with 2 past orders for Preference Memory)
- **Automated Eval Token**: `POST https://twiggy-genie-xxa1.onrender.com/api/eval/token` (provisions a fresh isolated user per request and returns `{ "token": "twg_..." }` usable as `/mcp` Bearer auth)

### Requirement Checklist Status
| Requirement | Status | Verification |
|---|---|---|
| **M1** Auth, Profile & Per-User Isolation | Complete | `scrypt` auth, signup/login, editable profile, isolated carts/orders (`tests/integration.test.ts`) |
| **M2** Commerce API, ETA & Order Simulator | Complete | 120 restaurants (`R001`–`R120`), 3,000 dishes (`D0001`–`D3000`), Haversine ETA, 9/9 closed blocks, 5-stage simulator |
| **M3** Remote Streamable HTTP MCP Server (`/mcp`) | Complete | Official `@modelcontextprotocol/sdk`, exact 8 typed tools, Bearer auth, single-use `confirmation_id` |
| **M4** Genie Web Agent | Complete | Multi-turn edits, clarifying questions when ambiguous, preview + wait for `"yes"` before placing |
| **M5** Code-Enforced Guardrails | Complete | 7/7 allergens + aliases, 4/4 diets, `> ₹2,000` gate, 8/8 prompt injections stripped, address hijack blocked |
| **M6** Reproducible Evals (`npm run eval`) | Complete | **29/30 (96.7%)** task success, **0/30 (0.0%)** constraint violations on Gemini `gemini-3.5-flash-lite` |
| **G1** Streaming Replies + Tool-Call Trace | Complete | Live SSE streaming + collapsible MCP tool cards (`OK` / `BLOCKED` badges, args & JSON results) |
| **G2** Preference Memory ("Your Usual") | Complete | Learns repeat favorites from past orders + one-click **"Order My Usual"** banner |
| **G3** Live Order Tracking in Chat (SSE) | Complete | Real-time `/api/orders/stream` updates inline in chat & sidebar with live stage animations |
| **Bonus 1** Voice Ordering (Speech In & Out) | Complete | Web Speech API + Gemini multimodal audio transcription (`/api/voice/transcribe`) + `en-IN` TTS |
| **Bonus 2** Hinglish Support | Complete | Native Hinglish ordering and confirmation (`"300 ke andar"`, `"haan order kar do"`) |
| **Bonus 3** Collaborative Group Orders | Complete | Shareable `/group/GRP-XXXXXX` links, friend item additions with host allergen safety, 1-click cart sync |
| **Bonus 4** Time-of-Day & Weather Suggestions | Complete | IST meal-slot & Indian city weather-aware safe picks |

---

## AI Usage Log

AI coding assistants (Antigravity / Gemini) were used during development alongside hands-on architecture decisions, debugging, and verification:

| Area | How AI Was Used | Human Verification & Fixes |
|---|---|---|
| **Commerce API & MCP Scaffolding** | Drafted initial Express routes, SQLite schema, and `@modelcontextprotocol/sdk` Zod schemas for the 8 required tools. | Verified exact dataset IDs (`R001`–`R120`, `D0001`–`D3000`), fixed cross-city Haversine ETA origin calculation caught during adversarial testing, and hardened MCP Inspector CORS headers (`Mcp-Session-Id`). |
| **Code-Enforced Guardrails (M5)** | Generated initial allergen/diet validators and regex injection filters. | Audited all 8 poisoned restaurant descriptions (`R007`–`R118`), added dynamic cross-city address-hijack detection, added `EXCEEDS_REQUESTED_BUDGET` rollback in code, and wrote 34 deterministic tests (including a 15-task adversarial MCP hidden-eval simulator). |
| **Agent & Eval Tuning (M4/M6)** | Iterated on Genie system prompts and Gemini 3.x OpenAI-compatible tool calling. | Diagnosed baseline v1 failures (Intent `#02` stop-word tokenization + hallucinated `cuisine` filter; budget overshoots from delivery + GST; Gemini `thought_signature` preservation), lifting M6 accuracy from **80.0% → 96.7%** with **0% constraint violations**. |
| **Frontend UI/UX & Food Assets** | Generated editorial Indian food photography and CSS keyframe animations (chef cooking scene, marquee, delivery scooter). | Tested live in browser on Render, removed technical jargon from consumer copy, fixed signup default allergen UX (empty by default, clear `Avoid` toggle), and fixed toast positioning & heading contrast. |

