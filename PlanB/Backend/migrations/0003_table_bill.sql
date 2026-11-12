-- ---------- the shared table bill ----------
-- Several guests scan the same table, each from their own phone. Their unpaid orders at that table
-- make one bill, which they split one of three ways: each pays what they ordered ('own'), the bill is
-- shared equally between `people` ('equal'), or each guest taps the items they had ('items', `claims`
-- maps "<order id>:<line>:<unit>" to the members who shared it).
CREATE TABLE table_bills (
  branch_id TEXT NOT NULL,
  table_id TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'own',
  -- 0: as many as the guests at the table
  people INTEGER NOT NULL DEFAULT 0,
  claims TEXT NOT NULL DEFAULT '{}',
  -- the guests who asked for the bill, with how they want to pay: [{member, name, method, ts}]
  requests TEXT NOT NULL DEFAULT '[]',
  updated INTEGER NOT NULL,
  PRIMARY KEY (branch_id, table_id)
);

-- money taken against one share of a table's bill; `closed` once the whole bill (or that guest's own part) is settled
CREATE TABLE bill_payments (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL,
  table_id TEXT NOT NULL,
  share TEXT NOT NULL,
  label TEXT,
  amount REAL NOT NULL,
  method TEXT NOT NULL,
  ts INTEGER NOT NULL,
  closed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX bill_payments_open ON bill_payments(branch_id, table_id, closed);

-- ---------- allergies & preferences ----------
-- `severe`: the allergies that are dangerous (always hidden from the menu, red ticket "severe" in the kitchen)
-- `dislikes`: ingredients the guest does not want; the menu leaves them out of a dish by itself where the recipe allows
-- `note`: a standing note the kitchen gets with every order of this guest
ALTER TABLE customers ADD COLUMN severe TEXT NOT NULL DEFAULT '[]';
ALTER TABLE customers ADD COLUMN dislikes TEXT NOT NULL DEFAULT '[]';
ALTER TABLE customers ADD COLUMN note TEXT;

-- ---------- the cashier sends a guest's order to the kitchen ----------
-- when the owner turns on "cashierFirst", a guest's order waits (held = 1) until the cashier sends it on
ALTER TABLE orders ADD COLUMN held INTEGER NOT NULL DEFAULT 0;
