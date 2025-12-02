# Deployment Checklist - User Management Feature

## ✅ Pre-Deployment Checklist

### 1. Code Changes Completed
- [x] CreateUserPage component created
- [x] Permission checkboxes working (can uncheck)
- [x] User-specific permissions loading in login
- [x] Middleware checking user_role_permissions
- [x] Permission names standardized (edit instead of update)

### 2. Database Changes
- [x] user_role_permissions table exists in init.sql
- [x] Migration file created (migration_add_user_permissions.sql)
- [x] Table structure verified

## 📦 Git Push Steps

### Step 1: Review Changes
```bash
git status
```

### Step 2: Stage All Files
```bash
git add .
```

### Step 3: Commit with Descriptive Message
```bash
git commit -m "feat: Add user creation page with role-based permissions

- Add CreateUserPage component as separate page (not modal)
- Fix permission checkbox functionality (can uncheck permissions)
- Update login to load user-specific permissions from user_role_permissions table
- Fix middleware to check user_role_permissions for staff/manager users
- Allow staff users to delete/edit if they have specific permissions
- Fix permission name consistency (update -> edit)
- Update UsersPage to navigate to create-user page"
```

### Step 4: Push to GitHub
```bash
git push origin main
```

## 🚀 Server Deployment Steps

### Backend Deployment

1. **SSH into your server**
   ```bash
   ssh user@your-server-ip
   ```

2. **Navigate to backend directory**
   ```bash
   cd /path/to/your/project/backend
   ```

3. **Pull latest code**
   ```bash
   git pull origin main
   ```

4. **Install dependencies (if needed)**
   ```bash
   npm install
   ```

5. **Restart backend service**

   **If using PM2:**
   ```bash
   pm2 restart backend
   # or
   pm2 restart all
   ```

   **If using Docker:**
   ```bash
   docker-compose restart backend
   # or
   docker-compose down && docker-compose up -d
   ```

   **If using systemd:**
   ```bash
   sudo systemctl restart your-backend-service
   ```

### Frontend Deployment

1. **Navigate to frontend directory**
   ```bash
   cd /path/to/your/project/frontend
   ```

2. **Pull latest code**
   ```bash
   git pull origin main
   ```

3. **Install dependencies**
   ```bash
   npm install
   ```

4. **Build production**
   ```bash
   npm run build
   ```

5. **Restart frontend service**

   **If using nginx:**
   ```bash
   sudo systemctl restart nginx
   ```

   **If using serve:**
   ```bash
   pm2 restart frontend
   ```

   **If using Docker:**
   ```bash
   docker-compose restart frontend
   ```

## 🗄️ Database Deployment

### Option 1: If Database is Fresh/New

The `user_role_permissions` table is already in `init.sql`, so if you're creating a new database or restarting the container, it will be created automatically.

**For Docker:**
```bash
docker-compose restart db
```

### Option 2: If Database Already Exists

**Step 1: Check if table exists**
```sql
-- Connect to database
psql -U postgres -d your_database_name

-- Check if table exists
SELECT EXISTS (
   SELECT FROM information_schema.tables 
   WHERE table_name = 'user_role_permissions'
);
```

**Step 2: If table doesn't exist, run migration**

**Method A: Using SQL file**
```bash
# On server
psql -U postgres -d your_database_name -f /path/to/migration_add_user_permissions.sql
```

**Method B: Using Docker**
```bash
docker exec -i your_postgres_container psql -U postgres your_database_name < database/migration_add_user_permissions.sql
```

**Method C: Manual SQL (if needed)**
```sql
-- Copy the SQL from migration_add_user_permissions.sql and run it
```

### Option 3: Database Backup (IMPORTANT - Do This First!)

Before making any changes, backup your database:

**Using pg_dump:**
```bash
# Create backup
pg_dump -U postgres -d your_database_name > backup_$(date +%Y%m%d_%H%M%S).sql

# Or with Docker:
docker exec your_postgres_container pg_dump -U postgres your_database_name > backup_$(date +%Y%m%d_%H%M%S).sql
```

## ✅ Post-Deployment Verification

### 1. Check Backend Logs
```bash
# PM2
pm2 logs backend

# Docker
docker logs -f backend-container

# systemd
sudo journalctl -u your-backend-service -f
```

### 2. Test Features

1. **Login as Admin**
   - ✅ Should login successfully

2. **User Management**
   - ✅ Navigate to User Management
   - ✅ Click "Create User" - should open new page (not modal)
   - ✅ Fill form: name, phone, shop name, shop code
   - ✅ Select Manager or Staff role
   - ✅ Permissions should appear
   - ✅ Can check/uncheck permissions
   - ✅ Save user - should work

3. **Edit User**
   - ✅ Edit existing user
   - ✅ Change permissions
   - ✅ Save - should work

4. **Login as Created User**
   - ✅ Logout admin
   - ✅ Login as created user (Staff role)
   - ✅ Check if buttons visible based on permissions
   - ✅ Try delete action - should work if permission set

## 🔧 Troubleshooting

### Issue: Delete button not working (403 error)

**Solution:**
1. Check if user has delete permission in `user_role_permissions` table
2. User must logout and login again to get fresh token
3. Check backend logs for errors

### Issue: Permissions not loading

**Solution:**
1. Verify `user_role_permissions` table exists
2. Check backend logs during login
3. Verify token contains permissionsByModule

### Issue: Create User page not opening

**Solution:**
1. Clear browser cache (Ctrl+Shift+R)
2. Check browser console for errors
3. Verify frontend build succeeded

## 📝 Important Notes

1. **Database:** The `user_role_permissions` table should already exist. If not, run the migration file.

2. **Permissions:** After deploying, users need to logout and login again to get fresh tokens with updated permissions.

3. **Cache:** Clear browser cache after frontend deployment for best results.

4. **Environment Variables:** Ensure all environment variables are set correctly on the server.

## 🎯 Quick Deployment Commands

```bash
# 1. Git push (from local)
git add .
git commit -m "feat: Add user creation page with role-based permissions"
git push origin main

# 2. Server deployment (SSH into server)
cd /path/to/backend && git pull && npm install && pm2 restart backend
cd /path/to/frontend && git pull && npm install && npm run build && pm2 restart frontend

# 3. Database check (on server)
docker exec postgres psql -U postgres -d dbname -c "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = 'user_role_permissions');"
```

