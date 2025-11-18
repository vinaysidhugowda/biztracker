const bcrypt = require('bcryptjs');
const { pool } = require('./connection');

async function seedDatabase() {
  try {
    console.log('Seeding database...');

    // Check if default user exists
    const existingUser = await pool.query('SELECT id FROM users WHERE phone = $1', ['7892217824']);
    
    if (existingUser.rows.length > 0) {
      console.log('Default user already exists');
      return;
    }

    // Hash password for default user
    const managerPasswordHash = await bcrypt.hash('123456', 10);

    // Insert default user
    await pool.query(
      `INSERT INTO users (name, phone, shop_name, roles, manager_password_hash)
       VALUES ($1, $2, $3, $4, $5)`,
      ['Default Manager', '7892217824', 'Main Store', ['manager'], managerPasswordHash]
    );

    console.log('✓ Default user created successfully');
    console.log('  Phone: 7892217824');
    console.log('  Password: 123456');
    console.log('  Role: Manager');
    
    process.exit(0);
  } catch (error) {
    console.error('✗ Seeding failed:', error);
    process.exit(1);
  }
}

seedDatabase();

