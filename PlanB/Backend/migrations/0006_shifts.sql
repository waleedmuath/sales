-- The money that actually changed hands, one line each time: an order paid at the till or the table,
-- one guest's share of a split bill, a room's folio at checkout, and a refund (negative) when a paid
-- order is cancelled. Charges to a room are not money yet, so they are not written here.
CREATE TABLE payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  branch_id TEXT NOT NULL,
  kind TEXT NOT NULL,      -- order | share | folio | refund
  ref TEXT,                -- the order id, the table or the room
  method TEXT NOT NULL,    -- cash | card
  amount REAL NOT NULL
);
CREATE INDEX payments_branch_ts ON payments(branch_id, ts);

-- A cashier's shift: opened with the cash in the drawer, closed by a manager who counts it.
-- expected = float + cash taken in the shift; the difference is counted - expected.
CREATE TABLE shifts (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL,
  opened_ts INTEGER NOT NULL,
  opened_by TEXT NOT NULL,
  opened_name TEXT,
  float REAL NOT NULL DEFAULT 0,
  closed_ts INTEGER,
  closed_by TEXT,
  closed_name TEXT,
  cash REAL,
  card REAL,
  refunds REAL,
  expected REAL,
  counted REAL,
  note TEXT
);
CREATE INDEX shifts_branch ON shifts(branch_id, opened_ts);
