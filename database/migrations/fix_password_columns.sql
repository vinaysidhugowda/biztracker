-- Migration: Fix password column names in users table
-- This migration ensures password columns use the correct naming convention (*_password_hash)
-- Run this if you're getting errors about password_encrypted columns not existing

-- Check and rename columns if they exist with wrong names
DO $$
BEGIN
    -- Rename admin_password_encrypted to admin_password_hash if it exists
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'users' AND column_name = 'admin_password_encrypted'
    ) THEN
        ALTER TABLE users RENAME COLUMN admin_password_encrypted TO admin_password_hash;
        RAISE NOTICE 'Renamed admin_password_encrypted to admin_password_hash';
    END IF;

    -- Rename manager_password_encrypted to manager_password_hash if it exists
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'users' AND column_name = 'manager_password_encrypted'
    ) THEN
        ALTER TABLE users RENAME COLUMN manager_password_encrypted TO manager_password_hash;
        RAISE NOTICE 'Renamed manager_password_encrypted to manager_password_hash';
    END IF;

    -- Rename staff_password_encrypted to staff_password_hash if it exists
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'users' AND column_name = 'staff_password_encrypted'
    ) THEN
        ALTER TABLE users RENAME COLUMN staff_password_encrypted TO staff_password_hash;
        RAISE NOTICE 'Renamed staff_password_encrypted to staff_password_hash';
    END IF;

    -- Ensure correct columns exist (create if they don't exist)
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'users' AND column_name = 'admin_password_hash'
    ) THEN
        ALTER TABLE users ADD COLUMN admin_password_hash VARCHAR(255);
        RAISE NOTICE 'Created admin_password_hash column';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'users' AND column_name = 'manager_password_hash'
    ) THEN
        ALTER TABLE users ADD COLUMN manager_password_hash VARCHAR(255);
        RAISE NOTICE 'Created manager_password_hash column';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'users' AND column_name = 'staff_password_hash'
    ) THEN
        ALTER TABLE users ADD COLUMN staff_password_hash VARCHAR(255);
        RAISE NOTICE 'Created staff_password_hash column';
    END IF;
END $$;

-- Verify the columns exist
SELECT 
    column_name, 
    data_type, 
    character_maximum_length
FROM information_schema.columns 
WHERE table_name = 'users' 
AND column_name LIKE '%password%'
ORDER BY column_name;

