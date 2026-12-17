-- Phase 7: the browser worker narrates what it did, one row per step.
-- Steps are appended while the task runs and streamed to open dashboards.
CREATE TABLE task_steps (
    id         UUID PRIMARY KEY,
    task_id    UUID NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    seq        INTEGER NOT NULL,
    kind       TEXT NOT NULL DEFAULT 'log'
               CHECK (kind IN ('log', 'browser', 'result', 'error')),
    message    TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (task_id, seq)
);

CREATE INDEX idx_task_steps_task ON task_steps (task_id, seq);

-- The worker's final answer, shown on the task detail screen.
ALTER TABLE tasks ADD COLUMN result TEXT;
