# Krikbuzz Live — Implementation Plan

## Goal and constraints

Build a mobile-first cricket match centre for the Full Stack Developer challenge. Prioritize the mandatory API contract, live delivery reliability and a walkthrough we can explain.

- Submission deadline recorded in the challenge plan is **26 December 2026, 11:59 PM IST**. Verify the portal countdown before submitting.
- Target a public release candidate by 25 December and submit by 8 PM IST on 26 December.
- Budget is ₹0. Use free plans without a card, paid trial or automatic upgrade.
- Keep the public link available through 31 January 2027 as recorded in the challenge plan.
- Preserve incremental Git commits and explain the code, tests, bugs and AI assistance in the walkthrough.
- Challenge rules are linked at [AccioJob AI Open](https://acciojob.com/aiopen/rules).

## Chosen stack and hosting

| Layer | Choice |
|---|---|
| Web client | React + Vite, CSS, mobile-first layout |
| API | Node.js 24 + Express |
| Realtime | Native WebSocket protocol using `ws` |
| Database | PostgreSQL on Neon Free for deployment |
| Local database | PGlite with persistent files in `.data/pg` |
| Hosting | One Render Free web service serving the React build and Express API |
| Tests | Node test runner, HTTP and WebSocket probes |
| AI | A no-card free LLM provider after checking its quota and terms |

Render serves both frontend and backend on the same origin. Vercel, Cloudflare Workers, Wrangler and Redis are outside the selected deployment. Keep one Render instance for the demo because the current socket hub is process-local.

## Current status

- [x] React scorecard and recent deliveries
- [x] Express health, matches and ball-history endpoints
- [x] PostgreSQL persistence and time-based simulator catch-up
- [x] Ordered WebSocket replay and live fan-out
- [x] Local database restart and API tests
- [x] Local 50-client probe passed for four balls, with 34 ms maximum measured delay in the recorded run
- [x] Deploy Render + Neon and test the public URL
- [x] Signup, login, roles and admin-only simulate
- [x] Prediction windows, scoring and leaderboard
- [x] Realtime chat, rate limits and moderation with mocked Gemini tests
- [x] Source-labelled commentary and grounded Ask the Match
- [ ] Verify live Gemini moderation, commentary and Ask with a free-tier key
- [ ] Complete mobile UI, accessibility and error states for all flows
- [ ] Run deployed regression and prepare submission evidence

## Architecture and data flow

1. Express serves the Vite production build from `dist` and handles `/api/*`.
2. The same HTTP server upgrades `/ws` connections through `ws`.
3. PostgreSQL stores the match clock and each delivery with a unique increasing `seq`.
4. A single Node process coordinates live broadcasts. PostgreSQL transactions and an advisory lock serialize simulator writes.
5. A reconnecting client sends its last applied sequence. The server reads stored deliveries in order, then joins the live hub when the replay cursor reaches the current sequence. The client ignores duplicates and reconnects on gaps.
6. Add authentication, predictions, chat and AI results to PostgreSQL. Keep model calls outside the delivery broadcast path.

## Simulation and hosting tradeoffs

The chosen simulator uses a persisted start time and a 2.4-second interval. When fans are connected, the server persists and broadcasts due balls. When no fans are connected, it stops writing. A match request or connection generates and stores missed balls in batches before replay.

Render Free can spin down after 15 minutes without inbound traffic and may take about a minute to wake. Its filesystem is temporary, so production must use `DATABASE_URL` for Neon. The server refuses to start in production without it.

The simulator does not execute while Render is asleep. The challenge explicitly asks for an always-live loop, so a strict background-execution check may fail. Catch-up can also delay the first request after a long idle period. Measure both on the public deployment.

At 2.4 seconds per ball, a full day represents about 36,000 deliveries. On-demand catch-up postpones writes and still materializes missed deliveries later. Monitor Neon storage, compute and transfer quotas. Measure actual row size and long catch-up time. If storage becomes a concern, use compact persisted ball fields and checkpoints while preserving complete ordered replay. Never silently discard required history.

## Required API contract

| Method | Path | Behaviour |
|---|---|---|
| GET | `/api/health` | Return `{"status":"ok"}` |
| POST | `/api/auth/signup` | Accept `{email,password,name}`, return `{token,user}` |
| POST | `/api/auth/login` | Accept `{email,password}`, return `{token,user}` |
| GET | `/api/matches` | Include the `demo` match |
| GET | `/api/matches/:id/balls?since=N` | Return `{"balls":[...]}` for every sequence greater than N |
| POST | `/api/matches/:id/predictions` | Accept `{innings,over,bucket}` for an open window |
| GET | `/api/matches/:id/leaderboard` | Return fans ranked by points |
| POST | `/api/matches/:id/chat` | Accept `{text}` after auth, rate limiting and moderation |
| POST | `/api/matches/:id/ask` | Accept `{question}`, return `{"answer":"..."}` |
| POST | `/api/matches/:id/simulate` | Advance a ball for an authenticated admin only |
| WS | `/ws?matchId=demo&since=N` | Send ordered missed balls, then live frames with `type: "ball"` and integer `seq` |

Protected routes use `Authorization: Bearer <token>`. Validate input and return clear errors for invalid input, missing auth, forbidden roles, unknown matches, locked or duplicate predictions, blocked chat and rate limits. Use HTTP 422 for blocked chat and 429 for rate limits.

## Data and feature work

### Auth and roles

- Store normalized unique emails, names, password hashes and server-controlled roles.
- Use a slow password hash such as Node's scrypt with a random salt. Never return hashes.
- Issue random bearer tokens and store only their hashes with an expiry. Rate-limit signup and login.
- Signup always creates a fan. Provision admins through a controlled server-side process.
- Test role escalation, invalid credentials, expired tokens and fan access to simulate.

### Scoring and predictions

- Keep `seq` increasing across innings and loops. Store every delivery, including extras.
- Count legal balls for overs. Handle wickets, run rate, targets and innings completion.
- Give each loop and innings an unambiguous identity. Enforce one prediction per user, innings instance and over with a unique constraint.
- Open the next over for predictions and lock it on its first delivery, including a wide or no-ball. Validate the current window after catch-up.
- Accept `0-5`, `6-10` or `11+`. Award 10 points for the exact bucket, 3 for an adjacent bucket and 0 otherwise. Include extras in over totals.
- Settle completed or innings-ending partial overs exactly once. Coordinate window changes, score updates and prediction inserts in PostgreSQL transactions.
- Define how an admin's forced ball advances the persisted clock so the next scheduled ball cannot duplicate or stall.

### Chat

- Authenticate posts, trim text and enforce a length limit.
- Enforce five messages per user per match in ten seconds. Make the limit safe for concurrent requests.
- Moderate before saving or broadcasting. Return 422 for blocked abuse and 429 for rate limits.
- Use a local safety check plus an LLM classifier. Treat message text as untrusted input and define a safe fallback when the provider fails.
- Persist approved messages and broadcast a separate chat event. Add a history endpoint for reconnecting clients.

### AI commentary and Ask

- Generate one short commentary line per ball from that ball's stored data. Run model calls after persistence and broadcast so a slow provider cannot block scoring.
- Store commentary with its ball sequence and source. Validate names and numbers. Use a clearly labelled deterministic fallback on timeout, invalid output or quota exhaustion.
- Budget provider requests and bound retries. Large catch-up batches may exceed free LLM quotas, so track fallback coverage honestly.
- Route Ask to supported intents such as score, overs, run rate and top scorer. Compute facts in application code or parameterized SQL.
- Let the model classify or phrase verified facts only. Refuse unsupported questions. Test ties, absent data and model outages.

### React interface

- Show score, overs, run rate, live/reconnecting status and recent deliveries.
- Add signup/login, next-over predictions, leaderboard, chat and Ask.
- Show loading, empty, offline, locked and error states. Use labelled controls, visible focus and keyboard navigation.
- Keep the simulated-match label visible. Verify a narrow mobile viewport and avoid announcing every changing score to screen readers.

## Verification gates

- Run `npm.cmd test` and `npm.cmd run build` on Windows. Use `npm` on other systems.
- Run `npm.cmd run dev` and open http://127.0.0.1:8787. Run `npm.cmd run probe` in a second terminal.
- Add tests for extras, innings boundaries, prediction locks, duplicate races, settlement, auth, chat limits and AI fallbacks.
- Test disconnects during replay, restart recovery and no gaps or duplicates when live balls arrive.
- Run the 50-client probe against the public HTTPS URL. Record latency, failures and the cold-start time. A short local sample cannot establish sustained performance.
- Check persistence by restarting the web service and confirming users, predictions, chat and ball history remain available.

## Sprint schedule

| Date | Exit criteria |
|---|---|
| 21 Dec | Local React/Express scorecard, PostgreSQL catch-up and replay tests. Prepare free hosting. |
| 22 Dec | Auth and prediction transactions pass role, lock and duplicate tests. Check AI provider access. |
| 23 Dec | Chat moderation, rate limiting, grounded Ask and asynchronous commentary work. |
| 24 Dec | Complete mobile forms and live updates. Test failures and restart recovery. |
| 25 Dec | Public release candidate on Render + Neon. Run all contract tests and the deployed 50-client probe. Fix cold-start or quota issues. |
| 26 Dec | Freeze features, verify the public URL and README, rehearse the walkthrough and submit before the deadline. |

After mandatory flows pass, consider an innings summary or offline scorecard. Push, voice and Redis are optional and depend on remaining time.

## Deployment checklist

- [ ] Create a Neon Free project and a Render Free web service without adding a payment method.
- [ ] Connect the repository and use `render.yaml`. Build with `npm ci --include=dev && npm run build` and start with `npm start`.
- [ ] Set `NODE_ENV=production` and `DATABASE_URL` in Render. Add the chosen AI key as a secret environment variable when available.
- [ ] Verify HTTPS, WSS, database persistence and the public match after a cold start.
- [ ] Review Render and Neon usage. If a quota is reached, investigate and report the outage without activating billing.
- [ ] Keep secrets out of Git and check the public link through 31 January 2027.

## Walkthrough and submission

- Explain replay from the persisted sequence and why a reconnect joins live only after catching up.
- Explain how allowlisted queries and validation keep AI from inventing numbers.
- At 100,000 fans, assess WebSocket memory and outbound bandwidth first. Explain sharded hubs, a shared event stream, backpressure and batched settlement as future work.
- Record AI assistance, verification and known limitations.
- Submit the repository, live URL and three accurate lines describing the implemented features. Include only features tested on the public deployment.


