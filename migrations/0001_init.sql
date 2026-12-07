CREATE TABLE social_accounts (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL CHECK (platform IN ('instagram', 'threads', 'facebook', 'youtube', 'telegram', 'pinterest', 'x', 'tiktok', 'whatsapp')),
  label TEXT NOT NULL,
  external_id TEXT NOT NULL,
  token_ciphertext TEXT,
  token_key_id TEXT,
  token_expires_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  shopee_url TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE media (
  id TEXT PRIMARY KEY,
  r2_key TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  sha256 TEXT NOT NULL,
  duration_ms INTEGER,
  status TEXT NOT NULL CHECK (status IN ('uploading', 'ready', 'retained', 'deleted')),
  retain_until INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE schedules (
  id TEXT PRIMARY KEY,
  social_account_id TEXT NOT NULL,
  product_id TEXT,
  media_id TEXT,
  platform TEXT NOT NULL,
  run_at INTEGER NOT NULL,
  wib_day TEXT NOT NULL,
  slot INTEGER NOT NULL CHECK (slot >= 1),
  stage INTEGER NOT NULL CHECK (stage IN (1, 2, 3)),
  text_hash TEXT NOT NULL,
  caption TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'claimed', 'published', 'needs_verification', 'manual_kit', 'failed', 'rejected')),
  lease_until INTEGER,
  revision INTEGER NOT NULL DEFAULT 0,
  publish_phase TEXT NOT NULL DEFAULT 'start',
  publish_cursor TEXT CHECK (publish_cursor IS NULL OR json_valid(publish_cursor)),
  created_at INTEGER NOT NULL,
  UNIQUE (social_account_id, wib_day, slot)
);

CREATE INDEX schedules_claim ON schedules (status, run_at, lease_until);
CREATE INDEX schedules_gap ON schedules (social_account_id, run_at);
CREATE INDEX schedules_product ON schedules (social_account_id, product_id, run_at);
CREATE INDEX schedules_text ON schedules (social_account_id, text_hash);
CREATE INDEX schedules_stage ON schedules (social_account_id, wib_day, stage);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL CHECK (json_valid(value)),
  updated_at INTEGER NOT NULL
);

CREATE TABLE r2_usage_month (
  month_key TEXT PRIMARY KEY,
  stored_bytes INTEGER NOT NULL,
  class_a INTEGER NOT NULL,
  class_b INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE job_runs (
  id TEXT PRIMARY KEY,
  job TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  status TEXT NOT NULL,
  detail TEXT CHECK (detail IS NULL OR json_valid(detail))
);

CREATE TABLE quota_usage (
  metric TEXT NOT NULL,
  window_key TEXT NOT NULL,
  amount INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (metric, window_key)
);

CREATE TABLE totp_secrets (
  id TEXT PRIMARY KEY,
  secret_ciphertext TEXT NOT NULL,
  key_id TEXT NOT NULL,
  last_step INTEGER,
  confirm_jti TEXT,
  confirm_until INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE rate_hits (
  bucket TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  hits INTEGER NOT NULL,
  PRIMARY KEY (bucket, window_start)
);
