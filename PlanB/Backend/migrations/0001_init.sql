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
