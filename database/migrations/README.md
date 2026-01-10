# Database Migrations

This folder contains SQL migration scripts that need to be applied to existing databases when schema changes are made.

## How to Apply Migrations

### For PostgreSQL (using psql):

```bash
psql -U your_username -d your_database_name -f add_cash_received_column.sql
```

### For PostgreSQL (using pgAdmin or other GUI):
1. Open your database connection
2. Open the SQL query tool
3. Load and execute the migration file

## Available Migrations

### add_cash_received_column.sql
- **Date**: 2026-01-10
- **Purpose**: Adds the `cash_received` column to the `daily_business` table
- **Impact**: Non-breaking change (adds a new optional column with a default value)
- **Required for**: Daily Business module enhancement where closing balance calculation was changed and cash received tracking was added

This migration is idempotent - it can be run multiple times safely without causing errors.
