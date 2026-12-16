-- Files agents produced. In Release 1.0 these are also written to disk by the
-- Tauri app; the database keeps the content so the dashboard can open them.
CREATE TABLE documents (
    id         UUID PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title      TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    kind       TEXT NOT NULL DEFAULT 'Markdown'
               CHECK (kind IN ('Markdown', 'CSV', 'PDF', 'Text')),
    content    TEXT NOT NULL DEFAULT '',
    task_id    UUID REFERENCES tasks (id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_documents_user ON documents (user_id, created_at DESC);
