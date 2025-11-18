const bcrypt = require('bcryptjs');
const { pool } = require('./connection');
const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

function question(query) {
  return new Promise(resolve => rl.question(query, resolve));
}

async function createAdminUser() {
  try {
    console.log('\n=== Create Admin User ===\n');

    // Get user input
    const name = await question('Enter admin name (default: Admin User): ') || 'Admin User';
    const phone = await question('Enter phone number (required): ');
    
    if (!phone || phone.trim().length < 10) {
      console.error('✗ Phone number is required and must be at least 10 characters');
      process.exit(1);
    }

    const password = await question('Enter admin password (min 6 characters, default: admin123): ') || 'admin123';
    
    if (password.length < 6) {
      console.error('✗ Password must be at least 6 characters');
      process.exit(1);
    }

    const shopName = await question('Enter shop name (optional): ') || null;

    // Check if user with this phone already exists
    const existingUser = await pool.query('SELECT id, roles FROM users WHERE phone = $1', [phone.trim()]);
    
    if (existingUser.rows.length > 0) {
      const existingRoles = existingUser.rows[0].roles || [];
      const hasAdminRole = Array.isArray(existingRoles) && existingRoles.some(r => r.toLowerCase() === 'admin');
      
      if (hasAdminRole) {
        console.log('⚠ User with this phone already has admin role');
        const update = await question('Do you want to update the password? (y/n): ');
        if (update.toLowerCase() === 'y') {
          const adminPasswordHash = await bcrypt.hash(password, 10);
          await pool.query(
            'UPDATE users SET admin_password_hash = $1, name = $2, shop_name = $3 WHERE phone = $4',
            [adminPasswordHash, name.trim(), shopName, phone.trim()]
          );
          console.log('✓ Admin user password updated successfully');
          console.log(`  Phone: ${phone.trim()}`);
          console.log(`  Password: ${password}`);
        } else {
          console.log('Operation cancelled');
        }
        rl.close();
        process.exit(0);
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
        console.log(`  Phone: ${phone.trim()}`);
        console.log(`  Password: ${password}`);
        rl.close();
        process.exit(0);
      }
    }

    // Hash password
    const adminPasswordHash = await bcrypt.hash(password, 10);

    // Insert new admin user
    await pool.query(
      `INSERT INTO users (name, phone, shop_name, roles, admin_password_hash)
       VALUES ($1, $2, $3, $4, $5)`,
      [name.trim(), phone.trim(), shopName, ['admin'], adminPasswordHash]
    );

    console.log('\n✓ Admin user created successfully!');
    console.log(`  Name: ${name.trim()}`);
    console.log(`  Phone: ${phone.trim()}`);
    console.log(`  Password: ${password}`);
    console.log(`  Role: Admin`);
    console.log('\n⚠ Please save these credentials securely!\n');
    
    rl.close();
    process.exit(0);
  } catch (error) {
    console.error('✗ Failed to create admin user:', error.message);
    if (error.code === '23505') {
      console.error('  Error: Phone number already exists');
    }
    rl.close();
    process.exit(1);
  }
}

createAdminUser();

