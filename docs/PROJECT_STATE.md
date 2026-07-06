# Iron Protocol — Project State

> A living engineering snapshot: what exists, what is deliberately unfinished,
> and what has to be true before another tenant is onboarded.

---

## 1. What This Is

A **multi-tenant personal OS** — one Next.js codebase, one PostgreSQL database, one
deployment, serving structurally different products to different accounts through a
per-user module matrix.

- **Stack**: Next.js 16 (App Router), React 19, Tailwind v4, Prisma v7 + PostgreSQL, Recharts, Framer Motion
- **AI**: Anthropic Claude (agentic layers), Llama 3.3 70B + DeepSeek via Qubrid (conversational + precision), Deepgram Nova-3 (STT), ElevenLabs Flash v2.5 (TTS), TensorFlow.js speech-commands (wake word)
- **Auth**: JWT via `jose` + `bcryptjs`, stored in an `iron_auth` httpOnly cookie (30-day expiry)
- **Deploy**: Railway, auto-deploy from `main`, `prisma db push` on boot

---

## 2. Tenants

Two live templates, defined in `lib/templates.ts` and provisioned by
`provisionUserFromTemplate()`.

### `iron_protocol` — personal life OS (owner)
- **Profile**: Student / early-stage entrepreneur — habits, fitness, finance, ventures
- **Theme**: dark system default (`BackgroundVideo` + fog layers)
- **Assistant**: Anima — warm, personal, proactive
- **Accent**: `#C8A048`

### `shoks_capital` — advisory practice OS (client)
- **Profile**: Licensed financial advisor (CFP/RIA) in California running a personal finance advisory practice
- **Theme**: "Midnight Wealth" glassmorphism (`--sc-wallpaper` CSS var, four selectable theme packs)
- **Assistant**: Alfred — professional, concise, business-focused
- **Accent**: `#C9A84C`

Adding a third tenant is a template entry plus a module list — no forked code.

---

## 3. Module Registry

All modules live in `lib/user-modules.ts`. Each has a `moduleKey`, `href`, `icon`,
and `description`. A `UserModule { userId, moduleKey, enabled, sortOrder, config }`
row grants it. See `docs/FEATURE_GOVERNANCE.md` for the full assignment matrix.

### `IRON_PROTOCOL_MODULES`
| Key | Route | Description |
|-----|-------|-------------|
| `tasks` | `/tasks` | Tasks, tags, rollover, deep-work timer |
| `founder` | `/founder` | Venture workspace (CRM, BMC/VPC canvas, notepad, pitch practice) |
| `finance` | `/finance` | Personal financial tracking, statement import, savings goals |
| `coach` | `/coach` | AI coach chat |
| `fitness` | `/fitness` | Workout + body stat tracking |
| `nutrition` | `/nutrition` | Meals, macros, shopping list |
| `braindump` | `/braindump` | Free-form dumps with AI task/idea extraction |
| `dopamine` | `/dopamine` | Urge log, breathing exercise, recovery content |
| `class-notes` | `/class-notes` | Voice-transcribed lecture notes |
| `history` | `/history` | Day-by-day historical log |
| `anima-memory` | `/anima/memory` | Agentic memory files |
| `anima-tasks` | `/anima/tasks` | Autonomous background agent queue |
| `automations` | `/automations` | Custom voice routines (trigger phrase → action steps) |

### `SHOKS_CAPITAL_MODULES`
| Key | Route | Description |
|-----|-------|-------------|
| `sc-today` | `/sc/today` | Daily ops snapshot, rearrangeable sections |
| `sc-clients` | `/sc/clients` | Client CRM with 4-stage pipeline |
| `sc-followups` | `/sc/followups` | Follow-up queue with AI draft outreach |
| `sc-broadcast` | `/sc/broadcast` | Broadcast planner + send-to-clients |
| `sc-content` | `/sc/content` | Content calendar + AI script generation |
| `sc-intake` | `/sc/intake` | 16-step client intake wizard + strategy overview |
| `sc-market` | `/sc/market` | Live US market data, charts, watchlist |
| `sc-news` | `/sc/news` | Market headlines + AI practice analysis |
| `sc-analytics` | `/sc/analytics` | Business health metrics |
| `sc-advisor` | `/sc/advisor` | AI business advisor chat with tool use |
| `sc-finance` | `/sc/finance` | Business P&L, ledger, trends |
| `sc-tools` | `/sc/tools` | Financial calculators (US / UK / Canada editions) |
| `sc-meetings` | `/sc/meetings` | Upcoming meetings + logged meeting history |
| `tasks` | `/tasks` | Shared task management |
| `automations` | `/automations` | Shared voice routines |

---

## 4. Known Issues & Accepted Limitations

The discipline here is that nothing is quietly "fine". Every gap is either fixed
with the fix documented, or written down with the reason it is acceptable today
and the condition that makes it unacceptable tomorrow.

### RESOLVED — Route authorization (2026-06-10)
**Problem**: Module assignment only controlled the nav sidebar. Any logged-in user
could open any page by typing the URL — a client could reach the owner's venture
workspace and vice versa.

**Fix shipped**: `lib/module-guard.ts` exports `requireModule(key)` (exact match) and
`requireModulePrefix(prefix)` (≥1 enabled module with that prefix), backed by
`getEnabledModuleKeys()` — a `React.cache()`-wrapped query so module keys are fetched
once per request. Server `layout.tsx` files guard every protected route group:

- Exact key: `tasks, founder, finance, coach, fitness, nutrition, braindump, dopamine, wellness, journal, class-notes, history`
- Prefix `anima-`: `app/anima/layout.tsx`
- Prefix `sc-`: `app/sc/layout.tsx` (covers every `/sc/*` subroute)

Unauthorized → `/unauthorized`; unauthenticated → `/login`.
**Intentionally unguarded**: `/` (home), `/settings`, `/login`, `/assistant`.

**Accepted limitations:**
1. Guards protect **pages**. `/api/*` routes are auth-gated (`proxy.ts`) and userId-scoped, but not module-gated. Reuse `getEnabledModuleKeys()` in API handlers before onboarding an external client.
2. A module disabled mid-session ejects the user on the next navigation *into* that segment, not instantly.

### RESOLVED — Cross-tenant leakage in proactive events (2026-06-12)
**Problem**: The SSE registry (`lib/alfred/sse-registry.ts`) registered connections
with no user identity, and `broadcastEvent()` pushed every proactive event to all
connected browsers — so an owner-only nudge could be spoken by a client's assistant.

**Fix shipped**: every SSE connection registers under its authenticated `userId`;
broadcast-to-all was **removed from the registry entirely** so no future caller can
reintroduce the bug. `sendEventToUser` / `hasClientsFor` are the only delivery
primitives.

### RESOLVED — Voice tool scoping (2026-06-12)
`TOOL_MODULE_REQUIREMENTS` in `lib/alfred-tools.ts` maps every voice tool to
`'always' | 'owner' | moduleKey`. `filterToolsForUser()` scopes the toolset per
request. Unmapped future tools default to **owner-only**, so nothing leaks by
omission, and the execution loop rejects any tool call outside the granted set.

### OPEN (medium) — API-level module enforcement
API routes are userId-scoped but not module-gated. Required before a third paying
tenant. Effort: medium — reuse `getEnabledModuleKeys()` in the handlers.

### OPEN (low) — Secrets passed as query params
Seed and cron endpoints accept their secret via `?secret=`, which a platform log
could capture. Migrate to an `Authorization: Bearer` header across all of them
together.

---

## 5. Architecture Notes

### Authentication flow
```
User → POST /api/auth/login (email + password)
     → bcrypt.compare()
     → signAuthToken(userId) via jose (HS256, 30d)
     → Set-Cookie: iron_auth (httpOnly, secure, sameSite=strict)
     → subsequent requests read iron_auth → verifyAuthToken → userId
```
Auth fails closed: with no strong `AUTH_SECRET`/`SITE_PASSWORD` in production the
app refuses to sign tokens rather than falling back to a guessable secret. Login is
IP rate-limited (10 attempts / 10 min).

### Multi-tenant data isolation
- Every data route calls `getCurrentUserId()`; writes addressed by id are ownership-verified before mutating.
- No request-path code uses the owner's fixed id — only the documented Alexa webhook fallback and owner-scoped cron jobs.
- Google OAuth is **per-user** (`GoogleToken.userId`); each account connects its own Calendar/Gmail. Miro is owner-only.
- Day boundaries and proactive-nag hours use `todayInTZ`/`hourInTZ` against the tenant's timezone, not the server's UTC clock.

### Module system
- DB: `UserModule { userId, moduleKey, enabled, sortOrder, config }`
- Registry: `lib/user-modules.ts`
- Nav: `components/layout/SideNav.tsx` and `MobileNav` both read `/api/user/modules`
- Enforcement: server layout guards (see Section 4)
- Provisioning self-heals — re-seeding disables stale module rows and never clobbers user-owned data (password, name, slug, assistant name, accent, theme are create-only)

### Theme system
- `lib/sc-theme.ts` exports `SC` design tokens; `lib/sc-theme-packs.ts` defines four fully distinct interface packs
- Applied via CSS custom properties by `components/providers/UserThemeApplicator.tsx`
- PWA manifest is generated per tenant so an installed app is branded correctly

### AI usage pattern
- All tenant AI endpoints guarded by `scAiRateLimit(userId)` — 20 req / 10 min
- All AI inputs length-capped before they reach a model
- Model routing by job: cheap models for generation, stronger models for streaming chat and agentic work
- Lazy client init so a missing key never breaks boot: `let _client = null; function getClient() { ... }`

---

## 6. File Map (key files)

```
lib/
  auth.ts                   — JWT sign/verify, getCurrentUserId()
  module-guard.ts           — requireModule / requireModulePrefix
  user-modules.ts           — module registry + per-template module lists
  templates.ts              — ClientTemplate registry + provisionUserFromTemplate()
  rate-limit.ts             — per-user AI rate limiter
  prisma.ts                 — Prisma client singleton
  wake-word.ts              — server-side wake confirmation heuristics
  alfred-tools.ts           — voice tool definitions + per-user filtering
  anima/                    — agentic memory, agent runner, dream runner, situation engine
  capabilities/             — capability registry + RenderBlock schema
  data/coachPrompt.ts       — system prompts + feature registry

app/
  api/auth/login/           — login + logout
  api/user/modules/         — GET enabled modules for the current user
  api/alfred/               — voice turn: STT → tool loop → response
  api/wake/                 — server-side wake word confirmation
  api/tts/                  — ElevenLabs proxy
  api/capabilities/         — per-user capability catalog
  api/seed-users/           — provision/reprovision tenants (secret-guarded)
  sc/                       — advisory tenant pages

components/
  voice/                    — VoiceLogger, wake word trainer/indicator, orb
  layout/SideNav.tsx        — dynamic nav from /api/user/modules
  providers/UserThemeApplicator.tsx

prisma/schema.prisma        — 58 models
scripts/seed-users.ts       — seed script (run via tsx)
```
