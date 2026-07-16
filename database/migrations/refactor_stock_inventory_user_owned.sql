-- Migration: Refactor Stock inventory to User-Owned SaaS Model
-- Date: 2026-07-11
-- Purpose: Move from global brands to user-owned custom brands and variants

-- 1. Create user_brands table
CREATE TABLE IF NOT EXISTS user_brands (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    category_id INTEGER REFERENCES stock_categories(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT user_brands_user_id_category_id_name_key UNIQUE (user_id, category_id, name)
);

-- 2. Create brand_variants table
CREATE TABLE IF NOT EXISTS brand_variants (
    id SERIAL PRIMARY KEY,
    brand_id INTEGER REFERENCES user_brands(id) ON DELETE CASCADE,
    size VARCHAR(50) NOT NULL,
    package_type VARCHAR(50) NOT NULL,
    default_ob INTEGER DEFAULT 0,
    current_count INTEGER DEFAULT 0,
    invoice_price DECIMAL(15,2) DEFAULT 0,
    mrp_price DECIMAL(15,2) DEFAULT 0,
    selling_price DECIMAL(15,2) DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT brand_variants_brand_id_size_package_type_key UNIQUE (brand_id, size, package_type)
);

-- Create indexes for faster queries
CREATE INDEX IF NOT EXISTS idx_user_brands_user ON user_brands(user_id);
CREATE INDEX IF NOT EXISTS idx_user_brands_category ON user_brands(category_id);
CREATE INDEX IF NOT EXISTS idx_brand_variants_brand ON brand_variants(brand_id);

-- 3. Data Migration (Optional/Safe fallback): Copy existing preferences & admin brands to user-owned brands
-- Copy distinct categories/brands that users have preference for into user_brands
INSERT INTO user_brands (user_id, category_id, name)
SELECT DISTINCT usp.user_id, b.category_id, b.name
FROM user_stock_brand_preferences usp
JOIN brands b ON usp.brand_id = b.id
ON CONFLICT (user_id, category_id, name) DO NOTHING;

-- Copy distinct category/brand variants into brand_variants
INSERT INTO brand_variants (brand_id, size, package_type, default_ob, current_count, invoice_price, mrp_price, selling_price)
SELECT DISTINCT ub.id, b.size, 'BTL', b.ob, b.current_count, b.invoice_price, b.mrp_price, b.selling_price
FROM user_stock_brand_preferences usp
JOIN brands b ON usp.brand_id = b.id
JOIN user_brands ub ON ub.user_id = usp.user_id AND ub.category_id = b.category_id AND ub.name = b.name
ON CONFLICT (brand_id, size, package_type) DO NOTHING;

-- Temporarily drop the constraints
ALTER TABLE stock_entries DROP CONSTRAINT IF EXISTS stock_entries_brand_id_fkey;
ALTER TABLE user_stock_brand_preferences DROP CONSTRAINT IF EXISTS user_stock_brand_preferences_brand_id_fkey;

-- 4. Re-map old brand_id references (pointing to brands.id) to brand_variants.id
-- Update brand_id in user_stock_brand_preferences
UPDATE user_stock_brand_preferences usp
SET brand_id = bv.id
FROM brands b
JOIN user_brands ub ON ub.user_id = usp.user_id AND ub.category_id = b.category_id AND ub.name = b.name
JOIN brand_variants bv ON bv.brand_id = ub.id AND bv.size = b.size
WHERE usp.brand_id = b.id;

-- Update brand_id in stock_entries
UPDATE stock_entries se
SET brand_id = bv.id
FROM brands b
JOIN user_brands ub ON ub.user_id = se.user_id AND ub.category_id = b.category_id AND ub.name = b.name
JOIN brand_variants bv ON bv.brand_id = ub.id AND bv.size = b.size
WHERE se.brand_id = b.id;

-- Clean up any orphan preferences or stock entries pointing to non-existent brand_variants
DELETE FROM user_stock_brand_preferences WHERE brand_id NOT IN (SELECT id FROM brand_variants);
DELETE FROM stock_entries WHERE brand_id NOT IN (SELECT id FROM brand_variants);

-- 5. Re-add constraints pointing to brand_variants(id)
ALTER TABLE stock_entries ADD CONSTRAINT stock_entries_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES brand_variants(id) ON DELETE CASCADE;
ALTER TABLE user_stock_brand_preferences ADD CONSTRAINT user_stock_brand_preferences_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES brand_variants(id) ON DELETE CASCADE;
