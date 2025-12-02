# Deployment Guide - User Management & Permissions Feature

## Changes Summary

### Frontend Changes:
1. **CreateUserPage.js** - New page for creating users with role-based permissions
2. **UsersPage.js** - Updated to navigate to CreateUserPage instead of modal
3. **UserModal.js** - Fixed permission checkboxes to be uncheckable, changed 'update' to 'edit'
4. **Dashboard.js** - Added routing for create-user page
5. **CreateUserPage.js** - All permission fields with proper state management

### Backend Changes:
1. **auth.js (routes)** - Added user-specific permissions loading from user_role_permissions table
2. **auth.js (middleware)** - Updated requirePermission and enforceStaffRestrictions to check user_role_permissions
3. **users.js** - Updated to use 'edit' instead of 'update' for consistency

### Database:
- **user_role_permissions** table already exists in init.sql
- No new migrations needed (table already created)

## Git Push Steps

### 1. Stage All Changes
```bash
git add .
```

### 2. Commit Changes
```bash
git commit -m "feat: Add user creation page with role-based permissions

- Add CreateUserPage component as separate page
- Implement permission checkbox functionality (can uncheck)
- Fix permission name consistency (update -> edit)
- Update login to load user-specific permissions from user_role_permissions
- Fix middleware to check user_role_permissions for staff/manager
- Allow staff users to delete/edit if they have specific permissions"
```

### 3. Push to Git
```bash
git push origin main
```

## Server Deployment Steps

### 1. Backend Deployment
```bash
# SSH into server
ssh user@your-server

# Navigate to backend directory
cd /path/to/backend

# Pull latest code
git pull origin main

# Install dependencies (if any new packages)
npm install

# Restart backend service
# If using PM2:
pm2 restart biztracker-backend

# Or if using systemd:
sudo systemctl restart biztracker-backend

# Or if using Docker:
docker-compose restart backend
```

### 2. Frontend Deployment
```bash
# Navigate to frontend directory
cd /path/to/frontend

# Pull latest code
git pull origin main

# Install dependencies
npm install

# Build production
npm run build

# Restart frontend service
# If using nginx/serve:
sudo systemctl restart nginx

# Or if using Docker:
docker-compose restart frontend
```

### 3. Database Migration

**IMPORTANT:** The `user_role_permissions` table already exists in `init.sql`. 

**If database is fresh/new:**
- Just restart the database container - init.sql will run automatically

**If database already exists:**
- Check if `user_role_permissions` table exists:
```sql
SELECT EXISTS (
   SELECT FROM information_schema.tables 
   WHERE table_name = 'user_role_permissions'
);
```

**If table doesn't exist, run this SQL:**
```sql
-- User Role Permissions Table (for individual user permissions)
CREATE TABLE IF NOT EXISTS user_role_permissions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(50) NOT NULL CHECK (role IN ('manager', 'staff')),
    module VARCHAR(100) NOT NULL,
    permissions TEXT[] NOT NULL DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, role, module)
);

-- Create index for faster queries
CREATE INDEX IF NOT EXISTS idx_user_role_permissions_user ON user_role_permissions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_role_permissions_role ON user_role_permissions(role);
```

### 4. Verify Deployment

1. **Check backend logs:**
```bash
# If using PM2:
pm2 logs biztracker-backend

# If using Docker:
docker logs biztracker-backend
```

2. **Test the features:**
   - Login as admin
   - Go to User Management
   - Click "Create User" - should open new page
   - Create a user with Manager/Staff roles
   - Set permissions (check/uncheck should work)
   - Save user
   - Login as that user
   - Verify permissions work (buttons visible/actions work)

## Important Notes

1. **Database:** `user_role_permissions` table should already exist. If not, run the SQL above.

2. **Permissions:** After deploying, users need to logout and login again to get fresh tokens with permissions.

3. **Cache:** Clear browser cache after frontend deployment.

4. **Environment Variables:** Make sure all environment variables are set correctly on server.

## Troubleshooting

### If delete button not working:
- Check backend logs for 403 errors
- Verify user has delete permission in user_role_permissions table
- User must logout and login again after permission changes

### If permissions not loading:
- Check if user_role_permissions table exists
- Verify login endpoint is loading permissions correctly
- Check backend logs for errors

## Database Backup (Before Deployment)

```bash
# Create backup
pg_dump -U postgres -d your_database_name > backup_$(date +%Y%m%d_%H%M%S).sql

# Or using Docker:
docker exec -t your_postgres_container pg_dump -U postgres your_database_name > backup.sql
```

