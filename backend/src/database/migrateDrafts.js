const { pool } = require('./connection');

async function migrateDrafts() {
  console.log('Running drafts schema migration...');

  const statements = [
    `CREATE TABLE IF NOT EXISTS stock_check_drafts (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        check_date DATE NOT NULL,
        stock_data JSONB NOT NULL,
        status VARCHAR(50) DEFAULT 'Draft',
        version INTEGER DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );`,
    `CREATE UNIQUE INDEX IF NOT EXISTS unique_active_draft ON stock_check_drafts(user_id, check_date) WHERE status = 'Draft';`,
    `CREATE INDEX IF NOT EXISTS idx_stock_check_drafts_user ON stock_check_drafts(user_id);`
  ];

  for (const statement of statements) {
    console.log('Executing:', statement.substring(0, 50), '...');
    await pool.query(statement);
  }

  console.log('✓ Drafts schema migration completed successfully');
}

module.exports = { migrateDrafts };

// Allow running standalone: `node backend/src/database/migrateDrafts.js`
if (require.main === module) {
  migrateDrafts()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('✗ Migration failed:', error);
      process.exit(1);
    });
}
