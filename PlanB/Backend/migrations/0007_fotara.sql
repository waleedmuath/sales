-- Jordan's national e-invoicing (JoFotara). One row for every document sent to the tax department: the
-- invoice of a paid order, and its return when a paid order is cancelled. The row is the outbox too: a
-- document that could not be sent is tried again by itself, always as the very same XML, so a sale is
-- never recorded twice. icv is the seller's own counter the system asks for (1, 2, 3, ...): it is given
-- when the document is built, so the numbers run with no gaps even when a queued invoice is dropped.
CREATE TABLE fotara_docs (
  n INTEGER PRIMARY KEY AUTOINCREMENT,
  icv INTEGER UNIQUE,                 -- null until the document is built
  id TEXT NOT NULL UNIQUE,            -- the number printed: INV-000001, RET-000002
  uuid TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL,                 -- invoice | credit
  order_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  total REAL NOT NULL DEFAULT 0,
  input TEXT,                         -- what the XML was built from, so its return mirrors it exactly
  xml TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending', -- pending | accepted | rejected | unknown | void
  qr TEXT,                            -- the QR the system gave back, printed on the receipt
  error TEXT,
  raw TEXT,                           -- the system's last answer, as it came
  tries INTEGER NOT NULL DEFAULT 0,
  next_try INTEGER NOT NULL DEFAULT 0,
  sent_ts INTEGER
);
CREATE UNIQUE INDEX fotara_order_kind ON fotara_docs(order_id, kind);
CREATE INDEX fotara_status ON fotara_docs(status, next_try);
