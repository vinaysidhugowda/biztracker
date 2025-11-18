-- Migration script to add other_expenses and net_profit columns to daily_business table
-- Run this if you have an existing database

-- Add other_expenses column if it doesn't exist
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'daily_business' AND column_name = 'other_expenses'
    ) THEN
        ALTER TABLE daily_business ADD COLUMN other_expenses DECIMAL(15,2) DEFAULT 0;
    END IF;
END $$;

-- Add net_profit column if it doesn't exist
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'daily_business' AND column_name = 'net_profit'
    ) THEN
        ALTER TABLE daily_business ADD COLUMN net_profit DECIMAL(15,2) DEFAULT 0;
    END IF;
END $$;

-- Update existing records to calculate net_profit
UPDATE daily_business
SET net_profit = (
    (opening_balance + COALESCE(cash, 0) + COALESCE(gpay, 0) + COALESCE(debit_card, 0) + COALESCE(credit_card, 0)) 
    - (COALESCE(excise_person, 0) + COALESCE(police_person, 0) + COALESCE(food, 0) + COALESCE(salary_payment, 0))
)
WHERE net_profit = 0 OR net_profit IS NULL;

