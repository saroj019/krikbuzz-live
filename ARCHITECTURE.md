# Krikbuzz Live — System Design & Architecture

Krikbuzz Live is a real-time, mobile-first AI cricket match centre built on the **MERN stack** (**MongoDB + Mongoose**, **Express.js**, **React / Next.js**, **Node.js**) with native **WebSockets (`ws`)**, optional **Redis** horizontal scaling, **Groq / Gemini / OpenAI** LLM integration, **Web Push**, and an offline **PWA** scorecard.

---

## 1. Requirements & Design Goals

| Goal | Target | How We Achieve It |
| --- | --- | --- |
| **Low-latency live updates** | < 1s ball-to-screen | Publish `{ type: "ball", seq }` to WS hub immediately after DB write; AI commentary, scoring, summaries & push run asynchronously via `setImmediate` |
| **Zero missed / duplicate balls** | Exact per-match order | Atomic `$inc` on `matches.last_seq` + unique `{ match_id, seq }` index + per-socket replay `buffer[]` + client `seenSeq` set + gap backfilling |
| **Hallucination-free AI Q&A** | Zero invented numbers | LLM only classifies intent (`topScorer`, `score`, `runRate`, etc.); code queries MongoDB and formats verified stats; refuses unknown/prompt-injection queries |
| **Strict server-side rules** | Never UI-only | `requireRole('admin')`, bcrypt + JWT, unique prediction index (`409`), sliding-window chat limiter (`429`), abuse moderation (`422`) |
| **Graceful degradation** | Never crash the feed | LLM timeouts fall back to templates/blocklist/rules; missing Redis falls back to local `EventEmitter` & in-memory limiter; missing VAPID keeps in-tab alerts working |

---

## 2. High-Level System Architecture

```mermaid
flowchart LR
  subgraph Client["Web Client (Vercel — Next.js 15 / React)"]
    UI["Scoreboard, Ball Feed,\nPredictions, Chat, Ask AI,\nPlayer Hub (/players), Admin Studio (/admin)"]
    SW["Service Worker (sw.js)\nOffline Scorecard Cache & Push"]
    Hook["useLiveFeed.ts\n?tail=1 boot + seq dedup + gap fill"]
  end

  subgraph API["API & Realtime Hub (Render — Node + Express + ws)"]
    REST["REST API (/api/*)\nAuth, Matches, Teams, Players,\nPredictions, Chat, Ask, Push"]
    Sim["Simulator / Manual Scorer\nsim/loop.js + sim/leader.js"]
    Hub["WebSocket Hub (ws/hub.js)\nReplay buffer + Heartbeat"]
    Bus["Pub/Sub Bus (ws/bus.js)\nRedis Pub/Sub or Local EventEmitter"]
    AI["AI Layer (ai/*)\nCommentary, Moderation, Intent Q&A, Summary"]
    Push["Web Push Worker (push/service.js)"]
  end

  DB[("MongoDB Atlas\n(Mongoose Models & Unique Indexes)")]
  Redis[("Redis (Optional G1)\nPub/Sub, Leader Lock, Rate Limit")]
  LLM["LLM Provider\n(Groq / Gemini / OpenAI)"]

  UI --> Hook
  Hook -- "GET /api/matches/:id/balls?tail=1" --> REST
  Hook -- "WSS /ws?matchId=&since=" --> Hub
  REST --> DB
  Sim -- "Atomic $inc last_seq + insert" --> DB
  Sim --> Bus
  REST --> Bus
  Bus --> Hub
  Bus <--> Redis
  Sim <--> Redis
  AI --> LLM
  AI --> DB
  AI --> Bus
  Push --> DB
  SW -. "Offline cache / Push" .- UI
```

---

## 3. Sequence Diagram — Reconnect Replay & Non-Blocking AI

```mermaid
sequenceDiagram
  participant Sim as Simulator / Admin
  participant DB as MongoDB Atlas
  participant Bus as Pub/Sub Bus
  participant Hub as WS Hub
  participant Fan as Reconnecting Client
  participant AI as Async AI Worker

  Fan->>Hub: Connect WSS /ws?matchId=demo&since=42
  Note over Hub: Set replaying = true<br/>Start buffering live events
  Hub->>DB: Find balls where match_id=demo & seq > 42 (batched)
  Sim->>DB: Atomic $inc last_seq (45) + insert ball #45
  Sim->>Bus: publish("demo", ball #45)
  Bus->>Hub: deliver ball #45
  Note over Hub: Queue ball #45 in client.buffer[]
  Sim-->>AI: setImmediate(queueCommentary #45)
  DB-->>Hub: Return missed balls #43, #44, #45
  Hub-->>Fan: Send #43, #44, #45 (replayed: true)
  Note over Hub: Flush buffer[] skipping seq <= 45<br/>Set replaying = false
  Hub-->>Fan: Send { type: "ready", lastSeq: 45 }
  AI->>DB: Save commentary for #45
  AI->>Bus: publish("demo", commentary #45)
  Bus->>Hub: deliver commentary #45
  Hub-->>Fan: Send { type: "commentary", seq: 45 }
```

---

## 4. Deployment Topology

| Layer | Service | Responsibility |
| --- | --- | --- |
| **Frontend** | Vercel (`apps/web`) | Next.js 15 app, CSS-variable light/dark theme, PWA manifest + service worker, voice input |
| **API + WebSocket** | Render (`apps/api`) | Always-on Express server, `ws` hub on `/ws`, background `demo` simulator (~2.5s/ball), AI & push workers |
| **Database** | MongoDB Atlas | Persistent Mongoose storage with unique compound indexes |
| **LLM** | Groq (configurable) | Ball commentary, chat moderation verdict, intent classification for Ask AI, innings wrap phrasing |
| **Scaling (G1)** | Redis (optional) | Cross-instance Pub/Sub fan-out, atomic Lua leader election (`SET NX PX`), global sliding-window rate limits |

---

## 5. Data Model & Indexing (MongoDB + Mongoose)

| Collection | Key Fields | Critical Indexes / Invariants |
| --- | --- | --- |
| `users` | `id`, `email`, `name`, `password_hash`, `role` | Unique `email`, unique `id`; role strictly `'fan' \| 'admin'` |
| `matches` | `id`, `teams`, `team_*_players`, `mode`, `status`, `last_seq`, `innings`, `current_over`, `over_started`, `state_json` | Unique `id`; `last_seq` incremented atomically via `$inc` |
| `balls` | `match_id`, `seq`, `innings`, `over`, `ball`, `legal`, `runs`, `extras`, `extra_type`, `wicket`, `batter`, `bowler`, `commentary` | Unique `(match_id, seq)`; index `(match_id, innings, over)` |
| `predictions` | `user_id`, `match_id`, `innings`, `over`, `bucket`, `points`, `scored`, `actual_runs` | Unique `(user_id, match_id, innings, over)` → stops duplicates with `11000` / `409` |
| `chat_messages` | `id`, `match_id`, `user_id`, `user_name`, `text`, `created_at` | Index `(match_id, created_at desc)`; only approved messages stored |
| `summaries` | `match_id`, `innings`, `text`, `highlights` | Unique `(match_id, innings)` |
| `teams` | `id`, `name`, `name_lower`, `short_name`, `city`, `logo_color` | Unique `id`, unique `name_lower` |
| `players` | `id`, `name`, `user_id`, `team_id`, `role`, `batting_style`, `bowling_style`, `jersey_number`, `status` | Unique `id`; partial unique `user_id` (1 self-registered card per user) |
| `push_subscriptions` | `id`, `endpoint`, `match_id`, `user_id`, `subscription` | Unique `endpoint`; index `match_id` |

---

## 6. Core Feature Design & Failure Modes

### A. Live Feed, Replay & Gap Recovery (M2, M3)
- `sim/repo.js` uses `findOneAndUpdate({ id }, { $inc: { last_seq: 1 }, $set: ... })` followed by `Ball.create(...)` guarded by `{ match_id, seq }` unique index — works on standalone MongoDB without needing replica-set transactions.
- `ws/hub.js` replays **every** missed ball in batches of `500` with `bufferedAmount > 512 KB` backpressure pauses (`50 ms`), so slow clients catch up completely without exhausting server memory or dropping old balls.
- Dead/silent mobile sockets are dropped by ping/pong heartbeats (`25s`); slow consumers exceeding `1 MB` `bufferedAmount` are disconnected (`1008`) to protect server memory.
- Client `useLiveFeed.ts` bootstraps with `?tail=1&limit=120`, ignores duplicate `seq`, reconnects with exponential backoff (`1s → 15s`), and calls `?since=<prevSeq>` if it ever detects a live sequence gap.

### B. Over Predictions & Scoring (M4)
- Over numbers start at `1`; an over locks permanently on its first delivery (including a wide or no-ball).
- Exact bucket = `10` pts, neighbouring bucket = `3` pts, otherwise `0` (runs include extras).
- `scoreOver()` updates only `{ scored: false }` records via atomic `findOneAndUpdate`, making it safe to run twice without double-awarding points.

### C. Chat Rate Limiting & Moderation (M5)
- Strict server order: `requireAuth` → Zod validation → sliding-window limit (`5 msgs / 10s` → `429`, Redis sorted set when enabled) → normalized blocklist + optional LLM check (`422`) → persist approved only → broadcast live.

### D. Grounded AI & Non-Blocking Commentary (M6, G2)
- `ai/commentary.js`: runs inside `setImmediate` after ball broadcast, caches lines by ball signature, and falls back to deterministic templates when the LLM times out or fails.
- `ai/ask.js` + `ai/stats.js`: LLM classifies intent only; stats are calculated strictly in code from MongoDB balls; out-of-scope and prompt-injection queries return `grounded: false`.
- `ai/summary.js`: computes 3 factual highlights in code; LLM only polishes wording if the total runs match.

### E. Failure Mode Matrix

| Failure | Impact | Mitigation |
| --- | --- | --- |
| **LLM slow / down / rate-limited** | Zero delay to live score | `AbortController` timeout (`6s`), async `setImmediate`, commentary cache + template fallback, rule-based Ask classifier, regex blocklist moderation |
| **Fan drops network (flight mode)** | No missed or repeated balls | WS reconnect backoff + `since=<lastSeq>` batched replay + `buffer[]` + `seenSeq` dedup + client gap fill |
| **Redis unavailable** | Continues single-instance | Bus falls back to local `EventEmitter`; rate limiter falls back to in-memory sliding window |
| **Leader API instance crashes** | Demo match auto-resumes | `sim/leader.js` Redis lock expires after `10s` (`PX`); surviving instance acquires lock on next tick |
| **Two concurrent duplicate predictions** | Only 1 accepted | Compound unique index rejects second insert (`11000` → HTTP `409`) |
| **Expired push subscription** | Cleaned up automatically | `notifyWicket()` deletes endpoints returning HTTP `404` or `410` |

---

## 7. Security Boundaries
- **Authentication:** `bcrypt` (10 rounds) + HS256 JWT with expiry (`JWT_EXPIRES_IN`); `JWT_SECRET` enforced in production (`validateConfig()`).
- **Authorization:** `signup()` always creates `role: 'fan'`. Admin account is synced only from server env vars (`ADMIN_EMAIL` / `ADMIN_PASSWORD`). All admin routes chain `requireAuth` (`401`) + `requireRole('admin')` (`403`).
- **CORS:** Restricted in production to the exact Vercel origin (`CORS_ORIGIN`).
- **Secrets:** API keys, MongoDB URI, JWT secret, and VAPID private key exist only in backend env vars — Vercel receives only public `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL`.

---

## 8. Capacity Estimation & Scaling to 1M Fans
- **Write volume (demo match):** 1 ball every 2.5s = **~34,560 balls/day** (~20–35 MB/day uncompressed in MongoDB; ~25k chat/prediction writes/day during peak).
- **Fan-out at 1M concurrent viewers:**
  1. Run multiple stateless `apps/api` WS hub instances behind a WebSocket-aware Layer-7 load balancer (ALB / Nginx / Cloudflare).
  2. Enable `REDIS_URL` (G1) — or migrate Pub/Sub to Kafka/NATS — so every instance receives every ball once and fans out to its local sockets.
  3. Keep `sim/leader.js` ensuring only **one** instance writes balls per match.
  4. Cache the latest `?tail=1&limit=120` snapshot and recent replay windows in Redis/CDN (1s TTL) so reconnect storms don't hammer MongoDB.
  5. Separate MongoDB read replicas for historical analytics and shard/partition `balls` by `match_id` + time window.

---

## 9. Key Trade-Offs
- **Native `ws` over Socket.IO:** Lower framing overhead, simpler contract (`/ws?matchId=&since=`), full control over replay buffering and backpressure.
- **Atomic `$inc` over multi-document transactions:** Works on standalone MongoDB instances (no replica-set requirement) while guaranteeing strictly monotonic per-match `seq` with unique index enforcement.
- **Intent-only LLM for Ask AI:** Slightly narrower question vocabulary, in exchange for **zero hallucinated statistics** and complete prompt-injection safety.
- **In-memory fallback store (`DB_DRIVER=memory`):** Mirrors every unique index constraint so unit & contract tests run instantaneously without spinning up external services.
