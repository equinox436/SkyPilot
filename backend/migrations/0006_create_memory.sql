-- Long-term notes agents carry between tasks (Phase 11 memory retrieval).
CREATE TABLE memory (
    id         UUID PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    agent_id   UUID REFERENCES agents (id) ON DELETE SET NULL,
    content    TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 2000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_memory_user ON memory (user_id, created_at DESC);
CREATE INDEX idx_memory_agent ON memory (agent_id);
