# SkyPilot

SkyPilot is a platform where a user types a goal in plain language and a team
of specialised AI agents plans it, browses the web, analyses the findings and
produces a finished document — all visible step by step on one dashboard.

This repository is being built against the project plan: MVP at the end of
week 14, Release 1.0 at the end of week 20.

## Repository layout

```
backend/      Rust + Axum API, PostgreSQL (SQLx), JWT auth        [Phase 1-2, 5-6, 9 done]
frontend/     React + Vite + Tailwind dashboard, wired to API    [Phase 3-6, 9 done]
worker/       Node.js + Playwright browser agent                 [Phase 7 core done]
desktop/      Tauri desktop app                                  [Phase 8 done]
```

What works end to end today: register / sign in / stay signed in (refresh
rotation) / sign out, create-edit-delete agents, install marketplace templates,
queue tasks from the dashboard, store and forget memory, open and delete
documents, and see live counts, lists and an audit trail served by the API.
Task status changes, new audit rows and CRUD actions are pushed to open
dashboards over a WebSocket, so progress appears without a page reload. The
Playwright worker claims queued tasks, browses the real web in headless Chrome
and narrates every step into the task detail screen as it works. Workflows are
real as well: save a task as a named plan (its recorded steps come along),
re-run it with one click, delete it, and let the backend scheduler queue it
again on its schedule — manual, Mondays 08:00, weekdays 09:30 or every six
hours. Integrations serve the service catalog with each account's own connections.
The desktop app wraps the same dashboard and adds real screen, mouse and
keyboard control; closing the window hides it to the tray instead of
quitting, and `npm run build` in `desktop/` produces a standalone installer
and portable exe that run without the dev server. No screen serves mock data
anymore: the dashboard timeline, the step plan on task detail and the folder
list on Desktop Control are all read from the API.

## Quick start (local)

Prerequisites: Docker, Node 20+, Rust stable, Chrome or Edge.

```bash
# 1. Database + backend
docker compose up -d postgres
cp backend/.env.example backend/.env      # then set JWT_SECRET
cd backend && cargo run                   # http://localhost:8080

# 2. Frontend
cd frontend && npm install && npm run dev # http://localhost:5173

# 3. Browser worker (separate terminal; runs one task per invocation with --once)
cd worker && npm install && npm start     # add -- --once to stop after one task

# 4. Desktop app (optional — needs the backend on :8080)
cd desktop && npm install && npm run dev  # dashboard in a window, with control
```

## API

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | — | Liveness probe |
| GET | `/api/v1/status` | — | Readiness: proves PostgreSQL is reachable |
| POST | `/api/v1/auth/register` | — | Create an account, returns token pair |
| POST | `/api/v1/auth/login` | — | Sign in (rate limited per email+client) |
| POST | `/api/v1/auth/refresh` | — | Rotate the refresh token |
| POST | `/api/v1/auth/logout` | — | Revoke the refresh token |
| GET | `/api/v1/users/me` | Bearer | Current user; 401 without a valid access token |
| GET | `/api/v1/summary` | Bearer | Dashboard counts (agents, running/waiting/completed/failed tasks) |
| GET | `/api/v1/agents` | Bearer | List the signed-in user's agents |
| POST | `/api/v1/agents` | Bearer | Create an agent with its tools (validated) |
| GET | `/api/v1/agents/{id}` | Bearer | One agent; 404 if it belongs to someone else |
| PATCH | `/api/v1/agents/{id}` | Bearer | Update an agent and replace its tool set |
| DELETE | `/api/v1/agents/{id}` | Bearer | Delete an agent (and its tools) |
| GET | `/api/v1/tasks` | Bearer | List the signed-in user's tasks, newest first |
| POST | `/api/v1/tasks` | Bearer | Queue a task (quick task input) |
| GET | `/api/v1/tasks/{id}` | Bearer | One task; 404 if it belongs to someone else |
| PATCH | `/api/v1/tasks/{id}` | Bearer | Advance a task's status (`queued`/`running`/`waiting`/`completed`/`failed`) |
| GET | `/api/v1/tasks/{id}/steps` | Bearer | The worker's narrated progress for one task, oldest first |
| GET | `/api/v1/marketplace` | Bearer | Agent templates with this account's install state |
| POST | `/api/v1/marketplace/{slug}/install` | Bearer | Clone a template into My Agents (once per user) |
| GET | `/api/v1/workflows` | Bearer | Saved plans with agent, steps, schedule and last run |
| POST | `/api/v1/workflows` | Bearer | Save a task as a workflow (name, prompt, schedule, steps) |
| GET | `/api/v1/workflows/{id}` | Bearer | One workflow; 404 if it belongs to someone else |
| POST | `/api/v1/workflows/{id}/run` | Bearer | Queue the saved instruction as a task and stamp the last run |
| DELETE | `/api/v1/workflows/{id}` | Bearer | Delete a saved plan |
| GET | `/api/v1/integrations` | Bearer | Service catalog with this account's connections |
| POST | `/api/v1/integrations/{id}/connect` | Bearer | Connect an account label (409 when already connected) |
| DELETE | `/api/v1/integrations/{id}` | Bearer | Disconnect; 404 when it was never connected |
| GET | `/api/v1/activity` | Bearer | Append-only audit trail, newest first |
| POST | `/api/v1/activity` | Bearer | Append one validated row (desktop action log) |
| GET | `/api/v1/memory` | Bearer | Memory notes across agents |
| POST | `/api/v1/memory` | Bearer | Store a memory note |
| DELETE | `/api/v1/memory/{id}` | Bearer | Forget one memory |
| GET | `/api/v1/documents` | Bearer | Document list with sizes (no bodies) |
| POST | `/api/v1/documents` | Bearer | Record a file an agent produced |
| GET | `/api/v1/documents/{id}` | Bearer | One document including its content |
| DELETE | `/api/v1/documents/{id}` | Bearer | Delete a document |
| GET | `/api/v1/ws?token=<jwt>` | Query | WebSocket: `{ kind, data }` events for this user's changes |
| POST | `/api/v1/worker/tasks/claim` | Worker | Take the oldest queued task and mark it running |
| POST | `/api/v1/worker/tasks/{id}/steps` | Worker | Append one narrated step (`log`/`browser`/`result`/`error`) |
| POST | `/api/v1/worker/tasks/{id}/finish` | Worker | Record the outcome and the final answer |
| GET | `/api/v1/worker/status` | Bearer | Whether a worker has checked in recently (sidebar) |

Events are fan-out per account: `hello` on connect, then `task.created`,
`task.updated`, `agent.*`, `memory.*`, `document.*`, `marketplace.installed`,
`workflow.created`, `workflow.updated`, `workflow.deleted`,
`integration.connected`, `integration.disconnected` and `activity.created` as
they happen. Invalid or missing tokens are rejected
with a plain `401` before the upgrade. The dashboard opens one shared socket
(reconnects with backoff) and refetches whatever is on screen.

Security rules implemented so far: Argon2 password hashing, short-lived access
tokens, refresh-token rotation with only the SHA-256 hash stored, login rate
limiting, uniform "invalid email or password" errors (no account enumeration).

## Workflow scheduler

`workflows.next_run_at` holds the moment a scheduled workflow is next due. A
background tick in the API (every 30 s) claims due rows with
`FOR UPDATE SKIP LOCKED`, queues one task per workflow and moves the schedule
forward in the same transaction, so restarting the backend neither loses a run
nor fires one twice. The four schedules are computed in local time from a fixed
list — there is no cron parser: `Manual only`, `Every Monday, 08:00`,
`Weekdays, 09:30`, `Every 6 hours`. Workflows you save manually simply leave
`next_run_at` NULL.

## Browser worker

`worker/` polls the API for queued tasks and runs each one in a real browser:

1. `POST /api/v1/worker/tasks/claim` takes the oldest queued task. The claim is
   a single conditional `UPDATE`, so two workers cannot take the same row.
2. The worker opens the URL in the prompt — or searches the web when the prompt
   is a question — following the agent's brief and tool allow-list.
3. Every action is appended as a step and pushed to open dashboards over the
   WebSocket, so the task detail screen fills in while it works.
4. `POST .../finish` stores the outcome and the final answer in `task.result`.

Worker calls authenticate with the shared `WORKER_TOKEN` in `x-worker-token`
(compared as SHA-256 digests) and refresh the heartbeat behind the sidebar's
"Browser worker" indicator.

```bash
cd worker && npm install
npm run doctor   # backend + token + browser + search, all in one shot
npm start        # run until stopped
npm start -- --once   # run one task, then exit
```

Tunables: `WORKER_API`, `WORKER_TOKEN`, `POLL_MS`, `BROWSER_KIND`
(`chrome` or `msedge`), `HEADLESS=false` to watch it work, `MAX_TASKS`.
The worker uses the system browser through `playwright-core`, so no browser
download is required.

## Desktop app

`desktop/` is a Tauri 2 shell around the same dashboard, with a system tray
entry (show / quit). It serves the built frontend from `frontend/dist` — or
the Vite dev server while developing — and calls the API at
`http://127.0.0.1:8080`; set the `skypilot.api_url` localStorage key (or build
with `VITE_API_URL`) to point somewhere else.

Closing the window hides it to the tray instead of quitting: capture, control
and live updates keep running, the tray icon brings the window back, and
**Quit SkyPilot** on the tray menu exits. The window opens centered.

The shell adds what a browser page is not allowed to do, exposed to the
Desktop Control screen as commands:

| Command | Does |
| --- | --- |
| `capture_screen` | PNG of the primary monitor, downscaled to 1152px wide |
| `screen_info` | width, height and name of that monitor |
| `mouse_move` / `mouse_click` / `mouse_scroll` | absolute pointer control; positive scroll is down |
| `type_text` / `key_press` | text, plus named keys (Enter, Tab, Escape, arrows, …) |

Nothing reaches the machine until **Control armed** is switched on in the UI;
attempts made while it is off are logged as denied. Every attempt is appended
to the screen's own list and written to the activity history through
`POST /api/v1/activity`, which validates the same limits the table enforces.

```bash
cd desktop && npm install
npm run dev     # opens the window against the dev server on :5173
npm run build   # installer + portable exe under src-tauri/target/release/bundle
```

## Tests

```bash
docker compose up -d postgres
cd backend
$env:DATABASE_URL="postgres://skypilot:skypilot@localhost:5432/skypilot"
cargo test          # unit + integration tests
cargo fmt --check
cargo clippy -- -D warnings

cd ../desktop/src-tauri          # desktop shell
cargo fmt --check && cargo clippy -- -D warnings

cd ../../frontend && npm run build && npm test   # dashboard bundle + tests
```

CI runs the same gates on every pull request (`.github/workflows/ci.yml`).
