-- Migration: Add shop_settings JSONB column to users table
-- Date: 2026-07-23
--
-- shop_settings structure:
-- {
--   "categories":    ["Brandy","Whisky",...],   -- enabled category keys (subset of all 8)
--   "categoryOrder": ["Brandy","Whisky",...]    -- display order (same set, ordered)
-- }
-- "Total" is a virtual column — when present in categories, the UI sums only
-- the other enabled categories in that user's shop_settings.
-- permitInvoiceDetails is NOT stored here; it lives in user_role_permissions.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS shop_settings JSONB DEFAULT NULL;

-- Index to speed up queries that filter/sort on shop_settings
CREATE INDEX IF NOT EXISTS idx_users_shop_settings ON users USING gin (shop_settings);
