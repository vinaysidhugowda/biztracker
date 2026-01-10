-- Migration to add cash_received column to daily_business table
-- This migration is idempotent and can be run multiple times safely

-- Add cash_received column if it doesn't exist
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'daily_business' 
        AND column_name = 'cash_received'
    ) THEN
        ALTER TABLE daily_business 
        ADD COLUMN cash_received DECIMAL(15,2) DEFAULT 0;
        
        RAISE NOTICE 'Column cash_received added to daily_business table';
    ELSE
        RAISE NOTICE 'Column cash_received already exists in daily_business table';
    END IF;
END $$;
