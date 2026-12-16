-- Append-only audit trail. Rows are written by the backend, never by the UI.
CREATE TABLE activity (
    id         UUID PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    action     TEXT NOT NULL,
    target     TEXT NOT NULL DEFAULT '',
    actor      TEXT NOT NULL DEFAULT 'You',
    result     TEXT NOT NULL DEFAULT 'recorded'
               CHECK (result IN ('approved', 'denied', 'recorded')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The activity screen always reads one user's rows, newest first.
CREATE INDEX idx_activity_user ON activity (user_id, created_at DESC);
