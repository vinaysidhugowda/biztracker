const fs = require('fs');
const path = require('path');
const { pool } = require('./connection');

async function runUserPermissionsMigration() {
  try {
    console.log('Running user permissions migration...');
    
    // Read and execute migration_add_user_permissions.sql
    const migrationSqlPath = path.join(__dirname, '../../../database/migration_add_user_permissions.sql');
    
    if (!fs.existsSync(migrationSqlPath)) {
      console.error('✗ Migration file not found:', migrationSqlPath);
      process.exit(1);
    }
    
    const sql = fs.readFileSync(migrationSqlPath, 'utf8');
    
    // Handle DO $$ blocks properly by not splitting them
    const statements = [];
    let currentStatement = '';
    let inDoBlock = false;
    let dollarTag = '';
    
    const lines = sql.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      
      // Skip comments
      if (line.trim().startsWith('--')) {
        continue;
      }
      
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
      
      // Regular statement handling
      currentStatement += line;
      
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
    
    // Execute statements
    console.log(`Executing ${statements.length} migration statements...`);
    
    for (let i = 0; i < statements.length; i++) {
      const statement = statements[i];
      if (statement.trim() && !statement.trim().startsWith('--')) {
        try {
          console.log(`  [${i + 1}/${statements.length}] Executing statement...`);
          await pool.query(statement);
          console.log(`  ✓ Statement ${i + 1} executed successfully`);
        } catch (error) {
          // Ignore errors for IF NOT EXISTS statements and duplicate constraints
          if (error.message.includes('already exists') || 
              error.message.includes('duplicate') ||
              error.message.includes('already present') ||
              error.message.includes('does not exist')) {
            console.log(`  ⚠ Statement ${i + 1} skipped (already applied or not applicable): ${error.message.split('\n')[0]}`);
          } else {
            console.error(`  ✗ Statement ${i + 1} failed:`, error.message);
            throw error;
          }
        }
      }
    }
    
    console.log('\n✓ User permissions migration completed successfully!');
    console.log('\nMigration Summary:');
    console.log('  - Added shop_code column to users table');
    console.log('  - Created user_role_permissions table');
    console.log('  - Applied default permissions to existing users');
    
    // Verify migration
    console.log('\nVerifying migration...');
    const checkShopCode = await pool.query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'users' AND column_name = 'shop_code'
    `);
    
    const checkTable = await pool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_name = 'user_role_permissions'
    `);
    
    if (checkShopCode.rows.length > 0) {
      console.log('  ✓ shop_code column exists');
    } else {
      console.log('  ✗ shop_code column not found');
    }
    
    if (checkTable.rows.length > 0) {
      console.log('  ✓ user_role_permissions table exists');
      
      // Count permissions
      const permCount = await pool.query('SELECT COUNT(*) FROM user_role_permissions');
      console.log(`  ✓ Found ${permCount.rows[0].count} permission records`);
    } else {
      console.log('  ✗ user_role_permissions table not found');
    }
    
    process.exit(0);
  } catch (error) {
    console.error('\n✗ Migration failed:', error);
    console.error('Error details:', error.message);
    if (error.stack) {
      console.error('Stack trace:', error.stack);
    }
    process.exit(1);
  }
}

runUserPermissionsMigration();

