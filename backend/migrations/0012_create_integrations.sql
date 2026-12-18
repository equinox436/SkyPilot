-- Phase 9: the catalog of services agents can connect to, plus which of them
-- each account has connected. A row in `integrations` *is* the connection:
-- this MVP records the account label that appears on the card, never a
-- credential.
CREATE TABLE integration_providers (
    slug        TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    description TEXT NOT NULL,
    sort_order  INT NOT NULL DEFAULT 0
);

CREATE TABLE integrations (
    user_id      UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    provider_id  TEXT NOT NULL REFERENCES integration_providers (slug) ON DELETE CASCADE,
    account      TEXT NOT NULL,
    connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, provider_id)
);

CREATE INDEX idx_integrations_user ON integrations (user_id);

INSERT INTO integration_providers (slug, name, description, sort_order) VALUES
    ('github', 'GitHub', 'Read repositories and pull requests.', 1),
    ('gdrive', 'Google Drive', 'Save generated documents to a chosen folder.', 2),
    ('gmail', 'Gmail', 'Draft replies for your review. Nothing is sent without approval.', 3),
    ('slack', 'Slack', 'Post task results to a channel.', 4),
    ('notion', 'Notion', 'Write reports into a database.', 5),
    ('calendar', 'Calendar', 'Read events and prepare agendas.', 6);
