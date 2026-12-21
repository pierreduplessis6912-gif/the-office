-- 0020: LOTS (docs/decisions/inventory-units.md section 12). ADDITIVE ONLY: two new columns on eng_stock_move. A lot is the batch a quantity of a lot-tracked item came in: its code and, if it has one, the day it expires.
-- Null for every move of an item that is not tracked by lot, and for every move written before this step. No existing row changes.
ALTER TABLE eng_stock_move ADD COLUMN lot TEXT;
ALTER TABLE eng_stock_move ADD COLUMN lot_expires_on TEXT;
CREATE INDEX IF NOT EXISTS idx_eng_stock_move_lot ON eng_stock_move(item_id, lot) WHERE lot IS NOT NULL;
