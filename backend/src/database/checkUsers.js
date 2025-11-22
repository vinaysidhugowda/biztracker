const bcrypt = require('bcryptjs');
const { pool } = require('./connection');

async function checkUsers() {
  try {
    console.log('\n=== Checking Users in Database ===\n');

    // Check all users
    const usersResult = await pool.query(
      `SELECT id, name, phone, roles, 
       admin_password_hash IS NOT NULL as has_admin_password,
       manager_password_hash IS NOT NULL as has_manager_password,
       staff_password_hash IS NOT NULL as has_staff_password,
       is_active
       FROM users 
       ORDER BY id`
    );

    if (usersResult.rows.length === 0) {
      console.log('❌ No users found in database!\n');
      console.log('You need to create users first:');
      console.log('  1. Run: npm run seed (creates default manager)');
      console.log('  2. Run: npm run create-admin:simple (creates admin user)\n');
      return;
    }

    console.log(`Found ${usersResult.rows.length} user(s):\n`);

    for (const user of usersResult.rows) {
      console.log(`User ID: ${user.id}`);
      console.log(`  Name: ${user.name}`);
      console.log(`  Phone: ${user.phone}`);
      console.log(`  Roles: ${JSON.stringify(user.roles)}`);
      console.log(`  Active: ${user.is_active ? '✅ Yes' : '❌ No'}`);
      console.log(`  Has Admin Password: ${user.has_admin_password ? '✅ Yes' : '❌ No'}`);
      console.log(`  Has Manager Password: ${user.has_manager_password ? '✅ Yes' : '❌ No'}`);
      console.log(`  Has Staff Password: ${user.has_staff_password ? '✅ Yes' : '❌ No'}`);

      // Check specific test credentials
      if (user.phone === '9999999999') {
        console.log(`  \n  🔍 Testing Admin Login (9999999999 / admin123):`);
        const adminUser = await pool.query(
          'SELECT admin_password_hash FROM users WHERE phone = $1',
          [user.phone]
        );
        if (adminUser.rows[0]?.admin_password_hash) {
          const isValid = await bcrypt.compare('admin123', adminUser.rows[0].admin_password_hash);
          console.log(`    Password Match: ${isValid ? '✅ Yes' : '❌ No'}`);
        } else {
          console.log(`    Password Match: ❌ No admin password hash found`);
        }
      }

      if (user.phone === '7892217824') {
        console.log(`  \n  🔍 Testing Manager Login (7892217824 / 123456):`);
        const managerUser = await pool.query(
          'SELECT manager_password_hash FROM users WHERE phone = $1',
          [user.phone]
        );
        if (managerUser.rows[0]?.manager_password_hash) {
          const isValid = await bcrypt.compare('123456', managerUser.rows[0].manager_password_hash);
          console.log(`    Password Match: ${isValid ? '✅ Yes' : '❌ No'}`);
        } else {
          console.log(`    Password Match: ❌ No manager password hash found`);
        }
      }

      console.log('');
    }

    // Summary
    console.log('\n=== Summary ===');
    const adminUsers = usersResult.rows.filter(u => 
      Array.isArray(u.roles) && u.roles.some(r => r.toLowerCase() === 'admin')
    );
    const managerUsers = usersResult.rows.filter(u => 
      Array.isArray(u.roles) && u.roles.some(r => r.toLowerCase() === 'manager')
    );

    console.log(`Admin users: ${adminUsers.length}`);
    console.log(`Manager users: ${managerUsers.length}`);
    console.log(`Total users: ${usersResult.rows.length}\n`);

    // Check for expected users
    const hasAdmin = usersResult.rows.some(u => u.phone === '9999999999');
    const hasManager = usersResult.rows.some(u => u.phone === '7892217824');

    if (!hasAdmin) {
      console.log('⚠️  Admin user (9999999999) not found!');
      console.log('   Run: npm run create-admin:simple\n');
    }

    if (!hasManager) {
      console.log('⚠️  Manager user (7892217824) not found!');
      console.log('   Run: npm run seed\n');
    }

    process.exit(0);
  } catch (error) {
    console.error('✗ Error checking users:', error.message);
    if (error.code === 'ECONNREFUSED') {
      console.error('\n❌ Cannot connect to database!');
      console.error('   Make sure PostgreSQL is running and .env file is configured correctly.\n');
    }
    process.exit(1);
  }
}

checkUsers();

