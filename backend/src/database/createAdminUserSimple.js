const bcrypt = require('bcryptjs');
const { pool } = require('./connection');

async function createAdminUser() {
  try {
    // Get command line arguments or use defaults
    const name = process.argv[2] || 'Admin User';
    const phone = process.argv[3] || '9999999999';
    const password = process.argv[4] || 'admin123';
    const shopName = process.argv[5] || null;

    if (!phone || phone.trim().length < 10) {
      console.error('✗ Phone number is required and must be at least 10 characters');
      console.log('Usage: node createAdminUserSimple.js [name] [phone] [password] [shop_name]');
      process.exit(1);
    }

    if (password.length < 6) {
      console.error('✗ Password must be at least 6 characters');
      process.exit(1);
    }

    console.log('\n=== Creating Admin User ===\n');
    console.log(`Name: ${name}`);
    console.log(`Phone: ${phone}`);
    console.log(`Shop Name: ${shopName || 'N/A'}`);
    console.log(`Password: ${password}\n`);

    // Check if user with this phone already exists
    const existingUser = await pool.query('SELECT id, roles FROM users WHERE phone = $1', [phone.trim()]);
    
    if (existingUser.rows.length > 0) {
      const existingRoles = existingUser.rows[0].roles || [];
      const hasAdminRole = Array.isArray(existingRoles) && existingRoles.some(r => r.toLowerCase() === 'admin');
      
      if (hasAdminRole) {
        console.log('⚠ User with this phone already has admin role');
        console.log('Updating password...');
        const adminPasswordHash = await bcrypt.hash(password, 10);
        await pool.query(
          'UPDATE users SET admin_password_hash = $1, name = $2, shop_name = $3 WHERE phone = $4',
          [adminPasswordHash, name.trim(), shopName, phone.trim()]
        );
        console.log('✓ Admin user password updated successfully');
      } else {
        // Add admin role to existing user
        const adminPasswordHash = await bcrypt.hash(password, 10);
        const updatedRoles = Array.isArray(existingRoles) 
          ? [...existingRoles, 'admin'] 
          : ['admin'];
        
        await pool.query(
          'UPDATE users SET roles = $1, admin_password_hash = $2, name = $3, shop_name = $4 WHERE phone = $5',
          [updatedRoles, adminPasswordHash, name.trim(), shopName, phone.trim()]
        );
        console.log('✓ Admin role added to existing user');
      }
      console.log(`\nLogin Credentials:`);
      console.log(`  Phone: ${phone.trim()}`);
      console.log(`  Password: ${password}\n`);
      process.exit(0);
    }

    // Hash password
    const adminPasswordHash = await bcrypt.hash(password, 10);

    // Insert new admin user
    await pool.query(
      `INSERT INTO users (name, phone, shop_name, roles, admin_password_hash)
       VALUES ($1, $2, $3, $4, $5)`,
      [name.trim(), phone.trim(), shopName, ['admin'], adminPasswordHash]
    );

    console.log('✓ Admin user created successfully!');
    console.log(`\nLogin Credentials:`);
    console.log(`  Phone: ${phone.trim()}`);
    console.log(`  Password: ${password}`);
    console.log(`\n⚠ Please save these credentials securely!\n`);
    
    process.exit(0);
  } catch (error) {
    console.error('✗ Failed to create admin user:', error.message);
    if (error.code === '23505') {
      console.error('  Error: Phone number already exists');
    }
    process.exit(1);
  }
}

createAdminUser();

