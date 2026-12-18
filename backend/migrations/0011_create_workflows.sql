-- Phase 9: saved plans a user can re-run without retyping the instruction.
--
-- `steps` is the plan that was saved with the workflow (its titles), which is
-- what the card counts. `next_run_at` is what the backend scheduler polls;
-- manual workflows simply leave it NULL.
CREATE TABLE workflows (
    id          UUID PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    prompt      TEXT NOT NULL,
    agent_id    UUID REFERENCES agents (id) ON DELETE SET NULL,
    schedule    TEXT NOT NULL DEFAULT 'Manual only',
    steps       TEXT[] NOT NULL DEFAULT '{}',
    last_run_at TIMESTAMPTZ,
    next_run_at TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_workflows_user ON workflows (user_id);
CREATE INDEX idx_workflows_due ON workflows (next_run_at) WHERE next_run_at IS NOT NULL;
