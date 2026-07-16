-- Migration: Add missing performance indexes for statement_items and stock_entries
-- Safe to run multiple times (IF NOT EXISTS) and safe to run on a populated,
-- live database (CONCURRENTLY avoids locking the table for reads/writes
-- while the index builds).
--
-- NOTE: this file is NOT automatically applied by `npm run migrate` (that
-- script only re-runs database/init.sql, which already contains these same
-- two statements as of this change). This standalone copy exists only for
-- manually running the index creation out-of-band (e.g. against a hosted DB
-- console) if you ever need to apply just this change on its own.
--
-- NOTE: CREATE INDEX CONCURRENTLY cannot run inside a transaction block.
-- Run this file directly with `psql -f`, not wrapped in BEGIN/COMMIT.
-- If a run is interrupted, CONCURRENTLY can leave an INVALID index behind:
--   SELECT indexrelid::regclass, indisvalid FROM pg_index WHERE indisvalid = false;
-- DROP INDEX and retry if you find one.

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_statement_items_statement_id
  ON statement_items(statement_id);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_stock_entries_brand_id
  ON stock_entries(brand_id);
