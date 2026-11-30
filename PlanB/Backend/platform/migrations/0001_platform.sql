-- The platform: the restaurants yousef runs Salas for, each on its own copy, and what they paid.
CREATE TABLE venues (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_phone TEXT,
  url TEXT,
  monthly_price REAL NOT NULL DEFAULT 0,
  trial_ends INTEGER NOT NULL,
  paid_until INTEGER,
  suspended INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  -- the restaurant's Worker proves who it is with this key (only its hash is kept)
  key_hash TEXT NOT NULL,
  created INTEGER NOT NULL,
  -- the last time the restaurant's Worker asked for its status: a copy that stops asking may be down
  last_seen INTEGER
);

CREATE TABLE payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL,
  ts INTEGER NOT NULL,
  amount REAL NOT NULL,
  method TEXT NOT NULL,
  months INTEGER NOT NULL,
  note TEXT
);
CREATE INDEX payments_slug ON payments(slug, ts);
