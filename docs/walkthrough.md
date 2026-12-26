# Krikbuzz Live — Walkthrough Notes & Architecture

## Ball Flow (Simulator → Screen in < 1s)

```mermaid
flowchart LR
  Sim["Simulator Loop (sim/loop.js)"] --> Tx["Atomic MongoDB Update (sim/repo.js)\n$inc last_seq + insert ball"]
  Tx --> Bus["Pub/Sub Bus (ws/bus.js)"]
  Bus --> Hub["WebSocket Hub (ws/hub.js)\nreplay buffer + broadcast"]
  Hub --> Client["Next.js Client (useLiveFeed.ts)\ndedup by seq + live scoreboard"]
  Tx -. "async setImmediate" .-> AI["AI Commentary (ai/commentary.js)"]
  Tx -. "async setImmediate" .-> Score["Prediction Scorer (predictions/scorer.js)"]
  Tx -. "async setImmediate" .-> Sum["Innings Summary (ai/summary.js)"]
  AI --> Bus
  Score --> Bus
  Sum --> Bus
```

## 20-Minute Walkthrough Q&A Cheat Sheet

### 1. How does a reconnecting client get every missed ball in order with zero duplicates?
In `apps/api/src/ws/hub.js`, a reconnecting socket enters `replaying = true` mode with a per-connection `buffer[]`. While MongoDB fetches missed balls (`seq > since`) in batches of 500 with `bufferedAmount > 512 KB` backpressure pauses (no ball cap, so no old balls are ever skipped), any live broadcasts arriving are pushed into `buffer[]`. After streaming all missed rows (updating `lastSentSeq`), the hub drains `buffer[]`, skipping any message where `seq <= lastSentSeq`, emits `ready`, and flips to live mode. On the frontend, `useLiveFeed.ts` bootstraps with `?tail=1&limit=120` (so long-running matches always show the latest balls), keeps a `Set<number>` of seen `seq` values, and auto-fills any detected live sequence gap via `GET /api/matches/:id/balls?since=<lastSeq>`.

### 2. What stops two predictions from the same fan for one over?
Two layers: the UI disables the picker once submitted, **and** our Mongoose `Prediction` schema (`apps/api/src/models/Prediction.js`) enforces a unique compound index on `{ user_id: 1, match_id: 1, innings: 1, over: 1 }` (`uq_predictions_user_match_innings_over`). Concurrent requests trigger MongoDB duplicate-key error `11000`, which `submitPrediction()` translates to HTTP `409 Conflict`.

### 3. Why can "Ask the Match" never invent a number?
In `apps/api/src/ai/ask.js` and `stats.js`, the LLM is **never** asked to answer stats directly. It only classifies the question into one strict allowed intent (`topScorer`, `topWicketTaker`, `score`, `runRate`, `boundaries`, `lastOver`, `recentWickets`, or `unsupported`). Every number is queried directly from stored deliveries in the database, and out-of-scope or prompt-injection queries are refused cleanly.

### 4. What happens if the LLM is slow or down?
- Live ball broadcasting never waits on AI (`queueCommentary` runs inside `setImmediate` after `bus.publish`).
- `llmCall()` enforces `AI_TIMEOUT_MS` via `AbortController` and returns `null` on error.
- Commentary falls back to deterministic cricket templates (`fallbackLine`), moderation still runs the fast blocklist (`moderate.js`), and Ask the Match falls back to rule-based intent classification.

### 5. How is overs calculated when there is a wide or no-ball?
In `apps/api/src/matches/score.js`, wides and no-balls have `legal: false`. Runs and extras are added to the total, but `legalBalls` only increments on legal deliveries. Overs display as `Math.floor(legalBalls / 6) + '.' + (legalBalls % 6)`.

### 6. Where are auth and roles enforced?
Strictly on the server in `apps/api/src/auth/middleware.js`. Passwords are hashed with `bcrypt` (10 rounds). `signup()` always assigns role `'fan'`; admins are seeded exclusively via server environment variables (`scripts/seed.mjs`). `POST /api/matches/:id/simulate` chains `requireAuth` (`401`) then `requireRole('admin')` (`403`).

### 7. How would you scale to 1 million fans (G1 implemented)?
- **Pub/Sub:** `apps/api/src/ws/bus.js` connects to Redis Pub/Sub when `REDIS_URL` is set, fanning out every ball, commentary, chat, leaderboard, and summary event across all hub instances.
- **Leader Lock:** `apps/api/src/sim/leader.js` uses Redis `SET NX PX` + atomic Lua renew/release scripts so only **one** instance drives the simulator. If the leader crashes, its lock expires after 10 seconds and another instance seamlessly takes over.
- **Shared Rate Limiter:** `apps/api/src/chat/limit.js` uses Redis sorted sets (`ZREMRANGEBYSCORE` + `ZCARD` + `ZADD`) so the 5 messages / 10s limit is enforced globally across every instance.
- **Graceful Degradation:** If `REDIS_URL` is unset or Redis drops, the bus, leader lock, and rate limiter automatically fall back to local single-instance mode without crashing.

### 8. How do the Bonus features work without slowing down the live feed?
- **Wicket Push Alerts (`apps/api/src/push/`):** `notifyWicket()` runs inside `setImmediate` after `bus.publish()`, sending Web Push notifications to saved `PushSubscription` docs and auto-cleaning expired `404/410` endpoints.
- **Offline PWA (`apps/web/public/sw.js`):** Uses network-first caching for `/api/matches*` so fans who lose signal still see the latest cached scorecard snapshot.
- **Voice Ask (`AskBox.tsx`):** Uses the browser's Web Speech API (`en-IN`) to transcribe voice questions directly into the grounded `/api/matches/:id/ask` pipeline.
