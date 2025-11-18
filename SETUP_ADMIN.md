# Admin Role Setup Guide

This guide will help you set up the admin role and create an admin user for the BizTracker system.

## Step 1: Run the Admin Role Migration

The migration script will:
- Add `admin_password_hash` column to the users table
- Insert the Admin role into the roles table
- Grant all permissions to the Admin role

### Run the migration:

```bash
cd backend
npm run migrate:admin-role
```

Or manually run the SQL script:
```bash
# If using Docker
docker exec -i <postgres_container_name> psql -U postgres -d biztracker < database/migrate_admin_role.sql

# If using local PostgreSQL
psql -U postgres -d biztracker -f database/migrate_admin_role.sql
```

## Step 2: Create an Admin User

### Option A: Using the Interactive Script (Recommended)

```bash
cd backend
npm run create-admin
```

The script will prompt you for:
- Admin name (default: "Admin User")
- Phone number (required, must be unique)
- Password (min 6 characters, default: "admin123")
- Shop name (optional)

### Option B: Manual SQL Insert

If you prefer to create the admin user manually, you'll need to hash the password first:

```javascript
// Using Node.js
const bcrypt = require('bcryptjs');
const hash = await bcrypt.hash('your_password_here', 10);
console.log(hash);
```

Then insert into database:
```sql
INSERT INTO users (name, phone, roles, admin_password_hash)
VALUES ('Admin User', '1234567890', ARRAY['admin'], '<hashed_password_from_above>');
```

## Step 3: Verify Setup

1. **Check Admin Role Exists:**
   ```sql
   SELECT * FROM roles WHERE name = 'Admin';
   ```

2. **Check Admin User:**
   ```sql
   SELECT id, name, phone, roles FROM users WHERE 'admin' = ANY(roles);
   ```

3. **Test Login:**
   - Use the admin phone number and password to login
   - Verify that the User Management tab is visible in the sidebar
   - Verify that you can create/edit/delete users

## Step 4: Test Data Isolation

1. **Create Test Users:**
   - Login as admin
   - Create a manager user (phone: manager1, password: manager123)
   - Create a staff user (phone: staff1, password: staff123)

2. **Test Data Isolation:**
   - Login as manager1
   - Create some daily business entries, stock checks, and liter statements
   - Logout and login as staff1
   - Verify that staff1 cannot see manager1's data
   - Verify that User Management tab is hidden for non-admin users

3. **Test Admin Access:**
   - Login as admin
   - Verify that admin can see all users' data
   - Verify that admin can create/edit/delete manager and staff users

## Troubleshooting

### Migration Fails
- Ensure the database connection is correct in `.env`
- Check that the database exists
- Verify PostgreSQL is running

### Admin User Creation Fails
- Ensure migration has been run first
- Check that phone number is unique
- Verify password meets minimum requirements (6 characters)

### Login Issues
- Verify the admin_password_hash is set correctly
- Check that the roles array contains 'admin'
- Ensure the user's `is_active` is true

## Security Notes

⚠️ **Important Security Considerations:**

1. **Change Default Password:** If you used the default password, change it immediately after first login
2. **Strong Passwords:** Use strong passwords for admin accounts (min 12 characters, mix of letters, numbers, symbols)
3. **Limit Admin Users:** Only create admin users when absolutely necessary
4. **Regular Audits:** Regularly review admin users and their activity
5. **Backup:** Always backup your database before running migrations

## Quick Reference

```bash
# Run migration
npm run migrate:admin-role

# Create admin user
npm run create-admin

# Check admin users
psql -U postgres -d biztracker -c "SELECT id, name, phone, roles FROM users WHERE 'admin' = ANY(roles);"
```

