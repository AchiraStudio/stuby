-- Multi-account local auth and cloud-sync readiness metadata (SQLite).
--
-- Keeps all data local-first on device while giving every account a stable RFC 4122 UUID,
-- Argon2id password hash, sync checkpoint (`sync_state`), and mutation outbox (`sync_outbox`)
-- so local accounts and study data can synchronize cleanly to Supabase in a future phase.

ALTER TABLE app_users ADD COLUMN email text;
ALTER TABLE app_users ADD COLUMN display_name text;
ALTER TABLE app_users ADD COLUMN password_hash text;
ALTER TABLE app_users ADD COLUMN cloud_user_id text;
ALTER TABLE app_users ADD COLUMN sync_status text NOT NULL DEFAULT 'local_only';
ALTER TABLE app_users ADD COLUMN last_synced_at real;
ALTER TABLE app_users ADD COLUMN updated_at real;
ALTER TABLE app_users ADD COLUMN deleted_at real;

CREATE UNIQUE INDEX idx_app_users_email_nocase
  ON app_users(lower(email))
  WHERE email IS NOT NULL AND deleted_at IS NULL;

-- Per-user cloud synchronization checkpoint.
CREATE TABLE sync_state (
  user_id        text PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  provider       text NOT NULL DEFAULT 'supabase',
  remote_url     text,
  cursor         text,
  status         text NOT NULL DEFAULT 'local_only',
  last_synced_at real,
  last_error     text,
  updated_at     real NOT NULL
);

-- Local mutation queue staged for future cloud synchronization.
CREATE TABLE sync_outbox (
  id           integer PRIMARY KEY AUTOINCREMENT,
  user_id      text NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  entity_type  text NOT NULL,
  entity_id    text NOT NULL,
  operation    text NOT NULL,
  payload_json text,
  status       text NOT NULL DEFAULT 'pending',
  attempts     integer NOT NULL DEFAULT 0,
  created_at   real NOT NULL,
  updated_at   real NOT NULL
);
CREATE INDEX idx_sync_outbox_user_status ON sync_outbox(user_id, status, id);
