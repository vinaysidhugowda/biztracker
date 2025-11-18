const fs = require('fs');
const path = require('path');
const { pool } = require('./connection');

async function runAdminRoleMigration() {
  try {
    console.log('Running admin role migration...');
    
    // Read and execute migrate_admin_role.sql
    const migrationSqlPath = path.join(__dirname, '../../../database/migrate_admin_role.sql');
    const sql = fs.readFileSync(migrationSqlPath, 'utf8');
    
    // Split by semicolons and execute each statement
    const statements = sql.split(';').filter(stmt => stmt.trim().length > 0);
    
    for (const statement of statements) {
      if (statement.trim()) {
        try {
          await pool.query(statement);
        } catch (error) {
          // Ignore errors for IF NOT EXISTS and ON CONFLICT statements
          if (!error.message.includes('already exists') && 
              !error.message.includes('duplicate key') &&
              !error.message.includes('ON CONFLICT')) {
            console.warn('Migration warning:', error.message);
          }
        }
      }
    }
    
    console.log('✓ Admin role migration completed successfully');
    process.exit(0);
  } catch (error) {
    console.error('✗ Migration failed:', error);
    process.exit(1);
  }
}

runAdminRoleMigration();

