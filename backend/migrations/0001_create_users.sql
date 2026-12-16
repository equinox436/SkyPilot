-- Phase 2: user accounts. Passwords are stored only as salted Argon2 hashes.
CREATE TABLE users (
    id          UUID PRIMARY KEY,
    email       TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Every user-owned row in later tables carries user_id and is filtered by it.
CREATE INDEX idx_users_email ON users (email);
