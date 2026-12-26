# Krikbuzz Live (MERN)

A real-time, mobile-first AI cricket match centre built on the **MERN stack**: **MongoDB + Mongoose**, **Express.js**, **React (Next.js)**, **Node.js**, and **WebSockets (`ws`)**.

Works directly with **MongoDB Compass** (local or Atlas), with an optional zero-setup in-memory dev store for quick offline testing.

---

## Key Features

- **M1 Auth & Roles:** Sign up, log in, `bcrypt` password hashing, signed JWT Bearer auth, and server-side `fan` / `admin` enforcement.
- **M2 Live Feed & Scoreboard:** Always-live `demo` match simulator (~1 ball every 2.5s forever), atomic `$inc` sequence numbers, exact runs/wickets/legal-overs/run-rate math, and `?tail=1` latest-ball bootstrapping so long-running matches always display current deliveries.
- **M3 Realtime & Replay:** Native WebSocket hub (`/ws?matchId=<id>&since=<seq>`) with batched replay-then-live buffering, `bufferedAmount` backpressure pauses (no ball cap), `seq` deduplication, automatic gap backfilling, heartbeat ping/pong, and exponential reconnect backoff.
- **M4 Predictions & Leaderboard:** Predict next-over run buckets (`0-5`, `6-10`, `11+`), locked on the first delivery (including wide/no-ball), unique DB compound index stopping duplicates (`409`), idempotent scoring (`10` exact / `3` neighbour / `0` miss), and live WebSocket leaderboard updates.
- **M5 Moderated Fan Chat:** Realtime chat per match, sliding-window rate limit (`5 messages / 10s` → `429`), fast blocklist + optional LLM moderation (`422` on abuse).
- **M6 & G2 AI:** Non-blocking async ball-by-ball commentary queue (cached + template fallback), grounded **Ask the Match** Q&A (LLM picks intent only; every number is computed from stored DB balls; refuses unknown/prompt-injection queries), and 3-highlight innings summaries.
- **G1 Multi-Instance Scaling (Redis):** Redis Pub/Sub event bus (`ws/bus.js`), atomic Lua simulator leader election (`sim/leader.js`), and shared Redis sliding-window chat rate limiter (`chat/limit.js`) — each falls back gracefully to single-instance mode when `REDIS_URL` is unset.
- **Bonus Features:**
  - **Wicket Push Notifications:** Web Push backend (`push/`) with `PushSubscription` Mongoose model + VAPID key support + browser Notification fallback via the **Wicket Alerts** toggle.
  - **Offline PWA Scorecard:** Installable `manifest.json` + `sw.js` service worker caching the app shell and latest scorecard snapshot for offline viewing.
  - **Voice "Ask the Match":** Microphone button inside `AskBox` powered by the Web Speech API (`en-IN`).
- **Teams, Players & Manual Scoring (Extra):**
  - **Player Hub (`/players`):** Logged-in users can register themselves as a cricket player (and edit their card); everyone can browse players by role or team.
  - **Admin Studio (`/admin`):** Admins can create teams, add brand-new players or draft registered free-agent users into squads, launch new matches (manual or simulator mode) using real team rosters, and jump straight to scoring.
  - **Live Manual Score Console (`/`):** Admins can record deliveries ball-by-ball (`0–6`, `WD`, `NB`, `B`, `LB`, `W`, batter/bowler autocomplete, optional custom commentary) and broadcast them live over WebSockets.

---

---

## System Design

> Full system design, sequence diagrams, database indexes, failure-mode matrix, and capacity estimation are in [ARCHITECTURE.md](./ARCHITECTURE.md).

```mermaid
flowchart LR
  UI["Next.js Web Client\n(Vercel + PWA sw.js)"] -- "GET /balls?tail=1 & REST" --> REST["Express API\n(Render)"]
  UI -- "WSS /ws?matchId=&since=" --> Hub["WebSocket Hub\n(Replay Buffer + Heartbeat)"]
  Sim["Simulator / Manual Scorer\n(Redis Leader Lock)"] -- "Atomic $inc last_seq" --> DB[("MongoDB Atlas\n(Mongoose)")]
  Sim --> Bus["Pub/Sub Bus\n(Redis / EventEmitter)"]
  REST --> DB
  REST --> Bus
  Bus --> Hub
  AI["Async AI Worker\n(Groq / Gemini / OpenAI)"] --> Bus
  AI --> DB
```

**Core design decisions:**
- **Sub-second fan-out:** Balls are persisted with an atomic `$inc` on `matches.last_seq` (unique `{ match_id, seq }`) and broadcast **immediately** — AI commentary, prediction scoring, innings summaries, and wicket push notifications run asynchronously in `setImmediate`.
- **Zero-gap reconnects:** `ws/hub.js` buffers live deliveries during batched DB replay (`seq > since`), flushes with deduplication before emitting `ready`, and `useLiveFeed.ts` auto-fills any detected gap via HTTP while bootstrapping from `?tail=1&limit=120`.
- **Zero-hallucination AI:** For "Ask the Match", the LLM only selects an allowed intent; all stats are computed strictly in code from MongoDB deliveries, and unsupported/injection queries are refused.
- **Server-enforced correctness:** `bcrypt` + JWT RBAC (`fan` / `admin`), unique compound prediction index (`409`), sliding-window chat limiter (`429`, Redis-ready), and abuse moderation (`422`).
- **Graceful degradation:** Every external dependency (LLM, Redis, Web Push) has a clean automatic fallback so the live scoreboard never stalls or crashes.

---

## Folder Structure

```text
krikbuzz-live/
├── apps/
│   ├── api/src/
│   │   ├── models/       # Mongoose schemas (User, Match, Ball, Prediction, ChatMessage, Summary, Team, Player)
│   │   ├── db/           # Mongoose connection, index sync, seed helper + dev memory fallback
│   │   ├── auth/         # signup, login, bcrypt, JWT, requireAuth, requireRole
│   │   ├── matches/      # listMatches, balls (since & tail), computeScore, create match, manual ball, simulate
│   │   ├── teams/        # team CRUD & roster assignment (admin-only writes)
│   │   ├── players/      # public directory, user self-registration (/register, /me), admin management
│   │   ├── sim/          # generateBall & applyOutcomeToState engine, atomic $inc saveBall, simulator loop
│   │   ├── ws/           # WebSocket hub (batched replay + buffer + backpressure + heartbeat) & bus
│   │   ├── predictions/  # bucket/lock/scoring rules, repo, scorer, routes
│   │   ├── chat/         # sliding-window rate limiter, repo, moderated service
│   │   └── ai/           # LLM wrapper, moderation, commentary queue, Ask AI, innings summary
│   └── web/src/
│       ├── app/          # Next.js (React) App Router pages (/, /players, /admin, /login)
│       ├── components/   # Scoreboard, BallFeed, PredictPanel, Leaderboard, Chat, Ask, AdminControls, Auth
│       ├── hooks/        # useAuth, useTheme, useLiveFeed (tail boot + WS replay + gap fill)
│       └── styles/       # theme.css (ALL light & dark color tokens!), globals.css
├── scripts/              # migrate.mjs (Mongoose indexes + demo match seed) & seed.mjs (admin)
├── tests/                # rules.test.mjs (unit) & contract.test.mjs (REST + WebSocket contract)
└── docs/walkthrough.md   # Architecture diagram & 20-minute walkthrough prep
```

---

## Quick Start (Local Development)

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment
```bash
cp .env.example .env
```
- **MongoDB Compass (local or Atlas — recommended):** set `DB_DRIVER=mongodb`, `MONGODB_URI=...`, and `MONGODB_DB_NAME=krikbuzz_live` in your `.env`.
- **Zero-setup local preview (without MongoDB):** set `DB_DRIVER=memory` in `.env`.
- **Admin account:** set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env` (never commit passwords).
- **Live LLM (recommended for M6):** set `AI_PROVIDER=gemini` (or `groq` / `openai`) and `AI_API_KEY=...`. If omitted, safe deterministic fallbacks keep every feature working.

### 3. Sync Mongoose indexes, seed demo matches & admin
```bash
npm run migrate
npm run seed
```
Open **MongoDB Compass** and connect to the same `MONGODB_URI` to inspect `users`, `matches`, `balls`, `predictions`, `chat_messages`, `summaries`, `teams`, and `players` live.

### 4. Start API & Web
```bash
# Terminal 1 (Express + Mongoose + WebSocket hub + demo simulator on :4000)
npm run dev:api

# Terminal 2 (React / Next.js UI on :3000)
npm run dev:web
```

---

## Swapping Light & Dark Theme Colors

Every color across the entire app is defined as a CSS variable inside **one file**:
`apps/web/src/styles/theme.css`

Edit the hex values under `:root, [data-theme='light']` and `[data-theme='dark']`.

---

## API & WebSocket Contract

| Route | Auth | Notes |
| --- | --- | --- |
| `GET /api/health` | Public | Returns `{ "status": "ok" }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `{ token, user }`, `409` duplicate |
| `POST /api/auth/login` | Public | `{ email, password }` → `{ token, user }`, `401` invalid |
| `GET /api/matches` | Public* | Match list including always-live `demo` |
| `POST /api/matches` | Admin | Start a new match using saved teams/players or custom names |
| `GET /api/matches/:id/balls?since=<seq>` | Public* | `{ balls: [...], lastSeq }` **every** ball after `seq`, paginated in 500-ball chunks ascending (`?tail=1&limit=120` returns the latest N balls ascending) |
| `WS /ws?matchId=<id>&since=<seq>` | Public* | Batched replay of **every** missed ball in ascending `seq` order (backpressure pause at `512 KB`), then live `{ type: "ball", seq, ... }` |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }`; `400` bad bucket, `409` locked/duplicate |
| `GET /api/matches/:id/leaderboard` | Public* | Ranked fan totals (`10` exact, `3` neighbour) |
| `POST /api/matches/:id/chat` | Bearer | `{ text }`; `422` abusive content, `429` rate limit (5 / 10s) |
| `POST /api/matches/:id/ask` | Bearer | `{ question }` → `{ answer, intent, grounded }` |
| `POST /api/matches/:id/simulate` | Admin | `401` no token, `403` fan |
| `POST /api/matches/:id/manual-ball` | Admin | Record a manual ball & broadcast live over WebSocket |
| `PATCH /api/matches/:id/status` | Admin | Update status (`upcoming` / `live` / `innings_break` / `completed`) or mode |
| `GET /api/teams`, `GET /api/teams/:id` | Public | Teams with full player rosters |
| `POST /api/teams`, `DELETE /api/teams/:id` | Admin | Create or delete team (players return to free agents) |
| `POST /api/teams/:id/players` | Admin | Add new player or assign registered `{ playerId }` to team |
| `DELETE /api/teams/:id/players/:playerId` | Admin | Unassign player from team |
| `GET /api/players` | Public | Browse players (`?teamId=`, `?role=`, `?status=`) |
| `GET /api/players/me`, `PUT /api/players/me` | Bearer | View or edit own registered player profile |
| `POST /api/players/register` | Bearer | Self-register as a player (`409` on duplicate) |
| `POST /api/players`, `PATCH /api/players/:id` | Admin | Create or update any player |

*\*Assumption: Read-only match feed, balls, leaderboard, teams, players, and WS subscription are public so fans can open the live scoreboard before logging in.*

---

## Key Rules & Assumptions (`apps/api/src/config.js`)

1. Over numbers in the API start at `1`. An over locks permanently on its first delivery (including a wide or no-ball).
2. Exact bucket = `10` pts; neighbouring bucket = `3` pts; otherwise `0`. Over runs include extras.
3. Wides and no-balls add runs but do **not** increment legal balls. Overs display as `completed.balls` (e.g. `16.2`).
4. Run rate = `(runs × 6) / legalBalls`, and `0` before the first legal ball.
5. `seq` never resets. Innings numbers keep increasing across demo loops so old predictions never collide.

---

- `GET /api/status` — instance diagnostics (`instanceId`, `busMode`, `simulatorLeader`, `aiProvider`)
- `GET /api/push/vapid-key`, `POST /api/push/subscribe`, `POST /api/push/unsubscribe` — Web Push wicket alerts

## Running 2 Instances with Redis (G1 Walkthrough Demo)

```bash
# Instance A (port 4000)
PORT=4000 INSTANCE_ID=api-a REDIS_URL=redis://127.0.0.1:6379 npm run start:api

# Instance B (port 4001)
PORT=4001 INSTANCE_ID=api-b REDIS_URL=redis://127.0.0.1:6379 npm run start:api
```
Check `GET http://localhost:4000/api/status` and `GET http://localhost:4001/api/status`: both show `busMode: "redis"`, only **one** holds `simulatorLeader: true`, and if you stop the leader, the second automatically takes over within `10s` (TTL expiry) while both fan out every ball to all connected WebSocket clients.

---

## Tests

```bash
# Unit tests (score, overs, buckets, locks, simulator, rate limit, Ask refusals, custom rosters)
npm run test:unit

# Full REST + WebSocket contract test suite (local or live link)
API_URL=http://localhost:4000 npm run test:contract

# Include admin live WS push check
API_URL=https://your-api-url ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=yourpass npm run test:contract
```

---

## Production Deploy Checklist

1. **Database:** MongoDB Atlas (free M0 cluster); connect Compass to inspect collections, then run `npm run migrate && npm run seed`.
2. **API + WebSocket:** Deploy `apps/api` to Render / Railway / Fly.io (must stay awake and support WebSockets). Set `DB_DRIVER=mongodb`, `MONGODB_URI`, `MONGODB_DB_NAME`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CORS_ORIGIN`, `AI_PROVIDER`, and `AI_API_KEY`.
3. **Web:** Deploy `apps/web` to Vercel (root dir `apps/web`) with `NEXT_PUBLIC_API_URL` (`https://...`) and `NEXT_PUBLIC_WS_URL` (`wss://...`).
4. **Verify live link:** Run `npm run test:contract` against your deployed API URL with admin creds.

---

## Live Links

- **Web App (Vercel):** https://krikbuzz-live-seven-nu.vercel.app/
- **API & WebSocket (Render):** https://krikbuzz-live-tt9j.onrender.com/
- **Health / Status:** `/api/health` · `/api/status`

---

## Test Logins

*(Never commit real personal passwords in a public repository. Share dedicated demo credentials privately on the submission portal, and rotate them after evaluation.)*

- **Fan:** sign up any throwaway account on `/login` *(or use the fan credentials shared privately in the submission form)*
- **Admin:** dedicated demo admin credentials shared privately in the submission form

---

## Feature Status

- **M1 Auth & roles:** Implemented and verified locally + live (`201/409/401/403` RBAC enforced server-side)
- **M2 Live feed & scoreboard:** Implemented and verified live (`demo` running continuously on MongoDB Atlas; `/balls?since=0` verified returning all `14,494` balls `seq 1..14494` with `0` gaps)
- **M3 Realtime & replay:** Implemented and verified live (`50/50` concurrent `wss://` clients received live ball within `53 ms` spread; replay verified strictly ordered with zero duplicates and no ball cap)
- **M4 Predictions & leaderboard:** Implemented and verified live (`400` invalid bucket, `409` locked / non-next-over / duplicate, `201` next open over, live leaderboard)
- **M5 Fan chat, rate limit, moderation:** Implemented and verified live (`422` abuse blocklist + optional LLM check, `429` sliding-window limit 5 / 10s)
- **M6 AI commentary & Ask the Match:** Implemented and verified live with **Groq (`openai/gpt-oss-20b`)** (async commentary with cache + template fallback; intent-only grounded Ask AI refusing player-specific/crowd/injection questions)
- **M7 Mobile UI, states & accessibility:** Implemented (responsive light/dark CSS variable theme, skeletons, empty/error states, skip link, `aria-live` wicket/boundary announcements, keyboard modal close) — final phone pass recommended before submission
- **G1 Redis multi-instance scaling:** Code implemented (`ws/bus.js`, `sim/leader.js`, Redis sliding-window `chat/limit.js`) with graceful single-instance fallback when `REDIS_URL` is unset (`busMode: "local"` in production)
- **G2 Innings summary:** Implemented (3 factual highlights saved in `summaries` and broadcast live)
- **Bonus (PWA, Voice Ask, Wicket Alerts):** Offline scorecard service worker (`manifest.json` + `sw.js`), Web Speech API mic button in `AskBox`, and Web Push backend + in-tab wicket notifications *(VAPID keys optional)*
- **Extras:** Player Hub (`/players`) for user self-registration, Admin Studio (`/admin`) for teams/rosters/new matches, and manual live ball scoring console

---

## AI Usage Log

- **Antigravity:** Project scaffolding, MERN/Mongoose schema & API implementation, WebSocket replay hub, Next.js light/dark UI, G1 Redis & Bonus features, unit/contract tests, deployment troubleshooting, and live verification
- **Claude:** Planning, dashboard review, code audit, and bug/edge-case suggestions (next-over prediction check, Ask AI refusal tightening, commentary cache key, and removing replay/balls caps)
- **Groq (`openai/gpt-oss-20b`):** Runtime LLM used by the live backend for async ball-by-ball commentary, chat moderation checks, and Ask the Match intent classification
