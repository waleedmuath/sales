-- The table's link carries a key. When the table's check is closed (paid, or the waiter closes the table,
-- or nobody did anything there for two hours) the key is cleared: every old link stops working, and the
-- table waits for the staff to open it again, which makes a new key (and a new link) for the next guests.
ALTER TABLE branch_tables ADD COLUMN link_key TEXT;
ALTER TABLE branch_tables ADD COLUMN last_seen INTEGER;
UPDATE branch_tables SET link_key = lower(hex(randomblob(4)));
