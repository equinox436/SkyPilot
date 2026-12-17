# SkyPilot

SkyPilot is a platform where a user types a goal in plain language and a team
of specialised AI agents plans it, browses the web, analyses the findings and
produces a finished document — all visible step by step on one dashboard.

This repository is being built against the project plan: MVP at the end of
week 14, Release 1.0 at the end of week 20.

## Repository layout

```
backend/      Rust + Axum API, PostgreSQL (SQLx), JWT auth        [Phase 1-2, 5-6 done]
frontend/     React + Vite + Tailwind dashboard, wired to API    [Phase 3-6 done]
worker/       Node.js + Playwright browser agent                 [Phase 7, planned]
desktop/      Tauri desktop app                                  [Phase 8, planned]
```

What works end to end today: register / sign in / stay signed in (refresh
rotation) / sign out, create-edit-delete agents, install marketplace templates,
queue tasks from the dashboard, store and forget memory, open and delete
documents, and see live counts, lists and an audit trail served by the API.
Task status changes, new audit rows and CRUD actions are pushed to open
dashboards over a WebSocket, so progress appears without a page reload. Still
UI-only mock data: workflows, integrations, and the desktop control panels
(those need the worker and Tauri app).

## Quick start (local)

Prerequisites: Docker, Node 20+, Rust stable.

```bash
# 1. Database + backend
docker compose up -d postgres
cp backend/.env.example backend/.env      # then set JWT_SECRET
cd backend && cargo run                   # http://localhost:8080

# 2. Frontend
cd frontend && npm install && npm run dev # http://localhost:5173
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
| GET | `/api/v1/marketplace` | Bearer | Agent templates with this account's install state |
| POST | `/api/v1/marketplace/{slug}/install` | Bearer | Clone a template into My Agents (once per user) |
| GET | `/api/v1/activity` | Bearer | Append-only audit trail, newest first (read-only) |
| GET | `/api/v1/memory` | Bearer | Memory notes across agents |
| POST | `/api/v1/memory` | Bearer | Store a memory note |
| DELETE | `/api/v1/memory/{id}` | Bearer | Forget one memory |
| GET | `/api/v1/documents` | Bearer | Document list with sizes (no bodies) |
| POST | `/api/v1/documents` | Bearer | Record a file an agent produced |
| GET | `/api/v1/documents/{id}` | Bearer | One document including its content |
| DELETE | `/api/v1/documents/{id}` | Bearer | Delete a document |
| GET | `/api/v1/ws?token=<jwt>` | Query | WebSocket: `{ kind, data }` events for this user's changes |

Events are fan-out per account: `hello` on connect, then `task.created`,
`task.updated`, `agent.*`, `memory.*`, `document.*`, `marketplace.installed`
and `activity.created` as they happen. Invalid or missing tokens are rejected
with a plain `401` before the upgrade. The dashboard opens one shared socket
(reconnects with backoff) and refetches whatever is on screen.

Security rules implemented so far: Argon2 password hashing, short-lived access
tokens, refresh-token rotation with only the SHA-256 hash stored, login rate
limiting, uniform "invalid email or password" errors (no account enumeration).

## Tests

```bash
docker compose up -d postgres
cd backend
$env:DATABASE_URL="postgres://skypilot:skypilot@localhost:5432/skypilot"
cargo test          # unit + integration tests
cargo fmt --check
cargo clippy -- -D warnings
```

CI runs the same gates on every pull request (`.github/workflows/ci.yml`).
