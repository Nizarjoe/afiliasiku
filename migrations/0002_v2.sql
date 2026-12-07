ALTER TABLE products ADD COLUMN price_idr INTEGER;
ALTER TABLE products ADD COLUMN image_url TEXT;
ALTER TABLE products ADD COLUMN image_r2_key TEXT;
ALTER TABLE products ADD COLUMN media_id TEXT;
ALTER TABLE products ADD COLUMN source TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE products ADD COLUMN external_item_id TEXT;
ALTER TABLE products ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX products_url ON products (shopee_url);
CREATE UNIQUE INDEX products_item ON products (external_item_id) WHERE external_item_id IS NOT NULL;

ALTER TABLE schedules ADD COLUMN reject_reason TEXT;

CREATE TABLE affiliate_links (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  sub_1 TEXT NOT NULL,
  sub_2 TEXT NOT NULL,
  sub_3 TEXT NOT NULL,
  sub_4 TEXT NOT NULL,
  sub_5 TEXT NOT NULL,
  link TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('rule', 'manual')),
  created_at INTEGER NOT NULL,
  UNIQUE (product_id, platform)
);

CREATE TABLE caption_drafts (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  caption TEXT NOT NULL,
  text_hash TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('ai', 'template')),
  needs_review INTEGER NOT NULL DEFAULT 0 CHECK (needs_review IN (0, 1)),
  review_reason TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (platform, text_hash)
);

CREATE INDEX caption_drafts_hash ON caption_drafts (text_hash);
CREATE INDEX schedules_hash ON schedules (text_hash);

CREATE TABLE week_batches (
  id TEXT PRIMARY KEY,
  week_start TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('draft', 'approved')),
  created_at INTEGER NOT NULL,
  approved_at INTEGER
);

CREATE TABLE batch_items (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  run_at INTEGER NOT NULL,
  wib_day TEXT NOT NULL,
  caption TEXT NOT NULL,
  text_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'queued', 'rejected')),
  schedule_id TEXT,
  reject_reason TEXT,
  UNIQUE (batch_id, platform, wib_day)
);

CREATE TABLE webhook_events (
  source TEXT NOT NULL,
  external_id TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  PRIMARY KEY (source, external_id)
);

CREATE TABLE feed_imports (
  id TEXT PRIMARY KEY,
  r2_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('stored', 'running', 'done', 'failed')),
  rows_ok INTEGER NOT NULL DEFAULT 0,
  rows_bad INTEGER NOT NULL DEFAULT 0,
  cursor_byte INTEGER NOT NULL DEFAULT 0,
  remainder TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE feed_images (
  id TEXT PRIMARY KEY,
  import_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  source_url TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'stored', 'skipped')),
  r2_key TEXT,
  UNIQUE (product_id, source_url)
);

CREATE TABLE oauth_states (
  state TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  verifier TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
