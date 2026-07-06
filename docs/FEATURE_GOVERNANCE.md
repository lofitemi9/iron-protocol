# Feature Governance

> Rules for adding, removing, or modifying modules and features per tenant.
> Read this before making any module assignment or AI prompt change.

Iron Protocol is multi-tenant: one codebase, one database, one deployment, and a
per-user module matrix that decides which routes, nav entries, voice tools, help
entries and tutorial steps exist for a given account. That flexibility is exactly
why it needs governance — without it, tenants drift into each other.

---

## Tenant Profiles

### Owner tenant — Iron Protocol (`iron_protocol` template)
- **Who**: Student + early-stage entrepreneur, based in Canada
- **Goal**: Personal productivity, habit discipline, venture building
- **AI persona**: Anima — warm, motivating, deeply personal
- **Language context**: Canadian (TFSA, RRSP, CAD, CRA, Bank of Canada)
- **Module philosophy**: Life OS — tracks everything personal + entrepreneurial
- **Off-limits**: advisory business tools, US tax law, client management

### Client tenant — Shoks Capital (`shoks_capital` template)
- **Who**: Licensed financial advisor (CFP/RIA) in **California, USA**
- **Goal**: Run a professional advisory practice and serve US clients
- **AI persona**: Alfred — professional, sharp, business-focused
- **Language context**: US/California (401k, IRA, Roth, Social Security, NIIT, Federal Reserve, SEC, FINRA, USD)
- **Module philosophy**: Professional practice OS + light personal layer
- **Off-limits**: Canadian financial concepts (TFSA, RRSP, FHSA, CRA), startup/fundraising context, the owner tenant's personal modules

---

## Module Assignment Rules

### Adding a module to a tenant

Answer ALL of the following before adding:

1. **Profile fit**: Does this module match who the tenant is and what they do daily?
2. **AI context**: If the module has AI features, are the prompts written for the correct country, profession, and language? (Never mix CA/US contexts.)
3. **Data isolation**: Does the module's API route use `getCurrentUserId()` — not a hardcoded user ID?
4. **Overlap check**: Does an existing module already serve this need? Duplicates create confusion.
5. **Nav budget**: The advisory tenant runs ~13 modules. Above 15 the nav becomes cluttered. Justify additions.
6. **Confirm with the user**: For any non-trivial addition, ask before touching `SHOKS_CAPITAL_MODULES`.

### Removing a module from a tenant

1. Does the tenant have data in the DB tied to this module?
2. Have they been using it (check for non-empty rows)?
3. Can the module be hidden from nav without destroying data?
4. Default: **hide from nav** (`enabled: false`) rather than delete data.

### Creating a new module

1. Write it for a specific tenant first. Do not try to make it "generic" prematurely.
2. Add it to `MODULE_REGISTRY` in `lib/user-modules.ts` first.
3. Add the route to the appropriate protection layout (see route authorization below).
4. Log it in `ALFRED_FEATURES_LOG` in `lib/data/coachPrompt.ts` so the assistant can describe it.
5. Update the Module Matrix below.

---

## Module Matrix

`✅` = enabled for that tenant, `❌` = not in their module set. Everything stays in
`MODULE_REGISTRY` regardless — a disabled module is still shippable to a future
tenant by adding its key to their list.

| Module | Owner tenant | SC tenant | Notes |
|--------|--------------|-----------|-------|
| `tasks` | ✅ | ✅ | Universal |
| `automations` | ✅ | ✅ | User-defined voice routines (trigger phrase → action steps); available actions are module-filtered per user |
| `founder` | ✅ | ❌ | Startup-focused AI prompts, not right for an advisory practice |
| `finance` | ✅ (CAD) | ❌ | Personal finance tracker; replaced by `sc-finance` for the SC tenant 2026-06-11 |
| `coach` | ✅ | ❌ | Anima persona, personal life context |
| `fitness` | ✅ | ❌ | Not relevant to a professional practice |
| `nutrition` | ✅ | ❌ | Not relevant |
| `braindump` | ✅ | ❌ | Personal cognitive tool |
| `dopamine` | ✅ | ❌ | Personal discipline tool |
| `wellness` | ❌ | ❌ | Removed 2026-06-12 (unused) — stays templated; voice context/tools gate on the module |
| `journal` | ❌ | ❌ | Removed from both (2026-06-12 / 2026-06-11) — stays templated, shippable to future tenants |
| `class-notes` | ✅ | ❌ | Student use case only |
| `history` | ✅ | ❌ | Assistant chat history |
| `anima-memory` | ✅ | ❌ | Agentic memory layer |
| `anima-tasks` | ✅ | ❌ | Autonomous background agent queue |
| `sc-today` | ❌ | ✅ | Practice dashboard |
| `sc-clients` | ❌ | ✅ | Advisory CRM |
| `sc-followups` | ❌ | ✅ | Client follow-up queue |
| `sc-broadcast` | ❌ | ✅ | Scheduled client broadcasts |
| `sc-content` | ❌ | ✅ | Content calendar + script generation |
| `sc-intake` | ❌ | ✅ | 16-step client intake wizard |
| `sc-market` | ❌ | ✅ | Live US market data |
| `sc-news` | ❌ | ✅ | Market news with AI practice analysis |
| `sc-analytics` | ❌ | ✅ | Business health metrics |
| `sc-advisor` | ❌ | ✅ | AI advisor chat with tool use |
| `sc-finance` | ❌ | ✅ | Business P&L, ledger, trends (USD) |
| `sc-tools` | ❌ | ✅ | Financial calculators (US / UK / Canada editions) |
| `sc-meetings` | ❌ | ✅ | Upcoming meetings (Google Calendar) + logged meeting history |

---

## AI Prompt Rules

### Advisory (SC) prompts must:
- Reference **US financial law** (IRS, SEC, FINRA, Federal Reserve)
- Reference **California specifics** where relevant
- Use **USD** and US account types (401k, IRA, Roth, Social Security, HSA, FSA)
- Never mention TFSA, RRSP, FHSA, CRA, Bank of Canada, or Canadian tax concepts

> **Documented exception (2026-06-11):** the `/sc/tools` retirement calculator has a
> US / UK / Canada region selector (UK pension/ISA, Canada RRSP/TFSA) for serving
> non-US clients. This is calculator **UI only** — the rule above still applies to
> every SC **AI prompt** without exception.

> **Documented exception (2026-06-12):** the `/sc/intake` strategy overview adapts to
> the CLIENT's selected location (US/Canada/UK) — per-client advisory tooling; the
> advisor's own AI personas remain US-only.

### Personal (Anima) prompts must:
- Reference **Canadian financial context** when finance is involved
- Use **CAD** for financial amounts
- Never import US financial-advisor concepts into personal coaching

### Shared modules (tasks, journal, finance):
- Use neutral language where possible
- Finance module: derive currency context from `UserConfig`, never from a hardcoded ID

---

## Pending Feature Decisions

### `sc-strategy` (proposed — not built)
- **What**: An advisory-practice strategy workspace — document the practice, set business goals, generate client presentation material
- **Why not just `founder`**: Founder's AI is startup/fundraising-tuned. An advisory practice needs onboarding strategy, fee-structure planning, referral strategy
- **Status**: on hold pending user confirmation

### `founder` for the SC tenant (evaluated — rejected)
- **Decision**: do not add `founder` to the advisory module set
- **Reason**: prompts are startup-tuned; SC already has its own CRM; would clutter nav
- **Revisit if**: the tenant explicitly asks for a business canvas or pitch tool — at that point build `sc-strategy` instead

---

## Route Authorization (required for all modules)

Every module's route is protected by a server-side layout guard. Nav filtering is
cosmetic; this is the actual authorization boundary.

```tsx
// app/[route]/layout.tsx
import { requireModule } from '@/lib/module-guard'

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireModule('moduleKey')   // redirects to /unauthorized if not enabled
  return <>{children}</>
}
```

**This is non-negotiable before any new tenant is added to the platform.**

---

## Change Log

| Date | Change |
|------|--------|
| 2026-06-09 | `sc-tools` added to the SC tenant (retirement, tax, cap gains, SS calculators) |
| 2026-06-09 | `wellness` removed from the SC tenant |
| 2026-06-09 | `sc-market` upgraded to US financial context |
| 2026-06-10 | Created this document |
| 2026-06-11 | `finance` removed from the SC tenant; `sc-finance` added; accounting tab moved out of `sc-tools` |
| 2026-06-12 | `wellness` and `journal` removed from both tenants (templated, not deleted) |
| 2026-06-24 | Zoom account-connect integration removed; paste-recap meeting logging retained |
