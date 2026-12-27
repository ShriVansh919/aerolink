CREATE TABLE links (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  url TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  dye INTEGER NOT NULL,
  sample INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  -- Clicks per hour as JSON, keyed by the hour since 1970, so counting one is a single atomic update.
  hours TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  -- Deleted links wait an hour in case of Undo.
  deleted_at INTEGER,
  -- Sample links clear themselves away after a while.
  expires_at INTEGER
);

CREATE INDEX links_by_owner ON links (owner);
