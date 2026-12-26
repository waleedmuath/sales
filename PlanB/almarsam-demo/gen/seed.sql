-- PlanB database (Cloudflare D1). Every table names what it belongs to by the shared ids
-- (Shared/ids.ts): branch_id, table_id, member_id, staff_id, item_id, ingredient_id.

-- Settings of the whole chain: currency, tax, time zone. JSON values.
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- ---------- branches ----------
CREATE TABLE branches (
  id TEXT PRIMARY KEY,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  lat REAL,
  lng REAL,
  wifi_ssid TEXT,
  wifi_password TEXT,
  mode TEXT NOT NULL DEFAULT 'open',
  mode_ts INTEGER NOT NULL,
  mode_by TEXT,
  -- what a table's physical call button sends; random per branch, shown to the manager in Staff
  call_key TEXT NOT NULL,
  -- rises on every live change of the branch, so screens can ask "anything new?" cheaply
  rev INTEGER NOT NULL DEFAULT 1,
  ticket_day TEXT,
  ticket_no INTEGER NOT NULL DEFAULT 0,
  signage TEXT,
  signage_rev INTEGER NOT NULL DEFAULT 1,
  identify_until INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL
);

CREATE TABLE branch_tables (
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  seats INTEGER NOT NULL,
  -- rises whenever the table is closed (paid and left, or seen empty): every guest session of the old one ends
  epoch INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (branch_id, id)
);

-- a signed-in guest who is at a table and may order from it (see src/store/presence.ts)
CREATE TABLE table_sessions (
  member_id TEXT NOT NULL,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  table_id TEXT NOT NULL,
  epoch INTEGER NOT NULL,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  PRIMARY KEY (member_id, branch_id, table_id)
);

-- ---------- menu (one for the chain) ----------
CREATE TABLE menu (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL, rev INTEGER NOT NULL);
CREATE TABLE menu_retired (item_id TEXT PRIMARY KEY, data TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE sold_out (
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  PRIMARY KEY (branch_id, item_id)
);

-- ---------- ingredients and stock ----------
CREATE TABLE ingredients (
  id TEXT PRIMARY KEY,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  unit TEXT NOT NULL,
  cost REAL NOT NULL DEFAULT 0,
  min_qty REAL NOT NULL DEFAULT 0,
  par_qty REAL NOT NULL DEFAULT 0,
  shelf_days INTEGER,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE stock (
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  ingredient_id TEXT NOT NULL,
  qty REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (branch_id, ingredient_id)
);
CREATE TABLE stock_moves (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL,
  ingredient_id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  qty REAL NOT NULL,
  kind TEXT NOT NULL,
  ref TEXT,
  unit_cost REAL
);
CREATE INDEX stock_moves_branch ON stock_moves(branch_id, ts);

-- ---------- guests ----------
CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  birthday TEXT,
  allergies TEXT NOT NULL DEFAULT '[]',
  diets TEXT NOT NULL DEFAULT '[]',
  filter TEXT NOT NULL DEFAULT 'warn',
  milk TEXT,
  sweet TEXT,
  points INTEGER NOT NULL DEFAULT 0,
  rewards_used INTEGER NOT NULL DEFAULT 0,
  since INTEGER NOT NULL,
  last_visit INTEGER,
  last_branch TEXT,
  gift_year INTEGER,
  -- the owner stopped this guest from ordering
  blocked INTEGER NOT NULL DEFAULT 0,
  marketing INTEGER NOT NULL DEFAULT 0,
  lang TEXT NOT NULL DEFAULT 'ar'
);

-- one-time codes sent by SMS
CREATE TABLE otp (
  phone TEXT NOT NULL,
  purpose TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires INTEGER NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (phone, purpose)
);

CREATE TABLE rate_limits (key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, n INTEGER NOT NULL);

-- a signed-in guest (customer), the owner (owner), or a paired screen or camera of a branch (device)
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  subject TEXT NOT NULL,
  branch_id TEXT,
  label TEXT,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE INDEX sessions_subject ON sessions(kind, subject);

-- owners besides those in OWNER_PHONES
CREATE TABLE owners (phone TEXT PRIMARY KEY, name TEXT, created INTEGER NOT NULL);

-- short-lived codes that pair a new screen or camera with a branch
CREATE TABLE pairing_codes (
  code TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL,
  expires INTEGER NOT NULL
);

-- ---------- team ----------
CREATE TABLE staff (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  pin_salt TEXT NOT NULL,
  shift TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  wrong_pins INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL
);
CREATE INDEX staff_branch ON staff(branch_id);

CREATE TABLE attendance (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL,
  staff_id TEXT NOT NULL,
  in_ts INTEGER NOT NULL,
  out_ts INTEGER
);
CREATE INDEX attendance_branch ON attendance(branch_id, in_ts);

-- ---------- live floor ----------
CREATE TABLE devices (
  id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  screen TEXT NOT NULL,
  last_seen INTEGER NOT NULL,
  PRIMARY KEY (branch_id, id)
);

CREATE TABLE table_calls (
  branch_id TEXT NOT NULL,
  table_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  ts INTEGER NOT NULL,
  member_id TEXT,
  PRIMARY KEY (branch_id, table_id, kind)
);
CREATE TABLE button_presses (branch_id TEXT NOT NULL, table_id TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (branch_id, table_id));

CREATE TABLE baskets (branch_id TEXT PRIMARY KEY, data TEXT NOT NULL, ts INTEGER NOT NULL);

-- ---------- orders ----------
-- a guest's order from their table is unpaid until the waiter collects it; its loyalty stamp comes with the payment
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL,
  no INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  table_id TEXT NOT NULL,
  takeaway INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  stations TEXT NOT NULL,
  cancelled INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL,
  lines TEXT NOT NULL,
  pay TEXT,
  paid INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  member_id TEXT,
  guest TEXT,
  allergy TEXT,
  subtotal REAL NOT NULL,
  discount REAL NOT NULL DEFAULT 0,
  discount_reason TEXT,
  -- included in total; the reports leave it out of the revenue
  tax REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL,
  usage TEXT,
  cost REAL NOT NULL DEFAULT 0,
  costed INTEGER NOT NULL DEFAULT 0,
  pointed INTEGER NOT NULL DEFAULT 0,
  rewarded INTEGER NOT NULL DEFAULT 0,
  ready_ts INTEGER,
  done_ts INTEGER,
  late_alerted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX orders_branch_ts ON orders(branch_id, ts);
CREATE INDEX orders_branch_open ON orders(branch_id, cancelled, status);
CREATE INDEX orders_member ON orders(member_id, ts);

-- ---------- waste ----------
CREATE TABLE waste (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  qty REAL NOT NULL,
  reason TEXT NOT NULL,
  note TEXT,
  cost REAL NOT NULL
);
CREATE INDEX waste_branch ON waste(branch_id, ts);

-- ---------- what guests say ----------
-- a rating of one order by its guest, after the meal
CREATE TABLE reviews (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL,
  order_id TEXT NOT NULL UNIQUE,
  member_id TEXT NOT NULL,
  table_id TEXT,
  ts INTEGER NOT NULL,
  rating INTEGER NOT NULL,
  tags TEXT NOT NULL DEFAULT '[]',
  text TEXT
);
CREATE INDEX reviews_branch ON reviews(branch_id, ts);

-- anonymous notes from the table
CREATE TABLE feedback (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL,
  table_id TEXT,
  ts INTEGER NOT NULL,
  rating INTEGER NOT NULL,
  tags TEXT NOT NULL DEFAULT '[]',
  text TEXT
);
CREATE INDEX feedback_branch ON feedback(branch_id, ts);

-- a guest opened the app from a table's sticker
CREATE TABLE scans (id TEXT PRIMARY KEY, branch_id TEXT NOT NULL, table_id TEXT, member_id TEXT, ts INTEGER NOT NULL);
CREATE INDEX scans_branch ON scans(branch_id, ts);

-- ---------- cameras ----------
CREATE TABLE cameras (branch_id TEXT NOT NULL, id TEXT NOT NULL, last_seen INTEGER NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (branch_id, id));
CREATE TABLE occupancy (
  branch_id TEXT NOT NULL,
  table_id TEXT NOT NULL,
  people INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  camera TEXT NOT NULL,
  -- when the table filled up; set while people > 0
  since INTEGER,
  -- when it was last seen empty after a stay; the table closes when this has lasted a few minutes
  empty_since INTEGER,
  PRIMARY KEY (branch_id, table_id)
);
-- one stay at a table, from the moment people sat to the moment the last one left
CREATE TABLE table_visits (id TEXT PRIMARY KEY, branch_id TEXT NOT NULL, table_id TEXT NOT NULL, start INTEGER NOT NULL, end INTEGER NOT NULL, peak INTEGER NOT NULL);
CREATE INDEX table_visits_branch ON table_visits(branch_id, start);
CREATE TABLE visits (branch_id TEXT NOT NULL, day TEXT NOT NULL, entered INTEGER NOT NULL DEFAULT 0, left_count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (branch_id, day));
CREATE TABLE lost_items (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL,
  table_id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  objects TEXT NOT NULL,
  member_id TEXT,
  notified INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open'
);
CREATE INDEX lost_items_branch ON lost_items(branch_id, status);

-- ---------- what the screens show (activity feed) ----------
CREATE TABLE events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  type TEXT NOT NULL,
  payload TEXT NOT NULL
);
CREATE INDEX events_branch ON events(branch_id, seq);

-- ---------- wallet passes ----------
CREATE TABLE apple_registrations (
  device_id TEXT NOT NULL,
  serial TEXT NOT NULL,
  push_token TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (device_id, serial)
);
CREATE INDEX apple_registrations_serial ON apple_registrations(serial);
-- when each member's pass last changed; Apple asks "what changed since"
CREATE TABLE passes (
  member_id TEXT PRIMARY KEY,
  auth_token TEXT NOT NULL,
  updated INTEGER NOT NULL,
  -- the latest message from the café, shown on the back of the pass
  message TEXT,
  google INTEGER NOT NULL DEFAULT 0,
  apple INTEGER NOT NULL DEFAULT 0
);

-- ---------- what the owner sends ----------
CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  -- {"branch": id | null, "audience": "all" | "members" | "inactive" ...}
  target TEXT NOT NULL,
  channels TEXT NOT NULL,
  send_at INTEGER NOT NULL,
  status TEXT NOT NULL,
  created INTEGER NOT NULL,
  sent_at INTEGER,
  stats TEXT
);
CREATE INDEX notifications_due ON notifications(status, send_at);

CREATE TABLE campaigns (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  params TEXT NOT NULL,
  message_ar TEXT NOT NULL,
  message_en TEXT NOT NULL,
  channels TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  cooldown_days INTEGER NOT NULL DEFAULT 30,
  created INTEGER NOT NULL,
  last_run INTEGER
);

-- every message sent to a guest, so nobody gets the same offer twice and the owner sees what went out
CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  source TEXT NOT NULL,
  ref TEXT,
  ts INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  error TEXT
);
CREATE INDEX messages_member ON messages(member_id, source, ref, ts);
CREATE INDEX messages_ts ON messages(ts);

-- Sound system: the speakers of a branch are grouped in zones (hall, terrace), each played by a device.
-- `audio` is the setup (tracks, playlists, zones), `audio_live` what every zone is doing now (playing, volume, playlist).
ALTER TABLE branches ADD COLUMN audio TEXT;
ALTER TABLE branches ADD COLUMN audio_live TEXT;
ALTER TABLE branches ADD COLUMN audio_rev INTEGER NOT NULL DEFAULT 1;

-- What each zone's player last said it was playing. It changes every few seconds, so it is not part of audio_rev.
CREATE TABLE audio_status (
  branch_id TEXT NOT NULL,
  zone INTEGER NOT NULL,
  track_id TEXT,
  playing INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  ts INTEGER NOT NULL,
  PRIMARY KEY (branch_id, zone)
);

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

-- Hotel mode: an order charged to the room (pay = 'room') stays on the room's folio until reception
-- settles it at checkout. folio_closed marks it settled, folio_pay how the guest finally paid.
ALTER TABLE orders ADD COLUMN folio_closed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN folio_pay TEXT;
CREATE INDEX orders_folio ON orders(branch_id, pay, folio_closed);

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

-- "Goes well with your order" (Shared/menu/suggest.ts): what each branch's guests order together, counted
-- from its paid history and kept here so the guests' phones get it in one small read. Counts only.
CREATE TABLE pair_models (
  branch_id TEXT PRIMARY KEY,
  ts INTEGER NOT NULL,     -- when it was counted
  data TEXT NOT NULL       -- PairModel as JSON
);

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

-- The table's link carries a key. When the table's check is closed (paid, or the waiter closes the table,
-- or nobody did anything there for two hours) the key is cleared: every old link stops working, and the
-- table waits for the staff to open it again, which makes a new key (and a new link) for the next guests.
ALTER TABLE branch_tables ADD COLUMN link_key TEXT;
ALTER TABLE branch_tables ADD COLUMN last_seen INTEGER;
UPDATE branch_tables SET link_key = lower(hex(randomblob(4)));

-- One printed QR / NFC sticker per table, with no key in it. Who may order is decided at the table:
--   table_sessions.state  'ok'   the guest is seated (the waiter let the first phone in, or a phone already
--                                at the table said a new phone's order was theirs)
--                         'new'  a phone joined an open table: its orders wait for the table to say "yes, ours"
--                         'seat' the first phone at a table: waits for the waiter to let it in
--                         'out'  the table said "not ours": this phone orders nothing at this visit
--   orders.vouch          'ask' waiting for the phones at the table, 'yes' they said it is theirs, 'no' they did not
ALTER TABLE table_sessions ADD COLUMN state TEXT NOT NULL DEFAULT 'ok';
ALTER TABLE orders ADD COLUMN vouch TEXT;

INSERT OR REPLACE INTO branches (id, name_ar, name_en, wifi_ssid, wifi_password, mode, mode_ts, call_key, created) VALUES ('test', 'المرسم - مادبا', 'Almarsam - Madaba', 'Almarsam Guest', 'almarsam2025', 'open', 1798274688231, 'dev-call-key', 1798274688231);
INSERT OR IGNORE INTO branch_tables (branch_id, id, seats, link_key) VALUES ('test', '01', 2, lower(hex(randomblob(4))));
INSERT OR IGNORE INTO branch_tables (branch_id, id, seats, link_key) VALUES ('test', '02', 2, lower(hex(randomblob(4))));
INSERT OR IGNORE INTO branch_tables (branch_id, id, seats, link_key) VALUES ('test', '03', 2, lower(hex(randomblob(4))));
INSERT OR IGNORE INTO branch_tables (branch_id, id, seats, link_key) VALUES ('test', '04', 2, lower(hex(randomblob(4))));
INSERT OR IGNORE INTO branch_tables (branch_id, id, seats, link_key) VALUES ('test', '05', 4, lower(hex(randomblob(4))));
INSERT OR IGNORE INTO branch_tables (branch_id, id, seats, link_key) VALUES ('test', '06', 4, lower(hex(randomblob(4))));
INSERT OR IGNORE INTO branch_tables (branch_id, id, seats, link_key) VALUES ('test', '07', 4, lower(hex(randomblob(4))));
INSERT OR IGNORE INTO branch_tables (branch_id, id, seats, link_key) VALUES ('test', '08', 4, lower(hex(randomblob(4))));
INSERT OR IGNORE INTO branch_tables (branch_id, id, seats, link_key) VALUES ('test', '09', 4, lower(hex(randomblob(4))));
INSERT OR IGNORE INTO branch_tables (branch_id, id, seats, link_key) VALUES ('test', '10', 6, lower(hex(randomblob(4))));
INSERT OR IGNORE INTO branch_tables (branch_id, id, seats, link_key) VALUES ('test', '11', 6, lower(hex(randomblob(4))));
INSERT OR IGNORE INTO branch_tables (branch_id, id, seats, link_key) VALUES ('test', '12', 6, lower(hex(randomblob(4))));
INSERT OR REPLACE INTO staff (id, branch_id, name, role, pin_hash, pin_salt, created) VALUES ('st-test-manager', 'test', 'أبو يوسف (مشرف)', 'manager', 'd4ce72a82996a6bcff03f21fc8c87e7d1562c68b999ceb994d7ccd838d2a3d5d', 'a13e0408e19afc6e5f887d9954aee423', 1798274688231);
INSERT OR REPLACE INTO staff (id, branch_id, name, role, pin_hash, pin_salt, created) VALUES ('st-test-cashier', 'test', 'ليث (كاشير)', 'cashier', 'da61b81bcad4148efd77d0e9df36844382c19087c7360043ebacbddd03c32643', 'aa293bcdcf8fad548c985a906f0fcb18', 1798274688231);
INSERT OR REPLACE INTO staff (id, branch_id, name, role, pin_hash, pin_salt, created) VALUES ('st-test-waiter', 'test', 'سند (نادل)', 'waiter', '60e22f9ad963adcaa1cd1166e1aab82631d240f23fb2f08baf0149858f8a154d', '43a47f47f2f1399c397025c459b34551', 1798274688231);
INSERT OR REPLACE INTO staff (id, branch_id, name, role, pin_hash, pin_salt, created) VALUES ('st-test-kitchen', 'test', 'رامي (مطبخ)', 'kitchen', '120407291f630afbbfcd30c9d4bf82b7ec3c37b8ac87b9d6bd69f79f7a3d2094', '9675fa6485dd087fa97df8f412e30f2c', 1798274688231);
INSERT OR REPLACE INTO customers (id, phone, name, birthday, allergies, since, marketing, lang) VALUES ('TESTCARD', '+962790000002', 'ضيف المرسم', '1995-06-15', '["treenuts"]', 1798274688231, 1, 'ar');
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('beans', 'حبوب إسبريسو', 'Espresso beans', 'g', 0.03, 500, 3000, 60, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'beans', 2400);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('milk_whole', 'حليب كامل الدسم', 'Whole milk', 'ml', 0.001, 2000, 10000, 7, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'milk_whole', 8000);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('milk_oat', 'حليب شوفان', 'Oat milk', 'ml', 0.002, 1000, 5000, 14, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'milk_oat', 3000);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('milk_almond', 'حليب لوز', 'Almond milk', 'ml', 0.0022, 1000, 5000, 14, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'milk_almond', 700);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('milk_lf', 'حليب بدون لاكتوز', 'Lactose-free milk', 'ml', 0.0015, 1000, 5000, 10, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'milk_lf', 3000);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('caramel', 'صوص كراميل', 'Caramel sauce', 'ml', 0.01, 200, 1000, 30, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'caramel', 900);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('choc_sauce', 'صوص شوكولاتة', 'Chocolate sauce', 'ml', 0.008, 200, 1000, 30, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'choc_sauce', 800);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('pistachio', 'صوص فستق', 'Pistachio sauce', 'ml', 0.02, 200, 1000, 30, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'pistachio', 600);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('condensed', 'حليب مكثف', 'Condensed milk', 'ml', 0.006, 300, 1500, 30, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'condensed', 1200);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('whipped', 'كريمة مخفوقة', 'Whipped cream', 'ml', 0.004, 300, 2000, 5, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'whipped', 1500);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('dough', 'عجينة بيتزا', 'Pizza dough', 'pcs', 0.25, 5, 30, 3, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'dough', 18);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('mozzarella', 'جبنة موزاريلا', 'Mozzarella', 'g', 0.008, 1000, 5000, 10, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'mozzarella', 3500);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('pepperoni', 'بيبروني', 'Pepperoni', 'g', 0.012, 400, 2000, 14, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'pepperoni', 1400);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('chicken', 'صدر دجاج', 'Chicken breast', 'g', 0.006, 1500, 6000, 3, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'chicken', 4000);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('bun', 'خبز بريوش', 'Brioche bun', 'pcs', 0.2, 10, 40, 3, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'bun', 25);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('fries', 'بطاطا مجمّدة', 'Frozen fries', 'g', 0.002, 2000, 10000, 90, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'fries', 7000);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('pasta', 'سباغيتي', 'Spaghetti', 'g', 0.002, 1000, 5000, 180, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'pasta', 3000);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('pesto', 'صوص بيستو', 'Pesto', 'g', 0.015, 300, 1500, 7, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'pesto', 900);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('halloumi', 'جبنة حلوم', 'Halloumi', 'g', 0.009, 400, 2000, 14, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'halloumi', 1100);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('spinach', 'سبانخ طازجة', 'Fresh spinach', 'g', 0.004, 300, 1500, 3, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'spinach', 250);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('cheesecake', 'قطعة تشيز كيك', 'Cheesecake slice', 'pcs', 1.2, 4, 16, 3, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'cheesecake', 10);
INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES ('cup', 'كوب سفري', 'Takeaway cup', 'pcs', 0.05, 50, 300, NULL, 1);
INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', 'cup', 260);
INSERT OR REPLACE INTO menu (id, data, rev) VALUES (1, '{"categories":[{"id":"signature","en":"Almarsam Signature","ar":"توقيع المرسم","kind":"drink","station":"bar","items":[{"id":"almarsam_latte","en":"Almarsam Latte","ar":"لاتيه المرسم","price":2.75,"al":["dairy"],"image":"/assets/images/coffee/GLASS-3.webp","w":700,"h":766,"dAr":"وصفة البيت: إسبريسو مع حليب وصوص خاص، بارد أو سخن.","dEn":"House recipe: espresso, milk and our own sauce, hot or iced.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}],"milk":true,"recipe":[{"ing":"beans","qty":18},{"ing":"milk","qty":200},{"ing":"caramel","qty":15,"removable":true,"extra":0.5}],"parts":[{"g":"beans","list":["إسبريسو"]},{"g":"milk","list":["حليب"]},{"g":"flavor","list":["صوص خاص"]}]},{"id":"rose_latte","en":"Rose Latte","ar":"لاتيه الورد","price":2.75,"al":["dairy"],"image":"/assets/images/coffee/GLASS-4.webp","w":700,"h":766,"dAr":"لاتيه بماء الورد ولمسة حلاوة خفيفة.","dEn":"Latte with rose water and a light sweetness.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}],"milk":true,"recipe":[{"ing":"beans","qty":18},{"ing":"milk","qty":200}],"parts":[{"g":"beans","list":["إسبريسو"]},{"g":"milk","list":["حليب"]},{"g":"flavor","list":["ماء الورد"]}]},{"id":"pistachio_latte","en":"Pistachio Latte","ar":"لاتيه الفستق","price":2.95,"al":["dairy","treenuts"],"image":"/assets/images/coffee/GLASS-2.webp","w":700,"h":766,"dAr":"إسبريسو وحليب وصوص فستق حلبي.","dEn":"Espresso, milk and pistachio sauce.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}],"milk":true,"recipe":[{"ing":"beans","qty":18},{"ing":"milk","qty":200},{"ing":"pistachio","qty":25,"removable":false,"extra":0.75}],"parts":[{"g":"beans","list":["إسبريسو"]},{"g":"milk","list":["حليب"]},{"g":"flavor","list":["صوص فستق حلبي"]}]},{"id":"caramel_cinnamon","en":"Cinnamon Caramel Latte","ar":"لاتيه قرفة وكراميل","price":2.75,"al":["dairy"],"image":"/assets/images/coffee/GLASS-5.webp","w":700,"h":766,"dAr":"لاتيه بالقرفة وصوص الكراميل.","dEn":"Latte with cinnamon and caramel sauce.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}],"milk":true,"recipe":[{"ing":"beans","qty":18},{"ing":"milk","qty":200},{"ing":"caramel","qty":20,"removable":true,"extra":0.5}],"parts":[{"g":"beans","list":["إسبريسو"]},{"g":"milk","list":["حليب"]},{"g":"flavor","list":["قرفة","كراميل"]}]},{"id":"v60","en":"V60 Filter","ar":"قهوة مقطّرة V60","price":2.5,"al":[],"image":"/assets/images/coffee/GLASS-8.webp","w":700,"h":766,"dAr":"قهوة مختصة مقطّرة باليد، محمصة حسب اليوم.","dEn":"Hand-poured specialty filter coffee.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.36,"factor":1}],"recipe":[{"ing":"beans","qty":20}],"parts":[{"g":"beans","list":["قهوة مختصة"]}]},{"id":"karak","en":"Karak Tea","ar":"شاي كرك","price":1.75,"al":["dairy"],"image":"/assets/images/coffee/GLASS-5.webp","w":700,"h":766,"dAr":"شاي بالحليب والهيل على الطريقة الخليجية.","dEn":"Spiced milk tea with cardamom.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.36,"factor":1}],"recipe":[{"ing":"milk","qty":180}],"parts":[{"g":"milk","list":["حليب"]},{"g":"flavor","list":["شاي","هيل"]}]}],"goesWith":["sweets"],"descGroups":[{"id":"beans","ar":"البن","en":"Coffee beans"},{"id":"milk","ar":"الحليب","en":"Milk"},{"id":"flavor","ar":"النكهات","en":"Flavours"}]},{"id":"hot","en":"Hot Coffee","ar":"قهوة ساخنة","kind":"drink","station":"bar","items":[{"id":"espresso","en":"Espresso","ar":"إسبريسو","price":1.5,"al":[],"image":"/assets/images/coffee/GLASS-8.webp","w":700,"h":766,"dAr":"شوت إسبريسو من حبوب مختصة.","dEn":"A shot of specialty espresso.","sizes":[{"id":"M","ar":"سينجل","en":"Single","price":0,"scale":1.1,"factor":1},{"id":"L","ar":"دبل","en":"Double","price":0.5,"scale":1.25,"factor":2}],"recipe":[{"ing":"beans","qty":18}]},{"id":"americano","en":"Americano","ar":"أمريكانو","price":2,"al":[],"image":"/assets/images/coffee/GLASS-8.webp","w":700,"h":766,"dAr":"إسبريسو مع ماء ساخن.","dEn":"Espresso topped up with hot water.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}],"recipe":[{"ing":"beans","qty":18}]},{"id":"cortado","en":"Cortado","ar":"كورتادو","price":2.25,"al":["dairy"],"image":"/assets/images/coffee/GLASS-5.webp","w":700,"h":766,"dAr":"إسبريسو مع كمية قليلة من الحليب المبخّر.","dEn":"Espresso cut with a little steamed milk.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.36,"factor":1}],"milk":true,"recipe":[{"ing":"beans","qty":18},{"ing":"milk","qty":60}]},{"id":"flat_white","en":"Flat White","ar":"فلات وايت","price":2.5,"al":["dairy"],"image":"/assets/images/coffee/GLASS-5.webp","w":700,"h":766,"dAr":"دبل إسبريسو مع حليب مخملي ناعم.","dEn":"Double espresso with silky milk.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.36,"factor":1}],"milk":true,"recipe":[{"ing":"beans","qty":20},{"ing":"milk","qty":150}]},{"id":"cappuccino","en":"Cappuccino","ar":"كابتشينو","price":2.5,"al":["dairy"],"image":"/assets/images/coffee/GLASS-5.webp","w":700,"h":766,"dAr":"إسبريسو مع رغوة حليب كثيفة.","dEn":"Espresso with thick milk foam.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}],"milk":true,"recipe":[{"ing":"beans","qty":18},{"ing":"milk","qty":180}]},{"id":"latte","en":"Latte","ar":"لاتيه","price":2.5,"al":["dairy"],"image":"/assets/images/coffee/GLASS-2.webp","w":700,"h":766,"dAr":"إسبريسو مع حليب مبخّر وطبقة رغوة خفيفة.","dEn":"Espresso, steamed milk, light foam.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}],"milk":true,"recipe":[{"ing":"beans","qty":18},{"ing":"milk","qty":220}]},{"id":"mocha","en":"Mocha","ar":"موكا","price":2.75,"al":["dairy"],"image":"/assets/images/coffee/GLASS-1.webp","w":700,"h":766,"dAr":"إسبريسو وشوكولاتة وحليب.","dEn":"Espresso, chocolate and milk.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}],"milk":true,"recipe":[{"ing":"beans","qty":18},{"ing":"milk","qty":180},{"ing":"choc_sauce","qty":25,"removable":true,"extra":0.5}]},{"id":"spanish_latte","en":"Spanish Latte","ar":"سبانش لاتيه","price":2.75,"al":["dairy"],"image":"/assets/images/coffee/GLASS-3.webp","w":700,"h":766,"dAr":"لاتيه مع حليب مكثّف محلّى.","dEn":"Latte sweetened with condensed milk.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}],"milk":true,"recipe":[{"ing":"beans","qty":18},{"ing":"milk","qty":180},{"ing":"condensed","qty":30,"removable":false}]},{"id":"turkish","en":"Turkish Coffee","ar":"قهوة تركية","price":1.5,"al":[],"image":"/assets/images/coffee/GLASS-8.webp","w":700,"h":766,"dAr":"قهوة تركي على الأصول، سادة أو مع سكر.","dEn":"Traditional Turkish coffee.","sizes":[{"id":"M","ar":"سينجل","en":"Single","price":0,"scale":1.1,"factor":1},{"id":"L","ar":"دبل","en":"Double","price":0.75,"scale":1.25,"factor":2}],"recipe":[{"ing":"beans","qty":10}]}],"goesWith":["sweets"]},{"id":"cold","en":"Cold Drinks","ar":"مشروبات باردة","kind":"drink","station":"bar","items":[{"id":"iced_americano","en":"Iced Americano","ar":"آيس أمريكانو","price":2,"al":[],"image":"/assets/images/coffee/GLASS-0.webp","w":700,"h":766,"dAr":"إسبريسو وماء بارد فوق الثلج.","dEn":"Espresso and cold water over ice.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}],"recipe":[{"ing":"beans","qty":18},{"ing":"cup","qty":1}]},{"id":"iced_latte","en":"Iced Latte","ar":"آيس لاتيه","price":2.5,"al":["dairy"],"image":"/assets/images/coffee/GLASS-3.webp","w":700,"h":766,"dAr":"إسبريسو مع حليب بارد وثلج.","dEn":"Espresso, cold milk and ice.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}],"milk":true,"recipe":[{"ing":"beans","qty":18},{"ing":"milk","qty":200}]},{"id":"iced_spanish","en":"Iced Spanish Latte","ar":"آيس سبانش لاتيه","price":2.75,"al":["dairy"],"image":"/assets/images/coffee/GLASS-3.webp","w":700,"h":766,"dAr":"سبانش لاتيه بارد بالحليب المكثّف.","dEn":"Iced latte with condensed milk.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}],"milk":true,"recipe":[{"ing":"beans","qty":18},{"ing":"milk","qty":180},{"ing":"condensed","qty":30}]},{"id":"iced_mocha","en":"Iced Mocha","ar":"آيس موكا","price":2.75,"al":["dairy"],"image":"/assets/images/coffee/GLASS-1.webp","w":700,"h":766,"dAr":"موكا باردة مع كريمة.","dEn":"Iced mocha with cream.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}],"milk":true,"recipe":[{"ing":"beans","qty":18},{"ing":"milk","qty":150},{"ing":"choc_sauce","qty":25,"removable":true,"extra":0.5},{"ing":"whipped","qty":30,"removable":true}]},{"id":"iced_caramel_macchiato","en":"Iced Caramel Macchiato","ar":"آيس كراميل ماكياتو","price":2.75,"al":["dairy"],"image":"/assets/images/coffee/GLASS-3.webp","w":700,"h":766,"dAr":"حليب بارد وفانيلا وإسبريسو وصوص كراميل.","dEn":"Cold milk, vanilla, espresso and caramel.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}],"milk":true,"recipe":[{"ing":"beans","qty":18},{"ing":"milk","qty":200},{"ing":"caramel","qty":20,"removable":true,"extra":0.5}]},{"id":"frappuccino","en":"Frappuccino","ar":"فرابتشينو","price":2.75,"al":["dairy"],"image":"/assets/images/coffee/GLASS-7.webp","w":700,"h":766,"dAr":"قهوة مثلّجة مخفوقة مع كريمة.","dEn":"Blended iced coffee with cream.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}],"milk":true,"recipe":[{"ing":"beans","qty":18},{"ing":"milk","qty":150},{"ing":"whipped","qty":40,"removable":true,"extra":0.5}]},{"id":"iced_tea","en":"Iced Tea","ar":"آيس تي","price":2,"al":[],"image":"/assets/images/coffee/GLASS-0.webp","w":700,"h":766,"dAr":"شاي مثلّج بالليمون أو الخوخ.","dEn":"Iced tea, lemon or peach.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}]},{"id":"mojito","en":"Mojito","ar":"موهيتو","price":2.5,"al":[],"image":"/assets/images/coffee/GLASS-6.webp","w":700,"h":766,"dAr":"ليمون ونعناع وصودا، بنكهات (فراولة، بلو، باشن).","dEn":"Lime, mint and soda; strawberry, blue or passion.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}]},{"id":"milkshake","en":"Milkshake","ar":"ميلك شيك","price":2.75,"al":["dairy"],"image":"/assets/images/coffee/GLASS-7.webp","w":700,"h":766,"dAr":"ميلك شيك فانيلا أو شوكولاتة أو فراولة.","dEn":"Vanilla, chocolate or strawberry milkshake.","sizes":[{"id":"M","ar":"عادي","en":"Regular","price":0,"scale":1.3,"factor":1},{"id":"L","ar":"كبير","en":"Large","price":0.5,"scale":1.5,"factor":1}],"recipe":[{"ing":"milk","qty":200},{"ing":"whipped","qty":30,"removable":true}]}],"goesWith":["sweets"]},{"id":"food","en":"Food","ar":"أكل","kind":"food","station":"kitchen","items":[{"id":"pepperoni_pizza","en":"Pepperoni Pizza","ar":"بيتزا بيبروني","price":6.5,"al":["gluten","dairy"],"image":"/assets/images/almarsam/pepperoni-pizza.webp","w":507,"h":640,"dAr":"عجينة رقيقة وصلصة طماطم وموزاريلا وبيبروني.","dEn":"Thin dough, tomato sauce, mozzarella and pepperoni.","recipe":[{"ing":"dough","qty":1},{"ing":"mozzarella","qty":150,"removable":true,"extra":0.75},{"ing":"pepperoni","qty":80,"removable":true,"extra":1}],"parts":[{"g":"bread","list":["عجينة رقيقة"]},{"g":"cheese","list":["موزاريلا"]},{"g":"meat","list":["بيبروني"]},{"g":"sauce","list":["صلصة طماطم"]}]},{"id":"chicken_sandwich","en":"Chicken Sandwich & Fries","ar":"ساندويش دجاج مع بطاطا","price":5.25,"al":["gluten","eggs"],"image":"/assets/images/almarsam/chicken-sandwich-fries.webp","w":640,"h":640,"dAr":"دجاج مشوي بخبز بريوش مع بطاطا وصوص.","dEn":"Grilled chicken in a brioche bun with fries and sauce.","recipe":[{"ing":"bun","qty":1},{"ing":"chicken","qty":160},{"ing":"fries","qty":150,"removable":true}],"parts":[{"g":"bread","list":["خبز بريوش"]},{"g":"veg","list":["بطاطا"]},{"g":"meat","list":["دجاج مشوي"]},{"g":"sauce","list":["صوص"]}]},{"id":"pesto_pasta","en":"Pesto Pasta","ar":"باستا بيستو","price":5.75,"al":["gluten","dairy","treenuts"],"image":"/assets/images/almarsam/pesto-pasta.webp","w":640,"h":640,"dAr":"سباغيتي بصوص البيستو مع شرائح بارميزان.","dEn":"Spaghetti in pesto with parmesan shavings.","recipe":[{"ing":"pasta","qty":150},{"ing":"pesto","qty":60}],"parts":[{"g":"bread","list":["سباغيتي"]},{"g":"cheese","list":["بارميزان"]},{"g":"sauce","list":["بيستو"]}]},{"id":"halloumi_salad","en":"Spinach Halloumi Salad","ar":"سلطة سبانخ بالحلوم","price":4.5,"al":["dairy"],"image":"/assets/images/almarsam/spinach-halloumi-strawberry-salad.webp","w":640,"h":640,"dAr":"سبانخ طازجة وحلوم مشوي وفراولة.","dEn":"Fresh spinach, grilled halloumi and strawberry.","recipe":[{"ing":"spinach","qty":80},{"ing":"halloumi","qty":90,"removable":true,"extra":1}],"parts":[{"g":"veg","list":["سبانخ"]},{"g":"fruit","list":["فراولة"]},{"g":"cheese","list":["حلوم مشوي"]}]},{"id":"fries","en":"French Fries","ar":"بطاطا مقلية","price":2.25,"al":[],"image":"/assets/images/almarsam/french-fries-ketchup.webp","w":640,"h":640,"dAr":"بطاطا مقرمشة مع كاتشب.","dEn":"Crispy fries with ketchup.","recipe":[{"ing":"fries","qty":200}],"parts":[{"g":"veg","list":["بطاطا"]},{"g":"sauce","list":["كاتشب"]}]}],"goesWith":["cold"],"descGroups":[{"id":"bread","ar":"خبز وعجين","en":"Bread & dough"},{"id":"veg","ar":"خضار","en":"Vegetables"},{"id":"fruit","ar":"فواكه","en":"Fruit"},{"id":"cheese","ar":"أجبان","en":"Cheese"},{"id":"meat","ar":"لحوم ودجاج","en":"Meat & chicken"},{"id":"sauce","ar":"صوصات","en":"Sauces"}]},{"id":"sweets","en":"Sweets","ar":"حلويات","kind":"food","station":"kitchen","items":[{"id":"cheesecake","en":"Cheesecake","ar":"تشيز كيك","price":3.5,"al":["dairy","gluten","eggs"],"image":"/assets/images/treat/TREAT_0.webp","w":620,"h":634,"dAr":"تشيز كيك كريمي على قاعدة بسكويت.","dEn":"Creamy cheesecake on a biscuit base.","recipe":[{"ing":"cheesecake","qty":1}],"parts":[{"g":"bread","list":["قاعدة بسكويت"]},{"g":"cheese","list":["جبنة كريمية"]}]},{"id":"brownie","en":"Chocolate Brownie","ar":"براونيز شوكولاتة","price":2.5,"al":["gluten","eggs","dairy"],"image":"/assets/images/treat/TREAT_4.webp","w":620,"h":634,"dAr":"براونيز غنية بالشوكولاتة.","dEn":"Rich chocolate brownie.","parts":[{"g":"cream","list":["شوكولاتة"]}]},{"id":"cookie","en":"Chocolate Chip Cookie","ar":"كوكيز شوكولاتة","price":1.5,"al":["gluten","dairy","eggs"],"image":"/assets/images/treat/TREAT_6.webp","w":620,"h":634,"dAr":"كوكيز طرية بقطع الشوكولاتة.","dEn":"Soft cookie with chocolate chunks.","parts":[{"g":"cream","list":["قطع شوكولاتة"]}]},{"id":"donut","en":"Donut","ar":"دونات","price":1.5,"al":["gluten","eggs","dairy"],"image":"/assets/images/treat/TREAT_1.webp","w":620,"h":634,"dAr":"دونات محشية ومغطاة.","dEn":"Filled, glazed donut."}],"descGroups":[{"id":"bread","ar":"خبز وعجين","en":"Bread & dough"},{"id":"cheese","ar":"أجبان","en":"Cheese"},{"id":"cream","ar":"كريمة وشوكولاتة","en":"Cream & chocolate"}]}],"stations":[{"id":"bar","ar":"البار","en":"Bar"},{"id":"kitchen","ar":"المطبخ","en":"Kitchen"}]}', 1798274688231);
INSERT OR REPLACE INTO settings (key, value) VALUES ('brand', '{"nameAr":"المرسم","nameEn":"Almarsam","shortAr":"المرسم","shortEn":"Almarsam","taglineAr":"فن وقهوة، مادبا","taglineEn":"Art & Coffee, Madaba","domain":"almarsam.cafe","links":{"website":"","review":"https://www.google.com/maps/search/?api=1&query=Almarsam%20Art%20%26%20Coffee%20Madaba","menu":"","findUs":"https://www.google.com/maps/search/?api=1&query=Almarsam%20Art%20%26%20Coffee%20Madaba","instagram":"https://www.instagram.com/almarsam.cafe/","facebook":"","x":"","youtube":""},"wifiSsid":"Almarsam Guest","wifiPassword":"almarsam2025","kind":"cafe","accent":"#272D9D","logo":"/media/almarsam-emblem.png","hero":"/media/almarsam-hero.jpg","heroVideo":"","cardColor":"#272D9D","cardStyle":"gradient","pattern":"mosaic","corners":"round","font":"cairo","mode":"light","tint":true,"loyaltyAr":"كل عاشر مشروب علينا","loyaltyEn":"Every 10th drink is on us"}');
INSERT OR REPLACE INTO pairing_codes (code, branch_id, purpose, expires) VALUES ('111111', 'test', 'screen', 1829810688231);
INSERT OR REPLACE INTO pairing_codes (code, branch_id, purpose, expires) VALUES ('222222', 'test', 'camera', 1829810688231);
