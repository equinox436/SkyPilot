# SkyPilot

Dashboard UI for SkyPilot — an autonomous AI agent and computer automation
platform. This repository currently contains the frontend described in
Phases 3 and 5 of the project plan: a React + Tailwind dashboard with mock
data, ready to be wired to the Rust/Axum backend.

## Screens built

| Screen | Route | Plan reference |
| --- | --- | --- |
| Dashboard | `/dashboard` | Feature 2 — Modern AI dashboard |
| My Agents | `/agents` | Feature 3 — Create and configure agents |
| Create Agent | `/agents/new` | Feature 3 — Create and configure agents |
| Agent Marketplace | `/agents/marketplace` | Later backlog — Agent Marketplace |
| Tasks | `/tasks` | Feature 7 — Task history and monitoring |
| Task detail | `/tasks/:taskId` | Feature 5/7 — AI plans, task monitoring |
| Browser Control | `/computer/browser` | Feature 6 — Browser agent, approval gate |
| Desktop Control | `/computer/desktop` | Release 1.0 — approved file operations |
| Activity History | `/computer/activity` | Release 1.0 — audit log viewer |
| Workflows | `/workflows` | Release 1.0 — saved, re-runnable workflows |
| Memory | `/memory` | Release 1.0 — agent memory |
| Integrations | `/integrations` | Later backlog — connected services |
| Documents | `/documents` | Feature 6 — generated documents |
| Settings | `/settings` | Section 9/13 — limits, approvals, provider |

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build
```

## Structure

```
src/
  components/   Sidebar, page header, card, avatar, spinner
  pages/        One file per screen
  data/derive.js Pure derivations (timeline bars, step statuses) + tests
  index.css     Tailwind theme tokens (brand, success, danger, warning)
```

## Notes

- Every screen reads the Rust backend over `/api/v1`; WebSocket events
  (`src/live/`) refresh counters, logs and progress in place.
- `npm test` runs the vitest suite for the pure derivation helpers.
- Styling uses Tailwind CSS v4 with a custom `brand` palette.
