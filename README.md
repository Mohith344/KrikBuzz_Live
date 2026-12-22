# Krikbuzz Live

A mobile-first cricket match centre. The current implementation includes the simulated scorecard, persistent delivery history and ordered WebSocket replay. Fans can sign up, predict next-over runs and follow the leaderboard. Chat and AI remain on the sprint board.

## Run locally

Use Node 24.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open http://127.0.0.1:8787. On macOS or Linux use `npm` in place of `npm.cmd`. Local development uses embedded PostgreSQL via PGlite in `.data/pg`. Set `DATABASE_URL` to use a separate PostgreSQL database instead. Keep connection strings private.

```powershell
npm.cmd test
npm.cmd run probe
```

Run the probe in a second terminal while the app is running. It checks 50 sockets and reconnect replay. To test a deployed instance, pass its HTTPS URL after `--`.

## Deployment

The selected approach is one Render Free web service serving both React and Express, with Neon PostgreSQL for durable data. `render.yaml` contains the service settings. Create a Neon free project, connect the Git repository to Render, select the free plan and set `DATABASE_URL` to the Neon connection string. Do not commit secrets or enable paid plans. Render sets `PORT`; the server binds to it. The production build serves `dist`.

Render Free can sleep after 15 minutes without inbound traffic and may take about a minute to wake. Its filesystem is temporary. The simulator uses the persisted start time to generate missing deliveries in batches on wake, then broadcasts live. This simulates elapsed time and does not run while the service is asleep. A strict continuous-background test may therefore fail. Neon also has free storage and compute quotas. Monitor both providers.

## API and replay

- `POST /api/auth/signup` with name, email and password (8–256 characters), or `POST /api/auth/login` with email and password. Send the returned token as `Authorization: Bearer <token>`. Sessions expire after seven days. Use `POST /api/auth/logout` to revoke the current token.
- `GET /api/matches/demo/predictions` returns your 12 most recent picks. POST to the same path with innings, over, bucket (0-5, 6-10 or 11+) and optionally loop. Picks lock on the first delivery, including extras. Exact picks earn 10 points, adjacent picks earn 3 and others earn 0.
- `GET /api/matches/demo/leaderboard` returns the top 50 fans with settled picks across all loops.
- `POST /api/matches/demo/simulate` requires an admin token. Each forced delivery restarts the interval. Only promote a verified operator through a trusted database console with `UPDATE fans SET role='admin' WHERE id=<verified_id>`. Signup always creates a fan.
- `GET /api/health`
- `GET /api/matches`
- `GET /api/matches/demo/balls?since=123`
- `WS /ws?matchId=demo&since=123`

Each ball has an increasing sequence number and a timestamp derived from the stored match start. The server replays persisted balls in order, then joins the live broadcast when the cursor is current. The client reconnects from its last applied sequence. PostgreSQL transactions serialize simulator writes. One Render instance is intended for this demo, so cross-instance fan-out is not supported.

## Checks and limitations

`npm run build` builds the React client. Set `NODE_ENV=production` and `DATABASE_URL` for the hosted server. There is no automatic history pruning. Long periods of sleep can cause a large catch-up batch and storage growth. The previous Cloudflare local data remains in `.wrangler` and is not imported into PostgreSQL.
