-- One printed QR / NFC sticker per table, with no key in it. Who may order is decided at the table:
--   table_sessions.state  'ok'   the guest is seated (the waiter let the first phone in, or a phone already
--                                at the table said a new phone's order was theirs)
--                         'new'  a phone joined an open table: its orders wait for the table to say "yes, ours"
--                         'seat' the first phone at a table: waits for the waiter to let it in
--                         'out'  the table said "not ours": this phone orders nothing at this visit
--   orders.vouch          'ask' waiting for the phones at the table, 'yes' they said it is theirs, 'no' they did not
ALTER TABLE table_sessions ADD COLUMN state TEXT NOT NULL DEFAULT 'ok';
ALTER TABLE orders ADD COLUMN vouch TEXT;
