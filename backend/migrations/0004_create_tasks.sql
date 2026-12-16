-- Phase 6: tasks assigned by the user to an agent.
CREATE TABLE tasks (
    id         UUID PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    agent_id   UUID REFERENCES agents (id) ON DELETE SET NULL,
    prompt     TEXT NOT NULL,
    status     TEXT NOT NULL DEFAULT 'queued'
               CHECK (status IN ('queued', 'running', 'waiting', 'completed', 'failed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Dashboard counts and the task list are always filtered by owner.
CREATE INDEX idx_tasks_user ON tasks (user_id);
CREATE INDEX idx_tasks_user_status ON tasks (user_id, status);
