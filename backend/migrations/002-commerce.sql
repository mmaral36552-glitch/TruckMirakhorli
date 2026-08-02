BEGIN TRANSACTION;

ALTER TABLE content_items RENAME TO content_items_before_commerce;

CREATE TABLE content_items (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('book', 'post', 'section', 'settings')),
  data TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO content_items SELECT * FROM content_items_before_commerce;
DROP TABLE content_items_before_commerce;
CREATE INDEX idx_content_public ON content_items(kind, status, sort_order);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL,
  book_title TEXT NOT NULL,
  email TEXT NOT NULL,
  mobile TEXT NOT NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'IRT',
  authority TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
  ref_id TEXT,
  download_token TEXT UNIQUE,
  download_expires_at TEXT,
  download_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  paid_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_download ON orders(download_token, download_expires_at);

INSERT OR IGNORE INTO content_items VALUES ('site-settings','settings','{}','published',0,datetime('now'),datetime('now'));

COMMIT;
