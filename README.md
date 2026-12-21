# Krikbuzz Live

Use Node 24. Run `npm ci`, then `npm run dev`. Open http://127.0.0.1:8787 to start the demo. In another terminal run `npm test` and `npm run probe`. On Windows use npm.cmd if PowerShell blocks npm.ps1.

The first match request starts a recurring 2.4 s alarm. One SQLite-backed Durable Object owns the demo. Each delivery stores a complete snapshot. A reconnect reads seq > cursor in ascending order synchronously in the same object that broadcasts live balls. The client ignores duplicates and reconnects on gaps. The initial page requests only the latest 12 events. Local data lives in .wrangler.

The probe compares four events across 50 sockets and checks a disconnected observer against HTTP history. Run `npm run probe -- https://YOUR-HOST` on a synchronized clock for a deployment smoke test. This short sample cannot establish sustained latency.

Implemented GET /api/health, /api/matches, /api/matches/demo/balls?since=N and /ws?matchId=demo&since=N. The simulator uses simplified outcomes including single-run extras. No auth, admin endpoint, prediction persistence, chat or AI yet. See IMPLEMENTATION_PLAN_forChallenge.md for milestones.
