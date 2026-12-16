-- Phase 5: agent configurations owned by a user.
CREATE TABLE agents (
    id           UUID PRIMARY KEY,
    user_id      UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    role         TEXT NOT NULL,
    instructions TEXT NOT NULL DEFAULT '',
    provider     TEXT NOT NULL DEFAULT 'Gemini API',
    step_limit   INT NOT NULL DEFAULT 20 CHECK (step_limit > 0 AND step_limit <= 100),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Every agent carries its owner so all queries can be scoped by user_id.
CREATE INDEX idx_agents_user ON agents (user_id);

-- Tools assigned to an agent. An agent may only use the tools listed here.
CREATE TABLE agent_tools (
    id         UUID PRIMARY KEY,
    agent_id   UUID NOT NULL REFERENCES agents (id) ON DELETE CASCADE,
    tool_name  TEXT NOT NULL,
    config     JSONB NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE (agent_id, tool_name)
);

CREATE INDEX idx_agent_tools_agent ON agent_tools (agent_id);
