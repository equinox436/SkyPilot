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
  data/mock.js  Seeded data — replaced by API calls in Phases 3-6
  index.css     Tailwind theme tokens (brand, success, danger, warning)
```

## Notes

- Data is mocked in `src/data/mock.js`; live counters, logs and progress
  simulate the WebSocket updates planned for Phase 3.
- Styling uses Tailwind CSS v4 with a custom `brand` palette.
- Auth, real task execution and the Playwright worker arrive with the
  backend phases of the plan.
