-- Running low: who each ingredient is bought from, the warnings already given, the pace of use, and the orders placed with suppliers.

CREATE TABLE suppliers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  -- E.164; the order goes to it by WhatsApp from the owner's phone
  phone TEXT,
  note TEXT,
  active INTEGER NOT NULL DEFAULT 1
);

ALTER TABLE ingredients ADD COLUMN supplier_id TEXT;

-- one row per ingredient a branch is short of, from the moment it is noticed until it is fine again
CREATE TABLE stock_alerts (
  branch_id TEXT NOT NULL,
  ingredient_id TEXT NOT NULL,
  level TEXT NOT NULL,
  ts INTEGER NOT NULL,
  -- the level the owner was last told about, and when; null until told
  told TEXT,
  told_ts INTEGER,
  PRIMARY KEY (branch_id, ingredient_id)
);

-- what a branch uses of each ingredient per day (from its orders of the last two weeks), counted again a few times a day
CREATE TABLE stock_pace (
  branch_id TEXT PRIMARY KEY,
  ts INTEGER NOT NULL,
  data TEXT NOT NULL
);

-- an order placed with a supplier: sent, then received (its lines go into the stock) or cancelled
CREATE TABLE purchase_orders (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL,
  no INTEGER NOT NULL,
  supplier_id TEXT,
  supplier_name TEXT,
  ts INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent',
  -- [{ id, qty, unit, cost }]
  lines TEXT NOT NULL,
  total REAL NOT NULL DEFAULT 0,
  note TEXT,
  by TEXT,
  closed_ts INTEGER
);
CREATE INDEX purchase_orders_branch ON purchase_orders(branch_id, status, ts);
