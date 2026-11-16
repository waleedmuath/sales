-- Hotel mode: an order charged to the room (pay = 'room') stays on the room's folio until reception
-- settles it at checkout. folio_closed marks it settled, folio_pay how the guest finally paid.
ALTER TABLE orders ADD COLUMN folio_closed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN folio_pay TEXT;
CREATE INDEX orders_folio ON orders(branch_id, pay, folio_closed);
