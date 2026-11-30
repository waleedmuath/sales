-- Who did what. Every action that touches money or the setup is written here with the person behind it:
-- a cancelled order (and whether it was already paid), a change to the menu, the settings, the team or
-- the devices. The owner reads it in Admin; nothing in the apps can change or delete a line.
CREATE TABLE audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  branch_id TEXT,
  actor TEXT NOT NULL,
  actor_name TEXT,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX audit_ts ON audit(ts);

-- who cancelled an order, and why
ALTER TABLE orders ADD COLUMN cancelled_by TEXT;
ALTER TABLE orders ADD COLUMN cancel_reason TEXT;

-- a PIN that keeps being guessed locks for longer each time (1, 2, 4 ... 60 minutes); a right PIN clears it
ALTER TABLE staff ADD COLUMN locks INTEGER NOT NULL DEFAULT 0;
