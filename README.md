# Krikbuzz Live

A mobile-first match centre for a simulated T20 fixture between the Mumbai Kites and Delhi Stars. Follow each delivery live, call the next over, and see how your picks compare with other fans.

**[Open the live match](https://krikbuzz-live-vkwx.onrender.com/)** · [Illustrated feature guide](docs/features.md) · [Evaluation monitoring plan](EVALUATION_MONITORING_PLAN.md)

![Live match centre with the scorecard, current over, prediction form, commentary and leaderboard](docs/screenshots/match-centre.png)

## Try the features

| Feature | What to try |
|---|---|
| Live score and replay | Watch the score, wickets, overs and run rate. Select a previous over in **Ball by ball** to read its commentary while the scorecard keeps updating. |
| Fan predictions | Sign in and pick **0–5**, **6–10**, or **11+** runs for the next over. The first delivery locks the pick, including a wide or no-ball. |
| Results and rankings | An exact prediction earns **10 points**, an adjacent range earns **3**, and a miss earns **0**. Scoring picks show an in-app notification with the over and points. **View rankings** opens the leaderboard, with gold, silver and bronze circles for the top three. |
| Chat and Ask | Post in the moderated match room, or ask about the current innings. Ask answers include the delivery sequence and the answer source. |
| Admin tools | The shield identifies an admin session. An admin can simulate the next ball and inspect database size, ball-history size, connected WebSockets and sockets caught up to the live feed. |

## Run locally

Use Node 24.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open http://127.0.0.1:8787. On macOS or Linux use `npm` in place of `npm.cmd`. Local development uses embedded PostgreSQL via PGlite in `.data/pg`. Set `DATABASE_URL` to use a separate PostgreSQL database instead. Keep connection strings private.

The default local setup runs with no external accounts. Sign up through **Sign in → New fan? Create account** to try predictions, chat and Ask.

## Verify a build

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run probe
```

Tests use isolated databases. Run the probe in a second terminal while the app is running. It checks delivery to 50 sockets, the one-second latency threshold and reconnect replay against HTTP history. For a 30-ball sample on the deployed instance, run `npm.cmd run probe -- https://krikbuzz-live-vkwx.onrender.com 30`.

## How the app fits together

| Component | Responsibility |
|---|---|
| [React client](src/client.jsx) | Renders the scorecard, submits fan actions and resumes a socket from the last applied sequence. |
| [Express and WebSocket server](src/index.js) | Serves the built client, authenticates protected routes and coordinates replay and live broadcasts. |
| [Match store](src/store.js) and [cricket rules](src/domain.js) | Advance the persisted clock, record deliveries and settle predictions once per completed over or innings-ending partial over. |
| [Accounts](src/accounts.js) and [chat](src/chat.js) | Store fans, expiring sessions, picks and approved messages. Roles come from the database. |
| [Commentary](src/commentary.js) and [Ask](src/match-insights.js) | Validate commentary and build answers from recorded match facts. |

## Deployment

The selected approach is one Render Free web service serving both React and Express, with Neon PostgreSQL for durable data. `render.yaml` contains the service settings. Create a Neon free project, connect the Git repository to Render, select the free plan and set `DATABASE_URL` to the Neon connection string. Do not commit secrets or enable paid plans. Render sets `PORT`; the server binds to it. The production build serves `dist`.

Render Free can sleep after 15 minutes without inbound traffic and may take about a minute to wake. Its filesystem is temporary. The simulator uses the persisted start time to generate missing deliveries in batches on wake, then broadcasts live. This simulates elapsed time and does not run while the service is asleep. A strict continuous-background test may therefore fail. Neon also has free storage and compute quotas. Monitor both providers.

## API and replay

- `POST /api/auth/signup` with name, email and password (8–256 characters), or `POST /api/auth/login` with email and password. Send the returned token as `Authorization: Bearer <token>`. Sessions expire after seven days. Use `POST /api/auth/logout` to revoke the current token.
- `GET /api/matches/demo/predictions` returns your 12 most recent picks. POST to the same path with innings, over, bucket (0-5, 6-10 or 11+) and optionally loop. Picks lock on the first delivery, including extras. Exact picks earn 10 points, adjacent picks earn 3 and others earn 0.
- `GET /api/matches/demo/leaderboard` returns the top 50 fans with settled picks across all loops.
- `GET /api/matches/demo/admin/status` requires an admin token. It returns a snapshot with `storage.database` and `storage.history` as human-readable sizes, plus `connections` and `live` as socket counts. The database size covers the connected app database. Neon reports usage across the branch separately.
- `POST /api/matches/demo/simulate` requires an admin token. Each forced delivery restarts the interval. Only promote a verified operator through a trusted database console with `UPDATE fans SET role='admin' WHERE id=<verified_id>`. Signup always creates a fan.
- `GET /api/health`
- `GET /api/time` returns uncached `serverMs` for the latency probe.
- `GET /api/matches`
- `GET /api/matches/demo/balls?since=123`
- `WS /ws?matchId=demo&since=123`

Each ball has an increasing sequence number and a timestamp derived from the stored match start. The server replays persisted balls in order, then joins the live broadcast when the cursor is current. The client reconnects from its last applied sequence. PostgreSQL transactions serialize simulator writes. One Render instance is intended for this demo, so cross-instance fan-out is not supported.

## Match chat and Gemini

- GET `/api/matches/demo/chat` returns 50 recent messages newest first and the configured moderation mode. Authenticated POST accepts `{"text":"Nice shot!"}` up to 280 characters. Five attempts per fan per ten seconds on one server. Approved messages appear on the match socket as `chat` events. Reopening the room reloads history.
- Authenticated POST `/api/matches/demo/ask` accepts `{"question":"Top scorer?"}` up to 240 characters. The server recognizes score, overs, target, current run rate, top scorer and last ball by keyword. Answers include the ball sequence and source. Only verified phrases go to the model for arrangement.
- GET `/api/matches/demo/overs` returns the current over and up to two preceding overs in newest-first order, including extras and partial overs from this match only. The previous match result is returned separately as `previous`. The browser starts its socket from the newest returned sequence. Select an over under **Ball by ball** to review it in chronological order. **Back to live** restores the current over. Scroll the fixed-height feed to hold your reading position and choose **Latest** to catch up. Predictions and the scorecard stay live throughout. A new match resets the feed and any pinned replay.
- The simulator schedules deliveries every 2.4 seconds. The first ball of the next match is scheduled 3 seconds after the final ball. This interval is persisted in the simulation clock and included during catch-up. Both XIs are fictional. Earlier numbered batters resolve to the same batting positions for replay and scoring.
- With viewers connected, Gemini prepares calls for 24 deterministic outcomes at a time on the server. Future outcomes stay private. No model call blocks delivery. Each committed ball includes one commentary line. The server checks the sequence, outcome, vocabulary and batter placeholder before inserting the real display name. **Gemini** indicates a validated line for that delivery. **Gemini · reused** indicates a previously validated call for the same outcome. **Local** indicates a hand-written fallback when no validated line is available. Cold starts, catch-up, model errors and free quotas mean fresh AI text for every delivery is not guaranteed.

Set the server-only `GEMINI_API_KEY` in Render Environment to enable the [OpenAI-compatible Gemini endpoint](https://ai.google.dev/gemini-api/docs/openai). Optional `GEMINI_MODEL` defaults to `gemini-3.1-flash-lite`. For local development use an ignored .env file and `node --env-file=.env src/index.js --dev`. Never use a VITE_ prefix for secrets. Use an unbilled project and check [pricing](https://ai.google.dev/gemini-api/docs/pricing) and [terms](https://ai.google.dev/gemini-api/terms) before enabling. Chat is public. All posts pass a local filter. With Gemini configured, longer messages (over 100 normalized code points) and flagged short messages go to Gemini for review. Ordinary short reactions stay local. Do not include personal or confidential information.

Without a key, moderation uses local checks. When Gemini is configured and a message is routed for review, a missing or invalid verdict prevents posting (503). Blocked messages return 422. The shared model budget allows 8 attempts per minute and 200 per rolling day per process, with background calls cut off at 3 and 120 respectively. Counters reset on restart. Provider quotas can differ. Interactive attempts time out after 3.5 seconds and background commentary batches after 15 seconds.

## Checks and limitations

`npm run build` builds the React client. Set `NODE_ENV=production` and `DATABASE_URL` for the hosted server. There is no automatic history pruning. Long periods of sleep can cause a large catch-up batch and storage growth. The previous Cloudflare local data remains in `.wrangler` and is not imported into PostgreSQL.
