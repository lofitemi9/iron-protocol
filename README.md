<div align="center">

# Iron Protocol

**A multi-tenant personal operating system with a real voice assistant.**

One Next.js codebase that runs my whole life — habits, training, nutrition, money,
ventures, journals — and simultaneously runs a client's financial advisory practice
as a structurally different product, from the same database and the same deployment.

You talk to it. It talks back, and it stops talking the moment you cut in.

`Next.js 16` · `React 19` · `TypeScript` · `Prisma 7 + PostgreSQL` · `Tailwind v4`
`Deepgram Nova-3` · `ElevenLabs Flash v2.5` · `TensorFlow.js` · `Silero VAD` · `Claude` · `Llama 3.3 70B`

<img src="docs/screenshots/hero-dashboard.png" alt="Iron Protocol dashboard — command room view with voice orb" width="100%">

</div>

---

## Why I built it

I was tired of my life being spread across six apps that didn't know about each
other, and I was tired of "voice assistants" that are really just a microphone
bolted onto a chat box. So I built one system where the data is connected and the
voice layer is the primary interface, not a demo.

Then a real client — a California-based financial advisor running **Shoks Capital** —
wanted their own version. Rather than fork it, I made the platform multi-tenant.
That constraint is what turned a personal project into a piece of engineering:
every feature now has to answer "who is this for, and how is it isolated?"

Two live tenants today. Adding a third is a template entry and a module list, not
a branch.

---

## What's in it

**58 Prisma models. 70 voice tools. 29 registered modules. 444 commits. One deployment.**

| | |
|---|---|
| **Voice-first** | A wake word model trained on my own voice in the browser, streaming STT, a 70-tool agentic loop, sub-second TTS, and barge-in that lets me interrupt mid-sentence like a person. |
| **Multi-tenant** | A per-user module matrix enforced at the route layer, not just the nav. Tool access, help content, tutorial steps, PWA branding and theme all derive from it. |
| **Agentic memory** | A persistent memory filesystem the assistant reads and writes, a background agent queue for long-running research, and a nightly "dream" cycle that consolidates what it learned. |
| **Proactive** | Server-Sent Events push nudges to the right tenant's devices; a trigger engine runs every 60 seconds; web push reaches my phone with the tab closed. |
| **Integrated** | Google Calendar + Gmail per user, Miro boards, bank statement import, live market data. |

---

## Feature gallery

### Command Room — the dashboard

Discipline score, streak, habit rings, vitals strip, and the assistant's morning
brief, over a live video background. Sections drag-rearrange and the order persists
per device.

<img src="docs/screenshots/dashboard.png" alt="Command Room dashboard" width="100%">

### Voice assistant

The orb is mounted once in the root layout and personalizes itself at runtime per
tenant. Wake word detection runs continuously in the background; a full-screen
Command Mode HUD opens on activation.

<img src="docs/screenshots/voice-command-mode.png" alt="Command Mode fullscreen voice HUD with waveform orb" width="100%">

### Founder OS

A multi-venture workspace: Business Model Canvas and Value Proposition Canvas as
rich editable blocks, a business plan, a CRM, a notepad with `@`-mention chips
linking to pitches and tasks, file uploads the assistant can read, and recorded
pitch practice with typed scoring and a progression chart.

<img src="docs/screenshots/founder-os.png" alt="Founder OS venture workspace with canvas and pitch history" width="100%">

### Finance

Transactions, subscriptions grouped by recurrence, six-month income/expense charts,
savings goals, and a PDF/CSV statement importer with hash-based deduplication so
re-importing never doubles your history.

<img src="docs/screenshots/finance.png" alt="Finance module with subscriptions and monthly chart" width="100%">

### Habits, training, nutrition

Habit architecture with inline editing, workout and body-stat logging with progress
charts, meal logging with macro estimation from a spoken description.

<img src="docs/screenshots/health-modules.png" alt="Fitness and nutrition tracking" width="100%">

### Brain dump & journal

Free-form dumps parsed into summaries, tasks, and new venture ideas — with venture
deduplication so restating an existing idea doesn't create a duplicate.

<img src="docs/screenshots/braindump.png" alt="Brain dump feed with extracted tasks" width="100%">

### Anima — memory & autonomous tasks

A `/memories/` filesystem the assistant edits with `str_replace`, plus a queue for
tasks that take multiple steps and web searches to finish. Results land back in
memory.

<img src="docs/screenshots/anima-memory.png" alt="Anima memory files and autonomous task queue" width="100%">

### Automations

"When I say _let's get to work_ → open these pages, start a focus timer, brief me on
today." A visual builder with trigger chips and numbered action nodes. Available
actions are filtered server-side by the tenant's modules, so a client can never
build an automation that calls a tool they don't have.

<img src="docs/screenshots/automations.png" alt="Automation builder with trigger phrase and action nodes" width="100%">

### The client tenant — Shoks Capital

The same codebase, an entirely different product: an advisory CRM with a four-stage
pipeline, a 16-step client intake wizard that generates a branded financial snapshot
deck, a follow-up queue with AI-drafted outreach, a content calendar, business P&L,
live US market data, and financial calculators with US/UK/Canada editions.

<img src="docs/screenshots/sc-today.png" alt="Shoks Capital advisory dashboard" width="100%">
<img src="docs/screenshots/sc-snapshot.png" alt="Generated client financial snapshot deck" width="100%">

---

## The voice system

This is the part I'm proudest of, and the part that took the most iterations. Every
stage below exists because a naïve version of it failed in a specific, annoying way
in real life.

<img src="docs/media/voice-demo.webp" alt="Live voice session — barge-in interruption with TTS ducking" width="100%">

▶ **[Watch the full 60-second session](https://lofitemi9.github.io/iron-protocol/media/voice-demo.mp4)** — one unbroken
live take: an evening briefing, a mid-sentence **barge-in** at 0:12 (listen for the
volume duck before the cut), a follow-up on a venture, and a spoken workout log that
writes to the database and confirms with an action pill. Real STT, real tool calls,
real TTS — nothing staged.

```mermaid
flowchart TD
    subgraph BROWSER["Browser — always on"]
        MIC["Microphone stream"]
        TFJS["TF.js speech-commands model<br/>transfer-learned on my own voice<br/>persisted in IndexedDB"]
        QUAL["Clip quality gate<br/>lib/audio/wake-clip-quality.ts<br/>rejects music and too-short clips"]
    end

    subgraph SERVER["Server — wake confirmation"]
        WAKE["POST /api/wake"]
        DG1["Deepgram Nova-3<br/>keyterm-boosted with the assistant name"]
        HEUR["Heuristics — lib/wake-word.ts<br/>mishearing patterns, non-English reject,<br/>ambient-TV reject, command-intent check"]
    end

    subgraph TURN["Voice turn"]
        REC["MediaRecorder + adaptive-noise-floor VAD<br/>silence-timed cutoff"]
        STT["Deepgram Nova-3<br/>keyterms: assistant name + active venture names"]
        LLM["Agentic loop — POST /api/alfred<br/>Llama 3.3 70B on Qubrid<br/>70 tools, module-filtered per user"]
        TOOLS["Tool execution<br/>DB writes, Calendar, Gmail, web search,<br/>UI commands, render blocks"]
        TTS["ElevenLabs eleven_flash_v2_5<br/>POST /api/tts"]
    end

    subgraph OUT["Playback graph"]
        AC["AudioContext"]
        GAIN["GainNode — ducking"]
        ANA["AnalyserNode — drives the JarvisOrb waveform"]
        SPK["Speakers"]
    end

    subgraph BARGE["Barge-in — active during playback"]
        SIL["Silero VAD via ricky0123/vad-web<br/>per-frame speech probability >= 0.85"]
        RMSF["RMS fallback detector<br/>only if the model fails to load"]
        DUCK["Duck via GainNode"]
        KILL["Full interrupt — tear down TTS,<br/>return to listening"]
    end

    MIC --> TFJS --> QUAL --> WAKE --> DG1 --> HEUR
    HEUR -->|"confirmed"| REC
    HEUR -->|"rejected — keep listening"| MIC
    REC --> STT --> LLM
    LLM <--> TOOLS
    LLM --> TTS --> AC --> GAIN --> ANA --> SPK
    SPK -.->|"monitored"| SIL
    SIL -.->|"model unavailable"| RMSF
    SIL --> DUCK --> KILL --> REC
    RMSF --> DUCK
```

### Wake word — trained on my voice, in my browser

I didn't want to stream my microphone to a third party just to know when I said a
name. So the wake word is a **TensorFlow.js `speech-commands` transfer-learning
model**, trained in the browser from samples I record myself and persisted to
IndexedDB. Detection runs locally and continuously, costs nothing, and works
offline.

<img src="docs/screenshots/wake-word-trainer.png" alt="In-browser wake word trainer recording voice samples" width="100%">

Local detection alone is too trigger-happy — a TV in the background will set it off
all evening. So a local hit is only a *candidate*. The clip is quality-gated first
(`lib/audio/wake-clip-quality.ts` rejects sustained music with a p20/p90 energy check
before anything touches the network), then sent to `POST /api/wake` for server-side
confirmation: Deepgram Nova-3 with the assistant's name as a boosted keyterm,
followed by the heuristics in `lib/wake-word.ts`.

Those heuristics are the accumulated scar tissue of months of false positives. They
match known mishearings of the name (`ANIMA_PATTERN` alone carries fourteen
alternations), reject transcripts too long to be a wake phrase, reject non-English
output, and require actual command intent rather than the name appearing
incidentally in someone else's sentence. Eight preset assistant names each carry
their own variant list, because every tenant picks their own.

### Barge-in — interrupting like a person

The first version listened for loud audio during playback and cut itself off every
time the assistant said something percussive into my own speakers. The current
version monitors the mic with **Silero VAD** (`@ricky0123/vad-web`) during TTS
playback and requires a per-frame speech probability of **≥ 0.85**, gated
additionally on energy relative to an adaptive noise floor.

When it fires, it **ducks first**: TTS runs through a `GainNode`, so the assistant's
volume drops before anything is torn down. If speech continues, the full interrupt
follows — audio destroyed, recorder restarted, orb back to listening. If the Silero
model fails to load, an RMS fallback takes over with deliberately stricter
thresholds (800 ms of sustained signal at roughly 3.2× ambient) because it is the
dumber detector and should hesitate more.

That same `AudioContext` graph feeds an `AnalyserNode` driving the JarvisOrb
waveform, so what you see on screen is real audio amplitude, not an animation loop.

<img src="docs/screenshots/voice-orb.png" alt="JarvisOrb waveform reacting to live TTS amplitude" width="100%">

### Models, and why each one

| Stage | Model | Reason |
|---|---|---|
| Wake (local) | TF.js `speech-commands` transfer model | Runs offline, costs nothing, private by construction |
| Wake (confirm) | Deepgram **Nova-3**, keyterm-boosted | Accurate on a single short word; keyterms fix name mishearings |
| Turn STT | Deepgram **Nova-3** | Keyterms are re-derived per request from the assistant's name and the user's active venture names, so proper nouns transcribe correctly |
| Conversation | **Llama 3.3 70B** (Qubrid) | Fast, solid tool calling, cheap enough to leave running all day |
| Precision tasks | **DeepSeek** (Qubrid) | Pitch scoring, class-note structuring, macro estimation |
| Agentic layers | **Anthropic Claude** | Morning/evening briefs, memory consolidation, situation classification, pitch analysis, advisor tool loops |
| TTS | ElevenLabs **eleven_flash_v2_5** | ~300 ms to first audio; the multilingual model it replaced took 6–11 s and made conversation impossible |

The STT path used to be a Groq Whisper cascade with several fallbacks. It's gone.
Whisper hallucinated confidently on breath and silence ("so", "you", "thank you")
and those phantom transcripts reached the agent. Deepgram alone, with a real quality
gate in front of it, was both faster and more honest.

### Ambient mode

Beyond command-and-response, the assistant can speak first: greet me by time of day,
surface one concrete headline from live context, open websites, ping my phone, and
power down on a natural farewell instead of a magic stop word.

<img src="docs/screenshots/ambient-mode.png" alt="Ambient mode HUD" width="100%">

---

## Architecture

### Multi-tenancy is enforced, not decorated

A tenant is a `ClientTemplate` (`lib/templates.ts`) plus a set of `UserModule` rows.
From that one matrix the platform derives the sidebar, the mobile nav, the PWA
manifest, the help content, the guided tutorial, the available automation actions,
and — critically — **which of the 70 voice tools exist for that session**.

```ts
// app/[route]/layout.tsx — the actual authorization boundary
import { requireModule } from '@/lib/module-guard'

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireModule('moduleKey')   // redirects to /unauthorized if not enabled
  return <>{children}</>
}
```

Nav filtering was never enough; anyone could type a URL. `lib/module-guard.ts`
exposes `requireModule(key)` and `requireModulePrefix(prefix)` over a
`React.cache()`-wrapped query, so every protected route group is guarded server-side
at one query per request.

Tool access works the same way. `TOOL_MODULE_REQUIREMENTS` in `lib/alfred-tools.ts`
maps every tool to `'always' | 'owner' | moduleKey`, and `filterToolsForUser()`
scopes the set per request. **Unmapped tools default to owner-only**, so a tool added
carelessly fails closed instead of leaking. The execution loop then rejects any call
outside the granted set — defence in depth, because prompt-level rules are not a
security boundary.

The bug that taught me this: the SSE registry originally broadcast proactive events
to every connected browser, so an owner-only nudge got spoken aloud by the client's
assistant. The fix wasn't to add a filter — it was to **delete `broadcastEvent`
entirely** so no future caller could reintroduce it. `sendEventToUser` is now the
only delivery primitive.

<img src="docs/screenshots/module-matrix.png" alt="Per-user module matrix in settings" width="100%">

### Anima — the agentic layer

| Piece | File | What it does |
|---|---|---|
| Memory backend | `lib/anima/memory-backend.ts` | A virtual `/memories/` filesystem in Postgres, edited by the model via `str_replace` |
| Memory context | `lib/anima/memory-context.ts` | Injects profile, bio, preferences, goals, businesses and contacts into every turn, budgeted by character count |
| Agent runner | `lib/anima/agent-runner.ts` | Executes queued multi-step research tasks in the background with web search |
| Dream runner | `lib/anima/dream-runner.ts` | Nightly at 03:00 — consolidates the day into durable memory |
| Situation engine | `lib/anima/situation-engine.ts` + `situation-classifier.ts` | Classifies what kind of moment this is (meeting, class, pitch, revenue planning) and swaps in the matching playbook |
| Workflows | `lib/anima/workflows.ts` | Multi-turn state machines — e.g. logging a meeting and creating the follow-ups |
| Triggers | `lib/alfred/triggers.ts` | Runs every 60s and fires proactive nudges from live stats |

### Data & scheduling

**58 Prisma models** in one schema — users, config, modules, tasks, habits, routines,
meals, workouts, body stats, transactions, subscriptions, savings goals, journals,
brain dumps, businesses, canvases, pitch sessions, memory files, agent tasks,
automations, CRM contacts, interactions, reminders, intake records, ledger entries,
content calendar rows, push subscriptions, and more.

`instrumentation.ts` registers `node-cron` jobs in the Node runtime only:

```
daily summary       23:59 daily      → HTML email of the whole day
weekly summary      23:59 Sunday     → habit compliance, wins, training, finance
proactive triggers  every 60s        → context-aware nudges over SSE
dream cycle         03:00 daily      → memory consolidation
```

Day boundaries use `todayInTZ`/`hourInTZ` against the tenant's own timezone, not the
server's UTC clock — a lesson learned from streaks ticking over at 7:30 PM.

### Integrations

- **Google Calendar + Gmail** — per-user OAuth (`GoogleToken.userId`), so each tenant connects their own account. Read mail, draft and send with explicit confirmation, create and move events, resolve meeting slots from natural language.
- **Miro** — OAuth, board selection, card creation by voice.
- **Web push** — VAPID subscriptions so reminders reach the phone with the tab closed.
- **Market data & news** — live quotes and headlines for the advisory tenant.
- **Bank statements** — PDF and CSV import with row hashing for idempotent re-imports.

### Capability registry

The newest layer: a closed `RenderBlock` schema (`lib/capabilities/render-blocks.ts`)
lets the model return structured results — tables, stat cards, actionable drafts —
that the client renders inline instead of dumping text. `CAPABILITY_META` derives the
example prompts shown on the assistant surface from the actual tool registry, and a
drift test fails the build if the two disagree. Discoverability can't rot.

<img src="docs/screenshots/assistant-render-blocks.png" alt="Assistant returning a structured table render block" width="100%">

---

## Running it

```bash
git clone <this-repo>
cd iron-protocol
npm install                 # postinstall copies Silero VAD assets into public/vad
cp .env.example .env.local  # fill in your own keys — every var is documented there
npx prisma db push          # creates all 58 tables
npm run dev
```

Then seed the tenants:

```bash
npx tsx scripts/seed-users.ts
# or, against a deployed instance:
curl -X POST "https://your-host/api/seed-users?secret=$CRON_SECRET"
```

Seeding is idempotent and **never clobbers user-owned data** — passwords, names,
assistant names, accents and themes are create-only. Only admin-controlled grants
(modules, role, usage limits) self-heal on re-run, so deploy-and-reseed is always
safe.

```bash
npm run build   # copies VAD assets, generates the Prisma client, builds
npm test        # vitest — pure-logic unit tests incl. the capability drift guard
npm run lint
```

Minimum to boot: `DATABASE_URL` and `AUTH_SECRET`. Everything else degrades
gracefully — a missing `DEEPGRAM_API_KEY` disables voice input rather than crashing
the app, and integration cards in Settings show a "setup required" state until their
variables exist.

---

## Repo map

```
app/
  api/alfred/          voice turn — STT, agentic tool loop, response
  api/wake/            server-side wake word confirmation
  api/tts/             ElevenLabs proxy
  api/capabilities/    per-user capability catalog
  api/sc/              advisory tenant API surface
  assistant/           open command surface with generative rendering
  founder/ finance/ tasks/ nutrition/ fitness/ braindump/ anima/ …
  sc/                  advisory tenant pages

components/
  voice/               VoiceLogger, WakeWordIndicator, JarvisOrb, AmbientMode
  anima/               WakeWordTrainer
  layout/ ui/ sc/ founder/ tutorial/ providers/

lib/
  alfred-tools.ts      70 voice tools + per-user filtering
  wake-word.ts         wake patterns + rejection heuristics
  module-guard.ts      route-level module authorization
  templates.ts         tenant templates + provisioning
  user-modules.ts      module registry
  ai/provider.ts       model routing
  anima/               memory, agents, dreams, situations, workflows
  alfred/              SSE registry, proactive triggers, patterns
  capabilities/        capability registry + RenderBlock schema
  cron/                scheduled briefs and summaries

prisma/schema.prisma   58 models
docs/                  architecture notes and feature governance
```

---

## Docs

- [`docs/PROJECT_STATE.md`](docs/PROJECT_STATE.md) — architecture, module registry, and an honest known-issues list
- [`docs/FEATURE_GOVERNANCE.md`](docs/FEATURE_GOVERNANCE.md) — the rules I hold myself to before adding or removing a module from a tenant

---

## License

Copyright © 2026 Temiloluwa Shokunbi. Licensed under
[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) — free to use,
study, and adapt for **personal and educational purposes with attribution**;
**commercial use is not permitted**. See [LICENSE](LICENSE) for the terms, or
reach out for commercial licensing.

Read it, learn from it, build your own version — that's what it's here for. The
license travels with the code: **derivative works, including AI-assisted ports and
rewrites, remain subject to these terms.** Attribution means crediting
Temiloluwa Shokunbi with a link back to this repository.

---

## Notes

This is a sanitized public mirror of a private repository built over **444 commits
between 15 May and 5 July 2026**. Because the original history contains live
credentials, a client's business data and my own personal records, it can't be
published as-is — so the commits here group that work by feature rather than
reproducing it commit for commit. Credentials, client data and personal records are
removed, and all seed identities and demo data are fictional.

The generated Prisma client is not committed — run `npx prisma generate` (or
`npx prisma db push`) after install.

Built by **Temiloluwa Shokunbi** — [github.com/lofitemi9](https://github.com/lofitemi9)
