-- Folders the desktop app is allowed to touch. The agent may only read or
-- write inside a path approved here; everything else stays off limits.
CREATE TABLE folders (
    id         UUID PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    path       TEXT NOT NULL CHECK (length(path) BETWEEN 1 AND 400),
    access     TEXT NOT NULL DEFAULT 'read'
               CHECK (access IN ('read', 'write')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, path)
);

CREATE INDEX idx_folders_user ON folders (user_id, created_at DESC);
