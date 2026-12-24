# Keeping Krikbuzz Live ready for evaluation

**24 December 2026 · Proposed for setup on 25 December · Budget ₹0**

The judges will use the existing Render URL for the match centre, API and WebSocket tests. We plan to run an external uptime check every five minutes during evaluation. It will send traffic while the developer’s laptop is off and alert the project owner if the match API becomes unavailable.

## Why monitor the match endpoint?

During a previous incident, the homepage, health endpoint and match endpoint all returned HTTP 502. They later recovered and the socket delivered consecutive balls. The cause of that incident is still unknown. Render documents idle spin-down after 15 minutes without inbound traffic and a wake time of about a minute. Five-minute checks leave room for one missed check before reaching that threshold. Persistent 502s warrant investigation in Render Events and runtime logs. [Render free services](https://render.com/docs/free) · [Render troubleshooting](https://render.com/docs/troubleshooting-deploys#502-bad-gateway)

Each check will call the same public match route used by the app. Its handler advances overdue deliveries and reads the latest snapshot from PostgreSQL. The health route only returns the process status. Checking the match route exercises more of the evaluator’s path and spreads simulator catch-up work across the monitoring window. [Match handler](./src/index.js) · [Simulator and storage](./src/store.js)

## Proposed monitor settings

| Setting | Planned value |
|---|---|
| Target | GET [the production match endpoint](https://krikbuzz-live-vkwx.onrender.com/api/matches) over HTTPS |
| Frequency | Every 5 minutes, from a hosted monitor independent of Render and the developer’s machine |
| Success | HTTP 200 and a JSON body whose `matches` array contains an entry with `id` equal to `demo`. This catches a loading or error page that happens to return 200. |
| Alerts | Notify the project owner after two consecutive failed checks and send a recovery notice on the next successful check. Record timestamps and HTTP status or timeout. |
| Access | Public endpoint with no credentials. Choose a free monitor that supports the interval, response check and alerts without a payment card. |
| Window | Start before judging. Review workspace usage before extending through the submission availability window. |

## Setup and verification for 25 December

1. Check the remaining Render workspace instance hours and Neon compute allowance. At five-minute intervals the monitor makes 288 requests per day. An always-awake instance can use 744 hours in a 31-day month against Render’s 750 free workspace hours, shared across services. Neon usage also matters because each check touches PostgreSQL. [Render allowances](https://render.com/docs/free) · [Neon plans](https://neon.com/pricing)
2. Configure the check and verify its first successful response against the table above. Send a test notification and confirm the project owner receives it.
3. Leave the site open only to the monitor for at least 20 minutes, with all match tabs closed. Check the monitor history for consecutive successful probes, then open the public homepage in a fresh browser session. Record the time until the scorecard shows **Live** and confirm the next ball arrives.
4. Run the existing calibrated delivery probe once before evaluation. The uptime check verifies HTTP availability. The probe verifies ordered delivery to 50 connected sockets, reconnect replay and the one-second latency requirement. Save the output with the commit and test time. [Probe implementation](./tests/probe.js)

```powershell
npm.cmd run probe -- https://krikbuzz-live-vkwx.onrender.com 30
```

## If an alert fires

Compare the homepage, `/api/health` and `/api/matches` at the alert timestamp. If all three fail, inspect Render service events, deploys and startup logs. If health succeeds but matches fails, inspect the application logs and Neon availability and usage. After recovery, verify the match response and a live socket delivery, then record the duration and observed cause. Pause the monitor after evaluation or if remaining free allowances cannot cover the planned window.
