CREATE TABLE IF NOT EXISTS links (
  id TEXT PRIMARY KEY,
  -- 'admin', 'u:' and a user's id, or the hash of a visitor's cookie for sample links.
  owner TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  url TEXT NOT NULL,
  -- Where the admin put this link, such as Resume or LinkedIn.
  place TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  dye INTEGER NOT NULL,
  sample INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  -- Clicks per hour as JSON, keyed by the hour since 1970, so counting one is a single update.
  hours TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  -- Deleted links wait an hour in case of Undo.
  deleted_at INTEGER,
  expires_at INTEGER
);
CREATE INDEX IF NOT EXISTS links_by_owner ON links (owner);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  blocked INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  seen_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  -- Only a hash of the cookie is kept.
  id TEXT PRIMARY KEY,
  user TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

-- One row per visit to one of the admin's links.
CREATE TABLE IF NOT EXISTS visits (
  id TEXT PRIMARY KEY,
  link TEXT NOT NULL REFERENCES links (id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  -- A keyed hash of address and browser, to tell people apart after the address is wiped.
  person TEXT NOT NULL,
  ip TEXT,
  country TEXT,
  region TEXT,
  city TEXT,
  network TEXT,
  device TEXT NOT NULL,
  browser TEXT NOT NULL,
  system TEXT NOT NULL,
  came_from TEXT,
  robot INTEGER NOT NULL DEFAULT 0,
  -- Filled in by t.js on the admin's own sites: time in view, and clicks, taps, keys and scrolls.
  stayed INTEGER,
  acts INTEGER
);
CREATE INDEX IF NOT EXISTS visits_by_time ON visits (at);
CREATE INDEX IF NOT EXISTS visits_by_link ON visits (link, at);
