# Admin Setup Testing Guide

## ✅ Setup Complete!

The following has been completed:

1. ✅ Admin role migration has been run
2. ✅ Admin user has been created

### Default Admin Credentials:
- **Phone:** 9999999999
- **Password:** admin123
- **Role:** Admin

⚠️ **IMPORTANT:** Change the default password after first login!

## Testing Checklist

### Test 1: Admin Login and User Management Access

1. **Start the backend server:**
   ```bash
   cd backend
   npm run dev
   ```

2. **Start the frontend:**
   ```bash
   cd frontend
   npm start
   ```

3. **Login as Admin:**
   - Open browser to `http://localhost:3000` (or your frontend URL)
   - Login with:
     - Phone: `9999999999`
     - Password: `admin123`
   - ✅ Verify: User Management tab is visible in the sidebar
   - ✅ Verify: You can access Users page
   - ✅ Verify: You can access Roles page

### Test 2: Create Manager and Staff Users

1. **As Admin, create a Manager user:**
   - Go to User Management → Users
   - Click "Create User"
   - Fill in:
     - Name: `Test Manager`
     - Phone: `8888888888`
     - Roles: Check "Manager"
     - Manager Password: `manager123`
   - Click "Create"
   - ✅ Verify: User is created successfully

2. **As Admin, create a Staff user:**
   - Click "Create User"
   - Fill in:
     - Name: `Test Staff`
     - Phone: `7777777777`
     - Roles: Check "Staff"
     - Staff Password: `staff123`
   - Click "Create"
   - ✅ Verify: User is created successfully

### Test 3: Data Isolation - Manager User

1. **Logout and login as Manager:**
   - Phone: `8888888888`
   - Password: `manager123`

2. **Verify UI Restrictions:**
   - ✅ Verify: User Management tab is **NOT** visible
   - ✅ Verify: Only Dashboard, Daily Business, Stock Check, Liter Statement, and Reports are visible

3. **Create test data as Manager:**
   - Go to Daily Business
   - Create a new entry for today
   - Go to Stock Check
   - Create a new stock check record
   - Go to Monthly Liter Statement
   - Create a new statement

4. **Logout**

### Test 4: Data Isolation - Staff User

1. **Login as Staff:**
   - Phone: `7777777777`
   - Password: `staff123`

2. **Verify UI Restrictions:**
   - ✅ Verify: User Management tab is **NOT** visible

3. **Verify Data Isolation:**
   - Go to Daily Business
   - ✅ Verify: Only staff's own entries are visible (should be empty or only staff's entries)
   - ✅ Verify: Manager's entries are **NOT** visible
   
   - Go to Stock Check
   - ✅ Verify: Only staff's own stock check records are visible
   - ✅ Verify: Manager's stock check records are **NOT** visible
   
   - Go to Monthly Liter Statement
   - ✅ Verify: Only staff's own statements are visible
   - ✅ Verify: Manager's statements are **NOT** visible

### Test 5: Admin Can See All Data

1. **Login as Admin:**
   - Phone: `9999999999`
   - Password: `admin123`

2. **Verify Admin Access:**
   - Go to Daily Business
   - ✅ Verify: Can see entries from both Manager and Staff users
   
   - Go to Stock Check
   - ✅ Verify: Can see stock check records from both Manager and Staff users
   
   - Go to Monthly Liter Statement
   - ✅ Verify: Can see statements from both Manager and Staff users

3. **Verify User Management:**
   - Go to User Management → Users
   - ✅ Verify: Can see all users (Admin, Manager, Staff)
   - ✅ Verify: Can edit Manager and Staff users
   - ✅ Verify: Can delete Manager and Staff users (but not own account)

### Test 6: Permission Checks

1. **As Manager, try to access user management directly:**
   - Login as Manager
   - Try to access: `http://localhost:3000/#users` (if using hash routing)
   - ✅ Verify: Should not be able to access or should see error

2. **As Staff, try to create/edit/delete:**
   - Login as Staff
   - Try to create a Daily Business entry
   - ✅ Verify: Should work (if staff has create permission)
   - Try to edit another user's entry
   - ✅ Verify: Should fail with access denied

3. **As Manager, try to edit another user's data:**
   - Login as Manager
   - Try to edit Staff's Daily Business entry
   - ✅ Verify: Should fail with access denied

## Expected Results Summary

| User Role | User Management Visible | Can See Own Data | Can See Other Users' Data | Can Create Users |
|-----------|------------------------|------------------|---------------------------|------------------|
| Admin     | ✅ Yes                 | ✅ Yes           | ✅ Yes                    | ✅ Yes           |
| Manager   | ❌ No                  | ✅ Yes           | ❌ No                     | ❌ No            |
| Staff     | ❌ No                  | ✅ Yes           | ❌ No                     | ❌ No            |

## Troubleshooting

### Issue: User Management tab still visible for non-admin users
- **Solution:** Clear browser cache and refresh
- Check that `isAdmin` is correctly set in AuthContext
- Verify user roles array contains 'admin' (case-insensitive)

### Issue: Non-admin users can see other users' data
- **Solution:** Check backend routes are filtering by `user_id`
- Verify `isAdmin` check is working in backend routes
- Check database queries include `WHERE user_id = $1` for non-admin users

### Issue: Cannot login as admin
- **Solution:** Verify `admin_password_hash` is set in database
- Check that roles array contains 'admin'
- Verify password is correct
- Check user's `is_active` is true

### Issue: Admin cannot create users
- **Solution:** Verify admin role has all permissions
- Check `requireAdmin()` middleware is working
- Verify admin user's roles array contains 'admin'

## Quick Commands Reference

```bash
# Run admin role migration
cd backend
npm run migrate:admin-role

# Create admin user (interactive)
npm run create-admin

# Create admin user (simple, with defaults)
npm run create-admin:simple

# Create admin user (custom)
node src/database/createAdminUserSimple.js "Your Name" "1234567890" "yourpassword"

# Check admin users in database
psql -U postgres -d biztracker -c "SELECT id, name, phone, roles FROM users WHERE 'admin' = ANY(roles);"
```

## Security Reminder

🔒 **After testing, remember to:**
1. Change the default admin password
2. Use strong passwords (min 12 characters)
3. Limit the number of admin users
4. Regularly audit admin access

