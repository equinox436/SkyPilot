-- Global catalog of agent templates. Shared by every account (read-only),
-- installs are recorded per user and clone the template into `agents`.
CREATE TABLE marketplace_items (
    slug        TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    role        TEXT NOT NULL,
    description TEXT NOT NULL,
    provider    TEXT NOT NULL DEFAULT 'Gemini API',
    step_limit  INT NOT NULL DEFAULT 20,
    tools       TEXT[] NOT NULL DEFAULT '{}',
    installs    INT NOT NULL DEFAULT 0
);

CREATE TABLE marketplace_installs (
    user_id       UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    slug          TEXT NOT NULL REFERENCES marketplace_items (slug) ON DELETE CASCADE,
    installed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, slug)
);

INSERT INTO marketplace_items (slug, name, role, description, tools, installs) VALUES
    ('research-assistant', 'Research Assistant', 'Research',
     'Finds primary sources, extracts facts with links and hands a summary to the analyst.',
     ARRAY['web_browsing', 'document_writer'], 1200),
    ('inbox-triage', 'Inbox Triage', 'Document',
     'Reads new mail, drafts replies and flags anything that needs your approval.',
     ARRAY['email_drafts'], 860),
    ('price-monitor', 'Price Monitor', 'Browser',
     'Checks product pages on a schedule and alerts you when a price drops.',
     ARRAY['web_browsing'], 740),
    ('report-writer', 'Report Writer', 'Document',
     'Turns raw notes into a structured report and saves it where you choose.',
     ARRAY['document_writer', 'file_access'], 690),
    ('code-reviewer', 'Code Reviewer', 'Analysis',
     'Reads a diff, lists risks and suggests changes. Never pushes on its own.',
     ARRAY['web_browsing'], 510),
    ('meeting-prep', 'Meeting Prep', 'Manager',
     'Collects agenda items from your documents and drafts a one-page brief.',
     ARRAY['document_writer'], 380);
