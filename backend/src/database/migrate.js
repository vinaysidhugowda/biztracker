const fs = require('fs');
const path = require('path');
const { pool } = require('./connection');

async function runMigrations() {
  try {
    console.log('Running database migrations...');
    
    // Read and execute init.sql
    const initSqlPath = path.join(__dirname, '../../../database/init.sql');
    const sql = fs.readFileSync(initSqlPath, 'utf8');
    
    // Split by semicolons and execute each statement
    const statements = sql.split(';').filter(stmt => stmt.trim().length > 0);
    
    for (const statement of statements) {
      if (statement.trim()) {
        try {
          await pool.query(statement);
        } catch (error) {
          // Ignore errors for IF NOT EXISTS statements
          if (!error.message.includes('already exists')) {
            console.warn('Migration warning:', error.message);
          }
        }
      }
    }
    
    console.log('✓ Database migrations completed successfully');
    process.exit(0);
  } catch (error) {
    console.error('✗ Migration failed:', error);
    process.exit(1);
  }
}

runMigrations();

