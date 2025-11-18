const fs = require('fs');
const path = require('path');
const { pool } = require('./connection');

async function runDailyBusinessMigration() {
  try {
    console.log('Running daily_business table migration...');
    
    // Read and execute migrate_daily_business.sql
    const migrationSqlPath = path.join(__dirname, '../../../database/migrate_daily_business.sql');
    const sql = fs.readFileSync(migrationSqlPath, 'utf8');
    
    // Execute the migration
    await pool.query(sql);
    
    console.log('✓ Daily business migration completed successfully');
    console.log('  - Added other_expenses column');
    console.log('  - Added net_profit column');
    console.log('  - Updated existing records');
    
    process.exit(0);
  } catch (error) {
    console.error('✗ Migration failed:', error.message);
    process.exit(1);
  }
}

runDailyBusinessMigration();

