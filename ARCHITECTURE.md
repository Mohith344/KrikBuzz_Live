# KrikBuzz Live architecture

Every delivery has one permanent sequence number. The scorecard, replay, prediction results and AI answers all refer back to that record. A client returning after a disconnect can ask for everything after the last sequence it applied.

```mermaid
flowchart LR
    Fan["Fan or admin browser"] -->|HTTPS requests| API["Express on Render"]
    Clock["Persisted match clock + cricket rules"] -->|Due deliveries| Store["Match store"]
    API --> Store
    Store <-->|Transactions and ordered reads| DB[("Neon PostgreSQL")]
    Store -->|Committed deliveries| Hub["WebSocket hub on the same instance"]
    Hub -->|Replay followed by live events| Fan
    API -->|Moderation and verified Ask phrases| AI["Gemini client"]
    Queue["Background commentary queue"] -->|Batch of future outcomes| AI
    Queue -->|Validated lines available at commit| Store
    Monitor["Daytime HTTP scheduler"] -->|GET /api/matches| API
```

## From a delivery to a fan’s screen

1. The simulator derives a repeatable outcome from the sequence and applies the cricket rules. A wide adds one run and advances the sequence while the legal-ball count stays the same. A match can end by chase, wickets or ball limit. [Simulator](src/store.js) · [Cricket rules](src/domain.js)
2. PostgreSQL stores each ball with its sequence, score snapshot, timestamp and commentary. The server serializes simulation work within its process. PostgreSQL transactions take an advisory lock so a prediction and an advancing match see a consistent order. Local development and tests use embedded PGlite. [Match store](src/store.js)
3. After persistence, the server reads committed deliveries and broadcasts them. On reconnect it replays rows after the client’s cursor in sequence. Before adding the socket to the live group, it checks whether another ball arrived during replay. If so, it reads again. The browser ignores duplicates and reconnects when it detects a gap. [WebSocket server](src/index.js) · [Browser client](src/client.jsx)

## State and access

### PostgreSQL data model

| Table | Primary key | Stored fields and relationships |
|---|---|---|
| `match_clock` | `id` (text) | One row for `demo`. `started_at` (bigint, epoch milliseconds) is the simulator’s adjustable clock origin. |
| `balls` | `seq` (bigint) | `body` (JSONB) stores the match ID, fixture loop, innings, over, legal-ball count, batter, outcome, score snapshot, timestamp and commentary. An expression index on loop, innings and sequence supports innings lookups. |
| `fans` | `id` (serial) | Display name, unique normalized email, password salt and hash, and server-controlled role. Signup defaults to `fan`. |
| `sessions` | `token` (text digest) | `fan` references `fans.id`; `expires` is a timestamp with time zone. A fan may have multiple sessions. |
| `predictions` | `(fan, loop, innings, over_no)` | `fan` references `fans.id`. Stores the selected bucket and nullable integer points. NULL means pending; zero is a settled miss. Rankings aggregate these rows. |
| `chat` | `id` (serial) | `fan` references `fans.id`. Stores the approved text, creation timestamp and moderation source. |

The deployment hosts a single match ID. Fixture identity for scoring is the loop number, while the delivery sequence continues across loops. Predictions identify an over logically by loop, innings and over number. A prediction can exist before that over has any deliveries. [Match schema](src/store.js) · [Account schema](src/accounts.js) · [Chat schema](src/chat.js)

### Ownership and lifetime

| State | Owner and behavior |
|---|---|
| Match clock and balls | PostgreSQL stores the clock origin and the complete ordered delivery log. The latest ball supplies the current score. Earlier rows support historical replay and batting totals. |
| Fans and sessions | Signup creates a fan. Passwords use salted scrypt hashes. Each authenticated request resolves the bearer session and current role in the database. Admin-only endpoints advance the shared match and report database size and connection counts. |
| Predictions and points | A database key allows one pick per fan, fixture, innings and over. The insert rechecks the open window. Settlement includes extras and innings-ending partial overs and updates pending picks inside the delivery transaction. Rankings aggregate settled points. |
| Rewards and chat | The client displays a scoring pick after refreshing the fan’s history. Browser storage remembers the last acknowledged award per fan. Approved chat is stored before it is broadcast. |
| Connections and budgets | Socket membership, rate limits and Gemini request budgets live in one Node process. Running multiple instances would require shared event distribution and coordinated limits. |

[Account and ranking queries](src/accounts.js) · [Prediction settlement](src/store.js) · [Chat storage and limits](src/chat.js) · [HTTP access checks](src/index.js)

## Handling Render cold starts

The frontend and backend share a single Render Free web service. After an idle period, the first request may wait for the instance to start. Overnight, the simulator also accumulates deliveries due according to its persisted clock. Those are two separate sources of delay. [Render free service behavior](https://render.com/docs/free)

- **Before daytime traffic:** an external scheduler targets `GET /api/matches` at 7:45, 7:50 and 7:55 AM, then every five minutes from 8:00 AM through 8:00 PM, all in Asia/Kolkata. This endpoint exercises the simulator and database. A useful readiness check is a response containing the demo match and an advancing sequence, followed by a real socket delivery.
- **After sleep or restart:** the service reads its persisted state, generates overdue deliveries in batches of up to 250, and resumes live broadcasts when viewers connect. The stored history also lets a disconnected viewer resume from their cursor.
- **Operational limit:** the simulator does no work while Render is asleep. The schedule reduces daytime idle starts; visitors outside that window may still wait. Long catch-up periods increase database work and storage. The admin storage snapshot and Neon branch usage help track growth.

The short HTTP health route establishes that Express is running. A match request checks more of the data path, and the socket probe measures ordered delivery once the system is warm. These answer different operational questions. [Match and health handlers](src/index.js) · [Catch-up implementation](src/store.js) · [Acceptance probe](tests/probe.js)

## Handling the Gemini key, quotas and provider failures

Render supplies `GEMINI_API_KEY` to the Node process as a secret environment variable. The client sends requests to the app’s API. Only the server calls the provider. Local development works with the key omitted. A configured key indicates that model calls are enabled; a validated response labelled **Gemini** demonstrates a successful call. [Provider client](src/gemini.js)

| Path | When Gemini is available | When a call cannot supply usable output |
|---|---|---|
| Commentary | The server requests up to 24 future calls together and validates each by sequence, outcome, vocabulary and batter placeholder. A committed ball records the selected line and its source. | Use previously validated wording for the same outcome, labelled **Gemini · reused**, or a deterministic **Local** line. A delivery never waits for a model request. |
| Ask | The app recognizes supported intents, computes the facts at a particular ball, and accepts only a rearrangement of its verified phrases. | Return the locally formatted facts with the sequence and source. Unsupported questions receive a list of supported topics. |
| Chat | All posts pass local checks. With a key configured, longer or flagged messages also require a model verdict. | With no key, the app uses local moderation. When configured review is required and the verdict is unavailable, the API returns 503 before storing the message. Blocked messages receive 422. |

Each process budgets up to eight provider attempts per minute and 200 per rolling day. Background commentary has lower ceilings of three and 120 to leave capacity for interactive requests. Interactive calls time out after 3.5 seconds and background calls after 15 seconds. A non-success HTTP response pauses requests for 60 seconds; a network exception pauses them for 10 seconds. Restarting the process resets its counters. Actual provider quotas can differ. [Commentary validation](src/commentary.js) · [Grounded answers](src/match-insights.js) · [Moderation route](src/index.js)

## What has been measured

In one public deployment run, 50 clients received 30 consecutive balls each. All 1,500 receipts matched HTTP history and the reconnect replay. The slowest conservative latency upper bound was 251 ms from scheduled ball timestamp to the probe’s message handler. Clock calibration runs before and after sampling. This result describes that network path and observation window. [Probe](tests/probe.js) · [Clock calculations](tests/clock.js)

In a separate 100-ball commentary sample, 14 lines were fresh Gemini output, 55 reused a validated Gemini line and 31 used local wording. A live Ask response at sequence 137766 returned a run rate of 13.32, matching the stored delivery. These checks illustrate why the UI exposes both the delivery sequence and the source. [Setup and test commands](README.md) · [Illustrated feature guide](docs/features.md)
