# SkyPilot

SkyPilot is a platform where a user types a goal in plain language and a team
of specialised AI agents plans it, browses the web, analyses the findings and
produces a finished document — all visible step by step on one dashboard.

This repository is being built against the project plan: MVP at the end of
week 14, Release 1.0 at the end of week 20.

## Repository layout

```
backend/      Rust + Axum API, PostgreSQL (SQLx), JWT auth        [Phase 1-2 done]
frontend/     React + Vite + Tailwind dashboard, mock data       [Phase 3-5 screens]
worker/       Node.js + Playwright browser agent                 [Phase 7, planned]
desktop/      Tauri desktop app                                  [Phase 8, planned]
```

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

## API (Phase 1-2)

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | — | Liveness probe |
| GET | `/api/v1/status` | — | Readiness: proves PostgreSQL is reachable |
| POST | `/api/v1/auth/register` | — | Create an account, returns token pair |
| POST | `/api/v1/auth/login` | — | Sign in (rate limited per email+client) |
| POST | `/api/v1/auth/refresh` | — | Rotate the refresh token |
| POST | `/api/v1/auth/logout` | — | Revoke the refresh token |
| GET | `/api/v1/users/me` | Bearer | Current user; 401 without a valid access token |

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
