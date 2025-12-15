require('dotenv').config({ path: './backend/.env' });
const { pool } = require('./connection');

async function addOtherExpensesDetails() {
  const alterSql = `
    ALTER TABLE daily_business
    ADD COLUMN IF NOT EXISTS other_expenses_details JSONB DEFAULT '[]';
  `;

  const backfillSql = `
    UPDATE daily_business
    SET other_expenses_details = '[]'
    WHERE other_expenses_details IS NULL;
  `;

  try {
    console.log('Adding other_expenses_details column if missing...');
    await pool.query(alterSql);
    console.log('Backfilling NULL other_expenses_details with empty array...');
    await pool.query(backfillSql);
    console.log('✓ Migration completed.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

addOtherExpensesDetails();

