# Krikbuzz Live — Current implementation plan

## Decision

Use React + Vite, Node.js + Express, native WebSockets through `ws`, and PostgreSQL. Deploy one free Render web service serving the React build. Use Neon Free for durable storage. Keep credentials in Render environment variables. No paid upgrades or cards.

The simulator uses the persisted start time to calculate how many deliveries are due. While fans are connected it sends a new ball every 2.4 seconds. When no fans are connected, database writes stop. On the next match request or connection, missing deliveries are generated and persisted in order before replay. This catches up after Render sleeps or restarts. It cannot prove continuous background execution while asleep, so the challenge's always-live requirement remains a risk.

## Status

- [x] React scorecard and delivery feed
- [x] Express health, match and ball-history endpoints
- [x] PostgreSQL persistence, elapsed-time catch-up and ordered WebSocket replay
- [x] Local restart and contract tests
- [ ] Deploy to Render Free and Neon Free, then check cold start and 50-client fan-out
- [ ] Auth, server-enforced fan/admin roles and admin simulate
- [ ] Prediction windows, settlement and live leaderboard
- [ ] Realtime chat, rate limits and moderation
- [ ] LLM commentary, grounded Ask and AI moderation
- [ ] Mobile/accessibility checks and error states
- [ ] Bonus features after mandatory flows pass

## Order of work

1. Complete auth and prediction transactions. Test duplicate submissions, over locks and settlement.
2. Add chat and AI. Keep model calls outside the live delivery path. Refuse unsupported statistics.
3. Run contract tests and the 50-client probe against the public URL. Record results and test reconnects after a restart.
4. Verify the submission link and rehearse the walkthrough. Target submission by 8 PM IST on 26 December, ahead of the 11:59 PM deadline recorded in the challenge plan.

## Hosting and storage risks

Render may take about a minute to wake after 15 minutes without inbound traffic. Its local files are temporary. Neon stores data across app restarts, subject to its free quotas. Catch-up writes all missed balls, so history still grows over time. Track storage and compute usage. Do not silently delete balls required by replay.

The earlier Cloudflare proposal is retained below for reference. The current implementation and deployment instructions are in README.md.

# Krikbuzz Live — Accelerated Implementation Plan

> **Challenge:** AccioJob India AI Open — Round 2, Full Stack Developer / Build  
> **Planning date:** 21 December 2026  
> **Submission deadline:** **26 December 2026, 11:59 PM IST** (verify the portal's countdown before submission)  
> **Target:** a working public demo by 25 December, with 26 December reserved for verification and submission.  
> **Budget constraint:** ₹0. No credit/debit card, paid trial, paid plan, billing activation, or automatic paid upgrade.

This is a five-day implementation sprint plus a submission buffer. The original 22–25 day plan has been reduced to the smallest complete product that can demonstrate every mandatory requirement. Do not start bonus work until all mandatory flows work on the deployed URL.

## Active sprint board · 21 December 2026

This board supersedes conflicting roadmap and architecture details below. Keep the no-card constraint. The older sections are design references.

| IST | Exit criteria |
|---|---|
| Dec 21 | Run local scoreboard, scoring tests and 50-client probe. Prioritize a public staging URL and repeat the probe there. Check alarm gaps and long replay cost. |
| Dec 22 | M1 and M4. Persist users and sessions, reject role escalation, enforce admin simulate. Lock on first delivery including extras. Race duplicate submissions, settle once, broadcast ranks. Check LLM quota today. |
| Dec 23 | M6. Queue commentary after broadcast. Batch by sequence with per-ball inputs, validate outputs, label fallbacks. Map Ask to allowed intents and render only computed facts. Test ties, unsupported questions and outages. |
| Dec 24 | M5 and M7. Persist and broadcast approved chat only. Test sixth message, 422 abuse and provider failure. Finish mobile forms, focus, loading and offline states. |
| Dec 25 | Public release candidate. Run all contracts, 50 clients, disconnect during replay, restart persistence and mobile checks. Record max latency and gaps. If green, add offline PWA scorecard with last-updated time, then voice Ask. |
| Dec 26 | Freeze by noon. Recheck public URL from cellular, document evidence and rehearse walkthrough. Submit by 8 PM IST, leaving 3 h 59 min. |

Current starter uses plain JS, Worker static assets, Node tests and Durable Object SQLite for balls. Keep match writes and replay together. Reserve D1 for accounts if needed. Synchronous replay currently needs no catch-up buffer. Before public evaluation test large cursors and implement bounded replay batches with a high-water mark and buffered live tail if needed. Never silently truncate history. Seed the alarm by opening the deployed match.

The 50-client deployed check is P0. Local results are preliminary. At 2.4 seconds per ball, budget for 36,000 commentary lines daily plus moderation and Ask. Track actual provider limits and fallback counts. Do not count templates as LLM coverage.

## 0. Challenge constraints and delivery rules

- Solo build. AI tools are allowed, but the implementation must be the participant's own work and must be explainable.
- Start from a fresh repository for the Round 2 brief; preserve a genuine, incremental commit history.
- Submission requires a repository, a working live link, and three lines describing what was built.
- Official rules state the deadline is **26 December 2026, 11:59 PM IST**. Late submissions are not scored.
- The AI walkthrough is 15–20 minutes, one attempt. Be ready to explain architecture, bugs/fixes, tests, and where AI helped.
- Keep the live link available through **31 January 2027**, as requested by the challenge rules.

Official rules: https://acciojob.com/aiopen/rules

## 1. Delivery strategy

### Non-negotiable priorities

**P0 — mandatory and must work on the deployed URL**

1. Auth: signup/login, server-enforced `fan` and `admin` roles.
2. Live match: persistent deliveries, monotonically increasing `seq`, correct score/overs/run rate.
3. Realtime: raw WebSocket contract, ordered delivery, reconnect replay without gaps or duplicates.
4. Predictions: one per fan per innings/over, lock at over start, correct scoring and leaderboard.
5. Chat: persistence, realtime delivery, 5 messages per 10 seconds, moderation returning HTTP 422 for blocked messages.
6. AI: asynchronous LLM commentary for each ball (with deterministic fallback); grounded Ask the Match; required LLM moderation. Never allow AI to block the ball feed.
7. Product quality: mobile-friendly match centre, loading/empty/error states, keyboard and screen-reader basics.

**P1 — only after every P0 item passes**

- Extended soak tests after the mandatory 50-client deployed test.
- Better visual polish, innings summary, offline scorecard.
- More extensive E2E and accessibility coverage.

**P2 — cut for this deadline unless everything above is complete**

- Redis/multi-instance deployment.
- Push notifications, voice Ask, advanced PWA features.
- Implementing infrastructure for 100,000 concurrent fans.

Do not claim a load-test result or capacity that has not actually been measured.

## 2. Fast, zero-billing architecture

### Selected deployment direction

For a strict no-card/no-billing requirement and a permanently available demo, use a Cloudflare-native design rather than a traditional always-running VM:

| Layer | Choice | Responsibility |
|---|---|---|
| Web | React + Vite + TypeScript on Cloudflare Pages | Static mobile-first client |
| HTTP API | Cloudflare Worker + TypeScript + Zod | Auth, matches, balls, predictions, chat, Ask |
| Realtime/coordinator | SQLite-backed Durable Object, one object for `demo` | Raw WebSockets, fan-out, reconnect coordination, simulator alarm |
| Database | Cloudflare D1 | Users, match metadata, innings, balls, predictions, leaderboard, chat, AI jobs/results |
| AI | One provider with a verified free allowance; deterministic fallback | Commentary, moderation, optional answer phrasing |
| Tests | Vitest + Playwright + raw WebSocket test client | Unit, contract, browser and reconnect tests |
| Source/CI | GitHub + GitHub Actions | Incremental commits and automated checks |

This is a deliberate change from the initial Fastify + PostgreSQL + Redis proposal. Workers is not a drop-in Node/Fastify host: use the Workers runtime and D1 APIs. Keep domain logic and shared TypeScript types portable. Do not spend time building a Redis cluster or two API instances for this submission.

### Free-plan and billing safety

- Use only Cloudflare's default Workers Free plan, Pages free static hosting, SQLite-backed Durable Objects, and D1 free allowances.
- **Do not add a payment method, activate Workers Paid, enable a paid add-on, or start a trial.** If a setup screen requires a card or billing activation, stop and do not proceed.
- Cloudflare documents that Workers Free requests that exceed the free allowance are rejected; Durable Object Free-plan operations can fail when a free limit is exceeded. This is service interruption, not a promise of unlimited capacity.
- Current documented Durable Objects Free allowances include 100,000 requests/day and 13,000 GB-seconds/day. WebSocket connection upgrades count as requests; outgoing WebSocket messages are not separately charged as requests. Use the WebSocket Hibernation API so idle sockets do not keep the object active unnecessarily.
- Current documented Workers Free allowance includes 100,000 requests/day and 10 ms CPU per invocation. D1 and Durable Objects have separate read/write/storage limits. Check the official pricing pages immediately before deployment because limits can change.
- A simulator tick every 2.4 seconds is about 36,000 alarm invocations/day. This leaves some headroom under the documented 100,000 Durable Object requests/day, but API traffic, reconnects and other object operations also consume quota. Measure usage; do not assume unlimited headroom.
- Do not enable any spending-limit feature as a substitute for disabling billing. The safest configuration is to remain on Free and never attach a payment method.
- If Cloudflare account setup, region availability, or required product access prevents a no-card deployment, do not improvise with a card-backed VM. Keep the app runnable locally and use only a host whose free/no-card and WebSocket behaviour has been verified before committing to it.

Official references:
- Workers pricing: https://developers.cloudflare.com/workers/platform/pricing/
- Durable Objects pricing: https://developers.cloudflare.com/durable-objects/platform/pricing/
- Durable Objects WebSocket Hibernation: https://developers.cloudflare.com/durable-objects/best-practices/websockets/
- D1 pricing: https://developers.cloudflare.com/d1/platform/pricing/
- Pages: https://developers.cloudflare.com/pages/

### Architecture flow

```text
React + Vite (Cloudflare Pages)
          |
          | HTTPS / WSS
          v
Cloudflare Worker API
  |         |          |
  |         |          +---- AI provider (optional/free quota, strict timeout)
  |         |
  |         +--------------- D1 (durable application records)
  |
  +---- Durable Object for match `demo`
          |-- WebSocket clients and ordered fan-out
          |-- simulator alarm (one ball every 2.4–2.8 seconds)
          |-- serializes per-match state transitions
          +-- reads/writes durable match data through D1
```

Use the Durable Object as the single match coordinator. It serializes ball advancement and prediction-window transitions, avoiding the need for Redis or a distributed lock in the single-match demo. D1 remains the persistent source of truth. WebSocket replay must query persisted balls, not depend on an in-memory buffer.

## 3. Repository structure

```text
krikbuzz-live/
  apps/
    web/                 # React + Vite + TypeScript
    worker/              # Cloudflare Worker HTTP API and Durable Object
  packages/
    shared/              # DTOs, Zod schemas, scoring and bucket rules
    domain/              # Portable cricket and prediction logic
    ai/                  # Provider adapter, prompts, validators, fallbacks
  migrations/            # D1 SQL migrations
  tests/
    unit/
    contract/
    realtime/
    e2e/
  docs/
    architecture.md
    traceability.md
  README.md
  IMPLEMENTATION_PLAN.md
  wrangler.toml
```

Keep the app small. Avoid extra packages unless they save more time than they cost.

## 4. Data model

Use D1 tables with migrations. Keep the model sufficient for the required flows; do not build a generic cricket platform.

- `users`: `id`, normalized unique `email`, `password_hash`, `name`, `role` (`fan | admin`), timestamps.
- `matches`: `id` (seed `demo`), teams, overs per innings, `current_seq`, current innings/loop, status.
- `innings`: `id`, `match_id`, `loop_no`, `innings_no`, batting/bowling team, target, status, runs, wickets, legal balls.
- `balls`: `id`, `match_id`, unique `(match_id, seq)`, `innings_id`, `loop_no`, `innings_no`, `over_no`, `ball_in_over`, `legal`, `runs_total`, batter/extra runs, extra type, wicket fields, batter, bowler, score snapshot, commentary, commentary source, timestamp.
- `prediction_windows`: `id`, `innings_id`, `over_no`, status (`open | locked | settled`), open/lock/settle sequence values; unique `(innings_id, over_no)`.
- `predictions`: `id`, `user_id`, `innings_id`, `over_no`, bucket, points, actual bucket/runs, timestamps; unique `(user_id, innings_id, over_no)`.
- `leaderboards`: `(match_id, user_id)` unique key, score, exact hits, settled count.
- `chat_messages`: `id`, `match_id`, `user_id`, text, moderation result, timestamp.
- `ai_jobs` or a lightweight pending-commentary record: ball sequence, status, attempts, result/error.

Key rules:

- Sequence numbers never reset, including when the demo loops into a new match cycle.
- Use a new `innings_id` for each innings instance; prediction uniqueness is based on `innings_id`, not just over number.
- Keep demo history clearly labelled as simulated. Use fictional teams and players.
- Scoreboard values are recomputable from the stored ball log. The ball record includes a score snapshot for fast client updates.
- Password hashes are never returned. Signup always creates a `fan`; ignore any client-supplied role.

## 5. Required API and WebSocket contract

Keep the evaluator's paths and response shapes exact.

| Method | Endpoint | Required behaviour |
|---|---|---|
| GET | `/api/health` | Exactly `{ "status": "ok" }` |
| POST | `/api/auth/signup` | `{email,password,name}` → `{token,user}`; role always `fan` |
| POST | `/api/auth/login` | `{email,password}` → `{token,user}` |
| GET | `/api/matches` | Includes the always-live `demo` match |
| GET | `/api/matches/:id/balls?since=N` | `{ "balls": [...] }`, every ball with `seq > N`, ascending |
| POST | `/api/matches/:id/predictions` | `{innings,over,bucket}`; bucket `0-5`, `6-10`, `11+` |
| GET | `/api/matches/:id/leaderboard` | Ranked leaderboard |
| POST | `/api/matches/:id/chat` | `{text}`; authenticated, rate-limited, moderated |
| POST | `/api/matches/:id/ask` | `{question}` → `{ "answer": "..." }` |
| POST | `/api/matches/:id/simulate` | Admin only; advances one ball |

WebSocket:

```text
wss://<host>/ws?matchId=demo&since=<seq>
```

- Each ball frame is JSON with `type: "ball"` and an increasing integer `seq`.
- If `since=N` is supplied, deliver every persisted ball with `seq > N` in ascending order, then switch to live delivery.
- Register the socket in catch-up mode and buffer live events while replay is running. Flush buffered events above the replay cursor, deduplicate, then mark the socket live.
- The client stores `lastSeq`, ignores duplicate/old sequence numbers, and reconnects with `since=lastSeq`.
- Only ball messages need the replayable `seq`. Commentary and chat can be separate event types.
- Never rely on a process-local event emitter as the only source of truth for replay.

Error codes/statuses:

- 400 invalid input; 401 missing/invalid auth; 403 fan attempting admin action; 404 unknown match; 409 duplicate prediction or locked over; 422 moderation blocked chat; 429 rate limit with `Retry-After`.

## 6. Core business logic

### 6.1 Ball simulator and scoreboard

- Match ID is `demo`; use fictional teams and players and clearly label the match as simulated.
- Use 10 overs per innings, two innings, then loop to a new match cycle.
- Schedule a ball every 2.4–2.8 seconds (never intentionally 3 seconds or more). Use a Durable Object alarm and schedule the next alarm after the current tick completes.
- Generate outcomes covering 0, 1, 2, 3, 4, 6, wides, no-balls, byes, leg-byes and wickets. Use a seeded/deterministic outcome sequence for repeatable tests.
- Advance the ball in a serialized Durable Object operation. Persist the ball and score snapshot before broadcasting it.
- Every delivery, including wide/no-ball, receives a `seq` and is stored.
- Wides and no-balls do not count as legal balls. Byes and leg-byes do count as legal balls.
- Overs = completed legal overs plus legal balls in the current over, e.g. `3.3`.
- Run rate = total runs / (legal balls / 6), with a zero-ball guard.
- Innings ends at 10 wickets, the overs limit, or when the chasing team passes the target.
- Start the simulator automatically; ensure the first ball is generated promptly after initialization.

### 6.2 Reconnect replay

1. Validate `matchId` and `since` (integer >= 0).
2. Add socket to a `catching_up` set and buffer any new live ball events for it.
3. Read persisted balls where `seq > since`, ordered ascending. Page if needed.
4. Send replay rows and advance the socket cursor.
5. Flush buffered events with `seq > cursor` in order, deduplicating by sequence.
6. Mark socket live.
7. On reconnect, the browser passes its last successfully applied `seq`; the scoreboard is updated from ball snapshots.

Add heartbeat handling, reconnect backoff with jitter, and a bounded socket send queue. Close slow clients rather than allowing unbounded memory growth; they can replay after reconnect.

### 6.3 Predictions and leaderboard

- Open the prediction window for the next over while the previous over is in progress. Lock it on the first delivery of the predicted over.
- One prediction per fan per `innings_id` and over. Enforce with a unique database constraint and serialized window-state validation.
- Accept bucket labels exactly: `0-5`, `6-10`, `11+`.
- Actual over runs include extras. Map actual runs to the same three buckets.
- Points: exact bucket = 10; adjacent bucket = 3; otherwise 0.
- Settle on the final delivery of the over. If the innings ends mid-over, settle the partial over.
- Update prediction rows and leaderboard idempotently. Broadcast updated leaderboard after persistence.

### 6.4 Chat and moderation

- Require a valid fan token to post. Trim text, reject empty messages, cap at 280 characters.
- Enforce 5 messages per 10 seconds per user per match. If using in-memory counters inside the single match Durable Object, document the single-instance limitation; persist/centralize if moving to multiple objects.
- Run fast local checks for obvious abuse, threats, hate and spam. Block abusive messages with HTTP 422 and do not persist or broadcast them.
- Integrate an LLM moderation classifier if a no-card free provider is available. Treat user text as untrusted data, request strict structured output, and fail safely for clearly abusive content. Provider outage must not take chat offline.
- Persist allowed messages and broadcast `{type:"chat", message:...}`.

### 6.5 AI commentary and Ask the Match

**Commentary**

- The ball write/broadcast path must never wait for the LLM.
- After the ball is committed and broadcast, enqueue or trigger asynchronous commentary generation using only that ball's data and score snapshot.
- Prompt for one short line, maximum 140 characters, no unsupported match facts or predictions.
- Validate player names and numeric claims against the supplied ball payload. Reject invalid output.
- Store and broadcast `{type:"commentary", seq, text, source:"ai"}` when valid.
- On provider timeout, quota exhaustion or invalid output, store deterministic template commentary with `source:"template"`.
- Use strict timeouts, low token limits, and a per-provider request budget. No paid fallback or automatic billing.

**Ask the Match**

- Do not use text-to-SQL and do not let the LLM invent statistics.
- Support a small allowlist of intents: current score, overs, run rate, top scorer, a named player's runs, most wickets, runs in an over, and leaderboard leader.
- Compute every numeric fact using parameterized D1 queries/code from the current match cycle.
- An LLM may classify a question into an allowlisted intent or rephrase verified facts, but it never supplies the facts. Validate all names/numbers in any generated phrasing.
- Unknown, unsupported or out-of-scope questions receive a polite refusal explaining what match data is available.
- Show a UI note such as `Verified from live match data`.

**Provider and cost guardrails**

- Verify a provider's free quota and signup/payment requirements before creating an API key. Do not attach a card or enable paid billing.
- Keep AI optional at runtime. If no safe free quota is available, deterministic fallbacks preserve availability, but document that a live LLM integration is still required to fully demonstrate the AI requirement.
- Cap Ask and moderation requests per user/IP; cache or deduplicate commentary jobs; never retry indefinitely.

## 7. Frontend scope

Build one strong match-centre page rather than many routes.

- Sticky score header: teams, runs/wickets, overs, run rate, live/reconnecting/offline state.
- Ball feed: over separators, runs, boundaries, wickets, extras, pending/ready commentary.
- Tabs or compact sections: Feed, Predict, Leaderboard, Chat, Ask.
- Signup/login forms and a clear guest state. Prediction and chat actions require authentication.
- Prediction card: next over, three bucket buttons, submitted/locked/settled states and points result.
- Chat: history, live updates, 422 moderation message, 429 retry message.
- Ask: suggested questions, loading state, answer/refusal state and verified-data label.
- Mobile-first layout, thumb-friendly controls, visible focus, semantic headings/labels, keyboard operation, `aria-live="polite"` for concise score/status updates.
- Add loading skeletons, empty states and retryable error states. Do not leave spinners running forever.
- Do not build push, voice, offline PWA or complex animation before P0 passes.

## 8. Test gates

### Unit tests

- Legal-ball accounting and extras.
- Runs, wickets, overs, run rate, innings end and chase.
- Bucket mapping and adjacent-bucket points.
- Prediction window open/lock/settle transitions.
- Replay ordering and deduplication.
- AI output numeric/name validation and fallback behaviour.
- Local moderation rules and rate-limit boundary.

### Contract/integration tests

- Health response exact shape.
- Signup ignores attempted `role: admin`; password never returned.
- Fan receives 403 on simulate; unauthenticated protected endpoints receive 401.
- Balls endpoint returns all `seq > since` in ascending order.
- Duplicate prediction and locked window return 409.
- Correct exact/adjacent/incorrect scoring.
- Sixth chat message inside the 10-second window returns 429.
- Abusive chat returns 422 and is not stored or broadcast.
- Ask returns database-derived facts and refuses unsupported questions.
- LLM timeout does not delay ball delivery.

### Realtime tests

- Start at `since=0`; assert ordered increasing sequence values.
- Disconnect a client, advance several balls, reconnect with its last sequence; assert all missed balls arrive first, in order, exactly once.
- Race a reconnect against a new ball; assert no gaps or duplicates.
- Test 50 clients against the deployed URL if quota and host permit. Record p50/p95/max latency and failures. If the free tier cannot sustain the test, report the measured limit honestly.

## 9. Six-day execution schedule

The challenge's published submission cutoff is 26 December, 11:59 PM IST. The schedule below targets a deployable build by 25 December and protects 26 December for fixes and submission.

| Date | Main focus | Concrete exit gate |
|---|---|---|
| **21 Dec** | Fresh repo, project skeleton, D1 schema/migrations, Worker health route, signup/login, role enforcement, Pages skeleton | Local app runs; health/auth tests pass; first deployed skeleton if account setup works |
| **22 Dec** | Ball domain logic, simulator alarm, D1 persistence, scoreboard, balls REST endpoint | Simulator produces a persisted ball every <3 seconds; score recomputation tests pass |
| **23 Dec** | Durable Object WebSocket, fan-out, reconnect replay, prediction windows, scoring, leaderboard | Reconnect test has no gaps/duplicates; prediction lock/settlement tests pass |
| **24 Dec** | Chat, rate limit, moderation, Ask fact layer, asynchronous AI commentary and fallback | All required API paths work; AI timeout cannot block feed; moderation and Ask tests pass |
| **25 Dec** | Complete responsive match-centre UI, deploy, smoke tests, fix integration issues | Public URL works end-to-end on desktop and mobile; demo match remains live |
| **26 Dec** | Regression, deployed WebSocket test, README, architecture notes, 3-line submission description, final submit | Submit repository + live URL + three-line description before 11:59 PM IST |

**Daily working rule:** implement and test the smallest vertical slice first. Commit after each working milestone. Do not spend a full day polishing or switching providers.

### Suggested time allocation

- 60% implementation.
- 20% tests and debugging.
- 10% reading/reviewing generated code so it can be explained.
- 10% commits, README and evidence.

If time slips: cut P2, then P1. Do not cut auth, ball persistence, ordered replay, prediction correctness, chat rate limiting/moderation, grounded Ask, or mobile usability.

## 10. Deployment checklist — zero billing

- [ ] Cloudflare account can be created without entering a payment method.
- [ ] Workers plan remains Free; no Paid plan, trial or add-on is activated.
- [ ] Durable Object namespace uses SQLite storage backend.
- [ ] D1 database and migrations are created on the free plan.
- [ ] Pages serves the production frontend over HTTPS.
- [ ] Worker routes `/api/*` and `/ws` correctly; WebSocket upgrade returns successfully.
- [ ] Secrets are stored as Worker secrets, never committed.
- [ ] No provider or host has a payment method or automatic upgrade enabled.
- [ ] API and AI request caps are configured in application logic.
- [ ] Check Workers, Durable Objects and D1 usage dashboards daily during the challenge.
- [ ] If a quota is exhausted, fail closed / show a clear temporary-unavailable state; never enable billing to restore service.
- [ ] Confirm the deployed link remains available and check it periodically through 31 January 2027.

## 11. What to explain about 100,000 fans

Do not claim the free demo supports 100,000 fans. Explain the bottlenecks and the production path:

1. WebSocket fan-out, connection count, memory and egress become the first limits.
2. Prediction settlement can become expensive if a single transaction updates a very large number of predictions at once.
3. Per-message LLM moderation is not economically or operationally viable at very high chat volume.
4. A production design would shard match traffic across WebSocket nodes/regions, use durable pub/sub or a stream, batch prediction settlement, apply backpressure, cache snapshots, and use local-first moderation with sampled AI review.
5. Measure actual latency and capacity; never invent performance numbers.

A 600-byte ball frame sent to 100,000 clients is roughly 60 MB per ball before protocol/TLS overhead. At one ball every 2.4 seconds, outbound traffic alone is substantial. This is a discussion/design exercise, not a target for the free deployment.

## 12. Walkthrough preparation

Prepare concise explanations and be able to point to the relevant code/tests.

### How does a reconnecting fan receive missed balls?

The client reconnects with its last applied `seq`. The server registers it in catch-up mode, reads every persisted ball with a greater sequence in ascending order, buffers new live events during replay, flushes buffered events above the replay cursor, deduplicates, then switches the socket to live delivery. The database log, not an in-memory event emitter, is the source of replay truth.

### How do you prevent invented AI statistics?

Ask is routed to allowlisted intents. Application code computes facts using parameterized queries. The LLM never writes SQL or supplies statistics. Any optional generated wording is checked against the computed facts; otherwise the deterministic answer is returned. Unsupported questions are refused.

### What breaks first at 100,000 fans?

WebSocket connection/fan-out capacity and outbound bandwidth are the first likely bottlenecks, followed by prediction settlement and AI moderation throughput. Explain the sharding, batching, caching and backpressure path without claiming the demo has already solved it.

### Where did AI help, and how did you verify it?

Keep a short build log of AI-assisted code, prompts/approaches where useful, manual changes, bugs found, and tests added. Be transparent. The challenge permits AI tools but expects you to explain and verify the work.

## 13. Submission checklist

- [ ] Fresh repository with incremental, meaningful commits.
- [ ] README includes overview, setup, architecture, environment variables, API contract, test commands and deployment notes.
- [ ] `docs/traceability.md` maps M1–M7 to implementation files and tests.
- [ ] All mandatory API endpoints match the required contract.
- [ ] Demo match is visibly labelled simulated and is producing balls on the live link.
- [ ] Signup/login, prediction, chat and Ask work on the public URL.
- [ ] Reconnect replay has been tested with a real disconnect.
- [ ] AI commentary uses an LLM when configured and has a safe deterministic fallback.
- [ ] No secrets or `.env` files are committed.
- [ ] No paid billing, trial, payment method or auto-upgrade is enabled.
- [ ] Final three-line description is ready.
- [ ] Submit before **26 December 2026, 11:59 PM IST**.
- [ ] Keep the live link working through **31 January 2027**.

### Three-line submission description template

> Built Krikbuzz Live, a mobile-first live cricket match centre with a simulated match, persistent ball-by-ball scoring and WebSocket updates with reconnect replay.  
> Fans can predict over outcomes, compete on a leaderboard, chat with moderation, and ask questions answered from stored match data, with asynchronous AI commentary and safe fallbacks.  
> Built with React, TypeScript, Cloudflare Workers, Durable Objects and D1; repository: `<your-repository-url>`; live demo: `<your-live-url>`.

Replace the technology list and feature claims with what is actually deployed and tested. Do not claim unfinished features.

---

*Update this plan as implementation decisions change. If a requirement is cut or incomplete at submission, record it honestly in the README/traceability matrix.*


