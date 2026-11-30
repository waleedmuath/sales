-- "Goes well with your order" (Shared/menu/suggest.ts): what each branch's guests order together, counted
-- from its paid history and kept here so the guests' phones get it in one small read. Counts only.
CREATE TABLE pair_models (
  branch_id TEXT PRIMARY KEY,
  ts INTEGER NOT NULL,     -- when it was counted
  data TEXT NOT NULL       -- PairModel as JSON
);
