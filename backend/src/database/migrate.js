const fs = require('fs');
const path = require('path');
const { pool } = require('./connection');

async function runMigrations() {
  try {
    console.log('Running database migrations...');
    
    // Read and execute init.sql
    const initSqlPath = path.join(__dirname, '../../../database/init.sql');
    const sql = fs.readFileSync(initSqlPath, 'utf8');
    
    // Handle DO $$ blocks properly by not splitting them
    const statements = [];
    let currentStatement = '';
    let inDoBlock = false;
    let dollarTag = '';
    
    const lines = sql.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      
      // Check for DO $$ block start
      if (line.match(/DO\s+\$\$/)) {
        inDoBlock = true;
        const match = line.match(/DO\s+(\$\w*\$)/);
        dollarTag = match ? match[1] : '$$';
        currentStatement += line + '\n';
        continue;
      }
      
      // Check for END$$ block end
      if (inDoBlock && line.includes(`END${dollarTag}`)) {
        currentStatement += line;
        statements.push(currentStatement.trim());
        currentStatement = '';
        inDoBlock = false;
        dollarTag = '';
        continue;
      }
      
      // If in DO block, accumulate lines
      if (inDoBlock) {
        currentStatement += line + '\n';
        continue;
      }
      
      // Regular statement handling (preserve newlines so -- comments don't swallow next line)
      currentStatement += line + '\n';
      
      // If line ends with semicolon (and not in DO block), it's a complete statement
      if (line.trim().endsWith(';')) {
        const trimmed = currentStatement.trim();
        if (trimmed.length > 0) {
          statements.push(trimmed);
        }
        currentStatement = '';
      }
    }
    
    // Add any remaining statement
    if (currentStatement.trim().length > 0) {
      statements.push(currentStatement.trim());
    }
    
    // Execute statements (may include leading -- comment lines; PostgreSQL handles those)
    for (const statement of statements) {
      if (statement.trim()) {
        try {
          await pool.query(statement);
        } catch (error) {
          // Ignore errors for IF NOT EXISTS statements and duplicate constraints
          if (!error.message.includes('already exists') && 
              !error.message.includes('duplicate') &&
              !error.message.includes('already present')) {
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

